/**
 * Turns raw AI output into table rows — WITHOUT silently inventing numbers.
 *
 * Every row gets a `review` object. A row is flagged (needsReview) when:
 *  - length / count are missing, not numbers, or outside sane ranges
 *  - the model code is unknown (would price at 0 ฿)
 *  - the numbers are not found in the text the AI says it read (sourceText)
 *  - the AI reports low confidence
 *  - a price was taken from the document instead of our catalogue
 * Legacy code replaced missing values with 2.5 m / 10 pcs without telling anyone.
 */
import { BatchCategory, CustomProduct, ItemReview, UniversalBatchItem } from "../types";
import { categoryOfModel, HC_WIDTHS, isValidModel } from "../catalog/models";
import { AUTO_JOINT_MIN_LENGTH_M, isJointSupportedModel } from "../calc/pile";
import { resolveWire, getWireAdjustment, SLAB_WIDTH_M } from "../calc/slab";
import { getPriceBasis } from "../calc/units";
import { normalizeWireCount } from "./wire";
import { numberAppearsIn, normalizeOrderText } from "./textNormalize";
import type { ScannedSlabItem } from "../calc/singleCalculators";

export interface RawAiItem {
  category?: string;
  model?: string;
  length?: number | string | null;
  count?: number | string | null;
  wireCount?: string | null;
  tisStandard?: string | null;
  connectionType?: string | null;
  hcWidth?: number | string | null;
  unitPrice?: number | string | null;
  priceUnit?: string | null; // per_piece | per_meter | per_sqm
  customPrice?: number | string | null; // legacy field = price per piece
  label?: string | null;
  sourceText?: string | null;
  confidence?: string | null; // high | medium | low
}

const newId = () => Math.random().toString(36).substring(2, 9);

