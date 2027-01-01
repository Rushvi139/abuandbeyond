import Link from "next/link";
import { BillActions, WaButton } from "@/components/admin/bill-actions";
import { requireRole } from "@/lib/auth";
import { billMessage, billToken } from "@/lib/bills";
import { pendingGuests, pendingHotels } from "@/lib/collections";
import { tenDigits } from "@/lib/customers/offer";
import { payuConfigured } from "@/lib/payments/payu";
import { formatINR } from "@/lib/pricing";
import { SITE_URL } from "@/lib/seo";

export const dynamic = "force-dynamic";

const d = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const daysAgo = (s: string) => Math.floor((Date.now() - new Date(s).getTime()) / 86_400_000);

/**
 * Who owes the kitchen money, and a bill to send each of them. The cash figure
 * is the same one Accounts shows as "To collect now" (lib/collections.ts).
 */
export default async function PendingCollections({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireRole(["owner", "manager"], "/admin/customers/pending");
  const { show } = await searchParams;
  const [guests, hotels] = await Promise.all([pendingGuests(), pendingHotels()]);
  const online = payuConfigured();
  const cash = guests.reduce((s, g) => s + g.cashPaise, 0);
  const tab = guests.reduce((s, g) => s + g.tabPaise, 0);
  const hotel = hotels.reduce((s, h) => s + h.totalPaise, 0);
  const list = show === "cash" ? guests.filter((g) => g.cashPaise > 0) : show === "tab" ? guests.filter((g) => g.tabPaise > 0) : guests;

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/customers" className="text-sm font-semibold text-muted">← Customers</Link>
      <div>
        <h1 className="font-display text-[32px] uppercase">Pending collections</h1>
        <p className="text-sm text-muted">Money still to come in. Send each guest their bill on WhatsApp{online ? " — they can pay it online from the link" : ""}.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Card label="Total to collect" value={formatINR(cash + tab + hotel)} strong />
        <Card label="Cash not collected" value={formatINR(cash)} note="same as Accounts · To collect now" href="?show=cash" active={show === "cash"} />
        <Card label="Pay-later tabs" value={formatINR(tab)} href="?show=tab" active={show === "tab"} />
        <Card label="Hotels (B2B)" value={formatINR(hotel)} href="#hotels" />
      </div>

      <section className="overflow-x-auto rounded-2xl bg-surface">
        <div className="flex items-center justify-between px-4 pt-4">
          <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Guests · {list.length}</h2>
          {show && <Link href="/admin/customers/pending" className="text-xs font-semibold text-muted underline">Show all</Link>}
        </div>
        <table className="mt-2 w-full min-w-[760px] text-sm tabular-nums">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr><th className="px-4 py-2">Guest</th><th className="px-4 py-2 text-right">Cash</th><th className="px-4 py-2 text-right">Tab</th><th className="px-4 py-2 text-right">Total</th><th className="px-4 py-2">Oldest</th><th className="px-4 py-2">Send bill</th></tr>
          </thead>
          <tbody>
            {list.map((g) => {
              const ref = { kind: "customer" as const, id: g.id };
              const token = billToken(ref);
              const msg = billMessage({ ref, customer: { name: g.name }, duePaise: g.totalPaise, orders: g.list }, online);
              const age = daysAgo(g.oldest);
              return (
                <tr key={g.id} className="border-t border-line align-middle">
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/customers/${g.id}`} className="font-semibold hover:underline">{g.name ?? "Guest"}</Link>
                    <span className="block text-[12px] text-muted">{g.phone} · {g.orders} order{g.orders === 1 ? "" : "s"}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right">{g.cashPaise ? formatINR(g.cashPaise) : "—"}</td>
                  <td className="px-4 py-2.5 text-right">{g.tabPaise ? formatINR(g.tabPaise) : "—"}</td>
                  <td className="px-4 py-2.5 text-right font-bold">{formatINR(g.totalPaise)}</td>
                  <td className={`px-4 py-2.5 ${age >= 7 ? "font-semibold text-error" : "text-muted"}`}>{d(g.oldest)}{age >= 1 ? ` · ${age}d` : ""}</td>
                  <td className="px-4 py-2.5">
                    <BillActions size="sm" billHref={`/b/${token}`} pdfHref={`/b/${token}/pdf`} mobile={tenDigits(g.phone)} message={msg} />
                  </td>
                </tr>
              );
            })}
            {list.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted">Nothing to collect. 🎉</td></tr>}
          </tbody>
        </table>
      </section>

      <section id="hotels" className="overflow-x-auto rounded-2xl bg-surface">
        <h2 className="px-4 pt-4 text-xs font-bold uppercase tracking-wide text-muted">Hotels on account · {hotels.length}</h2>
        <table className="mt-2 w-full min-w-[720px] text-sm tabular-nums">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr><th className="px-4 py-2">Hotel</th><th className="px-4 py-2 text-right">Not billed yet</th><th className="px-4 py-2 text-right">Billed, unpaid</th><th className="px-4 py-2 text-right">Total</th><th className="px-4 py-2">Oldest</th><th className="px-4 py-2"></th></tr>
          </thead>
          <tbody>
            {hotels.map((h) => {
              const link = h.viewToken ? `${SITE_URL}/p/${h.viewToken}` : null;
              const msg = `Namaste${h.contact ? " " + h.contact.split(" ")[0] : ""} 🙏\n\nYour Abu & Beyond account for ${h.name}: *₹${(h.totalPaise / 100).toLocaleString("en-IN")}* for ${h.orders} orders.${link ? `\n\nOrders and statements: ${link}` : ""}\n\nQuestions? +91 94626 12045`;
              const mobile = tenDigits(h.phone);
              return (
                <tr key={h.id} className="border-t border-line">
                  <td className="px-4 py-2.5"><Link href={`/admin/partners/${h.id}`} className="font-semibold hover:underline">{h.name}</Link><span className="block text-[12px] text-muted">{h.orders} orders{h.contact ? ` · ${h.contact}` : ""}</span></td>
                  <td className="px-4 py-2.5 text-right">{h.unbilledPaise ? formatINR(h.unbilledPaise) : "—"}</td>
                  <td className="px-4 py-2.5 text-right">{h.billedPaise ? formatINR(h.billedPaise) : "—"}</td>
                  <td className="px-4 py-2.5 text-right font-bold">{formatINR(h.totalPaise)}</td>
                  <td className="px-4 py-2.5 text-muted">{d(h.oldest)}</td>
                  <td className="px-4 py-2.5">
                    <span className="inline-flex gap-1.5">
                      <Link href={`/admin/partners/${h.id}`} className="inline-flex h-8 items-center rounded-lg bg-paper px-2.5 text-[12px] font-semibold">Statement</Link>
                      {mobile && <WaButton mobile={mobile} message={msg} />}
                    </span>
                  </td>
                </tr>
              );
            })}
            {hotels.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted">No hotel orders waiting on payment.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Card({ label, value, note, href, active, strong }: { label: string; value: string; note?: string; href?: string; active?: boolean; strong?: boolean }) {
  const inner = (
    <>
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 font-display leading-none ${strong ? "text-[30px]" : "text-[24px]"}`}>{value}</p>
      {note && <p className="mt-1 text-[11px] text-muted">{note}</p>}
    </>
  );
  const cls = `rounded-2xl p-4 ${active ? "bg-ink text-reversed" : strong ? "bg-acid/40" : "bg-surface"}`;
  return href ? <Link href={href} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>;
}
