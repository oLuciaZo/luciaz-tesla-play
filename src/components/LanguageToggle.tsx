'use client';

import type { Locale } from '@/lib/i18n';

interface LanguageToggleProps {
  locale: Locale;
  onChange: (next: Locale) => void;
}

export function LanguageToggle({ locale, onChange }: LanguageToggleProps) {
  return (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex items-center rounded-full border border-white/10 bg-[#12141a] p-1 text-xs font-medium"
    >
      <button
        type="button"
        onClick={() => onChange('en')}
        aria-pressed={locale === 'en'}
        className={`rounded-full px-3 py-1.5 transition-colors ${
          locale === 'en'
            ? 'bg-[#3e6ae1] text-white'
            : 'text-[#9aa3b5] hover:text-white'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => onChange('th')}
        aria-pressed={locale === 'th'}
        className={`rounded-full px-3 py-1.5 transition-colors ${
          locale === 'th'
            ? 'bg-[#3e6ae1] text-white'
            : 'text-[#9aa3b5] hover:text-white'
        }`}
      >
        ไทย
      </button>
    </div>
  );
}
