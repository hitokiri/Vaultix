import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setFormatLocale } from "./format";
import { EN_STRINGS } from "./strings.en";

export type Language = "es" | "en";

const LANG_KEY = "vaultix.lang";

function detectLanguage(): Language {
  const saved = typeof localStorage !== "undefined" ? localStorage.getItem(LANG_KEY) : null;
  if (saved === "es" || saved === "en") return saved;
  return navigator.language?.toLowerCase().startsWith("es") ? "es" : "en";
}

interface I18nValue {
  lang: Language;
  setLanguage: (language: Language) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Language>(detectLanguage);

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
    document.documentElement.lang = lang;
    setFormatLocale(lang);
  }, [lang]);

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      setLanguage: setLang,
      t: (key, params) => {
        let text = lang === "en" ? EN_STRINGS[key] ?? key : key;
        if (params) {
          for (const [name, replacement] of Object.entries(params)) {
            text = text.replace(new RegExp(`\\{${name}\\}`, "g"), String(replacement));
          }
        }
        return text;
      },
    }),
    [lang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used within I18nProvider");
  return context;
}