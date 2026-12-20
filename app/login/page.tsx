'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { DEMO_OFFICER_ACCOUNT, DEMO_RESIDENT_ACCOUNT } from '@/lib/demo/constants';
import '@/components/auth/auth.css';

type AuthMode = 'signin' | 'signup' | 'forgot';

export default function LoginPage() {
  const router = useRouter();
  const {
    user,
    displayName,
    role,
    isDemoSession,
    signIn,
    signUp,
    requestPasswordReset,
    signInDemo,
    signOut,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [demoExpanded, setDemoExpanded] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState<'resident' | 'officer' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setMessage(null);
  }

  async function handleCopy(label: string, val: string) {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(label);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // clipboard blocked
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (mode === 'forgot') {
      setSubmitting(true);
      const res = await requestPasswordReset(email.trim());
      setSubmitting(false);
      if (res.error) setError(res.error);
      else setMessage('If an account exists for this email, a password reset link has been sent.');
      return;
    }

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      const res = await signUp(email.trim(), password, fullName.trim());
      setSubmitting(false);
      if (res.error) {
        setError(res.error);
      } else {
        setMessage('Account created. Check your inbox to verify your email, then sign in.');
        setMode('signin');
      }
      return;
    }

    setSubmitting(true);
    const res = await signIn(email.trim(), password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
    } else {
      router.push('/overview');
    }
  }

  async function handleDemoLogin(target: 'resident' | 'officer') {
    const acct = target === 'officer' ? DEMO_OFFICER_ACCOUNT : DEMO_RESIDENT_ACCOUNT;
    setError(null);
    setDemoBusy(target);
    const res = await signInDemo(acct.email, acct.password);
    setDemoBusy(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    router.push('/overview');
  }

  return (
    <div className="vayu-auth-shell min-h-screen w-full relative overflow-hidden flex flex-col lg:flex-row">
      {/* Right-side illustrated plume landscape (full-bleed right 60% on desktop, compact banner on mobile) */}
      <div className="hidden lg:block absolute inset-0 pointer-events-none select-none" aria-hidden="true">
        <img
          src="/auth/login-landscape.jpg"
          alt=""
          className="w-full h-full object-cover object-right"
        />
        {/* Subtle atmospheric mist drift over upper-right plume only */}
        <div
          className="vayu-auth-mist absolute right-[6%] top-[12%] w-[38%] h-[36%] rounded-full blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(248,239,228,0.45) 0%, rgba(239,166,117,0.16) 45%, transparent 72%)',
          }}
        />
      </div>

      {/* Left 40% Editorial Column */}
      <div className="relative z-10 w-full lg:w-[46%] min-h-screen flex flex-col justify-between px-6 sm:px-12 lg:pl-[8.5%] lg:pr-8 py-8">
        {/* Top-left minimal wordmark */}
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-[#0B4939] self-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4939] rounded"
        >
          <svg className="w-7 h-5 text-[#0B4939]" viewBox="0 0 36 22" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
            <path d="M2 7c5-4 10-4 15 0s10 4 15-1" />
            <path d="M5 13c5-3.5 9-3.5 14 0s8 3.5 13-1" />
            <path d="M9 18.5c4-2 7-2 11 0" opacity="0.72" />
          </svg>
          <span className="vayu-auth-serif text-[23px] leading-none text-[#172E25]">VayuDrishti</span>
        </Link>

        {/* Compact illustration strip on mobile */}
        <div className="lg:hidden my-6 rounded-2xl overflow-hidden border border-[#E6DACB] h-40">
          <img
            src="/auth/login-landscape.jpg"
            alt="Misty forest landscape rising from chimneys"
            className="w-full h-full object-cover object-right"
          />
        </div>

        {/* Borderless Centered Form */}
        <div className="vayu-auth-enter w-full max-w-[400px] my-auto py-8">
          {user ? (
            <div className="space-y-6">
              <div>
                <h1 className="vayu-auth-serif text-[44px] sm:text-[50px] leading-[1.02] text-[#172E25]">
                  Account <span className="vayu-auth-italic">active</span>
                </h1>
                <p className="text-[15px] text-[#565D56] mt-2">
                  Signed in as <strong>{displayName}</strong> ({role}
                  {isDemoSession ? ' · Isolated Demo' : ''}).
                </p>
              </div>
              <div className="flex flex-col gap-3 max-w-[280px]">
                <button
                  type="button"
                  onClick={() => router.push('/overview')}
                  className="vayu-auth-btn inline-flex items-center justify-center gap-3"
                >
                  <span>Open overview</span>
                  <span className="vayu-auth-arrow" aria-hidden="true">→</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    router.refresh();
                  }}
                  className="text-left text-sm text-[#565D56] hover:text-[#172E25] underline py-1 self-start"
                >
                  {isDemoSession ? 'Exit demo session' : 'Sign out'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <h1 className="vayu-auth-serif text-[46px] sm:text-[54px] leading-[1.02] text-[#172E25]">
                  {mode === 'signin' && (
                    <>
                      Welcome <span className="vayu-auth-italic">back</span>
                    </>
                  )}
                  {mode === 'signup' && (
                    <>
                      Create <span className="vayu-auth-italic">account</span>
                    </>
                  )}
                  {mode === 'forgot' && (
                    <>
                      Reset <span className="vayu-auth-italic">password</span>
                    </>
                  )}
                </h1>
                <p className="text-[15px] text-[#565D56] mt-2">
                  {mode === 'signin' && 'Sign in to track your reports.'}
                  {mode === 'signup' && 'Register as a resident to file and follow concerns.'}
                  {mode === 'forgot' && 'We will send a password recovery link to your email.'}
                </p>
              </div>

              {error && (
                <div role="alert" className="text-xs text-rose-800 border-l-2 border-rose-700 pl-3 py-1">
                  {error}
                </div>
              )}

              {message && (
                <div role="status" className="text-xs text-[#0B4939] border-l-2 border-[#0B4939] pl-3 py-1">
                  {message}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-5">
                {mode === 'signup' && (
                  <div>
                    <label htmlFor="auth-fullname" className="block text-xs text-[#565D56]">
                      Full name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="vayu-auth-input"
                      autoComplete="name"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs text-[#565D56]">
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="vayu-auth-input"
                    autoComplete="email"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <label htmlFor="auth-password" className="block text-xs text-[#565D56]">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="vayu-auth-input pr-10"
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-0 top-1/2 -translate-y-1/2 p-1 text-[#565D56] hover:text-[#172E25]"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.6} viewBox="0 0 24 24" aria-hidden="true">
                          {showPassword ? (
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A9.8 9.8 0 0112 5c4.8 0 8.8 3 10 7a10.4 10.4 0 01-2.5 4.2M6.2 6.2A10.6 10.6 0 002 12c1.2 4 5.2 7 10 7 1.4 0 2.7-.3 3.9-.8" />
                          ) : (
                            <>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" />
                              <circle cx="12" cy="12" r="3" />
                            </>
                          )}
                        </svg>
                      </button>
                    </div>
                  </div>
                )}

                {mode === 'signup' && (
                  <>
                    <div>
                      <label htmlFor="auth-confirm" className="block text-xs text-[#565D56]">
                        Confirm password
                      </label>
                      <input
                        id="auth-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="vayu-auth-input"
                        autoComplete="new-password"
                      />
                    </div>
                    <p className="text-[11px] text-[#565D56]">
                      Minimum 8 characters. Public registrations create <strong>Resident</strong> accounts only.
                    </p>
                  </>
                )}

                {mode === 'signin' && (
                  <div className="flex justify-end -mt-2">
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs text-[#565D56] hover:text-[#0B4939] transition-colors"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="vayu-auth-btn w-full flex items-center justify-center relative cursor-pointer"
                >
                  <span>
                    {submitting
                      ? 'Please wait…'
                      : mode === 'signin'
                      ? 'Sign in'
                      : mode === 'signup'
                      ? 'Create account'
                      : 'Send reset link'}
                  </span>
                  <span className="vayu-auth-arrow absolute right-5" aria-hidden="true">→</span>
                </button>
              </form>

              {/* Mode toggle */}
              <div className="text-center text-xs text-[#565D56] pt-1">
                {mode === 'signin' ? (
                  <>
                    New here?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="text-[#172E25] underline hover:text-[#0B4939] font-medium"
                    >
                      Create account
                    </button>
                  </>
                ) : (
                  <>
                    Already registered?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signin')}
                      className="text-[#172E25] underline hover:text-[#0B4939] font-medium"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>

              {/* Subtle expandable isolated demo accounts */}
              <div className="pt-3 border-t border-[#DED4C6]">
                <button
                  type="button"
                  onClick={() => setDemoExpanded((v) => !v)}
                  aria-expanded={demoExpanded}
                  className="w-full text-center text-xs text-[#565D56] hover:text-[#0B4939] transition-colors"
                >
                  Explore demo accounts {demoExpanded ? '▴' : '▾'}
                </button>

                {demoExpanded && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {[
                      {
                        key: 'resident' as const,
                        title: 'Resident Demo',
                        desc: 'Report concerns and track responses.',
                        acct: DEMO_RESIDENT_ACCOUNT,
                      },
                      {
                        key: 'officer' as const,
                        title: 'Officer Demo',
                        desc: 'Review incidents and manage corrective actions.',
                        acct: DEMO_OFFICER_ACCOUNT,
                      },
                    ].map(({ key, title, desc, acct }) => (
                      <div key={key} className="pt-2.5 border-t border-[#D8CEC0] flex flex-col gap-2">
                        <div>
                          <div className="font-semibold text-[#172E25]">{title}</div>
                          <div className="text-[11px] text-[#565D56]">{desc}</div>
                        </div>
                        <div className="text-[10.5px] font-mono text-[#565D56] space-y-0.5 break-all">
                          <div>{acct.email}</div>
                          <div className="flex items-center justify-between gap-1">
                            <span>{acct.password}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(key, `${acct.email}\n${acct.password}`)}
                              className="underline text-[#0B4939] font-sans shrink-0"
                            >
                              {copiedKey === key ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={demoBusy !== null}
                          onClick={() => handleDemoLogin(key)}
                          className="text-left text-xs font-semibold text-[#0B4939] hover:underline disabled:opacity-50"
                        >
                          {demoBusy === key ? 'Signing in…' : 'Try demo →'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom-left Back to home */}
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs text-[#565D56] hover:text-[#172E25] self-start transition-colors"
        >
          <span aria-hidden="true">←</span>
          <span>Back to home</span>
        </Link>
      </div>
    </div>
  );
}
