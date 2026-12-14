import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  LANGUAGE_META,
  translations,
  type Language,
  type TranslationKey,
} from '../i18n/translations';

const LANG_STORAGE_KEY = 'labkey_ui_lang';

function detectInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'vi' || saved === 'zh-TW') {
      return saved;
    }
    const nav = (navigator.language || '').toLowerCase();
    if (nav.startsWith('vi')) return 'vi';
    if (nav.startsWith('zh')) return 'zh-TW';
  } catch {
    // Ignore storage errors
  }
  return 'en';
}

interface I18nContextValue {
  lang: Language;
  locale: string;
  setLang: (lang: Language) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(detectInitialLanguage);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>): string => {
      let text = translations[lang][key] ?? translations.en[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      return text;
    },
    [lang]
  );

  return (
    <I18nContext.Provider
      value={{
        lang,
        locale: LANGUAGE_META[lang].locale,
        setLang,
        t,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
