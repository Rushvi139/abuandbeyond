import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/pricing";
import { GUEST_OPEN, HOTEL_OPEN } from "@/lib/collections";

export const dynamic = "force-dynamic";

type Row = { id: string; phone: string; name: string | null; tags: string[]; offer: string | null; payLater: boolean; dues: number; delivered: number; lifetime: number; first: string | null; last: string | null };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; sort?: string }> }) {
  await requireRole(["owner", "manager"], "/admin/customers");
  const { q, sort } = await searchParams;
  const like = q ? `%${q}%` : null;
  const sql = db();
  const rows = await sql<Row[]>`
    select customer_id as id, s.phone, s.name, s.tags,
      case c.offer_kind when 'percent' then c.offer_percent || '% off' when 'free_item' then 'free item' end as offer,
      c.pay_later as "payLater",
      (select coalesce(sum(o.total_paise), 0)::bigint from orders o where o.customer_id = c.id and o.payment_mode = 'pay_later' and o.collected_at is null
         and o.status not in ('pending_payment', 'payment_failed', 'cancelled')) as dues,
      delivered_orders::int as delivered, lifetime_paise::bigint as lifetime, first_paid_at as first, last_paid_at as last
    from customer_stats s join customers c on c.id = s.customer_id
    where ${like}::text is null or s.phone like ${like} or s.name ilike ${like}
    order by ${sort === "dues" ? sql`dues desc, last_paid_at desc nulls last` : sort === "spend" ? sql`lifetime_paise desc` : sort === "orders" ? sql`delivered_orders desc` : sql`last_paid_at desc nulls last`}
    limit 200`;
  const [tot] = await sql<{ n: number; repeat: number }[]>`select count(*)::int as n, count(*) filter (where delivered_orders > 1)::int as repeat from customer_stats`;
  // Two records with the same name are usually one guest who used two numbers.
  const dupes = await sql<{ name: string; n: number; firstId: string }[]>`
    select min(name) as name, count(*)::int as n, (array_agg(id order by created_at))[1] as "firstId"
    from customers where name is not null and phone <> '0000000000'
    group by lower(name) having count(*) > 1 order by 2 desc limit 20`;
  const [owed] = await sql<{ n: number; amount: number }[]>`
    select count(*)::int as n, coalesce(sum(total_paise), 0)::bigint as amount from orders where (${sql.unsafe(GUEST_OPEN)}) or (${sql.unsafe(HOTEL_OPEN)})`;
  const d = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : "—");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[32px] uppercase">Customers</h1>
          <p className="text-sm text-muted">{tot.n} customers · {tot.repeat} ordered more than once</p>
        </div>
        <Link href="/admin/customers/pending" className={`flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold ${Number(owed.amount) > 0 ? "bg-clay text-ink" : "bg-surface"}`}>
          Pending collections · {formatINR(Number(owed.amount))}
        </Link>
        <form className="flex gap-2">
          <input name="q" defaultValue={q} placeholder="Phone or name" className="h-10 w-56 rounded-xl border border-line bg-surface px-3 text-sm" />
          <select name="sort" defaultValue={sort ?? "recent"} className="h-10 rounded-xl border border-line bg-surface px-2 text-sm">
            <option value="recent">Most recent</option>
            <option value="spend">Top spend</option>
            <option value="orders">Most orders</option>
            <option value="dues">Pay later dues</option>
          </select>
          <button className="h-10 rounded-xl bg-ink px-4 text-sm font-semibold text-reversed">Go</button>
        </form>
      </div>
      {dupes.length > 0 && (
        <div className="rounded-2xl bg-acid/25 px-4 py-3 text-sm">
          <b>Possible duplicates:</b>{" "}
          {dupes.map((x, i) => (
            <span key={x.firstId}>
              {i > 0 && ", "}
              <Link href={`/admin/customers/${x.firstId}`} className="font-semibold underline underline-offset-2">{x.name} ×{x.n}</Link>
            </span>
          ))}
          <span className="text-muted"> — open one and merge the others into it.</span>
        </div>
      )}
      <div className="overflow-x-auto rounded-2xl bg-surface">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Tags</th><th className="px-4 py-3 text-right">Orders</th><th className="px-4 py-3 text-right">Spent</th><th className="px-4 py-3">First</th><th className="px-4 py-3">Last</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="px-4 py-2.5"><Link href={`/admin/customers/${r.id}`} className="font-semibold underline-offset-2 hover:underline">{r.name ?? "Guest"}</Link>
                  {r.offer && <span className="ml-1.5 rounded-full bg-acid/50 px-2 py-0.5 text-[10px] font-bold">{r.offer}</span>}
                  {r.payLater && <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${Number(r.dues) > 0 ? "bg-error/10 text-error" : "bg-hill/15 text-hill"}`}>pay later{Number(r.dues) > 0 ? ` · ${formatINR(Number(r.dues))} due` : ""}</span>}</td>
                <td className="px-4 py-2.5 text-muted">{r.phone}</td>
                <td className="px-4 py-2.5">{r.tags.map((t) => <span key={t} className="mr-1 rounded-full bg-paper px-2 py-0.5 text-xs font-semibold">{t}</span>)}</td>
                <td className="px-4 py-2.5 text-right">{r.delivered}</td>
                <td className="px-4 py-2.5 text-right font-semibold">{formatINR(Number(r.lifetime))}</td>
                <td className="px-4 py-2.5 text-muted">{d(r.first)}</td>
                <td className="px-4 py-2.5 text-muted">{d(r.last)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-center text-muted">No customers yet. They appear with their first order.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
