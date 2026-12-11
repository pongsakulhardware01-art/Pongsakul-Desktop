/**
 * Default configuration — identical to the rules of the old program (V.6.4 / V.7.0).
 * Every value here can be changed later in the back office (ราคากลาง & แค็ตตาล็อก › ตั้งค่า).
 */
import type { AppConfig } from "./types";

export const APP_VERSION = "1.0.0";
export const SCHEMA_VERSION = 1;

export const DEFAULT_CONFIG: AppConfig = {
  schemaVersion: SCHEMA_VERSION,
  vatPercent: 7,
  slabWidthM: 0.35,
  wireAdjust: {
    normal: { "4": 0, "5": 10, "6": 20, "7": 35, "8": 55, "5_mm_5": 55 },
    moc: { "4": 0, "5": 15, "6": 30, "7": 50, "8": 75, "5_mm_5": 75 },
  },
  autoWire: [
    { maxLen: 3.0, wire: "4" },
    { maxLen: 4.0, wire: "5" },
    { maxLen: null, wire: "7" },
  ],
  loadCapacityTable: {
    "2.00": [600, 0, 0, 0, 0],
    "3.00": [500, 600, 670, 770, 0],
    "3.40": [300, 500, 560, 630, 0],
    "3.75": [0, 360, 400, 480, 0],
    "3.80": [0, 300, 380, 470, 0],
    "4.00": [0, 280, 300, 400, 0],
    "4.20": [0, 250, 290, 300, 0],
    "4.40": [0, 0, 260, 290, 300],
    "4.50": [0, 0, 250, 260, 290],
    "4.80": [0, 0, 0, 250, 270],
    "4.90": [0, 0, 0, 220, 250],
    "5.00": [0, 0, 0, 200, 250],
  },
  hcWidths: [0.35, 0.6, 1.2],
  autoJointMinLengthM: 8,
  defaultSupplierId: "pongsakul_main",
  adminPinHash: "",
};

export const WIRE_LABELS: Record<string, string> = {
  auto: "อัตโนมัติตามความยาว",
  "4": "ลวด 4 เส้น",
  "5": "ลวด 5 เส้น",
  "6": "ลวด 6 เส้น",
  "7": "ลวด 7 เส้น",
  "8": "ลวด 8 เส้น",
  "5_mm_5": "ลวด 5 มม.",
};

export const GROUP_LABELS: Record<string, string> = {
  slab: "แผ่นพื้นสำเร็จรูป",
  hollow_core: "แผ่นพื้น Hollow Core",
  pile: "เสาเข็ม",
  fence: "เสารั้ว",
  drainage: "ท่อ / บ่อพัก คสล.",
  other: "สินค้าอื่น / สั่งทำ",
};

export const PRICE_UNIT_LABELS: Record<string, string> = {
  sqm_slab: "บ./ตร.ม. (แผ่นพื้น + ค่าลวด)",
  sqm: "บ./ตร.ม.",
  m: "บ./ม.",
  piece: "บ./ชิ้น",
};

export const WEIGHT_UNIT_LABELS: Record<string, string> = {
  kg_per_m: "กก./ม.",
  kg_per_sqm: "กก./ตร.ม.",
  kg_per_piece: "กก./ชิ้น",
};
