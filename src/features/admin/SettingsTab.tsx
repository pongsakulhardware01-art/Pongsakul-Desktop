/** ตั้งค่าการคำนวณ (ใช้ร่วมกันทุกเครื่อง): VAT, ค่าลวด, ลวดอัตโนมัติ, หน้ากว้าง HC, PIN */
import { useState } from "react";
import { Save, Lock } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import type { AppConfig, WireCode } from "../../core/types";
import { hashPin } from "../../core/pin";
import { WIRE_LABELS } from "../../core/defaults";
import { Alert, Button, Card, Field, NumberInput, TextInput, toast } from "../common/ui";

const WIRES: WireCode[] = ["4", "5", "6", "7", "8", "5_mm_5"];

export default function SettingsTab() {
  const { catalog, store } = useCatalog();
  const [cfg, setCfg] = useState<AppConfig>(JSON.parse(JSON.stringify(catalog!.config)));
  const [widths, setWidths] = useState(cfg.hcWidths.join(", "));
  const [pin1, setPin1] = useState("");
  const [pin2, setPin2] = useState("");

  const save = async () => {
    const hc = widths.split(",").map((x) => Number(x.trim())).filter((x) => x > 0);
    if (!hc.length) return toast("หน้ากว้าง Hollow Core ไม่ถูกต้อง", "error");
    if (!(cfg.vatPercent >= 0 && cfg.vatPercent <= 30)) return toast("VAT ต้องอยู่ระหว่าง 0–30%", "error");
    const rules = cfg.autoWire;
    if (rules.slice(0, -1).some((r, i) => r.maxLen === null || (i > 0 && r.maxLen <= (rules[i - 1].maxLen ?? 0)))) return toast("ช่วงความยาวลวดอัตโนมัติต้องเรียงจากน้อยไปมาก", "error");
    await store.saveConfig({ vatPercent: cfg.vatPercent, wireAdjust: cfg.wireAdjust, autoWire: cfg.autoWire, hcWidths: hc, autoJointMinLengthM: cfg.autoJointMinLengthM });
    toast("บันทึกตั้งค่าแล้ว");
  };

  const savePin = async () => {
    if (pin1 !== pin2) return toast("PIN สองช่องไม่ตรงกัน", "error");
    if (pin1 && pin1.length < 4) return toast("PIN อย่างน้อย 4 ตัว", "error");
    await store.saveConfig({ adminPinHash: pin1 ? await hashPin(pin1) : "" });
    setPin1(""); setPin2("");
    toast(pin1 ? "ตั้ง PIN หลังบ้านแล้ว" : "ยกเลิก PIN แล้ว");
  };

  const adj = (kind: "normal" | "moc", w: WireCode, v: number | "") => setCfg({ ...cfg, wireAdjust: { ...cfg.wireAdjust, [kind]: { ...cfg.wireAdjust[kind], [w]: v === "" ? 0 : v } } });

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      <Card title="การคำนวณ" right={<Button kind="primary" onClick={save}><Save size={14} /> บันทึก</Button>}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="VAT (%)"><NumberInput value={cfg.vatPercent} onChange={(v) => setCfg({ ...cfg, vatPercent: v === "" ? 0 : v })} /></Field>
            <Field label="เสาเข็มยาวตั้งแต่ (ม.) ใช้ท่อนต่ออัตโนมัติ"><NumberInput value={cfg.autoJointMinLengthM} onChange={(v) => setCfg({ ...cfg, autoJointMinLengthM: v === "" ? 8 : v })} /></Field>
          </div>
          <Field label="หน้ากว้าง Hollow Core (ม.) คั่นด้วย ,"><TextInput value={widths} onChange={(e) => setWidths(e.target.value)} /></Field>
          <div>
            <p className="text-xs font-bold text-neutral-600 mb-1">ค่าลวดบวกเพิ่มจากราคาฐาน (บาท/ตร.ม.)</p>
            <table className="w-full text-xs">
              <thead><tr className="text-neutral-500"><th className="text-left py-1">ลวด</th><th>แผ่นธรรมดา</th><th>แผ่น มอก.</th></tr></thead>
              <tbody>{WIRES.map((w) => (
                <tr key={w}><td className="py-1 font-bold">{WIRE_LABELS[w]}</td>
                  <td className="px-1"><NumberInput value={cfg.wireAdjust.normal[w]} onChange={(v) => adj("normal", w, v)} className="text-right" /></td>
                  <td className="px-1"><NumberInput value={cfg.wireAdjust.moc[w]} onChange={(v) => adj("moc", w, v)} className="text-right" /></td></tr>
              ))}</tbody>
            </table>
          </div>
          <div>
            <p className="text-xs font-bold text-neutral-600 mb-1">ลวดอัตโนมัติตามความยาวแผ่น</p>
            {cfg.autoWire.map((r, i) => (
              <div key={i} className="flex items-center gap-2 text-xs mb-1">
                <span className="w-24">{r.maxLen === null ? "ยาวกว่านั้น" : "ยาวไม่เกิน"}</span>
                {r.maxLen !== null && <NumberInput value={r.maxLen} onChange={(v) => setCfg({ ...cfg, autoWire: cfg.autoWire.map((x, j) => (j === i ? { ...x, maxLen: v === "" ? 0 : v } : x)) })} className="w-24" />}
                <span>ม. → ลวด</span>
                <select value={r.wire} onChange={(e) => setCfg({ ...cfg, autoWire: cfg.autoWire.map((x, j) => (j === i ? { ...x, wire: e.target.value as WireCode } : x)) })} className="border rounded-lg px-2 py-1">
                  {WIRES.map((w) => <option key={w} value={w}>{WIRE_LABELS[w]}</option>)}
                </select>
              </div>
            ))}
          </div>
          <Alert kind="info">การเปลี่ยนค่าในหน้านี้มีผลกับทุกเครื่องทันที และบันทึกในประวัติการแก้ไข</Alert>
        </div>
      </Card>

      <Card title="รหัส PIN หลังบ้าน" icon={<Lock size={15} className="text-[#C62828]" />}>
        <div className="space-y-3">
          <p className="text-xs text-neutral-600">ตั้ง PIN เพื่อป้องกันพนักงานแก้ราคา — ทุกเครื่องต้องใส่ PIN ก่อนเข้าหน้านี้ ({catalog!.config.adminPinHash ? "ตอนนี้ตั้ง PIN แล้ว" : "ตอนนี้ยังไม่ได้ตั้ง"})</p>
          <Field label="PIN ใหม่ (เว้นว่างเพื่อยกเลิก PIN)"><TextInput type="password" value={pin1} onChange={(e) => setPin1(e.target.value)} /></Field>
          <Field label="ยืนยัน PIN"><TextInput type="password" value={pin2} onChange={(e) => setPin2(e.target.value)} /></Field>
          <Button kind="primary" onClick={savePin}>บันทึก PIN</Button>
        </div>
      </Card>
    </div>
  );
}
