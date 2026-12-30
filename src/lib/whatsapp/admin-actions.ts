"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { numberStatus, provider, registerNumber, subscribeReplies } from "@/lib/whatsapp/client";
import { queueMessage } from "@/lib/whatsapp/outbox";
import { ORDER_KINDS, indianMobile, whyNot } from "@/lib/whatsapp/rules";
import { SETTINGS_KEY, messageSettings } from "@/lib/whatsapp/settings";
import { TEMPLATES } from "@/lib/whatsapp/templates";

const Form = z.object({ mode: z.enum(["off", "test", "live"]), numbers: z.string().max(300), kinds: z.array(z.enum(ORDER_KINDS)) });

/** Owner only: who gets WhatsApp messages, and which ones. */
export async function saveMessageSettings(fd: FormData): Promise<{ error?: string }> {
  await assertRole(["owner"]);
  const p = Form.safeParse({ mode: fd.get("mode"), numbers: String(fd.get("numbers") ?? ""), kinds: fd.getAll("kinds") });
  if (!p.success) return { error: "Check the choices." };
  const typed = p.data.numbers.split(/[,\n]+/).map((s) => s.trim()).filter(Boolean);
  const testNumbers = typed.map(indianMobile);
  const wrong = typed.find((_, i) => testNumbers[i] === null);
  if (wrong) return { error: `${wrong} isn't a 10-digit mobile number.` };
  if (p.data.mode === "test" && testNumbers.length === 0) return { error: "Add your own number to test with." };
  if (p.data.mode === "live" && !provider()) return { error: "WhatsApp isn't connected yet, so it can't be turned on for guests." };
  const value = { mode: p.data.mode, testNumbers: testNumbers as string[], kinds: p.data.kinds };
  await db()`insert into settings (key, value) values (${SETTINGS_KEY}, ${db().json(value)})
    on conflict (key) do update set value = excluded.value`;
  revalidatePath("/admin/whatsapp");
  return {};
}

/** Owner only: the switched-on messages, with made-up order details, to the test numbers. */
export async function sendTestMessages(): Promise<{ error?: string; queued?: number }> {
  await assertRole(["owner"]);
  if (!provider()) return { error: "WhatsApp isn't connected yet." };
  const s = await messageSettings();
  if (s.testNumbers.length === 0) return { error: "Add your own number first, then save." };
  let queued = 0;
  for (const to of s.testNumbers) {
    if (whyNot(to, s)) return { error: "Messages are off. Choose \"Only my test numbers\", save, then try again." };
    for (const kind of s.kinds) {
      const t = TEMPLATES[kind];
      await queueMessage({
        orderId: null,
        toPhone: to,
        kind,
        template: t.name,
        payload: {
          components: [
            { type: "body", parameters: t.example.map((text) => ({ type: "text", text })) },
            ...(t.button?.dynamic ? [{ type: "button" as const, sub_type: "url" as const, index: "0" as const, parameters: [{ type: "text" as const, text: t.button.example ?? "" }] }] : []),
          ],
        },
      });
      queued += 1;
    }
  }
  revalidatePath("/admin/whatsapp");
  return { queued };
}

/** Owner only: which number is connected and whether Meta has it on. Changes nothing. */
export async function checkConnection(): Promise<{ error?: string; text?: string }> {
  await assertRole(["owner"]);
  if (provider() !== "meta") return { error: "The Meta keys aren't on the server." };
  try {
    const s = await numberStatus();
    return { text: `${s.number}${s.name ? ` (${s.name})` : ""} is ${s.status === "CONNECTED" ? "connected and ready" : `not ready yet: Meta says ${s.status.toLowerCase().replace(/_/g, " ")}`}.` };
  } catch (e) {
    return { error: `Meta answered: ${e instanceof Error ? e.message : "no reason given"}` };
  }
}

/** Owner only: the last connection step, which Meta offers only as an API call. */
export async function connectNumber(fd: FormData): Promise<{ error?: string; text?: string }> {
  await assertRole(["owner"]);
  if (provider() !== "meta") return { error: "The Meta keys aren't on the server." };
  const pin = String(fd.get("pin") ?? "");
  if (!/^\d{6}$/.test(pin)) return { error: "The PIN is 6 digits." };
  try {
    await registerNumber(pin);
  } catch (e) {
    return { error: `Not connected. Meta answered: ${e instanceof Error ? e.message : "no reason given"}` };
  }
  try {
    const replies = await subscribeReplies();
    return { text: replies ? "Connected. Guests' replies and delivery ticks come here too." : "Connected for sending. Add WHATSAPP_BUSINESS_ACCOUNT_ID on the server to get replies and delivery ticks." };
  } catch (e) {
    return { text: `Connected for sending, but replies aren't on yet. Meta answered: ${e instanceof Error ? e.message : "no reason given"}` };
  }
}
