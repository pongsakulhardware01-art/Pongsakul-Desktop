/** ระบบสแกนเอกสารและประมาณน้ำหนักและราคารวม */
import { Fragment, useMemo } from "react";
import { FileSpreadsheet, Plus, Trash2, AlertTriangle, Copy, Download, Eraser } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import { computeRow, computeTotals, resolveWire } from "../../core/calc/engine";
import { GROUP_LABELS, WIRE_LABELS } from "../../core/defaults";
import type { EstimateRow, Product, WireCode } from "../../core/types";
import { estimateActions, newRowId, useEstimateRows, useRoundPrices } from "../../state/estimate";
import { Alert, Button, Card, NumberInput, Select, Stat, Toggle, fmt, toast } from "../common/ui";
import OcrPanel from "./OcrPanel";

const UNIT_SHORT: Record<string, string> = { sqm_slab: "บ./ตร.ม.", sqm: "บ./ตร.ม.", m: "บ./ม.", piece: "บ./ชิ้น" };

function ProductSelect({ value, products, onChange }: { value: string; products: Product[]; onChange: (id: string) => void }) {
  const groups = Object.keys(GROUP_LABELS).filter((g) => products.some((p) => p.group === g));
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={`text-xs ${!value ? "border-amber-400 bg-amber-50" : ""}`}>
      <option value="">— เลือกสินค้า —</option>
      {groups.map((g) => (
        <optgroup key={g} label={GROUP_LABELS[g]}>
          {products.filter((p) => p.group === g).map((p) => <option key={p.id} value={p.id}>{p.name}{p.spec ? ` (${p.spec})` : ""}</option>)}
        </optgroup>
      ))}
    </Select>
  );
}

