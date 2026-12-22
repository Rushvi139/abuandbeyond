import Link from "next/link";
import { Reorder } from "@/components/store/reorder";
import { SignInByPhone, SignOut } from "@/components/store/account-forms";
import { currentCustomer, pastOrders } from "@/lib/customers/session";
import { formatINR } from "@/lib/pricing";
import { StoreNav } from "@/components/store/store-nav";
import { RibbonSlot } from "@/components/store/ribbon-slot";
import { MyPlaces } from "@/components/store/my-places";
import { PayDuesButton } from "@/components/store/dues";
import { accountOf } from "@/lib/customers/account";
import { describeOffer } from "@/lib/customers/offer";
import { settleDues } from "@/lib/payments/dues-flow";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "My account · Abu & Beyond" };

const STATUS: Record<string, string> = {
  paid: "Confirmed", accepted: "In the kitchen", preparing: "In the kitchen", ready: "Ready",
  out_for_delivery: "On the way", delivered: "Delivered", cancelled: "Cancelled", refunded: "Refunded",
};

const DUES_NOTE: Record<string, string> = {
  paid: "Thank you — your dues are paid and pay later is open again.",
  pending: "PayU is still confirming your payment. This page updates once it does.",
  failed: "That payment didn't go through. Nothing was taken; try again below.",
};

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ dues?: string }> }) {
  const { dues } = await searchParams;
  const me = await currentCustomer();
  if (me) {
    // A dues payment the return and webhook both missed: ask PayU again now.
    const stuck = await db()<{ txnid: string }[]>`select txnid from dues_payments where customer_id = ${me.id} and status = 'pending'
      and created_at between now() - interval '2 days' and now() - interval '1 minute' order by created_at desc limit 3`;
    for (const s of stuck) await settleDues(s.txnid).catch(() => null);
  }
  const [orders, acc] = me ? await Promise.all([pastOrders(me.id), accountOf(me.id)]) : [[], null];

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-paper pb-28">
      <RibbonSlot />
      <header className="px-5 pt-5">
        <h1 className="font-display text-[34px] uppercase leading-none tracking-tight">My account</h1>
      </header>

      {!me ? (
        <div className="px-5">
          <p className="mt-4 text-[15px] text-muted">
            We don&apos;t ask you to make a password. Order once and this phone remembers you — or find your orders with the number you used.
          </p>
          <div className="mt-5 rounded-2xl bg-surface p-4">
            <SignInByPhone />
          </div>
          <Link href="/" className="mt-5 flex h-14 items-center justify-center rounded-2xl bg-clay text-base font-bold text-ink">
            See the menu
          </Link>
        </div>
      ) : (
        <>
          <section className="mx-5 mt-4 rounded-2xl bg-surface p-4">
            <p className="font-display text-[26px] uppercase leading-none">{me.name ?? "Guest"}</p>
            <p className="mt-1.5 text-[15px] text-muted">+91 {me.phone.replace(/^\+91/, "")}</p>
            <div className="mt-3 flex gap-5 text-sm">
              <span><b className="font-display text-[18px]">{me.orders}</b> order{me.orders === 1 ? "" : "s"}</span>
              <span><b className="font-display text-[18px]">{formatINR(me.spentPaise)}</b> with us</span>
            </div>
            {acc?.offer && <p className="mt-3 rounded-xl bg-acid/40 px-3 py-2 text-sm font-semibold">Your offer: {describeOffer(acc.offer)}</p>}
            <SignOut />
          </section>

          {dues && DUES_NOTE[dues] && <p role="status" className="mx-5 mt-3 rounded-xl bg-hill/10 px-4 py-3 text-sm font-semibold">{DUES_NOTE[dues]}</p>}

          {acc?.payLater && (
            <section className="mx-5 mt-4 rounded-2xl bg-surface p-4">
              <h2 className="font-display text-[20px] uppercase tracking-wide">Pay later</h2>
              <p className="mt-1 text-[15px]">
                <b>{formatINR(acc.duesPaise, { decimals: true })}</b> due · limit {formatINR(acc.limitPaise)}
              </p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
                <div className={`h-full ${acc.duesPaise >= acc.limitPaise ? "bg-error" : "bg-hill"}`} style={{ width: `${Math.min(100, (acc.duesPaise / Math.max(1, acc.limitPaise)) * 100)}%` }} />
              </div>
              {acc.duesPaise >= acc.limitPaise && <p className="mt-2 text-sm font-semibold text-error">Your tab is full. Clear it to order on pay later again.</p>}
              {acc.duesPaise > 0 && <PayDuesButton duesPaise={acc.duesPaise} className="mt-3 w-full" />}
            </section>
          )}

          <section className="px-5">
            <h2 className="mb-2 mt-6 font-display text-[20px] uppercase tracking-wide">Saved places</h2>
            <MyPlaces places={(acc?.places ?? []).map((p) => ({ id: p.id, label: p.label, propertyName: p.propertyName, room: p.room, lat: p.lat, lng: p.lng }))} />
          </section>

          <section className="px-5">
            <h2 className="mb-2 mt-6 font-display text-[20px] uppercase tracking-wide">Order history</h2>
            {orders.length === 0 && <p className="rounded-2xl bg-surface p-5 text-center text-sm text-muted">No orders yet. The first one is on its way, we hope.</p>}
            <div className="flex flex-col gap-3">
              {orders.map((o) => (
                <article key={o.id} className="rounded-2xl bg-surface p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <Link href={`/o/${o.code}`} className="font-semibold underline-offset-2 hover:underline">#{o.number}</Link>
                    <span className="text-xs uppercase tracking-wide text-muted">{STATUS[o.status] ?? o.status.replace(/_/g, " ")}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {new Date(o.placedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}
                  </p>
                  <p className="mt-2 text-[15px]">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="font-bold">{formatINR(o.totalPaise)}</span>
                    <Reorder items={o.items} />
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
      <StoreNav active="account" />
    </div>
  );
}
