'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, RefreshCw, Smartphone, X } from 'lucide-react';
import type { AuthUser } from '@/lib/auth-types';
import type { Dictionary } from '@/lib/i18n';

interface DeviceLoginModalProps {
  isOpen: boolean;
  configured: boolean;
  t: Dictionary;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

interface ActiveFlow {
  flowId: string;
  userCode: string;
  verificationUrl: string;
  intervalSeconds: number;
}

export function DeviceLoginModal({
  isOpen,
  configured,
  t,
  onClose,
  onAuthenticated,
}: DeviceLoginModalProps) {
  const [flow, setFlow] = useState<ActiveFlow | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [terminalState, setTerminalState] = useState<'expired' | 'denied' | 'error' | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onAuthenticatedRef = useRef(onAuthenticated);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onAuthenticatedRef.current = onAuthenticated;
    onCloseRef.current = onClose;
  });

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const startFlow = useCallback(async () => {
    clearPollTimer();
    setLoading(true);
    setTerminalState(null);
    setStatusMessage(null);
    setFlow(null);
    setQrDataUrl('');

    try {
      const res = await fetch('/api/auth/device/start', { method: 'POST' });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        flowId?: string;
        userCode?: string;
        verificationUrl?: string;
        intervalSeconds?: number;
      };

      if (!res.ok || !data.ok || !data.flowId || !data.userCode || !data.verificationUrl) {
        setTerminalState('error');
        setStatusMessage(data.error ?? t.deviceNotConfigured);
        return;
      }

      const nextFlow: ActiveFlow = {
        flowId: data.flowId,
        userCode: data.userCode,
        verificationUrl: data.verificationUrl,
        intervalSeconds: data.intervalSeconds ?? 5,
      };
      setFlow(nextFlow);

      const qrUrl = await QRCode.toDataURL(nextFlow.verificationUrl, {
        width: 300,
        margin: 2,
        color: { dark: '#08090c', light: '#ffffff' },
      });
      setQrDataUrl(qrUrl);
    } catch {
      setTerminalState('error');
      setStatusMessage('Unable to contact server.');
    } finally {
      setLoading(false);
    }
  }, [clearPollTimer, t.deviceNotConfigured]);

  useEffect(() => {
    if (!isOpen) {
      clearPollTimer();
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    if (configured) {
      startFlow();
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      clearPollTimer();
    };
  }, [isOpen, configured, startFlow, clearPollTimer]);

  // Poll loop while flow is active
  useEffect(() => {
    if (!isOpen || !flow || terminalState) return;
    let cancelled = false;

    const scheduleNext = (delaySec: number) => {
      clearPollTimer();
      pollTimerRef.current = setTimeout(async () => {
        if (cancelled) return;
        try {
          const res = await fetch('/api/auth/device/poll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ flowId: flow.flowId }),
          });
          const data = (await res.json()) as {
            status?: string;
            intervalSeconds?: number;
            user?: AuthUser;
            error?: string;
          };
          if (cancelled) return;

          if (data.status === 'authenticated' && data.user) {
            onAuthenticatedRef.current(data.user);
            onCloseRef.current();
            return;
          }
          if (data.status === 'expired') {
            setTerminalState('expired');
            setStatusMessage(t.deviceExpired);
            return;
          }
          if (data.status === 'denied') {
            setTerminalState('denied');
            setStatusMessage(t.deviceDenied);
            return;
          }
          if (!res.ok) {
            setTerminalState('error');
            setStatusMessage(data.error ?? 'Authorization error');
            return;
          }

          const nextDelay = data.intervalSeconds ?? flow.intervalSeconds;
          scheduleNext(nextDelay);
        } catch {
          if (!cancelled) {
            scheduleNext(flow.intervalSeconds + 2);
          }
        }
      }, delaySec * 1000);
    };

    scheduleNext(flow.intervalSeconds);

    return () => {
      cancelled = true;
      clearPollTimer();
    };
  }, [isOpen, flow, terminalState, clearPollTimer, t.deviceExpired, t.deviceDenied]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="device-login-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-2xl rounded-3xl border border-white/15 bg-[#12141a] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.75)] sm:p-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-[#1a1d25] text-[#9aa3b5] transition-colors hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {!configured ? (
          <div className="py-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[#1a1d25] text-[#3e6ae1]">
              <Smartphone className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 id="device-login-title" className="mt-4 text-xl font-semibold text-[#f4f6fa]">
              {t.deviceModalTitle}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#9aa3b5]">
              {t.deviceNotConfigured}
            </p>
          </div>
        ) : (
          <div className="grid items-center gap-6 sm:grid-cols-12">
            {/* Left: Steps */}
            <div className="sm:col-span-7">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-[#f4f6fa]">
                <Smartphone className="h-5 w-5 text-[#3e6ae1]" aria-hidden="true" />
                <span>{t.appName}</span>
              </div>
              <h2 id="device-login-title" className="mt-3 text-2xl font-semibold tracking-tight text-[#f4f6fa]">
                {t.deviceModalTitle}
              </h2>

              <ol className="mt-5 flex flex-col gap-3.5 text-sm text-[#9aa3b5]">
                <li className="flex items-start gap-3">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white tabular-nums">
                    1
                  </span>
                  <span className="leading-snug text-[#f4f6fa]/90">{t.deviceStep1}</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white tabular-nums">
                    2
                  </span>
                  <span className="leading-snug text-[#f4f6fa]/90">
                    {t.deviceStep2}{' '}
                    <strong className="font-mono tracking-wider text-white">
                      {flow?.userCode ?? '...'}
                    </strong>
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white tabular-nums">
                    3
                  </span>
                  <span className="leading-snug text-[#f4f6fa]/90">{t.deviceStep3}</span>
                </li>
              </ol>

              <div className="mt-5">
                {terminalState ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-xs font-medium text-rose-400">{statusMessage}</p>
                    <button
                      type="button"
                      onClick={startFlow}
                      className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#3e6ae1] px-4 text-xs font-semibold text-white hover:bg-[#527cf0]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.deviceRefreshBtn}</span>
                    </button>
                  </div>
                ) : (
                  <p className="flex items-center gap-2 text-xs text-[#9aa3b5]">
                    <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[#3e6ae1]" />
                    <span>{t.deviceWaiting}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Right: QR Card + User Code */}
            <div className="flex flex-col items-center rounded-2xl border border-white/10 bg-[#1a1d25] p-5 sm:col-span-5">
              <div className="flex h-44 w-44 items-center justify-center overflow-hidden rounded-2xl bg-white p-2.5">
                {loading || !qrDataUrl ? (
                  <div className="h-full w-full animate-pulse rounded-xl bg-slate-200" />
                ) : (
                  <img
                    src={qrDataUrl}
                    alt="QR code for google.com/device"
                    className="h-full w-full object-contain"
                  />
                )}
              </div>
              <p className="mt-3 font-mono text-xl font-bold tracking-[0.16em] text-[#f4f6fa] tabular-nums">
                {flow?.userCode ?? '--- --- ---'}
              </p>

              {flow && (
                <div className="mt-3 flex w-full flex-col gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(flow.userCode);
                        setCodeCopied(true);
                        setTimeout(() => setCodeCopied(false), 2000);
                      } catch {
                        // Ignore clipboard failures
                      }
                    }}
                    className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#12141a] px-3 text-xs font-semibold text-[#f4f6fa] hover:bg-white/10"
                  >
                    {codeCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        <span>{t.copiedCodeBtn}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.copyCodeBtn}</span>
                      </>
                    )}
                  </button>
                  <a
                    href={flow.verificationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#3e6ae1] px-3 text-xs font-semibold text-white hover:bg-[#527cf0]"
                  >
                    <span>{t.openDeviceLinkBtn}</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
