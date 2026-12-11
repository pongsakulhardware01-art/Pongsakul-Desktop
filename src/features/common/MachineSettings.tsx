/** ตั้งค่าเฉพาะเครื่องนี้: Typhoon API Key, ข้อมูลโปรแกรม */
import { useEffect, useState } from "react";
import { KeyRound, Monitor } from "lucide-react";
import { bridge, AppInfo } from "../../bridge";
import { useCatalog } from "../../data/CatalogContext";
import { APP_VERSION } from "../../core/defaults";
import { Alert, Button, Card, Field, TextInput, toast } from "./ui";

export default function MachineSettings() {
  const pk = bridge();
  const { status, store } = useCatalog();
  const [masked, setMasked] = useState("");
  const [key, setKey] = useState("");
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => { pk?.getSecret("typhoonApiKey").then(setMasked); pk?.appInfo().then(setInfo); }, []);

  const save = async () => {
    if (!pk) return;
    await pk.setSecret("typhoonApiKey", key);
    setMasked(await pk.getSecret("typhoonApiKey"));
    setKey("");
    toast(key ? "บันทึก API Key แล้ว (เก็บแบบเข้ารหัสในเครื่องนี้)" : "ลบ API Key แล้ว");
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      <Card title="Typhoon OCR (อ่านลายมือ)" icon={<KeyRound size={15} className="text-[#C62828]" />}>
        <div className="space-y-3 text-sm">
          <p className="text-xs text-neutral-600 leading-relaxed">
            ใช้เมื่อเอกสารเป็นลายมือ: สมัครฟรีที่ <a className="text-[#C62828] underline" href="https://playground.opentyphoon.ai" target="_blank" rel="noreferrer">playground.opentyphoon.ai</a> → สร้าง API Key → วางด้านล่าง
            (ภาพจะถูกส่งไปอ่านที่เซิร์ฟเวอร์ของ Typhoon; ถ้าไม่ต้องการ ให้ใช้โหมดออฟไลน์)
          </p>
          <p className="text-xs">สถานะ: <b>{masked ? `มี Key แล้ว (${masked})` : "ยังไม่ได้ใส่"}</b></p>
          <Field label="API Key ใหม่"><TextInput type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-..." /></Field>
          <div className="flex gap-2"><Button kind="primary" disabled={!pk || !key} onClick={save}>บันทึก Key</Button>{masked && <Button kind="danger" onClick={() => { setKey(""); pk?.setSecret("typhoonApiKey", "").then(() => setMasked("")); }}>ลบ Key</Button>}</div>
          {!pk && <Alert kind="info">ตั้งค่านี้ได้ในโปรแกรมที่ติดตั้งบนเครื่อง</Alert>}
        </div>
      </Card>
      <Card title="ข้อมูลโปรแกรม" icon={<Monitor size={15} />}>
        <dl className="text-xs grid grid-cols-3 gap-y-2">
          <dt className="text-neutral-500">เวอร์ชัน</dt><dd className="col-span-2 font-bold">{info?.version ?? APP_VERSION}</dd>
          <dt className="text-neutral-500">ชื่อเครื่อง</dt><dd className="col-span-2">{info?.device ?? "-"}</dd>
          <dt className="text-neutral-500">ฐานข้อมูล</dt><dd className="col-span-2">{store.kind === "firestore" ? "Firebase (ใช้ร่วมกันทุกเครื่อง)" : "หน่วยความจำ (โหมดทดลอง)"}</dd>
          <dt className="text-neutral-500">สถานะ</dt><dd className="col-span-2">{status.pendingWrites ? "มีข้อมูลรอส่งขึ้นคลาวด์ (ออฟไลน์)" : status.fromCache ? "ใช้ข้อมูลในเครื่อง (ยังไม่เชื่อมคลาวด์)" : "ซิงก์กับคลาวด์แล้ว"}</dd>
          <dt className="text-neutral-500">โฟลเดอร์ข้อมูล</dt><dd className="col-span-2 break-all">{info?.userData ?? "-"}</dd>
        </dl>
      </Card>
    </div>
  );
}
