"use client";

import { useState } from "react";
import { formatINR } from "@/lib/pricing";
import { submitPayuForm, type PayuForm } from "@/lib/payments/payu-client";

export function PayBillButton({ token, duePaise }: { token: string; duePaise: number }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1 print:hidden">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          const r = await fetch(`/api/bill/${token}/pay`, { method: "POST" }).then((x) => x.json()).catch(() => ({ ok: false, error: "Network trouble. Try again." }));
          if (r.ok) submitPayuForm(r.payu as PayuForm);
          else { setErr(r.error ?? "Couldn't open payment."); setBusy(false); }
        }}
        className="h-12 w-full rounded-xl bg-clay px-4 text-[15px] font-bold text-ink disabled:opacity-50"
      >
        {busy ? "Opening payment…" : `Pay ${formatINR(duePaise, { decimals: true })} now`}
      </button>
      {err && <p role="alert" className="text-sm font-semibold text-error">{err}</p>}
    </div>
  );
}
