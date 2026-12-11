/**
 * Order text → estimate rows, with FIXED rules (no AI guessing).
 *
 * Works on text from any source: OCR of a photo / screenshot, a LINE chat
 * pasted as text, or typed by hand. Rules:
 *  - a number is a LENGTH only with a length unit (ม. เมตร m ซม.) or in
 *    "0.35x4.00" / "35x400" form;  a COUNT only with a count unit (แผ่น ต้น ท่อน …)
 *  - anything guessed is marked "ต้องตรวจสอบ" with the reason
 *  - a line with sizes but no product name inherits the product of the line above
 *    (e.g. "แผ่นพื้น มอก. ลวด 5" then "3.50 ม. 20 แผ่น")
 *  - prices written in the document are NOT used (catalogue prices only) — they are noted
 */
import type { Catalog, EstimateRow, Product, TisCode, WireCode } from "../types";
import { normalizeOrderText } from "./textNormalize";
import { resolveProduct, availableProducts } from "../catalog/resolve";

export type LineKind = "slab" | "hollow_core" | "pile" | "fence" | "drainage" | "custom";

export interface ParsedLine {
  lineNo: number;
  text: string;
  kind: LineKind | null;
  model?: string;
  tis?: TisCode;
  joint?: boolean;
  widthM?: number;
  wire: WireCode | "auto";
  length: number | null;
  count: number | null;
  inherited: boolean;
  customProductId?: string;
  reasons: string[];
  docPrice?: number;
}

// "แผ่น" only when NOT the start of "แผ่นพื้น"/"แผ่นกลวง" (product names)
const COUNT_UNITS = "แผ่น(?!พื้น|กลวง|รู)|ต้น|ท่อน|ชิ้น|อัน|ตัว|ชุด|ใบ|ลูก|คู่|pcs|pc\\.|ea";
// "ม" must NOT start "มอก" / "มม" (millimetres)
const METRE_UNIT = "(?:เมตร|ม(?!อ|ม|\\.อ)\\.?|m(?![a-z]))";
const PILE_SIZES = [15, 18, 22, 26, 30, 35, 40];

/** Clean OCR output: markdown tables, HTML tags, bullets, odd spaces. */
export function cleanOcrText(raw: string): string {
  return String(raw || "")
    .replace(/<\/?(?:br|p|div|tr|li)[^>]*>/gi, "\n")
    .replace(/<\/?t[dh][^>]*>/gi, " | ")
    .replace(/<[^>]+>/g, " ")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => !/^\|?\s*:?-{3,}/.test(l)) // markdown table separator
    .map((l) => l.replace(/^\s*[-*•·]\s+/, "").replace(/\s*\|\s*/g, " ").replace(/\s+/g, " ").trim())
    .join("\n");
}

interface Numbers { length: number | null; lengthGuessed: boolean; count: number | null; countGuessed: boolean; wire: WireCode | "auto"; docPrice?: number }

