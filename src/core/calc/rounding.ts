/**
 * Number formatting & price rounding (shared by client and server).
 */

/** Format a number as Thai-baht style "1,234.50" (always 2 decimals). */
export function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined || isNaN(n) || !isFinite(n)) return "0.00";
  return Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Remove binary floating-point noise by rounding to 6 decimal places.
 * Example: 0.35 * 250 * 4.4 = 385.00000000000006  ->  385
 */
export function cleanFloat(n: number): number {
  if (!isFinite(n)) return n;
  return Math.round(n * 1e6) / 1e6;
}

/**
 * "ปรับราคาสวยงาม" — round UP to the next multiple of 5 baht.
 *
 * FIX (V.7.0): the legacy version ran Math.ceil directly on raw floating-point
 * results, so an exact price such as 385.00 (stored as 385.00000000000006)
 * was pushed up to 390. We now clean float noise first; every value that
 * was already a clean number rounds exactly as before.
 */
export function roundToBeautifulPrice(num: number): number {
  if (num <= 0) return 0;
  return Math.ceil(cleanFloat(num) / 5) * 5;
}

/** Math.ceil that ignores floating-point noise (10.000000000000002 -> 10). */
export function safeCeil(n: number): number {
  return Math.ceil(cleanFloat(n));
}
