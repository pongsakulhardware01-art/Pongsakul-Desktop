/**
 * GOLDEN TEST — the new engine + new data structure must give the SAME numbers
 * as the V.7.0 program (tests/reference/v7core, frozen copy) for every product.
 *   npx tsx tests/engine.test.ts
 */
import assert from "node:assert/strict";
import { sanitizeSettings } from "./reference/v7core/settings/sanitize";
import { calculateBatchRow } from "./reference/v7core/calc/batch";
import { calculateSlabSingle, calculateHollowCore } from "./reference/v7core/calc/singleCalculators";
import { defaultSettings } from "./reference/v7core/data";
import { migrateLegacy } from "../src/core/migrate/legacy";
import { computeRow, sheetsForArea, computeHollowSingle, loadCapacity } from "../src/core/calc/engine";
import { getLoadCapacity } from "./reference/v7core/calc/slab";
import { resolveProduct, availableProducts } from "../src/core/catalog/resolve";
import type { EstimateRow } from "../src/core/types";

let seed = 77;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
// hollow-core weight is stored rounded to 6 decimals (240.00000000000003 → 240): allow 1e-8 relative
const closeW = (a: number, b: number) => Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b));
let checks = 0;

const MODELS: Record<string, string[]> = {
  slab: ["normal", "m.o.c"],
  pile: ["i15", "i18", "i22", "i26", "i30", "i35", "i40", "s18", "s22", "s26", "s30", "s35", "s40", "hex", "fence3", "fence4"],
  hollow_core: ["hc"],
  drainage: ["pipe030", "pipe040", "pipe050", "pipe060", "pipe080", "pipe100", "pipe120", "pipe150", "basin030", "basin040", "basin050", "basin060", "basin080", "basin100", "basin120"],
};

function randomLegacy(i: number) {
  const s: any = JSON.parse(JSON.stringify(defaultSettings));
  for (const sup of s.suppliers) {
    for (const k of Object.keys(sup.prices)) if (k !== "vatPercent") sup.prices[k] = Math.round(sup.prices[k] * (0.8 + rnd() * 0.5) * 100) / 100;
    for (const k of Object.keys(sup.weights)) sup.weights[k] = Math.round(sup.weights[k] * (0.9 + rnd() * 0.2) * 10) / 10;
    sup.customProducts = Array.from({ length: 4 }, (_, c) => ({
      id: `custom_${i}_${sup.id}_${c}`, name: `สินค้า ${c} ${sup.id}`, category: pick(["hex_fence", "i_piles", "pipes", "other"]),
      unit: pick(["บ./ชิ้น", "บ./ม.", "บ./ตร.ม.", "บ./ท่อน", "บ./ชุด"]), cost: 50, price: Math.round(50 + rnd() * 900),
      weight: Math.round(5 + rnd() * 200), weightUnit: pick(["กก./ชิ้น", "กก./ม.", "กก./ตร.ม.", "กก./ท่อน", "กก./ชุด"]),
    }));
  }
  s.activeSupplierId = pick(s.suppliers.map((x: any) => x.id));
  return s;
}

