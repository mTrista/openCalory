export type Locale = "en" | "zh-CN";

export const LOCALES: Locale[] = ["en", "zh-CN"];

export const LOCALE_STORAGE_KEY = "opencalory-locale";

export function localeToBcp47(locale: Locale): string {
  return locale === "zh-CN" ? "zh-CN" : "en-US";
}

export function detectBrowserLocale(): Locale {
  if (typeof navigator === "undefined") return "zh-CN";
  const languages = navigator.languages?.length
    ? navigator.languages
    : navigator.language
      ? [navigator.language]
      : [];
  for (const lang of languages) {
    const normalized = lang.toLowerCase();
    if (normalized.startsWith("zh")) return "zh-CN";
    if (normalized.startsWith("en")) return "en";
  }
  return "zh-CN";
}

export type Messages = {
  language: {
    title: string;
    subtitle: string;
    aria: string;
    en: string;
    zhCN: string;
  };
  theme: {
    title: string;
    subtitle: string;
    aria: string;
    dark: string;
    light: string;
    system: string;
  };
  nav: {
    dashboard: string;
    foodLog: string;
    trends: string;
    recipes: string;
    settings: string;
    bottomNav: string;
    primaryNav: string;
    sidebarNav: string;
    searchFood: string;
    searchFoods: string;
    openCommandPalette: string;
    barcode: string;
    aiScan: string;
    openQuickActions: string;
    logFood: string;
    commandMenu: string;
    calibrationCockpit: string;
    openBarcodeCamera: string;
    openPhotoScanner: string;
  };
  common: {
    back: string;
    backAria: string;
    today: string;
    previousDay: string;
    nextDay: string;
    jumpToToday: string;
    pickDate: string;
    close: string;
    cancel: string;
    save: string;
    delete: string;
    edit: string;
    search: string;
    loading: string;
    protein: string;
    fat: string;
    carbs: string;
    fiber: string;
    calories: string;
    macros: string;
    consumed: string;
    remaining: string;
    surplus: string;
    target: string;
    settings: string;
  };
  settings: {
    title: string;
    subtitle: string;
    sectionsAria: string;
    tabTargets: string;
    tabIntegrations: string;
    tabData: string;
    adherenceTitle: string;
    adherenceBody: string;
    privacyTitle: string;
    privacyBody: string;
  };
  dashboard: {
    dailyNutrition: string;
    nutritionTargets: string;
    sevenDay: string;
    heroViewAria: string;
    summaryAria: string;
    metricModeAria: string;
    nutritionAnalytics: string;
    habitsBalance: string;
    openMacroHistory: string;
    openLoggingTrends: string;
    noDaysLogged: string;
    logMealsToTrack: string;
    microsAria: string;
    microsWindowAria: string;
    microsFilterAria: string;
    minerals: string;
    vitamins: string;
    extended: string;
    showLess: string;
    showMore: string;
    showAllMicros: string;
    last7Days: string;
    closeContributors: string;
    all: string;
    sevenDayAvg: string;
    targetsOnTrack: string;
    noMicrosCategory: string;
    rdaProgress: string;
    topContributors: string;
    acrossTop: string;
    noContributors: string;
    noContributorsHint: string;
    dayLogged: string;
    dayPartial: string;
    dayNotLogged: string;
    viewDay: string;
    foodLoggingHeatmap: string;
    daysLoggedOf: string;
  };
  log: {
    title: string;
    subtitle: string;
  };
  trends: {
    title: string;
    subtitle: string;
    calories: string;
    macros: string;
    weighIn: string;
  };
  recipes: {
    title: string;
    subtitle: string;
    tabRecipes: string;
    tabCustomFoods: string;
    searchRecipes: string;
    searchCustomFoods: string;
    newRecipe: string;
    newCustomFood: string;
  };
  quickActions: {
    title: string;
    closeAria: string;
    aiScan: string;
    aiScanSub: string;
    barcode: string;
    barcodeSub: string;
    search: string;
    searchSub: string;
    quickAdd: string;
    quickAddSub: string;
    weight: string;
    weightSub: string;
  };
  dates: {
    todayPrefix: string;
  };
};
