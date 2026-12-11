/** Back-office operations on the store (same contract as Firestore). npx tsx tests/store.test.ts */
import assert from "node:assert/strict";
import { MemoryStore } from "../src/data/memoryStore";
import { migrateLegacy } from "../src/core/migrate/legacy";
import { validateCatalog, validPrice } from "../src/core/migrate/validateCatalog";
import { defaultSettings } from "./reference/v7core/data";
import type { Catalog } from "../src/core/types";

(globalThis as any).localStorage = { getItem: () => null, setItem: () => undefined };

async function main() {
  const store = new MemoryStore(JSON.parse(JSON.stringify(defaultSettings)), false);
  let latest: Catalog | null = null;
  store.start((c) => { latest = c; });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(latest, null); // empty → first-run screen

  const legacy = await store.readLegacy();
  const cat = migrateLegacy(legacy!);
  assert.deepEqual(validateCatalog(cat), []);
  await store.importCatalog(cat, "test");
  assert.equal(latest!.suppliers.length, 2);
  assert.equal(latest!.products.length, 70);

  const sid = latest!.suppliers[0].id;
  await store.savePrices([{ ...latest!.prices[sid].i22_tis, price: 205 }], "price");
  assert.equal(latest!.prices[sid].i22_tis.price, 205);
  assert.equal(latest!.prices[latest!.suppliers[1].id].i22_tis.price, 190); // other supplier untouched

  await store.saveProduct({ id: "custom_t", name: "ทดสอบ", group: "other", priceUnit: "piece", weightUnit: "kg_per_piece", match: null, builtin: false, order: 9999 });
  await store.savePrices([{ supplierId: sid, productId: "custom_t", price: 99, cost: 80, weight: 10, hidden: false }], "add");
  await store.deleteProduct("custom_t");
  assert.ok(!latest!.products.some((p) => p.id === "custom_t"));
  assert.ok(!latest!.prices[sid].custom_t);

  assert.equal(validPrice({ price: NaN, cost: 0, weight: 0 }), "ราคาขายต้องเป็นตัวเลข");
  assert.equal(validPrice({ price: 10, cost: -1, weight: 0 }), "ต้นทุนติดลบไม่ได้");
  console.log("✅ store tests passed");
}
main().catch((e) => { console.error(e); process.exit(1); });