for (let i = 0; i < 300; i++) {
  const legacy = randomLegacy(i);
  const v7 = sanitizeSettings(legacy); // what the old program calculated with
  const cat = migrateLegacy(legacy);
  const sid = v7.activeSupplierId;
  const products = availableProducts(cat, sid);
  const prices = cat.prices[sid];

  for (let j = 0; j < 80; j++) {
    const category = pick(["slab", "pile", "hollow_core", "drainage", "custom"] as const);
    const model = category === "custom" ? pick(v7.customProducts!).id : pick(MODELS[category]);
    const item: any = {
      id: "x", category, model,
      length: rnd() < 0.05 ? "" : Math.round((0.5 + rnd() * 20) * 100) / 100,
      count: rnd() < 0.05 ? "" : Math.floor(1 + rnd() * 300),
      wireCount: pick(["4", "5", "6", "7", "8", "5_mm_5", "auto"]),
      tisStandard: pick(["tis", "no_tis", "t2", "t3"]),
      connectionType: pick(["single", "joint"]),
      hcWidth: pick([0.35, 0.6, 1.2]),
      customPrice: rnd() < 0.1 ? Math.round(rnd() * 5000) : "",
      customStandardRate: rnd() < 0.1 ? Math.round(rnd() * 600) : "",
      customWeightPerMeter: "",
    };
    for (const round of [false, true]) {
      const old = calculateBatchRow(item, v7, round);
      const product = category === "custom"
        ? products.find((p) => p.id === model)
        : resolveProduct(products, { model, tis: item.tisStandard, joint: item.connectionType === "joint" });
      assert.ok(product, `no product for ${model}`);
      const row: EstimateRow = {
        id: "r", productId: product!.id, length: item.length, count: item.count,
        wire: category === "slab" ? item.wireCount : undefined,
        widthM: category === "hollow_core" ? item.hcWidth : undefined,
        rate: item.customStandardRate, piecePrice: item.customPrice,
      };
      const r = computeRow(row, product, prices[product!.id], cat.config, round);
      const ctx = `${model} ${JSON.stringify(item)}`;
      assert.ok(close(r.piecePrice, old.computedUnitPrice), `piece price ${ctx}: ${r.piecePrice} vs ${old.computedUnitPrice}`); checks++;
      assert.ok(close(r.lineTotal, old.rowPriceTotal), `line total ${ctx}`); checks++;
      assert.ok(closeW(r.lineWeight, old.rowWeightTotal), `weight ${ctx}: ${r.lineWeight} vs ${old.rowWeightTotal}`); checks++;
      if (category === "slab" || category === "hollow_core") { assert.ok(close(r.areaSqm, old.rowAreaTotal), `area ${ctx}`); checks++; }
      if (category === "slab") { assert.ok(close(r.stepRate, old.standardRate), `step ${ctx}`); checks++; }
    }
  }

  // Slab screen: price per sheet, sheet count, weight
  for (let j = 0; j < 40; j++) {
    const boardType = pick(["normal", "m.o.c"]);
    const length = Math.round(rnd() * 600) / 100;
    const wire = pick(["4", "5", "6", "7", "8", "5_mm_5"]);
    const area = Math.round(rnd() * 20000) / 100;
    for (const round of [false, true]) {
      const old = calculateSlabSingle(v7, { boardType, customPrice: "", length, wireCount: wire, totalArea: area, autoRoundPrice: round });
      const pid = boardType === "normal" ? "slab_normal" : "slab_moc";
      const sheets = sheetsForArea(cat.config, area, length);
      const r = computeRow({ id: "s", productId: pid, length, count: sheets, wire: wire as any }, cat.products.find((p) => p.id === pid), prices[pid], cat.config, round);
      assert.ok(close(r.piecePrice, old.finalPrice)); checks++;
      assert.equal(sheets, old.boardCount); checks++;
      assert.ok(close(r.lineWeight, old.totalWeight)); checks++;
      assert.equal(loadCapacity(cat.config, length, wire), getLoadCapacity(length, wire)); checks++;
    }
  }

  // Hollow-core screen
  for (let j = 0; j < 40; j++) {
    const width = pick([0.35, 0.6, 1.2]);
    const len = Math.round(rnd() * 1200) / 100;
    const count = Math.floor(1 + rnd() * 40);
    const vat = rnd() < 0.5;
    const extra = Math.round(rnd() * 300);
    for (const round of [false, true]) {
      const old = calculateHollowCore(v7, { hcWidth: width, hcLength: len, hcCount: count, hcPricePerSqm: "", hcVatMode: vat ? "yes" : "no", hcVatPercent: 7, hcAdditionalPrice: extra, autoRoundPrice: round });
      const r = computeHollowSingle({ widthM: width, lengthM: len, count, ratePerSqm: prices.hc.price, vat, vatPercent: 7, extraPerPiece: extra, round, weightPerSqm: prices.hc.weight });
      assert.ok(close(r.piecePrice, old.finalPricePerPiece)); checks++;
      assert.ok(close(r.total, old.totalPrice)); checks++;
      assert.ok(closeW(r.totalWeight, old.totalWeight)); checks++;
    }
  }
}
console.log(`✅ engine golden test passed: ${checks.toLocaleString()} checks (new structure = V.7.0 numbers)`);
