import { describe, expect, it } from "vitest";
import { clean, confirmedFor, firstName, googleReviewUrl, indianMobile, readSettings, whyNot, type MessageSettings } from "./rules";

const s = (o: Partial<MessageSettings> = {}): MessageSettings => ({ mode: "live", testNumbers: [], kinds: ["order_confirmed", "order_delivered"], ...o });

describe("who may be messaged", () => {
  it("reads a setting stored as an object or as quoted text", () => {
    const v = { mode: "test", testNumbers: ["98765 43210"], kinds: ["order_delivered"] };
    const want = { mode: "test", testNumbers: ["+919876543210"], kinds: ["order_delivered"] };
    expect(readSettings(v)).toEqual(want);
    expect(readSettings(JSON.stringify(v))).toEqual(want);
  });
  it("is off when the setting is missing or broken", () => {
    for (const bad of [undefined, null, "", "{oops", [], 5, { mode: "LIVE" }]) expect(readSettings(bad).mode).toBe("off");
  });
  it("normalises Indian mobiles and refuses the walk-in placeholder", () => {
    expect(indianMobile("+91 98765 43210")).toBe("+919876543210");
    expect(indianMobile("09876543210")).toBe("+919876543210");
    // A ten-digit number that itself starts with 91 is not a country code.
    expect(indianMobile("9198765432")).toBe("+919198765432");
    expect(indianMobile("+910000000000")).toBeNull();
    expect(indianMobile("12345")).toBeNull();
  });
  it("off reaches nobody, test only the listed, live everyone with a real number", () => {
    expect(whyNot("+919876543210", s({ mode: "off" }))).toMatch(/off/);
    expect(whyNot("+919876543210", s({ mode: "test" }))).toMatch(/test/);
    expect(whyNot("+919876543210", s({ mode: "test", testNumbers: ["+919876543210"] }))).toBeNull();
    expect(whyNot("+919876543210", s())).toBeNull();
    expect(whyNot("+910000000000", s())).toMatch(/not a mobile/);
  });
});

describe("what the message says", () => {
  const o = { totalPaise: 59800, paymentMode: "online", source: "web", pickup: false, complimentary: false, scheduledFor: null };
  it("says the amount and how it is paid", () => {
    expect(confirmedFor(o)).toBe("₹598.00, paid");
    expect(confirmedFor({ ...o, paymentMode: "on_delivery" })).toBe("₹598.00, pay on delivery");
    expect(confirmedFor({ ...o, paymentMode: "pay_later" })).toBe("₹598.00, on your tab");
    expect(confirmedFor({ ...o, paymentMode: "on_delivery", source: "manual" })).toBe("₹598.00");
  });
  it("never quotes a price the guest isn't paying", () => {
    expect(confirmedFor({ ...o, paymentMode: "credit" })).toBe("delivery");
    expect(confirmedFor({ ...o, complimentary: true, pickup: true })).toBe("pickup");
  });
  it("gives the day with a scheduled time, in Kolkata", () => {
    expect(confirmedFor({ ...o, scheduledFor: "2026-12-31T20:00:00Z" })).toBe("delivery on Fri at 1:30 AM");
  });
  it("keeps line breaks, links and blanks out of variables", () => {
    expect(clean("Hotel\nHillock \t  room 12", "you")).toBe("Hotel Hillock room 12");
    expect(clean("win at https://bad.example/x now", "you")).toBe("win at now");
    expect(clean("   ", "you")).toBe("you");
    expect(firstName(null)).toBe("there");
    expect(firstName("Rahul Shah")).toBe("Rahul");
  });
});

describe("the review link", () => {
  it("takes Google's own link shapes", () => {
    for (const l of ["https://g.page/r/CYsz75HyCeNREAI/review", "https://search.google.com/local/writereview?placeid=abc", "https://maps.app.goo.gl/abc"]) expect(googleReviewUrl(l)).toBe(l);
  });
  it("refuses anything else", () => {
    for (const l of [null, "", "g.page/r/x", "http://g.page/r/x", "https://g.page.evil.com/r/x", "https://notgoogle.com/", "https://evil.com/?google.com", "javascript:alert(1)"]) expect(googleReviewUrl(l)).toBeNull();
  });
});
