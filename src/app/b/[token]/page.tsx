import Image from "next/image";
import { notFound } from "next/navigation";
import { PayBillButton } from "@/components/store/pay-bill";
import { loadBill, parseBillToken } from "@/lib/bills";
import { db } from "@/lib/db";
import { LEGAL } from "@/lib/legal";
import { settleDues } from "@/lib/payments/dues-flow";
import { payuConfigured } from "@/lib/payments/payu";
import { formatINR } from "@/lib/pricing";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your bill — Abu & Beyond", robots: { index: false, follow: false } };

const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const NOTE: Record<string, string> = {
  paid: "Thank you — payment received. This bill is paid.",
  pending: "Your payment is being confirmed. Refresh in a minute.",
  failed: "The payment didn't go through. No money was taken — try again.",
};

/** A guest's bill, opened from a WhatsApp link. No login: the signed link is the key. */
export default async function BillPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ paid?: string }> }) {
  const { token } = await params;
  const { paid } = await searchParams;
  const ref = parseBillToken(token);
  if (!ref) notFound();
  // A payment the return and webhook both missed: ask PayU again now.
  const stuck = await db()<{ txnid: string }[]>`select txnid from dues_payments where return_path = ${`/b/${token}`} and status = 'pending' and created_at > now() - interval '2 days'`;
  for (const s of stuck) await settleDues(s.txnid).catch(() => null);
  const bill = await loadBill(ref);
  if (!bill) notFound();
  const totals = bill.orders.reduce(
    (a, o) => ({ sub: a.sub + o.subtotal, disc: a.disc + o.discount, gst: a.gst + o.gst, del: a.del + o.delivery, tot: a.tot + o.total }),
    { sub: 0, disc: 0, gst: 0, del: 0, tot: 0 },
  );

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6">
      {paid && NOTE[paid] && <p role="status" className="rounded-xl bg-hill/10 px-4 py-3 text-sm font-semibold print:hidden">{NOTE[paid]}</p>}
      <article className="rounded-2xl bg-surface p-5 print:bg-white">
        <header className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <Image src="/brand/patch-primary.png" alt="Abu & Beyond" width={88} height={88} className="h-16 w-auto" />
            <p className="mt-2 text-[12px] text-muted">The Global Kitchen · Mount Abu<br />{LEGAL.address}<br />{LEGAL.support.phoneDisplay}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Bill {bill.number}</p>
            <p className="mt-1 text-[15px] font-bold">{bill.customer.name ?? "Guest"}</p>
            <p className="text-[13px] text-muted">+91 ••••• {bill.customer.phone.slice(-5)}</p>
            <p className="mt-1 text-[12px] text-muted">{when(bill.issuedAt)}</p>
          </div>
        </header>

        {bill.orders.length === 0 ? (
          <p className="py-8 text-center text-muted">Nothing due — you&apos;re all clear. Thank you!</p>
        ) : (
          bill.orders.map((o) => (
            <section key={o.id} className="border-b border-line py-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-bold">Order #{o.number} <span className="font-normal text-muted">· {when(o.createdAt)}</span></p>
                {!o.open && <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-bold text-success">Paid</span>}
              </div>
              {o.place && <p className="text-[13px] text-muted">{o.place}</p>}
              <table className="mt-2 w-full text-sm tabular-nums">
                <tbody>
                  {o.items.map((i, k) => (
                    <tr key={k}><td className="py-0.5">{i.qty} × {i.name}</td><td className="py-0.5 text-right">{formatINR(i.line, { decimals: true })}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))
        )}

        {bill.orders.length > 0 && (
          <table className="mt-3 w-full text-sm tabular-nums">
            <tbody>
              <tr><td className="py-0.5 text-muted">Items</td><td className="py-0.5 text-right">{formatINR(totals.sub, { decimals: true })}</td></tr>
              {totals.disc > 0 && <tr><td className="py-0.5 text-muted">Discount</td><td className="py-0.5 text-right">− {formatINR(totals.disc, { decimals: true })}</td></tr>}
              {totals.gst > 0 && <tr><td className="py-0.5 text-muted">GST</td><td className="py-0.5 text-right">{formatINR(totals.gst, { decimals: true })}</td></tr>}
              {totals.del > 0 && <tr><td className="py-0.5 text-muted">Delivery</td><td className="py-0.5 text-right">{formatINR(totals.del, { decimals: true })}</td></tr>}
              <tr className="border-t-2 border-ink text-[16px] font-bold"><td className="pt-2">Total</td><td className="pt-2 text-right">{formatINR(totals.tot, { decimals: true })}</td></tr>
              <tr className="font-bold"><td className="pt-1">{bill.duePaise > 0 ? "To pay" : "Paid"}</td><td className="pt-1 text-right">{formatINR(bill.duePaise > 0 ? bill.duePaise : totals.tot, { decimals: true })}</td></tr>
            </tbody>
          </table>
        )}
      </article>

      {bill.duePaise > 0 && payuConfigured() && <PayBillButton token={token} duePaise={bill.duePaise} />}
      {bill.orders.length > 0 && (
        <a href={`/b/${token}/pdf`} className="flex h-11 items-center justify-center rounded-xl border border-ink text-sm font-semibold print:hidden">Download PDF</a>
      )}
    </main>
  );
}
