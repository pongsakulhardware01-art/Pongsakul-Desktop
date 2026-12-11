/** รายการสินค้า: เพิ่ม / แก้ / ลบ (สินค้ามาตรฐานลบไม่ได้ แต่ซ่อนได้ในแท็บราคา) */
import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import { GROUP_LABELS, PRICE_UNIT_LABELS, WEIGHT_UNIT_LABELS } from "../../core/defaults";
import type { PriceEntry, Product, ProductGroup, PriceUnit, WeightUnit } from "../../core/types";
import { validPrice, validProduct } from "../../core/migrate/validateCatalog";
import { Alert, Button, Field, Modal, NumberInput, Select, TextInput, toast } from "../common/ui";

const newId = () => `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

function ProductModal({ initial, onClose }: { initial?: Product; onClose: () => void }) {
  const { catalog, store, supplierId } = useCatalog();
  const c = catalog!;
  const [p, setP] = useState<Product>(initial ?? { id: newId(), name: "", spec: "", group: "other", priceUnit: "piece", weightUnit: "kg_per_piece", match: null, aliases: [], builtin: false, order: 1000 + c.products.length * 10 });
  const [aliases, setAliases] = useState((initial?.aliases || []).join(", "));
  const [price, setPrice] = useState<number | "">(0);
  const [cost, setCost] = useState<number | "">(0);
  const [weight, setWeight] = useState<number | "">(0);
  const [sup, setSup] = useState(supplierId);
  const [error, setError] = useState<string | null>(null);
  const isNew = !initial;

  const save = async () => {
    const product: Product = { ...p, name: p.name.trim(), aliases: aliases.split(",").map((a) => a.trim()).filter(Boolean), widthM: p.priceUnit === "sqm" && p.group !== "hollow_core" ? p.widthM ?? 0.35 : undefined };
    const err = validProduct(product);
    if (err) return setError(err);
    if (c.products.some((x) => x.id !== product.id && x.name.trim() === product.name)) return setError("มีสินค้าชื่อนี้แล้ว");
    const entry: PriceEntry = { supplierId: sup, productId: product.id, price: price || 0, cost: cost || 0, weight: weight || 0, hidden: false };
    if (isNew) { const e2 = validPrice(entry); if (e2) return setError(e2); }
    try {
      await store.saveProduct(product, initial);
      if (isNew) await store.savePrices([entry], `เพิ่มราคาสินค้า ${product.name}`);
      toast(isNew ? `เพิ่มสินค้า "${product.name}" แล้ว` : "บันทึกแล้ว");
      onClose();
    } catch (e: any) {
      setError(e?.message || String(e));
    }
  };

  const locked = !!initial?.builtin;
  return (
    <Modal title={isNew ? "เพิ่มสินค้าใหม่" : `แก้ไขสินค้า: ${initial!.name}`} onClose={onClose}>
      <div className="space-y-3">
        <Field label="ชื่อสินค้า *"><TextInput value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
        <Field label="รายละเอียด / สเปก"><TextInput value={p.spec || ""} onChange={(e) => setP({ ...p, spec: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="กลุ่ม"><Select disabled={locked} value={p.group} onChange={(e) => setP({ ...p, group: e.target.value as ProductGroup })}>{Object.entries(GROUP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="คิดราคาแบบ"><Select disabled={locked} value={p.priceUnit} onChange={(e) => setP({ ...p, priceUnit: e.target.value as PriceUnit })}>{Object.entries(PRICE_UNIT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="น้ำหนักคิดแบบ"><Select disabled={locked} value={p.weightUnit} onChange={(e) => setP({ ...p, weightUnit: e.target.value as WeightUnit })}>{Object.entries(WEIGHT_UNIT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          {p.priceUnit === "sqm" && p.group !== "hollow_core" && <Field label="หน้ากว้าง (ม.)"><NumberInput value={p.widthM ?? 0.35} onChange={(v) => setP({ ...p, widthM: v === "" ? 0.35 : v })} /></Field>}
        </div>
        {!p.match && (
          <Field label="คำที่ใช้จำสินค้านี้ในเอกสาร (คั่นด้วย ,)" hint="ระบบอ่านเอกสารจะจับคู่ด้วยชื่อสินค้าและคำเหล่านี้ เช่น ทับหลังรั้ว, SM 25x15">
            <TextInput value={aliases} onChange={(e) => setAliases(e.target.value)} />
          </Field>
        )}
        {isNew && (
          <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-3">
            <Field label="ใส่ราคาให้ซัพพลายเออร์"><Select value={sup} onChange={(e) => setSup(e.target.value)}>{c.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="ต้นทุน"><NumberInput value={cost} onChange={setCost} /></Field>
              <Field label="ราคาขาย"><NumberInput value={price} onChange={setPrice} /></Field>
              <Field label="น้ำหนัก"><NumberInput value={weight} onChange={setWeight} /></Field>
            </div>
          </div>
        )}
        {locked && <Alert kind="info">สินค้ามาตรฐาน: แก้ได้เฉพาะชื่อและรายละเอียด (สูตรคำนวณล็อกไว้เพื่อความถูกต้อง)</Alert>}
        {error && <Alert kind="error">{error}</Alert>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>ยกเลิก</Button><Button kind="primary" onClick={save}>บันทึก</Button></div>
      </div>
    </Modal>
  );
}

export default function ProductsTab() {
  const { catalog, store } = useCatalog();
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const c = catalog!;
  const usage = (pid: string) => c.suppliers.filter((s) => c.prices[s.id]?.[pid] && !c.prices[s.id][pid].hidden).length;

  const remove = async (p: Product) => {
    if (!confirm(`ลบสินค้า "${p.name}" ออกจากทุกซัพพลายเออร์?\n(ลบแล้วกู้คืนได้จากไฟล์สำรองเท่านั้น)`)) return;
    try { await store.deleteProduct(p.id); toast("ลบแล้ว"); } catch (e: any) { toast("ลบไม่สำเร็จ: " + e?.message, "error"); }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-xs text-neutral-500">สินค้าทั้งหมด {c.products.length} รายการ • สินค้ามาตรฐานลบไม่ได้ (ซ่อนได้ในแท็บ "ราคาสินค้า")</p>
        <Button kind="primary" onClick={() => setEditing("new")}><Plus size={14} /> เพิ่มสินค้าใหม่</Button>
      </div>
      <div className="overflow-x-auto border border-neutral-200 rounded-xl">
        <table className="w-full text-xs">
          <thead className="bg-neutral-50 text-neutral-600"><tr>
            <th className="py-2.5 px-3 text-left">สินค้า</th><th className="py-2.5 px-2">กลุ่ม</th><th className="py-2.5 px-2">คิดราคา</th><th className="py-2.5 px-2">น้ำหนัก</th><th className="py-2.5 px-2">ใช้ที่ (ราย)</th><th className="py-2.5 px-2 w-24"></th>
          </tr></thead>
          <tbody>
            {c.products.map((p) => (
              <tr key={p.id} className="border-t border-neutral-100">
                <td className="py-2 px-3"><p className="font-bold">{p.name}</p><p className="text-[11px] text-neutral-500">{p.spec}{p.aliases?.length ? ` • จำด้วย: ${p.aliases.join(", ")}` : ""}</p></td>
                <td className="py-2 px-2 text-center">{GROUP_LABELS[p.group]}</td>
                <td className="py-2 px-2 text-center">{PRICE_UNIT_LABELS[p.priceUnit]}</td>
                <td className="py-2 px-2 text-center">{WEIGHT_UNIT_LABELS[p.weightUnit]}</td>
                <td className="py-2 px-2 text-center">{usage(p.id)}</td>
                <td className="py-2 px-2 text-right whitespace-nowrap">
                  <button className="p-1.5 text-neutral-500 hover:text-neutral-900" title="แก้ไข" onClick={() => setEditing(p)}><Pencil size={14} /></button>
                  {!p.builtin && <button className="p-1.5 text-neutral-400 hover:text-red-600" title="ลบ" onClick={() => remove(p)}><Trash2 size={14} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <ProductModal initial={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
