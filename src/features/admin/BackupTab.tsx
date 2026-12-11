/** สำรอง / นำเข้า / ดึงข้อมูลจากระบบเดิม / ประวัติการแก้ไข */
import { useEffect, useState } from "react";
import { Download, Upload, CloudDownload, History } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import { bridge } from "../../bridge";
import type { AuditEntry, Catalog } from "../../core/types";
import { makeBackup, readImportFile } from "../../core/migrate/importFile";
import { isLegacySettings, migrateLegacy } from "../../core/migrate/legacy";
import { validateCatalog } from "../../core/migrate/validateCatalog";
import { Alert, Button, Card, Modal, toast } from "../common/ui";

export function ImportPreview({ catalog, source, onCancel, onDone }: { catalog: Catalog; source: string; onCancel: () => void; onDone: () => void }) {
  const { store } = useCatalog();
  const [busy, setBusy] = useState(false);
  const priced = (sid: string) => Object.values(catalog.prices[sid] || {}).filter((e) => !e.hidden && e.price > 0).length;
  const run = async () => {
    setBusy(true);
    try { await store.importCatalog(catalog, `นำเข้า: ${source}`); toast("นำเข้าข้อมูลเรียบร้อย"); onDone(); }
    catch (e: any) { toast("นำเข้าไม่สำเร็จ: " + (e?.message || e), "error"); }
    finally { setBusy(false); }
  };
  return (
    <Modal title="ตรวจสอบก่อนนำเข้า" onClose={onCancel} wide>
      <div className="space-y-3 text-sm">
        <p>แหล่งข้อมูล: <b>{source}</b></p>
        <p>สินค้า {catalog.products.length} รายการ • VAT {catalog.config.vatPercent}%</p>
        <table className="w-full text-xs border border-neutral-200 rounded-xl">
          <thead className="bg-neutral-50"><tr><th className="text-left p-2">ซัพพลายเออร์</th><th className="p-2">ตั้งราคาแล้ว</th></tr></thead>
          <tbody>{catalog.suppliers.map((s) => <tr key={s.id} className="border-t"><td className="p-2">{s.name}{s.id === catalog.config.defaultSupplierId ? " (เริ่มต้น)" : ""}</td><td className="p-2 text-center">{priced(s.id)} รายการ</td></tr>)}</tbody>
        </table>
        <Alert kind="warning">ข้อมูลในหลังบ้านปัจจุบันจะถูกแทนที่ด้วยข้อมูลชุดนี้ (สินค้า/ซัพพลายเออร์ที่มีรหัสเดียวกัน) — แนะนำให้กด "สำรองข้อมูล" ก่อน</Alert>
        <div className="flex justify-end gap-2"><Button onClick={onCancel}>ยกเลิก</Button><Button kind="primary" disabled={busy} onClick={run}>{busy ? "กำลังนำเข้า…" : "ยืนยันนำเข้า"}</Button></div>
      </div>
    </Modal>
  );
}

export default function BackupTab() {
  const { catalog, store } = useCatalog();
  const [preview, setPreview] = useState<{ catalog: Catalog; source: string } | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const pk = bridge();

  useEffect(() => { store.listAudit(100).then(setAudit).catch(() => setAudit([])); }, [store, catalog]);

  const exportBackup = async () => {
    const name = `pongsakul-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const content = makeBackup(catalog!);
    if (pk) { const p = await pk.saveTextFile(name, content); if (p) toast(`บันทึกไฟล์สำรองแล้ว\n${p}`); }
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type: "application/json" })); a.download = name; a.click(); }
  };

  const importFile = async () => {
    try {
      let content: string | null = null;
      if (pk) content = (await pk.openTextFile())?.content ?? null;
      else content = await new Promise<string | null>((res) => { const i = document.createElement("input"); i.type = "file"; i.accept = ".json"; i.onchange = () => i.files?.[0]?.text().then(res) ?? res(null); i.click(); });
      if (!content) return;
      setPreview(readImportFile(content));
    } catch (e: any) { toast(e?.message || String(e), "error"); }
  };

  const importLegacyCloud = async () => {
    try {
      const legacy = await store.readLegacy();
      if (!legacy || !isLegacySettings(legacy)) return toast("ไม่พบข้อมูลของโปรแกรมเดิมในฐานข้อมูล", "error");
      const c = migrateLegacy(legacy);
      const issues = validateCatalog(c);
      if (issues.length) return toast("ข้อมูลเดิมมีปัญหา:\n" + issues.slice(0, 5).join("\n"), "error");
      setPreview({ catalog: c, source: "ฐานข้อมูลคลาวด์ของโปรแกรมเดิม (settings/config)" });
    } catch (e: any) { toast("อ่านข้อมูลเดิมไม่ได้: " + (e?.message || e), "error"); }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title="สำรองข้อมูล" icon={<Download size={15} />}><p className="text-xs text-neutral-600 mb-3">บันทึกสินค้า ราคา ซัพพลายเออร์ และตั้งค่าทั้งหมดเป็นไฟล์ .json เก็บไว้</p><Button kind="primary" onClick={exportBackup}>ดาวน์โหลดไฟล์สำรอง</Button></Card>
        <Card title="นำเข้าจากไฟล์" icon={<Upload size={15} />}><p className="text-xs text-neutral-600 mb-3">กู้คืนจากไฟล์สำรอง หรือไฟล์ settings-db.json ของโปรแกรมเดิม</p><Button onClick={importFile}>เลือกไฟล์…</Button></Card>
        <Card title="ดึงจากโปรแกรมเดิม" icon={<CloudDownload size={15} />}><p className="text-xs text-neutral-600 mb-3">อ่านราคาล่าสุดจากฐานข้อมูลของโปรแกรมเว็บเดิม (ไม่แก้ไขข้อมูลเดิม)</p><Button onClick={importLegacyCloud}>ดึงข้อมูลเดิม</Button></Card>
      </div>

      <Card title="ประวัติการแก้ไข (100 รายการล่าสุด)" icon={<History size={15} />}>
        <div className="max-h-[420px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-neutral-50 sticky top-0"><tr><th className="text-left p-2">เวลา</th><th className="text-left p-2">เครื่อง</th><th className="text-left p-2">รายการ</th><th className="text-left p-2">เป้าหมาย</th></tr></thead>
            <tbody>
              {audit.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-neutral-400">ยังไม่มีประวัติ</td></tr>}
              {audit.map((a, i) => <tr key={a.id ?? i} className="border-t border-neutral-100"><td className="p-2 whitespace-nowrap">{new Date(a.at).toLocaleString("th-TH")}</td><td className="p-2">{a.device}</td><td className="p-2">{a.action}</td><td className="p-2">{a.target}</td></tr>)}
            </tbody>
          </table>
        </div>
      </Card>
      {preview && <ImportPreview {...preview} onCancel={() => setPreview(null)} onDone={() => setPreview(null)} />}
    </div>
  );
}
