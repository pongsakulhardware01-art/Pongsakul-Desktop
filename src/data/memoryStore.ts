/**
 * Same contract as FirestoreStore but kept in memory (+ localStorage).
 * Used for automated tests and the browser preview — not for real work.
 */
import type { AppConfig, AuditEntry, Catalog, PriceEntry, Product, Supplier } from "../core/types";
import type { LegacySettings } from "../core/migrate/legacy";
import { DataStore, SyncStatus, nowIso, sortCatalog } from "./store";

const KEY = "pk_memory_catalog";

export class MemoryStore implements DataStore {
  readonly kind = "memory" as const;
  private cat: Catalog | null = null;
  private listeners = new Set<(c: Catalog | null, s: SyncStatus) => void>();
  private audits: AuditEntry[] = [];

  constructor(private legacy: LegacySettings | null = null, persist = true) {
    if (persist) {
      try { const raw = localStorage.getItem(KEY); if (raw) this.cat = JSON.parse(raw); } catch { /* ignore */ }
    }
    this.persist = persist;
  }
  private persist: boolean;

  private emit() {
    if (this.persist && this.cat) try { localStorage.setItem(KEY, JSON.stringify(this.cat)); } catch { /* ignore */ }
    const snapshot = this.cat ? sortCatalog(JSON.parse(JSON.stringify(this.cat))) : null;
    this.listeners.forEach((l) => l(snapshot, { ready: true, fromCache: false, pendingWrites: false }));
  }
  private need(): Catalog {
    if (!this.cat) throw new Error("ยังไม่มีข้อมูล");
    return this.cat;
  }
  private log(action: string, target: string) {
    this.audits.unshift({ at: nowIso(), device: "preview", action, target });
  }

  start(onChange: (c: Catalog | null, s: SyncStatus) => void) {
    this.listeners.add(onChange);
    setTimeout(() => this.emit(), 0);
    return () => { this.listeners.delete(onChange); };
  }
  async saveConfig(patch: Partial<AppConfig>) { const c = this.need(); c.config = { ...c.config, ...patch }; this.log("แก้ตั้งค่า", Object.keys(patch).join(",")); this.emit(); }
  async saveSupplier(s: Supplier, before?: Supplier) {
    const c = this.need(); c.suppliers = [...c.suppliers.filter((x) => x.id !== s.id), s]; c.prices[s.id] ||= {};
    this.log(before ? "แก้ซัพพลายเออร์" : "เพิ่มซัพพลายเออร์", s.name); this.emit();
  }
  async deleteSupplier(id: string) { const c = this.need(); c.suppliers = c.suppliers.filter((x) => x.id !== id); delete c.prices[id]; this.log("ลบซัพพลายเออร์", id); this.emit(); }
  async saveProduct(p: Product, before?: Product) { const c = this.need(); c.products = [...c.products.filter((x) => x.id !== p.id), p]; this.log(before ? "แก้สินค้า" : "เพิ่มสินค้า", p.name); this.emit(); }
  async deleteProduct(id: string) {
    const c = this.need(); c.products = c.products.filter((x) => x.id !== id);
    for (const m of Object.values(c.prices)) delete m[id];
    this.log("ลบสินค้า", id); this.emit();
  }
  async savePrices(entries: PriceEntry[], reason: string) {
    const c = this.need();
    for (const e of entries) (c.prices[e.supplierId] ||= {})[e.productId] = { ...e, updatedAt: nowIso() };
    this.log(reason, `${entries.length} รายการ`); this.emit();
  }
  async importCatalog(cat: Catalog, reason: string) { this.cat = JSON.parse(JSON.stringify(cat)); this.log(reason, "ทั้งหมด"); this.emit(); }
  async readLegacy() { return this.legacy; }
  async listAudit(max: number) { return this.audits.slice(0, max); }
}
