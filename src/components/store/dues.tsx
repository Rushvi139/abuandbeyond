"use client";

import { useState } from "react";
import { formatINR } from "@/lib/pricing";
import { submitPayuForm, type PayuForm } from "@/lib/payments/payu-client";

/** Starts a PayU payment for the guest's whole tab; the server works out the amount. */
export function PayDuesButton({ duesPaise, className = "" }: { duesPaise: number; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={busy || duesPaise <= 0}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          const r = await fetch("/api/account/dues", { method: "POST" }).then((x) => x.json()).catch(() => ({ ok: false, error: "Network trouble. Try again." }));
          if (r.ok) submitPayuForm(r.payu as PayuForm);
          else {
            setErr(r.error ?? "Couldn't open payment.");
            setBusy(false);
          }
        }}
        className={`h-12 rounded-xl bg-clay px-4 text-[15px] font-bold text-ink disabled:opacity-50 ${className}`}
      >
        {busy ? "Opening payment…" : `Pay ${formatINR(duesPaise, { decimals: true })} now`}
      </button>
      {err && <p role="alert" className="text-sm font-semibold text-error">{err}</p>}
    </div>
  );
}

/** The pop-up when a guest's tab is full: pay it off here and pay later opens again. */
export function DuesDialog({ duesPaise, limitPaise, onClose }: { duesPaise: number; limitPaise: number; onClose: () => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="dues-title" className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-3 sm:items-center">
      <div className="w-full max-w-sm rounded-[22px] bg-paper p-5">
        <h2 id="dues-title" className="font-display text-[26px] uppercase leading-none">Your tab is full</h2>
        <p className="mt-2 text-[15px]">
          <b>{formatINR(duesPaise, { decimals: true })}</b> due on pay later (limit {formatINR(limitPaise)}). Clear it now and you can order on your tab again
          straight away.
        </p>
        <PayDuesButton duesPaise={duesPaise} className="mt-4 w-full" />
        <button type="button" onClick={onClose} className="mt-2 h-11 w-full text-sm font-semibold text-muted">
          Not now — I&apos;ll pay for this order instead
        </button>
      </div>
    </div>
  );
}
