/**
 * The ONE calculation engine. Every screen (แผ่นพื้น, Hollow Core, ประมาณราคา)
 * computes through these functions, so the same product always gives the same price.
 *
 * Results are proven equal to the V.7.0 program by tests/engine.test.ts.
 */
import type { AppConfig, EstimateRow, PriceEntry, Product, WireCode } from "../types";
import { cleanFloat, roundToBeautifulPrice, safeCeil } from "./rounding";

const num = (v: number | "" | undefined | null): number => (v === "" || v === undefined || v === null || !isFinite(Number(v)) ? 0 : Number(v));
const override = (v: number | "" | undefined): number | null => (v !== undefined && v !== "" && Number(v) >= 0 ? Number(v) : null);

export function isMocProduct(p: Product): boolean {
  return p.match?.tis === "tis" || p.match?.model === "m.o.c";
}

/** Auto wire rule from config (≤3.00 → 4, ≤4.00 → 5, else 7 by default). */
export function autoWire(config: AppConfig, lengthM: number): WireCode {
  for (const r of config.autoWire) {
    if (r.maxLen === null || lengthM <= r.maxLen) return r.wire;
  }
  return config.autoWire[config.autoWire.length - 1]?.wire ?? "4";
}

export function resolveWire(config: AppConfig, wire: string | undefined, lengthM: number): WireCode {
  if (!wire || wire === "auto") return autoWire(config, lengthM);
  return wire as WireCode;
}

export function wireAdjustment(config: AppConfig, product: Product, wire: WireCode): number {
  const table = isMocProduct(product) ? config.wireAdjust.moc : config.wireAdjust.normal;
  return table[wire] ?? 0;
}

/** Width used for an area-priced product. */
export function widthFor(config: AppConfig, product: Product, row?: { widthM?: number }): number {
  if (product.priceUnit === "sqm_slab") return config.slabWidthM;
  if (product.group === "hollow_core") return row?.widthM || config.hcWidths[0] || 0.35;
  return product.widthM ?? config.slabWidthM;
}

export interface RowResult {
  ok: boolean;
  problem?: string;
  /** non-blocking warning, e.g. price 0 or length missing */
  warning?: string;
  length: number;
  count: number;
  rate: number; // effective rate (after override), in the product's price unit
  wire?: WireCode;
  wireAdj: number;
  stepRate: number; // slabs: rate + wire add-on
  widthM: number;
  rawPiecePrice: number;
  piecePrice: number;
  lineTotal: number;
  weightPerPiece: number;
  lineWeight: number;
  areaSqm: number;
}

/**
 * Price & weight of one estimate line.
 * @param round  "ปรับราคาสวยงาม" — round the PIECE price up to the next 5 baht
 */
export function computeRow(
  row: EstimateRow,
  product: Product | undefined,
  entry: PriceEntry | undefined,
  config: AppConfig,
  round: boolean,
): RowResult {
  const length = num(row.length);
  const count = num(row.count);
  const empty: RowResult = { ok: false, length, count, rate: 0, wireAdj: 0, stepRate: 0, widthM: 0, rawPiecePrice: 0, piecePrice: 0, lineTotal: 0, weightPerPiece: 0, lineWeight: 0, areaSqm: 0 };
  if (!product) return { ...empty, problem: "ยังไม่ได้เลือกสินค้า" };
  if (!entry || entry.hidden) return { ...empty, problem: "สินค้านี้ไม่มีราคาสำหรับซัพพลายเออร์ที่เลือก" };

  const rate = override(row.rate) ?? entry.price;
  const widthM = widthFor(config, product, row);
  let wire: WireCode | undefined;
  let wireAdj = 0;
  let raw = 0;

  switch (product.priceUnit) {
    case "sqm_slab":
      wire = resolveWire(config, row.wire, length);
      wireAdj = wireAdjustment(config, product, wire);
      raw = config.slabWidthM * (rate + wireAdj) * length;
      break;
    case "sqm":
      raw = rate * widthM * length;
      break;
    case "m":
      raw = rate * length;
      break;
    case "piece":
      raw = rate;
      break;
  }

  const piecePrice = override(row.piecePrice) ?? (round ? roundToBeautifulPrice(raw) : raw);

  let weightPerPiece = 0;
  switch (product.weightUnit) {
    case "kg_per_m": weightPerPiece = entry.weight * length; break;
    case "kg_per_sqm": weightPerPiece = entry.weight * widthM * length; break;
    case "kg_per_piece": weightPerPiece = entry.weight; break;
  }

  const areaSqm = product.priceUnit === "sqm_slab" || product.priceUnit === "sqm" ? widthM * length * count : 0;

  let warning: string | undefined;
  if (override(row.piecePrice) === null && rate === 0) warning = "สินค้านี้ยังไม่ได้ตั้งราคา (0 บาท) ที่ซัพพลายเออร์นี้";
  else if (product.priceUnit !== "piece" && length <= 0) warning = "ยังไม่ได้กรอกความยาว";
  else if (count <= 0) warning = "ยังไม่ได้กรอกจำนวน";

  return {
    ok: true,
    warning,
    length,
    count,
    rate,
    wire,
    wireAdj,
    stepRate: rate + wireAdj,
    widthM,
    rawPiecePrice: raw,
    piecePrice,
    lineTotal: piecePrice * count,
    weightPerPiece,
    lineWeight: weightPerPiece * count,
    areaSqm,
  };
}

