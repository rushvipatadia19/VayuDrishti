'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import type { User } from '@supabase/supabase-js';
import { getBrowserSupabase } from '@/lib/supabase/browser';
import { OFFICER_APPLICATION_LOGIN } from '@/lib/officerOnboarding';

export type UserRole = 'resident' | 'officer' | 'admin';
export type AuthState = 'checking' | 'guest' | 'verified' | 'error';

interface AuthContextType {
  user: User | null;
  displayName: string;
  role: UserRole;
  authState: AuthState;
  authError: string | null;
  isDemoSession: boolean;
  loading: boolean;
  accessToken: string | null;
  signIn: (email: string, pass: string) => Promise<{ error?: string; role?: UserRole }>;
  signUp: (email: string, pass: string, fullName?: string, returnTo?: string) => Promise<{ error?: string }>;
  requestPasswordReset: (email: string) => Promise<{ error?: string }>;
  signInDemo: (email: string, pass: string) => Promise<{ error?: string }>;
  signInDemoRole: (role: 'resident' | 'officer') => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  displayName: 'Guest',
  role: 'resident',
  authState: 'checking',
  authError: null,
  isDemoSession: false,
  loading: true,
  accessToken: null,
  signIn: async () => ({ error: 'Auth not initialized' }),
  signUp: async () => ({ error: 'Auth not initialized' }),
  requestPasswordReset: async () => ({ error: 'Auth not initialized' }),
  signInDemo: async () => ({ error: 'Auth not initialized' }),
  signInDemoRole: async () => ({ error: 'Auth not initialized' }),
  signOut: async () => {},
  refreshRole: async () => {},
});

