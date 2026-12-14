import React from 'react';
import { Globe } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { LANGUAGE_META, type Language } from '../i18n/translations';

const LANGUAGES: Language[] = ['en', 'vi', 'zh-TW'];

export const LanguageSwitcher: React.FC = () => {
  const { lang, setLang } = useI18n();

  return (
    <div
      className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-[11px]"
      role="group"
      aria-label="Language switcher"
    >
      <Globe className="mx-1.5 h-3.5 w-3.5 text-zinc-400" />
      {LANGUAGES.map((code) => {
        const active = lang === code;
        return (
          <button
            key={code}
            type="button"
            title={LANGUAGE_META[code].nativeName}
            onClick={() => setLang(code)}
            className={`rounded-md px-2 py-1 font-medium transition ${
              active
                ? 'bg-white text-zinc-900 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-800'
            }`}
          >
            {LANGUAGE_META[code].shortLabel}
          </button>
        );
      })}
    </div>
  );
};
