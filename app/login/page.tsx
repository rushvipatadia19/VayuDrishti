'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function LoginPage() {
  const router = useRouter();
  const { signIn, signUp, signInAsDemo, role, isDemoSession, user, signOut } = useAuth();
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
        router.push('/');
      }
    }
    setSubmitting(false);
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md p-8 border-stone-200 shadow-sm bg-white">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-100 text-emerald-800 mb-3 font-serif font-bold text-xl">
            व
          </div>
          <h1 className="text-2xl font-serif font-bold text-stone-900">
            {user ? 'Account Settings' : isSignUp ? 'Create Resident Account' : 'Sign in to VayuDrishti'}
          </h1>
          <p className="text-sm text-stone-600 mt-1">
            {user
              ? `Signed in as ${user.email || 'Authenticated User'}`
              : 'Environmental Incident Reporting & Compliance Portal'}
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3 rounded bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {error}
          </div>
        )}

        {message && (
          <div className="mb-4 p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
            {message}
          </div>
        )}

        {user ? (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-stone-50 border border-stone-200">
              <div className="text-xs text-stone-500 uppercase font-mono">
                {isDemoSession ? 'Demo Session Role' : 'Verified Role'}
              </div>
              <div className="text-base font-semibold text-stone-900 mt-1 capitalize">{role}</div>
              <div className="text-xs text-stone-600 mt-1">
                {role === 'officer'
                  ? 'Authorized to inspect cases, run automated screening analysis, and log corrective actions.'
                  : role === 'admin'
                  ? 'Administrator access.'
                  : 'Resident access: submit reports, view public air quality, and track your reports. Officer access is assigned by an administrator.'}
              </div>
            </div>

            <Button
              variant="secondary"
              className="w-full text-rose-600 hover:bg-rose-50 border border-stone-200"
              onClick={async () => {
                await signOut();
                router.refresh();
              }}
            >
              Sign Out
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-stone-700 mb-1">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.in"
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded focus:ring-1 focus:ring-emerald-600 focus:outline-none text-stone-900"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label htmlFor="login-password" className="block text-xs font-medium text-stone-700">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-xs text-stone-500 hover:text-stone-800"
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
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded focus:ring-1 focus:ring-emerald-600 focus:outline-none text-stone-900"
              />
            </div>

            {isSignUp && (
              <p className="text-xs text-stone-500">
                New accounts are registered as <strong>Resident</strong>. Officer access must be granted by an administrator.
              </p>
            )}

            <Button type="submit" disabled={submitting} className="w-full bg-emerald-800 hover:bg-emerald-900 text-white">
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
                className="text-xs text-emerald-800 hover:underline"
              >
                {isSignUp ? 'Already registered? Sign in' : "Don't have an account? Register"}
              </button>
            </div>
          </form>
        )}

        {!user && (
          <div className="mt-6 pt-6 border-t border-stone-200 space-y-2.5">
            <div className="text-xs font-semibold text-stone-600 uppercase tracking-wider text-center">
              Quick Demo Access
            </div>
            <p className="text-xs text-stone-500 text-center">
              Explore the UI without creating an account. Server-protected actions still require a verified Supabase session.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                className="w-full text-xs"
                onClick={() => {
                  signInAsDemo('resident');
                  router.push('/');
                }}
              >
                Demo Resident
              </Button>
              <Button
                type="button"
                className="w-full text-xs bg-emerald-800 hover:bg-emerald-900 text-white"
                onClick={() => {
                  signInAsDemo('officer');
                  router.push('/');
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
