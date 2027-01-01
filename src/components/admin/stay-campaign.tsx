"use client";

import { useState, useTransition } from "react";
import { logOutreach } from "@/lib/admin/stay-outreach";

/**
 * WhatsApp has no safe bulk send from a personal or business-app number:
 * blasting a list gets the number banned. So a campaign here is a queue — the
 * message is written once, then each hotel's chat opens with it typed in, and
 * the person at the desk presses Send in WhatsApp themselves. On a computer it
 * opens in WhatsApp Web (one tab, reused); on a phone, in the WhatsApp app.
 */
export function waLink(mobile: string, text: string): string {
  const onPhone = typeof navigator !== "undefined" && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const q = `phone=91${mobile}&text=${encodeURIComponent(text)}`;
  return onPhone ? `https://wa.me/91${mobile}?text=${encodeURIComponent(text)}` : `https://web.whatsapp.com/send?${q}`;
}

/** Opens in the same named tab each time, so a campaign doesn't leave 40 tabs behind. */
export function openWhatsApp(mobile: string, text: string) {
  window.open(waLink(mobile, text), "abu-whatsapp");
}

const TEMPLATES: { name: string; text: string }[] = [
  {
    name: "Introduce us",
    text:
      "Namaste {name} 🙏\n\nThis is Abu & Beyond — a global kitchen in Mount Abu. Pizza, pasta, burgers, Lebanese laffa rolls and shakes on homemade breads, delivered to your guests till 2 AM.\n\nMenu and ordering: https://abuandbeyond.in\nOrders & tie-ups: +91 94626 12045\n\nHappy to set up a QR menu for your rooms, free.",
  },
  {
    name: "QR menu for rooms",
    text:
      "Hi {name}! Abu & Beyond here. We'd like to put a free QR menu in your rooms — guests scan, order, and we deliver to the room. You can also order for guests on a monthly bill.\n\nCan we drop by this week? +91 94626 12045",
  },
  {
    name: "Offer",
    text: "Hi {name}! 🎉 This week at Abu & Beyond: \n\nOrder at https://abuandbeyond.in or call +91 94626 12045.",
  },
];

type Target = { id: string; name: string; mobile: string };

export function StayCampaign({ stays, onClose }: { stays: Target[]; onClose: () => void }) {
  const [campaign, setCampaign] = useState(TEMPLATES[0].name);
  const [text, setText] = useState(TEMPLATES[0].text);
  const [step, setStep] = useState<number | null>(null); // null = writing the message
  const [done, setDone] = useState<Record<string, "sent" | "skipped">>({});
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const fill = (s: Target) => text.replaceAll("{name}", s.name);
  const cur = step != null ? stays[step] : null;
  const sentCount = Object.values(done).filter((v) => v === "sent").length;

  function advance() {
    setStep((i) => (i == null ? i : i + 1 < stays.length ? i + 1 : stays.length));
  }
  function markSent(s: Target) {
    start(async () => {
      const r = await logOutreach([s.id], campaign, fill(s));
      if (r.error) { setErr(r.error); return; }
      setErr(null);
      setDone((d) => ({ ...d, [s.id]: "sent" }));
      advance();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 sm:items-center" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-paper p-5 sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">WhatsApp campaign · {stays.length} {stays.length === 1 ? "stay" : "stays"}</h2>
          <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm font-semibold text-muted">Close</button>
        </div>

        {step == null ? (
          <div className="mt-4 flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {TEMPLATES.map((t) => (
                <button key={t.name} type="button" onClick={() => { setCampaign(t.name); setText(t.text); }}
                  className={`h-8 rounded-full px-3 text-[13px] font-semibold ${campaign === t.name ? "bg-ink text-reversed" : "bg-surface"}`}>
                  {t.name}
                </button>
              ))}
            </div>
            <label className="text-[13px] font-semibold">
              Campaign name <span className="font-normal text-muted">(shown on each stay afterwards)</span>
              <input value={campaign} onChange={(e) => setCampaign(e.target.value)} maxLength={60}
                className="mt-1 h-11 w-full rounded-xl border-[1.5px] border-line bg-surface px-3 text-[15px] font-normal outline-none focus:border-ink" />
            </label>
            <label className="text-[13px] font-semibold">
              Message <span className="font-normal text-muted">— {"{name}"} becomes the hotel&apos;s name</span>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9}
                className="mt-1 w-full rounded-xl border-[1.5px] border-line bg-surface p-3 text-[15px] font-normal outline-none focus:border-ink" />
            </label>
            <div className="rounded-xl bg-surface p-3 text-[13px]">
              <p className="font-semibold text-muted">Preview for {stays[0]?.name}</p>
              <p className="mt-1 whitespace-pre-wrap">{stays[0] ? fill(stays[0]) : ""}</p>
            </div>
            <p className="text-[12px] text-muted">
              Each chat opens with this typed in; you press Send in WhatsApp. Sending one by one keeps the business number safe from being blocked for spam.
            </p>
            <button type="button" disabled={!text.trim()} onClick={() => setStep(0)}
              className="h-12 rounded-xl bg-ink text-[15px] font-bold text-reversed disabled:opacity-40">
              Start — {stays.length} chats
            </button>
          </div>
        ) : cur ? (
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-[13px] text-muted">{step + 1} of {stays.length} · {sentCount} sent</p>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface"><div className="h-full bg-clay" style={{ width: `${(step / stays.length) * 100}%` }} /></div>
            <div className="rounded-2xl bg-surface p-4">
              <p className="text-[17px] font-bold">{cur.name}</p>
              <p className="text-[13px] text-muted">+91 {cur.mobile.slice(0, 5)} {cur.mobile.slice(5)}</p>
              <p className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-[13px]">{fill(cur)}</p>
            </div>
            <button type="button" onClick={() => openWhatsApp(cur.mobile, fill(cur))}
              className="h-12 rounded-xl bg-[#1F7A4D] text-[15px] font-bold text-white">
              1 · Open chat in WhatsApp
            </button>
            <div className="flex gap-2">
              <button type="button" disabled={pending} onClick={() => markSent(cur)}
                className="h-12 flex-1 rounded-xl bg-ink text-[15px] font-bold text-reversed disabled:opacity-50">
                {pending ? "…" : "2 · Sent — next"}
              </button>
              <button type="button" onClick={() => { setDone((d) => ({ ...d, [cur.id]: "skipped" })); advance(); }}
                className="h-12 rounded-xl bg-surface px-4 text-[14px] font-semibold">
                Skip
              </button>
            </div>
            {err && <p className="text-sm text-error">{err}</p>}
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-3 text-center">
            <p className="text-lg font-bold">Done — {sentCount} sent, {stays.length - sentCount} skipped</p>
            <p className="text-[13px] text-muted">Each sent stay now shows &quot;Messaged {new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {campaign}&quot;.</p>
            <button type="button" onClick={onClose} className="h-12 rounded-xl bg-ink font-bold text-reversed">Back to stays</button>
          </div>
        )}
      </div>
    </div>
  );
}
