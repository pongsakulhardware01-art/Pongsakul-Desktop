/** ซัพพลายเออร์: เพิ่ม (คัดลอกราคาจากรายอื่นได้) / แก้ / ลบ / ตั้งเป็นค่าเริ่มต้น */
import { useState } from "react";
import { Plus, Pencil, Trash2, Star } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import type { PriceEntry, Supplier } from "../../core/types";
import { validSupplier } from "../../core/migrate/validateCatalog";
import { Alert, Button, Field, Modal, Select, TextInput, toast } from "../common/ui";

function SupplierModal({ initial, onClose }: { initial?: Supplier; onClose: () => void }) {
  const { catalog, store } = useCatalog();
  const c = catalog!;
  const [s, setS] = useState<Supplier>(initial ?? { id: `sup_${Date.now().toString(36)}`, name: "", code: "", phone: "", contact: "", address: "", note: "", order: c.suppliers.length * 10 + 10 });
  const [copyFrom, setCopyFrom] = useState(c.config.defaultSupplierId);
  const [error, setError] = useState<string | null>(null);
  const isNew = !initial;
  const f = (k: keyof Supplier) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: e.target.value });

  const save = async () => {
    const sup = { ...s, name: s.name.trim() };
    const err = validSupplier(sup);
    if (err) return setError(err);
    try {
      await store.saveSupplier(sup, initial);
      if (isNew && copyFrom) {
        const src = c.prices[copyFrom] || {};
        const entries: PriceEntry[] = Object.values(src).map((e) => ({ ...e, supplierId: sup.id }));
        if (entries.length) await store.savePrices(entries, `คัดลอกราคาให้ ${sup.name}`);
      }
      toast(isNew ? `เพิ่มซัพพลายเออร์ "${sup.name}" แล้ว` : "บันทึกแล้ว");
      onClose();
    } catch (e: any) { setError(e?.message || String(e)); }
  };

  return (
    <Modal title={isNew ? "เพิ่มซัพพลายเออร์" : `แก้ไข: ${initial!.name}`} onClose={onClose}>
      <div className="space-y-3">
        <Field label="ชื่อ *"><TextInput value={s.name} onChange={f("name")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="รหัส"><TextInput value={s.code || ""} onChange={f("code")} /></Field>
          <Field label="โทรศัพท์"><TextInput value={s.phone || ""} onChange={f("phone")} /></Field>
        </div>
        <Field label="ผู้ติดต่อ"><TextInput value={s.contact || ""} onChange={f("contact")} /></Field>
        <Field label="ที่อยู่"><TextInput value={s.address || ""} onChange={f("address")} /></Field>
        <Field label="หมายเหตุ"><TextInput value={s.note || ""} onChange={f("note")} /></Field>
        {isNew && (
          <Field label="ราคาเริ่มต้น" hint="คัดลอกราคา/ต้นทุน/น้ำหนักทุกรายการจากซัพพลายเออร์ที่เลือก แล้วค่อยแก้ทีหลัง">
            <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
              <option value="">ไม่คัดลอก (เริ่มจากว่าง)</option>
              {c.suppliers.map((x) => <option key={x.id} value={x.id}>คัดลอกจาก {x.name}</option>)}
            </Select>
          </Field>
        )}
        {error && <Alert kind="error">{error}</Alert>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>ยกเลิก</Button><Button kind="primary" onClick={save}>บันทึก</Button></div>
      </div>
    </Modal>
  );
}

export default function SuppliersTab() {
  const { catalog, store } = useCatalog();
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const c = catalog!;

  const remove = async (s: Supplier) => {
    if (c.suppliers.length <= 1) return toast("ต้องมีซัพพลายเออร์อย่างน้อย 1 ราย", "error");
    if (s.id === c.config.defaultSupplierId) return toast("เปลี่ยนซัพพลายเออร์เริ่มต้นเป็นรายอื่นก่อนลบ", "error");
    if (!confirm(`ลบ "${s.name}" และราคาทั้งหมดของรายนี้?\n(กู้คืนได้จากไฟล์สำรองเท่านั้น)`)) return;
    try { await store.deleteSupplier(s.id); toast("ลบแล้ว"); } catch (e: any) { toast("ลบไม่สำเร็จ: " + e?.message, "error"); }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button kind="primary" onClick={() => setEditing("new")}><Plus size={14} /> เพิ่มซัพพลายเออร์</Button></div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {c.suppliers.map((s) => {
          const count = Object.values(c.prices[s.id] || {}).filter((e) => !e.hidden && e.price > 0).length;
          const isDefault = s.id === c.config.defaultSupplierId;
          return (
            <div key={s.id} className={`rounded-2xl border p-4 ${isDefault ? "border-[#C62828] bg-red-50/40" : "border-neutral-200 bg-white"}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-black text-sm">{s.name}</p>
                  <p className="text-[11px] text-neutral-500">{[s.code, s.phone, s.contact].filter(Boolean).join(" • ")}</p>
                  {s.address && <p className="text-[11px] text-neutral-500 mt-0.5">{s.address}</p>}
                  <p className="text-[11px] text-neutral-600 mt-1">ตั้งราคาแล้ว {count} รายการ</p>
                </div>
                {isDefault && <span className="text-[10px] font-black bg-[#C62828] text-white px-2 py-0.5 rounded-full">เริ่มต้น</span>}
              </div>
              <div className="flex gap-1 mt-3">
                <Button kind="ghost" onClick={() => setEditing(s)}><Pencil size={13} /> แก้ไข</Button>
                {!isDefault && <Button kind="ghost" onClick={() => store.saveConfig({ defaultSupplierId: s.id }).then(() => toast(`ตั้ง ${s.name} เป็นค่าเริ่มต้นแล้ว`))}><Star size={13} /> ตั้งเป็นเริ่มต้น</Button>}
                {!isDefault && <Button kind="ghost" className="text-red-600" onClick={() => remove(s)}><Trash2 size={13} /> ลบ</Button>}
              </div>
            </div>
          );
        })}
      </div>
      {editing && <SupplierModal initial={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
