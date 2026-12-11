/**
 * Registry of standard model codes used by the batch table / AI scanner.
 * One place to validate what the AI (or a user) is allowed to put in a row.
 */
import { BatchCategory, CustomProduct } from "../types";
import { PILE_MODELS } from "../calc/pile";
import { PIPE_SIZES, BASIN_SIZES } from "../calc/drainage";

export const SLAB_MODELS = ["normal", "m.o.c"] as const;
export const HOLLOW_CORE_MODELS = ["hc"] as const;
export const FENCE_MODELS = ["fence3", "fence4"] as const;
export const PIPE_MODELS = PIPE_SIZES.map((s) => `pipe${s}`);
export const BASIN_MODELS = BASIN_SIZES.map((s) => `basin${s}`);
export const HC_WIDTHS = [0.35, 0.6, 1.2] as const;

export const MODELS_BY_CATEGORY: Record<Exclude<BatchCategory, "custom">, readonly string[]> = {
  slab: SLAB_MODELS,
  pile: PILE_MODELS,
  fence: FENCE_MODELS,
  hollow_core: HOLLOW_CORE_MODELS,
  drainage: [...PIPE_MODELS, ...BASIN_MODELS],
};

/** Category a standard model belongs to (pile wins for fence posts — legacy UI groups them). */
export function categoryOfModel(model: string): Exclude<BatchCategory, "custom"> | null {
  if ((SLAB_MODELS as readonly string[]).includes(model)) return "slab";
  if ((HOLLOW_CORE_MODELS as readonly string[]).includes(model)) return "hollow_core";
  if ((PILE_MODELS as readonly string[]).includes(model)) return "pile";
  if (PIPE_MODELS.includes(model) || BASIN_MODELS.includes(model)) return "drainage";
  return null;
}

export function isValidModel(category: BatchCategory, model: string, customProducts: CustomProduct[] = []): boolean {
  if (category === "custom") return customProducts.some((cp) => cp.id === model);
  if (customProducts.some((cp) => cp.id === model)) return true; // custom product placed in a standard group
  return MODELS_BY_CATEGORY[category]?.includes(model) ?? false;
}

export function getProductClassTh(category: string): string {
  switch (category) {
    case "slab": return "แผ่นพื้นสำเร็จรูป";
    case "pile": return "เสาเข็มคอนกรีต / เสารั้ว";
    case "hollow_core": return "แผ่นรูกลวง (Hollow Core)";
    case "drainage": return "ท่อระบายน้ำ / บ่อพัก";
    case "custom": return "⭐ สินค้ากำหนดเอง";
    default: return "สินค้าพงษ์สกุล";
  }
}

const STANDARD_MODEL_LABELS: Record<string, string> = {
  i15: "เสาเข็มไอ I-15", i18: "เสาเข็มไอ I-18", i22: "เสาเข็มไอ I-22", i26: "เสาเข็มไอ I-26",
  i30: "เสาเข็มไอ I-30", i35: "เสาเข็มไอ I-35", i40: "เสาเข็มไอ I-40",
  s18: "สี่เหลี่ยมตัน S-18", s22: "สี่เหลี่ยมตัน S-22", s26: "สี่เหลี่ยมตัน S-26",
  s30: "สี่เหลี่ยมตัน S-30", s35: "สี่เหลี่ยมตัน S-35", s40: "สี่เหลี่ยมตัน S-40",
  hex: "หกเหลี่ยมกลวง", fence3: "เสารั้วลวดหนาม 3\"", fence4: "เสารั้วลวดหนาม 4\"",
  pipe: "ท่อระบายน้ำ คสล.", basin: "บ่อพัก คสล.",
  pipe030: "ท่อระบายน้ำ Ø 0.30 ม.", pipe040: "ท่อระบายน้ำ Ø 0.40 ม.", pipe050: "ท่อระบายน้ำ Ø 0.50 ม.",
  pipe060: "ท่อระบายน้ำ Ø 0.60 ม.", pipe080: "ท่อระบายน้ำ Ø 0.80 ม.", pipe100: "ท่อระบายน้ำ Ø 1.00 ม.",
  pipe120: "ท่อระบายน้ำ Ø 1.20 ม.", pipe150: "ท่อระบายน้ำ Ø 1.50 ม.",
  basin030: "บ่อพักท่อ Ø 0.30 ม.", basin040: "บ่อพักท่อ Ø 0.40 ม.", basin050: "บ่อพักท่อ Ø 0.50 ม.",
  basin060: "บ่อพักท่อ Ø 0.60 ม.", basin080: "บ่อพักท่อ Ø 0.80 ม.", basin100: "บ่อพักท่อ Ø 1.00 ม.",
  basin120: "บ่อพักท่อ Ø 1.20 ม.",
};

export function getModelLabelTh(category: string, model: string, customProducts: CustomProduct[] = []): string {
  const cp = customProducts.find((p) => p.id === model);
  if (cp) return `⭐ ${cp.name} ${cp.subLabel ? `(${cp.subLabel})` : ""}`;
  if (category === "slab") return model === "m.o.c" ? "รุ่นมาตรฐาน มอก." : "รุ่นสามัญธรรมดา";
  if (category === "hollow_core") return "รูกลวง Hollow Core";
  return STANDARD_MODEL_LABELS[model] ?? model;
}

/** Text list given to the AI so it only answers with codes we can price. */
export function describeModelsForAi(): string {
  return [
    "slab: normal (แผ่นพื้นธรรมดา), m.o.c (แผ่นพื้น มอก.)",
    "pile: i15 i18 i22 i26 i30 i35 i40 (เสาเข็มไอ I-xx), s18 s22 s26 s30 s35 s40 (เสาเข็มสี่เหลี่ยมตัน S-xx / สี่เหลี่ยม xx ซม.), hex (เสาเข็มหกเหลี่ยม), fence3 fence4 (เสารั้ว 3\"/4\")",
    "hollow_core: hc (แผ่นพื้นกลวง/Hollow core) with hcWidth 0.35 | 0.60 | 1.20",
    `drainage: ${PIPE_MODELS.join(" ")} (ท่อ คสล. Ø0.30–1.50 ม.), ${BASIN_MODELS.join(" ")} (บ่อพัก)`,
  ].join("\n");
}
