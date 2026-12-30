import "server-only";
import { db } from "@/lib/db";
import { WhatsAppError, sendTemplate, sendText, whatsappConfigured } from "@/lib/whatsapp/client";
import type { TemplateComponent } from "@/lib/whatsapp/client";
import { freshFor, whyNot } from "@/lib/whatsapp/rules";
import { messageSettings } from "@/lib/whatsapp/settings";

/**
 * The queue between "something happened to an order" and "Meta accepted a
 * message".
 *
 * Nothing is sent from inside a request. Placing an order must not get slower
 * because Meta is slow, and must not fail because Meta is down — and a send
 * that fails needs somewhere to live so it can be tried again. Same shape as
 * the payment reconciler: write it down first, deliver it separately.
 */
export type Queued = {
  orderId: string | null;
  customerId?: string | null;
  toPhone: string;
  kind: string;
  template?: string | null;
  /** Exactly what will be posted, minus the recipient. */
  payload: { components?: TemplateComponent[]; body?: string };
};

/**
 * Writes one message to the outbox.
 *
 * Never throws: a notification is not worth failing an order over. The unique
 * index on (order_id, kind) means a retried transition or a webhook arriving
 * twice cannot message the guest twice — the second insert is simply dropped.
 *
 * A message that may not go out is still written, as "skipped" with the
 * reason, so Admin → WhatsApp can say why a guest heard nothing. Skipped is
 * final: switching messages on later never sends yesterday's.
 */
export async function queueMessage(m: Queued): Promise<void> {
  try {
    const sql = db();
    const reason = whatsappConfigured() ? whyNot(m.toPhone, await messageSettings()) : "WhatsApp is not connected";
    await sql`
      insert into whatsapp_messages (order_id, customer_id, phone, direction, kind, template, body, payload, status, error)
      values (${m.orderId}, ${m.customerId ?? null}, ${m.toPhone}, 'out', ${m.kind}, ${m.template ?? null},
              ${m.payload.body ?? null}, ${sql.json(m.payload as never)},
              ${reason ? "skipped" : "queued"}, ${reason})
      on conflict do nothing`;
  } catch (e) {
    console.error("whatsapp: could not queue", m.kind, e);
  }
}

/** Grows the gap between attempts: ~1, 4, 9, 16 minutes, then gives up. */
const MAX_ATTEMPTS = 5;
const backoffMinutes = (attempt: number) => Math.min(attempt * attempt, 30);

type Row = {
  id: string;
  toPhone: string;
  kind: string;
  template: string | null;
  payload: { components?: TemplateComponent[]; body?: string };
  attempts: number;
  ageMinutes: number;
};

export type DispatchResult = { checked: number; sent: number; failed: number; retrying: number; skipped: number };

/** How long one sender holds a message before another may pick it up. */
const LEASE = "5 minutes";

/**
 * Sends what is due. Called by the dispatch route on a timer, the same way
 * the payment reconciler runs — one at a time, because Meta throttles and
 * there is no hurry measured in milliseconds.
 *
 * Rows are claimed before anything is sent: `send_after` moves five minutes
 * on in the same statement that reads them, so a second caller at the same
 * moment gets different rows and the guest gets one message.
 */
export async function dispatchQueued(limit = 20): Promise<DispatchResult> {
  const sql = db();
  const out: DispatchResult = { checked: 0, sent: 0, failed: 0, retrying: 0, skipped: 0 };
  if (!whatsappConfigured()) return out;

  const due = await sql<Row[]>`
    with due as (
      select id from whatsapp_messages
      where status = 'queued' and direction = 'out' and send_after <= now()
      order by send_after
      limit ${limit}
      for update skip locked
    )
    update whatsapp_messages m set send_after = now() + ${LEASE}::interval
    from due where m.id = due.id
    returning m.id, m.phone as "toPhone", m.kind, m.template, m.payload, m.attempts,
      (extract(epoch from now() - m.created_at) / 60)::float8 as "ageMinutes"`;
  out.checked = due.length;
  // Read again here, not just when queueing: switching messages off has to
  // stop what is already waiting.
  const settings = await messageSettings();

  for (const m of due) {
    // One bad row must never stop the ones behind it.
    try {
      const reason = whyNot(m.toPhone, settings) ?? (m.ageMinutes > freshFor(m.kind) ? "too late to be useful" : null);
      if (reason) {
        await sql`update whatsapp_messages set status = 'skipped', error = ${reason} where id = ${m.id}`;
        out.skipped += 1;
        continue;
      }
      await deliver(m, out);
    } catch (e) {
      console.error("whatsapp: could not update message", m.id, e);
    }
  }

  if (out.sent || out.failed || out.skipped) {
    console.log(`[whatsapp] checked ${out.checked}, sent ${out.sent}, failed ${out.failed}, retrying ${out.retrying}, skipped ${out.skipped}`);
  }
  return out;
}

async function deliver(m: Row, out: DispatchResult): Promise<void> {
  const sql = db();
  let res;
  try {
    res = m.template
      ? await sendTemplate({ to: m.toPhone, template: m.template, components: m.payload.components })
      : await sendText({ to: m.toPhone, body: m.payload.body ?? "" });
  } catch (e) {
    const err = e instanceof WhatsAppError ? e : new WhatsAppError(e instanceof Error ? e.message : "failed", { retryable: false });
    const attempts = m.attempts + 1;
    const giveUp = !err.retryable || attempts >= MAX_ATTEMPTS;
    // `send_after` is never null in the table. Setting it to null on giving up
    // used to fail this update, leave the row queued, and stop the whole queue.
    await sql`update whatsapp_messages
      set attempts = ${attempts},
          error = ${err.message.slice(0, 300)},
          status = ${giveUp ? "failed" : "queued"},
          send_after = now() + ${`${backoffMinutes(attempts)} minutes`}::interval
      where id = ${m.id}`;
    if (giveUp) out.failed += 1;
    else out.retrying += 1;
    return;
  }
  await sql`update whatsapp_messages
    set status = 'sent', sent_at = now(), attempts = attempts + 1,
        provider_message_id = ${res.id}, error = null
    where id = ${m.id}`;
  out.sent += 1;
}
