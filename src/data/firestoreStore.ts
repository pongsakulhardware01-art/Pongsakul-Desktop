/**
 * Shared database on Firestore (same Firebase project as the old program).
 * - Real-time: a change on one computer appears on all others within ~1 s
 * - Offline: keeps a full copy on this computer (IndexedDB); edits made offline
 *   are uploaded automatically when the internet comes back
 */
import { initializeApp } from "firebase/app";
import {
  initializeFirestore, persistentLocalCache, persistentSingleTabManager, collection, doc, onSnapshot, writeBatch,
  setDoc, getDoc, getDocs, query, orderBy, limit, addDoc, deleteDoc, Firestore, where,
} from "firebase/firestore";
import { firebaseConfig } from "./firebaseConfig";
import type { AppConfig, AuditEntry, Catalog, PriceEntry, Product, Supplier } from "../core/types";
import type { LegacySettings } from "../core/migrate/legacy";
import { DEFAULT_CONFIG } from "../core/defaults";
import { DataStore, SyncStatus, priceDocId, nowIso, sortCatalog } from "./store";

const C = { config: "pk_config", suppliers: "pk_suppliers", products: "pk_products", prices: "pk_prices", audit: "pk_audit" } as const;

const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v)); // drop undefined

export class FirestoreStore implements DataStore {
  readonly kind = "firestore" as const;
  private db: Firestore;

  /** computer name shown in the change history */
  setDevice(name: string) { this.device = name; }

  constructor(private device: string) {
    const app = initializeApp(firebaseConfig);
    this.db = initializeFirestore(
      app,
      { localCache: persistentLocalCache({ tabManager: persistentSingleTabManager({}) }), ignoreUndefinedProperties: true },
      (firebaseConfig as any).firestoreDatabaseId,
    );
  }

