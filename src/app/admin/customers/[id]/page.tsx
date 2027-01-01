import Link from "next/link";
import { BillActions } from "@/components/admin/bill-actions";
import { billMessage, billToken } from "@/lib/bills";
import { GUEST_OPEN } from "@/lib/collections";
import { tenDigits } from "@/lib/customers/offer";
import { payuConfigured } from "@/lib/payments/payu";
import { notFound } from "next/navigation";
import { CustomerEditor } from "@/components/admin/customer-editor";
import { MergeButton, OfferForm, PayLaterForm } from "@/components/admin/customer-account";
import { PinMap } from "@/components/store/pin-map";
import { accountOf } from "@/lib/customers/account";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  const staff = await requireRole(["owner", "manager"], "/admin/customers");
  const { id } = await params;
  const { m } = await searchParams;
  const sql = db();
  const [c] = await sql<{ id: string; phone: string; name: string | null; tags: string[]; notes: string | null; optIn: boolean; createdAt: string }[]>`
    select id, phone, name, tags, notes, whatsapp_opt_in as "optIn", created_at as "createdAt" from customers where id = ${id}`;
  if (!c) notFound();
  const [stats] = await sql<{ delivered: number; lifetime: number; first: string | null; last: string | null }[]>`
    select delivered_orders::int as delivered, lifetime_paise::bigint as lifetime, first_paid_at as first, last_paid_at as last from customer_stats where customer_id = ${id}`;
  const orders = await sql<{ id: string; number: number; code: string; status: string; total: number; createdAt: string; where: string | null; items: string; mode: string; collected: string | null; open: boolean }[]>`
    select o.id, o.payment_mode as mode, o.collected_at as collected, o.order_number as number, o.order_code as code, o.status, o.total_paise as total, o.created_at as "createdAt", (${sql.unsafe(GUEST_OPEN.replace(/\b(payment_mode|collected_at|is_demo|status)\b/g, "o.$1"))}) as open,
      coalesce(o.property_name, '') || case when o.room_or_landmark is not null then ', ' || o.room_or_landmark else '' end as "where",
      (select string_agg(oi.quantity || '× ' || oi.name_snapshot, ', ') from order_items oi where oi.order_id = o.id) as items
    from orders o where o.customer_id = ${id} order by o.created_at desc limit 50`;
  const faves = await sql<{ name: string; n: number }[]>`
    select oi.name_snapshot as name, sum(oi.quantity)::int as n from order_items oi join orders o on o.id = oi.order_id
    where o.customer_id = ${id} and o.status = 'delivered' group by 1 order by 2 desc limit 5`;
  const [c2] = await sql<{ kind: string | null; pct: number | null; itemId: string | null }[]>`
    select offer_kind as kind, offer_percent as pct, offer_item_id as "itemId" from customers where id = ${id}`;
  const acc = (await accountOf(id))!;
  const items = await sql<{ id: string; name: string; category: string }[]>`
    select m.id, m.name, c.name as category from menu_items m join categories c on c.id = m.category_id
    where m.active order by c.sort_order, m.name`;
  // Likely the same person: the same name on another number, or whatever the owner searched for.
  const q = (m ?? "").trim();
  const digits = q.replace(/\D/g, "");
  const twins = await sql<{ id: string; name: string | null; phone: string; orders: number }[]>`
    select c.id, c.name, c.phone, (select count(*)::int from orders o where o.customer_id = c.id) as orders
    from customers c
    where c.id <> ${id} and c.phone <> '0000000000' and (
      (${q === ""} and lower(c.name) = lower(${c.name ?? ""}))
      or (${q !== ""} and (c.name ilike ${"%" + q + "%"} or (${digits.length >= 4} and c.phone like ${"%" + digits + "%"})))
    )
    order by c.created_at limit 10`;
  const online = payuConfigured();
  const mobile = tenDigits(c.phone);
  const openOrders = orders.filter((o) => o.open);
  const owedPaise = openOrders.reduce((s, o) => s + Number(o.total), 0);
  const allRef = { kind: "customer" as const, id: c.id };
  const avg = stats.delivered ? Math.round(Number(stats.lifetime) / stats.delivered) : 0;

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/customers" className="text-sm font-semibold text-muted">← Customers</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-[32px] uppercase">{c.name ?? "Guest"}</h1>
          <p className="text-sm text-muted">{c.phone} · <a href={`https://wa.me/${c.phone.replace("+", "")}`} target="_blank" rel="noreferrer" className="font-semibold text-hill underline-offset-2 hover:underline">WhatsApp</a> · <a href={`tel:${c.phone}`} className="font-semibold text-hill">Call</a></p>
        </div>
        {owedPaise > 0 && (
          <div className="rounded-2xl bg-clay/15 p-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted">To collect · {openOrders.length} order{openOrders.length === 1 ? "" : "s"}</p>
            <p className="font-display text-[26px] leading-none">{formatINR(owedPaise)}</p>
            <div className="mt-2">
              <BillActions billHref={`/b/${billToken(allRef)}`} pdfHref={`/b/${billToken(allRef)}/pdf`} mobile={mobile}
                message={billMessage({ ref: allRef, customer: { name: c.name }, duePaise: owedPaise, orders: [...openOrders].reverse().map((o) => ({ number: o.number, createdAt: o.createdAt, total: Number(o.total) })) }, online)} />
            </div>
          </div>
        )}
        <div className="flex gap-3 text-sm">
          <Stat label="Delivered" value={String(stats.delivered)} />
          <Stat label="Spent" value={formatINR(Number(stats.lifetime))} />
          <Stat label="Avg order" value={formatINR(avg)} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <CustomerEditor id={c.id} name={c.name ?? ""} tags={c.tags} notes={c.notes ?? ""} optIn={c.optIn} />
          <div className="mt-4 flex flex-col gap-4">
            <OfferForm id={c.id} kind={c2.kind} percent={c2.pct} itemId={c2.itemId} items={items} />
            <PayLaterForm id={c.id} on={acc.payLater} limitPaise={acc.limitPaise} duesPaise={acc.duesPaise} isOwner={staff.role === "owner"} canCollect />
          </div>
          {faves.length > 0 && (
            <div className="mt-4 rounded-2xl bg-surface p-4">
              <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Favourites</h2>
              <ul className="mt-2 text-sm">{faves.map((f) => <li key={f.name} className="flex justify-between py-1"><span>{f.name}</span><span className="text-muted">×{f.n}</span></li>)}</ul>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-4 lg:col-span-2">
        <section className="rounded-2xl bg-surface p-4">
          <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Saved places</h2>
          {acc.places.length === 0 && <p className="mt-2 text-sm text-muted">None yet — each delivery saves its place.</p>}
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {acc.places.map((p) => (
              <div key={p.id} className="rounded-xl border border-line p-3 text-sm">
                <p className="font-semibold">{p.label ? `${p.label} · ` : ""}{p.propertyName}</p>
                <p className="text-muted">{[p.room, p.stayType].filter(Boolean).join(" · ")}</p>
                {p.lat != null && p.lng != null && <PinMap lat={p.lat} lng={p.lng} height={120} className="mt-2" />}
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-2xl bg-surface p-4">
          <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Same person on another record?</h2>
          <form className="mt-2 flex gap-2">
            <input name="m" defaultValue={q} placeholder="Search name or phone" className="h-9 flex-1 rounded-lg border border-line bg-paper px-3 text-sm" />
            <button className="h-9 rounded-lg bg-ink px-3 text-sm font-semibold text-reversed">Find</button>
          </form>
          {twins.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{q ? "No match." : "No other record with this name."}</p>
          ) : (
            <ul className="mt-2 divide-y divide-line text-sm">
              {twins.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><b>{t.name ?? "Guest"}</b> <span className="text-muted">{t.phone} · {t.orders} order{t.orders === 1 ? "" : "s"}</span></span>
                  <MergeButton keepId={c.id} dupId={t.id} label={`${t.name ?? "Guest"} (${t.phone})`} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <div className="overflow-x-auto rounded-2xl bg-surface">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="px-4 py-3">#</th><th className="px-4 py-3">When</th><th className="px-4 py-3">Items</th><th className="px-4 py-3">Where</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Total</th><th className="px-4 py-3">Bill</th></tr></thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-t border-line align-top">
                  <td className="px-4 py-2.5 font-semibold"><a href={`/o/${o.code}`} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">{o.number}</a></td>
                  <td className="px-4 py-2.5 text-muted">{new Date(o.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}</td>
                  <td className="px-4 py-2.5">{o.items}</td>
                  <td className="px-4 py-2.5 text-muted">{o.where}</td>
                  <td className="px-4 py-2.5">{o.status.replace(/_/g, " ")}{o.mode === "pay_later" && <span className={`ml-1 rounded px-1 text-[10px] font-bold ${o.collected ? "bg-hill/15 text-hill" : "bg-error/10 text-error"}`}>{o.collected ? "tab paid" : "on tab"}</span>}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{formatINR(o.total)}{o.open && <span className="block text-[10px] font-bold text-error">to collect</span>}</td>
                  <td className="px-4 py-2.5">{(() => {
                    const ref = { kind: "order" as const, id: o.id };
                    const t = billToken(ref);
                    return <BillActions size="sm" billHref={`/b/${t}`} pdfHref={`/b/${t}/pdf`} mobile={mobile}
                      message={billMessage({ ref, customer: { name: c.name }, duePaise: o.open ? Number(o.total) : 0, orders: [{ number: o.number, createdAt: o.createdAt, total: Number(o.total) }] }, online)} />;
                  })()}</td>
                </tr>
              ))}
              {orders.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-center text-muted">No orders yet.</td></tr>}
            </tbody>
          </table>
        </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-surface px-3 py-2"><div className="text-[11px] uppercase tracking-wide text-muted">{label}</div><div className="font-display text-[20px]">{value}</div></div>;
}
