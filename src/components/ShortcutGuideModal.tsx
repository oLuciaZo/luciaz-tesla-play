'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Share2, X } from 'lucide-react';
import type { Dictionary } from '@/lib/i18n';

interface ShortcutGuideModalProps {
  isOpen: boolean;
  roomCode: string;
  t: Dictionary;
  onClose: () => void;
}

export function ShortcutGuideModal({
  isOpen,
  roomCode,
  t,
  onClose,
}: ShortcutGuideModalProps) {
  const [copied, setCopied] = useState(false);
  const [apiUrl, setApiUrl] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && roomCode) {
      setApiUrl(`${window.location.origin}/api/room/${roomCode}/send`);
    }
  }, [roomCode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopyApiUrl = async () => {
    if (!apiUrl) return;
    try {
      await navigator.clipboard.writeText(apiUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcut-guide-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/15 bg-[#12141a] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.75)] sm:rounded-3xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#1a1d25] text-[#9aa3b5] hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2.5 pr-10">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#1a1d25] text-[#3e6ae1]">
            <Share2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="shortcut-guide-title" className="text-lg font-semibold text-[#f4f6fa]">
              {t.shortcutModalTitle}
            </h2>
          </div>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-[#9aa3b5]">{t.shortcutModalSubtitle}</p>

        {/* Copyable Room API URL */}
        <div className="mt-4 rounded-2xl border border-white/10 bg-[#08090c] p-3.5">
          <span className="block text-[11px] font-medium text-[#9aa3b5]">
            {t.shortcutApiUrlLabel}
          </span>
          <div className="mt-1.5 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate font-mono text-xs text-[#f4f6fa]">
              {apiUrl}
            </code>
            <button
              type="button"
              onClick={handleCopyApiUrl}
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#3e6ae1] px-3 text-xs font-semibold text-white hover:bg-[#527cf0]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.copiedCodeBtn}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.copyCodeBtn}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* 4 Steps */}
        <ol className="mt-4 flex flex-col gap-2.5 text-xs text-[#f4f6fa]/90">
          {[t.shortcutStep1, t.shortcutStep2, t.shortcutStep3, t.shortcutStep4].map(
            (stepText, index) => (
              <li
                key={index}
                className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-[#1a1d25]/70 p-3"
              >
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#3e6ae1]/20 text-[11px] font-semibold text-[#7da2ff] tabular-nums">
                  {index + 1}
                </span>
                <span className="leading-relaxed">{stepText}</span>
              </li>
            )
          )}
        </ol>

        <p className="mt-3 text-[11px] leading-relaxed text-[#9aa3b5]">{t.shortcutTipNote}</p>

        <div className="mt-4">
          <a
            href="shortcuts://create-shortcut"
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#3e6ae1] px-4 text-sm font-semibold text-white hover:bg-[#527cf0]"
          >
            <span>{t.shortcutOpenAppBtn}</span>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
}
