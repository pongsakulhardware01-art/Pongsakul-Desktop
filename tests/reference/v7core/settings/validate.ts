/**
 * Strict validation before anything is written to the database.
 * A price that is NaN, negative, text or missing would silently produce wrong
 * quotations, so such a save is rejected with a Thai message per field.
 */
import { AppSettings, CustomProduct, Prices, Weights } from "../types";
import { defaultPrices, defaultWeights } from "../data";

export interface ValidationIssue { path: string; message: string }

const MAX_VALUE = 10_000_000;

export function toFiniteNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "" && /^-?\d+(\.\d+)?$/.test(v.trim())) return parseFloat(v);
  return null;
}

/** Coerces numeric strings in place; records every invalid field. */
function checkNumberMap(map: any, allowedKeys: string[], path: string, issues: ValidationIssue[], label: string) {
  if (map === undefined || map === null) return;
  if (typeof map !== "object") { issues.push({ path, message: `${label} ต้องเป็นออบเจกต์` }); return; }
  for (const key of Object.keys(map)) {
    if (!allowedKeys.includes(key)) continue; // unknown keys are kept as-is (forward compatible)
    const n = toFiniteNumber(map[key]);
    if (n === null) issues.push({ path: `${path}.${key}`, message: `${label} "${key}" ไม่ใช่ตัวเลข (${JSON.stringify(map[key])})` });
    else if (n < 0) issues.push({ path: `${path}.${key}`, message: `${label} "${key}" ติดลบไม่ได้ (${n})` });
    else if (n > MAX_VALUE) issues.push({ path: `${path}.${key}`, message: `${label} "${key}" สูงผิดปกติ (${n})` });
    else map[key] = n;
  }
}

export function validateCustomProduct(cp: any, path: string, issues: ValidationIssue[]): void {
  if (!cp || typeof cp !== "object") { issues.push({ path, message: "ข้อมูลสินค้าไม่ถูกต้อง" }); return; }
  if (typeof cp.id !== "string" || !cp.id.trim()) issues.push({ path: `${path}.id`, message: "สินค้าไม่มีรหัส (id)" });
  if (typeof cp.name !== "string" || !cp.name.trim()) issues.push({ path: `${path}.name`, message: `สินค้า ${cp.id || ""} ไม่มีชื่อ` });
  for (const f of ["price", "cost", "weight"] as const) {
    if (cp[f] === undefined || cp[f] === "") { cp[f] = 0; continue; }
    const n = toFiniteNumber(cp[f]);
    if (n === null || n < 0) issues.push({ path: `${path}.${f}`, message: `สินค้า "${cp.name || cp.id}" ค่า ${f} ไม่ถูกต้อง (${JSON.stringify(cp[f])})` });
    else cp[f] = n;
  }
  if (cp.markup !== undefined) {
    const n = toFiniteNumber(cp.markup);
    if (n === null) issues.push({ path: `${path}.markup`, message: `สินค้า "${cp.name}" ส่วนต่างไม่ใช่ตัวเลข` });
    else cp.markup = n;
  }
  if (typeof cp.unit !== "string" || !cp.unit) cp.unit = "บ./ชิ้น";
  if (typeof cp.weightUnit !== "string" || !cp.weightUnit) cp.weightUnit = "กก./ชิ้น";
}

const PRICE_KEYS = Object.keys(defaultPrices);
const WEIGHT_KEYS = Object.keys(defaultWeights);

/**
 * Validates (and coerces numeric strings in) a full settings object.
 * Returns the list of problems; empty list = OK to save.
 */
