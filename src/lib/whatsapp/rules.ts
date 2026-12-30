// Pure on purpose: no database, no secrets, so every rule about who may be
// messaged and what the message says can be tested without either.
import { clockLabel } from "@/lib/hours";
import { formatINR } from "@/lib/pricing";

/** The order messages we can send, in the order a guest would see them. */
export const ORDER_KINDS = ["order_confirmed", "order_on_the_way", "collect_at_door", "order_delivered"] as const;
export type OrderKind = (typeof ORDER_KINDS)[number];

/**
 * off  — nothing is sent to anyone.
 * test — only the numbers the owner listed get messages.
 * live — every guest who placed an order and hasn't said stop.
 */
export type Mode = "off" | "test" | "live";
export type MessageSettings = { mode: Mode; testNumbers: string[]; kinds: OrderKind[] };

export const DEFAULTS: MessageSettings = { mode: "off", testNumbers: [], kinds: ["order_confirmed", "order_delivered"] };

/**
 * A `settings` value as the object it should be. Admin saves used to store
 * some rows as a quoted JSON string; reading `.google_review` off a string
 * gives undefined, and the message is dropped without a word.
 */
export function asObject(value: unknown): Record<string, unknown> {
  let v = value;
  for (let i = 0; i < 2 && typeof v === "string"; i++) {
    try { v = JSON.parse(v); } catch { return {}; }
  }
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Anything unreadable means "off": a broken setting must never message guests. */
export function readSettings(value: unknown): MessageSettings {
  const v = asObject(value);
  const mode: Mode = v.mode === "live" || v.mode === "test" ? v.mode : "off";
  const testNumbers = (Array.isArray(v.testNumbers) ? v.testNumbers : []).map((n) => indianMobile(String(n))).filter((n): n is string => n !== null);
  const kinds = Array.isArray(v.kinds) ? ORDER_KINDS.filter((k) => (v.kinds as unknown[]).includes(k)) : DEFAULTS.kinds;
  return { mode, testNumbers, kinds };
}

/** "+91" and ten digits, or null. Null for the walk-in placeholder 0000000000. */
export function indianMobile(phone: string): string | null {
  const d = phone.replace(/\D/g, "").replace(/^(?:91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null;
}

/** Why this number must not be messaged, or null if it may be. */
export function whyNot(phone: string, s: MessageSettings): string | null {
  const to = indianMobile(phone);
  if (!to) return "not a mobile number";
  if (s.mode === "off") return "messages are switched off";
  if (s.mode === "test" && !s.testNumbers.includes(to)) return "testing: only the test numbers get messages";
  return null;
}

/**
 * How long a message is still worth sending, in minutes. If the queue was
 * stuck for an evening, "your order is confirmed" the next morning is worse
 * than nothing.
 */
export function freshFor(kind: string): number {
  return kind === "order_delivered" ? 12 * 60 : 60;
}

/**
 * Text that may go in a template variable. Meta refuses line breaks, tabs and
 * runs of spaces, and an empty value. Links are removed because the text comes
 * from a form anyone can fill in with somebody else's number.
 */
export function clean(text: string, fallback: string, max = 60): string {
  const t = text
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
  return t || fallback;
}

export const firstName = (n: string | null) => clean(n?.trim().split(/\s+/)[0] ?? "", "there", 40);

/** "Thu at 9:30 PM". The day matters: slots run into tomorrow. */
function slot(at: Date) {
  const day = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" }).format(at);
  return `${day} at ${clockLabel(at)}`;
}

export type ConfirmFacts = {
  totalPaise: number;
  paymentMode: string;
  source: string;
  pickup: boolean;
  complimentary: boolean;
  scheduledFor: string | Date | null;
};

/**
 * What "is confirmed for ___" says. The amount, except where the guest is not
 * the one paying it: a complimentary order, or one on a hotel's account.
 */
export function confirmedFor(o: ConfirmFacts): string {
  const how = o.pickup ? "pickup" : "delivery";
  if (o.scheduledFor) return `${how} on ${slot(new Date(o.scheduledFor))}`;
  if (o.complimentary || o.paymentMode === "credit") return how;
  const amount = formatINR(o.totalPaise, { decimals: true });
  // A counter order may be settled a moment later, so it claims nothing about payment.
  if (o.source === "manual") return amount;
  if (o.paymentMode === "online") return `${amount}, paid`;
  if (o.paymentMode === "on_delivery") return `${amount}, pay on delivery`;
  if (o.paymentMode === "pay_later") return `${amount}, on your tab`;
  return amount;
}

/**
 * Where the "Leave a review" button may go. Google only, because the button
 * sits under our name and the link comes from a box in Admin.
 */
export function googleReviewUrl(link: string | null | undefined): string | null {
  try {
    const u = new URL((link ?? "").trim());
    const ok = ["g.page", "g.co", "maps.app.goo.gl", "goo.gl"].includes(u.hostname) || /^(?:www\.|search\.|maps\.)?google\.(?:com|co\.in)$/.test(u.hostname);
    return u.protocol === "https:" && ok ? u.toString() : null;
  } catch {
    return null;
  }
}
