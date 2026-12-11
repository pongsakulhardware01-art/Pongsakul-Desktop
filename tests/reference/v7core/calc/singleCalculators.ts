/**
 * Pure calculation for the single-item screens (คำนวณราคาเดี่ยว).
 * Each function is a 1:1 extraction of the inline component code (V.6.4);
 * see tests/golden.test.ts for the equivalence proof.
 */
import { AppSettings, CustomProduct } from "../types";
import { roundToBeautifulPrice, safeCeil } from "./rounding";
import { calculateSlabStepRate, getWireAdjustment, resolveWire, SLAB_WIDTH_M } from "./slab";
import { getPileRate, hasTisOption, isJointSupportedModel } from "./pile";
import { getDrainageUnit } from "./drainage";

const activeCustom = (settings: AppSettings, pred: (cp: CustomProduct) => boolean) =>
  (settings.customProducts || []).filter((cp) => pred(cp) && !(settings.deletedItemIds || []).includes(cp.id));

// ---------------------------------------------------------------------------
// Slab — single sheet
// ---------------------------------------------------------------------------
export interface SlabSingleInput {
  boardType: string; // normal | m.o.c | custom | m.o.c_custom | <custom product id>
  customPrice: number | "";
  length: number | "";
  wireCount: string;
  totalArea: number | "";
  autoRoundPrice: boolean;
}

export function calculateSlabSingle(settings: AppSettings, input: SlabSingleInput) {
  const calcLength = input.length === "" ? 0 : input.length;
  const calcCustomPrice = (input.customPrice !== "" && typeof input.customPrice === "number" && input.customPrice > 0)
    ? input.customPrice
    : (input.boardType === "m.o.c_custom" ? settings.prices.mocBoardPrice : settings.prices.normalBoardPrice);
  const calcTotalArea = input.totalArea === "" ? 0 : input.totalArea;

  const customSlabs = activeCustom(settings, (cp) => cp.category === "slabs");
  const selectedCustomSlab = customSlabs.find((cp) => cp.id === input.boardType);

  let base: number | null = null;
  let isMoc = false;
  if (selectedCustomSlab) {
    base = selectedCustomSlab.price;
    isMoc = !!selectedCustomSlab.isTIS;
  } else if (input.boardType === "normal" || input.boardType === "custom") {
    base = input.boardType === "custom" ? calcCustomPrice : settings.prices.normalBoardPrice;
  } else if (input.boardType === "m.o.c" || input.boardType === "m.o.c_custom") {
    base = input.boardType === "m.o.c_custom" ? calcCustomPrice : settings.prices.mocBoardPrice;
    isMoc = true;
  }
  // Legacy: an unknown board type or wire code produced step 0.
  const step = base === null || getWireAdjustment(isMoc, input.wireCount) === null
    ? 0
    : calculateSlabStepRate(base, isMoc, input.wireCount);

  const rawFinalPrice = SLAB_WIDTH_M * step * calcLength;
  const finalPrice = input.autoRoundPrice ? roundToBeautifulPrice(rawFinalPrice) : rawFinalPrice;
  const boardArea = SLAB_WIDTH_M * calcLength;
  // FIX (V.7.0): safeCeil — legacy Math.ceil(10.5 / (0.35×3)) gave 11 sheets
  // because of float noise (10.000000000000002). Exact fits now give 10.
  const boardCount = boardArea > 0 ? safeCeil(calcTotalArea / boardArea) : 0;
  const weightPerMeter = selectedCustomSlab?.weight ? selectedCustomSlab.weight : settings.weights.slab;
  const totalWeight = weightPerMeter * calcLength * boardCount;

  return { step, rawFinalPrice, finalPrice, boardArea, boardCount, weightPerMeter, totalWeight, selectedCustomSlab, customSlabs };
}

// ---------------------------------------------------------------------------
// Slab — scanned / typed list (แท็บสแกนในหน้าแผ่นพื้น)
// ---------------------------------------------------------------------------
export interface ScannedSlabItem {
  id: string;
  length: number | "";
  count: number | "";
  boardType: string; // "normal" | "m.o.c" | "custom" | "m.o.c_custom"
  customPriceSqm: number | "";
  wireCount: string; // "4".."8" | "5_mm_5" | "auto"
  label: string;
  review?: import("../types").ItemReview;
}

/**
 * FIX (V.7.0): wire "5_mm_5" (ลวด 5 มม.) used to give a price of 0 on this
 * screen only. It now uses the same +55 / +75 step as every other screen.
 */
