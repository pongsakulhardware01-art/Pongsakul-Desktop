/**
 * Offline (no-AI) order-text reader. Used when the AI service is unreachable.
 *
 * Rules are deliberately conservative: a number is only taken as a length when
 * it has a length unit (ม. / เมตร / m / ซม.) or sits in a "0.35 x L" / "35x400"
 * pattern, and only taken as a count when it has a count unit (แผ่น ต้น ท่อน …).
 * Anything guessed is flagged for review instead of silently defaulting.
 *
 * FIXES vs V.6.4:
 *  - "เสาเข็มไอ I-22 …", "เสาเข็ม S-26 …", "หกเหลี่ยม" were read as SLABS
 *    (the pile branch only matched fence posts). Now detected as piles.
 *  - "20 มอก" was read as length 20 m ("ม" in "มอก"). Fixed.
 *  - Missing length/count no longer becomes 2.0 m / 10 pcs silently.
 *  - Thai digits (๓.๕๐) and "1,200" are understood.
 */
import { CustomProduct, UniversalBatchItem, BatchCategory } from "../types";
import { AUTO_JOINT_MIN_LENGTH_M, isJointSupportedModel } from "../calc/pile";
import { isPieceUnit } from "../calc/units";
import { normalizeOrderText } from "./textNormalize";

const newId = () => Math.random().toString(36).substring(2, 9);

const COUNT_UNITS = "แผ่นพื้น|แผ่น|ต้น|ท่อน|ชิ้น|อัน|ตัว|ชุด|ใบ|ลูก|คู่|pcs|pc\\.|ea";
// "ม" must NOT be the start of "มอก" / "มม" (millimetres)
const METRE_UNIT = "(?:เมตร|ม(?!อ|ม|\\.อ)\\.?|m(?![a-z]))";

export interface LineReading {
  length: number | null;
  lengthGuessed: boolean;
  count: number | null;
  countGuessed: boolean;
  wire: "4" | "5" | "6" | "7" | "8" | "5_mm_5" | "auto";
  isMoc: boolean;
}

