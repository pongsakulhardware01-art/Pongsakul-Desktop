/**
 * Makes the catalogue (suppliers, products, prices, config) available to every
 * screen, plus the supplier chosen ON THIS COMPUTER.
 */
import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import type { Catalog, PriceEntry, Product } from "../core/types";
import type { DataStore, SyncStatus } from "./store";
import { availableProducts } from "../core/catalog/resolve";

interface Ctx {
  store: DataStore;
  catalog: Catalog | null;
  status: SyncStatus;
  supplierId: string;
  setSupplierId: (id: string) => void;
  /** products that have a (not hidden) price at the chosen supplier */
  products: Product[];
  priceOf: (productId: string) => PriceEntry | undefined;
  productById: (productId: string) => Product | undefined;
}

const CatalogCtx = createContext<Ctx | null>(null);
const SUPPLIER_KEY = "pk_supplier_this_pc";

export function CatalogProvider({ store, children }: { store: DataStore; children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [status, setStatus] = useState<SyncStatus>({ ready: false, fromCache: true, pendingWrites: false });
  const [supplierId, setSupplierIdState] = useState<string>(() => localStorage.getItem(SUPPLIER_KEY) || "");

  useEffect(() => store.start((c, s) => { setCatalog(c); setStatus(s); }), [store]);

  // fall back to the default supplier when the saved one no longer exists
  const effectiveSupplierId = useMemo(() => {
    if (!catalog) return supplierId;
    if (catalog.suppliers.some((s) => s.id === supplierId)) return supplierId;
    return catalog.suppliers.find((s) => s.id === catalog.config.defaultSupplierId)?.id || catalog.suppliers[0]?.id || "";
  }, [catalog, supplierId]);

  const value = useMemo<Ctx>(() => {
    const products = catalog ? availableProducts(catalog, effectiveSupplierId) : [];
    const prices = catalog?.prices[effectiveSupplierId] || {};
    return {
      store,
      catalog,
      status,
      supplierId: effectiveSupplierId,
      setSupplierId: (id: string) => { localStorage.setItem(SUPPLIER_KEY, id); setSupplierIdState(id); },
      products,
      priceOf: (pid) => prices[pid],
      productById: (pid) => catalog?.products.find((p) => p.id === pid),
    };
  }, [store, catalog, status, effectiveSupplierId]);

  return <CatalogCtx.Provider value={value}>{children}</CatalogCtx.Provider>;
}

export function useCatalog(): Ctx {
  const v = useContext(CatalogCtx);
  if (!v) throw new Error("CatalogProvider missing");
  return v;
}
