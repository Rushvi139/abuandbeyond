"use client";

import { useState, useTransition } from "react";
import { acceptOrder, assignRider, cancelOrder, setStatus } from "@/lib/orders/actions";
import type { OrderView } from "@/lib/orders/queries";
import { STAFF_STATUS_LABEL as STATUS_LABEL, type OrderStatus } from "@/lib/orders/status";
import { directionsUrl, navTarget } from "@/lib/orders/nav";
import { formatINR } from "@/lib/pricing";
import { PrintButton } from "@/components/kitchen/auto-print";
import { clockLabel } from "@/lib/hours";
import { CollectButton } from "@/components/admin/collect-button";
import { PaymentLink } from "@/components/admin/payment-link";
import { orderClock } from "@/lib/orders/clock";
import { PAYMENT_TONE, paymentState } from "@/lib/orders/payment-state";
import { WhatsAppButton, CopyWhatsAppButton } from "@/components/admin/whatsapp-button";
import { VegMark } from "@/components/store/veg-mark";
import { ContactPhones } from "@/components/admin/contact-phones";
import { EditOrderButton } from "@/components/admin/order-editor";
import { BalanceBanner } from "@/components/admin/balance-banner";

const CUISINE: Record<string, string> = { abu: "ABU", italy: "ABU & ITALY", mexico: "ABU & MEXICO", china: "ABU & CHINA", lebanon: "ABU & LEBANON" };
const STATUS_TONE: Record<string, string> = {
  paid: "bg-acid text-ink", accepted: "bg-ink text-reversed", preparing: "bg-clay text-ink", ready: "bg-success text-reversed",
  out_for_delivery: "bg-hill text-reversed", delivered: "bg-line text-ink", cancelled: "bg-error text-reversed", payment_failed: "bg-error text-reversed", pending_payment: "bg-line text-muted",
};

export function minutesSince(iso: string) {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
}

