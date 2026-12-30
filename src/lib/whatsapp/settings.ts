import "server-only";
import { db } from "@/lib/db";
import { DEFAULTS, asObject, googleReviewUrl, readSettings, type MessageSettings } from "@/lib/whatsapp/rules";

export const SETTINGS_KEY = "whatsapp_messages";

/** Who gets messages right now. If it can't be read, nobody does. */
export async function messageSettings(): Promise<MessageSettings> {
  try {
    const [row] = await db()<{ value: unknown }[]>`select value from settings where key = ${SETTINGS_KEY}`;
    return readSettings(row?.value);
  } catch (e) {
    console.error("whatsapp: could not read settings", e);
    return DEFAULTS;
  }
}

/** The Google review link from Admin → Contact & social, if it is one. */
export async function reviewLink(): Promise<string | null> {
  const [row] = await db()<{ value: unknown }[]>`select value from settings where key = 'social_links'`;
  const v = asObject(row?.value).google_review;
  return googleReviewUrl(typeof v === "string" ? v : null);
}

/** Whether this order's confirmation is waiting to go, or has gone, to WhatsApp. */
export async function confirmationOnWhatsApp(orderId: string): Promise<boolean> {
  try {
    const [row] = await db()`select 1 from whatsapp_messages
      where order_id = ${orderId} and kind = 'order_confirmed' and direction = 'out' and status in ('queued', 'sent', 'delivered', 'read')`;
    return Boolean(row);
  } catch {
    return false;
  }
}
