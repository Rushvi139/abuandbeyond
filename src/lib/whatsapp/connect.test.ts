import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ assertRole: async () => ({ id: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
import { checkConnection, connectNumber } from "./admin-actions";

const calls: { url: string; method: string; body: unknown }[] = [];
let answers: Response[] = [];
const pin = (v: string) => { const f = new FormData(); f.set("pin", v); return f; };

beforeEach(() => {
  calls.length = 0;
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "t");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "111");
  vi.stubEnv("WHATSAPP_BUSINESS_ACCOUNT_ID", "222");
  vi.stubEnv("MSG91_AUTH_KEY", "");
  vi.stubGlobal("fetch", async (url: string, i: { method: string; body?: string }) => { calls.push({ url, method: i.method, body: i.body ? JSON.parse(i.body) : null }); return answers.shift()!; });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("registers the number, then turns on replies", async () => {
  answers = [Response.json({ success: true }), Response.json({ success: true })];
  expect((await connectNumber(pin("123456"))).text).toMatch(/^Connected\./);
  expect(calls).toEqual([
    { url: "https://graph.facebook.com/v23.0/111/register", method: "POST", body: { messaging_product: "whatsapp", pin: "123456" } },
    { url: "https://graph.facebook.com/v23.0/222/subscribed_apps", method: "POST", body: null },
  ]);
});
it("shows Meta's reason and stops when the PIN is refused", async () => {
  answers = [Response.json({ error: { message: "Two step verification PIN Mismatch", code: 133005 } }, { status: 400 })];
  expect((await connectNumber(pin("000000"))).error).toMatch(/PIN Mismatch/);
  expect(calls).toHaveLength(1);
});
it("sends nothing for a malformed PIN", async () => {
  expect((await connectNumber(pin("12345"))).error).toMatch(/6 digits/);
  expect(calls).toHaveLength(0);
});
it("says which number is connected", async () => {
  answers = [Response.json({ display_phone_number: "+91 94626 12045", verified_name: "Abu & Beyond", status: "CONNECTED" }), Response.json({ display_phone_number: "+91 94626 12045", status: "PENDING" })];
  expect((await checkConnection()).text).toBe("+91 94626 12045 (Abu & Beyond) is connected and ready.");
  expect((await checkConnection()).text).toMatch(/not ready yet: Meta says pending/);
});
