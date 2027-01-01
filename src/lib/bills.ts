import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { GUEST_OPEN } from "@/lib/collections";
import { SITE_URL } from "@/lib/seo";

/**
 * A bill link a guest can open without logging in: /b/<token>.
 *
 *   c<customer id> — everything the guest owes right now
 *   o<order id>    — one order (shows "Paid" once it is)
 *
 * The token carries a signature, so a link can't be edited to open someone
 * else's bill. It shows names, items and amounts only — no phone number in full.
 */
export type BillRef = { kind: "customer" | "order"; id: string };

const secret = () => process.env.SESSION_SECRET ?? "";
const sig = (body: string) => createHmac("sha256", secret()).update(`bill:${body}`).digest("base64url").slice(0, 16);
const hex = (uuid: string) => uuid.replace(/-/g, "");
const uuid = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

export function billToken(ref: BillRef): string {
  const body = (ref.kind === "customer" ? "c" : "o") + hex(ref.id);
  return `${body}.${sig(body)}`;
}

export function parseBillToken(token: string): BillRef | null {
  const m = /^([co])([0-9a-f]{32})\.([A-Za-z0-9_-]{16})$/.exec(token);
  if (!m) return null;
  const body = m[1] + m[2];
  const a = Buffer.from(sig(body));
  const b = Buffer.from(m[3]);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { kind: m[1] === "c" ? "customer" : "order", id: uuid(m[2]) };
}

export const billUrl = (ref: BillRef) => `${SITE_URL}/b/${billToken(ref)}`;
export const billPdfUrl = (ref: BillRef) => `${SITE_URL}/b/${billToken(ref)}/pdf`;

export type BillOrder = {
  id: string;
  number: number;
  code: string;
  createdAt: string;
  mode: string;
  open: boolean;
  subtotal: number;
  discount: number;
  gst: number;
  delivery: number;
  total: number;
  place: string | null;
  items: { name: string; qty: number; line: number }[];
};

export type Bill = {
  ref: BillRef;
  customer: { id: string; name: string | null; phone: string };
  orders: BillOrder[];
  /** What can be paid on this bill now, in paise. */
  duePaise: number;
  number: string;
  issuedAt: string;
};

const ORDER_COLS = (sql: ReturnType<typeof db>) => sql`
  o.id, o.order_number as number, o.order_code as code, o.created_at as "createdAt", o.payment_mode as mode,
  (${sql.unsafe(GUEST_OPEN.replace(/\b(payment_mode|collected_at|is_demo|status)\b/g, "o.$1"))}) as open,
  o.subtotal_paise::int as subtotal, o.discount_paise::int as discount, o.gst_paise::int as gst,
  o.delivery_fee_paise::int as delivery, o.total_paise::int as total,
  nullif(concat_ws(' · ', nullif(o.property_name, ''), nullif(o.room_or_landmark, '')), '') as place,
  coalesce((select json_agg(json_build_object('name', i.name_snapshot, 'qty', i.quantity, 'line', i.line_total_paise::int) order by i.name_snapshot)
    from order_items i where i.order_id = o.id), '[]') as items`;

export async function loadBill(ref: BillRef): Promise<Bill | null> {
  const sql = db();
  let customerId: string;
  let orders: BillOrder[];
  if (ref.kind === "order") {
    const rows = await sql<(BillOrder & { customerId: string | null })[]>`
      select ${ORDER_COLS(sql)}, o.customer_id as "customerId" from orders o where o.id = ${ref.id} and not o.is_demo`;
    if (!rows[0]?.customerId) return null;
    customerId = rows[0].customerId;
    orders = rows;
  } else {
    customerId = ref.id;
    orders = await sql<BillOrder[]>`
      select ${ORDER_COLS(sql)} from orders o
      where o.customer_id = ${customerId} and ${sql.unsafe(GUEST_OPEN.replace(/\b(payment_mode|collected_at|is_demo|status)\b/g, "o.$1"))}
      order by o.created_at`;
  }
  const [c] = await sql<{ id: string; name: string | null; phone: string }[]>`select id, name, phone from customers where id = ${customerId}`;
  if (!c) return null;
  const duePaise = orders.filter((o) => o.open).reduce((s, o) => s + Number(o.total), 0);
  const issuedAt = new Date().toISOString();
  const number = ref.kind === "order" ? `AB-${orders[0].number}` : `AB-C${c.phone.slice(-4)}-${issuedAt.slice(2, 10).replace(/-/g, "")}`;
  return { ref, customer: c, orders, duePaise, number, issuedAt };
}

/** The WhatsApp text that goes with a bill: short, amount up front, link to see and pay. */
export type BillSummary = {
  ref: BillRef;
  customer: { name: string | null };
  duePaise: number;
  orders: { number: number; createdAt: string; total: number }[];
};

export function billMessage(bill: BillSummary, payOnline: boolean): string {
  const rs = (p: number) => "₹" + (p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const hi = `Namaste${bill.customer.name ? " " + bill.customer.name.split(" ")[0] : ""} 🙏`;
  const what =
    bill.ref.kind === "order"
      ? `Your bill for order #${bill.orders[0].number} from Abu & Beyond: *${rs(bill.orders[0].total)}*`
      : `Your Abu & Beyond bill: *${rs(bill.duePaise)}* for ${bill.orders.length} ${bill.orders.length === 1 ? "order" : "orders"}`;
  const lines = bill.orders.slice(0, 6).map((o) => `• #${o.number} · ${new Date(o.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} · ${rs(o.total)}`);
  if (bill.orders.length > 6) lines.push(`• …and ${bill.orders.length - 6} more`);
  const link = billUrl(bill.ref);
  const pay = bill.duePaise > 0 ? (payOnline ? `See the bill and pay online (UPI/card): ${link}` : `See the bill: ${link}`) : `Paid — thank you! Bill: ${link}`;
  return [hi, "", what, ...(bill.ref.kind === "customer" ? lines : []), "", pay, "", "Questions? +91 94626 12045"].join("\n");
}
