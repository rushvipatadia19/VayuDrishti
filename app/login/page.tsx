'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { isOfficerApplicationIntent, postLoginDestination, OFFICER_APPLICATION_PATH, OFFICER_APPLICATION_SIGNUP, OFFICER_APPLICATION_LOGIN } from '@/lib/officerOnboarding';
import '@/components/auth/auth.css';

type AuthMode = 'signin' | 'signup' | 'forgot';
type LoginPortal = 'resident' | 'officer' | 'admin';

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F8EFE4] text-[#172E25] grid place-items-center" role="status">Loading sign in…</div>}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const applicationIntent = isOfficerApplicationIntent(params.get('next'));
  const requestedSignup = params.get('mode') === 'signup';
  const {
    user,
    displayName,
    role,
    authState,
    loading,
    authError,
    refreshRole,
    isDemoSession,
    signIn,
    signUp,
    requestPasswordReset,
    signInDemoRole,
    signOut,
  } = useAuth();

  const [portal, setPortal] = useState<LoginPortal>(applicationIntent ? 'officer' : 'resident');
  const [mode, setMode] = useState<AuthMode>(applicationIntent && requestedSignup ? 'signup' : 'signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState<'resident' | 'officer' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const applying = applicationIntent && portal === 'officer';
  const canRegister = portal === 'resident' || applying;

  React.useEffect(() => {
    if (applicationIntent) {
      setPortal('officer');
      setMode(requestedSignup ? 'signup' : 'signin');
    }
  }, [applicationIntent, requestedSignup]);

  React.useEffect(() => {
    if (applicationIntent && user && !isDemoSession && !loading && !submitting && authState === 'verified') {
      router.replace(role === 'admin' ? '/admin' : OFFICER_APPLICATION_PATH);
    }
  }, [applicationIntent, user, isDemoSession, loading, submitting, authState, role, router]);

  function switchPortal(next: LoginPortal) {
    setPortal(next);
    setError(null);
    setMessage(null);
    if (applicationIntent && next !== 'officer') {
      // Choosing another role explicitly exits officer application intent.
      router.replace('/login');
    }
    if ((next === 'admin' || (next === 'officer' && !applicationIntent)) && mode === 'signup') {
      setMode('signin');
    }
  }

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setMessage(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading || submitting) return;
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
      if (!canRegister) {
        setError('Only resident accounts can self-register. Apply as an officer or contact an administrator.');
        return;
      }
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
      const res = await signUp(email.trim(), password, fullName.trim(), applying ? OFFICER_APPLICATION_LOGIN : undefined);
      setSubmitting(false);
      if (res.error) {
        setError(res.error);
      } else {
        setMessage(
          applying
            ? 'Account created. Check your inbox to verify your email, then sign in to finish your officer application.'
            : 'Account created. Check your inbox to verify your email, then sign in.'
        );
        setMode('signin');
      }
      return;
    }

    setSubmitting(true);
    const res = await signIn(email.trim(), password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (!res.role) {
      setError('Unable to verify your account role. Please try again.');
      return;
    }
    const destination = postLoginDestination(res.role, portal, applying);
    if (!destination) {
      await signOut();
      setError('This account does not have administrator access.');
      return;
    }
    router.replace(destination);
  }

  async function handleDemoLogin(target: 'resident' | 'officer') {
    setError(null);
    setDemoBusy(target);
    const res = await signInDemoRole(target);
    setDemoBusy(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    router.push('/overview');
  }

  return (
    <div className="vayu-auth-shell min-h-screen w-full relative overflow-hidden flex flex-col lg:flex-row">
      {/* Right-side illustrated plume landscape */}
      <div className="hidden lg:block absolute inset-0 pointer-events-none select-none" aria-hidden="true">
        <img
          src="/auth/login-landscape.jpg"
          alt=""
          className="w-full h-full object-cover object-right"
        />
        <div
          className="absolute inset-y-0 left-0 w-[44%]"
          style={{
            background: 'linear-gradient(to right, #f8efe4 78%, rgba(248,239,228,0) 100%)',
          }}
        />
        <div
          className="vayu-auth-mist absolute right-[6%] top-[12%] w-[38%] h-[36%] rounded-full blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(248,239,228,0.45) 0%, rgba(239,166,117,0.16) 45%, transparent 72%)',
          }}
        />
      </div>

      {/* Left Editorial Column */}
      <div className="relative z-10 w-full lg:w-[40%] lg:max-w-[520px] min-h-screen flex flex-col justify-between px-6 sm:px-10 lg:pl-[7%] lg:pr-8 py-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-[#0B4939] self-start min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4939] rounded"
        >
          <svg className="w-7 h-5 text-[#0B4939]" viewBox="0 0 36 22" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
            <path d="M2 7c5-4 10-4 15 0s10 4 15-1" />
            <path d="M5 13c5-3.5 9-3.5 14 0s8 3.5 13-1" />
            <path d="M9 18.5c4-2 7-2 11 0" opacity="0.72" />
          </svg>
          <span className="vayu-auth-serif text-[24px] leading-none text-[#172E25]">VayuDrishti</span>
        </Link>

        {/* Compact illustration strip on mobile */}
        <div className="lg:hidden my-4 rounded-xl overflow-hidden border border-[#E6DACB] h-40">
          <img
            src="/auth/login-landscape.jpg"
            alt="Misty forest landscape rising from chimneys"
            className="w-full h-full object-cover object-right"
          />
        </div>

        {/* Borderless Centered Form */}
        <div className="vayu-auth-enter w-full max-w-[400px] my-auto py-6">
          {user ? (
            <div className="space-y-6">
              <div>
                <h1 className="vayu-auth-serif text-[40px] sm:text-[46px] leading-[1.05] text-[#172E25]">
                  Account active
                </h1>
                <p className="text-[15px] text-[#565D56] mt-2">
                  Signed in as <strong>{displayName}</strong> ({role}
                  {isDemoSession ? ', sample mode' : ''}).
                </p>
              </div>
              {authState === 'error' && (
                <div role="alert" className="text-sm text-rose-800">{authError || 'Could not verify account role.'}</div>
              )}
              <div className="flex flex-col gap-3 max-w-[280px]">
                <button
                  type="button"
                  disabled={loading || authState !== 'verified'}
                  onClick={() => router.push(role === 'admin' ? '/admin' : applicationIntent && !isDemoSession ? OFFICER_APPLICATION_PATH : '/overview')}
                  className="vayu-auth-btn inline-flex items-center justify-center min-h-[44px]"
                >
                  {role === 'admin' ? 'Open admin portal' : applicationIntent && !isDemoSession ? 'Continue officer application' : 'Open overview'}
                </button>
                {role === 'resident' && !isDemoSession && authState === 'verified' && !applicationIntent && (
                  <Link href={OFFICER_APPLICATION_PATH} className="text-sm font-medium underline min-h-[44px]">Apply as officer</Link>
                )}
                {authState === 'error' && (
                  <button type="button" onClick={() => void refreshRole()} className="text-sm underline min-h-[44px]">Retry role verification</button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    router.refresh();
                  }}
                  className="text-left text-sm text-[#565D56] hover:text-[#172E25] underline min-h-[44px] self-start"
                >
                  {isDemoSession ? 'Exit demo session' : 'Sign out'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Visible Resident / Officer Switch */}
              <div
                role="tablist"
                aria-label="Sign-in portal"
                className="inline-flex w-full rounded-full border border-[#D8CEC0] bg-white/60 p-1"
              >
                {(['resident', 'officer', 'admin'] as const).map((tab) => {
                  const active = portal === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => switchPortal(tab)}
                      disabled={submitting}
                      className={`flex-1 min-h-[44px] rounded-full text-sm font-medium capitalize transition-colors ${
                        active
                          ? 'bg-[#0B4939] text-[#F8EFE4]'
                          : 'text-[#3F4840] hover:text-[#172E25]'
                      }`}
                    >
                      {tab}
                    </button>
                  );
                })}
              </div>

              <div>
                <h1 className="vayu-auth-serif text-[38px] sm:text-[44px] leading-[1.06] text-[#172E25]">
                  {mode === 'signin'
                    ? portal === 'officer'
                      ? applying ? 'Continue officer application' : 'Officer sign in'
                      : portal === 'admin'
                        ? 'Administrator sign in'
                        : 'Welcome back'
                    : mode === 'signup'
                      ? applying ? 'Create applicant account' : 'Create account'
                      : 'Reset password'}
                </h1>
                <p className="text-[15px] text-[#565D56] mt-2">
                  {mode === 'signin'
                    ? portal === 'officer'
                      ? applying ? 'Sign in with your existing account to submit or track your application.' : 'Sign in with an existing account. If you are not yet verified, you can apply.'
                      : portal === 'admin'
                        ? 'Sign in with an administrator account provisioned by the project owner.'
                        : 'Sign in to track your reports.'
                    : mode === 'signup'
                      ? applying ? 'Create an account, confirm your email and submit your department details. Officer access is granted only after admin approval.' : 'Register as a resident to file and follow reports.'
                      : 'We will send a password recovery link to your email.'}
                </p>
              </div>

              {error && (
                <div role="alert" className="text-sm text-rose-800 border-l-2 border-rose-700 pl-3 py-1">
                  {error}
                </div>
              )}

              {message && (
                <div role="status" className="text-sm text-[#0B4939] border-l-2 border-[#0B4939] pl-3 py-1">
                  {message}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && canRegister && (
                  <div>
                    <label htmlFor="auth-fullname" className="block text-sm text-[#565D56]">
                      Full name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="vayu-auth-input min-h-[44px]"
                      autoComplete="name"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-sm text-[#565D56]">
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="vayu-auth-input min-h-[44px]"
                    autoComplete="email"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <label htmlFor="auth-password" className="block text-sm text-[#565D56]">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="vayu-auth-input min-h-[44px] pr-11"
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#565D56] hover:text-[#172E25]"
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

                {mode === 'signup' && canRegister && (
                  <>
                    <div>
                      <label htmlFor="auth-confirm" className="block text-sm text-[#565D56]">
                        Confirm password
                      </label>
                      <input
                        id="auth-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="vayu-auth-input min-h-[44px]"
                        autoComplete="new-password"
                      />
                    </div>
                    <p className="text-[13px] text-[#565D56]">
                      Minimum 8 characters. {applying ? 'You will have resident permissions until approval.' : 'Public registrations create Resident accounts only.'}
                    </p>
                  </>
                )}

                {mode === 'signin' && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-sm text-[#565D56] hover:text-[#0B4939] min-h-[44px] px-1 transition-colors"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || loading}
                  className="vayu-auth-btn w-full min-h-[44px] flex items-center justify-center cursor-pointer"
                >
                  {submitting || loading
                    ? 'Please wait…'
                    : mode === 'signin'
                      ? portal === 'officer'
                        ? applying ? 'Sign in and continue' : 'Sign in as officer'
                        : portal === 'admin'
                          ? 'Sign in as admin'
                          : 'Sign in'
                      : mode === 'signup'
                        ? applying ? 'Create applicant account' : 'Create account'
                        : 'Send reset link'}
                </button>
              </form>

              {/* Mode toggle (no public sign-up in Officer mode) */}
              {canRegister ? (
                <div className="text-center text-sm text-[#565D56]">
                  {mode === 'signin' ? (
                    <>
                      New here?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('signup')}
                        className="text-[#172E25] underline hover:text-[#0B4939] font-medium min-h-[44px] px-1"
                      >
                        {applying ? 'Create applicant account' : 'Create account'}
                      </button>
                    </>
                  ) : (
                    <>
                      Already registered?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('signin')}
                        className="text-[#172E25] underline hover:text-[#0B4939] font-medium min-h-[44px] px-1"
                      >
                        Sign in
                      </button>
                    </>
                  )}
                </div>
              ) : portal === 'officer' ? (
                <p className="text-center text-sm text-[#565D56]">
                  Officer access is granted by an administrator.{' '}
                  <Link href={OFFICER_APPLICATION_SIGNUP} className="text-[#172E25] underline hover:text-[#0B4939] font-medium min-h-[44px] px-1">
                    Apply as officer
                  </Link>
                  {' · '}<Link href={OFFICER_APPLICATION_LOGIN} className="underline font-medium">Continue existing application</Link>
                </p>
              ) : (
                <p className="text-center text-sm text-[#565D56]">
                  No public admin signup. Administrator accounts are provisioned by the project owner.
                </p>
              )}

              {/* Two visible passwordless demo buttons (no credentials printed on screen) */}
              <div className="pt-4 border-t border-[#DED4C6] space-y-2.5">
                <p className="text-[13px] text-[#565D56] text-center">
                  Explore with sample accounts
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={demoBusy !== null}
                    onClick={() => handleDemoLogin('resident')}
                    className="min-h-[44px] px-4 rounded-full border border-[#0B4939] text-sm font-medium text-[#0B4939] hover:bg-[#0B4939]/5 disabled:opacity-50 transition"
                  >
                    {demoBusy === 'resident' ? 'Opening…' : 'Try resident demo'}
                  </button>
                  <button
                    type="button"
                    disabled={demoBusy !== null}
                    onClick={() => handleDemoLogin('officer')}
                    className="min-h-[44px] px-4 rounded-full border border-[#0B4939] text-sm font-medium text-[#0B4939] hover:bg-[#0B4939]/5 disabled:opacity-50 transition"
                  >
                    {demoBusy === 'officer' ? 'Opening…' : 'Try officer demo'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom-left Back to home */}
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-[#565D56] hover:text-[#172E25] self-start min-h-[44px] transition-colors"
        >
          <span>Back to home</span>
        </Link>
      </div>
    </div>
  );
}
