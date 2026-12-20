'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function LoginPage() {
  const router = useRouter();
  const {
    signIn,
    signUp,
    signInAsDemo,
    role,
    isDemoSession,
    user,
    authState,
    demoLoginEnabled,
    signOut,
  } = useAuth();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);

    if (isSignUp) {
      const res = await signUp(email, password);
      if (res.error) {
        setError(res.error);
      } else {
        setMessage('Registration successful! Please check your email to verify your account, then sign in.');
        setIsSignUp(false);
      }
    } else {
      const res = await signIn(email, password);
      if (res.error) {
        setError(res.error);
      } else {
        router.push('/overview');
      }
    }
    setSubmitting(false);
  }

  return (
    <div className="min-h-[82vh] flex items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md p-8 border-[#D5E1DA] shadow-sm bg-white rounded-[24px]">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#103C32] text-[#B0EFD1] mb-3 font-serif font-bold text-xl">
            व
          </div>
          <h1 className="text-2xl font-serif font-semibold text-[#103C32]">
            {user ? 'Account Settings' : isSignUp ? 'Create Resident Account' : 'Sign in to VayuDrishti'}
          </h1>
          <p className="text-sm text-[#5B7066] mt-1">
            {user
              ? `Signed in as ${user.email || 'Authenticated User'}`
              : 'Environmental Incident Reporting & Compliance Portal'}
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {error}
          </div>
        )}

        {message && (
          <div role="status" className="mb-4 p-3 rounded-xl bg-[#E3F4EB] border border-[#BBDCCB] text-[#103C32] text-xs">
            {message}
          </div>
        )}

        {user ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#F6F8F5] border border-[#DCE7DF]">
              <div className="text-[11px] text-[#5B7066] uppercase tracking-wider font-semibold">
                {isDemoSession
                  ? 'Local Demo Role (Dev Only)'
                  : authState === 'verified'
                  ? 'Verified Server Role'
                  : 'Verifying role…'}
              </div>
              <div className="text-base font-semibold text-[#103C32] mt-1 capitalize">{role}</div>
              <div className="text-xs text-[#5B7066] mt-1">
                {role === 'officer'
                  ? 'Authorized to review the case queue, run screening analysis, assign tasks, and record corrective actions.'
                  : role === 'admin'
                  ? 'Administrator access across incidents, monitoring, and compliance references.'
                  : 'Resident access: report concerns, view air quality baselines, and track your own reports.'}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <Button
                type="button"
                className="w-full bg-[#103C32] hover:bg-[#0c2f27] text-white rounded-full"
                onClick={() => router.push('/overview')}
              >
                Go to Overview →
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="w-full text-rose-700 hover:bg-rose-50 border border-[#DCE7DF] rounded-full"
                onClick={async () => {
                  await signOut();
                  router.refresh();
                }}
              >
                Sign Out
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-[#103C32] mb-1">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.in"
                className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:ring-2 focus:ring-[#103C32]/20 focus:border-[#103C32] focus:outline-none text-stone-900"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label htmlFor="login-password" className="block text-xs font-medium text-[#103C32]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-xs text-[#5B7066] hover:text-[#103C32]"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:ring-2 focus:ring-[#103C32]/20 focus:border-[#103C32] focus:outline-none text-stone-900"
              />
            </div>

            {isSignUp && (
              <p className="text-xs text-[#5B7066]">
                New accounts default to <strong>Resident</strong>. Officer roles are granted exclusively by an administrator.
              </p>
            )}

            <Button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#103C32] hover:bg-[#0c2f27] text-white rounded-full py-2.5 font-semibold"
            >
              {submitting ? 'Authenticating...' : isSignUp ? 'Register Resident Account' : 'Sign In'}
            </Button>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(!isSignUp);
                  setError(null);
                  setMessage(null);
                }}
                className="text-xs text-[#087C68] font-medium hover:underline"
              >
                {isSignUp ? 'Already registered? Sign in' : "Don't have an account? Register"}
              </button>
            </div>
          </form>
        )}

        {!user && demoLoginEnabled && (
          <div className="mt-6 pt-6 border-t border-[#E9EFEA] space-y-2.5">
            <div className="text-xs font-semibold text-[#5B7066] uppercase tracking-wider text-center">
              Quick Demo Access
            </div>
            <p className="text-[11px] text-[#6B8076] text-center">
              Preview Resident or Officer layouts without credentials. Protected database writes and private records still require a verified Supabase sign-in.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                className="w-full text-xs rounded-full"
                onClick={() => {
                  signInAsDemo('resident');
                  router.push('/overview');
                }}
              >
                Demo Resident
              </Button>
              <Button
                type="button"
                className="w-full text-xs bg-[#103C32] hover:bg-[#0c2f27] text-white rounded-full"
                onClick={() => {
                  signInAsDemo('officer');
                  router.push('/overview');
                }}
              >
                Demo Officer
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
