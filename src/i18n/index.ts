import { enMessages, type I18nMessages } from "./en";
import { zhMessages } from "./zh";

export type { I18nMessages };
export type Locale = "en" | "zh";
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_STORAGE_KEY = "pronunciation-vault.locale";

export const messages: Record<Locale, I18nMessages> = { en: enMessages, zh: zhMessages };
export const isLocale = (value: unknown): value is Locale => value === "en" || value === "zh";

export function readStoredLocale(): Locale {
  try {
    const stored = globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY);
    return isLocale(stored) ? stored : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

export function writeStoredLocale(locale: Locale): void {
  try {
    globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}
