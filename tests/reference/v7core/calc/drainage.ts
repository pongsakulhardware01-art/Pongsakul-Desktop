/**
 * ท่อระบายน้ำ คสล. / บ่อพัก — price & weight key lookup (priced per piece).
 */
import { Prices, Weights } from "../types";

export const PIPE_SIZES = ["030", "040", "050", "060", "080", "100", "120", "150"] as const;
export const BASIN_SIZES = ["030", "040", "050", "060", "080", "100", "120"] as const;

export type PipeStandard = "no_tis" | "t3" | "t2";

/** Normalise "0.30" / "030" / "30" → "030". */
export function toSizeCode(size: string): string {
  return size.replace(".", "");
}

export function pipeKeys(sizeCode: string, std: PipeStandard) {
  const priceKey = `pipe${sizeCode}${std === "no_tis" ? "NoTIS" : std === "t3" ? "T3" : "T2"}Price`;
  const weightKey = `pipe${sizeCode}${std === "no_tis" ? "" : std === "t3" ? "T3" : "T2"}Weight`;
  return { priceKey, weightKey };
}

export function basinKeys(sizeCode: string) {
  return { priceKey: `basin${sizeCode}Price`, weightKey: `basin${sizeCode}Weight` };
}

/** Price & weight of one piece; unknown keys resolve to 0 (legacy behaviour). */
export function getDrainageUnit(model: string, std: PipeStandard, prices: Prices, weights: Weights) {
  const isPipe = model.startsWith("pipe");
  const sizeCode = model.replace(isPipe ? "pipe" : "basin", "");
  const keys = isPipe ? pipeKeys(sizeCode, std) : basinKeys(sizeCode);
  return {
    pricePerPiece: ((prices as any)[keys.priceKey] as number) || 0,
    weightPerPiece: ((weights as any)[keys.weightKey] as number) || 0,
    ...keys,
  };
}