export function readNumbers(rawLine: string, sizeHint?: string): Numbers {
  let line = normalizeOrderText(rawLine);
  // Row number of a table / list: "1 แผ่นพื้น…", "2) เสาเข็ม…"
  line = line.replace(/^\s*\d{1,3}[.)]?\s+(?=แผ่น(?:พื้น|กลวง|รู)|เสา|ท่อ(?!น)|บ่อ|เข็ม|รั้ว|[A-Za-zก-ฮ]{2})/, "");
  // Remove prices so they are not taken as counts: "@210", "210 บาท", "ราคา 210"
  let docPrice: number | undefined;
  const pm = line.match(/(?:@|ราคา\s*)(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:บาท|บ\.|฿|\.-)/);
  if (pm) {
    docPrice = parseFloat(pm[1] || pm[2]);
    line = line.replace(pm[0], " ");
  }
  // Remove the product size (I-22, S-26, Ø0.60) so it is never read as a count
  if (sizeHint) line = line.replace(sizeHint, " ");
  line = line.replace(/(^|[\s(])[1lI|!\[\]8S5$]\s*-\s*(?:15|18|22|26|30|35|40)(?!\d)/, "$1 ");

  let wire: Numbers["wire"] = "auto";
  if (/ลวด\s*5\s*(?:มม|มิล)|5\s*(?:มม|มิล)\.?\s*ลวด/i.test(line)) wire = "5_mm_5";
  else {
    const w = line.match(/ลวด\s*([4-8])\s*(?:เส้น)?|([4-8])\s*เส้น|pc\s*([4-8])/i);
    if (w) wire = (w[1] || w[2] || w[3]) as WireCode;
  }
  const lineNoWire = line.replace(/ลวด\s*\d+\s*(?:เส้น|มม\.?|มิล)?|\d\s*เส้น|pc\s*\d/gi, " ");

  let length: number | null = null;
  let lengthGuessed = false;
  let count: number | null = null;
  let countGuessed = false;
  let m: RegExpMatchArray | null;
  if ((m = lineNoWire.match(/(?<![\d.])(?:0\.35|0\.60|0\.6|1\.20|1\.2)\s*x\s*(\d+(?:\.\d+)?)/i))) length = parseFloat(m[1]);
  else if ((m = lineNoWire.match(/(?<![\d.])(?:35|60|120)\s*x\s*(\d{3})(?![\d.])/i))) length = parseInt(m[1], 10) / 100;
  else if ((m = lineNoWire.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${METRE_UNIT}`, "i")))) length = parseFloat(m[1]);
  else if ((m = lineNoWire.match(/(\d+(?:\.\d+)?)\s*(?:ซม\.?|cm)/i))) length = parseFloat(m[1]) / 100;
  else if ((m = lineNoWire.match(/ยาว\s*(\d+(?:\.\d+)?)/))) length = parseFloat(m[1]);

  // If several numbers carry a count unit, the LAST one is the quantity column
  const cAll = [...lineNoWire.matchAll(new RegExp(`(\\d+)\\s*(?:${COUNT_UNITS})`, "gi"))];
  if (cAll.length) count = parseInt(cAll[cAll.length - 1][1], 10);
  else if ((m = lineNoWire.match(/(?:จำนวน|qty)\s*(\d+)/i))) count = parseInt(m[1], 10);

  if (length === null || count === null) {
    const xm = lineNoWire.match(/(?<![\d.])(\d+\.\d+)\s*x\s*(\d+)(?![\d.])/i);
    if (xm) {
      if (length === null) { length = parseFloat(xm[1]); lengthGuessed = true; }
      if (count === null) { count = parseInt(xm[2], 10); countGuessed = true; }
    }
  }
  const used = [length, count].filter((v): v is number => v !== null);
  if (length === null) {
    const dec = (lineNoWire.match(/(?<![\d.])\d+\.\d+(?![\d.])/g) || []).map(parseFloat).filter((n) => n !== 0.35 && n >= 0.5 && n <= 24);
    if (dec.length) { length = dec[0]; lengthGuessed = true; used.push(length); }
  }
  if (count === null) {
    const ints = (lineNoWire.match(/(?<![\d.:/])\d+(?![\d.:/])/g) || []).map((n) => parseInt(n, 10)).filter((n) => n > 0 && n < 5000 && !used.includes(n));
    if (ints.length) { count = ints[ints.length - 1]; countGuessed = true; }
  }
  return { length, lengthGuessed, count, countGuessed, wire, docPrice };
}

interface Kind { kind: LineKind; model?: string; tis?: TisCode; joint?: boolean; widthM?: number; sizeText?: string; ocrFix?: string }

/**
 * Offline OCR often reads the pile letter as a digit: "I-22" → "1-22", "S-26" → "8-26" / "5-26".
 * On a pile line, a digit + dash + pile size is turned back into I-xx / S-xx (and reported).
 */
function fixPileCode(t: string): { text: string; note?: string } {
  if (!/เสาเข็ม|เสา\s*เข็ม|เข็ม/.test(t)) return { text: t };
  let note: string | undefined;
  const out = t.replace(/(^|[\s(])([1lI|!\[\]]|[8S5$])\s*-\s*(15|18|22|26|30|35|40)(?!\d)/, (all, pre, ch, size) => {
    const isI = /[1lI|!\[\]]/.test(ch);
    if (ch === "I" || ch === "S") return all; // already correct
    if (!isI && size === "15") return all; // there is no S-15
    const fixed = `${isI ? "I" : "S"}-${size}`;
    note = `ภาพอ่านได้ "${ch}-${size}" ระบบตีความเป็น ${fixed} — ตรวจกับภาพว่าเป็นเสาไอหรือสี่เหลี่ยม`;
    return `${pre}${fixed}`;
  });
  return { text: out, note };
}

export function detectKind(line: string): Kind | null {
  const fixed = fixPileCode(normalizeOrderText(line));
  const t = fixed.text;
  const k = detectKindText(t);
  if (k && fixed.note) { k.ocrFix = fixed.note; k.sizeText = undefined; }
  return k;
}

function detectKindText(t: string): Kind | null {
  const isMoc = /มอก|ม\.อ\.ก|\btis\b|\bmoc\b/i.test(t);
  let m: RegExpMatchArray | null;

  if (/แผ่น(?:พื้น)?\s*(?:รู)?\s*กลวง|รูกลวง|hollow\s*core|\bhc\b/i.test(t) && !/หกเหลี่ยม/.test(t)) {
    let widthM = 0.35;
    if (/(?<![\d.])(?:0\.60?|60\s*ซม)(?![\d])/.test(t)) widthM = 0.6;
    else if (/(?<![\d.])(?:1\.20?|120\s*ซม)(?![\d])/.test(t)) widthM = 1.2;
    return { kind: "hollow_core", model: "hc", widthM };
  }
  if (/ท่อ|บ่อพัก|ปากบ่อ|\bpipe\b|\bbasin\b/i.test(t)) {
    const isBasin = /บ่อ|basin/i.test(t);
    const sizes: Record<string, string> = { "0.3": "030", "0.4": "040", "0.5": "050", "0.6": "060", "0.8": "080", "1": "100", "1.2": "120", "1.5": "150", "30": "030", "40": "040", "50": "050", "60": "060", "80": "080", "100": "100", "120": "120", "150": "150" };
    let code: string | undefined;
    let sizeText: string | undefined;
    for (const s of t.match(/(?:ø|Ø|⌀)?\s*\d+(?:\.\d+)?/g) || []) {
      const v = String(parseFloat(s.replace(/[^\d.]/g, "")));
      if (sizes[v]) { code = sizes[v]; sizeText = s; break; }
    }
    if (!code) return { kind: "drainage" };
    let tis: TisCode = "no_tis";
    if (/มอก\.?\s*2|ชั้น\s*2|มอก2/i.test(t)) tis = "t2";
    else if (/มอก\.?\s*3|ชั้น\s*3|มอก3/i.test(t)) tis = "t3";
    else if (isMoc) tis = "tis";
    return { kind: "drainage", model: `${isBasin ? "basin" : "pipe"}${code}`, tis: isBasin ? "no_tis" : tis, sizeText };
  }
  if (/เสารั้ว|รั้วหน้า|เสาเข็มรั้ว/.test(t)) {
    return { kind: "fence", model: /4\s*(?:"|นิ้ว|”)|หน้า\s*4/.test(t) ? "fence4" : "fence3" };
  }
  const joint = /ท่อนต่อ|\bต่อ\b|เชื่อม|joint|หูเหล็ก/i.test(t);
  if (/หกเหลี่ยม|\bhex\b/i.test(t)) return { kind: "pile", model: "hex", joint };
  if ((m = t.match(/(?:\bi\s*-?\s*|ไอ\s*-?\s*|ตัวไอ\s*)(15|18|22|26|30|35|40)(?!\d)/i))) {
    return { kind: "pile", model: `i${m[1]}`, tis: isMoc ? "tis" : "no_tis", joint, sizeText: m[0] };
  }
  if ((m = t.match(/(?:\bs\s*-?\s*|สี่เหลี่ยม(?:ตัน)?\s*|ตัน\s*)(18|22|26|30|35|40)(?!\d)/i))) {
    return { kind: "pile", model: `s${m[1]}`, joint, sizeText: m[0] };
  }
  if (/เสาเข็ม|เสา\s*เข็ม/.test(t)) return { kind: "pile", joint };
  if (/แผ่นพื้น|พื้นสำเร็จ|แผ่นพื้นสำเร็จรูป|พื้นอัดแรง/.test(t) || /(?<![\d.])0\.35\s*x/.test(t) || /(?<![\d.])35\s*x\s*\d{3}/.test(t)) {
    return { kind: "slab", model: isMoc ? "m.o.c" : "normal", tis: isMoc ? "tis" : "no_tis" };
  }
  return null;
}

/** Parse a whole text block. */
export function parseOrderText(text: string, customProducts: Product[] = []): ParsedLine[] {
  const out: ParsedLine[] = [];
  let context: (Kind & { wire: WireCode | "auto"; customProductId?: string }) | null = null;
  const lines = cleanOcrText(text).split("\n");

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    const norm = normalizeOrderText(line).toLowerCase();

    // custom products by name / alias (longest first)
    let custom: Product | undefined;
    let best = 0;
    for (const p of customProducts) {
      for (const key of [p.name, ...(p.aliases || [])]) {
        const k = (key || "").trim().toLowerCase();
        if (k.length >= 3 && norm.includes(k) && k.length > best) { custom = p; best = k.length; }
      }
    }

    const kind: Kind | null = custom ? { kind: "custom" } : detectKind(line);
    const nums = readNumbers(line, kind?.sizeText);
    const hasNumbers = nums.length !== null || nums.count !== null;

    if (!kind && !hasNumbers) return; // greeting, time stamp, name …
    if (!kind && /^\d{1,2}[:.]\d{2}(?:\s*น\.?)?$/.test(normalizeOrderText(line))) return; // chat time

    const reasons: string[] = [];
    let k = kind;
    let inherited = false;
    let wire = nums.wire;
    if (!k) {
      if (context && (nums.length !== null || nums.count !== null)) {
        k = context;
        inherited = true;
        if (wire === "auto") wire = context.wire;
      } else {
        reasons.push("ไม่รู้ว่าเป็นสินค้าอะไร — กรุณาเลือกสินค้าเอง");
      }
    } else if (!hasNumbers) {
      // header line like "แผ่นพื้น มอก. ลวด 5 เส้น" — remember it for the next lines
      context = { ...k, wire: nums.wire, customProductId: custom?.id };
      return;
    } else {
      context = { ...k, wire: nums.wire, customProductId: custom?.id };
    }

    if (k?.ocrFix && !inherited) reasons.push(k.ocrFix);
    if (k && k.kind === "pile" && !k.model) reasons.push("ไม่พบขนาดเสาเข็ม (เช่น I-22, S-26) — กรุณาเลือกรุ่น");
    if (k && k.kind === "drainage" && !k.model) reasons.push("ไม่พบขนาดท่อ/บ่อพัก — กรุณาเลือกรุ่น");
    if (k?.kind === "drainage" && k.tis === "tis") reasons.push("ระบุ มอก. แต่ไม่ระบุชั้น — ระบบเลือก มอก. ชั้น 2 กรุณาตรวจสอบ");

    const pieceOnly = k?.kind === "drainage" || (custom && custom.priceUnit === "piece");
    let length = nums.length;
    if (pieceOnly && length === null) length = 1;
    if (!pieceOnly) {
      if (length === null) reasons.push("ไม่พบความยาว — กรุณากรอกความยาว (ม.)");
      else if (nums.lengthGuessed) reasons.push(`เดาความยาวเป็น ${length} ม. (ไม่มีหน่วย ม./เมตร)`);
    }
    if (nums.count === null) reasons.push("ไม่พบจำนวน — กรุณากรอกจำนวน");
    else if (nums.countGuessed) reasons.push(`เดาจำนวนเป็น ${nums.count} (ไม่มีหน่วย แผ่น/ต้น/ชิ้น)`);
    if (length !== null && !pieceOnly) {
      const max = k?.kind === "slab" ? 6 : k?.kind === "hollow_core" ? 15 : 24;
      if (length < 0.5 || length > max) reasons.push(`ความยาว ${length} ม. ผิดปกติสำหรับสินค้านี้`);
    }
    if (nums.count !== null && nums.count > 5000) reasons.push(`จำนวน ${nums.count} สูงผิดปกติ`);

    out.push({
      lineNo: idx + 1,
      text: line,
      kind: k?.kind ?? null,
      model: k?.model,
      tis: k?.tis,
      joint: k?.joint,
      widthM: k?.widthM,
      wire,
      length,
      count: nums.count,
      inherited,
      customProductId: custom?.id ?? (inherited ? context?.customProductId : undefined),
      reasons,
      docPrice: nums.docPrice,
    });
  });
  return out;
}

const newId = () => Math.random().toString(36).slice(2, 9);

/** Turn parsed lines into estimate rows priced from the chosen supplier's catalogue. */
export function linesToRows(lines: ParsedLine[], catalog: Catalog, supplierId: string, origin: "ocr" | "text"): EstimateRow[] {
  const products = availableProducts(catalog, supplierId);
  const cfg = catalog.config;
  return lines.map((l) => {
    const reasons = [...l.reasons];
    let product: Product | undefined;
    if (l.customProductId) product = products.find((p) => p.id === l.customProductId);
    else if (l.model) {
      // ≥ 8 m piles that come in joint versions are sold as ท่อนต่อ (old rule)
      let joint = l.joint;
      if (l.kind === "pile" && l.length !== null && l.length >= cfg.autoJointMinLengthM) joint = true;
      product = resolveProduct(products, { model: l.model, tis: l.tis, joint });
      if (!product && l.model) reasons.push(`ซัพพลายเออร์นี้ไม่มีสินค้า ${l.model} ในแค็ตตาล็อก — กรุณาเลือกสินค้าเอง`);
    }
    if (l.docPrice !== undefined) reasons.push(`เอกสารมีราคา ${l.docPrice} — ระบบใช้ราคาในแค็ตตาล็อกแทน (แก้ได้ที่ช่องราคาต่อชิ้น)`);
    return {
      id: newId(),
      productId: product?.id ?? "",
      length: l.length ?? "",
      count: l.count ?? "",
      wire: product?.priceUnit === "sqm_slab" ? l.wire : undefined,
      widthM: product?.group === "hollow_core" ? l.widthM ?? cfg.hcWidths[0] : undefined,
      piecePrice: "",
      rate: "",
      note: l.inherited ? `ต่อจากหัวข้อด้านบน` : undefined,
      review: { needsReview: reasons.length > 0, reasons, sourceText: l.text, origin },
    };
  });
}
