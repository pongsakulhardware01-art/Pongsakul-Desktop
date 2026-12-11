/**
 * Functions provided by the desktop shell (electron/preload.ts).
 * In a normal browser (tests / preview) `window.pk` is undefined.
 */
export interface OcrLine { text: string; confidence: number }
export interface OcrResult { text: string; lines: OcrLine[]; engine: "tesseract" | "typhoon"; ms: number; model?: string }
export interface AppInfo { version: string; device: string; userData: string; platform: string }

export interface PkBridge {
  ocrTesseract(png: Uint8Array): Promise<OcrResult>;
  ocrTyphoon(dataUrl: string): Promise<OcrResult>;
  getSecret(name: string): Promise<string>;
  setSecret(name: string, value: string): Promise<void>;
  appInfo(): Promise<AppInfo>;
  saveTextFile(suggestedName: string, content: string): Promise<string | null>;
  openTextFile(): Promise<{ name: string; content: string } | null>;
}

declare global {
  interface Window { pk?: PkBridge }
}

export const bridge = (): PkBridge | undefined => (typeof window !== "undefined" ? window.pk : undefined);
