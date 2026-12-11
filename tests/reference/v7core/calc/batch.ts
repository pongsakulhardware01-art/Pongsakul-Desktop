/**
 * AI batch table ("คำนวณหลายรายการ AI") — pure row & total calculations.
 *
 * This is a 1:1 extraction of the inline code from UniversalBatchCalculator
 * (V.6.4). tests/golden.test.ts proves identical results against the verbatim
 * legacy copy. Intentional fixes (documented in CHANGELOG / tests):
 *   1. Price rounding ignores float noise (385.00000000000006 no longer → 390).
 *   2. Custom products: unit "บ./ชิ้น"/"บ./ท่อน"/"บ./ชุด" priced per piece and
 *      "บ./ตร.ม." priced 0.35 × rate × length. (Legacy compared against "ชิ้น"
 *      / "ตร.ม." which never matched the stored "บ./…" values, so everything
 *      was multiplied by length.)  Weight unit "กก./ชุด" is per piece.
 *   3. Hollow-core weight scales with width (same formula as the single
 *      hollow-core calculator: slab × 2 × width/0.35).
 */
import { AppSettings, UniversalBatchItem } from "../types";
import { cleanFloat, roundToBeautifulPrice } from "./rounding";
import { calculateSlabStepRate, resolveAutoWire, SLAB_WIDTH_M } from "./slab";
import { getPileRate } from "./pile";
import { getDrainageUnit, PipeStandard } from "./drainage";
import { getPriceBasis, isPerPieceWeightUnit } from "./units";

export interface BatchRowResult extends UniversalBatchItem {
  unitWeight: number;
  computedUnitPrice: number;
  computedStandardUnitVal: number;
  defaultStandardRate: number;
  standardRate: number;
  standardRateUnit: string;
  rowPriceTotal: number;
  rowWeightTotal: number;
  rowAreaTotal: number;
}

function numOverride(v: number | "" | undefined): number | null {
  return v !== undefined && v !== "" && Number(v) >= 0 ? Number(v) : null;
}

