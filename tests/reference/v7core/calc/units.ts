/**
 * Unit helpers for user-defined (custom) products.
 * Stored unit strings look like "บ./ตร.ม.", "บ./ม.", "บ./ท่อน", "บ./ชิ้น", "บ./ชุด"
 * and weight units like "กก./ม.", "กก./ชิ้น", "กก./ท่อน", "กก./ชุด".
 */

const PIECE_WORDS = ["ชิ้น", "ท่อน", "ต้น", "ชุด", "อัน", "ตัว", "ใบ"];

export type PriceBasis = "per_sqm" | "per_piece" | "per_meter";

/** How a custom product's price is applied to one piece. */
export function getPriceBasis(unit: string | undefined): PriceBasis {
  const u = unit || "";
  if (u.includes("ตร.ม")) return "per_sqm";
  if (PIECE_WORDS.some((w) => u.includes(w))) return "per_piece";
  return "per_meter";
}

/** Used for default lengths in the batch table (legacy list). */
export function isPieceUnit(unit: string | undefined): boolean {
  return getPriceBasis(unit) === "per_piece";
}

/** Weight given per piece (not per metre). */
export function isPerPieceWeightUnit(weightUnit: string | undefined): boolean {
  const u = weightUnit || "";
  return ["ชิ้น", "ท่อน", "ต้น", "ชุด"].some((w) => u.includes(w));
}

/** Short unit label shown next to a rate, e.g. "บ./ชิ้น" → "ชิ้น". */
export function shortUnit(unit: string | undefined, fallback = "ม."): string {
  if (!unit) return fallback;
  return unit.replace(/^บ\.\//, "") || fallback;
}
