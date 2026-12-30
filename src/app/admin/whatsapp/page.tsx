import Link from "next/link";
import { WhatsAppConnect } from "@/components/admin/whatsapp-connect";
import { WhatsAppSettings } from "@/components/admin/whatsapp-settings";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { provider } from "@/lib/whatsapp/client";
import { messageSettings, reviewLink } from "@/lib/whatsapp/settings";
import { TEMPLATES } from "@/lib/whatsapp/templates";

export const dynamic = "force-dynamic";
export const metadata = { title: "WhatsApp — Abu & Beyond" };

const KIND: Record<string, string> = { order_confirmed: "Confirmed", order_delivered: "Delivered + review", order_on_the_way: "On the way", collect_at_door: "Amount to keep ready", reply: "Automatic reply" };
const STATUS: Record<string, string> = { queued: "Waiting", sent: "Sent", delivered: "Reached phone", read: "Read", failed: "Failed", skipped: "Not sent" };
const when = (d: Date) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function WhatsAppPage() {
  await requireRole(["owner"], "/admin/whatsapp");
  const via = provider();
  const [settings, review, recent] = await Promise.all([
    messageSettings(),
    reviewLink(),
    db()<{ id: string; phone: string; kind: string; status: string; error: string | null; at: Date; number: number | null }[]>`
      select m.id, m.phone, m.kind, m.status, m.error, m.created_at as at, o.order_number as number
      from whatsapp_messages m left join orders o on o.id = m.order_id
      where m.direction = 'out' order by m.created_at desc limit 30`,
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-[32px] uppercase">WhatsApp</h1>
        <p className="text-sm text-muted">Order messages guests get by themselves. Each one costs a little, paid to WhatsApp.</p>
      </div>

      <ul className="flex max-w-xl flex-col gap-1 rounded-2xl bg-surface p-4 text-sm">
        <li>{via ? <b className="text-success">{via === "msg91" ? "MSG91" : "Meta"} keys are on the server</b> : <b className="text-error">No WhatsApp keys on the server yet</b>}</li>
        <li>
          {review ? <b className="text-success">Google review link is set</b> : <b className="text-error">No Google review link</b>}
          {" · "}<Link href="/admin/menu" className="underline underline-offset-2">{review ? "change it" : "add it"} in Menu → Contact &amp; social</Link>
        </li>
      </ul>

      {via === "meta" && <WhatsAppConnect />}

      <WhatsAppSettings current={settings} connected={via !== null} />

      <section>
        <h2 className="mb-2 font-display text-[18px] uppercase">Last 30 messages</h2>
        {recent.length === 0 ? (
          <p className="max-w-xl rounded-2xl bg-surface p-6 text-center text-sm text-muted">Nothing yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted"><tr>{["When", "Order", "To", "Message", "Result"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
              <tbody>
                {recent.map((m) => (
                  <tr key={m.id} className="border-t border-line align-top">
                    <td className="whitespace-nowrap px-3 py-2">{when(m.at)}</td>
                    <td className="px-3 py-2">{m.number ? `#${m.number}` : m.kind === "reply" ? "" : "Test"}</td>
                    <td className="whitespace-nowrap px-3 py-2">{m.phone}</td>
                    <td className="px-3 py-2">{KIND[m.kind] ?? m.kind}</td>
                    <td className={`px-3 py-2 ${m.status === "failed" ? "font-semibold text-error" : ""}`}>{STATUS[m.status] ?? m.status}{m.error ? ` · ${m.error}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="max-w-xl">
        <h2 className="mb-1 font-display text-[18px] uppercase">Templates to submit</h2>
        <p className="mb-2 text-sm text-muted">Copy these exactly, category Utility, language English. Only the first two are needed.</p>
        <div className="flex flex-col gap-3">
          {Object.values(TEMPLATES).map((t) => (
            <details key={t.name} open={t.needed} className="rounded-2xl bg-surface p-4 text-sm">
              <summary className="cursor-pointer font-mono font-semibold">{t.name}</summary>
              <p className="mt-2 whitespace-pre-wrap">{t.body}</p>
              <p className="mt-2 text-muted">Samples: {t.example.map((e, i) => `{{${i + 1}}} ${e}`).join(" · ")}</p>
              {t.button && <p className="mt-1 break-all text-muted">Button, visit website ({t.button.dynamic ? "dynamic" : "static"}): {t.button.text} · {t.button.url}{t.button.dynamic ? "{{1}}" : ""}</p>}
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
