import "server-only";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/pricing";
import { queueMessage } from "@/lib/whatsapp/outbox";
import { clean, confirmedFor, firstName, type OrderKind } from "@/lib/whatsapp/rules";
import { messageSettings, reviewLink } from "@/lib/whatsapp/settings";
import { TEMPLATES } from "@/lib/whatsapp/templates";

/**
 * Which order events are worth a guest's attention.
 *
 * Two by default: confirmed, and delivered with the review link. "On the way"
 * and "keep the cash ready" are built and can be switched on in Admin →
 * WhatsApp, but every extra message is another cost and another reason to
 * mute us, and on WhatsApp muted means the review ask is never seen either.
 */
type OrderRow = {
  id: string;
  number: number;
  code: string;
  totalPaise: number;
  paymentMode: string;
  source: string;
  promoCode: string | null;
  collectedAt: string | null;
  isDemo: boolean;
  scheduledFor: string | null;
  propertyName: string | null;
  roomOrLandmark: string | null;
  stayType: string;
  customerId: string;
  name: string | null;
  phone: string;
  optIn: boolean;
};

async function load(orderId: string): Promise<OrderRow | null> {
  const [row] = await db()<OrderRow[]>`
    select o.id, o.order_number as "number", o.order_code as code, o.total_paise as "totalPaise",
      o.payment_mode as "paymentMode", o.source, o.promo_code as "promoCode", o.collected_at as "collectedAt", o.is_demo as "isDemo",
      o.scheduled_for as "scheduledFor", o.property_name as "propertyName",
      o.room_or_landmark as "roomOrLandmark", o.stay_type as "stayType",
      c.id as "customerId", c.name, c.phone, c.whatsapp_opt_in as "optIn"
    from orders o join customers c on c.id = o.customer_id
    where o.id = ${orderId}`;
  return row ?? null;
}

const whereTo = (o: OrderRow) => clean([o.propertyName, o.roomOrLandmark].filter(Boolean).join(", "), "you");
/** Counter pickups are stored as an order to "Pickup at kitchen" (orders/manual.ts). */
const isPickup = (o: OrderRow) => o.source === "manual" && o.stayType === "other" && o.propertyName === "Pickup at kitchen";

/** Meta wants only the bit after the button's fixed address. */
const urlButton = (suffix: string) => ({ type: "button" as const, sub_type: "url" as const, index: "0" as const, parameters: [{ type: "text" as const, text: suffix }] });
const body = (...texts: string[]) => ({ type: "body" as const, parameters: texts.map((text) => ({ type: "text" as const, text })) });

/**
 * Queues whatever this status change deserves.
 *
 * Called from `transition`, after the status is committed, so it never
 * throws: a message is not worth failing an order over. A demo order or a
 * guest who opted out gets nothing. Everything else is written to the outbox,
 * which decides whether this number may be messaged right now.
 */
export async function notifyOrderStatus(orderId: string, to: string): Promise<void> {
  try {
    await notify(orderId, to);
  } catch (e) {
    console.error("whatsapp: could not prepare the message for", to, e);
  }
}

async function notify(orderId: string, to: string): Promise<void> {
  if (!["paid", "out_for_delivery", "delivered"].includes(to)) return;

  const o = await load(orderId);
  if (!o) return;
  // Demos walk the whole flow on purpose; they must never reach a real phone.
  if (o.isDemo || !o.optIn) return;

  const { kinds } = await messageSettings();
  const pickup = isPickup(o);
  const send = (kind: OrderKind, components: Parameters<typeof queueMessage>[0]["payload"]["components"]) =>
    kinds.includes(kind)
      ? queueMessage({ orderId: o.id, customerId: o.customerId, toPhone: o.phone, kind, template: TEMPLATES[kind].name, payload: { components } })
      : Promise.resolve();

  if (to === "paid") {
    const when = confirmedFor({ ...o, pickup, complimentary: o.promoCode === "COMPLIMENTARY" });
    await send("order_confirmed", [body(firstName(o.name), String(o.number), when), urlButton(o.code)]);
    return;
  }

  if (to === "out_for_delivery") {
    if (pickup) return;
    await send("order_on_the_way", [body(String(o.number), whereTo(o)), urlButton(o.code)]);
    // Pay on delivery and not yet collected: say the amount before the rider
    // is at the door, so nobody is hunting for cash on the step.
    if (o.paymentMode === "on_delivery" && !o.collectedAt) {
      await send("collect_at_door", [body(String(o.number), formatINR(o.totalPaise, { decimals: true }))]);
    }
    return;
  }

  // Delivered: the review ask. Only when there is a Google link to send them to.
  if (!kinds.includes("order_delivered")) return;
  if (!(await reviewLink())) {
    console.error("whatsapp: no Google review link in Admin → Contact & social, so the delivered message was not sent");
    return;
  }
  await send("order_delivered", [body(String(o.number), pickup ? "picked up" : "delivered")]);
}
