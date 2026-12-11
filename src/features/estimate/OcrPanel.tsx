/**
 * อ่านเอกสาร: ภาพ → ข้อความ (แก้ไขได้) → รายการ
 * Step 1 reads TEXT only (Tesseract offline or Typhoon OCR).
 * Step 2 turns text into rows with fixed rules — nothing is guessed silently.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ScanText, Upload, Clipboard, Wand2, Loader2, ImageOff, Eye } from "lucide-react";
import { useCatalog } from "../../data/CatalogContext";
import { bridge, OcrLine } from "../../bridge";
import { fileToDataUrl, prepareForTesseract, prepareForTyphoon } from "../../ocr/preprocess";
import { parseOrderText, linesToRows } from "../../core/parsing/orderParser";
import { estimateActions } from "../../state/estimate";
import { Alert, Button, Card, toast } from "../common/ui";

type Engine = "tesseract" | "typhoon";
const ENGINE_KEY = "pk_ocr_engine";
const LOW_CONFIDENCE = 75;

export default function OcrPanel() {
  const { catalog, supplierId } = useCatalog();
  const [image, setImage] = useState<string | null>(null);
  const [engine, setEngine] = useState<Engine>(() => (localStorage.getItem(ENGINE_KEY) as Engine) || "tesseract");
  const [text, setText] = useState("");
  const [lowLines, setLowLines] = useState<OcrLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const pk = bridge();

  const takeFile = useCallback(async (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("รองรับเฉพาะไฟล์ภาพ (JPG, PNG, WEBP, BMP)");
    setError(null);
    setInfo(null);
    setImage(await fileToDataUrl(file));
  }, []);

  // Ctrl+V a screenshot anywhere on this screen
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith("image/"));
      if (item) { e.preventDefault(); takeFile(item.getAsFile()); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [takeFile]);

  const readImage = async () => {
    if (!image) return;
    if (!pk) return setError("การอ่านภาพใช้ได้ในโปรแกรมที่ติดตั้งบนเครื่องเท่านั้น");
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const result = engine === "typhoon"
        ? await pk.ocrTyphoon(await prepareForTyphoon(image))
        : await pk.ocrTesseract(await prepareForTesseract(image));
      setText(result.text);
      const low = result.lines.filter((l) => l.confidence < LOW_CONFIDENCE && /\d/.test(l.text));
      setLowLines(low);
      setInfo(`อ่านข้อความเสร็จใน ${(result.ms / 1000).toFixed(1)} วินาที (${engine === "typhoon" ? "Typhoon OCR" : "ออฟไลน์"}) — ตรวจ/แก้ข้อความด้านล่างให้ตรงกับภาพ แล้วกด "แปลงเป็นรายการ"`);
    } catch (e: any) {
      setError(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    } finally {
      setBusy(false);
    }
  };

  const toRows = () => {
    if (!catalog) return;
    if (!text.trim()) return setError("ยังไม่มีข้อความ — อ่านจากภาพ หรือวาง/พิมพ์ข้อความก่อน");
    const custom = catalog.products.filter((p) => !p.match);
    const lines = parseOrderText(text, custom);
    if (lines.length === 0) return setError("ไม่พบรายการสินค้าในข้อความ — ตรวจว่ามีชื่อสินค้า ความยาว (ม.) และจำนวน (แผ่น/ต้น)");
    const rows = linesToRows(lines, catalog, supplierId, image ? "ocr" : "text");
    estimateActions.add(rows);
    const flagged = rows.filter((r) => r.review?.needsReview).length;
    toast(`เพิ่ม ${rows.length} รายการลงตาราง${flagged ? ` — ${flagged} รายการต้องตรวจสอบ (สีเหลือง)` : ""}`);
    setError(null);
  };

  const setEng = (e: Engine) => { setEngine(e); localStorage.setItem(ENGINE_KEY, e); };

  return (
    <Card title="อ่านเอกสาร / ภาพแชท / บิล" icon={<ScanText size={16} className="text-[#C62828]" />} right={
      <div className="flex bg-neutral-100 p-0.5 rounded-lg border border-neutral-200 text-xs font-bold">
        <button className={`px-2.5 py-1 rounded-md ${engine === "tesseract" ? "bg-white shadow-sm" : "text-neutral-500"}`} onClick={() => setEng("tesseract")} title="อ่านในเครื่อง ไม่ใช้อินเทอร์เน็ต เหมาะกับภาพแชท/บิลพิมพ์">ออฟไลน์ (เร็ว)</button>
        <button className={`px-2.5 py-1 rounded-md ${engine === "typhoon" ? "bg-white shadow-sm" : "text-neutral-500"}`} onClick={() => setEng("typhoon")} title="Typhoon OCR อ่านลายมือไทยได้ดี ต้องใช้อินเทอร์เน็ต">ลายมือ (Typhoon)</button>
      </div>
    }>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-3">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); takeFile(e.dataTransfer.files?.[0]); }}
            onClick={() => !image && fileRef.current?.click()}
            className={`relative rounded-2xl border-2 border-dashed ${image ? "border-neutral-200 bg-neutral-50" : "border-neutral-300 hover:border-[#C62828] cursor-pointer"} min-h-[220px] flex items-center justify-center overflow-hidden`}
          >
            {image ? (
              <img src={image} alt="เอกสาร" className={`object-contain ${zoom ? "max-h-none w-full" : "max-h-[320px]"}`} onClick={() => setZoom(!zoom)} />
            ) : (
              <div className="text-center text-neutral-500 text-sm p-6">
                <Upload className="mx-auto mb-2 text-[#C62828]" />
                <p className="font-bold">ลากไฟล์ภาพมาวาง / คลิกเลือกไฟล์</p>
                <p className="text-xs mt-1">หรือกด <kbd className="px-1 border rounded">Ctrl</kbd>+<kbd className="px-1 border rounded">V</kbd> เพื่อวางภาพแคปหน้าจอ</p>
              </div>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { takeFile(e.target.files?.[0]); e.target.value = ""; }} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => fileRef.current?.click()}><Upload size={14} /> เลือกภาพ</Button>
            {image && <Button kind="ghost" onClick={() => setZoom(!zoom)}><Eye size={14} /> {zoom ? "ย่อ" : "ขยาย"}</Button>}
            {image && <Button kind="ghost" onClick={() => { setImage(null); setLowLines([]); }}><ImageOff size={14} /> ลบภาพ</Button>}
            <Button kind="primary" disabled={!image || busy} onClick={readImage} className="ml-auto">
              {busy ? <Loader2 size={14} className="animate-spin" /> : <ScanText size={14} />} {busy ? "กำลังอ่าน…" : "1. อ่านข้อความจากภาพ"}
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-600">ข้อความที่อ่านได้ (แก้ไขได้ — หรือวางข้อความแชท LINE ตรงนี้)</span>
            <Button kind="ghost" onClick={async () => setText(await navigator.clipboard.readText().catch(() => text))}><Clipboard size={13} /> วาง</Button>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            placeholder={"ตัวอย่าง:\nแผ่นพื้น มอก. ลวด 5 เส้น\n3.50 ม. 20 แผ่น\n4.00 ม. 15 แผ่น\nเสาเข็ม I-22 ยาว 6 ม. 10 ต้น\nแผ่นกลวง 1.20 x 8 ม. 6 แผ่น"}
            className="w-full px-3 py-2 rounded-xl border border-neutral-300 font-mono text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-red-300"
          />
          {lowLines.length > 0 && (
            <Alert kind="warning">
              <b>บรรทัดที่ภาพไม่ชัด (ตรวจตัวเลขกับภาพให้ดี):</b>
              {"\n"}{lowLines.map((l) => `• ${l.text}  (ความมั่นใจ ${l.confidence}%)`).join("\n")}
            </Alert>
          )}
          <Button kind="success" className="w-full" onClick={toRows}><Wand2 size={14} /> 2. แปลงเป็นรายการในตาราง</Button>
        </div>
      </div>
      <div className="mt-3 space-y-2">
        {info && <Alert kind="info">{info}</Alert>}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Card>
  );
}
