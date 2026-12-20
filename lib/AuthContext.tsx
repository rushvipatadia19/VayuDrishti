'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import type { User } from '@supabase/supabase-js';
import { getBrowserSupabase } from '@/lib/supabase/browser';

export type UserRole = 'resident' | 'officer' | 'admin';
export type AuthState = 'checking' | 'guest' | 'verified' | 'error';

interface AuthContextType {
  user: User | null;
  role: UserRole;
  authState: AuthState;
  authError: string | null;
  isDemoSession: boolean;
  loading: boolean;
  accessToken: string | null;
  demoLoginEnabled: boolean;
  signIn: (email: string, pass: string) => Promise<{ error?: string }>;
  signUp: (email: string, pass: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>;
  signInAsDemo: (demoRole: 'resident' | 'officer') => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: 'resident',
  authState: 'checking',
  authError: null,
  isDemoSession: false,
  loading: true,
  accessToken: null,
  demoLoginEnabled: false,
  signIn: async () => ({ error: 'Auth not initialized' }),
  signUp: async () => ({ error: 'Auth not initialized' }),
  signOut: async () => {},
  refreshRole: async () => {},
  signInAsDemo: () => {},
});

const DEMO_SESSION_KEY = 'vayudrishti_demo_role';
// UI-only preview logins enabled on /login so reviewers can inspect Resident & Officer layouts.
// Demo sessions NEVER carry a JWT or bypass server-side 401/403 RBAC checks.
const DEMO_LOGIN_ENABLED = true;

