'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getBrowserSupabase } from '@/lib/supabase/browser';
import '@/components/auth/auth.css';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [linkValid, setLinkValid] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setReady(true);
      setLinkValid(false);
      return;
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      setLinkValid(Boolean(session));
      setReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || session) {
        setLinkValid(true);
        setReady(true);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setError('Authentication service is not configured.');
      return;
    }
    setSaving(true);
    const { error: updErr } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setDone(true);
    window.setTimeout(() => router.push('/overview'), 1800);
  }

  return (
    <div className="vayu-auth-shell min-h-screen flex flex-col justify-between px-6 sm:px-12 py-8">
      <Link href="/" className="vayu-auth-serif text-[22px] text-[#172E25]">
        VayuDrishti
      </Link>

      <div className="max-w-[400px] w-full mx-auto space-y-6">
        <h1 className="vayu-auth-serif text-[42px] leading-tight text-[#172E25]">
          Set new <span className="vayu-auth-italic">password</span>
        </h1>

        {!ready ? (
          <p className="text-sm text-[#565D56]">Validating recovery link…</p>
        ) : done ? (
          <p className="text-sm text-[#0B4939]">
            Password updated successfully. Redirecting to your overview…
          </p>
        ) : !linkValid ? (
          <div className="space-y-4">
            <p className="text-sm text-[#565D56]">
              This recovery link has expired or is invalid. Request a new password reset email to continue.
            </p>
            <Link href="/login" className="vayu-auth-btn inline-flex items-center gap-2">
              <span>Back to sign in</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleUpdate} className="space-y-5">
            {error && (
              <div role="alert" className="text-xs text-rose-800 border-l-2 border-rose-700 pl-3 py-1">
                {error}
              </div>
            )}
            <div>
              <label htmlFor="new-pw" className="block text-xs text-[#565D56]">New password</label>
              <input
                id="new-pw"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="vayu-auth-input"
                autoComplete="new-password"
              />
            </div>
            <div>
              <label htmlFor="confirm-pw" className="block text-xs text-[#565D56]">Confirm new password</label>
              <input
                id="confirm-pw"
                type="password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="vayu-auth-input"
                autoComplete="new-password"
              />
            </div>
            <button type="submit" disabled={saving} className="vayu-auth-btn w-full">
              {saving ? 'Updating…' : 'Update password'}
            </button>
          </form>
        )}
      </div>

      <Link href="/login" className="text-xs text-[#565D56] hover:text-[#172E25]">
        ← Back to sign in
      </Link>
    </div>
  );
}