export function calculateSlabListRow(item: ScannedSlabItem, settings: AppSettings, autoRoundPrice: boolean) {
  const finalLength = item.length === "" ? 0 : item.length;
  const finalCount = item.count === "" ? 0 : item.count;
  const currentWire = resolveWire(item.wireCount, finalLength);
  const isMoc = item.boardType === "m.o.c" || item.boardType === "m.o.c_custom";
  const base = item.customPriceSqm !== ""
    ? Number(item.customPriceSqm)
    : (isMoc ? settings.prices.mocBoardPrice : settings.prices.normalBoardPrice);
  const itemStep = getWireAdjustment(isMoc, currentWire) === null ? 0 : calculateSlabStepRate(base, isMoc, currentWire);

  const rawPricePerSheet = SLAB_WIDTH_M * itemStep * finalLength;
  const finalPricePerSheet = autoRoundPrice ? roundToBeautifulPrice(rawPricePerSheet) : rawPricePerSheet;
  return {
    ...item,
    stepPrice: itemStep,
    wireResolved: currentWire,
    finalPricePerSheet,
    totalPrice: finalPricePerSheet * finalCount,
    totalWeight: settings.weights.slab * finalLength * finalCount,
    totalArea: SLAB_WIDTH_M * finalLength * finalCount,
  };
}

// ---------------------------------------------------------------------------
// Pile
// ---------------------------------------------------------------------------
export interface PileInput {
  pileType: string;
  pileStandard: string; // "tis" | "no_tis"
  pileConnection: string; // "single" | "joint"
  pileLength: number | "";
  pileCount: number | "";
  autoRoundPrice: boolean;
}

export function calculatePile(settings: AppSettings, input: PileInput) {
  const customPiles = activeCustom(settings, (cp) => cp.category === "i_piles" || cp.category === "s_piles" || cp.category === "hex_fence");
  const selectedCustomPile = customPiles.find((cp) => cp.id === input.pileType);
  const isTis = hasTisOption(input.pileType) && input.pileStandard === "tis";
  const isJoint = isJointSupportedModel(input.pileType) && input.pileConnection === "joint";
  const calcPileLength = input.pileLength === "" ? 0 : input.pileLength;
  const calcPileCount = input.pileCount === "" ? 0 : input.pileCount;

  let pricePerMeter = 0;
  let weightPerMeter = 0;
  if (selectedCustomPile) {
    pricePerMeter = selectedCustomPile.price;
    weightPerMeter = selectedCustomPile.weight;
  } else {
    const r = getPileRate(input.pileType, isTis, isJoint, settings.prices, settings.weights);
    pricePerMeter = r.ratePerMeter;
    weightPerMeter = r.weightPerMeter;
  }

  const rawPricePerPile = pricePerMeter * calcPileLength;
  const rawTotalPrice = rawPricePerPile * calcPileCount;
  return {
    customPiles,
    selectedCustomPile,
    isTis,
    isJoint,
    pricePerMeter,
    weightPerMeter,
    rawPricePerPile,
    rawTotalPrice,
    finalPricePerPile: input.autoRoundPrice ? roundToBeautifulPrice(rawPricePerPile) : rawPricePerPile,
    totalPrice: input.autoRoundPrice ? roundToBeautifulPrice(rawTotalPrice) : rawTotalPrice,
    totalWeight: weightPerMeter * calcPileLength * calcPileCount,
  };
}

// ---------------------------------------------------------------------------
// Hollow core
// ---------------------------------------------------------------------------
export interface HollowCoreInput {
  hcWidth: number | "";
  hcLength: number | "";
  hcCount: number | "";
  hcPricePerSqm: string;
  hcVatMode: string; // "yes" | "no"
  hcVatPercent: number | "";
  hcAdditionalPrice: number | "";
  autoRoundPrice: boolean;
}