const supabase = getBrowserSupabase();

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // Missing, pending, stale, or failed role lookups ALWAYS fall back to lowest privilege ('resident').
  const [role, setRole] = useState<UserRole>('resident');
  const [authState, setAuthState] = useState<AuthState>('checking');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isDemoSession, setIsDemoSession] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Monotonic sequence guard so stale /api/me responses after account switch never overwrite current state
  const reqSeqRef = useRef<number>(0);

  const clearIdentity = useCallback((nextState: AuthState = 'guest', errMsg: string | null = null) => {
    reqSeqRef.current += 1;
    setUser(null);
    setAccessToken(null);
    setIsDemoSession(false);
    setRole('resident');
    setAuthError(errMsg);
    setAuthState(nextState);
    setLoading(false);
  }, []);

  const fetchVerifiedRole = useCallback(async (token: string | null, expectedUserId: string) => {
    const seq = ++reqSeqRef.current;
    if (!token) {
      if (seq === reqSeqRef.current) {
        setRole('resident');
        setAuthState('guest');
      }
      return;
    }

    try {
      const res = await fetch('/api/me', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (seq !== reqSeqRef.current) return;

      if (!res.ok) {
        setRole('resident');
        setAuthError(res.status === 401 ? 'Session expired. Please sign in again.' : 'Could not verify account role.');
        setAuthState(res.status === 401 ? 'guest' : 'error');
        if (res.status === 401) {
          setUser(null);
          setAccessToken(null);
        }
        return;
      }

      const json = (await res.json()) as {
        success?: boolean;
        data?: { id?: string; role?: string };
      };
      if (seq !== reqSeqRef.current) return;

      if (json?.data?.id && json.data.id !== expectedUserId) {
        // Mismatched identity returned — reject safely
        clearIdentity('error', 'Identity verification mismatch.');
        return;
      }

      const serverRole = json?.data?.role;
      if (serverRole === 'officer' || serverRole === 'admin' || serverRole === 'resident') {
        setRole(serverRole);
      } else {
        setRole('resident');
      }
      setAuthError(null);
      setAuthState('verified');
    } catch {
      if (seq !== reqSeqRef.current) return;
      setRole('resident');
      setAuthError('Unable to reach role verification service.');
      setAuthState('error');
    }
  }, [clearIdentity]);

  useEffect(() => {
    const restoreDemo = () => {
      if (!DEMO_LOGIN_ENABLED || typeof window === 'undefined') return false;
      const saved = sessionStorage.getItem(DEMO_SESSION_KEY);
      if (saved === 'resident' || saved === 'officer') {
        setUser({
          id: `demo-${saved}`,
          email: saved === 'officer' ? 'officer.demo@vayudrishti.local' : 'resident.demo@vayudrishti.local',
          app_metadata: { demo: true },
          user_metadata: { demo: true },
          aud: 'authenticated',
          created_at: new Date().toISOString(),
        } as User);
        setRole(saved);
        setIsDemoSession(true);
        setAccessToken(null);
        setAuthState('verified');
        setAuthError(null);
        return true;
      }
      return false;
    };

    if (!supabase) {
      if (!restoreDemo()) {
        clearIdentity('guest');
      } else {
        setLoading(false);
      }
      return;
    }

    let active = true;

    supabase.auth.getSession().then(async ({ data: { session }, error }) => {
      if (!active) return;
      if (error) {
        clearIdentity('error', 'Could not read authentication session.');
        return;
      }
      if (session) {
        // Reset role to lowest privilege while verifying server profile
        setUser(session.user);
        setAccessToken(session.access_token);
        setIsDemoSession(false);
        setRole('resident');
        setAuthState('checking');
        await fetchVerifiedRole(session.access_token, session.user.id);
      } else if (!restoreDemo()) {
        clearIdentity('guest');
      }
      if (active) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT' || !session) {
        clearIdentity('guest');
        return;
      }
      setUser(session.user);
      setAccessToken(session.access_token);
      setIsDemoSession(false);
      setRole('resident');
      setAuthState('checking');
      await fetchVerifiedRole(session.access_token, session.user.id);
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [fetchVerifiedRole, clearIdentity]);

  async function signIn(email: string, pass: string) {
    if (!supabase) {
      return { error: 'Supabase authentication is not configured.' };
    }
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: pass });
    if (error) {
      return { error: error.message };
    }
    if (data.session) {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem(DEMO_SESSION_KEY);
      }
      setUser(data.session.user);
      setAccessToken(data.session.access_token);
      setIsDemoSession(false);
      setRole('resident');
      setAuthState('checking');
      await fetchVerifiedRole(data.session.access_token, data.session.user.id);
    }
    return {};
  }

  async function signUp(email: string, pass: string) {
    if (!supabase) {
      return { error: 'Supabase authentication is not configured.' };
    }
    const { error } = await supabase.auth.signUp({ email, password: pass });
    if (error) {
      return { error: error.message };
    }
    return {};
  }

  async function refreshRole() {
    if (user && accessToken) {
      await fetchVerifiedRole(accessToken, user.id);
    }
  }

  function signInAsDemo(demoRole: 'resident' | 'officer') {
    if (!DEMO_LOGIN_ENABLED) {
      return;
    }
    const email = demoRole === 'officer' ? 'officer.demo@vayudrishti.local' : 'resident.demo@vayudrishti.local';
    const demoUser = {
      id: `demo-${demoRole}`,
      email,
      app_metadata: { demo: true },
      user_metadata: { demo: true },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
    } as User;
    reqSeqRef.current += 1;
    setUser(demoUser);
    setRole(demoRole);
    setIsDemoSession(true);
    setAccessToken(null);
    setAuthError(null);
    setAuthState('verified');
    setLoading(false);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(DEMO_SESSION_KEY, demoRole);
    }
  }

  async function signOut() {
    if (supabase) {
      await supabase.auth.signOut();
    }
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(DEMO_SESSION_KEY);
    }
    clearIdentity('guest');
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        authState,
        authError,
        isDemoSession,
        loading,
        accessToken,
        demoLoginEnabled: DEMO_LOGIN_ENABLED,
        signIn,
        signUp,
        signOut,
        refreshRole,
        signInAsDemo,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