export interface Totals {
  pieces: number;
  areaSqm: number;
  weightKg: number;
  subtotal: number;
  vat: number;
  grandTotal: number;
}

export function computeTotals(results: RowResult[], config: AppConfig, extra = 0): Totals {
  const subtotal = results.reduce((s, r) => s + r.lineTotal, 0);
  const vat = subtotal * (config.vatPercent / 100);
  return {
    pieces: results.reduce((s, r) => s + r.count, 0),
    areaSqm: cleanFloat(results.reduce((s, r) => s + r.areaSqm, 0)),
    weightKg: cleanFloat(results.reduce((s, r) => s + r.lineWeight, 0)),
    subtotal,
    vat,
    grandTotal: subtotal + vat + extra,
  };
}

// ---------------------------------------------------------------------------
// Slab screen extras
// ---------------------------------------------------------------------------
/** Sheets needed to cover an area (float-safe: 10.5 m² / 3 m sheets = 10). */
export function sheetsForArea(config: AppConfig, areaSqm: number, lengthM: number): number {
  const sheetArea = config.slabWidthM * lengthM;
  return sheetArea > 0 ? safeCeil(areaSqm / sheetArea) : 0;
}

/** Safe load (กก./ตร.ม.) from the factory table; 0 = not allowed. */
export function loadCapacity(config: AppConfig, lengthM: number, wire: string): number {
  const keys = Object.keys(config.loadCapacityTable).map(Number).sort((a, b) => a - b);
  const idx = ({ "4": 0, "5": 1, "6": 2, "7": 3, "8": 4, "5_mm_5": 4 } as Record<string, number>)[wire] ?? 0;
  let key = keys.find((k) => k >= lengthM);
  if (key === undefined) key = keys[keys.length - 1];
  const rowKey = Object.keys(config.loadCapacityTable).find((k) => Number(k) === key)!;
  return config.loadCapacityTable[rowKey]?.[idx] ?? 0;
}

// ---------------------------------------------------------------------------
// Hollow-core screen (price per piece incl. optional VAT and extra cost)
// ---------------------------------------------------------------------------
export interface HollowInput {
  widthM: number;
  lengthM: number;
  count: number;
  ratePerSqm: number;
  vat: boolean;
  vatPercent: number;
  extraPerPiece: number;
  round: boolean;
  weightPerSqm: number;
}

/** Same formula as the old Hollow Core screen (V.7.0 calculateHollowCore). */
export function computeHollowSingle(i: HollowInput) {
  const sqm = i.widthM * i.lengthM;
  const beforeVat = i.ratePerSqm * sqm;
  const vatAmount = i.vat ? beforeVat * (i.vatPercent / 100) : 0;
  const rawPiece = beforeVat + vatAmount + i.extraPerPiece;
  const piecePrice = i.round ? roundToBeautifulPrice(rawPiece) : rawPiece;
  const rawTotal = piecePrice * i.count;
  const total = i.round ? roundToBeautifulPrice(rawTotal) : rawTotal;
  const weightPerPiece = i.weightPerSqm * sqm;
  return { sqm, beforeVat, vatAmount, rawPiece, piecePrice, total, weightPerPiece, totalWeight: weightPerPiece * i.count };
}
