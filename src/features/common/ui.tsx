/** Small shared UI pieces (look & feel of the original program). */
import { ReactNode, useEffect, useState } from "react";

export const BRAND = "#C62828";

export function Card({ title, icon, right, children, className = "" }: { title?: ReactNode; icon?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`bg-white rounded-2xl border border-neutral-200 shadow-sm ${className}`}>
      {(title || right) && (
        <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-neutral-100">
          <h3 className="font-bold text-sm text-neutral-800 flex items-center gap-2">{icon}{title}</h3>
          {right}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

type BtnKind = "primary" | "secondary" | "ghost" | "danger" | "success" | "warning";
const BTN: Record<BtnKind, string> = {
  primary: "bg-[#C62828] hover:bg-[#B71C1C] text-white border-[#B71C1C]",
  secondary: "bg-white hover:bg-neutral-50 text-neutral-700 border-neutral-300",
  ghost: "bg-transparent hover:bg-neutral-100 text-neutral-600 border-transparent",
  danger: "bg-white hover:bg-red-50 text-red-700 border-red-200",
  success: "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700",
  warning: "bg-amber-500 hover:bg-amber-600 text-neutral-950 border-amber-600",
};
export function Button({ kind = "secondary", className = "", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: BtnKind }) {
  return <button type="button" {...p} className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-bold transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${BTN[kind]} ${className}`} />;
}

export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-bold text-neutral-600">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-neutral-400">{hint}</span>}
    </label>
  );
}

const THAI = "๐๑๒๓๔๕๖๗๘๙";
/** Parse user input: Thai digits, commas; "" stays "". */
export function parseNum(s: string): number | "" {
  const t = s.replace(/[๐-๙]/g, (d) => String(THAI.indexOf(d))).replace(/,/g, "").trim();
  if (t === "") return "";
  const n = Number(t);
  return Number.isFinite(n) ? n : "";
}

/** Number box that lets the user type freely and reports a number (or ""). */
export function NumberInput({ value, onChange, className = "", min = 0, step, placeholder, ...rest }: { value: number | ""; onChange: (v: number | "") => void; className?: string; min?: number; step?: number; placeholder?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [text, setText] = useState(value === "" ? "" : String(value));
  useEffect(() => {
    const cur = parseNum(text);
    if (cur !== value) setText(value === "" ? "" : String(value));
  }, [value]);
  const n = parseNum(text);
  const invalid = text.trim() !== "" && (n === "" || (typeof n === "number" && n < min));
  return (
    <input
      {...rest}
      inputMode="decimal"
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseNum(e.target.value);
        if (v === "" || v >= min) onChange(v);
      }}
      className={`w-full px-3 py-2 rounded-xl border bg-white text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-red-300 ${invalid ? "border-red-400 bg-red-50" : "border-neutral-300"} ${className}`}
    />
  );
}

export function Select({ className = "", ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={`w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-red-300 ${className}`} />;
}

export function TextInput({ className = "", ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={`w-full px-3 py-2 rounded-xl border border-neutral-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-red-300 ${className}`} />;
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition ${checked ? "bg-amber-500 border-amber-600 text-neutral-950" : "bg-neutral-50 border-neutral-200 text-neutral-600"}`}>
      <span className={`w-8 h-4 rounded-full relative transition ${checked ? "bg-amber-700" : "bg-neutral-300"}`}>
        <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${checked ? "left-4.5" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

export function Stat({ label, value, sub, accent = false }: { label: string; value: ReactNode; sub?: ReactNode; accent?: boolean }) {
  return (
    <div className={`rounded-2xl p-4 border ${accent ? "bg-[#C62828] text-white border-[#B71C1C]" : "bg-neutral-50 border-neutral-200"}`}>
      <p className={`text-[11px] font-bold ${accent ? "text-red-100" : "text-neutral-500"}`}>{label}</p>
      <p className="text-xl font-black tabular-nums mt-0.5">{value}</p>
      {sub && <p className={`text-[11px] mt-0.5 ${accent ? "text-red-100" : "text-neutral-500"}`}>{sub}</p>}
    </div>
  );
}

export function Alert({ kind, children }: { kind: "error" | "warning" | "success" | "info"; children: ReactNode }) {
  const cls = { error: "bg-red-50 border-red-200 text-red-800", warning: "bg-amber-50 border-amber-300 text-amber-900", success: "bg-emerald-50 border-emerald-200 text-emerald-800", info: "bg-sky-50 border-sky-200 text-sky-900" }[kind];
  return <div role="alert" className={`p-3 rounded-xl border text-xs leading-relaxed whitespace-pre-line ${cls}`}>{children}</div>;
}

export function Modal({ title, onClose, children, wide = false }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[90vh] overflow-y-auto`}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-100">
          <h3 className="font-black text-base">{title}</h3>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-700 text-xl leading-none px-2">×</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

// --- toasts -----------------------------------------------------------------
type Toast = { id: number; kind: "success" | "error"; text: string };
let toasts: Toast[] = [];
const tl = new Set<() => void>();
export function toast(text: string, kind: Toast["kind"] = "success") {
  const id = Date.now() + Math.random();
  toasts = [...toasts, { id, kind, text }];
  tl.forEach((l) => l());
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); tl.forEach((l) => l()); }, kind === "error" ? 7000 : 3000);
}
export function Toasts() {
  const [, f] = useState(0);
  useEffect(() => { const l = () => f((x) => x + 1); tl.add(l); return () => { tl.delete(l); }; }, []);
  return (
    <div className="fixed bottom-5 right-5 z-[60] space-y-2 max-w-sm">
      {toasts.map((t) => (
        <div key={t.id} role="status" className={`px-4 py-3 rounded-xl shadow-xl text-sm font-bold whitespace-pre-line ${t.kind === "error" ? "bg-red-700 text-white" : "bg-neutral-900 text-white"}`}>{t.text}</div>
      ))}
    </div>
  );
}

export const fmt = (n: number, d = 2) => (Number.isFinite(n) ? n : 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
