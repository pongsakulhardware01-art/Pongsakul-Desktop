/** Order-text reader tests.  npx tsx tests/parser.test.ts */
import assert from "node:assert/strict";
import { parseOrderText, linesToRows, cleanOcrText } from "../src/core/parsing/orderParser";
import { migrateLegacy } from "../src/core/migrate/legacy";
import { defaultSettings } from "./reference/v7core/data";
import type { Product } from "../src/core/types";

let checks = 0;
const eq = (a: unknown, b: unknown, m = "") => { assert.deepEqual(a, b, m); checks++; };
const one = (t: string, custom: Product[] = []) => parseOrderText(t, custom)[0];

// --- single lines: kind, model, length, count, needs review -------------------------
const cases: [string, string | null, string | undefined, number | null, number | null, boolean][] = [
  ["แผ่นพื้น 3.50 เมตร 30 แผ่น มอก", "slab", "m.o.c", 3.5, 30, false],
  ["เสาเข็มไอ I-22 ยาว 6.00 เมตร 8 ต้น", "pile", "i22", 6, 8, false],
  ["แผ่นพื้นกลวง 0.35x4.50 ม. 15 แผ่น", "hollow_core", "hc", 4.5, 15, false],
  ["แผ่นพื้น 3.5 x 20 มอก", "slab", "m.o.c", 3.5, 20, true],
  ["แผ่นพื้น ๔.๒๐ ม. ลวด 6 เส้น ๒๕ แผ่น", "slab", "normal", 4.2, 25, false],
  ["เสาเข็ม S-26 ยาว 12 ม. 20 ต้น", "pile", "s26", 12, 20, false],
  ["เสาเข็มสี่เหลี่ยมตัน 22 ยาว 6 ม 15 ต้น", "pile", "s22", 6, 15, false],
  ["ท่อ คสล. 0.60 ม. มอก.3 12 ท่อน", "drainage", "pipe060", 1, 12, false],
  ["บ่อพัก 0.40 5 ลูก", "drainage", "basin040", 1, 5, false],
  ["35x400 12 แผ่น", "slab", "normal", 4, 12, false],
  ["เสาเข็มหกเหลี่ยม 4 ม. 50 ต้น", "pile", "hex", 4, 50, false],
  ["แผ่นพื้นกลวง 1.20 x 8.00 ม 6 แผ่น", "hollow_core", "hc", 8, 6, false],
  ["แผ่นพื้น 4.00 ม. 20 แผ่น @235", "slab", "normal", 4, 20, false],
  ["แผ่นพื้น 3 ม. 1,200 แผ่น", "slab", "normal", 3, 1200, false],
  ["แผ่นพื้นยาวสามเมตร", null, undefined, null, null, true],
];
for (const [t, kind, model, len, cnt] of cases) {
  const r = one(t);
  if (kind === null) { eq(r, undefined, t); continue; } // no numbers, no product → skipped as noise? (header)
  eq([r.kind, r.model, r.length, r.count], [kind, model, len, cnt], t);
}
eq(one("แผ่นพื้น 4.00 ม. 20 แผ่น @235").docPrice, 235);
eq(one("0.35x4.00 ลวด 5 มม 10 แผ่น").wire, "5_mm_5");
eq(one("แผ่นพื้น 3.5 x 20 มอก").reasons.length, 2);
// OCR mix-ups: letter O for zero
eq([one("แผ่นพื้น 3.50 ม. 2O แผ่น").count, one("แผ่นพื้น O.35x4.OO 1O แผ่น").length], [20, 4]);
eq(one("เสาเข็ม I-22 ยาว 6 ม. 8 ต้น").model, "i22"); // capital I of I-22 untouched