export function calculateBatchRow(item: UniversalBatchItem, settings: AppSettings, autoRoundPrice: boolean): BatchRowResult {
  const len = item.length === "" ? 0 : item.length;
  const qty = item.count === "" ? 0 : item.count;

  let baseWeightPerMeter = 0;
  let defaultStandardRate = 0;
  let standardRateUnit = "ม.";

  const customProd = settings.customProducts?.find((cp) => cp.id === item.model);

  if (customProd) {
    baseWeightPerMeter = customProd.weight || 0;
    defaultStandardRate = customProd.price || 0;
    standardRateUnit = customProd.unit || "ม.";
  } else if (item.category === "slab") {
    baseWeightPerMeter = settings.weights.slab;
    standardRateUnit = "ตร.ม.";
    const isMoc = item.model === "m.o.c";
    // Legacy rule for this screen: "auto" → length rule, missing → 4 เส้น.
    const finalWires = item.wireCount === "auto" ? resolveAutoWire(len) : (item.wireCount || "4");
    const baseRateSqm = numOverride(item.customStandardRate) ?? (isMoc ? settings.prices.mocBoardPrice : settings.prices.normalBoardPrice);
    defaultStandardRate = calculateSlabStepRate(baseRateSqm, isMoc, finalWires);
  } else if (item.category === "pile" || item.category === "fence") {
    const r = getPileRate(item.model, item.tisStandard === "tis", item.connectionType === "joint", settings.prices, settings.weights);
    defaultStandardRate = r.ratePerMeter;
    baseWeightPerMeter = r.weightPerMeter;
    standardRateUnit = "ม.";
  } else if (item.category === "hollow_core") {
    const hcWidthVal = item.hcWidth || 0.35;
    baseWeightPerMeter = settings.weights.slab * 2 * (hcWidthVal / 0.35);
    standardRateUnit = "ตร.ม.";
    defaultStandardRate = settings.prices.hcPriceSqm;
  } else if (item.category === "drainage") {
    const u = getDrainageUnit(item.model, (item.tisStandard || "no_tis") as PipeStandard, settings.prices, settings.weights);
    defaultStandardRate = u.pricePerPiece;
    baseWeightPerMeter = u.weightPerPiece;
    standardRateUnit = "ชื้น";
  }

  // Slab overrides were already folded into the base rate above.
  const standardRate = item.category === "slab" ? defaultStandardRate : (numOverride(item.customStandardRate) ?? defaultStandardRate);

  let rawUnitPriceOfProduct = 0;
  if (customProd) {
    const basis = getPriceBasis(customProd.unit);
    if (basis === "per_sqm") rawUnitPriceOfProduct = SLAB_WIDTH_M * standardRate * len;
    else if (basis === "per_piece") rawUnitPriceOfProduct = standardRate;
    else rawUnitPriceOfProduct = standardRate * len;
  } else if (item.category === "slab") {
    rawUnitPriceOfProduct = SLAB_WIDTH_M * standardRate * len;
  } else if (item.category === "hollow_core") {
    rawUnitPriceOfProduct = standardRate * (item.hcWidth || 0.35) * len;
  } else if (item.category === "drainage") {
    rawUnitPriceOfProduct = standardRate; // priced per piece
  } else {
    rawUnitPriceOfProduct = standardRate * len;
  }

  const computedStandardUnitVal = autoRoundPrice ? roundToBeautifulPrice(rawUnitPriceOfProduct) : rawUnitPriceOfProduct;
  const computedUnitPrice = numOverride(item.customPrice) ?? computedStandardUnitVal;
  const rowPriceTotal = computedUnitPrice * qty;

  const finalWeightPerMeter = numOverride(item.customWeightPerMeter) ?? baseWeightPerMeter;
  const rowWeightTotal = customProd && isPerPieceWeightUnit(customProd.weightUnit)
    ? finalWeightPerMeter * qty
    : finalWeightPerMeter * (item.category === "drainage" ? 1 : len) * qty;

  let areaMultiplier = 0;
  if (item.category === "slab") areaMultiplier = SLAB_WIDTH_M;
  else if (item.category === "hollow_core") areaMultiplier = item.hcWidth || 0.35;
  const rowAreaTotal = areaMultiplier * len * qty;

  return {
    ...item,
    unitWeight: baseWeightPerMeter,
    computedUnitPrice,
    computedStandardUnitVal,
    defaultStandardRate,
    standardRate,
    standardRateUnit,
    rowPriceTotal,
    rowWeightTotal,
    rowAreaTotal,
  };
}

export interface BatchTotals {
  totalWeightKg: number;
  totalWeightTons: number;
  totalPriceBeforeTax: number;
  vatAmountCost: number;
  grandTotalCost: number;
  totalQtyCount: number;
  totalAreaSqm: number;
}

/** VAT in this screen is a fixed 7% (legacy behaviour, kept). */
export const BATCH_VAT_RATE = 0.07;

export function calculateBatchTotals(rows: BatchRowResult[], deliveryFee: number): BatchTotals {
  // cleanFloat: 15000.000000000002 kg must not ask for an extra truck trip.
  const totalWeightKg = cleanFloat(rows.reduce((sum, r) => sum + r.rowWeightTotal, 0));
  const totalPriceBeforeTax = rows.reduce((sum, r) => sum + r.rowPriceTotal, 0);
  const vatAmountCost = totalPriceBeforeTax * BATCH_VAT_RATE;
  return {
    totalWeightKg,
    totalWeightTons: totalWeightKg / 1000,
    totalPriceBeforeTax,
    vatAmountCost,
    grandTotalCost: totalPriceBeforeTax + vatAmountCost + deliveryFee,
    totalQtyCount: rows.reduce((sum, r) => sum + (r.count === "" ? 0 : r.count), 0),
    totalAreaSqm: rows.reduce((sum, r) => sum + r.rowAreaTotal, 0),
  };
}
