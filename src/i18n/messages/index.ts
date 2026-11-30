import type { Locale, Messages } from "../types";
import { en } from "./en";
import { zhCN } from "./zh-CN";

export const messagesByLocale: Record<Locale, Messages> = {
  en,
  "zh-CN": zhCN,
};
