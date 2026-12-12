'use client';

import Link from 'next/link';
import { ArrowRight, Maximize2, QrCode, ShieldCheck, Tv } from 'lucide-react';
import { LanguageToggle } from '@/components/LanguageToggle';
import { useLocale } from '@/hooks/useLocale';
import { buildTeslaFullscreenRedirectUrl } from '@/lib/youtube';

interface EntryGateClientProps {
  configuredPublicUrl?: string;
}

export function EntryGateClient({ configuredPublicUrl }: EntryGateClientProps) {
  const { locale, t, setLocale } = useLocale();

  const handleStartFullscreen = () => {
    const trimmed = configuredPublicUrl?.trim();
    const isPlaceholder = !trimmed || trimmed === 'https://hub.yourdomain.com';
    const baseOrigin = isPlaceholder ? window.location.origin : trimmed;
    window.location.href = buildTeslaFullscreenRedirectUrl(baseOrigin);
  };

  return (
    <main className="relative flex min-h-dvh flex-col justify-between overflow-hidden bg-[#08090c] px-5 py-6 sm:px-8 sm:py-8">
      {/* Subtle ambient depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(62,106,225,0.16),transparent_70%)]"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-4xl items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#12141a] text-[#3e6ae1]">
            <Tv className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="block text-sm font-semibold tracking-tight text-[#f4f6fa]">
              {t.appName}
            </span>
            <span className="block text-xs text-[#9aa3b5]">{t.tagline}</span>
          </div>
        </div>
        <LanguageToggle locale={locale} onChange={setLocale} />
      </header>

      <section className="relative z-10 mx-auto my-auto flex w-full max-w-2xl flex-col items-center py-10 text-center">
        <h1 className="max-w-xl text-balance text-3xl font-semibold tracking-tight text-[#f4f6fa] sm:text-5xl">
          {t.gateTitle}
        </h1>
        <p className="mt-4 max-w-lg text-pretty text-base leading-relaxed text-[#9aa3b5] sm:text-lg">
          {t.gateSubtitle}
        </p>

        <div className="mt-8 w-full max-w-md">
          <button
            type="button"
            onClick={handleStartFullscreen}
            className="group flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-[#3e6ae1] px-7 py-4 text-lg font-semibold text-white shadow-[0_12px_32px_rgba(62,106,225,0.32)] transition-all hover:bg-[#527cf0] active:scale-[0.99]"
          >
            <Maximize2 className="h-6 w-6 shrink-0" aria-hidden="true" />
            <span>{t.startFullscreenBtn}</span>
            <ArrowRight
              className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="mt-10 w-full rounded-2xl border border-white/10 bg-[#12141a]/90 p-5 text-left sm:p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#f4f6fa]">
            <ShieldCheck className="h-4 w-4 text-[#3e6ae1]" aria-hidden="true" />
            <span>{t.gateNoteTitle}</span>
          </div>
          <ol className="mt-4 grid gap-3 text-sm text-[#9aa3b5] sm:grid-cols-3 sm:gap-4">
            <li className="rounded-xl border border-white/[0.06] bg-[#1a1d25]/60 p-3.5">
              <span className="mb-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#3e6ae1]/20 text-xs font-semibold text-[#7da2ff] tabular-nums">
                1
              </span>
              <p className="leading-snug text-[#f4f6fa]/90">{t.gateStep1}</p>
            </li>
            <li className="rounded-xl border border-white/[0.06] bg-[#1a1d25]/60 p-3.5">
              <span className="mb-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#3e6ae1]/20 text-xs font-semibold text-[#7da2ff] tabular-nums">
                2
              </span>
              <p className="leading-snug text-[#f4f6fa]/90">{t.gateStep2}</p>
            </li>
            <li className="rounded-xl border border-white/[0.06] bg-[#1a1d25]/60 p-3.5">
              <span className="mb-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#3e6ae1]/20 text-xs font-semibold text-[#7da2ff] tabular-nums">
                3
              </span>
              <p className="leading-snug text-[#f4f6fa]/90">{t.gateStep3}</p>
            </li>
          </ol>
        </div>
      </section>

      <footer className="relative z-10 mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-4 border-t border-white/[0.07] pt-4 text-xs text-[#9aa3b5]">
        <Link
          href="/hub"
          className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-[#9aa3b5] transition-colors hover:bg-white/5 hover:text-white"
        >
          <span>{t.gateDirectPreview}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <Link
          href="/remote"
          className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-[#9aa3b5] transition-colors hover:bg-white/5 hover:text-white"
        >
          <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.remoteTitle}</span>
        </Link>
      </footer>
    </main>
  );
}