export function OrderCard({ order, riders, role, compact = false, dark = false }: { order: OrderView; riders?: { id: string; name: string }[]; role: string; compact?: boolean; dark?: boolean }) {
  const [pending, start] = useTransition();
  const [prep, setPrep] = useState(20);
  const [err, setErr] = useState<string | null>(null);
  const clock = orderClock(order);
  const ageTone = clock.tone === "late" ? "text-error" : clock.tone === "warn" ? "text-clay" : dark ? "text-kraft" : "text-muted";
  const pay = paymentState(order);
  const run = (fn: () => Promise<void>) => start(async () => { setErr(null); try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : "failed"); } });
  const canKitchen = ["owner", "manager", "kitchen"].includes(role);
  const canRider = ["owner", "manager", "rider"].includes(role);
  const canManage = ["owner", "manager"].includes(role);

  return (
    <article
      className={`flex flex-col gap-3 rounded-2xl p-4 ${dark ? "bg-ink text-reversed" : "bg-surface"} ${
        pending ? "opacity-60" : ""
      } ${order.scheduledFor ? "ring-2 ring-hill" : ""}`}
    >
      <header className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className={`font-display ${compact ? "text-[26px]" : "text-[30px]"}`}>#{order.number}</span>
            {/* Taken on test keys. Once we are live these are the only orders
                the live PayU account will not recognise, so the row has to say so itself. */}
            {order.gatewayEnv === "sandbox" && (
              <span className="rounded-full border border-dashed border-current px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider opacity-80">Sandbox</span>
            )}
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${STATUS_TONE[order.status]}`}>{STATUS_LABEL[order.status as OrderStatus]}</span>
            {/* Paid or not, on every card: the kitchen and rider must never have to guess. */}
            {pay.kind !== "collect" && (
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${PAYMENT_TONE[pay.kind]}`}>{pay.label}</span>
            )}
            {order.editCount > 0 && (
              <span className="rounded-full border border-current px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">Edited{order.editCount > 1 ? ` ×${order.editCount}` : ""}</span>
            )}
          </div>
          <div className={`text-[13px] ${dark ? "text-kraft" : "text-muted"}`}>
            {order.customer.name ?? "Guest"} · {[order.propertyName, order.roomOrLandmark].filter(Boolean).join(", ") || order.stayType}
          </div>
        </div>
        <div className="text-right">
          <div className={`font-display ${clock.minutes === null ? "text-[15px]" : "text-[22px]"} ${ageTone}`}>{clock.text}</div>
          {order.prepMinutes && <div className={`text-[11px] ${dark ? "text-kraft" : "text-muted"}`}>prep {order.prepMinutes}m</div>}
        </div>
      </header>

      {/* The numbers, always: readable and copyable on a desktop with no phone. */}
      {!compact || ["ready", "out_for_delivery"].includes(order.status) ? (
        <ContactPhones phone={order.customer.phone} altPhone={order.altPhone} orderNumber={order.number} dark={dark} />
      ) : null}
      <BalanceBanner orderId={order.id} balancePaise={Number(order.balancePaise)} role={role} dark={dark} />

      <ul className="flex flex-col gap-1.5">
        {order.lines.map((l) => (
          <li key={l.id} className="flex items-start gap-2">
            <span className={`font-display ${compact ? "text-[20px]" : "text-[22px]"} leading-none`}>{l.qty}×</span>
            <div className="flex flex-1 flex-col">
              <span className={`flex items-center gap-1.5 ${compact ? "text-[15px]" : "text-base"} font-semibold`}><VegMark veg={l.isVeg} />{l.name}</span>
              {/* Same as the printed KOT: "Paneer" alone is ambiguous (roll? bowl?). */}
              {l.category && (
                <span className={`text-[11px] font-bold uppercase tracking-wider ${dark ? "text-kraft" : "text-muted"}`}>{l.category}</span>
              )}
              {(l.options.length > 0 || l.addons.length > 0 || l.note) && (
                <span className={`text-[13px] ${dark ? "text-acid" : "text-clay"} font-semibold`}>{[...l.options, ...l.addons.map((a) => "+ " + a), l.note ? `“${l.note}”` : ""].filter(Boolean).join(" · ")}</span>
              )}
            </div>
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${dark ? "bg-paper/15 text-reversed" : "bg-paper text-ink"}`}>{CUISINE[l.cuisine]}</span>
          </li>
        ))}
      </ul>
      {order.notes && <p className={`rounded-xl px-3 py-2 text-[13px] ${dark ? "bg-paper/10" : "bg-paper"}`}>Guest note: {order.notes}</p>}
      {order.paymentMode === "on_delivery" && !order.collectedAt && (
        <p className="rounded-xl bg-acid px-3 py-2 text-[13px] font-bold uppercase tracking-wide text-ink">
          Not paid · collect {formatINR(order.totalPaise)} at the door
        </p>
      )}
      {order.paymentMode === "pay_later" && (
        <p className="rounded-xl bg-paper px-3 py-2 text-[13px] font-bold uppercase tracking-wide text-ink">
          Pay later · on the guest&apos;s tab — nothing to collect
        </p>
      )}
      {order.scheduledFor && (
        <p className="rounded-xl bg-hill px-3 py-2 text-[13px] font-bold uppercase tracking-wide text-reversed">
          Scheduled · deliver {scheduledLabel(order.scheduledFor)}
        </p>
      )}
      {order.kitchenNote && (
        <p className={`rounded-xl px-3 py-2 text-[13px] font-semibold ${dark ? "bg-acid text-ink" : "bg-acid/30"}`}>Note: {order.kitchenNote}</p>
      )}

      <footer className="flex flex-wrap items-center gap-2">
        {order.status === "paid" && canKitchen && (
          <>
            <label className="flex items-center gap-1 text-xs font-semibold">
              Prep
              <select value={prep} onChange={(e) => setPrep(Number(e.target.value))} className={`h-10 rounded-lg px-2 text-sm ${dark ? "bg-paper text-ink" : "border border-line bg-surface"}`}>
                {[10, 15, 20, 25, 30, 40, 50, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
            </label>
            <button onClick={() => run(() => acceptOrder(order.id, prep))} className="h-10 flex-1 rounded-xl bg-clay px-4 text-sm font-bold text-ink">Accept</button>
            <CopyWhatsAppButton
              phone={order.customer.phone}
              dark={dark}
              label="Confirm →WA"
              text={`Hi${order.customer.name ? " " + order.customer.name.split(" ")[0] : ""}! 🙌 Your order #${order.number} from Abu & Beyond is confirmed and we'll start cooking in a bit. Estimated delivery: ${prep} mins. Track here: https://abuandbeyond.in/o/${order.code}`}
            />
          </>
        )}
        {order.status === "accepted" && canKitchen && <button onClick={() => run(() => setStatus(order.id, "preparing"))} className="h-10 flex-1 rounded-xl bg-clay px-4 text-sm font-bold text-ink">Start cooking</button>}
        {order.status === "preparing" && canKitchen && <button onClick={() => run(() => setStatus(order.id, "ready"))} className="h-10 flex-1 rounded-xl bg-success px-4 text-sm font-bold text-reversed">Ready & packed</button>}
        {order.status === "ready" && canRider && <button onClick={() => run(() => setStatus(order.id, "out_for_delivery"))} className="h-10 flex-1 rounded-xl bg-hill px-4 text-sm font-bold text-reversed">Picked up</button>}
        {order.status === "out_for_delivery" && canRider && <button onClick={() => run(() => setStatus(order.id, "delivered"))} className="h-10 flex-1 rounded-xl bg-success px-4 text-sm font-bold text-reversed">Delivered</button>}
        {canManage && riders && ["paid", "accepted", "preparing", "ready"].includes(order.status) && (
          <select value={order.rider?.id ?? ""} onChange={(e) => run(() => assignRider(order.id, e.target.value || null))} className="h-10 rounded-lg border border-line bg-surface px-2 text-sm">
            <option value="">Rider…</option>
            {riders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        {canManage && ["paid", "accepted", "preparing", "ready"].includes(order.status) && <EditOrderButton orderId={order.id} dark={dark} />}
        {canManage && ["paid", "accepted", "preparing"].includes(order.status) && (
          <button onClick={() => { const r = prompt("Reason for cancelling (customer is refunded):"); if (r) run(() => cancelOrder(order.id, r)); }} className="h-10 rounded-xl px-3 text-xs font-semibold text-error">Cancel</button>
        )}
        {/* A rider at the gate with no answer on the phone. Opens WhatsApp
            with the order number already typed. */}
        {(order.status === "ready" || order.status === "out_for_delivery") && (
          <WhatsAppButton
            phone={order.customer.phone}
            dark={dark}
            text={`Hi${order.customer.name ? " " + order.customer.name.split(" ")[0] : ""}, this is Abu & Beyond. Your order #${order.number} is on the way to ${[order.propertyName, order.roomOrLandmark].filter(Boolean).join(", ") || "you"}.`}
          />
        )}

        {canManage && order.status === "pending_payment" && order.gatewayOrderId && <PaymentLink code={order.code} />}
        {canKitchen && <PrintButton orderId={order.id} printed={order.kotPrintedAt != null} />}
        {/* Only whoever actually handles the money, and only once the food has
            left the kitchen. A cook tapping this marks cash received that
            nobody is holding, and the evening count never balances again. */}
        {order.paymentMode === "on_delivery" && canRider &&
          ["ready", "out_for_delivery", "delivered"].includes(order.status) && (
          <CollectButton orderId={order.id} amountPaise={order.totalPaise} collected={order.collectedAt != null} />
        )}

        {/* Always offer directions, by the rule in lib/orders/nav.ts:
            precise pin, then the hotel's Google place, then a rough pin,
            then the typed address. A rider on a bike should never have to
            retype an address. */}
        {order.stayType !== "other" && (
          <a
            href={directionsUrl(order)}
            target="_blank"
            rel="noreferrer"
            className={`h-10 rounded-xl px-3 text-xs font-semibold leading-10 ${dark ? "bg-paper/15" : "bg-paper"}`}
          >
            {navTarget(order).label ? `Navigate · ${navTarget(order).label}` : "Navigate"}
          </a>
        )}
        <span className={`ml-auto text-sm font-bold ${dark ? "text-kraft" : ""}`}>{formatINR(order.totalPaise)}</span>
      </footer>
      {err && <p className="text-xs font-semibold text-error">{err}</p>}
    </article>
  );
}

/** "9:30 PM", or "tomorrow 1:00 PM" when it is not today in Kolkata. */
function scheduledLabel(iso: string): string {
  const at = new Date(iso);
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
  const prefix = day(at) === day(new Date()) ? "" : "tomorrow ";
  return prefix + clockLabel(at);
}
