/** ราคา / ต้นทุน / น้ำหนัก ของสินค้าแต่ละรายการ ต่อซัพพลายเออร์ */
import { useMemo, useState } from "react";
import { Save, Search, Undo2 } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import { GROUP_LABELS, PRICE_UNIT_LABELS, WEIGHT_UNIT_LABELS } from "../../core/defaults";
import type { PriceEntry } from "../../core/types";
import { validPrice } from "../../core/migrate/validateCatalog";
import { Alert, Button, NumberInput, Select, TextInput, fmt, toast } from "../common/ui";

type Draft = Record<string, Partial<PriceEntry>>;

export default function PricesTab() {
  const { catalog, store, supplierId: currentSupplier } = useCatalog();
  const [supplierId, setSupplierId] = useState(currentSupplier);
  const [group, setGroup] = useState("all");
  const [search, setSearch] = useState("");
  const [onlyPriced, setOnlyPriced] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const c = catalog!;
  const prices = c.prices[supplierId] || {};

  const rows = useMemo(() => c.products
    .filter((p) => group === "all" || p.group === group)
    .filter((p) => !search || `${p.name} ${p.spec ?? ""}`.toLowerCase().includes(search.toLowerCase()))
    .map((p) => {
      const stored = prices[p.id];
      const base: PriceEntry = stored ?? { supplierId, productId: p.id, price: 0, cost: 0, weight: 0, hidden: true };
      return { p, stored, e: { ...base, ...(draft[p.id] || {}) } as PriceEntry };
    })
    .filter((x) => !onlyPriced || x.e.price > 0), [c.products, prices, draft, group, search, onlyPriced, supplierId]);

  const dirty = Object.keys(draft).length;
  const set = (pid: string, patch: Partial<PriceEntry>) => setDraft((d) => ({ ...d, [pid]: { ...(d[pid] || {}), ...patch } }));

  const save = async () => {
    const entries: PriceEntry[] = [];
    for (const [pid, patch] of Object.entries(draft)) {
      const p = c.products.find((x) => x.id === pid)!;
      const e = { ...(prices[pid] ?? { supplierId, productId: pid, price: 0, cost: 0, weight: 0, hidden: true }), ...patch, supplierId, productId: pid } as PriceEntry;
      const err = validPrice(e);
      if (err) return toast(`${p.name}: ${err}`, "error");
      entries.push(e);
    }
    setSaving(true);
    try {
      await store.savePrices(entries, `แก้ราคา ${c.suppliers.find((s) => s.id === supplierId)?.name ?? ""}`);
      setDraft({});
      toast(`บันทึก ${entries.length} รายการแล้ว — เครื่องอื่นจะเห็นราคาใหม่ทันที`);
    } catch (e: any) {
      toast("บันทึกไม่สำเร็จ: " + (e?.message || e), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end">
        <label className="space-y-1"><span className="text-xs font-bold text-neutral-600">ซัพพลายเออร์</span>
          <Select value={supplierId} onChange={(e) => { if (dirty && !confirm("มีการแก้ไขที่ยังไม่บันทึก — ทิ้งการแก้ไข?")) return; setDraft({}); setSupplierId(e.target.value); }} className="min-w-[260px]">
            {c.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </label>
        <label className="space-y-1"><span className="text-xs font-bold text-neutral-600">กลุ่มสินค้า</span>
          <Select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="all">ทั้งหมด</option>
            {Object.entries(GROUP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </label>
        <label className="space-y-1 flex-1 min-w-[200px]"><span className="text-xs font-bold text-neutral-600">ค้นหา</span>
          <div className="relative"><Search size={14} className="absolute left-3 top-3 text-neutral-400" /><TextInput value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" placeholder="เช่น I-22, ท่อ 0.60" /></div>
        </label>
        <label className="flex items-center gap-2 text-xs font-bold text-neutral-600 pb-2.5"><input type="checkbox" checked={onlyPriced} onChange={(e) => setOnlyPriced(e.target.checked)} /> เฉพาะที่ตั้งราคาแล้ว</label>
        <div className="flex gap-2 ml-auto">
          <Button disabled={!dirty} onClick={() => setDraft({})}><Undo2 size={14} /> ยกเลิก</Button>
          <Button kind="primary" disabled={!dirty || saving} onClick={save}><Save size={14} /> บันทึก {dirty ? `(${dirty})` : ""}</Button>
        </div>
      </div>
      {dirty > 0 && <Alert kind="warning">มีการแก้ไข {dirty} รายการที่ยังไม่บันทึก (ช่องสีเหลือง)</Alert>}

      <div className="overflow-x-auto border border-neutral-200 rounded-xl">
        <table className="w-full text-xs min-w-[900px]">
          <thead className="bg-neutral-50 text-neutral-600">
            <tr>
              <th className="py-2.5 px-3 text-left">สินค้า</th>
              <th className="py-2.5 px-2 w-32">หน่วยราคา</th>
              <th className="py-2.5 px-2 w-28">ต้นทุน</th>
              <th className="py-2.5 px-2 w-28">ราคาขาย</th>
              <th className="py-2.5 px-2 w-24 text-right">กำไร</th>
              <th className="py-2.5 px-2 w-28">น้ำหนัก</th>
              <th className="py-2.5 px-2 w-20">ขาย/แสดง</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, stored, e }) => {
              const d = draft[p.id] || {};
              const cls = (k: keyof PriceEntry) => (k in d ? "border-amber-400 bg-amber-50" : "");
              return (
                <tr key={p.id} className={`border-t border-neutral-100 ${e.hidden ? "opacity-50" : ""}`}>
                  <td className="py-1.5 px-3">
                    <p className="font-bold text-neutral-800">{p.name}</p>
                    <p className="text-[11px] text-neutral-500">{GROUP_LABELS[p.group]}{p.spec ? ` • ${p.spec}` : ""}{!p.builtin ? " • ⭐ สินค้าเพิ่มเอง" : ""}{!stored ? " • ยังไม่มีในซัพพลายเออร์นี้" : ""}</p>
                  </td>
                  <td className="py-1.5 px-2 text-center text-neutral-500">{PRICE_UNIT_LABELS[p.priceUnit]}</td>
                  <td className="py-1.5 px-2"><NumberInput value={e.cost} onChange={(v) => set(p.id, { cost: v === "" ? 0 : v })} className={`text-right text-xs ${cls("cost")}`} /></td>
                  <td className="py-1.5 px-2"><NumberInput value={e.price} onChange={(v) => set(p.id, { price: v === "" ? 0 : v, ...(stored ? {} : { hidden: false }) })} className={`text-right text-xs ${cls("price")}`} /></td>
                  <td className={`py-1.5 px-2 text-right tabular-nums ${e.price - e.cost < 0 ? "text-red-600 font-bold" : "text-emerald-700"}`}>{fmt(e.price - e.cost)}</td>
                  <td className="py-1.5 px-2">
                    <NumberInput value={e.weight} onChange={(v) => set(p.id, { weight: v === "" ? 0 : v })} className={`text-right text-xs ${cls("weight")}`} />
                    <p className="text-[10px] text-neutral-400 text-right">{WEIGHT_UNIT_LABELS[p.weightUnit]}</p>
                  </td>
                  <td className="py-1.5 px-2 text-center"><input type="checkbox" checked={!e.hidden} onChange={(ev) => set(p.id, { hidden: !ev.target.checked })} className="w-4 h-4 accent-[#C62828]" /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
