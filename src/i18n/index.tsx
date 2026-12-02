import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { enUS, ru as ruLocale } from 'date-fns/locale';
import { fromISODate } from '../domain/dates';
import { en, type Strings } from './en';
import { ru } from './ru';

export type Lang = 'en' | 'ru';
const dictionaries: Record<Lang, Strings> = { en, ru };
const locales = { en: enUS, ru: ruLocale };
const KEY = 'timedrive.lang';

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'ru') return saved;
  } catch {
    /* private mode */
  }
  return 'en';
}

interface I18n {
  lang: Lang;
  t: Strings;
  setLang: (l: Lang) => void;
  fmt: (day: string, pattern: string) => string;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    // The page title, and the name iOS suggests when adding to the Home Screen.
    const name = dictionaries[lang].appName;
    document.title = name;
    document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', name);
  }, [lang]);
  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {
      /* private mode */
    }
  };
  const fmt = (day: string, pattern: string) => format(fromISODate(day), pattern, { locale: locales[lang] });
  return <Ctx.Provider value={{ lang, t: dictionaries[lang], setLang, fmt }}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('useI18n outside I18nProvider');
  return v;
}
