import "server-only";
import { db } from "@/lib/db";
import type { OrderStatus } from "./status";

export type OrderLine = {
  id: string;
  name: string;
  category: string;
  qty: number;
  unitPaise: number;
  linePaise: number;
  isVeg: boolean;
  stationId: string;
  cuisine: string;
  note: string | null;
  options: string[];
  addons: string[];
};

export type OrderView = {
  id: string;
  number: number;
  isDemo: boolean;
  code: string;
  status: OrderStatus;
  source: string;
  stayType: string;
  propertyName: string | null;
  roomOrLandmark: string | null;
  notes: string | null;
  lat: number | null;
  lng: number | null;
  /** Metres, as the guest's phone reported. Null on orders before this was kept. */
  locationAccuracyM: number | null;
  /** The Stay Directory hotel the guest picked at checkout, if any. */
  stay: { name: string; placeId: string | null; lat: number | null; lng: number | null } | null;
  subtotalPaise: number;
  discountPaise: number;
  promoCode: string | null;
  gstPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  prepMinutes: number | null;
  paidAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  gatewayOrderId: string | null;
  paymentSessionId: string | null;
  gatewayEnv: "sandbox" | "production" | null;
  kotPrintedAt: string | null;
  kitchenNote: string | null;
  altPhone: string | null;
  scheduledFor: string | null;
  paymentMode: "online" | "on_delivery" | "credit" | "pay_later";
  collectedAt: string | null;
  /** "cash" or "upi" once a pay-on-delivery / counter order has been collected. */
  collectMethod: string | null;
  refundedPaise: number;
  /** How many times staff changed the order after it was placed. */
  editCount: number;
  /** After an edit on money already taken: + collect at the door, − refund owed. */
  balancePaise: number;
  /** The latest edit, for the KOT. */
  lastEdit: string | null;
  customer: { id: string; name: string | null; phone: string };
  rider: { id: string; name: string } | null;
  lines: OrderLine[];
  events: { to: OrderStatus; at: string }[];
};

const base = (sql = db()) => sql`
  select o.id, o.order_number as "number", o.order_code as code, o.status, o.source, o.stay_type as "stayType",
    o.property_name as "propertyName", o.room_or_landmark as "roomOrLandmark", o.notes, o.lat, o.lng, o.location_accuracy_m as "locationAccuracyM",
    (select json_build_object('name', st.name, 'placeId', st.place_id, 'lat', st.lat, 'lng', st.lng) from stays st where st.id = o.stay_id) as stay,
    o.is_demo as "isDemo",
    o.subtotal_paise as "subtotalPaise", o.gst_paise as "gstPaise", o.delivery_fee_paise as "deliveryFeePaise", o.total_paise as "totalPaise",
    o.prep_minutes as "prepMinutes", o.paid_at as "paidAt", o.delivered_at as "deliveredAt", o.created_at as "createdAt",
    o.gateway_order_id as "gatewayOrderId", o.payment_session_id as "paymentSessionId", o.gateway_env as "gatewayEnv", o.kot_printed_at as "kotPrintedAt",
    o.kitchen_note as "kitchenNote", o.alt_phone as "altPhone", o.scheduled_for as "scheduledFor", o.payment_mode as "paymentMode", o.collected_at as "collectedAt",
    coalesce((select p.method from payments p where p.order_id = o.id and p.gateway = 'on_delivery' order by p.created_at desc limit 1), case when o.comp_reason is not null then 'complimentary' end) as "collectMethod",
    coalesce((select sum(p.refunded_paise) from payments p where p.order_id = o.id), 0)::bigint as "refundedPaise",
    o.discount_paise as "discountPaise", o.promo_code as "promoCode",
    o.edit_count as "editCount", o.balance_paise::bigint as "balancePaise",
    (select e.summary from order_edits e where e.order_id = o.id and e.summary not like 'Collected %' and e.summary not like 'Refunded %' order by e.created_at desc limit 1) as "lastEdit",
    json_build_object('id', c.id, 'name', c.name, 'phone', c.phone) as customer,
    case when r.id is null then null else json_build_object('id', r.id, 'name', r.full_name) end as rider,
    coalesce((select json_agg(json_build_object(
        'id', oi.id, 'name', oi.name_snapshot, 'category', coalesce(cat.name, ''), 'qty', oi.quantity, 'unitPaise', oi.unit_price_paise, 'linePaise', oi.line_total_paise,
        'isVeg', oi.is_veg, 'stationId', oi.station_id, 'cuisine', oi.cuisine, 'note', oi.note,
        'options', coalesce((select json_agg(x.name_snapshot) from order_item_options x where x.order_item_id = oi.id), '[]'::json),
        'addons', coalesce((select json_agg(x.name_snapshot) from order_item_addons x where x.order_item_id = oi.id), '[]'::json)
      ) order by oi.id) from order_items oi join menu_items mi on mi.id = oi.menu_item_id join categories cat on cat.id = mi.category_id where oi.order_id = o.id), '[]'::json) as lines,
    coalesce((select json_agg(json_build_object('to', e.to_status, 'at', e.created_at) order by e.created_at) from order_status_events e where e.order_id = o.id), '[]'::json) as events
  from orders o
  join customers c on c.id = o.customer_id
  left join staff_users r on r.id = o.rider_id`;

