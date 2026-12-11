/** แผ่นพื้น Hollow Core — ราคาต่อแผ่นตามหน้ากว้าง, VAT, ค่าใช้จ่ายเพิ่ม, น้ำหนัก */
import { useState } from "react";
import { Grid3x3, Plus, Copy } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import { computeHollowSingle } from "../../core/calc/engine";
import { estimateActions, newRowId, useRoundPrices } from "../../state/estimate";
import { Alert, Button, Card, Field, NumberInput, Select, Stat, Toggle, fmt, toast } from "../common/ui";

export default function HollowCoreScreen() {
  const { catalog, products, priceOf } = useCatalog();
  const round = useRoundPrices();
  const hcs = products.filter((p) => p.group === "hollow_core");
  const [productId, setProductId] = useState("");
  const product = hcs.find((p) => p.id === productId) || hcs[0];
  const cfg = catalog!.config;
  const [width, setWidth] = useState<number>(cfg.hcWidths[0] ?? 0.35);
  const [length, setLength] = useState<number | "">(4);
  const [count, setCount] = useState<number | "">(1);
  const [rate, setRate] = useState<number | "">("");
  const [vat, setVat] = useState(false);
  const [extra, setExtra] = useState<number | "">(0);

  if (!product) return <Alert kind="warning">ซัพพลายเออร์นี้ยังไม่มีสินค้า Hollow Core — เพิ่มได้ที่ ราคากลาง & แค็ตตาล็อก</Alert>;
  const entry = priceOf(product.id);
  const ratePerSqm = rate === "" ? entry?.price ?? 0 : rate;
  const r = computeHollowSingle({
    widthM: width, lengthM: length === "" ? 0 : length, count: count === "" ? 1 : count, ratePerSqm,
    vat, vatPercent: cfg.vatPercent, extraPerPiece: extra === "" ? 0 : extra, round, weightPerSqm: entry?.weight ?? 0,
  });

  const addToEstimate = () => {
    if (!length || !count) return toast("กรุณากรอกความยาวและจำนวน", "error");
    const custom = vat || (extra !== "" && extra > 0);
    estimateActions.add([{
      id: newRowId(), productId: product.id, length, count, widthM: width, rate,
      // VAT / extra cost are part of the piece price on this screen → carry as a fixed piece price
      piecePrice: custom ? Math.round(r.piecePrice * 100) / 100 : "",
      note: custom ? `รวม${vat ? ` VAT ${cfg.vatPercent}%` : ""}${extra ? ` + ค่าใช้จ่าย ${extra}/แผ่น` : ""} แล้ว` : undefined,
      review: { needsReview: false, reasons: [], origin: "hollow_screen" },
    }]);
    toast(`เพิ่ม Hollow Core กว้าง ${width} × ${length} ม. × ${count} แผ่น แล้ว`);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      <Card className="xl:col-span-5" title="ข้อมูลแผ่น Hollow Core" icon={<Grid3x3 size={16} className="text-[#C62828]" />} right={<Toggle checked={round} onChange={estimateActions.setRound} label="ปัดราคาลงท้าย 0/5" />}>
        <div className="space-y-4">
          {hcs.length > 1 && (
            <Field label="สินค้า">
              <Select value={product.id} onChange={(e) => setProductId(e.target.value)}>{hcs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            </Field>
          )}
          <Field label="หน้ากว้าง (เมตร)">
            <div className="flex gap-2">
              {cfg.hcWidths.map((w) => <Button key={w} kind={w === width ? "primary" : "secondary"} onClick={() => setWidth(w)}>{w.toFixed(2)} ม.</Button>)}
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="ความยาว (เมตร)"><NumberInput value={length} onChange={setLength} /></Field>
            <Field label="จำนวน (แผ่น)"><NumberInput value={count} onChange={setCount} /></Field>
          </div>
          <Field label="ราคาต่อ ตร.ม. (บาท)" hint={`ราคาในแค็ตตาล็อก ${fmt(entry?.price ?? 0)} — เว้นว่างเพื่อใช้ราคาแค็ตตาล็อก`}>
            <NumberInput value={rate} onChange={setRate} placeholder={String(entry?.price ?? "")} />
          </Field>
          <div className="grid grid-cols-2 gap-3 items-end">
            <Field label="ค่าใช้จ่ายเพิ่มต่อแผ่น (บาท)"><NumberInput value={extra} onChange={setExtra} /></Field>
            <Toggle checked={vat} onChange={setVat} label={`รวม VAT ${cfg.vatPercent}% ในราคาต่อแผ่น`} />
          </div>
          {ratePerSqm === 0 && <Alert kind="warning">สินค้านี้ยังไม่ได้ตั้งราคา (0 บาท) ที่ซัพพลายเออร์นี้</Alert>}
        </div>
      </Card>

      <Card className="xl:col-span-7" title="ผลการคำนวณ" right={
        <div className="flex gap-2">
          <Button onClick={() => { navigator.clipboard.writeText(String(Math.round(r.piecePrice * 100) / 100)); toast("คัดลอกราคาต่อแผ่นแล้ว"); }}><Copy size={14} /> คัดลอกราคา</Button>
          <Button kind="primary" onClick={addToEstimate}><Plus size={14} /> เพิ่มลงใบประมาณราคา</Button>
        </div>
      }>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <Stat accent label="ราคาต่อแผ่น (บาท)" value={fmt(r.piecePrice)} sub={`${fmt(ratePerSqm)} × ${width} × ${fmt(length === "" ? 0 : length)}${vat ? ` + VAT` : ""}${extra ? ` + ${extra}` : ""}`} />
          <Stat label="ราคารวม (บาท)" value={fmt(r.total)} sub={`${count || 1} แผ่น`} />
          <Stat label="พื้นที่ต่อแผ่น (ตร.ม.)" value={fmt(r.sqm, 3)} />
          <Stat label="ราคาก่อน VAT / แผ่น" value={fmt(r.beforeVat)} sub={vat ? `VAT ${fmt(r.vatAmount)}` : "ไม่รวม VAT"} />
          <Stat label="น้ำหนักต่อแผ่น (กก.)" value={fmt(r.weightPerPiece)} sub={`${fmt(entry?.weight ?? 0)} กก./ตร.ม.`} />
          <Stat label="น้ำหนักรวม (ตัน)" value={fmt(r.totalWeight / 1000, 3)} sub={`${fmt(r.totalWeight)} กก.`} />
        </div>
      </Card>
    </div>
  );
}
