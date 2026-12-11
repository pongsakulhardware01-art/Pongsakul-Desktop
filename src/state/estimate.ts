/**
 * The current estimate (ใบประมาณราคา) — shared by all screens, kept on this
 * computer so it survives closing the program.
 */
import { useEffect, useState } from "react";
import type { EstimateRow } from "../core/types";

const ROWS_KEY = "pk_estimate_rows";
const ROUND_KEY = "pk_round_prices";
type Listener = () => void;

let rows: EstimateRow[] = (() => { try { return JSON.parse(localStorage.getItem(ROWS_KEY) || "[]"); } catch { return []; } })();
let round: boolean = localStorage.getItem(ROUND_KEY) === "true";
const listeners = new Set<Listener>();
const notify = () => { localStorage.setItem(ROWS_KEY, JSON.stringify(rows)); localStorage.setItem(ROUND_KEY, String(round)); listeners.forEach((l) => l()); };

export const newRowId = () => Math.random().toString(36).slice(2, 9);

export const estimateActions = {
  add(newRows: EstimateRow[]) { rows = [...rows, ...newRows]; notify(); },
  update(id: string, patch: Partial<EstimateRow>) { rows = rows.map((r) => (r.id === id ? { ...r, ...patch } : r)); notify(); },
  remove(id: string) { rows = rows.filter((r) => r.id !== id); notify(); },
  clear() { rows = []; notify(); },
  confirm(id: string) { rows = rows.map((r) => (r.id === id && r.review ? { ...r, review: { ...r.review, needsReview: false } } : r)); notify(); },
  setRound(v: boolean) { round = v; notify(); },
};

function useStore<T>(get: () => T): T {
  const [, force] = useState(0);
  useEffect(() => { const l = () => force((x) => x + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return get();
}

export const useEstimateRows = () => useStore(() => rows);
export const useRoundPrices = () => useStore(() => round);