export default function EstimateScreen() {
  const { catalog, products, priceOf, productById, supplierId } = useCatalog();
  const rows = useEstimateRows();
  const round = useRoundPrices();
  const cfg = catalog!.config;
  const supplier = catalog!.suppliers.find((s) => s.id === supplierId);

  const results = useMemo(
    () => rows.map((row) => ({ row, product: productById(row.productId), r: computeRow(row, productById(row.productId), priceOf(row.productId), cfg, round) })),
    [rows, productById, priceOf, cfg, round],
  );
  const totals = computeTotals(results.map((x) => x.r), cfg);
  const flagged = rows.filter((r) => r.review?.needsReview).length;
  const problems = results.filter((x) => !x.r.ok || x.r.warning).length;

  const addEmpty = () => estimateActions.add([{ id: newRowId(), productId: "", length: "", count: "", wire: "auto", piecePrice: "", rate: "", review: { needsReview: false, reasons: [], origin: "manual" } }]);

  const summaryText = () => {
    const lines = results.filter((x) => x.r.ok).map(({ row, product, r }, i) =>
      `${i + 1}. ${product!.name}${product!.priceUnit !== "piece" ? ` ยาว ${fmt(r.length)} ม.` : ""}${r.wire ? ` ${WIRE_LABELS[r.wire]}` : ""}${product!.group === "hollow_core" ? ` กว้าง ${r.widthM} ม.` : ""} × ${r.count} = ${fmt(r.lineTotal)} บาท (${fmt(r.piecePrice)}/ชิ้น)${row.note ? ` [${row.note}]` : ""}`);
    return [
      `ประมาณราคา — ${supplier?.name ?? ""}`,
      ...lines,
      `รวม ${totals.pieces.toLocaleString()} ชิ้น  น้ำหนัก ${fmt(totals.weightKg / 1000, 2)} ตัน`,
      `ราคาก่อน VAT ${fmt(totals.subtotal)} บาท`,
      `VAT ${cfg.vatPercent}% ${fmt(totals.vat)} บาท`,
      `รวมทั้งสิ้น ${fmt(totals.grandTotal)} บาท`,
    ].join("\n");
  };

  const exportCsv = () => {
    const head = ["ลำดับ", "สินค้า", "ยาว(ม.)", "จำนวน", "ลวด/กว้าง", "ราคาต่อหน่วย", "หน่วย", "ราคาต่อชิ้น", "รวม(บาท)", "น้ำหนักรวม(กก.)", "หมายเหตุ"];
    const body = results.map(({ row, product, r }, i) => [i + 1, product?.name ?? "", r.length, r.count, r.wire ? WIRE_LABELS[r.wire] : product?.group === "hollow_core" ? r.widthM : "", r.stepRate, product ? UNIT_SHORT[product.priceUnit] : "", r.piecePrice.toFixed(2), r.lineTotal.toFixed(2), r.lineWeight.toFixed(2), [row.note, row.review?.needsReview ? "ต้องตรวจสอบ" : ""].filter(Boolean).join(" ")]);
    const csv = "﻿" + [head, ...body].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `ประมาณราคา-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  return (
    <div className="space-y-6">
      <OcrPanel />

      <Card title={`ตารางประมาณราคา (${rows.length} รายการ)`} icon={<FileSpreadsheet size={16} className="text-[#C62828]" />} right={
        <div className="flex flex-wrap gap-2 items-center">
          <Toggle checked={round} onChange={estimateActions.setRound} label="ปัดราคาลงท้าย 0/5" />
          <Button onClick={addEmpty}><Plus size={14} /> เพิ่มแถว</Button>
          <Button kind="danger" disabled={!rows.length} onClick={() => confirm("ล้างตารางทั้งหมด?") && estimateActions.clear()}><Eraser size={14} /> ล้างตาราง</Button>
        </div>
      }>
        {flagged > 0 && <div className="mb-3"><Alert kind="warning">มี {flagged} รายการที่อ่านไม่แน่ชัด (แถวสีเหลือง) — ตรวจตัวเลขกับเอกสารจริง แล้วกด "ตรวจแล้ว ถูกต้อง"</Alert></div>}
        <div className="overflow-x-auto border border-neutral-200 rounded-xl">
          <table className="w-full text-xs min-w-[1050px]">
            <thead className="bg-neutral-50 text-neutral-600">
              <tr>
                <th className="py-2.5 px-2 w-8">#</th>
                <th className="py-2.5 px-2 text-left w-[26%]">สินค้า</th>
                <th className="py-2.5 px-2 w-24">ยาว (ม.)</th>
                <th className="py-2.5 px-2 w-24">จำนวน</th>
                <th className="py-2.5 px-2 w-36">ลวด / หน้ากว้าง</th>
                <th className="py-2.5 px-2 w-32">ราคาต่อหน่วย</th>
                <th className="py-2.5 px-2 w-32">ราคาต่อชิ้น</th>
                <th className="py-2.5 px-2 w-28 text-right">รวม (บาท)</th>
                <th className="py-2.5 px-2 w-24 text-right">น้ำหนัก (กก.)</th>
                <th className="py-2.5 px-2 w-10"></th>
              </tr>
            </thead>
            <tbody>
              {results.length === 0 && (
                <tr><td colSpan={10} className="py-10 text-center text-neutral-400">ยังไม่มีรายการ — อ่านจากเอกสารด้านบน, เพิ่มจากหน้าแผ่นพื้น/Hollow Core หรือกด "เพิ่มแถว"</td></tr>
              )}
              {results.map(({ row, product, r }, i) => {
                const flag = row.review?.needsReview;
                const upd = (patch: Partial<EstimateRow>) => estimateActions.update(row.id, patch);
                return (
                  <Fragment key={row.id}>
                    <tr className={`border-t border-neutral-100 align-top ${flag ? "bg-amber-50" : ""}`}>
                      <td className="py-2 px-2 text-center text-neutral-400 font-bold">{i + 1}</td>
                      <td className="py-2 px-2">
                        <ProductSelect value={row.productId} products={products} onChange={(id) => {
                          const p = productById(id);
                          upd({ productId: id, rate: "", piecePrice: "", wire: p?.priceUnit === "sqm_slab" ? row.wire ?? "auto" : undefined, widthM: p?.group === "hollow_core" ? row.widthM ?? cfg.hcWidths[0] : undefined });
                        }} />
                        {row.note && <p className="text-[11px] text-neutral-500 mt-1">{row.note}</p>}
                        {(!r.ok || r.warning) && <p className="text-[11px] text-red-600 font-bold mt-1 flex items-center gap-1"><AlertTriangle size={11} /> {r.problem || r.warning}</p>}
                      </td>
                      <td className="py-2 px-2">{product?.priceUnit === "piece" && product.weightUnit !== "kg_per_m" ? <span className="block text-center text-neutral-400 pt-2">—</span> : <NumberInput value={row.length} onChange={(v) => upd({ length: v })} className="text-center" />}</td>
                      <td className="py-2 px-2"><NumberInput value={row.count} onChange={(v) => upd({ count: v })} className="text-center" /></td>
                      <td className="py-2 px-2">
                        {product?.priceUnit === "sqm_slab" && (
                          <Select value={row.wire ?? "auto"} onChange={(e) => upd({ wire: e.target.value as WireCode | "auto" })} className="text-xs">
                            {["auto", "4", "5", "6", "7", "8", "5_mm_5"].map((w) => <option key={w} value={w}>{w === "auto" ? `อัตโนมัติ (${resolveWire(cfg, "auto", r.length)} เส้น)` : WIRE_LABELS[w]}</option>)}
                          </Select>
                        )}
                        {product?.group === "hollow_core" && (
                          <Select value={String(row.widthM ?? cfg.hcWidths[0])} onChange={(e) => upd({ widthM: Number(e.target.value) })} className="text-xs">
                            {cfg.hcWidths.map((w) => <option key={w} value={w}>กว้าง {w.toFixed(2)} ม.</option>)}
                          </Select>
                        )}
                      </td>
                      <td className="py-2 px-2">
                        <NumberInput value={row.rate ?? ""} onChange={(v) => upd({ rate: v })} placeholder={fmt(priceOf(row.productId)?.price ?? 0)} className="text-right text-xs" />
                        <p className="text-[10px] text-neutral-400 text-right mt-0.5">{product ? UNIT_SHORT[product.priceUnit] : ""}{r.wireAdj ? ` +ลวด ${r.wireAdj}` : ""}</p>
                      </td>
                      <td className="py-2 px-2">
                        <NumberInput value={row.piecePrice ?? ""} onChange={(v) => upd({ piecePrice: v })} placeholder={fmt(r.piecePrice)} className={`text-right text-xs ${row.piecePrice !== "" && row.piecePrice !== undefined ? "border-amber-400" : ""}`} />
                        {row.piecePrice !== "" && row.piecePrice !== undefined && <p className="text-[10px] text-amber-700 text-right mt-0.5">ราคาพิเศษ</p>}
                      </td>
                      <td className="py-2 px-2 text-right font-black tabular-nums pt-4">{fmt(r.lineTotal)}</td>
                      <td className="py-2 px-2 text-right tabular-nums pt-4 text-neutral-600">{fmt(r.lineWeight)}</td>
                      <td className="py-2 px-2 text-center"><button onClick={() => estimateActions.remove(row.id)} className="p-2 text-neutral-400 hover:text-red-600" title="ลบแถว"><Trash2 size={14} /></button></td>
                    </tr>
                    {flag && (
                      <tr className="bg-amber-50">
                        <td></td>
                        <td colSpan={9} className="pb-3 px-2">
                          <div className="flex flex-col md:flex-row md:items-start justify-between gap-2 rounded-xl border border-amber-300 bg-amber-100/70 px-3 py-2 text-[11px] text-amber-950">
                            <div>
                              <ul className="list-disc pl-4 space-y-0.5">{row.review!.reasons.map((x, k) => <li key={k}>{x}</li>)}</ul>
                              {row.review!.sourceText && <p className="mt-1">ข้อความในเอกสาร: <span className="font-mono bg-white/80 px-1 rounded">{row.review!.sourceText}</span></p>}
                            </div>
                            <Button kind="warning" onClick={() => estimateActions.confirm(row.id)}>✔ ตรวจแล้ว ถูกต้อง</Button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="สรุปน้ำหนักและราคารวม" right={
        <div className="flex gap-2">
          <Button disabled={!rows.length} onClick={() => { if (flagged && !confirm(`ยังมี ${flagged} รายการที่ยังไม่ได้ตรวจ — คัดลอกต่อหรือไม่?`)) return; navigator.clipboard.writeText(summaryText()); toast("คัดลอกสรุปแล้ว (วางใน LINE ได้เลย)"); }}><Copy size={14} /> คัดลอกสรุปส่งลูกค้า</Button>
          <Button disabled={!rows.length} onClick={exportCsv}><Download size={14} /> บันทึก Excel (CSV)</Button>
        </div>
      }>
        {problems > 0 && <div className="mb-3"><Alert kind="error">มี {problems} แถวที่ยังคำนวณไม่ครบ (ดูข้อความสีแดงในตาราง) — ยอดรวมยังไม่สมบูรณ์</Alert></div>}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <Stat label="จำนวนรวม (ชิ้น)" value={totals.pieces.toLocaleString()} />
          <Stat label="พื้นที่แผ่นพื้นรวม (ตร.ม.)" value={fmt(totals.areaSqm)} />
          <Stat label="น้ำหนักรวม" value={`${fmt(totals.weightKg / 1000, 2)} ตัน`} sub={`${fmt(totals.weightKg)} กก.`} />
          <Stat label="ราคาก่อน VAT (บาท)" value={fmt(totals.subtotal)} />
          <Stat label={`VAT ${cfg.vatPercent}% (บาท)`} value={fmt(totals.vat)} />
          <Stat accent label="รวมทั้งสิ้น (บาท)" value={fmt(totals.grandTotal)} sub={supplier?.name} />
        </div>
      </Card>
    </div>
  );
}
