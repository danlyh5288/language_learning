import { messages, readStoredLocale, writeStoredLocale } from "../i18n";
import type { AppSliceCreator, LocaleSlice } from "./types";

export const createLocaleSlice: AppSliceCreator<LocaleSlice> = (set) => {
  const initialLocale = readStoredLocale();
  return {
    locale: initialLocale,
    i18n: messages[initialLocale],
    setLocale: (next) => {
      writeStoredLocale(next);
      set({ locale: next, i18n: messages[next] });
    },
  };
};
