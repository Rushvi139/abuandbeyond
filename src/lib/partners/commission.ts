import "server-only";
import { db } from "@/lib/db";

/**
 * Partner commission, worked out in one place so the partner page, the monthly
 * PDF, the partner's own page and the payout all agree.
 *
 *  - every order from the partner counts (guest QR orders and on-account orders),
 *    once it's placed and not cancelled; demo orders never
 *  - commission = the partner's rate × the full order total, rounded per order
 *  - a month that's been paid out keeps the rate and amount it was paid at
 */
export const COUNTS = `o.status not in ('pending_payment', 'payment_failed', 'cancelled') and not o.is_demo`;
const IST_MONTH = `date_trunc('month', o.created_at at time zone 'Asia/Kolkata')::date`;

export const commissionOf = (totalPaise: number, pct: number) => Math.round((totalPaise * pct) / 100);

export type CommissionMonth = {
  month: string; // YYYY-MM-01
  orders: number;
  guestOrders: number;
  accountOrders: number;
  orderPaise: number;
  ratePct: number;
  commissionPaise: number;
  finished: boolean;
  payout: { paidOn: string; paidFrom: string; reference: string | null } | null;
};

export async function commissionMonths(propertyId: string, months = 12): Promise<CommissionMonth[]> {
  const sql = db();
  const rows = await sql<{ month: string; orders: number; guestOrders: number; accountOrders: number; orderPaise: number; rate: number; lines: number[] }[]>`
    select ${sql.unsafe(IST_MONTH)}::text as month, count(*)::int as orders,
      count(*) filter (where o.payment_mode <> 'credit')::int as "guestOrders",
      count(*) filter (where o.payment_mode = 'credit')::int as "accountOrders",
      sum(o.total_paise)::bigint as "orderPaise", p.commission_pct::float as rate,
      array_agg(o.total_paise::bigint) as lines
    from orders o join properties p on p.id = o.property_id
    where o.property_id = ${propertyId} and ${sql.unsafe(COUNTS)}
      and o.created_at >= (date_trunc('month', now() at time zone 'Asia/Kolkata') - make_interval(months => ${months - 1})) at time zone 'Asia/Kolkata'
    group by 1, p.commission_pct order by 1 desc`;
  const paid = await sql<{ month: string; rate: number; amount: number; paidOn: string; paidFrom: string; reference: string | null }[]>`
    select month::text, rate_pct::float as rate, amount_paise::bigint as amount, paid_on::text as "paidOn", paid_from as "paidFrom", reference
    from partner_commission_payouts where property_id = ${propertyId}`;
  const byMonth = new Map(paid.map((p) => [p.month, p]));
  const thisMonth = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 7) + "-01";
  return rows.map((r) => {
    const p = byMonth.get(r.month);
    const rate = p ? Number(p.rate) : Number(r.rate);
    return {
      month: r.month,
      orders: r.orders,
      guestOrders: r.guestOrders,
      accountOrders: r.accountOrders,
      orderPaise: Number(r.orderPaise),
      ratePct: rate,
      commissionPaise: p ? Number(p.amount) : r.lines.reduce((s, t) => s + commissionOf(Number(t), rate), 0),
      finished: r.month < thisMonth,
      payout: p ? { paidOn: p.paidOn, paidFrom: p.paidFrom, reference: p.reference } : null,
    };
  });
}

export type MonthOrder = { id: string; number: number; at: string; room: string | null; guest: string | null; onAccount: boolean; totalPaise: number; commissionPaise: number };

/** One month's orders for one partner, oldest first, each with its commission. */
export async function commissionMonthDetail(propertyId: string, month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const sql = db();
  const first = `${month}-01`;
  const [p] = await sql<{ id: string; name: string; address: string | null; contact: string | null; rate: number }[]>`
    select id, name, address, contact_person as contact, commission_pct::float as rate from properties where id = ${propertyId}`;
  if (!p) return null;
  const [payout] = await sql<{ rate: number; amount: number; paidOn: string; paidFrom: string; reference: string | null }[]>`
    select rate_pct::float as rate, amount_paise::bigint as amount, paid_on::text as "paidOn", paid_from as "paidFrom", reference
    from partner_commission_payouts where property_id = ${propertyId} and month = ${first}`;
  const rate = payout ? Number(payout.rate) : Number(p.rate);
  const rows = await sql<{ id: string; number: number; at: string; room: string | null; guest: string | null; onAccount: boolean; totalPaise: number }[]>`
    select o.id, o.order_number as number, o.created_at as at, o.room_or_landmark as room, c.name as guest,
      (o.payment_mode = 'credit') as "onAccount", o.total_paise::bigint as "totalPaise"
    from orders o join customers c on c.id = o.customer_id
    where o.property_id = ${propertyId} and ${sql.unsafe(COUNTS)} and ${sql.unsafe(IST_MONTH)} = ${first}::date
    order by o.created_at`;
  const orders: MonthOrder[] = rows.map((r) => ({ ...r, totalPaise: Number(r.totalPaise), commissionPaise: commissionOf(Number(r.totalPaise), rate) }));
  const orderPaise = orders.reduce((s, o) => s + o.totalPaise, 0);
  const commissionPaise = payout ? Number(payout.amount) : orders.reduce((s, o) => s + o.commissionPaise, 0);
  return {
    partner: p,
    month,
    ratePct: rate,
    orders,
    orderPaise,
    accountPaise: orders.filter((o) => o.onAccount).reduce((s, o) => s + o.totalPaise, 0),
    commissionPaise,
    payout: payout ? { paidOn: payout.paidOn, paidFrom: payout.paidFrom, reference: payout.reference } : null,
  };
}

export type MonthDetail = NonNullable<Awaited<ReturnType<typeof commissionMonthDetail>>>;

/** Commission earned and not yet paid out, for finished months — what the kitchen owes partners. */
export async function commissionOwed(): Promise<Map<string, number>> {
  const sql = db();
  const rows = await sql<{ id: string; owed: number }[]>`
    select o.property_id as id, sum(round(o.total_paise * p.commission_pct / 100))::bigint as owed
    from orders o join properties p on p.id = o.property_id
    where ${sql.unsafe(COUNTS)} and p.commission_pct > 0
      and ${sql.unsafe(IST_MONTH)} < date_trunc('month', now() at time zone 'Asia/Kolkata')::date
      and not exists (select 1 from partner_commission_payouts x where x.property_id = o.property_id and x.month = ${sql.unsafe(IST_MONTH)})
    group by 1`;
  return new Map(rows.map((r) => [r.id, Number(r.owed)]));
}
