import "server-only";
import { db } from "@/lib/db";
import { OPEN_DUES } from "@/lib/customers/account";

/**
 * Money still owed to the kitchen, worked out in one place so every screen
 * shows the same numbers (Accounts "To collect now", the dashboard, Pending
 * collections, a guest's bill).
 *
 *  - cash:  pay-on-delivery orders not marked collected (not cancelled)
 *  - tab:   pay-later orders the guest hasn't paid yet
 *  - hotel: orders on a partner's account, not yet paid (billed or not)
 */
export const CASH_OPEN = `payment_mode = 'on_delivery' and collected_at is null and not is_demo and status not in ('pending_payment', 'payment_failed', 'cancelled')`;
export const TAB_OPEN = `${OPEN_DUES} and not is_demo`;
/** What a guest owes in all: cash not yet collected plus their tab. */
export const GUEST_OPEN = `((${CASH_OPEN}) or (${TAB_OPEN}))`;
export const HOTEL_OPEN = `payment_mode = 'credit' and not is_demo and status not in ('pending_payment', 'payment_failed', 'cancelled')
  and (statement_id is null or statement_id in (select id from partner_statements where paid_on is null))`;

export type PendingGuest = {
  id: string;
  name: string | null;
  phone: string;
  orders: number;
  cashPaise: number;
  tabPaise: number;
  totalPaise: number;
  oldest: string;
  /** The open orders, oldest first, for the WhatsApp summary. */
  list: { number: number; createdAt: string; total: number }[];
};

export async function pendingGuests(): Promise<PendingGuest[]> {
  const sql = db();
  const rows = await sql<PendingGuest[]>`
    select c.id, c.name, c.phone, count(*)::int as orders,
      coalesce(sum(o.total_paise) filter (where ${sql.unsafe(CASH_OPEN.replace(/\b(payment_mode|collected_at|is_demo|status)\b/g, "o.$1"))}), 0)::bigint as "cashPaise",
      coalesce(sum(o.total_paise) filter (where o.payment_mode = 'pay_later'), 0)::bigint as "tabPaise",
      sum(o.total_paise)::bigint as "totalPaise",
      min(o.created_at) as oldest,
      json_agg(json_build_object('number', o.order_number, 'createdAt', o.created_at, 'total', o.total_paise::int) order by o.created_at) as list
    from orders o join customers c on c.id = o.customer_id
    where ${sql.unsafe(GUEST_OPEN.replace(/\b(payment_mode|collected_at|is_demo|status)\b/g, "o.$1"))}
    group by c.id
    order by sum(o.total_paise) desc`;
  return rows.map((r) => ({ ...r, cashPaise: Number(r.cashPaise), tabPaise: Number(r.tabPaise), totalPaise: Number(r.totalPaise) }));
}

export type PendingHotel = {
  id: string;
  name: string;
  phone: string | null;
  contact: string | null;
  viewToken: string | null;
  orders: number;
  unbilledPaise: number;
  billedPaise: number;
  totalPaise: number;
  oldest: string;
};

export async function pendingHotels(): Promise<PendingHotel[]> {
  const sql = db();
  const rows = await sql<PendingHotel[]>`
    select p.id, p.name, p.phone, p.contact_person as contact, p.view_token as "viewToken", count(*)::int as orders,
      coalesce(sum(o.total_paise) filter (where o.statement_id is null), 0)::bigint as "unbilledPaise",
      coalesce(sum(o.total_paise) filter (where o.statement_id is not null), 0)::bigint as "billedPaise",
      sum(o.total_paise)::bigint as "totalPaise",
      min(o.created_at) as oldest
    from orders o join properties p on p.id = o.property_id
    where ${sql.unsafe(HOTEL_OPEN.replace(/\b(payment_mode|is_demo|status|statement_id)\b/g, "o.$1"))}
    group by p.id
    order by sum(o.total_paise) desc`;
  return rows.map((r) => ({ ...r, unbilledPaise: Number(r.unbilledPaise), billedPaise: Number(r.billedPaise), totalPaise: Number(r.totalPaise) }));
}

/** One guest's open orders, oldest first, with what's in them (for their bill). */
export async function openOrdersOf(customerId: string) {
  const sql = db();
  return sql<{ id: string; number: number; code: string; createdAt: string; mode: string; status: string; total: number; gst: number; delivery: number; discount: number; subtotal: number; items: { name: string; qty: number; line: number }[] }[]>`
    select o.id, o.order_number as number, o.order_code as code, o.created_at as "createdAt", o.payment_mode as mode, o.status::text as status,
      o.total_paise::bigint as total, o.gst_paise::bigint as gst, o.delivery_fee_paise::bigint as delivery, o.discount_paise::bigint as discount,
      o.subtotal_paise::bigint as subtotal,
      coalesce((select json_agg(json_build_object('name', i.name_snapshot, 'qty', i.quantity, 'line', i.line_total_paise) order by i.name_snapshot)
        from order_items i where i.order_id = o.id), '[]') as items
    from orders o
    where o.customer_id = ${customerId} and ${sql.unsafe(GUEST_OPEN)}
    order by o.created_at`;
}
