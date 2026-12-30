import "server-only";
import type { TemplateDef } from "@/lib/whatsapp/templates";

/**
 * WhatsApp Cloud API, straight to Meta or through MSG91.
 *
 * There is no way to automate a normal WhatsApp account. The libraries that
 * drive whatsapp-web break Meta's terms and get numbers banned, and the number
 * at risk is the one printed on our packaging and on every page of the site.
 * So: the official Cloud API, or a human pressing send.
 *
 * The rule that shapes everything here: a business may only send free-form
 * text inside 24 hours of the guest's last message. Outside that window it
 * must be a template Meta approved in advance. A guest who just ordered has
 * not messaged us, so every order update is a template send.
 *
 * Two ways out, because of one number. Meta lets a number stay in the
 * WhatsApp Business app while the API also uses it ("coexistence"), but only
 * when a Meta partner connects it. MSG91 is such a partner. Connecting
 * directly to Meta needs no partner and no monthly fee, but the number has to
 * leave the app. Whichever keys are in .env decide; MSG91 wins if both are.
 */
const VERSION = "v23.0";
const TIMEOUT_MS = 15_000;

const env = (k: string) => (process.env[k] ?? "").trim();
const token = () => env("WHATSAPP_ACCESS_TOKEN");
const phoneId = () => env("WHATSAPP_PHONE_NUMBER_ID");

export type Provider = "msg91" | "meta";

/** Which connection is set up, or null while neither has all its keys. */
export function provider(): Provider | null {
  if (env("MSG91_AUTH_KEY") && env("MSG91_WHATSAPP_NUMBER") && env("MSG91_TEMPLATE_NAMESPACE")) return "msg91";
  if (token() && phoneId()) return "meta";
  return null;
}

export function whatsappConfigured() {
  return provider() !== null;
}

/** `id` is null when the provider accepted the message but named it nothing. */
export type SendResult = { id: string | null };

/** Meta's error shape, the parts worth acting on. */
type MetaError = { error?: { message?: string; code?: number; error_subcode?: number; type?: string } };

export class WhatsAppError extends Error {
  readonly retryable: boolean;
  readonly code?: number;
  constructor(message: string, opts: { retryable: boolean; code?: number }) {
    super(message);
    this.retryable = opts.retryable;
    this.code = opts.code;
  }
}

/**
 * Whether trying again could work. A bad token or a rejected template will
 * fail identically forever, and retrying those just burns the queue; a rate
 * limit or a 5xx is worth another go.
 */
function retryable(status: number, code?: number) {
  if (status >= 500) return true;
  if (status === 429) return true;
  // 131026 "message undeliverable", 131047 "re-engagement required": the
  // number may simply not be on WhatsApp. Not worth hammering.
  if (code === 131026 || code === 131047 || code === 131051) return false;
  // 130429 / 80007 are throughput limits, 131056 too many to one number, and
  // 131016 / 133004 are Meta having a bad minute.
  if (code !== undefined && [130429, 80007, 131056, 131016, 133004].includes(code)) return true;
  return false;
}

