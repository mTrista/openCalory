"use client";

import React from "react";
import { useTheme, Theme } from "./theme-provider";
import { useT } from "@/i18n/provider";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { triggerHaptic } from "@/lib/motion";
import { Moon, Sun, Laptop } from "lucide-react";

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  const t = useT();

  return (
    <SegmentedControl<Theme>
      role="group"
      ariaLabel={t("theme.aria")}
      dataTestId="theme-switcher"
      value={theme}
      onChange={(next) => {
        triggerHaptic(6);
        setTheme(next);
      }}
      className="bg-surface-sub p-1 border border-border w-full sm:w-auto"
      buttonClassName="flex-1 sm:flex-initial px-3 py-1.5 text-xs"
      options={[
        { value: "dark", label: t("theme.dark"), icon: Moon },
        { value: "light", label: t("theme.light"), icon: Sun },
        { value: "system", label: t("theme.system"), icon: Laptop },
      ]}
    />
  );
}
