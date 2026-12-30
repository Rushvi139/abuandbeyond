import { describe, expect, it } from "vitest";
import { festivalPhase, untilMidnight } from "./festival";

const ist = (s: string) => Date.parse(s + "+05:30");

describe("New Year", () => {
  it("counts down, celebrates, then goes away", () => {
    expect(festivalPhase(ist("2026-12-20T12:00:00"))).toBeNull();
    expect(festivalPhase(ist("2026-12-31T23:59:59"))).toBe("countdown");
    expect(festivalPhase(ist("2027-01-01T00:00:00"))).toBe("celebrate");
    expect(festivalPhase(ist("2027-01-02T06:00:00"))).toBeNull();
  });
  it("counts in India time", () => {
    expect(untilMidnight(ist("2026-12-31T19:05:30"))).toEqual({ d: 0, h: 4, m: 54, s: 30 });
    expect(untilMidnight(ist("2027-01-01T01:00:00"))).toEqual({ d: 0, h: 0, m: 0, s: 0 });
  });
});
