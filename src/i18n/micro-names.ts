import type { Messages } from "./types";

type MicroKey = keyof Messages["micros"];

const MICRO_KEYS = new Set<string>([
  "sodiumMg",
  "potassiumMg",
  "calciumMg",
  "ironMg",
  "magnesiumMg",
  "zincMg",
  "vitaminAMcg",
  "vitaminCMg",
  "vitaminDMcg",
  "vitaminB6Mg",
  "vitaminB12Mcg",
  "folateMcg",
  "sugarG",
  "addedSugarG",
  "saturatedFatG",
  "cholesterolMg",
  "caffeineMg",
  "alcoholG",
]);

export function isMicroNameKey(key: string): key is MicroKey {
  return MICRO_KEYS.has(key);
}

export function translateMicroName(
  t: (path: `micros.${MicroKey}`, vars?: Record<string, string | number>) => string,
  key: string,
  fallback: string
): string {
  if (!isMicroNameKey(key)) return fallback;
  return t(`micros.${key}`);
}
