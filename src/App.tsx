/** Layout like the original program: dark sidebar + red brand header + white top bar. */
import { useState } from "react";
import { Hammer, Layers, Grid3x3, ScanText, Settings, Monitor, Factory, CloudOff, Cloud, Loader2, Clock } from "lucide-react";
import { useCatalog } from "./data/CatalogContext";
import { useEstimateRows } from "./state/estimate";
import { APP_VERSION } from "./core/defaults";
import { Alert, Select, Toasts } from "./features/common/ui";
import SlabScreen from "./features/slab/SlabScreen";
import HollowCoreScreen from "./features/hollow/HollowCoreScreen";
import EstimateScreen from "./features/estimate/EstimateScreen";
import AdminScreen from "./features/admin/AdminScreen";
import MachineSettings from "./features/common/MachineSettings";
import FirstRun from "./features/common/FirstRun";

const SCREENS = [
  { id: "estimate", label: "สแกนเอกสาร & ประมาณราคา", title: "ระบบสแกนเอกสารและประมาณน้ำหนักและราคารวม", icon: ScanText },
  { id: "slab", label: "แผ่นพื้นสำเร็จรูป", title: "คำนวณแผ่นพื้นสำเร็จรูป", icon: Layers },
  { id: "hollow", label: "แผ่นพื้น Hollow Core", title: "คำนวณแผ่นพื้น Hollow Core", icon: Grid3x3 },
  { id: "admin", label: "ราคากลาง & แค็ตตาล็อก", title: "หลังบ้าน: ราคา สินค้า ซัพพลายเออร์", icon: Settings },
  { id: "machine", label: "ตั้งค่าเครื่องนี้", title: "ตั้งค่าเครื่องนี้", icon: Monitor },
] as const;
type ScreenId = (typeof SCREENS)[number]["id"];

export default function App() {
  const { catalog, status, supplierId, setSupplierId } = useCatalog();
  const rows = useEstimateRows();
  const [screen, setScreen] = useState<ScreenId>("estimate");
  const current = SCREENS.find((s) => s.id === screen)!;
  const today = new Date().toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric" });

  const syncBadge = !status.ready
    ? { icon: Loader2, text: "กำลังโหลดข้อมูล…", cls: "text-neutral-400", spin: true }
    : status.error ? { icon: CloudOff, text: "ฐานข้อมูลมีปัญหา", cls: "text-red-400", spin: false }
    : status.pendingWrites ? { icon: CloudOff, text: "ออฟไลน์ — รอส่งข้อมูล", cls: "text-amber-400", spin: false }
    : status.fromCache ? { icon: CloudOff, text: "ใช้ข้อมูลในเครื่อง", cls: "text-amber-400", spin: false }
    : { icon: Cloud, text: "ซิงก์คลาวด์แล้ว", cls: "text-emerald-400", spin: false };

  let content: JSX.Element;
  if (status.error && !catalog) content = <Alert kind="error">{status.error}</Alert>;
  else if (!status.ready) content = <div className="flex items-center gap-2 text-neutral-500 mt-20 justify-center"><Loader2 className="animate-spin" /> กำลังโหลดข้อมูล…</div>;
  else if (!catalog) content = <FirstRun />;
  else if (screen === "slab") content = <SlabScreen />;
  else if (screen === "hollow") content = <HollowCoreScreen />;
  else if (screen === "admin") content = <AdminScreen />;
  else if (screen === "machine") content = <MachineSettings />;
  else content = <EstimateScreen />;

  return (
    <div className="min-h-screen flex bg-neutral-100/70 text-neutral-800">
      <aside className="w-[270px] shrink-0 bg-neutral-900 text-white flex flex-col">
        <div className="p-5 bg-gradient-to-r from-[#C62828] to-[#B71C1C]">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/10 rounded-xl"><Hammer className="text-amber-300" size={22} /></div>
            <div>
              <h1 className="text-lg font-black tracking-tight leading-tight">PONGSAKUL</h1>
              <p className="text-[10px] font-medium text-red-100 tracking-wider uppercase">Hardware Co., Ltd.</p>
            </div>
          </div>
        </div>
        <div className="px-5 py-2.5 border-b border-neutral-800 flex items-center justify-between text-[11px]">
          <span className={`flex items-center gap-1.5 ${syncBadge.cls}`}><syncBadge.icon size={12} className={syncBadge.spin ? "animate-spin" : ""} /> {syncBadge.text}</span>
          <span className="font-mono bg-neutral-800 px-1.5 py-0.5 rounded text-neutral-300">v{APP_VERSION}</span>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {SCREENS.map((s) => (
            <button key={s.id} onClick={() => setScreen(s.id)} className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl text-sm font-semibold transition ${screen === s.id ? "bg-[#C62828] text-white shadow-md" : "text-neutral-400 hover:text-white hover:bg-neutral-800"}`}>
              <span className="flex items-center gap-3"><s.icon size={18} /> {s.label}</span>
              {s.id === "estimate" && rows.length > 0 && <span className="text-[10px] font-black bg-white/20 w-6 h-5 rounded-full flex items-center justify-center">{rows.length}</span>}
            </button>
          ))}
        </nav>
        <p className="p-4 text-[10px] text-neutral-500">บริษัท พงษ์สกุลฮาร์ดแวร์ จำกัด</p>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-neutral-200 px-8 py-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-black">{current.title}</h2>
            <p className="text-xs text-neutral-500 mt-0.5 flex items-center gap-1.5"><Clock size={12} className="text-[#C62828]" /> {today}</p>
          </div>
          {catalog && (
            <label className="flex items-center gap-2 bg-neutral-100 border border-neutral-200 rounded-xl pl-3 pr-1 py-1 text-xs">
              <Factory size={14} className="text-[#C62828]" />
              <span className="font-bold text-neutral-600 whitespace-nowrap">ซัพพลายเออร์:</span>
              <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="py-1 text-xs min-w-[220px]">
                {catalog.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </label>
          )}
        </header>
        <main className="flex-1 p-6 lg:p-8 overflow-auto">
          {status.error && catalog && <div className="mb-4"><Alert kind="error">{status.error}</Alert></div>}
          {content}
        </main>
      </div>
      <Toasts />
    </div>
  );
}