async function post(body: unknown): Promise<SendResult> {
  if (provider() !== "meta") throw new WhatsAppError("WhatsApp is not configured", { retryable: false });

  let res: Response;
  try {
    res = await fetch(`https://graph.facebook.com/${VERSION}/${phoneId()}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    // Couldn't reach Meta at all — always worth another attempt.
    throw new WhatsAppError(e instanceof Error ? e.message : "network error", { retryable: true });
  }

  const json = (await res.json().catch(() => ({}))) as MetaError & { messages?: { id: string }[] };
  if (!res.ok) {
    const code = json.error?.code;
    throw new WhatsAppError(json.error?.message ?? `Meta returned ${res.status}`, { retryable: retryable(res.status, code), code });
  }
  const id = json.messages?.[0]?.id;
  if (!id) throw new WhatsAppError("Meta accepted the call but returned no message id", { retryable: false });
  return { id };
}

/** E.164 without the +, which is what Meta wants in `to`. */
export const waNumber = (phone: string) => phone.replace(/\D/g, "");

export type TemplateComponent =
  | { type: "body"; parameters: { type: "text"; text: string }[] }
  | { type: "button"; sub_type: "url"; index: "0"; parameters: { type: "text"; text: string }[] };

/**
 * The same message in MSG91's shape: components are named body_1, body_2,
 * button_1 instead of listed.
 * https://msg91.com/help/whatsapp/whatsapp-otp shows the format.
 */
export function msg91Body(args: { to: string; template: string; language?: string; components?: TemplateComponent[] }) {
  const components: Record<string, { type: "text"; value: string; subtype?: "url" }> = {};
  for (const c of args.components ?? []) {
    if (c.type === "body") c.parameters.forEach((p, i) => { components[`body_${i + 1}`] = { type: "text", value: p.text }; });
    else components.button_1 = { subtype: "url", type: "text", value: c.parameters[0]?.text ?? "" };
  }
  return {
    integrated_number: waNumber(env("MSG91_WHATSAPP_NUMBER")),
    content_type: "template",
    payload: {
      messaging_product: "whatsapp",
      type: "template",
      template: {
        name: args.template,
        language: { code: args.language ?? "en", policy: "deterministic" },
        namespace: env("MSG91_TEMPLATE_NAMESPACE"),
        to_and_components: [{ to: [waNumber(args.to)], components }],
      },
    },
  };
}

async function postMsg91(body: unknown): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetch("https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/", {
      method: "POST",
      headers: { authkey: env("MSG91_AUTH_KEY"), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new WhatsAppError(e instanceof Error ? e.message : "network error", { retryable: true });
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  // MSG91 can answer 200 with an error inside, so the body has the last word.
  const bad = !res.ok || json.hasError === true || ["error", "fail", "failed"].includes(String(json.status ?? json.type ?? "").toLowerCase());
  if (bad) {
    const why = [json.errors, json.message, json.data].find((x) => x !== undefined && x !== null && x !== "");
    throw new WhatsAppError(`MSG91: ${typeof why === "string" ? why : why ? JSON.stringify(why) : `answered ${res.status}`}`, { retryable: retryable(res.status) });
  }
  const id = json.request_id ?? json.requestId;
  return { id: typeof id === "string" && id ? id : null };
}

/** A business-initiated message. Must name a template Meta has approved. */
export function sendTemplate(args: { to: string; template: TemplateDef["name"]; language?: string; components?: TemplateComponent[] }) {
  if (provider() === "msg91") return postMsg91(msg91Body(args));
  return post({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: waNumber(args.to),
    type: "template",
    template: {
      name: args.template,
      language: { code: args.language ?? "en" },
      ...(args.components?.length ? { components: args.components } : {}),
    },
  });
}

/**
 * Free-form text. Only legal inside 24 hours of the guest's last inbound
 * message — use it for replies, never to start a conversation.
 *
 * Direct to Meta only. Through MSG91 the number is still in the WhatsApp
 * Business app, where a person reads and answers.
 */
export function sendText(args: { to: string; body: string; previewUrl?: boolean }) {
  return post({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: waNumber(args.to),
    type: "text",
    text: { body: args.body, preview_url: args.previewUrl ?? true },
  });
}

type Graph = Record<string, unknown> & MetaError;

/** A setup call to Meta (not a message). Throws with Meta's own reason. */
async function graph(path: string, init?: { method: "POST"; body?: unknown }): Promise<Graph> {
  const res = await fetch(`https://graph.facebook.com/${VERSION}/${path}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => ({}))) as Graph;
  if (!res.ok || json.error) throw new WhatsAppError(json.error?.message ?? `Meta returned ${res.status}`, { retryable: false, code: json.error?.code });
  return json;
}

/** Which number the keys on this server belong to, and whether Meta has it switched on. */
export async function numberStatus(): Promise<{ number: string; name: string; status: string }> {
  const j = await graph(`${phoneId()}?fields=display_phone_number,verified_name,status`);
  return { number: String(j.display_phone_number ?? ""), name: String(j.verified_name ?? ""), status: String(j.status ?? "UNKNOWN") };
}

/**
 * Switches the number on for sending. Adding and verifying a number in Meta's
 * screens is not enough: this last step exists only as an API call. The PIN
 * becomes the number's two-step PIN (or must match the one it already has).
 * It is passed on and never stored or logged.
 */
export async function registerNumber(pin: string): Promise<void> {
  await graph(`${phoneId()}/register`, { method: "POST", body: { messaging_product: "whatsapp", pin } });
}

/** Lets guests' replies and delivery receipts reach our webhook. False when the account id isn't set. */
export async function subscribeReplies(): Promise<boolean> {
  const account = env("WHATSAPP_BUSINESS_ACCOUNT_ID");
  if (!account) return false;
  await graph(`${account}/subscribed_apps`, { method: "POST" });
  return true;
}
