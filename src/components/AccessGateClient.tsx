'use client';

import { Lock } from 'lucide-react';
import { FormEvent, useState } from 'react';

interface AccessGateClientProps {
  nextPath: string;
}

/** Passcode form. On success the server sets the access cookie and the browser moves on. */
export function AccessGateClient({ nextPath }: AccessGateClientProps) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!passcode.trim() || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode, next: nextPath }),
      });
      const data = (await res.json()) as { ok: boolean; next?: string; error?: string };
      if (res.ok && data.ok) {
        window.location.assign(data.next ?? '/hub');
        return;
      }
      setError(
        res.status === 429
          ? 'ลองผิดหลายครั้งเกินไป รอ 15 นาที / Too many wrong tries. Wait 15 minutes.'
          : 'รหัสไม่ถูกต้อง / Wrong passcode.'
      );
    } catch {
      setError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ / Could not reach the server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0a0b0f] p-6 text-white">
      <form
        onSubmit={submit}
        className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-white/10 bg-[#12141a] p-8"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#3e6ae1]/15 text-[#3e6ae1]">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">Tesla Media Hub</h1>
            <p className="text-sm text-[#9aa3b5]">ใส่รหัสเพื่อเข้าใช้ / Enter the passcode</p>
          </div>
        </div>
        <label htmlFor="passcode" className="sr-only">
          Passcode
        </label>
        <input
          id="passcode"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          className="h-14 rounded-xl border border-white/10 bg-[#0a0b0f] px-4 text-xl tracking-widest outline-none focus:border-[#3e6ae1]"
          aria-invalid={error !== null}
          aria-describedby={error ? 'passcode-error' : undefined}
        />
        {error && (
          <p id="passcode-error" role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={!passcode.trim() || isSubmitting}
          className="h-14 rounded-xl bg-[#3e6ae1] text-base font-semibold disabled:opacity-50"
        >
          {isSubmitting ? '…' : 'เข้าใช้ / Enter'}
        </button>
      </form>
    </main>
  );
}
