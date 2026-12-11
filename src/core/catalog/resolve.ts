/**
 * Find the product for a parsed order line.
 * Exact match first (model + มอก. + ท่อนต่อ); when a product has no such variant
 * (e.g. I-35 is มอก. only, I-15 has no joint) the attribute is ignored —
 * the same behaviour as the old program.
 */
import type { Catalog, Product, TisCode } from "../types";

export interface MatchQuery {
  model?: string;
  tis?: TisCode;
  joint?: boolean;
  text?: string; // original line, for custom products
}

export function availableProducts(catalog: Catalog, supplierId: string): Product[] {
  const prices = catalog.prices[supplierId] || {};
  return catalog.products
    .filter((p) => prices[p.id] && !prices[p.id].hidden)
    .sort((a, b) => a.order - b.order);
}

/** Custom products: name or any alias contained in the line (longest wins). */
export function matchByName(products: Product[], text: string): Product | undefined {
  const t = text.toLowerCase();
  let best: { p: Product; len: number } | undefined;
  for (const p of products) {
    for (const key of [p.name, ...(p.aliases || [])]) {
      const k = (key || "").trim().toLowerCase();
      if (k.length >= 3 && t.includes(k) && (!best || k.length > best.len)) best = { p, len: k.length };
    }
  }
  return best?.p;
}

export function resolveProduct(products: Product[], q: MatchQuery): Product | undefined {
  if (q.text) {
    const custom = matchByName(products.filter((p) => !p.match), q.text);
    if (custom) return custom;
  }
  if (!q.model) return undefined;
  let cands = products.filter((p) => p.match?.model === q.model);
  if (cands.length <= 1) return cands[0];

  // มอก. variant — drainage "tis" without class is treated as ชั้น 2 (old rule, flagged by the parser)
  const tis = q.tis === "tis" && q.model.startsWith("pipe") ? "t2" : q.tis;
  const hasTisVariants = new Set(cands.map((p) => p.match?.tis ?? "")).size > 1;
  if (hasTisVariants) {
    const isPipe = q.model.startsWith("pipe");
    const want = isPipe ? (tis ?? "no_tis") : (tis === "tis" ? "tis" : "no_tis");
    const exact = cands.filter((p) => (p.match?.tis ?? "no_tis") === want);
    if (exact.length) cands = exact;
  }
  const hasJointVariants = new Set(cands.map((p) => !!p.match?.joint)).size > 1;
  if (hasJointVariants) {
    const exact = cands.filter((p) => !!p.match?.joint === !!q.joint);
    if (exact.length) cands = exact;
  }
  return cands[0];
}
