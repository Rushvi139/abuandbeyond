import { describe, expect, it } from "vitest";
import { describeOffer, fitsCredit, percentOff, tenDigits } from "./offer";

describe("customer offer", () => {
  it("takes a percent off, rounded down", () => {
    expect(percentOff(45_050, 10)).toBe(4_505);
    expect(percentOff(999, 10)).toBe(99);
    expect(percentOff(10_000, 0)).toBe(0);
    expect(percentOff(10_000, 90)).toBe(5_000); // capped at 50%
  });
  it("describes the offer", () => {
    expect(describeOffer({ kind: "percent", percent: 10 })).toBe("10% off every order");
    expect(describeOffer({ kind: "free_item", itemId: "x", itemName: "Lemon Iced Tea" })).toBe("Free Lemon Iced Tea with every order");
    expect(describeOffer(null)).toBe("");
  });
  it("stops pay later at the limit", () => {
    expect(fitsCredit(200_000, 50_000, 250_000)).toBe(true);
    expect(fitsCredit(200_000, 50_001, 250_000)).toBe(false);
  });
  it("reads phones however they are typed", () => {
    expect(tenDigits("+91 98765-43210")).toBe("9876543210");
    expect(tenDigits("09876543210")).toBe("9876543210");
    expect(tenDigits("12345")).toBe("");
  });
});
