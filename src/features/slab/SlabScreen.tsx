/** แผ่นพื้นสำเร็จรูป — ราคาต่อแผ่น, จำนวนแผ่นจากพื้นที่, น้ำหนัก, ตารางรับน้ำหนัก */
import { useMemo, useState } from "react";
import { Layers, Copy, Plus, Info } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import { computeRow, loadCapacity, resolveWire, sheetsForArea } from "../../core/calc/engine";
import { WIRE_LABELS } from "../../core/defaults";
import type { WireCode } from "../../core/types";
import { estimateActions, newRowId, useRoundPrices } from "../../state/estimate";
import { Alert, Button, Card, Field, NumberInput, Select, Stat, Toggle, fmt, toast } from "../common/ui";

const WIRES: (WireCode | "auto")[] = ["auto", "4", "5", "6", "7", "8", "5_mm_5"];

export default function SlabScreen() {
  const { catalog, products, priceOf } = useCatalog();
  const round = useRoundPrices();
  const slabs = products.filter((p) => p.group === "slab");
  const [productId, setProductId] = useState<string>("");
  const product = slabs.find((p) => p.id === productId) || slabs[0];
  const [length, setLength] = useState<number | "">(3);
  const [wire, setWire] = useState<WireCode | "auto">("auto");
  const [mode, setMode] = useState<"area" | "count">("area");
  const [area, setArea] = useState<number | "">(10);
  const [count, setCount] = useState<number | "">(10);
  const [rate, setRate] = useState<number | "">("");

  const cfg = catalog!.config;
  const len = length === "" ? 0 : length;
  const sheets = mode === "area" ? sheetsForArea(cfg, area === "" ? 0 : area, len) : (count === "" ? 0 : count);
  const entry = product ? priceOf(product.id) : undefined;
  const r = useMemo(
    () => computeRow({ id: "s", productId: product?.id || "", length, count: sheets, wire, rate }, product, entry, cfg, round),
    [product, entry, cfg, round, length, sheets, wire, rate],
  );
  const usedWire = resolveWire(cfg, wire, len);
  const capacity = loadCapacity(cfg, len, usedWire);
  const tableKeys = Object.keys(cfg.loadCapacityTable).sort((a, b) => Number(a) - Number(b));
  const activeCol = tableKeys.find((k) => Number(k) >= len) ?? tableKeys[tableKeys.length - 1];
  const wireRowIdx = ({ "4": 0, "5": 1, "6": 2, "7": 3, "8": 4, "5_mm_5": 4 } as Record<string, number>)[usedWire];

  if (!product) return <Alert kind="warning">ซัพพลายเออร์นี้ยังไม่มีสินค้าแผ่นพื้น — เพิ่มได้ที่ ราคากลาง & แค็ตตาล็อก</Alert>;

  const addToEstimate = () => {
    if (!sheets) return toast("กรุณากรอกความยาวและพื้นที่/จำนวนแผ่น", "error");
    estimateActions.add([{ id: newRowId(), productId: product.id, length, count: sheets, wire, rate, piecePrice: "", review: { needsReview: false, reasons: [], origin: "slab_screen" } }]);
    toast(`เพิ่ม ${product.name} ${len} ม. × ${sheets} แผ่น ลงใบประมาณราคาแล้ว`);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      <Card className="xl:col-span-5" title="ข้อมูลแผ่นพื้น" icon={<Layers size={16} className="text-[#C62828]" />} right={<Toggle checked={round} onChange={estimateActions.setRound} label="ปัดราคาลงท้าย 0/5" />}>
        <div className="space-y-4">
          <Field label="ชนิดแผ่นพื้น">
            <Select value={product.id} onChange={(e) => { setProductId(e.target.value); setRate(""); }}>
              {slabs.map((p) => <option key={p.id} value={p.id}>{p.name}{p.spec ? ` — ${p.spec}` : ""}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="ความยาว (เมตร)"><NumberInput value={length} onChange={setLength} step={0.05} /></Field>
            <Field label="ลวดอัดแรง">
              <Select value={wire} onChange={(e) => setWire(e.target.value as WireCode | "auto")}>
                {WIRES.map((w) => <option key={w} value={w}>{WIRE_LABELS[w]}{w === "auto" ? ` (${WIRE_LABELS[usedWire]})` : ""}</option>)}
              </Select>
            </Field>
          </div>
          <div className="flex gap-2">
            <Button kind={mode === "area" ? "primary" : "secondary"} onClick={() => setMode("area")}>คำนวณจากพื้นที่</Button>
            <Button kind={mode === "count" ? "primary" : "secondary"} onClick={() => setMode("count")}>กำหนดจำนวนแผ่น</Button>
          </div>
          {mode === "area"
            ? <Field label="พื้นที่ทั้งหมด (ตร.ม.)" hint={`แผ่นละ ${fmt(cfg.slabWidthM * len, 3)} ตร.ม. → ใช้ ${sheets} แผ่น`}><NumberInput value={area} onChange={setArea} /></Field>
            : <Field label="จำนวน (แผ่น)"><NumberInput value={count} onChange={setCount} /></Field>}
          <Field label="ราคาฐาน ลวด 4 เส้น (บาท/ตร.ม.)" hint={`ราคาในแค็ตตาล็อก ${fmt(entry?.price ?? 0)} — เว้นว่างเพื่อใช้ราคาแค็ตตาล็อก`}>
            <NumberInput value={rate} onChange={setRate} placeholder={String(entry?.price ?? "")} />
          </Field>
          {r.warning && <Alert kind="warning">{r.warning}</Alert>}
        </div>
      </Card>

      <div className="xl:col-span-7 space-y-6">
        <Card title="ผลการคำนวณ" right={
          <div className="flex gap-2">
            <Button onClick={() => { navigator.clipboard.writeText(String(Math.round(r.piecePrice * 100) / 100)); toast("คัดลอกราคาต่อแผ่นแล้ว"); }}><Copy size={14} /> คัดลอกราคา</Button>
            <Button kind="primary" onClick={addToEstimate}><Plus size={14} /> เพิ่มลงใบประมาณราคา</Button>
          </div>
        }>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat accent label="ราคาต่อแผ่น (บาท)" value={fmt(r.piecePrice)} sub={round && r.piecePrice !== r.rawPiecePrice ? `ก่อนปัด ${fmt(r.rawPiecePrice)}` : `0.35 × ${fmt(r.stepRate)} × ${fmt(len)}`} />
            <Stat label="ราคาต่อ ตร.ม. (บาท)" value={fmt(r.stepRate)} sub={`ฐาน ${fmt(r.rate)} + ลวด ${fmt(r.wireAdj, 0)}`} />
            <Stat label="จำนวน (แผ่น)" value={sheets.toLocaleString()} sub={`พื้นที่ ${fmt(r.areaSqm)} ตร.ม.`} />
            <Stat label="ราคารวม (บาท)" value={fmt(r.lineTotal)} sub={`ไม่รวม VAT ${cfg.vatPercent}%`} />
            <Stat label="น้ำหนักต่อแผ่น (กก.)" value={fmt(r.weightPerPiece)} />
            <Stat label="น้ำหนักรวม (ตัน)" value={fmt(r.lineWeight / 1000, 3)} sub={`${fmt(r.lineWeight)} กก.`} />
            <Stat label="รับน้ำหนักได้ (กก./ตร.ม.)" value={capacity > 0 ? capacity.toLocaleString() : "ไม่แนะนำ"} sub={WIRE_LABELS[usedWire]} />
          </div>
        </Card>

        <Card title="ตารางรับน้ำหนักปลอดภัย (กก./ตร.ม.)" icon={<Info size={15} className="text-neutral-400" />}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-center tabular-nums">
              <thead>
                <tr className="bg-neutral-50">
                  <th className="py-2 px-2 text-left">ลวด \ ยาว (ม.)</th>
                  {tableKeys.map((k) => <th key={k} className={`py-2 px-2 ${k === activeCol ? "bg-red-100 text-[#C62828]" : ""}`}>{Number(k).toFixed(2)}</th>)}
                </tr>
              </thead>
              <tbody>
                {["4", "5", "6", "7", "8"].map((w, i) => (
                  <tr key={w} className="border-t border-neutral-100">
                    <td className="py-1.5 px-2 text-left font-bold">{w} เส้น</td>
                    {tableKeys.map((k) => {
                      const v = cfg.loadCapacityTable[k][i];
                      const hit = k === activeCol && i === wireRowIdx;
                      return <td key={k} className={`py-1.5 px-2 ${hit ? "bg-[#C62828] text-white font-black rounded" : k === activeCol || i === wireRowIdx ? "bg-red-50" : ""} ${v === 0 ? "text-neutral-300" : ""}`}>{v || "-"}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
