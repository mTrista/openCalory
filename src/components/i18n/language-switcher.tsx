"use client";

import React from "react";
import { useLocale } from "@/i18n/provider";
import type { Locale } from "@/i18n/types";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { triggerHaptic } from "@/lib/motion";

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useLocale();

  return (
    <SegmentedControl<Locale>
      role="group"
      ariaLabel={t("language.aria")}
      dataTestId="language-switcher"
      value={locale}
      onChange={(next) => {
        triggerHaptic(6);
        setLocale(next);
      }}
      className="bg-surface-sub p-1 border border-border w-full sm:w-auto"
      buttonClassName="flex-1 sm:flex-initial px-3 py-1.5 text-xs"
      options={[
        { value: "zh-CN", label: t("language.zhCN") },
        { value: "en", label: t("language.en") },
      ]}
    />
  );
}
