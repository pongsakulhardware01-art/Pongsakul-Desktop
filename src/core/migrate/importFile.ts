/**
 * Read a JSON file chosen by the user:
 *  - a backup made by this program  ({ format: "pongsakul-catalog", catalog })
 *  - the old program's data (settings-db.json, or the web version's backup)
 */
import type { Catalog } from "../types";
import { isLegacySettings, migrateLegacy } from "./legacy";
import { validateCatalog } from "./validateCatalog";

export const BACKUP_FORMAT = "pongsakul-catalog";

export function makeBackup(c: Catalog) {
  return JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), catalog: c }, null, 2);
}

export function readImportFile(text: string): { catalog: Catalog; source: string } {
  let data: any;
  try { data = JSON.parse(text); } catch { throw new Error("ไฟล์นี้ไม่ใช่ JSON"); }
  let catalog: Catalog;
  let source: string;
  if (data?.format === BACKUP_FORMAT && data.catalog) { catalog = data.catalog; source = "ไฟล์สำรองของโปรแกรมนี้"; }
  else if (isLegacySettings(data)) { catalog = migrateLegacy(data); source = "ข้อมูลจากโปรแกรมเดิม (เว็บ)"; }
  else throw new Error("ไม่รู้จักรูปแบบไฟล์ — ใช้ไฟล์สำรองของโปรแกรมนี้ หรือ settings-db.json ของโปรแกรมเดิม");
  const issues = validateCatalog(catalog);
  if (issues.length) throw new Error("ข้อมูลในไฟล์ไม่ถูกต้อง:\n" + issues.slice(0, 10).join("\n"));
  return { catalog, source };
}
