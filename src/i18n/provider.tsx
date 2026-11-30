"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { messagesByLocale } from "./messages";
import {
  detectBrowserLocale,
  LOCALE_STORAGE_KEY,
  localeToBcp47,
  type Locale,
  type Messages,
} from "./types";

type MessagePath = {
  [K in keyof Messages]: {
    [P in keyof Messages[K]]: `${K & string}.${P & string}`;
  }[keyof Messages[K]];
}[keyof Messages];

type LocaleContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  messages: Messages;
  t: (path: MessagePath, vars?: Record<string, string | number>) => string;
  dateLocale: string;
};

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined);

function readPath(
  messages: Messages,
  path: MessagePath,
  vars?: Record<string, string | number>
): string {
  const [group, key] = path.split(".") as [keyof Messages, string];
  const section = messages[group] as Record<string, string>;
  let text = section?.[key] ?? path;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

function applyHtmlLang(locale: Locale) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = localeToBcp47(locale);
}

export function LocaleProvider({
  children,
  defaultLocale,
  storageKey = LOCALE_STORAGE_KEY,
}: {
  children: React.ReactNode;
  defaultLocale?: Locale;
  storageKey?: string;
}) {
  const [locale, setLocaleState] = useState<Locale>(defaultLocale ?? "zh-CN");

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = localStorage.getItem(storageKey) as Locale | null;
      if (saved === "en" || saved === "zh-CN") {
        setLocaleState(saved);
        applyHtmlLang(saved);
        return;
      }
    } catch {
      // localStorage unavailable
    }
    const detected = defaultLocale ?? detectBrowserLocale();
    setLocaleState(detected);
    applyHtmlLang(detected);
  }, [defaultLocale, storageKey]);

  useEffect(() => {
    applyHtmlLang(locale);
  }, [locale]);

  const setLocale = useCallback(
    (next: Locale) => {
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        // localStorage unavailable
      }
      setLocaleState(next);
      applyHtmlLang(next);
    },
    [storageKey]
  );

  const messages = messagesByLocale[locale];

  const t = useCallback(
    (path: MessagePath, vars?: Record<string, string | number>) =>
      readPath(messages, path, vars),
    [messages]
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      messages,
      t,
      dateLocale: localeToBcp47(locale),
    }),
    [locale, messages, setLocale, t]
  );

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

// Stable singleton so hooks that depend on `t` (e.g. boot gate effects) do not
// re-fire every render when components are mounted outside LocaleProvider.
const FALLBACK_LOCALE_VALUE: LocaleContextValue = {
  locale: "en",
  setLocale: () => {},
  messages: messagesByLocale.en,
  t: (path, vars) => readPath(messagesByLocale.en, path, vars),
  dateLocale: localeToBcp47("en"),
};

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext) ?? FALLBACK_LOCALE_VALUE;
}

export function useOptionalLocale(): LocaleContextValue | null {
  return useContext(LocaleContext) ?? null;
}

export function useT() {
  return useLocale().t;
}
