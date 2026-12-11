/** ราคากลาง & แค็ตตาล็อก (หลังบ้าน) */
import { useState } from "react";
import { Lock, Tags, Package, Factory, SlidersHorizontal, Archive } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import { hashPin } from "../../core/pin";
import { Alert, Button, Card, TextInput } from "../common/ui";
import PricesTab from "./PricesTab";
import ProductsTab from "./ProductsTab";
import SuppliersTab from "./SuppliersTab";
import SettingsTab from "./SettingsTab";
import BackupTab from "./BackupTab";

const TABS = [
  { id: "prices", label: "ราคาสินค้า", icon: Tags },
  { id: "products", label: "รายการสินค้า", icon: Package },
  { id: "suppliers", label: "ซัพพลายเออร์", icon: Factory },
  { id: "settings", label: "ตั้งค่าการคำนวณ", icon: SlidersHorizontal },
  { id: "backup", label: "สำรอง / นำเข้า / ประวัติ", icon: Archive },
] as const;

const UNLOCK_KEY = "pk_admin_unlocked";

export default function AdminScreen() {
  const { catalog } = useCatalog();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("prices");
  const [unlockedHash, setUnlockedHash] = useState(() => sessionStorage.getItem(UNLOCK_KEY) || "");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState(false);
  const required = catalog!.config.adminPinHash;

  if (required && unlockedHash !== required) {
    const tryPin = async () => {
      const h = await hashPin(pin);
      if (h === required) { sessionStorage.setItem(UNLOCK_KEY, h); setUnlockedHash(h); } else setErr(true);
    };
    return (
      <Card className="max-w-sm mx-auto mt-16" title="หลังบ้าน — ใส่ PIN" icon={<Lock size={15} className="text-[#C62828]" />}>
        <div className="space-y-3">
          <TextInput type="password" autoFocus value={pin} onChange={(e) => { setPin(e.target.value); setErr(false); }} onKeyDown={(e) => e.key === "Enter" && tryPin()} placeholder="PIN" />
          {err && <Alert kind="error">PIN ไม่ถูกต้อง</Alert>}
          <Button kind="primary" className="w-full" onClick={tryPin}>เข้าสู่หลังบ้าน</Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 bg-white p-1.5 rounded-2xl border border-neutral-200 w-fit">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold transition ${tab === t.id ? "bg-[#C62828] text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>
      <div className="bg-white rounded-2xl border border-neutral-200 p-5">
        {tab === "prices" && <PricesTab />}
        {tab === "products" && <ProductsTab />}
        {tab === "suppliers" && <SuppliersTab />}
        {tab === "settings" && <SettingsTab />}
        {tab === "backup" && <BackupTab />}
      </div>
    </div>
  );
}
