import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: () => { throw new Error("no db in this test"); } }));
process.env.SESSION_SECRET = "test-secret-test-secret-test-secret";
const { billToken, parseBillToken, billMessage } = await import("./bills");

const id = "5e0aa466-f870-4036-8b24-db7ae4dc83c9";

describe("bill links", () => {
  it("round-trips a customer and an order link", () => {
    expect(parseBillToken(billToken({ kind: "customer", id }))).toEqual({ kind: "customer", id });
    expect(parseBillToken(billToken({ kind: "order", id }))).toEqual({ kind: "order", id });
  });
  it("refuses an edited link", () => {
    const t = billToken({ kind: "customer", id });
    expect(parseBillToken(t.replace(/^c5/, "c6"))).toBeNull();
    expect(parseBillToken("o" + t.slice(1))).toBeNull();
    expect(parseBillToken(t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(parseBillToken("nonsense")).toBeNull();
  });
  it("writes the WhatsApp text with the amount and the link", () => {
    const text = billMessage({ ref: { kind: "customer", id }, customer: { name: "Asha Mehta" }, duePaise: 79800, orders: [{ number: 1003, createdAt: "2027-01-01T10:00:00Z", total: 39900 }, { number: 1004, createdAt: "2027-01-01T11:00:00Z", total: 39900 }] }, true);
    expect(text).toContain("Namaste Asha");
    expect(text).toContain("₹798");
    expect(text).toContain("#1004");
    expect(text).toContain("/b/c5e0aa466");
    expect(text).toContain("pay online");
  });
});
