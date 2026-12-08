"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type PlatformLanguage = "es" | "en";

interface LanguageContextValue {
  lang: PlatformLanguage;
  isEn: boolean;
  setLang: (lang: PlatformLanguage) => void;
  toggleLang: () => void;
  t: (es: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "es",
  isEn: false,
  setLang: () => {},
  toggleLang: () => {},
  t: (es) => es,
});

const STORAGE_KEY = "lilo_dashboard_lang";

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [lang, setLangState] = useState<PlatformLanguage>("es");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "es") {
        setLangState(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const setLang = useCallback((next: PlatformLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: PlatformLanguage = prev === "es" ? "en" : "es";
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const t = useCallback(
    (es: string, en: string) => (lang === "en" ? en : es),
    [lang]
  );

  return (
    <LanguageContext.Provider
      value={{
        lang,
        isEn: lang === "en",
        setLang,
        toggleLang,
        t,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
