"use client";

import { useState, useTransition } from "react";
import { saveMessageSettings, sendTestMessages } from "@/lib/whatsapp/admin-actions";
import type { MessageSettings, Mode, OrderKind } from "@/lib/whatsapp/rules";

const MODES: { value: Mode; label: string; sub: string }[] = [
  { value: "off", label: "Off", sub: "Nobody gets a message." },
  { value: "test", label: "Only my test numbers", sub: "Real orders from other guests send nothing." },
  { value: "live", label: "On for guests", sub: "Every guest who orders, unless they asked us to stop." },
];
const KINDS: { value: OrderKind; label: string }[] = [
  { value: "order_confirmed", label: "Order confirmed" },
  { value: "order_delivered", label: "Delivered, with the Google review link" },
  { value: "order_on_the_way", label: "On the way (optional)" },
  { value: "collect_at_door", label: "Amount to keep ready, pay on delivery only (optional)" },
];

/** Admin → WhatsApp: who gets order messages, which ones, and a test. */
export function WhatsAppSettings({ current, connected }: { current: MessageSettings; connected: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const r = await saveMessageSettings(fd);
          setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: "Saved." });
        });
      }}
      className="flex max-w-xl flex-col gap-4 rounded-2xl bg-surface p-4"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">Who gets messages</legend>
        {MODES.map((m) => (
          <label key={m.value} className="flex items-start gap-2 text-sm">
            <input type="radio" name="mode" value={m.value} defaultChecked={current.mode === m.value} className="mt-0.5 h-4 w-4 accent-clay" />
            <span><b>{m.label}</b> <span className="text-muted">{m.sub}</span></span>
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Test numbers
        <input name="numbers" defaultValue={current.testNumbers.join(", ")} placeholder="Your own mobile, 10 digits" className="h-10 rounded-xl border border-line bg-paper px-3 text-sm font-normal" />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">Which messages</legend>
        {KINDS.map((k) => (
          <label key={k.value} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="kinds" value={k.value} defaultChecked={current.kinds.includes(k.value)} className="h-4 w-4 accent-clay" /> {k.label}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button disabled={pending} className="h-10 rounded-xl bg-ink px-4 text-sm font-semibold text-reversed disabled:opacity-50">{pending ? "Working…" : "Save"}</button>
        <button
          type="button"
          disabled={pending || !connected}
          onClick={() =>
            start(async () => {
              const r = await sendTestMessages();
              setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: `${r.queued} test message${r.queued === 1 ? "" : "s"} on the way. Refresh this page in a minute to see the result.` });
            })
          }
          className="h-10 rounded-xl border-[1.5px] border-ink px-4 text-sm font-semibold disabled:opacity-40"
        >
          Send a test to my numbers
        </button>
      </div>
      {msg && <p role="alert" className={`text-sm font-semibold ${msg.ok ? "text-success" : "text-error"}`}>{msg.text}</p>}
    </form>
  );
}
