/**
 * Settings normalisation (moved from server/services/settingsService.ts, logic unchanged):
 * - standard catalogue items can never be black-listed via deletedItemIds
 * - missing prices / costs / weights are filled from defaults
 * - top-level prices/costs/weights/customProducts mirror the ACTIVE supplier
 */
import { defaultSettings, defaultPrices, defaultCosts, defaultWeights, defaultSuppliers } from "../data";
import { AppSettings, SupplierProfile } from "../types";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

function cleanDeleted(list: unknown): string[] {
  let ids = Array.isArray(list) ? (list as string[]) : [];
  if (ids.includes("normalBoardPrice") || ids.includes("mocBoardPrice")) {
    ids = ids.filter((id) => typeof id === "string" && id.startsWith("custom_"));
  }
  return ids;
}

export function sanitizeSettings(data: any): AppSettings {
  if (!data || typeof data !== "object") return clone(defaultSettings);

  const cleanedDeleted = cleanDeleted(data.deletedItemIds);

  let suppliers: SupplierProfile[] = Array.isArray(data.suppliers) && data.suppliers.length > 0
    ? data.suppliers
    : clone(defaultSuppliers);

  suppliers = suppliers.map((sup: any) => ({
    ...sup,
    prices: { ...defaultPrices, ...(sup.prices || {}) },
    costs: { ...defaultCosts, ...(sup.costs || {}) },
    weights: { ...defaultWeights, ...(sup.weights || {}) },
    deletedItemIds: cleanDeleted(sup.deletedItemIds),
  }));

  const activeSupplierId = data.activeSupplierId || suppliers[0]?.id || "pongsakul_main";
  const activeSupplier = suppliers.find((s) => s.id === activeSupplierId) || suppliers[0];

  const result: AppSettings = {
    ...(typeof data.revision === "number" ? { revision: data.revision } : {}),
    ...(typeof data.updatedAt === "string" ? { updatedAt: data.updatedAt } : {}),
    activeSupplierId,
    suppliers,
    prices: { ...defaultPrices, ...(activeSupplier?.prices || data.prices || {}) },
    costs: { ...defaultCosts, ...(activeSupplier?.costs || data.costs || {}) },
    weights: { ...defaultWeights, ...(activeSupplier?.weights || data.weights || {}) },
    customProducts: Array.isArray(activeSupplier?.customProducts)
      ? activeSupplier.customProducts
      : (Array.isArray(data.customProducts) ? data.customProducts : []),
    deletedItemIds: cleanedDeleted,
    ...(data.defaultDestination && typeof data.defaultDestination === "object"
      ? {
          defaultDestination: {
            name: data.defaultDestination.name || "",
            address: data.defaultDestination.address || "",
            mapsUrl: data.defaultDestination.mapsUrl || "",
            lat: typeof data.defaultDestination.lat === "number" ? data.defaultDestination.lat : 0,
            lng: typeof data.defaultDestination.lng === "number" ? data.defaultDestination.lng : 0,
          },
        }
      : {}),
  };

  return clone(result);
}

/** Client-side loader used for localStorage / offline-baked settings (logic unchanged from App.tsx). */
export function hydrateClientSettings(parsed: any): AppSettings {
  return {
    ...(typeof parsed?.revision === "number" ? { revision: parsed.revision } : {}),
    activeSupplierId: parsed.activeSupplierId || defaultSettings.activeSupplierId,
    suppliers: parsed.suppliers && parsed.suppliers.length > 0 ? parsed.suppliers : defaultSuppliers,
    prices: { ...defaultSettings.prices, ...parsed.prices },
    costs: { ...defaultSettings.costs, ...parsed.costs },
    weights: { ...defaultSettings.weights, ...parsed.weights },
    customProducts: Array.isArray(parsed.customProducts) ? parsed.customProducts : (defaultSettings.customProducts || []),
    deletedItemIds: cleanDeleted(parsed.deletedItemIds),
  };
}