  start(onChange: (catalog: Catalog | null, status: SyncStatus) => void): () => void {
    let config: AppConfig | null = null;
    let configSeen = false;
    const suppliers = new Map<string, Supplier>();
    const products = new Map<string, Product>();
    const prices = new Map<string, PriceEntry>();
    const seen = new Set<string>();
    const meta: Record<string, { fromCache: boolean; pending: boolean }> = {};

    const emit = (error?: string) => {
      const ready = configSeen && seen.size >= 3;
      const status: SyncStatus = {
        ready,
        fromCache: Object.values(meta).some((m) => m.fromCache),
        pendingWrites: Object.values(meta).some((m) => m.pending),
        error,
      };
      if (!ready) return onChange(null, status);
      if (!config) return onChange(null, status); // database not set up yet → first-run import
      const byS: Catalog["prices"] = {};
      for (const e of prices.values()) (byS[e.supplierId] ||= {})[e.productId] = e;
      onChange(sortCatalog({ config: { ...DEFAULT_CONFIG, ...config }, suppliers: [...suppliers.values()], products: [...products.values()], prices: byS }), status);
    };
    const onErr = (e: any) => emit(/permission/i.test(String(e?.message)) ? "ฐานข้อมูลไม่อนุญาตให้อ่าน (ต้องอัปเดต Firestore Rules — ดู README)" : String(e?.message || e));
    const opts = { includeMetadataChanges: true };

    const unsubs = [
      onSnapshot(doc(this.db, C.config, "app"), opts, (s) => {
        configSeen = true;
        config = s.exists() ? (s.data() as AppConfig) : null;
        meta.config = { fromCache: s.metadata.fromCache, pending: s.metadata.hasPendingWrites };
        emit();
      }, onErr),
      ...([[C.suppliers, suppliers], [C.products, products], [C.prices, prices]] as const).map(([name, map]) =>
        onSnapshot(collection(this.db, name), opts, (snap) => {
          seen.add(name);
          snap.docChanges().forEach((ch) => {
            if (ch.type === "removed") (map as Map<string, any>).delete(ch.doc.id);
            else (map as Map<string, any>).set(ch.doc.id, { ...ch.doc.data(), id: (ch.doc.data() as any).id ?? ch.doc.id });
          });
          meta[name] = { fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites };
          emit();
        }, onErr),
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }

  private async audit(action: string, target: string, before?: unknown, after?: unknown) {
    const entry: AuditEntry = { at: nowIso(), device: this.device, action, target, before: before ?? null, after: after ?? null };
    try { await addDoc(collection(this.db, C.audit), clean(entry)); } catch { /* audit must never block a save */ }
  }

  async saveConfig(patch: Partial<AppConfig>) {
    await setDoc(doc(this.db, C.config, "app"), clean({ ...patch, updatedAt: nowIso() }), { merge: true });
    void this.audit("แก้ตั้งค่า", Object.keys(patch).join(", "), undefined, patch);
  }

  async saveSupplier(s: Supplier, before?: Supplier) {
    await setDoc(doc(this.db, C.suppliers, s.id), clean({ ...s, updatedAt: nowIso() }));
    void this.audit(before ? "แก้ซัพพลายเออร์" : "เพิ่มซัพพลายเออร์", s.name, before, s);
  }

  async deleteSupplier(id: string) {
    const batch = writeBatch(this.db);
    batch.delete(doc(this.db, C.suppliers, id));
    const ps = await getDocs(query(collection(this.db, C.prices), where("supplierId", "==", id)));
    ps.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    void this.audit("ลบซัพพลายเออร์", id);
  }

  async saveProduct(p: Product, before?: Product) {
    await setDoc(doc(this.db, C.products, p.id), clean({ ...p, updatedAt: nowIso() }));
    void this.audit(before ? "แก้สินค้า" : "เพิ่มสินค้า", p.name, before, p);
  }

  async deleteProduct(id: string) {
    const batch = writeBatch(this.db);
    batch.delete(doc(this.db, C.products, id));
    const ps = await getDocs(query(collection(this.db, C.prices), where("productId", "==", id)));
    ps.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    void this.audit("ลบสินค้า", id);
  }

  async savePrices(entries: PriceEntry[], reason: string) {
    for (let i = 0; i < entries.length; i += 400) {
      const batch = writeBatch(this.db);
      for (const e of entries.slice(i, i + 400)) batch.set(doc(this.db, C.prices, priceDocId(e.supplierId, e.productId)), clean({ ...e, updatedAt: nowIso() }));
      await batch.commit();
    }
    void this.audit(reason, `${entries.length} รายการ`, undefined, entries.length <= 5 ? entries : undefined);
  }

  async importCatalog(c: Catalog, reason: string) {
    const ops: [string, string, unknown][] = [
      [C.config, "app", { ...c.config, updatedAt: nowIso() }],
      ...c.suppliers.map((s) => [C.suppliers, s.id, s] as [string, string, unknown]),
      ...c.products.map((p) => [C.products, p.id, p] as [string, string, unknown]),
      ...Object.values(c.prices).flatMap((m) => Object.values(m)).map((e) => [C.prices, priceDocId(e.supplierId, e.productId), e] as [string, string, unknown]),
    ];
    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(this.db);
      for (const [col, id, data] of ops.slice(i, i + 400)) batch.set(doc(this.db, col, id), clean(data));
      await batch.commit();
    }
    void this.audit(reason, `${c.suppliers.length} ซัพพลายเออร์, ${c.products.length} สินค้า`);
  }

  async readLegacy(): Promise<LegacySettings | null> {
    const s = await getDoc(doc(this.db, "settings", "config"));
    return s.exists() ? (s.data() as LegacySettings) : null;
  }

  async listAudit(max: number): Promise<AuditEntry[]> {
    const snap = await getDocs(query(collection(this.db, C.audit), orderBy("at", "desc"), limit(max)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as AuditEntry) }));
  }

  /** test helper: remove one price row (not used by screens) */
  async deletePrice(supplierId: string, productId: string) {
    await deleteDoc(doc(this.db, C.prices, priceDocId(supplierId, productId)));
  }
}