/** Read length / count / wire / มอก from ONE line of text. */
export function readLineNumbers(rawLine: string): LineReading {
  const line = normalizeOrderText(rawLine);
  const used: number[] = [];
  let length: number | null = null;
  let lengthGuessed = false;
  let count: number | null = null;
  let countGuessed = false;

  // Wire: "ลวด 5 เส้น", "5 เส้น", "PC5", "ลวด 5 มม."
  let wire: LineReading["wire"] = "auto";
  if (/ลวด\s*5\s*(?:มม|มิล)|5\s*(?:มม|มิล)\.?\s*(?:ลวด)?/i.test(line) && /ลวด/.test(line)) wire = "5_mm_5";
  else {
    const w = line.match(/ลวด\s*([4-8])\s*(?:เส้น)?|([4-8])\s*เส้น|pc\s*([4-8])/i);
    if (w) wire = (w[1] || w[2] || w[3]) as LineReading["wire"];
  }
  const isMoc = /มอก|ม\.อ\.ก|\btis\b|\bmoc\b/i.test(line);

  // Length — most specific patterns first
  let m: RegExpMatchArray | null;
  if ((m = line.match(/(?:0\.35|0\.60|0\.6|1\.20|1\.2)\s*x\s*(\d+(?:\.\d+)?)/i))) {
    length = parseFloat(m[1]);
  } else if ((m = line.match(/(?<![\d.])(35|60|120)\s*x\s*(\d{3})(?![\d.])/i))) {
    length = parseInt(m[2], 10) / 100; // 35x400 (cm)
  } else if ((m = line.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${METRE_UNIT}`, "i")))) {
    length = parseFloat(m[1]);
  } else if ((m = line.match(/(\d+(?:\.\d+)?)\s*(?:ซม\.?|cm)/i))) {
    length = parseFloat(m[1]) / 100;
  } else if ((m = line.match(/ยาว\s*(\d+(?:\.\d+)?)/))) {
    length = parseFloat(m[1]);
  }

  // Count — only with a unit word
  const c = line.match(new RegExp(`(\\d+)\\s*(?:${COUNT_UNITS})`, "i"));
  if (c) count = parseInt(c[1], 10);

  // Guesses (flagged): "3.5 x 20" → length 3.5, count 20
  if (length === null || count === null) {
    const xm = line.match(/(\d+\.\d+)\s*x\s*(\d+)(?![\d.])/i);
    if (xm) {
      if (length === null) { length = parseFloat(xm[1]); lengthGuessed = true; }
      if (count === null) { count = parseInt(xm[2], 10); countGuessed = true; }
    }
  }
  if (length !== null) used.push(length);
  if (count !== null) used.push(count);

  if (length === null) {
    const dec = (line.match(/\d+\.\d+/g) || []).map(parseFloat).filter((n) => n !== 0.35 && n >= 0.5 && n <= 24);
    if (dec.length > 0) { length = dec[0]; lengthGuessed = true; used.push(length); }
  }
  if (count === null) {
    const ints = (line.match(/(?<![\d.])\d+(?![\d.])/g) || []).map((n) => parseInt(n, 10))
      .filter((n) => n > 0 && n < 5000 && !used.includes(n) && String(n) !== wire && ![15, 18, 22, 26, 30, 35, 40].includes(n));
    if (ints.length > 0) { count = ints[ints.length - 1]; countGuessed = true; }
  }

  return { length, lengthGuessed, count, countGuessed, wire, isMoc };
}

function detectPileModel(line: string): string | null {
  let m: RegExpMatchArray | null;
  if (/หกเหลี่ยม|\bhex\b/i.test(line)) return "hex";
  if ((m = line.match(/(?:\bi\s*-?\s*|ไอ\s*-?\s*|ตัวไอ\s*)(15|18|22|26|30|35|40)\b/i))) return `i${m[1]}`;
  if ((m = line.match(/(?:\bs\s*-?\s*|สี่เหลี่ยม(?:ตัน)?\s*)(18|22|26|30|35|40)\b/i))) return `s${m[1]}`;
  return null;
}

function detectDrainage(line: string): { model: string; std: "no_tis" | "t2" | "t3" } | null {
  if (!/ท่อ|บ่อพัก|ปากบ่อ|pipe|basin/i.test(line)) return null;
  const isBasin = /บ่อ|basin/i.test(line);
  // diameter: 0.30 / 30 ซม. / Ø30 / 1.00 ม.
  const sizes: Record<string, string> = { "0.3": "030", "0.4": "040", "0.5": "050", "0.6": "060", "0.8": "080", "1": "100", "1.2": "120", "1.5": "150",
    "30": "030", "40": "040", "50": "050", "60": "060", "80": "080", "100": "100", "120": "120", "150": "150" };
  let code: string | null = null;
  for (const n of line.match(/\d+(?:\.\d+)?/g) || []) {
    const key = String(parseFloat(n));
    if (sizes[key]) { code = sizes[key]; break; }
  }
  if (!code) return null;
  let std: "no_tis" | "t2" | "t3" = "no_tis";
  if (/มอก\.?\s*2|ชั้น\s*2|มอก2/i.test(line)) std = "t2";
  else if (/มอก\.?\s*3|ชั้น\s*3|มอก3/i.test(line)) std = "t3";
  return { model: `${isBasin ? "basin" : "pipe"}${code}`, std: isBasin ? "no_tis" : std };
}

/** Parse a multi-line order into batch rows (every row carries a review). */
export function parseUniversalTextOffline(text: string, customProducts: CustomProduct[] = []): UniversalBatchItem[] {
  const rows: UniversalBatchItem[] = [];
  for (const rawLine of String(text || "").split("\n")) {
    const line = normalizeOrderText(rawLine);
    if (!line) continue;
    const reasons: string[] = [];
    const nums = readLineNumbers(line);

    let category: BatchCategory = "slab";
    let model = "normal";
    let tisStandard: UniversalBatchItem["tisStandard"] = nums.isMoc ? "tis" : "no_tis";
    let connectionType: "single" | "joint" = "single";
    let hcWidth: 0.35 | 0.6 | 1.2 = 0.35;
    let length: number | "" = nums.length ?? "";
    let count: number | "" = nums.count ?? "";

    const custom = customProducts.find((cp) => cp.name && line.toLowerCase().includes(cp.name.toLowerCase()));
    const drainage = detectDrainage(line);
    const pileModel = detectPileModel(line);

    if (custom) {
      category = "custom";
      model = custom.id;
      if (isPieceUnit(custom.unit) && length === "") length = 1.0;
    } else if (/แผ่น(?:พื้น)?\s*(?:รู)?\s*กลวง|รูกลวง|hollow\s*core|\bhc\b/i.test(line) && !/หกเหลี่ยม/.test(line)) {
      category = "hollow_core";
      model = "hc";
      if (/(?<![\d.])(0\.60|0\.6|60\s*ซม)/.test(line)) hcWidth = 0.6;
      else if (/(?<![\d.])(1\.20|1\.2|120\s*ซม)/.test(line)) hcWidth = 1.2;
    } else if (drainage) {
      category = "drainage";
      model = drainage.model;
      tisStandard = drainage.std;
      length = 1.0;
    } else if (/เสารั้ว|รั้วหน้า|เสาเข็มรั้ว/i.test(line)) {
      category = "pile";
      model = /4\s*(?:"|นิ้ว|”)|หน้า\s*4/.test(line) ? "fence4" : "fence3";
    } else if (pileModel || /เสาเข็ม|เสา\s*เข็ม/.test(line)) {
      category = "pile";
      if (pileModel) model = pileModel;
      else { model = ""; reasons.push("ไม่พบขนาดเสาเข็ม (เช่น I-22, S-26) — กรุณาเลือกรุ่น"); }
      if (/ท่อนต่อ|ต่อ|joint|หูเหล็ก|เหล็กเชื่อม/i.test(line)) connectionType = "joint";
    } else {
      category = "slab";
      model = nums.isMoc ? "m.o.c" : "normal";
    }

    if (category === "pile" && isJointSupportedModel(model) && typeof length === "number" && length >= AUTO_JOINT_MIN_LENGTH_M) {
      connectionType = "joint";
    }

    if (length === "" ) reasons.push("ไม่พบความยาว — กรุณากรอกความยาว (ม.)");
    else if (nums.lengthGuessed && category !== "drainage") reasons.push(`เดาความยาวเป็น ${length} ม. (ไม่มีหน่วย ม./เมตร) — กรุณาตรวจสอบ`);
    if (count === "") reasons.push("ไม่พบจำนวน — กรุณากรอกจำนวน");
    else if (nums.countGuessed) reasons.push(`เดาจำนวนเป็น ${count} (ไม่มีหน่วย แผ่น/ต้น/ชิ้น) — กรุณาตรวจสอบ`);
    if (typeof length === "number" && (length < 0.1 || length > 30)) {
      reasons.push(`ความยาว ${length} ม. ผิดปกติ`);
    }

    const item: UniversalBatchItem = {
      id: newId(),
      category,
      model,
      length,
      count,
      wireCount: category === "slab" ? nums.wire : undefined,
      tisStandard: category === "hollow_core" || category === "custom" ? undefined : tisStandard,
      connectionType: category === "pile" ? connectionType : undefined,
      hcWidth: category === "hollow_core" ? hcWidth : undefined,
      customPrice: "",
      label: rawLine.trim(),
      review: { needsReview: reasons.length > 0, reasons, sourceText: rawLine.trim(), origin: "offline_text" },
    };
    if (category === "pile" && model === "") item.model = "i18";
    rows.push(item);
  }
  return rows;
}

/** Slab-only offline reader for the slab screen. */
export function parseSlabTextOffline(text: string, basePrices: { normal: number; moc: number }) {
  return String(text || "").split("\n").map((rawLine) => rawLine.trim()).filter(Boolean).map((rawLine) => {
    const nums = readLineNumbers(rawLine);
    const reasons: string[] = [];
    if (nums.length === null) reasons.push("ไม่พบความยาว — กรุณากรอกความยาว (ม.)");
    else if (nums.lengthGuessed) reasons.push(`เดาความยาวเป็น ${nums.length} ม. — กรุณาตรวจสอบ`);
    if (nums.count === null) reasons.push("ไม่พบจำนวนแผ่น — กรุณากรอกจำนวน");
    else if (nums.countGuessed) reasons.push(`เดาจำนวนเป็น ${nums.count} แผ่น — กรุณาตรวจสอบ`);
    if (nums.length !== null && (nums.length < 0.5 || nums.length > 6)) reasons.push(`ความยาว ${nums.length} ม. ผิดปกติสำหรับแผ่นพื้น`);
    const boardType = nums.isMoc ? "m.o.c" : "normal";
    return {
      id: newId(),
      length: (nums.length ?? "") as number | "",
      count: (nums.count ?? "") as number | "",
      boardType,
      customPriceSqm: (boardType === "m.o.c" ? basePrices.moc : basePrices.normal) as number | "",
      wireCount: nums.wire as string,
      label: rawLine,
      review: { needsReview: reasons.length > 0, reasons, sourceText: rawLine, origin: "offline_text" as const },
    };
  });
}