export function validateSettings(s: AppSettings): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!s || typeof s !== "object") return [{ path: "", message: "ข้อมูลตั้งค่าไม่ถูกต้อง" }];
  if (!Array.isArray(s.suppliers) || s.suppliers.length === 0) {
    issues.push({ path: "suppliers", message: "ต้องมีซัพพลายเออร์อย่างน้อย 1 ราย" });
    return issues;
  }

  const seen = new Set<string>();
  s.suppliers.forEach((sup, i) => {
    const p = `suppliers[${i}]`;
    if (!sup || typeof sup.id !== "string" || !sup.id.trim()) { issues.push({ path: `${p}.id`, message: `ซัพพลายเออร์ลำดับ ${i + 1} ไม่มีรหัส` }); return; }
    if (seen.has(sup.id)) issues.push({ path: `${p}.id`, message: `รหัสซัพพลายเออร์ซ้ำ: ${sup.id}` });
    seen.add(sup.id);
    if (typeof sup.name !== "string" || !sup.name.trim()) issues.push({ path: `${p}.name`, message: `ซัพพลายเออร์ ${sup.id} ไม่มีชื่อ` });
    checkNumberMap(sup.prices, PRICE_KEYS, `${p}.prices`, issues, `ราคา (${sup.name || sup.id})`);
    checkNumberMap(sup.costs, PRICE_KEYS, `${p}.costs`, issues, `ต้นทุน (${sup.name || sup.id})`);
    checkNumberMap(sup.weights, WEIGHT_KEYS, `${p}.weights`, issues, `น้ำหนัก (${sup.name || sup.id})`);
    const pids = new Set<string>();
    (sup.customProducts || []).forEach((cp: CustomProduct, j: number) => {
      validateCustomProduct(cp, `${p}.customProducts[${j}]`, issues);
      if (cp?.id && pids.has(cp.id)) issues.push({ path: `${p}.customProducts[${j}].id`, message: `รหัสสินค้าซ้ำ: ${cp.id}` });
      if (cp?.id) pids.add(cp.id);
    });
    const tiers = sup.deliveryConfig?.distanceTiers || [];
    tiers.forEach((t: any, k: number) => {
      for (const f of ["minKm", "maxKm", "price"]) {
        const n = toFiniteNumber(t?.[f]);
        if (n === null || n < 0) issues.push({ path: `${p}.deliveryConfig.distanceTiers[${k}].${f}`, message: `ช่วงค่าขนส่งลำดับ ${k + 1} (${sup.name}) ค่า ${f} ไม่ถูกต้อง` });
        else t[f] = n;
      }
    });
  });

  if (!s.suppliers.some((sup) => sup.id === s.activeSupplierId)) {
    issues.push({ path: "activeSupplierId", message: `ไม่พบซัพพลายเออร์ที่เลือกใช้งาน (${s.activeSupplierId})` });
  }
  checkNumberMap(s.prices, PRICE_KEYS, "prices", issues, "ราคา");
  checkNumberMap(s.costs, PRICE_KEYS, "costs", issues, "ต้นทุน");
  checkNumberMap(s.weights, WEIGHT_KEYS, "weights", issues, "น้ำหนัก");
  (s.customProducts || []).forEach((cp, j) => validateCustomProduct(cp, `customProducts[${j}]`, issues));

  return issues;
}

/** Validate a partial price/weight patch from the admin API. */
export function validatePatch(kind: "prices" | "weights", patch: any): { clean: Partial<Prices> | Partial<Weights>; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const keys = kind === "prices" ? PRICE_KEYS : WEIGHT_KEYS;
  const clean: any = {};
  if (!patch || typeof patch !== "object") return { clean, issues: [{ path: kind, message: "ข้อมูลไม่ถูกต้อง" }] };
  for (const [k, v] of Object.entries(patch)) {
    if (!keys.includes(k)) { issues.push({ path: `${kind}.${k}`, message: `ไม่รู้จักรายการ "${k}"` }); continue; }
    const n = toFiniteNumber(v);
    if (n === null || n < 0 || n > MAX_VALUE) issues.push({ path: `${kind}.${k}`, message: `"${k}" ต้องเป็นตัวเลข 0 ขึ้นไป (ได้ ${JSON.stringify(v)})` });
    else clean[k] = n;
  }
  return { clean, issues };
}