const supabase = getBrowserSupabase();

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [displayName, setDisplayName] = useState<string>('Guest');
  const [role, setRole] = useState<UserRole>('resident');
  const [authState, setAuthState] = useState<AuthState>('checking');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isDemoSession, setIsDemoSession] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const reqSeqRef = useRef<number>(0);
  const signingInRef = useRef(false);

  const clearIdentity = useCallback((nextState: AuthState = 'guest', errMsg: string | null = null) => {
    reqSeqRef.current += 1;
    setUser(null);
    setDisplayName('Guest');
    setAccessToken(null);
    setIsDemoSession(false);
    setRole('resident');
    setAuthError(errMsg);
    setAuthState(nextState);
    setLoading(false);
  }, []);

  const applyDemoSession = useCallback((demo: { id: string; email: string; name: string; role: 'resident' | 'officer' }) => {
    reqSeqRef.current += 1;
    setUser({
      id: demo.id,
      email: demo.email,
      user_metadata: { full_name: demo.name, demo: true },
      app_metadata: { demo: true },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
    } as User);
    setDisplayName(demo.name);
    setRole(demo.role);
    setIsDemoSession(true);
    setAccessToken(null);
    setAuthError(null);
    setAuthState('verified');
    setLoading(false);
  }, []);

  const fetchVerifiedDemoSession = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/demo/auth', { cache: 'no-store' });
      if (!res.ok) return false;
      const json = (await res.json()) as {
        success?: boolean;
        data?: { id: string; email: string; name: string; role: 'resident' | 'officer' };
      };
      if (json?.success && json.data?.id) {
        applyDemoSession(json.data);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [applyDemoSession]);

  const fetchVerifiedRole = useCallback(
    async (
      token: string | null,
      expectedUserId: string,
      fallbackEmail?: string,
      preferredName?: string
    ): Promise<UserRole | null> => {
      const seq = ++reqSeqRef.current;
      if (!token) {
        if (seq === reqSeqRef.current) {
          setRole('resident');
          setAuthState('guest');
        }
        return null;
      }

      try {
        const res = await fetch('/api/me', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (seq !== reqSeqRef.current) return null;

        if (!res.ok) {
          setRole('resident');
          setAuthError(res.status === 401 ? 'Session expired. Please sign in again.' : 'Could not verify account role.');
          setAuthState(res.status === 401 ? 'guest' : 'error');
          if (res.status === 401) {
            setUser(null);
            setAccessToken(null);
            setDisplayName('Guest');
          }
          return null;
        }

        const json = (await res.json()) as {
          success?: boolean;
          data?: { id?: string; role?: string; email?: string };
        };
        if (seq !== reqSeqRef.current) return null;

        if (json?.data?.id && json.data.id !== expectedUserId) {
          clearIdentity('error', 'Identity verification mismatch.');
          return null;
        }

        const serverRole = json?.data?.role;
        const resolvedRole: UserRole =
          serverRole === 'officer' || serverRole === 'admin' || serverRole === 'resident'
            ? serverRole
            : 'resident';
        setRole(resolvedRole);
        const resolvedName =
          preferredName?.trim() || (fallbackEmail || json?.data?.email || 'User').split('@')[0];
        setDisplayName(resolvedName);
        setAuthError(null);
        setAuthState('verified');
        return resolvedRole;
      } catch {
        if (seq !== reqSeqRef.current) return null;
        setRole('resident');
        setAuthError('Unable to reach role verification service.');
        setAuthState('error');
        return null;
      }
    },
    [clearIdentity]
  );

  useEffect(() => {
    let active = true;

    async function init() {
      // 1) Prefer server-verified isolated demo cookie session when present
      const hasDemo = await fetchVerifiedDemoSession();
      if (!active) return;
      if (hasDemo) return;

      // 2) Otherwise check Supabase Auth session
      if (!supabase) {
        clearIdentity('guest');
        return;
      }

      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (!active) return;
      if (error) {
        clearIdentity('error', 'Could not read authentication session.');
        return;
      }
      if (session) {
        setUser(session.user);
        setDisplayName(
          String(session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User')
        );
        setAccessToken(session.access_token);
        setIsDemoSession(false);
        setRole('resident');
        setAuthState('checking');
        await fetchVerifiedRole(
          session.access_token,
          session.user.id,
          session.user.email,
          String(session.user.user_metadata?.full_name || session.user.user_metadata?.name || '')
        );
      } else {
        clearIdentity('guest');
      }
      if (active) setLoading(false);
    }

    init();

    let eventTimer: ReturnType<typeof setTimeout> | undefined;
    const sub = supabase?.auth.onAuthStateChange((event, session) => {
      if (!active || signingInRef.current || event === 'INITIAL_SESSION') return;
      // Keep the auth callback synchronous: consumers may need the Supabase auth lock.
      clearTimeout(eventTimer);
      eventTimer = setTimeout(() => { void handleAuthEvent(event, session); }, 0);
    });

    async function handleAuthEvent(event: import('@supabase/supabase-js').AuthChangeEvent, session: import('@supabase/supabase-js').Session | null) {
      if (!active || signingInRef.current) return;
      if (event === 'SIGNED_OUT') {
        const stillDemo = await fetchVerifiedDemoSession();
        if (!stillDemo && active) clearIdentity('guest');
        return;
      }
      if (session) {
        setUser(session.user);
        setDisplayName(
          String(session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User')
        );
        setAccessToken(session.access_token);
        setIsDemoSession(false);
        setRole('resident');
        setAuthState('checking');
        await fetchVerifiedRole(
          session.access_token,
          session.user.id,
          session.user.email,
          String(session.user.user_metadata?.full_name || session.user.user_metadata?.name || '')
        );
        if (active) setLoading(false);
      }
    }

    return () => {
      active = false;
      clearTimeout(eventTimer);
      sub?.data.subscription.unsubscribe();
    };
  }, [fetchVerifiedDemoSession, fetchVerifiedRole, clearIdentity]);

  async function signIn(email: string, pass: string) {
    if (!supabase) {
      return { error: 'Authentication service is not configured.' };
    }
    signingInRef.current = true;
    try {
      // Always clear any active demo cookie before entering a real account.
      await fetch('/api/demo/auth', { method: 'DELETE' }).catch(() => null);
      setAuthError(null);
      const { data, error } = await supabase.auth.signInWithPassword({ email, password: pass });
      if (error) return { error: error.message };
      if (!data.session) return { error: 'No active session was returned. Confirm your email and sign in again.' };

      setUser(data.session.user);
      setDisplayName(String(data.session.user.user_metadata?.full_name || data.session.user.email?.split('@')[0] || 'User'));
      setAccessToken(data.session.access_token);
      setIsDemoSession(false);
      setRole('resident');
      setAuthState('checking');
      const verifiedRole = await fetchVerifiedRole(
        data.session.access_token,
        data.session.user.id,
        data.session.user.email,
        String(data.session.user.user_metadata?.full_name || data.session.user.user_metadata?.name || '')
      );
      setLoading(false);
      if (!verifiedRole) return { error: 'Could not verify your account role. Please retry verification.' };
      return { role: verifiedRole };
    } catch {
      return { error: 'Authentication could not complete. Please try again.' };
    } finally {
      signingInRef.current = false;
    }
  }

  async function signUp(email: string, pass: string, fullName?: string, returnTo?: string) {
    if (!supabase) {
      return { error: 'Authentication service is not configured.' };
    }
    const { error } = await supabase.auth.signUp({
      email,
      password: pass,
      options: {
        ...(fullName ? { data: { full_name: fullName.trim() } } : {}),
        ...(returnTo === OFFICER_APPLICATION_LOGIN
          ? { emailRedirectTo: window.location.origin + OFFICER_APPLICATION_LOGIN }
          : {}),
      },
    });
    if (error) return { error: error.message };
    return {};
  }

  async function requestPasswordReset(email: string) {
    if (!supabase) {
      return { error: 'Authentication service is not configured.' };
    }
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/login/reset` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) return { error: error.message };
    return {};
  }

  async function signInDemo(email: string, pass: string) {
    try {
      // Sign out of any real session first so demo & production stay completely separated
      if (supabase) await supabase.auth.signOut().catch(() => null);

      const res = await fetch('/api/demo/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: pass }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: { id: string; email: string; name: string; role: 'resident' | 'officer' };
      };
      if (!res.ok || !json.success || !json.data) {
        return { error: json.error || 'Could not start isolated demo session.' };
      }
      applyDemoSession(json.data);
      return {};
    } catch {
      return { error: 'Network error starting demo session.' };
    }
  }

  async function signInDemoRole(targetRole: 'resident' | 'officer') {
    try {
      if (supabase) await supabase.auth.signOut().catch(() => null);
      const res = await fetch('/api/demo/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: targetRole }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: { id: string; email: string; name: string; role: 'resident' | 'officer' };
      };
      if (!res.ok || !json.success || !json.data) {
        return { error: json.error || 'Could not start demo session.' };
      }
      applyDemoSession(json.data);
      return {};
    } catch {
      return { error: 'Network error starting demo session.' };
    }
  }

  const refreshRole = useCallback(async () => {
    if (isDemoSession) {
      await fetchVerifiedDemoSession();
    } else if (user && accessToken) {
      await fetchVerifiedRole(
        accessToken,
        user.id,
        user.email,
        String(user.user_metadata?.full_name || user.user_metadata?.name || '')
      );
    }
  }, [isDemoSession, user, accessToken, fetchVerifiedDemoSession, fetchVerifiedRole]);

  async function signOut() {
    await fetch('/api/demo/auth', { method: 'DELETE' }).catch(() => null);
    if (supabase) {
      await supabase.auth.signOut().catch(() => null);
    }
    clearIdentity('guest');
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        displayName,
        role,
        authState,
        authError,
        isDemoSession,
        loading,
        accessToken,
        signIn,
        signUp,
        requestPasswordReset,
        signInDemo,
        signInDemoRole,
        signOut,
        refreshRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
