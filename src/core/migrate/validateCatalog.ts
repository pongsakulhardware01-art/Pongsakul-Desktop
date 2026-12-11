/** Checks before anything is written: numbers must be real numbers ≥ 0, ids unique, names present. */
import type { Catalog, PriceEntry, Product, Supplier } from "../types";

export function validPrice(e: Pick<PriceEntry, "price" | "cost" | "weight">): string | null {
  for (const [k, label] of [["price", "ราคาขาย"], ["cost", "ต้นทุน"], ["weight", "น้ำหนัก"]] as const) {
    const v = e[k];
    if (typeof v !== "number" || !Number.isFinite(v)) return `${label}ต้องเป็นตัวเลข`;
    if (v < 0) return `${label}ติดลบไม่ได้`;
    if (v > 10_000_000) return `${label}สูงผิดปกติ`;
  }
  return null;
}

export function validProduct(p: Product): string | null {
  if (!p.id) return "สินค้าไม่มีรหัส";
  if (!p.name?.trim()) return "กรุณาใส่ชื่อสินค้า";
  if (!["sqm_slab", "sqm", "m", "piece"].includes(p.priceUnit)) return "หน่วยราคาไม่ถูกต้อง";
  if (!["kg_per_m", "kg_per_sqm", "kg_per_piece"].includes(p.weightUnit)) return "หน่วยน้ำหนักไม่ถูกต้อง";
  return null;
}

export function validSupplier(s: Supplier): string | null {
  if (!s.id) return "ซัพพลายเออร์ไม่มีรหัส";
  if (!s.name?.trim()) return "กรุณาใส่ชื่อซัพพลายเออร์";
  return null;
}

export function validateCatalog(c: Catalog): string[] {
  const out: string[] = [];
  if (!c?.config || !Array.isArray(c.suppliers) || !Array.isArray(c.products) || !c.prices) return ["โครงสร้างข้อมูลไม่ครบ"];
  if (!c.suppliers.length) out.push("ต้องมีซัพพลายเออร์อย่างน้อย 1 ราย");
  const sids = new Set<string>();
  for (const s of c.suppliers) { const e = validSupplier(s); if (e) out.push(e); if (sids.has(s.id)) out.push(`รหัสซัพพลายเออร์ซ้ำ ${s.id}`); sids.add(s.id); }
  const pids = new Set<string>();
  for (const p of c.products) { const e = validProduct(p); if (e) out.push(`${p.name || p.id}: ${e}`); if (pids.has(p.id)) out.push(`รหัสสินค้าซ้ำ ${p.id}`); pids.add(p.id); }
  for (const [sid, m] of Object.entries(c.prices)) {
    for (const e of Object.values(m)) {
      const err = validPrice(e);
      if (err) out.push(`${sid} / ${e.productId}: ${err}`);
      if (!pids.has(e.productId)) out.push(`ราคาอ้างถึงสินค้าที่ไม่มี: ${e.productId}`);
    }
  }
  if (typeof c.config.vatPercent !== "number" || c.config.vatPercent < 0 || c.config.vatPercent > 30) out.push("VAT ไม่ถูกต้อง");
  return out;
}