// --- headers + inherited lines (typical LINE order) --------------------------------------
const chat = `สวัสดีครับ
10:45
แผ่นพื้น มอก. ลวด 5 เส้น
3.50 ม. 20 แผ่น
4.00 ม. 15 แผ่น
เสาเข็ม I-22 มอก.
6 ม. 10 ต้น
12 ม. 4 ต้น
ขอบคุณครับ`;
const lines = parseOrderText(chat);
eq(lines.map((l) => [l.kind, l.model, l.tis ?? "", l.wire, l.length, l.count, l.inherited]), [
  ["slab", "m.o.c", "tis", "5", 3.5, 20, true],
  ["slab", "m.o.c", "tis", "5", 4, 15, true],
  ["pile", "i22", "tis", "auto", 6, 10, true],
  ["pile", "i22", "tis", "auto", 12, 4, true],
]);

// --- markdown table from Typhoon OCR -----------------------------------------------------
const md = `| รายการ | ยาว | จำนวน |
|---|---|---|
| แผ่นพื้น มอก | 3.50 ม. | 30 แผ่น |
| เสาเข็ม S-26 | 6 ม. | 12 ต้น |`;
eq(parseOrderText(md).map((l) => [l.model, l.length, l.count]), [["m.o.c", 3.5, 30], ["s26", 6, 12]]);
eq(cleanOcrText("<td>a</td><td>b</td>").includes("a"), true);

// --- rows priced with the catalogue ------------------------------------------------------------
const cat = migrateLegacy(JSON.parse(JSON.stringify(defaultSettings)));
const sid = cat.config.defaultSupplierId;
const rows = linesToRows(parseOrderText("เสาเข็ม I-22 มอก ยาว 12 ม. 4 ต้น\nแผ่นพื้น 3.5 ม 10 แผ่น\nท่อ 0.60 มอก 5 ท่อน\nแผ่นกลวง 1.20 x 6 ม. 3 แผ่น"), cat, sid, "text");
eq(rows.map((r) => r.productId), ["i22_tis_joint", "slab_normal", "pipe060_t2", "hc"]); // ≥8 m → ท่อนต่อ; มอก. no class → ชั้น 2 (flagged)
eq(rows[2].review?.needsReview, true);
eq(rows[3].widthM, 1.2);

// --- custom product by name -------------------------------------------------------------------
const custom: Product = { id: "custom_x", name: "ทับหลังรั้วคลาสสิค", group: "other", priceUnit: "piece", weightUnit: "kg_per_piece", match: null, aliases: ["ทับหลัง SM"], builtin: false, order: 1 };
const cl = one("ทับหลังรั้วคลาสสิค SM 25X15X292ซม. 10 ชิ้น", [custom]);
eq([cl.kind, cl.customProductId, cl.count], ["custom", "custom_x", 10]); // length does not affect a per-piece price

// --- REAL Tesseract output (tha, psm 4) of tests/fixtures/*.png|jpg ------------------------------
import { readFileSync } from "node:fs";
const fx = (f: string) => parseOrderText(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8"));
eq(fx("ocr-line-chat.txt").map((l) => [l.model, l.tis ?? "", l.wire, l.length, l.count, l.widthM ?? "", l.reasons.length > 0]), [
  ["m.o.c", "tis", "5", 3.5, 24, "", false],
  ["m.o.c", "tis", "5", 4.2, 18, "", false],
  ["i22", "no_tis", "auto", 6, 40, "", true],   // OCR "1-22" → I-22, flagged
  ["s26", "", "auto", 12, 16, "", true],        // OCR "8-26" → S-26, flagged
  ["hc", "", "auto", 8, 6, 1.2, false],         // OCR "1.20 % 8.00" → 1.20 x 8.00
  ["pipe060", "t3", "auto", 1, 20, "", false],
]);
eq(fx("ocr-table-bill.txt").map((l) => [l.model, l.tis ?? "", l.wire, l.length, l.count]), [
  ["normal", "no_tis", "6", 4.4, 32],   // row number "1" is not the count
  ["normal", "no_tis", "auto", 2.8, 45],
  ["i18", "tis", "auto", 4, 60],
  ["basin040", "no_tis", "auto", 1, 8],
]);
// count-only lines must keep their count
eq([one("แผ่นพื้น มอก\n20 แผ่น 3.5 ม.")?.count, parseOrderText("ท่อ 0.60\n5 ท่อน")[0]?.count], [20, 5]);

console.log(`✅ parser tests passed: ${checks} checks`);