export async function getOrderByCode(code: string): Promise<OrderView | null> {
  const sql = db();
  const rows = await sql<OrderView[]>`${base(sql)} where o.order_code = ${code}`;
  return rows[0] ?? null;
}

export async function getOrderById(id: string): Promise<OrderView | null> {
  const sql = db();
  const rows = await sql<OrderView[]>`${base(sql)} where o.id = ${id}`;
  return rows[0] ?? null;
}

/** Live orders for the board / kitchen / rider, oldest first. */
export async function getLiveOrders(statuses: OrderStatus[]): Promise<OrderView[]> {
  const sql = db();
  return sql<OrderView[]>`${base(sql)} where o.status in ${sql(statuses)} order by coalesce(o.paid_at, o.created_at) asc`;
}

/**
 * Baskets that reached the payment page and stopped there.
 *
 * History hides `pending_payment` on purpose — most are someone changing
 * their mind — but hiding them entirely meant nobody ever knew a sale had
 * been within one tap. These are recent enough to be worth a message, and
 * can be sent a link that reopens the payment.
 */
export async function getAbandonedOrders(hours = 48): Promise<OrderView[]> {
  const sql = db();
  return sql<OrderView[]>`${base(sql)}
    where o.status = 'pending_payment'
      and not o.is_demo
      and o.payment_mode = 'online'
      and o.gateway_order_id is not null
      and o.created_at > now() - ${`${hours} hours`}::interval
    order by o.created_at desc limit 25`;
}

export async function getRecentOrders(limit = 50, q?: string): Promise<OrderView[]> {
  const sql = db();
  const like = q ? `%${q}%` : null;
  return sql<OrderView[]>`${base(sql)}
    where o.status not in ('pending_payment')
      and (${like}::text is null or c.phone like ${like} or c.name ilike ${like} or o.order_number::text = ${q ?? ""})
    order by o.created_at desc limit ${limit}`;
}

/**
 * Pay-on-delivery orders handed over without the money marked as collected.
 * The rider's screen keeps them until they are, so a forgotten tap at the
 * door shows up the same night instead of in next month's books.
 */
export async function getUncollectedDelivered(riderId?: string): Promise<OrderView[]> {
  const sql = db();
  return sql<OrderView[]>`${base(sql)}
    where o.status = 'delivered' and o.payment_mode = 'on_delivery' and o.collected_at is null and not o.is_demo
      and (${riderId ?? null}::uuid is null or o.rider_id = ${riderId ?? null}::uuid or o.rider_id is null)
    order by o.delivered_at desc nulls last limit 20`;
}
