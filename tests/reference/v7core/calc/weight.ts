/**
 * Logistics weight list (คำนวณระวางขนส่ง) — shared by App header & WeightCalculator.
 */
import { AppSettings, WeightItem } from "../types";
import { weightOptions } from "../data";
import { getDynamicWeightOptions } from "../catalog/productCatalog";
import { cleanFloat } from "./rounding";

export type WeightOption = ReturnType<typeof getDynamicWeightOptions>[number];

export function createWeightResolver(settings: AppSettings, dynamicOptions: WeightOption[] = getDynamicWeightOptions(settings)) {
  const getWeightPerMeter = (typeValue: string): number => {
    const dyn = dynamicOptions.find((o) => o.value === typeValue);
    if (dyn) return dyn.weight || 0;
    const opt = weightOptions.find((o) => o.value === typeValue);
    if (!opt) return 0;
    return settings.weights[opt.weightKey] || 0;
  };

  const getLabel = (typeValue: string): string => {
    const dyn = dynamicOptions.find((o) => o.value === typeValue);
    if (dyn) return dyn.label;
    const opt = weightOptions.find((o) => o.value === typeValue);
    return opt ? opt.label : "";
  };

  const isPerPiece = (typeValue: string): boolean => {
    const dyn = dynamicOptions.find((o) => o.value === typeValue);
    if (dyn) return dyn.isPerPiece;
    return typeValue.startsWith("pipe") || typeValue.startsWith("basin");
  };

  const calculateItemWeight = (item: WeightItem): number => {
    const rawWPerMeter = item.unitWeight !== undefined ? item.unitWeight : getWeightPerMeter(item.type);
    const wPerMeter = rawWPerMeter === "" ? 0 : rawWPerMeter;
    const len = isPerPiece(item.type) ? 1.0 : (item.length === "" ? 0 : item.length);
    const cnt = item.count === "" ? 0 : item.count;
    return wPerMeter * len * cnt;
  };

  /** Sum of all rows, float-noise removed (used for truck / trip counts). */
  const totalWeight = (items: WeightItem[]): number => cleanFloat(items.reduce((sum, item) => sum + calculateItemWeight(item), 0));

  return { dynamicOptions, getWeightPerMeter, getLabel, isPerPiece, calculateItemWeight, totalWeight };
}
