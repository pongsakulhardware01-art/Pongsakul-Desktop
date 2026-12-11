/**
 * Data access contract. Screens never talk to Firestore directly — they call
 * these functions, so the storage can change without touching the screens.
 *
 * Firestore layout (organised, one document per item):
 *   pk_config/app                    AppConfig
 *   pk_suppliers/{supplierId}        Supplier
 *   pk_products/{productId}          Product
 *   pk_prices/{supplierId}__{productId}  PriceEntry   ← price, cost, weight per supplier
 *   pk_audit/{auto}                  who changed what, when
 * The old document settings/config is only READ (for importing), never changed.
 */
import type { AppConfig, AuditEntry, Catalog, PriceEntry, Product, Supplier } from "../core/types";
import type { LegacySettings } from "../core/migrate/legacy";

export interface SyncStatus {
  /** data has been received at least once (from server or offline cache) */
  ready: boolean;
  /** true while showing cached data and the server has not confirmed yet */
  fromCache: boolean;
  /** local changes not yet uploaded (offline) */
  pendingWrites: boolean;
  error?: string;
}

export interface DataStore {
  readonly kind: "firestore" | "memory";
  start(onChange: (catalog: Catalog | null, status: SyncStatus) => void): () => void;

  saveConfig(patch: Partial<AppConfig>): Promise<void>;
  saveSupplier(s: Supplier, before?: Supplier): Promise<void>;
  /** removes the supplier and all its prices */
  deleteSupplier(id: string): Promise<void>;
  saveProduct(p: Product, before?: Product): Promise<void>;
  /** removes the product and its prices at every supplier */
  deleteProduct(id: string): Promise<void>;
  savePrices(entries: PriceEntry[], reason: string): Promise<void>;

  /** replace everything (first-time import or restore from backup) */
  importCatalog(c: Catalog, reason: string): Promise<void>;
  /** the old program's document settings/config (null if missing) */
  readLegacy(): Promise<LegacySettings | null>;
  listAudit(max: number): Promise<AuditEntry[]>;
}

export const priceDocId = (supplierId: string, productId: string) => `${supplierId}__${productId}`;

export const nowIso = () => new Date().toISOString();

/** Sort helpers used by both stores. */
export function sortCatalog(c: Catalog): Catalog {
  return {
    ...c,
    suppliers: [...c.suppliers].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "th")),
    products: [...c.products].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "th")),
  };
}
