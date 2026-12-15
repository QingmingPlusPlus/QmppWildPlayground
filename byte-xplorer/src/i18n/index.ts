import React, { createContext, useContext, useMemo } from "react";
import {
  MESSAGES,
  SUPPORTED_LOCALES,
  type AppLocale,
  type MessageKey,
} from "./messages";

export {
  LOCALE_OPTIONS,
  MESSAGES,
  SUPPORTED_LOCALES,
  type AppLocale,
  type MessageKey,
} from "./messages";

export type TranslateFn = (
  key: MessageKey,
  vars?: Record<string, string | number>
) => string;

export function isSupportedLocale(value: unknown): value is AppLocale {
  return (
    typeof value === "string" &&
    (SUPPORTED_LOCALES as readonly string[]).includes(value)
  );
}

/**
 * Matches a prioritized list of BCP 47 locale candidates against supported
 * app locales ("en", "zh-CN", "zh-TW"), defaulting to "en" if none match.
 */
export function resolveSystemLocale(candidates: readonly string[]): AppLocale {
  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    const tag = raw.trim().toLowerCase().replace(/_/g, "-");
    if (!tag) continue;

    if (tag === "en" || tag.startsWith("en-")) {
      return "en";
    }

    if (tag === "zh" || tag.startsWith("zh-")) {
      const parts = tag.split("-");
      if (
        parts.includes("hant") ||
        parts.includes("tw") ||
        parts.includes("hk") ||
        parts.includes("mo") ||
        parts.includes("cht")
      ) {
        return "zh-TW";
      }
      return "zh-CN";
    }
  }
  return "en";
}

export function detectSystemLocale(): AppLocale {
  if (typeof navigator === "undefined") {
    return "en";
  }
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : [];
  return resolveSystemLocale(candidates);
}

export function translate(
  locale: AppLocale,
  key: MessageKey,
  vars?: Record<string, string | number>
): string {
  const dict = MESSAGES[locale] ?? MESSAGES.en;
  const template = dict[key] ?? MESSAGES.en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    vars[k] !== undefined ? String(vars[k]) : ""
  );
}

interface I18nContextValue {
  locale: AppLocale;
  t: TranslateFn;
}

export const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  t: (key, vars) => translate("en", key, vars),
});

interface I18nProviderProps {
  locale: AppLocale;
  children: React.ReactNode;
}

export function I18nProvider({ locale, children }: I18nProviderProps) {
  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      t: (key, vars) => translate(locale, key, vars),
    }),
    [locale]
  );

  return React.createElement(I18nContext.Provider, { value }, children);
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
