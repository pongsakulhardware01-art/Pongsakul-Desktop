/**
 * Data model (organised back-office).
 *
 *   Supplier  ─┐
 *              ├─ PriceEntry (supplierId + productId): price, cost, weight, hidden
 *   Product   ─┘
 *   AppConfig  : VAT, wire add-ons, auto-wire rule, load table, hollow-core widths …
 *
 * Products are defined ONCE; each supplier has its own price/cost/weight per product.
 * Adding a product = add a Product + a PriceEntry. Removing from one supplier = hide
 * its PriceEntry. Removing completely = delete the Product (custom products only).
 */

export type ProductGroup = "slab" | "hollow_core" | "pile" | "fence" | "drainage" | "other";

/**
 * How the price of ONE piece is calculated from the stored rate:
 *  - sqm_slab : 0.35 × (rate + wire add-on) × length      (แผ่นพื้นอัดแรง, rate = ราคาลวด 4 เส้น)
 *  - sqm      : rate × width × length                     (แผ่นกลวง / สินค้าต่อ ตร.ม.)
 *  - m        : rate × length                             (เสาเข็ม เสารั้ว)
 *  - piece    : rate                                      (ท่อ บ่อพัก สินค้าต่อชิ้น)
 */
export type PriceUnit = "sqm_slab" | "sqm" | "m" | "piece";

/** kg_per_m × length, kg_per_sqm × width × length, kg_per_piece × 1 */
export type WeightUnit = "kg_per_m" | "kg_per_sqm" | "kg_per_piece";

export type TisCode = "tis" | "no_tis" | "t2" | "t3";

/** Keys used to recognise a product from an order line. */
export interface ProductMatch {
  model: string; // normal, m.o.c, hc, i22, s26, hex, fence3, pipe060, basin040 …
  tis?: TisCode; // มอก. variant
  joint?: boolean; // ท่อนต่อ variant
}

export interface Product {
  id: string;
  name: string;
  spec?: string;
  group: ProductGroup;
  priceUnit: PriceUnit;
  weightUnit: WeightUnit;
  /** Fixed width (m) for sqm products; hollow core uses the chosen width instead. */
  widthM?: number;
  /** null = custom product matched by name/aliases only */
  match: ProductMatch | null;
  /** Extra words that identify this product in an order (custom products). */
  aliases?: string[];
  builtin: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Supplier {
  id: string;
  name: string;
  code?: string;
  phone?: string;
  contact?: string;
  address?: string;
  note?: string;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PriceEntry {
  supplierId: string;
  productId: string;
  price: number; // ราคาขาย (ตามหน่วยราคา)
  cost: number; // ต้นทุน
  weight: number; // น้ำหนัก (ตามหน่วยน้ำหนัก)
  hidden: boolean; // ซ่อนจากซัพพลายเออร์นี้
  updatedAt?: string;
}

export type WireCode = "4" | "5" | "6" | "7" | "8" | "5_mm_5";

export interface AppConfig {
  schemaVersion: number;
  vatPercent: number;
  slabWidthM: number; // 0.35
  /** บาท/ตร.ม. added to the 4-wire rate */
  wireAdjust: { normal: Record<WireCode, number>; moc: Record<WireCode, number> };
  /** length ≤ maxLen → wire; last rule (maxLen null) catches the rest */
  autoWire: { maxLen: number | null; wire: WireCode }[];
  /** safe load (กก./ตร.ม.) per slab length, columns = wire 4,5,6,7,8 */
  loadCapacityTable: Record<string, number[]>;
  hcWidths: number[];
  autoJointMinLengthM: number;
  defaultSupplierId: string;
  /** sha-256 hex of the back-office PIN ("" = no PIN) */
  adminPinHash: string;
  migratedFrom?: string;
  updatedAt?: string;
}

export interface AuditEntry {
  id?: string;
  at: string;
  device: string;
  action: string;
  target: string;
  before?: unknown;
  after?: unknown;
}

/** Everything the screens need, kept in memory and synced. */
export interface Catalog {
  config: AppConfig;
  suppliers: Supplier[];
  products: Product[];
  /** prices[supplierId][productId] */
  prices: Record<string, Record<string, PriceEntry>>;
}

// ---------------------------------------------------------------------------
// Estimate (ใบประมาณราคา) rows
// ---------------------------------------------------------------------------
export interface Review {
  needsReview: boolean;
  reasons: string[];
  sourceText?: string;
  origin: "ocr" | "text" | "manual" | "slab_screen" | "hollow_screen";
}

export interface EstimateRow {
  id: string;
  productId: string; // "" = not chosen yet
  length: number | "";
  count: number | "";
  wire?: WireCode | "auto"; // slab only
  widthM?: number; // hollow core only
  /** override: price per piece (บาท/ชิ้น) */
  piecePrice?: number | "";
  /** override: rate (บาท ตามหน่วยราคา) */
  rate?: number | "";
  note?: string;
  review?: Review;
}