export function toNumberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(normalizeOrderText(String(v)).replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Model / category normalisation
// ---------------------------------------------------------------------------
const CATEGORY_ALIASES: Record<string, BatchCategory> = {
  slab: "slab", slabs: "slab", แผ่นพื้น: "slab",
  pile: "pile", piles: "pile", เสาเข็ม: "pile",
  fence: "fence", เสารั้ว: "fence",
  hollow_core: "hollow_core", hollowcore: "hollow_core", hc: "hollow_core", แผ่นกลวง: "hollow_core",
  drainage: "drainage", pipe: "drainage", basin: "drainage", ท่อ: "drainage", บ่อพัก: "drainage",
  custom: "custom",
};

export function normalizeCategory(raw: unknown): BatchCategory | null {
  const k = String(raw ?? "").trim().toLowerCase().replace(/[\s-]/g, "_");
  return CATEGORY_ALIASES[k] ?? null;
}

function padSize(n: string): string {
  const v = parseFloat(n);
  if (!Number.isFinite(v)) return n;
  const cm = v < 10 ? Math.round(v * 100) : Math.round(v); // 0.3 → 30, 30 → 30, 100 → 100
  return String(cm).padStart(3, "0");
}

/** Map anything the AI may answer ("I-22", "S 26", "มอก", "pipe30", "pipe0.30") to our code. */
export function normalizeModelCode(rawModel: unknown, customProducts: CustomProduct[] = []): string {
  const original = String(rawModel ?? "").trim();
  if (!original) return "";
  if (customProducts.some((cp) => cp.id === original)) return original;

  const m = original.toLowerCase().replace(/\s+/g, "");
  if (/^(m\.?o\.?c|moc|มอก\.?|tis)$/.test(m)) return "m.o.c";
  if (/^(normal|ธรรมดา|no_?tis)$/.test(m)) return "normal";
  if (/^(hc|hollow_?core|แผ่นกลวง)$/.test(m)) return "hc";
  if (/^(hex|หกเหลี่ยม)$/.test(m)) return "hex";
  let r: RegExpMatchArray | null;
  if ((r = m.match(/^(?:i|ไอ)-?(15|18|22|26|30|35|40)$/))) return `i${r[1]}`;
  if ((r = m.match(/^(?:s|สี่เหลี่ยม(?:ตัน)?)-?(18|22|26|30|35|40)$/))) return `s${r[1]}`;
  if ((r = m.match(/^fence-?([34])(?:"|นิ้ว)?$/))) return `fence${r[1]}`;
  if ((r = m.match(/^pipe-?(\d+(?:\.\d+)?)$/))) return `pipe${padSize(r[1])}`;
  if ((r = m.match(/^basin-?(\d+(?:\.\d+)?)$/))) return `basin${padSize(r[1])}`;
  return m;
}

function normalizeTis(raw: unknown): "tis" | "no_tis" | "t2" | "t3" | null {
  const s = String(raw ?? "").trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return null;
  if (/^(t2|มอก\.?2|ชั้น2|class2)$/.test(s)) return "t2";
  if (/^(t3|มอก\.?3|ชั้น3|class3)$/.test(s)) return "t3";
  if (/^(no_?tis|ธรรมดา|none|normal)$/.test(s)) return "no_tis";
  if (/^(tis|มอก\.?|m\.?o\.?c|moc)$/.test(s)) return "tis";
  return null;
}

function normalizeHcWidth(raw: unknown): { width: 0.35 | 0.6 | 1.2; ok: boolean } {
  let v = toNumberOrNull(raw);
  if (v === null) return { width: 0.35, ok: true };
  if (v > 10) v = v / 100; // given in cm
  const match = HC_WIDTHS.find((w) => Math.abs(w - v!) < 0.021);
  return match ? { width: match as 0.35 | 0.6 | 1.2, ok: true } : { width: 0.35, ok: false };
}

// ---------------------------------------------------------------------------
// Sanity ranges (metres / pieces) — outside = flag for human review
// ---------------------------------------------------------------------------
const LENGTH_RANGE: Record<string, [number, number]> = {
  slab: [0.5, 6.0],
  hollow_core: [1.0, 15.0],
  pile: [1.0, 24.0],
  fence: [1.0, 4.0],
  custom: [0.1, 30.0],
};
const MAX_SANE_COUNT = 5000;

interface Ctx {
  customProducts: CustomProduct[];
  origin: ItemReview["origin"];
}

function finishReview(reasons: string[], origin: ItemReview["origin"], sourceText?: string | null): ItemReview {
  return { needsReview: reasons.length > 0, reasons, sourceText: sourceText ? String(sourceText).trim() : undefined, origin };
}

// ---------------------------------------------------------------------------
// Universal (all products)
// ---------------------------------------------------------------------------
export function normalizeUniversalAiItem(raw: RawAiItem, ctx: Ctx): UniversalBatchItem {
  const reasons: string[] = [];
  const src = raw.sourceText ? String(raw.sourceText) : "";

  // 1. Model & category ----------------------------------------------------
  let model = normalizeModelCode(raw.model, ctx.customProducts);
  let category = normalizeCategory(raw.category);
  const customProd = ctx.customProducts.find((cp) => cp.id === model);

  if (customProd) {
    category = "custom";
  } else {
    const fromModel = categoryOfModel(model);
    if (fromModel) {
      const fenceOk = category === "fence" && (model === "fence3" || model === "fence4");
      if (category && category !== fromModel && !fenceOk) {
        reasons.push(`AI จัดหมวด "${raw.category}" ไม่ตรงกับรุ่น ${model} — ใช้หมวดตามรุ่นสินค้า`);
      }
      if (!fenceOk) category = fromModel;
    }
  }
  if (!category) {
    category = "slab";
    reasons.push(`ไม่รู้จักประเภทสินค้า "${raw.category ?? ""}" — กรุณาเลือกประเภทเอง`);
  }
  if (category === "slab" && !model) model = "normal";
  if (category === "hollow_core" && !model) model = "hc";
  if (!isValidModel(category, model, ctx.customProducts)) {
    reasons.push(`ไม่รู้จักรุ่นสินค้า "${raw.model ?? ""}" — ราคาจะเป็น 0 จนกว่าจะเลือกรุ่นที่ถูกต้อง`);
  }

  // 2. Length ----------------------------------------------------------------
  const perPieceCustom = !!customProd && getPriceBasis(customProd.unit) === "per_piece";
  let length: number | "" = "";
  const lenNum = toNumberOrNull(raw.length);
  if (category === "drainage") {
    length = 1.0; // pipes & basins are priced per piece (legacy rule)
  } else if (lenNum === null || lenNum <= 0) {
    if (perPieceCustom) length = 1.0;
    else reasons.push("อ่านความยาวไม่ได้ — กรุณากรอกความยาว (ม.)");
  } else {
    length = round2(lenNum) === lenNum ? lenNum : round2(lenNum);
    const range = LENGTH_RANGE[category];
    if (range && (lenNum < range[0] || lenNum > range[1])) {
      reasons.push(`ความยาว ${lenNum} ม. ผิดปกติสำหรับสินค้านี้ (ปกติ ${range[0]}–${range[1]} ม.)`);
    }
  }

  // 3. Count -----------------------------------------------------------------
  let count: number | "" = "";
  const cntNum = toNumberOrNull(raw.count);
  if (cntNum === null || cntNum <= 0) {
    reasons.push("อ่านจำนวนไม่ได้ — กรุณากรอกจำนวน");
  } else if (!Number.isInteger(cntNum)) {
    count = Math.round(cntNum);
    reasons.push(`จำนวน ${cntNum} ไม่ใช่จำนวนเต็ม — ปัดเป็น ${count}`);
  } else {
    count = cntNum;
    if (cntNum > MAX_SANE_COUNT) reasons.push(`จำนวน ${cntNum} สูงผิดปกติ`);
  }

  // 4. Attributes ------------------------------------------------------------
  const item: UniversalBatchItem = {
    id: newId(),
    category,
    model,
    length,
    count,
    customPrice: "",
    label: raw.label ? String(raw.label) : "",
  };

  if (category === "slab") {
    item.wireCount = normalizeWireCount(raw.wireCount);
    if (raw.wireCount && raw.wireCount !== "auto" && item.wireCount === "auto") {
      reasons.push(`อ่านจำนวนลวด "${raw.wireCount}" ไม่ได้ — ใช้ลวดอัตโนมัติตามความยาว`);
    }
    const tis = normalizeTis(raw.tisStandard);
    item.tisStandard = model === "m.o.c" ? "tis" : "no_tis";
    if (tis === "tis" && model === "normal") reasons.push("เอกสารอาจระบุ มอก. แต่รุ่นที่อ่านได้เป็นแผ่นธรรมดา — กรุณาตรวจสอบ");
  } else if (category === "pile" || category === "fence") {
    const tis = normalizeTis(raw.tisStandard);
    item.tisStandard = tis === "tis" ? "tis" : "no_tis";
    const conn = String(raw.connectionType ?? "").toLowerCase();
    item.connectionType = /joint|ต่อ/.test(conn) ? "joint" : "single";
    if (isJointSupportedModel(model) && typeof length === "number" && length >= AUTO_JOINT_MIN_LENGTH_M) {
      item.connectionType = "joint";
    }
  } else if (category === "hollow_core") {
    const hc = normalizeHcWidth(raw.hcWidth);
    item.hcWidth = hc.width as 0.35 | 0.6 | 1.2;
    if (!hc.ok) reasons.push(`หน้ากว้างแผ่นกลวง "${raw.hcWidth}" ไม่ใช่ 0.35/0.60/1.20 — ใช้ 0.35 ชั่วคราว`);
  } else if (category === "drainage") {
    const tis = normalizeTis(raw.tisStandard);
    if (model.startsWith("basin")) {
      item.tisStandard = "no_tis";
    } else if (tis === "tis") {
      item.tisStandard = "t2";
      reasons.push("เอกสารระบุ มอก. แต่ไม่ระบุชั้น — ใช้ มอก.2 ชั่วคราว กรุณาเลือกชั้นที่ถูกต้อง");
    } else {
      item.tisStandard = tis ?? "no_tis";
    }
  }

  // 5. Price from the document (optional) ---------------------------------------
  const unitPrice = toNumberOrNull(raw.unitPrice);
  const legacyPiecePrice = toNumberOrNull(raw.customPrice);
  if (unitPrice !== null && unitPrice > 0) {
    const basis = String(raw.priceUnit ?? "per_piece");
    let perPiece: number | null = null;
    if (basis === "per_piece") perPiece = unitPrice;
    else if (typeof length === "number") {
      if (basis === "per_meter") perPiece = unitPrice * length;
      else if (basis === "per_sqm") perPiece = unitPrice * (category === "hollow_core" ? (item.hcWidth || 0.35) : SLAB_WIDTH_M) * length;
    }
    if (perPiece !== null) {
      item.customPrice = round2(perPiece);
      reasons.push(`ใช้ราคาจากเอกสาร ${unitPrice} บ.${basis === "per_sqm" ? "/ตร.ม." : basis === "per_meter" ? "/ม." : "/ชิ้น"} แทนราคาในระบบ — ลบช่อง "ราคาพิเศษ" ถ้าต้องการใช้ราคาระบบ`);
    } else {
      reasons.push(`พบราคาในเอกสาร ${unitPrice} บาท แต่คำนวณต่อชิ้นไม่ได้ (ไม่มีความยาว) — ยังไม่ได้นำไปใช้`);
    }
  } else if (legacyPiecePrice !== null && legacyPiecePrice > 0) {
    item.customPrice = legacyPiecePrice;
    reasons.push(`ใช้ราคาจากเอกสาร ${legacyPiecePrice} บ./ชิ้น แทนราคาในระบบ`);
  }

  // 6. Cross-check numbers against the text the AI read --------------------------
  if (src) {
    if (typeof length === "number" && category !== "drainage" && !perPieceCustom && !numberAppearsIn(src, length, { allowCm: true })) {
      reasons.push(`ความยาว ${length} ม. ไม่พบในข้อความต้นฉบับ "${src}"`);
    }
    if (typeof count === "number" && !numberAppearsIn(src, count)) {
      reasons.push(`จำนวน ${count} ไม่พบในข้อความต้นฉบับ "${src}"`);
    }
    const pm = model.match(/^([is])(\d{2})$/);
    if (pm) {
      const [, shape, size] = pm;
      const text = normalizeOrderText(src);
      if (!text.includes(size)) {
        reasons.push(`ขนาดเสา ${size} ไม่พบในข้อความต้นฉบับ "${src}"`);
      } else {
        const saysI = new RegExp(`(?:\\bi|ไอ)\\s*-?\\s*${size}`, "i").test(text);
        const saysS = new RegExp(`(?:\\bs|สี่เหลี่ยม(?:ตัน)?)\\s*-?\\s*${size}`, "i").test(text);
        if ((shape === "i" && saysS && !saysI) || (shape === "s" && saysI && !saysS)) {
          reasons.push(`AI เลือกเสา ${shape.toUpperCase()}-${size} แต่เอกสารเขียน ${shape === "i" ? "S" : "I"}-${size} — กรุณาตรวจสอบ`);
        }
      }
    }
  }
  if (String(raw.confidence ?? "").toLowerCase() === "low") reasons.push("AI ไม่มั่นใจในการอ่านบรรทัดนี้");

  item.review = finishReview(reasons, ctx.origin, src);
  return item;
}

// ---------------------------------------------------------------------------
// Slab-only scanner (หน้า "แผ่นพื้น" > สแกน)
// ---------------------------------------------------------------------------
export interface RawAiSlab {
  length?: number | string | null;
  count?: number | string | null;
  boardType?: string | null;
  customPriceSqm?: number | string | null;
  wireCount?: string | null;
  label?: string | null;
  sourceText?: string | null;
  confidence?: string | null;
}

/**
 * @param basePrices the base (4-wire) rates the user currently has in the
 *        "ราคาฐาน" boxes — used when the document has no price.
 */
export function normalizeAiSlab(raw: RawAiSlab, basePrices: { normal: number; moc: number }, origin: ItemReview["origin"]): ScannedSlabItem {
  const reasons: string[] = [];
  const src = raw.sourceText ? String(raw.sourceText) : "";
  const bt = String(raw.boardType ?? "");
  const isMoc = bt === "m.o.c" || bt === "moc" || /มอก/i.test(bt) || /ม\.อ\.ก/i.test(bt) || /tis/i.test(bt);
  const boardType = isMoc ? "m.o.c" : "normal";

  let length: number | "" = "";
  const lenNum = toNumberOrNull(raw.length);
  if (lenNum === null || lenNum <= 0) reasons.push("อ่านความยาวไม่ได้ — กรุณากรอกความยาว (ม.)");
  else {
    length = lenNum;
    if (lenNum < LENGTH_RANGE.slab[0] || lenNum > LENGTH_RANGE.slab[1]) reasons.push(`ความยาว ${lenNum} ม. ผิดปกติสำหรับแผ่นพื้น`);
  }

  let count: number | "" = "";
  const cntNum = toNumberOrNull(raw.count);
  if (cntNum === null || cntNum <= 0) reasons.push("อ่านจำนวนแผ่นไม่ได้ — กรุณากรอกจำนวน");
  else if (!Number.isInteger(cntNum)) { count = Math.round(cntNum); reasons.push(`จำนวน ${cntNum} ไม่ใช่จำนวนเต็ม — ปัดเป็น ${count}`); }
  else count = cntNum;

  const wireCount = normalizeWireCount(raw.wireCount);
  if (raw.wireCount && raw.wireCount !== "auto" && wireCount === "auto") reasons.push(`อ่านจำนวนลวด "${raw.wireCount}" ไม่ได้ — ใช้ลวดอัตโนมัติ`);

  let customPriceSqm: number | "" = isMoc ? basePrices.moc : basePrices.normal;
  const docRate = toNumberOrNull(raw.customPriceSqm);
  if (docRate !== null && docRate > 0) {
    // The document's rate is the FINAL rate for this sheet. This screen adds the
    // wire step on top of the base, so store base = docRate − wire step.
    const wire = resolveWire(wireCount, typeof length === "number" ? length : 0);
    const adj = getWireAdjustment(isMoc, wire) ?? 0;
    customPriceSqm = round2(docRate - adj);
    reasons.push(`ใช้ราคาจากเอกสาร ${docRate} บ./ตร.ม. (ฐาน ${customPriceSqm} + ค่าลวด ${adj})`);
  }

  if (src) {
    if (typeof length === "number" && !numberAppearsIn(src, length, { allowCm: true })) reasons.push(`ความยาว ${length} ม. ไม่พบในข้อความต้นฉบับ "${src}"`);
    if (typeof count === "number" && !numberAppearsIn(src, count)) reasons.push(`จำนวน ${count} ไม่พบในข้อความต้นฉบับ "${src}"`);
  }
  if (String(raw.confidence ?? "").toLowerCase() === "low") reasons.push("AI ไม่มั่นใจในการอ่านบรรทัดนี้");

  return {
    id: newId(),
    length,
    count,
    boardType,
    customPriceSqm,
    wireCount,
    label: raw.label ? String(raw.label) : `แผ่นพื้นขนาดความยาว ${length || "?"} เมตร`,
    review: finishReview(reasons, origin, src),
  };
}
