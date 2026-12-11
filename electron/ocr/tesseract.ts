/**
 * Offline OCR (Tesseract, Thai + English). Runs in the main process with the
 * language files shipped inside the installer (resources/tessdata) —
 * works with no internet and nothing leaves the computer.
 */
import path from "node:path";
import fs from "node:fs";
import { app } from "electron";
import { createWorker, type Worker } from "tesseract.js";
import type { OcrResult } from "../../src/bridge";

let workerPromise: Promise<Worker> | null = null;

export function tessdataDir(): string {
  const candidates = [
    path.join((process as any).resourcesPath || "", "tessdata"),
    path.join(app.getAppPath(), "resources", "tessdata"),
    path.join(process.cwd(), "resources", "tessdata"),
  ];
  const found = candidates.find((p) => fs.existsSync(path.join(p, "tha.traineddata.gz")) || fs.existsSync(path.join(p, "tha.traineddata")));
  if (!found) throw new Error("ไม่พบไฟล์ภาษาไทยสำหรับอ่านภาพ (tessdata) — ติดตั้งโปรแกรมใหม่ หรือรัน npm install อีกครั้ง");
  return found;
}

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const dir = tessdataDir();
      const gz = fs.existsSync(path.join(dir, "tha.traineddata.gz"));
      // Thai model only: it already reads digits and I/S, and tha+eng misreads "มอก." as "wan."
      const worker = await createWorker("tha", 1, {
        langPath: dir,
        gzip: gz,
        cachePath: path.join(app.getPath("userData"), "ocr-cache"),
      });
      await worker.setParameters({
        preserve_interword_spaces: "1",
        tessedit_pageseg_mode: "4" as any, // one column of text lines: keeps each table row on one line
      });
      return worker;
    })().catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
}

/** Start loading the language files in the background (first read is then fast). */
export function warmUpTesseract(): void {
  getWorker().catch(() => undefined);
}

export async function ocrWithTesseract(png: Uint8Array): Promise<OcrResult> {
  const t0 = Date.now();
  const worker = await getWorker();
  const { data } = await worker.recognize(Buffer.from(png), {}, { text: true, blocks: true } as any);
  const lines: { text: string; confidence: number }[] = [];
  for (const b of (data as any).blocks || []) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        const text = String(l.text || "").trim();
        if (text) lines.push({ text, confidence: Math.round(l.confidence ?? 0) });
      }
    }
  }
  const text = lines.length ? lines.map((l) => l.text).join("\n") : String(data.text || "");
  return { text, lines, engine: "tesseract", ms: Date.now() - t0 };
}
