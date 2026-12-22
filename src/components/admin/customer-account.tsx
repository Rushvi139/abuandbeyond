"use client";

import { useState, useTransition } from "react";
import { mergeCustomers, recordDuesReceived, setCustomerOffer, setPayLater } from "@/lib/crm/actions";
import { formatINR } from "@/lib/pricing";

type Item = { id: string; name: string; category: string };

export function OfferForm({ id, kind, percent, itemId, items }: { id: string; kind: string | null; percent: number | null; itemId: string | null; items: Item[] }) {
  const [k, setK] = useState(kind ?? "none");
  const [pct, setPct] = useState(String(percent ?? 10));
  const [item, setItem] = useState(itemId ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const field = "h-10 rounded-xl border border-line bg-paper px-3 text-sm";
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
      <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Standing offer</h2>
      <div className="flex flex-wrap gap-1.5">
        {[
          ["none", "None"],
          ["percent", "% off every order"],
          ["free_item", "Free item every order"],
        ].map(([v, l]) => (
          <button key={v} type="button" aria-pressed={k === v} onClick={() => setK(v)} className={`h-8 rounded-full px-3 text-xs font-semibold ${k === v ? "bg-ink text-reversed" : "border border-line bg-paper"}`}>
            {l}
          </button>
        ))}
      </div>
      {k === "percent" && (
        <label className="flex items-center gap-2 text-sm">
          <input value={pct} onChange={(e) => setPct(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" className={`${field} w-16 text-right`} /> % off the food
        </label>
      )}
      {k === "free_item" && (
        <select value={item} onChange={(e) => setItem(e.target.value)} className={field}>
          <option value="">Pick the free item…</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>{i.name} · {i.category}</option>
          ))}
        </select>
      )}
      <p className="text-[12px] text-muted">Applied on every order from their number — online only from their own phone. A coupon never stacks on top; the bigger one wins.</p>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setCustomerOffer(id, k === "percent" ? { kind: k, percent: pct } : k === "free_item" ? { kind: k, itemId: item } : { kind: "none" });
            setMsg(r.error ?? "Saved");
          })
        }
        className="h-10 rounded-xl bg-ink text-sm font-semibold text-reversed disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save offer"}
      </button>
      {msg && <p className={`text-sm font-semibold ${msg === "Saved" ? "text-hill" : "text-error"}`}>{msg}</p>}
    </div>
  );
}

export function PayLaterForm({ id, on, limitPaise, duesPaise, isOwner, canCollect }: { id: string; on: boolean; limitPaise: number; duesPaise: number; isOwner: boolean; canCollect: boolean }) {
  const [enabled, setEnabled] = useState(on);
  const [limit, setLimit] = useState(String(limitPaise / 100));
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
      <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Pay later</h2>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={enabled} disabled={!isOwner} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4 accent-clay" />
        Can order now, pay later
      </label>
      <label className="flex items-center gap-2 text-sm">
        Limit ₹
        <input value={limit} disabled={!isOwner} onChange={(e) => setLimit(e.target.value.replace(/[^\d]/g, "").slice(0, 5))} inputMode="numeric" className="h-10 w-24 rounded-xl border border-line bg-paper px-3 text-right text-sm" />
      </label>
      <p className="text-sm">
        Due now: <b>{formatINR(duesPaise, { decimals: true })}</b>
        {duesPaise >= limitPaise && on && <span className="ml-1 font-semibold text-error">· tab full, ordering on pay later is stopped</span>}
      </p>
      {isOwner ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => { const r = await setPayLater(id, enabled, Number(limit || 0)); setMsg(r.error ?? "Saved"); })}
          className="h-10 rounded-xl bg-ink text-sm font-semibold text-reversed disabled:opacity-50"
        >
          Save pay later
        </button>
      ) : (
        <p className="text-[12px] text-muted">Only the owner can switch pay later on or change the limit.</p>
      )}
      {canCollect && duesPaise > 0 && (
        <div className="flex gap-2">
          {(["cash", "upi"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={pending}
              onClick={() => {
                if (!confirm(`Mark ${formatINR(duesPaise, { decimals: true })} received by ${m.toUpperCase()}?`)) return;
                start(async () => { const r = await recordDuesReceived(id, m); setMsg(r.error ?? `Cleared ${r.cleared} order(s)`); });
              }}
              className="h-10 flex-1 rounded-xl border-2 border-ink text-sm font-semibold disabled:opacity-50"
            >
              Received in {m === "cash" ? "cash" : "UPI"}
            </button>
          ))}
        </div>
      )}
      {msg && <p className={`text-sm font-semibold ${msg.startsWith("Saved") || msg.startsWith("Cleared") ? "text-hill" : "text-error"}`}>{msg}</p>}
    </div>
  );
}

export function MergeButton({ keepId, dupId, label }: { keepId: string; dupId: string; label: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!confirm(`Merge ${label} into this customer? Their orders move here and the duplicate is removed. This can't be undone.`)) return;
          start(async () => { const r = await mergeCustomers(keepId, dupId); setErr(r.error ?? null); });
        }}
        className="h-8 rounded-lg border border-ink px-3 text-xs font-semibold disabled:opacity-50"
      >
        {pending ? "Merging…" : "Merge into this one"}
      </button>
      {err && <span className="text-xs text-error">{err}</span>}
    </span>
  );
}
