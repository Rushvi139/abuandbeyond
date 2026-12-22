/**
 * Units an expense line can be counted in. Stock items store their quantity in
 * the inventory's base unit (g, ml, pc); people type and read kg, L, pc.
 */
export const UNITS = ["kg", "g", "L", "ml", "pc", "dozen", "pack", "box", "bottle", "can", "bag", "cylinder", "hour", "day", "month", "job"] as const;
export type Unit = (typeof UNITS)[number];

const TO_BASE: Record<string, number> = { kg: 1000, g: 1, L: 1000, ml: 1, pc: 1, dozen: 12 };

/** A typed quantity in the base unit of a stock item ("g", "ml" or "pc"). */
export function toBase(qty: number, baseUnit: string, typedIn?: Unit): number {
  const unit = typedIn ?? (baseUnit === "g" ? "kg" : baseUnit === "ml" ? "L" : "pc");
  const factor = TO_BASE[unit] ?? 1;
  return Math.round(qty * factor * 1000) / 1000;
}

/** What a stored quantity reads as: 5000 g → "5 kg", 750 ml → "0.75 L". */
export function showQty(qty: number, unit: string | null, baseUnit: string | null): { qty: number; unit: string } {
  if (baseUnit === "g") return { qty: qty / 1000, unit: "kg" };
  if (baseUnit === "ml") return { qty: qty / 1000, unit: "L" };
  if (baseUnit === "pc") return { qty, unit: "pc" };
  return { qty, unit: unit ?? "pc" };
}
