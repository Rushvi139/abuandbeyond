import { describe, expect, it } from "vitest";
import { matchScore, normalize, rank } from "./search";

const dishes = ["Butter Chicken", "Butter Chicken Roll", "Chicken Biryani", "Southern Fried Chicken", "Paneer Lababdar", "Aglio Olio", "L&T Classic Focaccia", "Tawa Roti"];
const find = (q: string) => rank(dishes, q, (d) => d);

describe("search", () => {
  it("ignores case, spaces and punctuation", () => {
    expect(normalize("  ASHU  ")).toBe("ashu");
    expect(normalize("L&T Classic")).toBe("l and t classic");
  });
  it("matches word beginnings", () => {
    expect(find("butter chick")[0]).toBe("Butter Chicken");
    expect(find("bir")).toEqual(["Chicken Biryani"]);
  });
  it("forgives a slip per word", () => {
    expect(find("butr chiken")[0]).toBe("Butter Chicken");
    expect(find("paner")[0]).toBe("Paneer Lababdar");
  });
  it("finds letters in order and initials", () => {
    expect(find("btr chkn")[0]).toBe("Butter Chicken");
    expect(find("sfc")[0]).toBe("Southern Fried Chicken");
  });
  it("hides what does not fit", () => {
    expect(find("pizza")).toEqual([]);
    expect(matchScore("roti", "Aglio Olio")).toBe(0);
  });
  it("keeps the list when the query is empty", () => {
    expect(find("  ")).toEqual(dishes);
  });
});