export function calculateHollowCore(settings: AppSettings, input: HollowCoreInput) {
  const calcHcWidth = input.hcWidth === "" ? 0 : input.hcWidth;
  const calcHcLength = input.hcLength === "" ? 0 : input.hcLength;
  const calcHcCount = input.hcCount === "" ? 1 : input.hcCount;
  const calcHcAdditionalPrice = input.hcAdditionalPrice === "" ? 0 : input.hcAdditionalPrice;
  const calcHcVatPercent = input.hcVatPercent === "" ? 0 : input.hcVatPercent;

  const selectedPricePerSqm = input.hcPricePerSqm === "" ? settings.prices.hcPriceSqm : parseFloat(input.hcPricePerSqm) || 0;
  const sqm = calcHcWidth * calcHcLength;
  const priceBeforeVatPerPiece = selectedPricePerSqm * sqm;
  const isVat = input.hcVatMode === "yes";
  const vatAmountPerPiece = isVat ? priceBeforeVatPerPiece * (calcHcVatPercent / 100) : 0;
  const rawPricePerPiece = priceBeforeVatPerPiece + vatAmountPerPiece + calcHcAdditionalPrice;
  const finalPricePerPiece = input.autoRoundPrice ? roundToBeautifulPrice(rawPricePerPiece) : rawPricePerPiece;
  const rawTotalPrice = finalPricePerPiece * calcHcCount;
  const totalPrice = input.autoRoundPrice ? roundToBeautifulPrice(rawTotalPrice) : rawTotalPrice;
  const weightPerMeter = settings.weights.slab * 2 * (calcHcWidth / 0.35);
  const totalWeight = weightPerMeter * calcHcLength * calcHcCount;

  return {
    calcHcWidth, calcHcLength, calcHcCount, calcHcAdditionalPrice, calcHcVatPercent,
    selectedPricePerSqm, sqm, priceBeforeVatPerPiece, isVat, vatAmountPerPiece,
    rawPricePerPiece, finalPricePerPiece, rawTotalPrice, totalPrice, weightPerMeter, totalWeight,
  };
}

// ---------------------------------------------------------------------------
// Drainage (pipes / basins)
// ---------------------------------------------------------------------------
export interface DrainageInput {
  itemCategory: string; // "pipe" | "basin"
  pipeSize: string; // "0.30" or custom id
  pipeStandard: "norm" | "t3" | "t2";
  basinSize: string;
  quantity: number | "";
  customPrice: string;
  additionalPrice: number | "";
  autoRoundPrice: boolean;
}

export interface DrainageDetails {
  price: number;
  weight: number;
  priceKey: any;
  weightKey: any;
  label: string;
}

export function getPipeDetails(settings: AppSettings, size: string, std: "norm" | "t3" | "t2"): DrainageDetails {
  if (size.startsWith("custom_")) {
    const cp = activeCustom(settings, (c) => c.category === "pipes").find((p) => p.id === size);
    if (cp) {
      return { price: cp.price || 0, weight: cp.weight || 0, priceKey: cp.id, weightKey: cp.id, label: `⭐ ${cp.name} ${cp.subLabel ? `(${cp.subLabel})` : ""}` };
    }
  }
  const u = getDrainageUnit(`pipe${size.replace(".", "")}`, std === "norm" ? "no_tis" : std, settings.prices, settings.weights);
  return {
    price: u.pricePerPiece,
    weight: u.weightPerPiece,
    priceKey: u.priceKey,
    weightKey: u.weightKey,
    label: `ท่อ คสล. Ø ${size} ม. ${std === "norm" ? "(ธรรมดา)" : std === "t3" ? "(มอก.3)" : "(มอก.2)"}`,
  };
}

export function getBasinDetails(settings: AppSettings, size: string): DrainageDetails {
  if (size.startsWith("custom_")) {
    const cp = activeCustom(settings, (c) => c.category === "basins").find((p) => p.id === size);
    if (cp) {
      return { price: cp.price || 0, weight: cp.weight || 0, priceKey: cp.id, weightKey: cp.id, label: `⭐ ${cp.name} ${cp.subLabel ? `(${cp.subLabel})` : ""}` };
    }
  }
  const u = getDrainageUnit(`basin${size.replace(".", "")}`, "no_tis", settings.prices, settings.weights);
  return { price: u.pricePerPiece, weight: u.weightPerPiece, priceKey: u.priceKey, weightKey: u.weightKey, label: `บ่อพัก คสล. ขนาด ${size} ม.` };
}

export function calculateDrainage(settings: AppSettings, input: DrainageInput) {
  const activeDetails = input.itemCategory === "pipe"
    ? getPipeDetails(settings, input.pipeSize, input.pipeStandard)
    : getBasinDetails(settings, input.basinSize);

  const calcPricePerUnit = input.customPrice === "" ? activeDetails.price : parseFloat(input.customPrice) || 0;
  const calcQty = input.quantity === "" ? 0 : input.quantity;
  const calcAdditionalPrice = input.additionalPrice === "" ? 0 : input.additionalPrice;
  const priceBeforeVat = calcPricePerUnit * calcQty;
  const vatAmount = priceBeforeVat * (settings.prices.vatPercent / 100);
  const rawTotalPrice = priceBeforeVat + vatAmount + calcAdditionalPrice;
  const totalPrice = input.autoRoundPrice ? roundToBeautifulPrice(rawTotalPrice) : rawTotalPrice;

  return {
    activeDetails, calcPricePerUnit, calcQty, calcAdditionalPrice,
    priceBeforeVat, vatAmount, rawTotalPrice, totalPrice,
    totalWeight: activeDetails.weight * calcQty,
  };
}
