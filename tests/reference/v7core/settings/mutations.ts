/**
 * Pure, testable operations on the settings document used by the admin API
 * (/api/v2/...). Each function returns a NEW settings object.
 *
 * The document keeps per-supplier data in suppliers[] and a mirror of the
 * active supplier at the top level (prices/costs/weights/customProducts/
 * deletedItemIds). Every mutation here keeps both in sync.
 */
import { AppSettings, CustomProduct, Prices, SupplierProfile, Weights } from "../types";
import { defaultCosts, defaultPrices, defaultWeights } from "../data";
import { STANDARD_PRODUCTS } from "../catalog/productCatalog";

export class NotFoundError extends Error {}
export class RuleError extends Error {}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const now = () => new Date().toISOString();

function findSupplier(s: AppSettings, supplierId: string): SupplierProfile {
  const sup = s.suppliers.find((x) => x.id === supplierId);
  if (!sup) throw new NotFoundError(`ไม่พบซัพพลายเออร์ ${supplierId}`);
  return sup;
}

/** Re-copy the active supplier's data to the top-level mirror fields. */
export function syncActiveMirror(s: AppSettings): AppSettings {
  const active = s.suppliers.find((x) => x.id === s.activeSupplierId) || s.suppliers[0];
  if (!active) return s;
  return {
    ...s,
    activeSupplierId: active.id,
    prices: { ...defaultPrices, ...active.prices },
    costs: { ...defaultCosts, ...(active.costs || {}) },
    weights: { ...defaultWeights, ...active.weights },
    customProducts: active.customProducts || [],
    deletedItemIds: active.deletedItemIds || [],
  };
}

function withSupplier(s: AppSettings, supplierId: string, change: (sup: SupplierProfile) => SupplierProfile): AppSettings {
  findSupplier(s, supplierId);
  const next = clone(s);
  next.suppliers = next.suppliers.map((sup) => (sup.id === supplierId ? { ...change(sup), updatedAt: now() } : sup));
  return syncActiveMirror(next);
}

// --- suppliers -------------------------------------------------------------
export function setActiveSupplier(s: AppSettings, supplierId: string): AppSettings {
  findSupplier(s, supplierId);
  return syncActiveMirror({ ...clone(s), activeSupplierId: supplierId });
}

