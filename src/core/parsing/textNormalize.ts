/**
 * Low-level text helpers for reading Thai construction orders.
 */

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";

/** Thai digits → Arabic, unify "x" separators, remove thousand separators. */
export function normalizeOrderText(raw: string): string {
  let s = String(raw ?? "");
  s = s.replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)));
  s = s.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0));
  s = s.replace(/[×✕✖＊]/g, "x");
  s = s.replace(/\u0E4D\u0E32/g, "\u0E33"); // OCR writes "ํา" (2 chars) instead of "ำ": สําเร็จ → สำเร็จ
  // Common OCR letter/digit mix-ups, only when touching digits: "2O" → "20", "O.35" → "0.35", "1l0" → "110"
  s = s.replace(/(?<=\d)[Oo](?![A-Za-z])/g, "0");
  s = s.replace(/(?<![A-Za-z\d])[Oo](?=[.,]\d)/g, "0");
  s = s.replace(/(?<=\d)[lI|](?=\d)/g, "1");
  s = s.replace(/(?<=\d)\s*[%*]\s*(?=\d)/g, " x "); // OCR reads "x" as "%" : 1.20 % 8.00 → 1.20 x 8.00
  s = s.replace(/(\d),(\d{3})(?!\d)/g, "$1$2"); // 1,200 → 1200
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

/** All numbers in a string, as written (keeps "3.50" form) and as values. */
export function extractNumbers(text: string): { raw: string; value: number }[] {
  const out: { raw: string; value: number }[] = [];
  const re = /\d+(?:\.\d+)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalizeOrderText(text)))) out.push({ raw: m[0], value: parseFloat(m[0]) });
  return out;
}

/** true when `value` is written in `text` (3.5 matches "3.50", "350 ซม." or "350cm"). */
export function numberAppearsIn(text: string, value: number, opts: { allowCm?: boolean } = {}): boolean {
  const nums = extractNumbers(text).map((n) => n.value);
  const eq = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  if (nums.some((n) => eq(n, value))) return true;
  if (opts.allowCm && nums.some((n) => eq(n / 100, value))) return true;
  return false;
}
