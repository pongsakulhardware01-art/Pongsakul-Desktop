/** First start: the new organised database is empty → bring in the old data. */
import { useState } from "react";
import { Database, CloudDownload, Upload } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import { bridge } from "../../bridge";
import type { Catalog } from "../../core/types";
import { isLegacySettings, migrateLegacy } from "../../core/migrate/legacy";
import { readImportFile } from "../../core/migrate/importFile";
import { validateCatalog } from "../../core/migrate/validateCatalog";
import { ImportPreview } from "../admin/BackupTab";
import { Alert, Button, Card } from "./ui";

export default function FirstRun() {
  const { store } = useCatalog();
  const [preview, setPreview] = useState<{ catalog: Catalog; source: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pk = bridge();

  const fromCloud = async () => {
    setBusy(true); setError(null);
    try {
      const legacy = await store.readLegacy();
      if (!legacy || !isLegacySettings(legacy)) throw new Error("ไม่พบข้อมูลของโปรแกรมเดิมในฐานข้อมูล — ใช้ปุ่มนำเข้าจากไฟล์แทน");
      const c = migrateLegacy(legacy);
      const issues = validateCatalog(c);
      if (issues.length) throw new Error("ข้อมูลเดิมมีปัญหา:\n" + issues.slice(0, 8).join("\n"));
      setPreview({ catalog: c, source: "ฐานข้อมูลคลาวด์ของโปรแกรมเดิม" });
    } catch (e: any) { setError(e?.message || String(e)); } finally { setBusy(false); }
  };

  const fromFile = async () => {
    setError(null);
    try {
      let content: string | null = null;
      if (pk) content = (await pk.openTextFile())?.content ?? null;
      else content = await new Promise<string | null>((res) => { const i = document.createElement("input"); i.type = "file"; i.accept = ".json"; i.onchange = () => i.files?.[0]?.text().then(res) ?? res(null); i.click(); });
      if (content) setPreview(readImportFile(content));
    } catch (e: any) { setError(e?.message || String(e)); }
  };

  return (
    <div className="max-w-2xl mx-auto mt-10">
      <Card title="เริ่มต้นใช้งาน — นำข้อมูลเดิมเข้าระบบใหม่" icon={<Database size={16} className="text-[#C62828]" />}>
        <div className="space-y-4 text-sm">
          <p className="text-neutral-600">ระบบใหม่จัดเก็บสินค้า ราคา น้ำหนัก และซัพพลายเออร์ แยกเป็นรายการอย่างเป็นระเบียบ ทำครั้งเดียว แล้วทุกเครื่องจะใช้ข้อมูลชุดเดียวกัน (ข้อมูลของโปรแกรมเดิมจะไม่ถูกแก้ไข)</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Button kind="primary" disabled={busy} onClick={fromCloud} className="py-4"><CloudDownload size={16} /> ดึงจากฐานข้อมูลโปรแกรมเดิม (แนะนำ)</Button>
            <Button onClick={fromFile} className="py-4"><Upload size={16} /> นำเข้าจากไฟล์ (settings-db.json / ไฟล์สำรอง)</Button>
          </div>
          {error && <Alert kind="error">{error}</Alert>}
        </div>
      </Card>
      {preview && <ImportPreview {...preview} onCancel={() => setPreview(null)} onDone={() => setPreview(null)} />}
    </div>
  );
}
