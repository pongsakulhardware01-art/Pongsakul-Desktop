/**
 * Typhoon OCR (SCB 10X) — Thai-specialised OCR, reads handwriting.
 * Free API key: https://playground.opentyphoon.ai  (limit ~20 images / minute)
 * The model ONLY transcribes text; the program's fixed rules turn text into rows.
 */
import type { OcrResult } from "../../src/bridge";

const ENDPOINT = "https://api.opentyphoon.ai/v1/chat/completions";
const MODELS = ["typhoon-ocr", "typhoon-ocr-preview"];

const PROMPT =
  "Transcribe ALL text in this image exactly as written, in Thai and English. " +
  "Keep every line on its own line, in the same order. Copy every number exactly as shown — do not calculate, round, convert or correct anything. " +
  "If the image contains a table, output it as a markdown table. Output only the transcription.";

function extractText(content: unknown): string {
  const s = String(content ?? "").trim();
  // Some Typhoon versions answer {"natural_text": "..."}
  if (s.startsWith("{")) {
    try {
      const j = JSON.parse(s);
      if (typeof j.natural_text === "string") return j.natural_text;
    } catch { /* plain text */ }
  }
  return s.replace(/^```(?:markdown|md|text)?\s*/i, "").replace(/\s*```$/, "");
}

export async function ocrWithTyphoon(dataUrl: string, apiKey: string): Promise<OcrResult> {
  if (!apiKey) throw new Error("ยังไม่ได้ใส่ Typhoon API Key — ไปที่ ตั้งค่าโปรแกรม › การอ่านภาพ");
  const t0 = Date.now();
  let lastError = "";
  for (const model of MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, { type: "image_url", image_url: { url: dataUrl } }] }],
          max_tokens: 8192,
          temperature: 0.1,
          top_p: 0.6,
          repetition_penalty: 1.2,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const body: any = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) throw Object.assign(new Error("Typhoon API Key ไม่ถูกต้อง — ตรวจสอบใน ตั้งค่าโปรแกรม"), { fatal: true });
      if (res.status === 429) throw Object.assign(new Error("ใช้ Typhoon เกินโควตาฟรี (ประมาณ 20 ภาพ/นาที) — รอสักครู่หรือใช้โหมดออฟไลน์"), { fatal: true });
      if (!res.ok) {
        lastError = body?.error?.message || `HTTP ${res.status}`;
        if (res.status === 404 || /model/i.test(lastError)) continue; // try next model name
        throw new Error(`Typhoon ตอบกลับผิดพลาด: ${lastError}`);
      }
      const text = extractText(body?.choices?.[0]?.message?.content);
      if (!text) throw new Error("Typhoon ไม่พบข้อความในภาพ");
      return { text, lines: text.split("\n").map((t) => ({ text: t, confidence: 100 })), engine: "typhoon", ms: Date.now() - t0, model };
    } catch (e: any) {
      clearTimeout(timer);
      if (e?.fatal) throw e;
      if (e?.name === "AbortError") throw new Error("Typhoon ใช้เวลานานเกิน 60 วินาที — ลองใหม่หรือใช้โหมดออฟไลน์");
      if (/fetch failed|ENOTFOUND|ECONN/i.test(String(e?.message))) throw new Error("เชื่อมต่อ Typhoon ไม่ได้ (ไม่มีอินเทอร์เน็ต?) — ใช้โหมดออฟไลน์แทนได้");
      throw e;
    }
  }
  throw new Error(`ไม่พบโมเดล Typhoon OCR ที่ใช้ได้ (${lastError})`);
}
