/**
 * แผ่นพื้นคอนกรีตอัดแรง (Prestressed slabs) — single source of truth.
 * Width is always 0.35 m. Price per sheet = 0.35 × stepRate(บาท/ตร.ม.) × length.
 */
import { loadCapacityTable } from "../data";

export const SLAB_WIDTH_M = 0.35;

export type WireCount = "4" | "5" | "6" | "7" | "8" | "5_mm_5";
export type WireCountOrAuto = WireCount | "auto";

/** Wire add-on (บาท/ตร.ม.) on top of the 4-wire base rate. */
const WIRE_ADJ_NORMAL: Record<WireCount, number> = { "4": 0, "5": 10, "6": 20, "7": 35, "8": 55, "5_mm_5": 55 };
const WIRE_ADJ_MOC: Record<WireCount, number> = { "4": 0, "5": 15, "6": 30, "7": 50, "8": 75, "5_mm_5": 75 };

export function isMocBoardType(boardType: string | undefined): boolean {
  return boardType === "m.o.c" || boardType === "m.o.c_custom";
}

/** Auto wire rule: ≤3.00 m → 4 เส้น, ≤4.00 m → 5 เส้น, otherwise 7 เส้น. */
export function resolveAutoWire(lengthM: number): WireCount {
  if (lengthM <= 3.0) return "4";
  if (lengthM <= 4.0) return "5";
  return "7";
}

/** Resolve "auto"/empty to the auto rule, otherwise keep the explicit wire. */
export function resolveWire(wire: string | undefined, lengthM: number): string {
  if (!wire || wire === "auto") return resolveAutoWire(lengthM);
  return wire;
}

/**
 * Wire add-on. Returns `null` for an unknown wire code so callers can decide
 * the legacy fallback (some screens used +0, one used a 0 total — see notes).
 */
export function getWireAdjustment(isMoc: boolean, wire: string): number | null {
  const table = isMoc ? WIRE_ADJ_MOC : WIRE_ADJ_NORMAL;
  return Object.prototype.hasOwnProperty.call(table, wire) ? table[wire as WireCount] : null;
}

/** Step rate (บาท/ตร.ม.) = base + wire add-on. Unknown wire → base (legacy behaviour). */
export function calculateSlabStepRate(baseRate: number, isMoc: boolean, wire: string): number {
  const adj = getWireAdjustment(isMoc, wire);
  return baseRate + (adj ?? 0);
}

/** Raw (unrounded) price of one sheet. */
export function slabSheetPrice(stepRate: number, lengthM: number): number {
  return SLAB_WIDTH_M * stepRate * lengthM;
}

export function slabAreaSqm(lengthM: number, count = 1): number {
  return SLAB_WIDTH_M * lengthM * count;
}

/** Safe load (กก./ตร.ม.) from the factory table; 0 means "not allowed". */
export function getLoadCapacity(length: number, wireCount: string): number {
  const lengthKeys = Object.keys(loadCapacityTable).map(Number).sort((a, b) => a - b);
  const wireIndexMap: Record<string, number> = { "4": 0, "5": 1, "6": 2, "7": 3, "8": 4 };

  let index = wireIndexMap[wireCount] !== undefined
    ? wireIndexMap[wireCount]
    : (parseInt(wireCount) > 8 || wireCount === "5_mm_5" ? 4 : 0);
  if (index > 4) index = 4;

  let closestLengthKey = lengthKeys.find((key) => key >= length);
  if (!closestLengthKey) {
    closestLengthKey = lengthKeys[lengthKeys.length - 1];
  } else if (length < lengthKeys[0]) {
    closestLengthKey = lengthKeys[0];
  }

  const capacityArray = loadCapacityTable[closestLengthKey];
  if (capacityArray && capacityArray[index] !== undefined) return capacityArray[index];
  return 0;
}
