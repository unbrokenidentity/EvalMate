import { useCallback, useSyncExternalStore } from 'react';
import { ruMessages } from './ru';
import { esMessages } from './es';

export type AppLanguage = 'en' | 'ru' | 'es';

export const LANGUAGES: ReadonlyArray<{
  id: AppLanguage;
  label: string;
  nativeLabel: string;
}> = [
  { id: 'en', label: 'English', nativeLabel: 'English' },
  { id: 'ru', label: 'Russian', nativeLabel: 'Русский' },
  { id: 'es', label: 'Spanish', nativeLabel: 'Español' },
];

const STORAGE_KEY = 'evalmate-lang';

const DICTIONARIES: Record<Exclude<AppLanguage, 'en'>, Record<string, string>> = {
  ru: ruMessages,
  es: esMessages,
};

function detectInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'en' || stored === 'ru' || stored === 'es') return stored;
    const nav = window.navigator.language.toLowerCase();
    if (nav.startsWith('ru')) return 'ru';
    if (nav.startsWith('es')) return 'es';
  } catch {
    // ignore storage errors
  }
  return 'en';
}

let currentLang: AppLanguage = detectInitialLanguage();
if (typeof document !== 'undefined') {
  document.documentElement.lang = currentLang;
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): AppLanguage {
  return currentLang;
}

export function getLanguage(): AppLanguage {
  return currentLang;
}

export function setLanguage(next: AppLanguage): void {
  if (currentLang === next) return;
  currentLang = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    document.documentElement.lang = next;
  }
  for (const listener of listeners) {
    listener();
  }
}

function formatMessage(
  template: string,
  vars?: Record<string, string | number>
): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match
  );
}

export function translate(
  lang: AppLanguage,
  text: string,
  vars?: Record<string, string | number>
): string {
  const localized = lang === 'en' ? text : (DICTIONARIES[lang][text] ?? text);
  return formatMessage(localized, vars);
}

export function tr(text: string, vars?: Record<string, string | number>): string {
  return translate(currentLang, text, vars);
}

export function useI18n() {
  const lang = useSyncExternalStore(subscribe, getSnapshot, () => 'en' as AppLanguage);

  const t = useCallback(
    (text: string, vars?: Record<string, string | number>) => translate(lang, text, vars),
    [lang]
  );

  return { lang, setLang: setLanguage, t };
}