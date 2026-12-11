/**
 * Convert the OLD database (Firestore document settings/config, or a
 * settings-db.json / backup file from the web version) into the new
 * organised structure. Nothing in the old document is modified.
 */
import type { AppConfig, Catalog, PriceEntry, PriceUnit, Product, ProductGroup, Supplier, WeightUnit } from "../types";
import { BUILTIN_PRODUCTS } from "../catalog/builtinProducts";
import { DEFAULT_CONFIG } from "../defaults";
import { cleanFloat } from "../calc/rounding";
import { legacyDefaultPrices, legacyDefaultCosts, legacyDefaultWeights } from "./legacyDefaults";

export interface LegacySupplier {
  id: string;
  name: string;
  code?: string;
  phone?: string;
  contact?: string;
  description?: string;
  location?: string;
  supplierLocation?: { address?: string };
  prices?: Record<string, number>;
  costs?: Record<string, number>;
  weights?: Record<string, number>;
  customProducts?: LegacyCustomProduct[];
  deletedItemIds?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface LegacyCustomProduct {
  id: string;
  name: string;
  subLabel?: string;
  category?: string;
  unit?: string;
  cost?: number;
  price?: number;
  weight?: number;
  weightUnit?: string;
  isTIS?: boolean;
  createdAt?: string;
}

export interface LegacySettings {
  activeSupplierId?: string;
  suppliers?: LegacySupplier[];
  prices?: Record<string, number>;
  costs?: Record<string, number>;
  weights?: Record<string, number>;
  customProducts?: LegacyCustomProduct[];
  deletedItemIds?: string[];
}

const PIECE = ["ชิ้น", "ท่อน", "ต้น", "ชุด", "อัน", "ตัว", "ใบ"];
const n = (v: unknown): number => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(Number(v)) ? Number(v) : 0);

export function isLegacySettings(data: any): data is LegacySettings {
  return !!data && typeof data === "object" && Array.isArray(data.suppliers) && data.suppliers.length > 0 && data.suppliers[0].prices;
}

const GROUP_FROM_CATEGORY: Record<string, ProductGroup> = {
  slabs: "slab", hex_fence: "pile", i_piles: "pile", s_piles: "pile", pipes: "drainage", basins: "drainage", other: "other",
};

/** Custom product → unit rules that reproduce the V.7.0 numbers. */
export function convertCustomProduct(cp: LegacyCustomProduct, order: number): Product {
  const unit = cp.unit || "บ./ชิ้น";
  const group = GROUP_FROM_CATEGORY[cp.category || "other"] || "other";
  let priceUnit: PriceUnit = "m";
  if (unit.includes("ตร.ม")) priceUnit = group === "slab" ? "sqm_slab" : "sqm";
  else if (PIECE.some((w) => unit.includes(w))) priceUnit = "piece";
  const wu = cp.weightUnit || "กก./ชิ้น";
  // V.7.0 multiplied every non-piece weight by length (กก./ตร.ม. included) — keep the numbers.
  const weightUnit: WeightUnit = ["ชิ้น", "ท่อน", "ต้น", "ชุด"].some((w) => wu.includes(w)) ? "kg_per_piece" : "kg_per_m";
  return {
    id: cp.id,
    name: cp.name,
    spec: cp.subLabel || "",
    group,
    priceUnit,
    weightUnit,
    widthM: priceUnit === "sqm" ? 0.35 : undefined,
    match: group === "slab" ? { model: cp.isTIS ? "m.o.c" : "normal", tis: cp.isTIS ? "tis" : "no_tis" } : null,
    aliases: [],
    builtin: false,
    order: 1000 + order,
    createdAt: cp.createdAt,
  };
}

export function migrateLegacy(data: LegacySettings, now = new Date().toISOString()): Catalog {
  const legacySuppliers: LegacySupplier[] = Array.isArray(data.suppliers) && data.suppliers.length
    ? data.suppliers
    : [{ id: "pongsakul_main", name: "พงษ์สกุลฮาร์ดแวร์", prices: data.prices, costs: data.costs, weights: data.weights, customProducts: data.customProducts, deletedItemIds: data.deletedItemIds }];

  const active = legacySuppliers.find((s) => s.id === data.activeSupplierId) || legacySuppliers[0];
  const config: AppConfig = {
    ...JSON.parse(JSON.stringify(DEFAULT_CONFIG)),
    vatPercent: n(active.prices?.vatPercent) || DEFAULT_CONFIG.vatPercent,
    defaultSupplierId: active.id,
    migratedFrom: "legacy settings/config",
    updatedAt: now,
  };

  const products: Product[] = BUILTIN_PRODUCTS.map((b) => ({
    id: b.id, name: b.name, spec: b.spec, group: b.group, priceUnit: b.priceUnit, weightUnit: b.weightUnit,
    match: b.match, aliases: [], builtin: true, order: b.order, createdAt: now,
  }));

  const suppliers: Supplier[] = [];
  const prices: Catalog["prices"] = {};
  const customSeen = new Map<string, Product>();

  legacySuppliers.forEach((ls, i) => {
    suppliers.push({
      id: ls.id,
      name: ls.name || `ซัพพลายเออร์ ${i + 1}`,
      code: ls.code || "",
      phone: ls.phone || "",
      contact: ls.contact || "",
      address: ls.supplierLocation?.address || ls.location || "",
      note: ls.description || "",
      order: i * 10,
      createdAt: ls.createdAt || now,
      updatedAt: now,
    });

    // Same gap-filling as the old program's sanitize()
    const p = { ...legacyDefaultPrices, ...(ls.prices || {}) };
    const c = { ...legacyDefaultCosts, ...(ls.costs || {}) };
    const w = { ...legacyDefaultWeights, ...(ls.weights || {}) };
    // Old rule: the two main slab products can never be deleted
    let delList = Array.isArray(ls.deletedItemIds) ? ls.deletedItemIds : [];
    if (delList.includes("normalBoardPrice") || delList.includes("mocBoardPrice")) delList = delList.filter((id) => typeof id === "string" && id.startsWith("custom_"));
    const deleted = new Set(delList);
    const map: Record<string, PriceEntry> = {};

    for (const b of BUILTIN_PRODUCTS) {
      const weight = b.legacyWeightKey === "__hc__" ? cleanFloat((n(w.slab) * 2) / 0.35) : n(w[b.legacyWeightKey]);
      map[b.id] = {
        supplierId: ls.id,
        productId: b.id,
        price: n(p[b.legacyPriceKey]),
        cost: n(c[b.legacyPriceKey]),
        weight,
        hidden: deleted.has(b.legacyPriceKey),
        updatedAt: now,
      };
    }

    (ls.customProducts || []).forEach((cp, j) => {
      if (!cp?.id || !cp.name) return;
      if (!customSeen.has(cp.id)) customSeen.set(cp.id, convertCustomProduct(cp, customSeen.size * 10 + j));
      map[cp.id] = {
        supplierId: ls.id,
        productId: cp.id,
        price: n(cp.price),
        cost: n(cp.cost),
        weight: n(cp.weight),
        hidden: deleted.has(cp.id),
        updatedAt: now,
      };
    });

    prices[ls.id] = map;
  });

  return { config, suppliers, products: [...products, ...customSeen.values()], prices };
}
