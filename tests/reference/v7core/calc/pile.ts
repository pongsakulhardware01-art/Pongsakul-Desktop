/**
 * เสาเข็ม / เสารั้ว — rate (บาท/ม.) and weight (กก./ม.) lookup.
 * Used by the single pile calculator AND the AI batch table, so both screens
 * always read exactly the same price key.
 */
import { Prices, Weights } from "../types";

export const I_PILE_MODELS = ["i18", "i22", "i26", "i30", "i35", "i40"] as const;
export const S_PILE_MODELS = ["s18", "s22", "s26", "s30", "s35", "s40"] as const;
export const PILE_MODELS = ["i15", ...I_PILE_MODELS, ...S_PILE_MODELS, "hex", "fence3", "fence4"] as const;

/** Models that come in single (ท่อนเดียว) and joint (ท่อนต่อ) versions. */
export function isJointSupportedModel(model: string): boolean {
  return (I_PILE_MODELS as readonly string[]).includes(model) || (S_PILE_MODELS as readonly string[]).includes(model);
}

/** Models that come in มอก. / ไม่มอก. versions (I-18 … I-40). */
export function hasTisOption(model: string): boolean {
  return (I_PILE_MODELS as readonly string[]).includes(model);
}

/** Rule used everywhere: piles ≥ 8 m that support joints are sold as ท่อนต่อ. */
export const AUTO_JOINT_MIN_LENGTH_M = 8;

export interface PileRate {
  ratePerMeter: number;
  weightPerMeter: number;
  priceKey?: keyof Prices;
}

/**
 * @param isTis   true = มอก. (only meaningful for I-18…I-30; I-35/I-40 are มอก. only)
 * @param isJoint true = ท่อนต่อ (only meaningful for I/S piles)
 */
export function getPileRate(model: string, isTis: boolean, isJoint: boolean, prices: Prices, weights: Weights): PileRate {
  const p = prices;
  const w = weights;
  const pick = (key: keyof Prices, weightPerMeter: number): PileRate => ({ ratePerMeter: p[key], weightPerMeter, priceKey: key });

  switch (model) {
    case "i15": return pick("i15Price", w.i15);
    case "hex": return pick("hexPilePrice", w.hex);
    case "fence3": return pick("fence3Price", w.fence3);
    case "fence4": return pick("fence4Price", w.fence4);
    case "i18":
      return pick(isJoint ? (isTis ? "i18TISJointPrice" : "i18JointPrice") : (isTis ? "i18TISPrice" : "i18NoTISPrice"),
        isTis ? w.i18_tis : w.i18_no_tis);
    case "i22":
      return pick(isJoint ? (isTis ? "i22TISJointPrice" : "i22JointPrice") : (isTis ? "i22TISPrice" : "i22NoTISPrice"),
        isTis ? w.i22_tis : w.i22_no_tis);
    case "i26":
      return pick(isJoint ? (isTis ? "i26TISJointPrice" : "i26NoTISJointPrice") : (isTis ? "i26TISPrice" : "i26NoTISPrice"),
        isTis ? w.i26_tis : w.i26_no_tis);
    case "i30":
      return pick(isJoint ? (isTis ? "i30TISJointPrice" : "i30NoTISJointPrice") : (isTis ? "i30TISPrice" : "i30NoTISPrice"),
        isTis ? w.i30_tis : w.i30_no_tis);
    case "i35": return pick(isJoint ? "i35TISJointPrice" : "i35TISPrice", w.i35);
    case "i40": return pick(isJoint ? "i40TISJointPrice" : "i40TISPrice", w.i40);
    case "s18": return pick(isJoint ? "s18JointPrice" : "s18Price", w.s18);
    case "s22": return pick(isJoint ? "s22JointPrice" : "s22Price", w.s22);
    case "s26": return pick(isJoint ? "s26JointPrice" : "s26Price", w.s26);
    case "s30": return pick(isJoint ? "s30JointPrice" : "s30Price", w.s30);
    case "s35": return pick(isJoint ? "s35JointPrice" : "s35Price", w.s35);
    case "s40": return pick(isJoint ? "s40JointPrice" : "s40Price", w.s40);
    default: return { ratePerMeter: 0, weightPerMeter: 0 };
  }
}
