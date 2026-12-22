import type { CopyLocale } from './siteCopy';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { translations } from './translations';

const languages = [
  { code: 'nl', label: 'NED', name: 'Nederlands' },
  { code: 'en', label: 'ENG', name: 'English' },
  { code: 'srn', label: 'SRT', name: 'Sranan Tongo' },
] as const;
type Language = CopyLocale;
const preference = 'sukufeni:language';
const LocaleContext = createContext<{ language: Language; selectLanguage: (language: Language) => void }>({
  language: 'nl', selectLanguage: () => {},
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(preference);
      return languages.find(item => item.code === saved)?.code ?? 'nl';
    } catch { return 'nl'; }
  });
  useEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem(preference, language); } catch { /* Storage is optional. */ }
  }, [language]);
  return <LocaleContext.Provider value={{ language, selectLanguage: setLanguage }}>{children}</LocaleContext.Provider>;
}

export function useLanguage() {
  return useContext(LocaleContext).language;
}

export function useT() {
  const language = useLanguage();
  return (text: string) => language === 'nl' ? text : translations[text]?.[language === 'en' ? 0 : 1] ?? text;
}

export function LanguageSelector() {
  const { language, selectLanguage } = useContext(LocaleContext);
  const t = useT();
  return <select className="language-selector" aria-label={t('Taal')} value={language}
    onChange={event => {
      const option = languages.find(item => item.code === event.target.value);
      if (option) selectLanguage(option.code);
    }}>
    {languages.map(item => <option key={item.code} value={item.code} lang={item.code} label={item.label}>{item.name}</option>)}
  </select>;
}
