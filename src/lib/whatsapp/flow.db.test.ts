import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { GET as review } from "@/app/review/route";
import { transition } from "@/lib/orders/transition";
import { dispatchQueued, queueMessage } from "./outbox";
import { TEMPLATES } from "./templates";

/**
 * Order placed → message on the wire, against a real Postgres and a fake Meta
 * / MSG91. It deletes orders and customers, so it needs its own migrated
 * database whose name contains "test", and refuses any other:
 *   TEST_DATABASE_URL=postgres://…/abutest npm test
 * Without it these are skipped. Nothing here can reach a phone: fetch is
 * replaced for the whole file.
 */
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.includes("test")) throw new Error("TEST_DATABASE_URL must be a database with \"test\" in its name: these tests delete orders");
const GUEST = "+919876543210";
type Sent = { url: string; headers: Record<string, string>; body: Record<string, never> & { to?: string; template?: { name: string; components?: { type: string; parameters: { text: string }[] }[] } } };

describe.skipIf(!url)("whatsapp order messages, end to end", () => {
  let sent: Sent[] = [];
  let answer: () => Response;
  const keys = ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "MSG91_AUTH_KEY", "MSG91_WHATSAPP_NUMBER", "MSG91_TEMPLATE_NAMESPACE"];

  const wipe = async () => {
    const sql = db();
    await sql`delete from whatsapp_messages`;
    await sql`delete from order_status_events`;
    await sql`delete from orders`;
    await sql`delete from customers`;
  };
  const mode = (m: string, extra = {}) => db()`update settings set value = ${db().json({ mode: m, testNumbers: [], kinds: ["order_confirmed", "order_delivered"], ...extra })} where key = 'whatsapp_messages'`;
  async function order(o: { phone?: string; optIn?: boolean; demo?: boolean; payment?: string; source?: string; stay?: string; place?: string; promo?: string } = {}) {
    const sql = db();
    const [c] = await sql<{ id: string }[]>`insert into customers (phone, name, whatsapp_opt_in) values (${o.phone ?? GUEST}, 'Rahul Shah', ${o.optIn ?? true})
      on conflict (phone) do update set name = excluded.name returning id`;
    const [r] = await sql<{ id: string; code: string; number: number }[]>`insert into orders (customer_id, stay_type, property_name, subtotal_paise, gst_paise, total_paise, payment_mode, source, is_demo, promo_code)
      values (${c.id}, ${o.stay ?? "hotel"}, ${o.place ?? "Hotel Hillock"}, 57000, 2800, 59800, ${o.payment ?? "online"}, ${o.source ?? "web"}, ${o.demo ?? false}, ${o.promo ?? null})
      returning id, order_code as code, order_number as number`;
    return r;
  }
  const walk = async (id: string) => { for (const st of ["paid", "accepted", "preparing", "ready", "out_for_delivery", "delivered"] as const) await transition(id, st); };
  const rows = () => db()<{ kind: string; status: string; error: string | null; attempts: number }[]>`select kind, status, error, attempts from whatsapp_messages order by created_at`;

  beforeEach(async () => {
    process.env.DATABASE_URL = url;
    for (const k of keys) delete process.env[k];
    process.env.WHATSAPP_ACCESS_TOKEN = "fake";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "111";
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    sent = [];
    let n = 0;
    answer = () => Response.json({ messages: [{ id: `wamid.${Date.now()}.${n++}` }] });
    vi.stubGlobal("fetch", async (u: string, init: { headers: Record<string, string>; body: string }) => {
      sent.push({ url: u, headers: init.headers, body: JSON.parse(init.body) });
      return answer();
    });
    await wipe();
    await db()`update settings set value = value || '{"google_review": "https://g.page/r/CYsz75HyCeNREAI/review"}'::jsonb where key = 'social_links'`;
    await mode("live");
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  afterAll(async () => { if (url) { await wipe(); await mode("off"); await db().end(); } });

  it("sends confirmed and delivered, once each, with values that match the templates", async () => {
    const o = await order();
    await walk(o.id);
    await dispatchQueued();
    await dispatchQueued();
    expect(sent.map((s) => s.body.template?.name)).toEqual(["order_confirmed", "order_delivered"]);
    expect(sent[0].body.to).toBe("919876543210");
    expect(sent[0].body.template?.components).toEqual([
      { type: "body", parameters: [{ type: "text", text: "Rahul" }, { type: "text", text: String(o.number) }, { type: "text", text: "₹598.00, paid" }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: o.code }] },
    ]);
    expect(sent[1].body.template?.components).toEqual([{ type: "body", parameters: [{ type: "text", text: String(o.number) }, { type: "text", text: "delivered" }] }]);
    expect((await rows()).map((r) => r.status)).toEqual(["sent", "sent"]);
  });

  it("every message fills exactly the variables and button its template has", async () => {
    await mode("live", { kinds: Object.keys(TEMPLATES) });
    const o = await order({ payment: "on_delivery" });
    await walk(o.id);
    await dispatchQueued();
    expect(sent).toHaveLength(4);
    for (const s of sent) {
      const t = TEMPLATES[s.body.template!.name];
      const comps = s.body.template!.components!;
      expect(comps.find((c) => c.type === "body")!.parameters).toHaveLength(t.variables.length);
      expect(comps.some((c) => c.type === "button")).toBe(t.button?.dynamic ?? false);
    }
  });

  it("off sends nothing; test sends only to the listed number", async () => {
    await mode("off");
    await walk((await order()).id);
    await dispatchQueued();
    expect(sent).toHaveLength(0);
    // Switching on later must not release what was skipped.
    await mode("live");
    await dispatchQueued();
    expect(sent).toHaveLength(0);

    await mode("test", { testNumbers: ["+919000000001"] });
    await transition((await order()).id, "paid");
    await transition((await order({ phone: "+919000000001" })).id, "paid");
    await dispatchQueued();
    expect(sent.map((s) => s.body.to)).toEqual(["919000000001"]);
  });

  it("switching off stops messages already waiting", async () => {
    await transition((await order()).id, "paid");
    await mode("off");
    await dispatchQueued();
    expect(sent).toHaveLength(0);
    expect((await rows())[0]).toMatchObject({ status: "skipped", error: "messages are switched off" });
  });

  it("never messages demos, walk-ins or guests who said stop", async () => {
    await walk((await order({ demo: true })).id);
    await walk((await order({ phone: "+910000000000" })).id);
    await walk((await order({ phone: "+919000000002", optIn: false })).id);
    await dispatchQueued();
    expect(sent).toHaveLength(0);
  });

  it("a refused message fails on its own and the next one still goes", async () => {
    await queueMessage({ orderId: null, toPhone: "+919000000001", kind: "order_confirmed", template: "not_approved", payload: {} });
    await queueMessage({ orderId: null, toPhone: "+919000000002", kind: "order_confirmed", template: "order_confirmed", payload: {} });
    let call = 0;
    const ok = answer;
    answer = () => (call++ === 0 ? Response.json({ error: { code: 132001, message: "Template name does not exist" } }, { status: 404 }) : ok());
    expect(await dispatchQueued()).toMatchObject({ checked: 2, sent: 1, failed: 1 });
    expect(await dispatchQueued()).toMatchObject({ checked: 0 });
  });

  it("retries when Meta is down, then gives up without jamming", async () => {
    await transition((await order()).id, "paid");
    answer = () => Response.json({}, { status: 503 });
    for (let i = 0; i < 6; i++) {
      await dispatchQueued();
      await db()`update whatsapp_messages set send_after = now()`;
    }
    expect((await rows())[0]).toMatchObject({ status: "failed", attempts: 5 });
    expect(sent).toHaveLength(5);
  });

  it("two senders at once don't message the guest twice", async () => {
    for (let i = 0; i < 6; i++) await queueMessage({ orderId: null, toPhone: `+91900000000${i}`, kind: "order_confirmed", template: "order_confirmed", payload: {} });
    await Promise.all([dispatchQueued(), dispatchQueued(), dispatchQueued()]);
    expect(sent.map((s) => s.body.to).sort()).toHaveLength(6);
    expect(new Set(sent.map((s) => s.body.to)).size).toBe(6);
  });

  it("drops a confirmation that waited too long", async () => {
    await transition((await order()).id, "paid");
    await db()`update whatsapp_messages set created_at = now() - interval '3 hours'`;
    await dispatchQueued();
    expect(sent).toHaveLength(0);
    expect((await rows())[0].status).toBe("skipped");
  });

  it("quotes no price on a free or hotel-account order, and says picked up for a pickup", async () => {
    await transition((await order({ payment: "credit" })).id, "paid");
    await walk((await order({ source: "manual", stay: "other", place: "Pickup at kitchen", promo: "COMPLIMENTARY", phone: "+919000000003" })).id);
    await dispatchQueued();
    const texts = sent.map((s) => s.body.template!.components![0].parameters.map((p) => p.text).at(-1));
    expect(texts.sort()).toEqual(["delivery", "picked up", "pickup"]);
  });

  it("finds the review link even if the setting was stored as text, and skips without one", async () => {
    await db()`update settings set value = to_jsonb(value::text) where key = 'social_links'`;
    await walk((await order()).id);
    expect((await rows()).map((r) => r.kind)).toContain("order_delivered");
    const res = await review();
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://g.page/r/CYsz75HyCeNREAI/review");
    await db()`update settings set value = (value #>> '{}')::jsonb where key = 'social_links'`;

    await wipe();
    await db()`update settings set value = value || '{"google_review": null}'::jsonb where key = 'social_links'`;
    await walk((await order()).id);
    expect((await rows()).map((r) => r.kind)).toEqual(["order_confirmed"]);
    expect((await review()).headers.get("location")).toBe("/wall");
  });

  it("speaks MSG91's format when its keys are set, and believes an error inside a 200", async () => {
    process.env.MSG91_AUTH_KEY = "k"; process.env.MSG91_WHATSAPP_NUMBER = "+91 94626 12045"; process.env.MSG91_TEMPLATE_NAMESPACE = "ns";
    answer = () => Response.json({ status: "success", hasError: false, request_id: "abc" });
    const o = await order();
    await transition(o.id, "paid");
    await dispatchQueued();
    expect(sent[0].url).toContain("api.msg91.com");
    expect(sent[0].headers.authkey).toBe("k");
    expect(sent[0].body).toEqual({
      integrated_number: "919462612045", content_type: "template",
      payload: { messaging_product: "whatsapp", type: "template", template: {
        name: "order_confirmed", language: { code: "en", policy: "deterministic" }, namespace: "ns",
        to_and_components: [{ to: ["919876543210"], components: {
          body_1: { type: "text", value: "Rahul" }, body_2: { type: "text", value: String(o.number) }, body_3: { type: "text", value: "₹598.00, paid" },
          button_1: { subtype: "url", type: "text", value: o.code } } }],
      } },
    });
    answer = () => Response.json({ status: "fail", hasError: true, errors: "Template is not approved" });
    await transition((await order({ phone: "+919000000004" })).id, "paid");
    await dispatchQueued();
    expect((await rows()).at(-1)).toMatchObject({ status: "failed", error: "MSG91: Template is not approved" });
  });

  it("merging two records keeps a guest's stop", async () => {
    const sql = db();
    const [a] = await sql<{ id: string }[]>`insert into customers (phone, name, whatsapp_opt_in) values ('+919000000005', 'A', true) returning id`;
    const [b] = await sql<{ id: string }[]>`insert into customers (phone, name, whatsapp_opt_in) values ('+919000000006', 'A', false) returning id`;
    await sql`select merge_customer(${b.id}, ${a.id})`;
    const [r] = await sql<{ ok: boolean }[]>`select whatsapp_opt_in as ok from customers where id = ${a.id}`;
    expect(r.ok).toBe(false);
  });
});
