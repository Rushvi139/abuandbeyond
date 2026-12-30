"use client";

import { useState, useTransition } from "react";
import { checkConnection, connectNumber } from "@/lib/whatsapp/admin-actions";

/** Admin → WhatsApp, direct-to-Meta only: the connection step Meta has no button for. */
export function WhatsAppConnect() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ error?: string; text?: string } | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        start(async () => {
          setMsg(await connectNumber(fd));
          form.reset();
        });
      }}
      className="flex max-w-xl flex-wrap items-center gap-2 rounded-2xl bg-surface p-4"
    >
      <button type="button" disabled={pending} onClick={() => start(async () => setMsg(await checkConnection()))} className="h-10 rounded-xl border-[1.5px] border-ink px-4 text-sm font-semibold disabled:opacity-40">
        Check connection
      </button>
      <input name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} aria-label="6-digit WhatsApp PIN" placeholder="6-digit PIN" className="h-10 w-32 rounded-xl border border-line bg-paper px-3 text-sm" />
      <button disabled={pending} className="h-10 rounded-xl bg-ink px-4 text-sm font-semibold text-reversed disabled:opacity-50">{pending ? "Working…" : "Connect this number"}</button>
      <p className="w-full text-xs text-muted">Connect once, after adding your number in Meta. Pick any 6-digit PIN, or use the number&apos;s own if it already has one, and keep it safe. It isn&apos;t saved here.</p>
      {msg && <p role="alert" className={`w-full text-sm font-semibold ${msg.error ? "text-error" : "text-success"}`}>{msg.error ?? msg.text}</p>}
    </form>
  );
}
