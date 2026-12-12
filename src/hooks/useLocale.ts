'use client';

import { useCallback, useEffect, useState } from 'react';
import { DICTIONARIES, type Dictionary, type Locale } from '@/lib/i18n';

const STORAGE_KEY = 'tesla_hub_lang';

export function useLocale(): {
  locale: Locale;
  t: Dictionary;
  setLocale: (next: Locale) => void;
} {
  const [locale, setLocaleState] = useState<Locale>('en');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'th') {
        setLocaleState(saved);
      }
    } catch {
      // Ignore storage failures in restricted browser modes
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures
    }
  }, []);

  return {
    locale,
    t: DICTIONARIES[locale],
    setLocale,
  };
}
