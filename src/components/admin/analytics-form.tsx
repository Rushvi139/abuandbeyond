"use client";

import { useState, useTransition } from "react";
import { saveAnalyticsId } from "@/lib/crm/actions";

/** The one box the owner fills to turn Google Analytics on (or empties to turn it off). */
export function AnalyticsForm({ current }: { current: string | null }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      action={(fd) =>
        start(async () => {
          const r = await saveAnalyticsId(fd);
          setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: fd.get("gaId") ? String(fd.get("gaId")).toUpperCase().startsWith("GTM-") ? "Saved. Tag Manager now loads on every guest page." : "Saved. Visits show in Google Analytics → Reports → Realtime within a minute." : "Turned off." });
        })
      }
      className="flex max-w-xl flex-wrap items-center gap-2 rounded-2xl bg-surface p-4"
    >
      <input name="gaId" defaultValue={current ?? ""} placeholder="G-XXXXXXXXXX or GTM-XXXXXXX" className="h-10 w-64 rounded-xl border border-line bg-paper px-3 font-mono text-sm uppercase" />
      <button disabled={pending} className="h-10 rounded-xl bg-ink px-4 text-sm font-semibold text-reversed disabled:opacity-50">{pending ? "Saving…" : "Save"}</button>
      <span className={`text-xs ${current ? "font-semibold text-success" : "text-muted"}`}>{current ? "On" : "Off"}</span>
      {msg && <p role="alert" className={`w-full text-xs font-semibold ${msg.ok ? "text-success" : "text-error"}`}>{msg.text}</p>}
    </form>
  );
}