export function createSupplier(s: AppSettings, input: Partial<SupplierProfile> & { name: string }, copyFromId?: string): { settings: AppSettings; supplier: SupplierProfile } {
  if (!input.name || !String(input.name).trim()) throw new RuleError("กรุณาระบุชื่อซัพพลายเออร์");
  const source = copyFromId ? findSupplier(s, copyFromId) : null;
  const id = `sup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const supplier: SupplierProfile = {
    ...(source ? clone(source) : {}),
    ...clone(input),
    id,
    isDefault: false,
    prices: { ...defaultPrices, ...(source?.prices || {}), ...(input.prices || {}) },
    costs: { ...defaultCosts, ...(source?.costs || {}), ...(input.costs || {}) },
    weights: { ...defaultWeights, ...(source?.weights || {}), ...(input.weights || {}) },
    customProducts: clone(input.customProducts || source?.customProducts || []),
    deletedItemIds: clone(input.deletedItemIds || source?.deletedItemIds || []),
    createdAt: now(),
    updatedAt: now(),
  } as SupplierProfile;
  const next = clone(s);
  next.suppliers.push(supplier);
  return { settings: syncActiveMirror(next), supplier };
}

export function updateSupplierInfo(s: AppSettings, supplierId: string, patch: Partial<SupplierProfile>): AppSettings {
  const { id: _id, prices: _p, costs: _c, weights: _w, customProducts: _cp, deletedItemIds: _d, ...allowed } = patch as any;
  return withSupplier(s, supplierId, (sup) => ({ ...sup, ...allowed }));
}

export function deleteSupplier(s: AppSettings, supplierId: string): AppSettings {
  findSupplier(s, supplierId);
  if (s.suppliers.length <= 1) throw new RuleError("ลบไม่ได้ — ต้องมีซัพพลายเออร์อย่างน้อย 1 ราย");
  const next = clone(s);
  next.suppliers = next.suppliers.filter((x) => x.id !== supplierId);
  if (next.activeSupplierId === supplierId) next.activeSupplierId = next.suppliers[0].id;
  return syncActiveMirror(next);
}

// --- prices / weights --------------------------------------------------------
export function patchPrices(s: AppSettings, supplierId: string, prices?: Partial<Prices>, costs?: Partial<Prices>): AppSettings {
  return withSupplier(s, supplierId, (sup) => ({
    ...sup,
    prices: { ...sup.prices, ...(prices || {}) },
    costs: { ...(sup.costs || {}), ...(costs || {}) },
  }));
}

export function patchWeights(s: AppSettings, supplierId: string, weights: Partial<Weights>): AppSettings {
  return withSupplier(s, supplierId, (sup) => ({ ...sup, weights: { ...sup.weights, ...weights } }));
}

// --- products ----------------------------------------------------------------
const CATEGORIES = ["slabs", "hex_fence", "i_piles", "s_piles", "pipes", "basins", "other"];

export function addProduct(s: AppSettings, supplierId: string, input: Partial<CustomProduct>): { settings: AppSettings; product: CustomProduct } {
  if (!input.name || !String(input.name).trim()) throw new RuleError("กรุณาระบุชื่อสินค้า");
  if (input.category && !CATEGORIES.includes(input.category)) throw new RuleError(`หมวดสินค้าไม่ถูกต้อง: ${input.category}`);
  const product: CustomProduct = {
    id: input.id && String(input.id).startsWith("custom_") ? String(input.id) : `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: String(input.name).trim(),
    subLabel: input.subLabel ? String(input.subLabel) : "",
    category: (input.category as CustomProduct["category"]) || "other",
    unit: input.unit || "บ./ชิ้น",
    cost: Number(input.cost ?? 0),
    price: Number(input.price ?? 0),
    markup: input.markup !== undefined ? Number(input.markup) : Math.max(0, Number(input.price ?? 0) - Number(input.cost ?? 0)),
    weight: Number(input.weight ?? 0),
    weightUnit: input.weightUnit || "กก./ชิ้น",
    isTIS: !!input.isTIS,
    createdAt: now(),
  };
  const settings = withSupplier(s, supplierId, (sup) => {
    if ((sup.customProducts || []).some((p) => p.id === product.id)) throw new RuleError(`รหัสสินค้าซ้ำ: ${product.id}`);
    return {
      ...sup,
      customProducts: [...(sup.customProducts || []), product],
      deletedItemIds: (sup.deletedItemIds || []).filter((id) => id !== product.id),
    };
  });
  return { settings, product };
}

export function updateProduct(s: AppSettings, supplierId: string, productId: string, patch: Partial<CustomProduct>): AppSettings {
  return withSupplier(s, supplierId, (sup) => {
    const list = sup.customProducts || [];
    if (!list.some((p) => p.id === productId)) throw new NotFoundError(`ไม่พบสินค้า ${productId}`);
    const { id: _id, createdAt: _c, ...allowed } = patch as any;
    return { ...sup, customProducts: list.map((p) => (p.id === productId ? { ...p, ...allowed } : p)) };
  });
}

/** Soft delete (hide) — standard items and custom items. `hard` removes a custom item completely. */
export function deleteProduct(s: AppSettings, supplierId: string, productId: string, hard = false): AppSettings {
  const isStandard = STANDARD_PRODUCTS.some((p) => p.id === productId);
  if (isStandard && (productId === "normalBoardPrice" || productId === "mocBoardPrice")) {
    throw new RuleError("แผ่นพื้นธรรมดา/มอก. เป็นสินค้าหลัก ลบไม่ได้");
  }
  return withSupplier(s, supplierId, (sup) => {
    const isCustom = (sup.customProducts || []).some((p) => p.id === productId);
    if (!isStandard && !isCustom) throw new NotFoundError(`ไม่พบสินค้า ${productId}`);
    if (hard && isCustom) {
      return {
        ...sup,
        customProducts: (sup.customProducts || []).filter((p) => p.id !== productId),
        deletedItemIds: (sup.deletedItemIds || []).filter((id) => id !== productId),
      };
    }
    const deleted = new Set(sup.deletedItemIds || []);
    deleted.add(productId);
    return { ...sup, deletedItemIds: [...deleted] };
  });
}

export function restoreProduct(s: AppSettings, supplierId: string, productId: string): AppSettings {
  return withSupplier(s, supplierId, (sup) => ({ ...sup, deletedItemIds: (sup.deletedItemIds || []).filter((id) => id !== productId) }));
}
