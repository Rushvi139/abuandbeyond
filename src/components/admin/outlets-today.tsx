import { dbFor, dbShared } from "@/lib/db";
import { outletIds } from "@/lib/outlet-core";
import { formatINR } from "@/lib/pricing";

/**
 * The owner's view across kitchens: today's paid orders and sales at each
 * outlet, and together. "Today" is the business day, 5 AM to 5 AM IST.
 */
export async function OutletsToday() {
  const ids = outletIds();
  if (ids.length < 2) return null;
  const shared = dbShared();
  const outlets = await shared<{ id: string; name: string }[]>`select id, name from public.outlets where active and id in ${shared(ids)} order by sort_order`;
  const rows = await Promise.all(
    outlets.map(async (o) => {
      try {
        const [r] = await dbFor(o.id)<{ orders: number; sales: number; live: number }[]>`
          select count(*) filter (where status not in ('cancelled'))::int as orders,
            coalesce(sum(total_paise) filter (where status not in ('cancelled')), 0)::bigint as sales,
            count(*) filter (where status in ('paid', 'accepted', 'preparing', 'ready', 'out_for_delivery'))::int as live
          from orders
          where not is_demo and paid_at >= ((date_trunc('day', (now() at time zone 'Asia/Kolkata') - interval '5 hours') + interval '5 hours') at time zone 'Asia/Kolkata')`;
        return { ...o, ...r, sales: Number(r.sales) };
      } catch {
        return { ...o, orders: 0, sales: 0, live: 0 };
      }
    }),
  );
  const total = rows.reduce((t, r) => ({ orders: t.orders + r.orders, sales: t.sales + r.sales }), { orders: 0, sales: 0 });
  return (
    <section className="grid gap-3 sm:grid-cols-3">
      {rows.map((r) => (
        <div key={r.id} className="rounded-2xl bg-surface p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">{r.name}</p>
          <p className="mt-1 font-display text-[26px]">{formatINR(r.sales)}</p>
          <p className="text-sm text-muted">{r.orders} order{r.orders === 1 ? "" : "s"} · {r.live} in progress</p>
        </div>
      ))}
      <div className="rounded-2xl bg-ink p-4 text-reversed">
        <p className="text-xs font-bold uppercase tracking-wide opacity-70">Both kitchens today</p>
        <p className="mt-1 font-display text-[26px]">{formatINR(total.sales)}</p>
        <p className="text-sm opacity-70">{total.orders} orders</p>
      </div>
    </section>
  );
}
