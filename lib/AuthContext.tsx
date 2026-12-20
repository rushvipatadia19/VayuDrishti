'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { User } from '@supabase/supabase-js';
import { getBrowserSupabase } from '@/lib/supabase/browser';

export type UserRole = 'resident' | 'officer' | 'admin';

interface AuthContextType {
  user: User | null;
  role: UserRole;
  isDemoSession: boolean;
  loading: boolean;
  accessToken: string | null;
  signIn: (email: string, pass: string) => Promise<{ error?: string }>;
  signUp: (email: string, pass: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  signInAsDemo: (demoRole: 'resident' | 'officer') => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: 'resident',
  isDemoSession: false,
  loading: true,
  accessToken: null,
  signIn: async () => ({ error: 'Auth not initialized' }),
  signUp: async () => ({ error: 'Auth not initialized' }),
  signOut: async () => {},
  signInAsDemo: () => {},
});

const DEMO_SESSION_KEY = 'vayudrishti_demo_role';
const supabase = getBrowserSupabase();

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // Missing or unknown role MUST default to lowest privilege ('resident'), never 'officer'.
  const [role, setRole] = useState<UserRole>('resident');
  const [isDemoSession, setIsDemoSession] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const fetchVerifiedRole = useCallback(async (token: string | null) => {
    if (!token) {
      setRole('resident');
      return;
    }
    try {
      const res = await fetch('/api/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setRole('resident');
        return;
      }
      const json = (await res.json()) as { success?: boolean; data?: { role?: string } };
      const serverRole = json?.data?.role;
      if (serverRole === 'officer' || serverRole === 'admin' || serverRole === 'resident') {
        setRole(serverRole);
      } else {
        setRole('resident');
      }
    } catch {
      setRole('resident');
    }
  }, []);

  useEffect(() => {
    const restoreDemo = () => {
      if (typeof window === 'undefined') return false;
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
        return true;
      }
      return false;
    };

    if (!supabase) {
      restoreDemo();
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!active) return;
      if (session) {
        setUser(session.user);
        setAccessToken(session.access_token);
        setIsDemoSession(false);
        await fetchVerifiedRole(session.access_token);
      } else if (!restoreDemo()) {
        setUser(null);
        setAccessToken(null);
        setIsDemoSession(false);
        setRole('resident');
      }
      if (active) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!active) return;
      if (session) {
        setUser(session.user);
        setAccessToken(session.access_token);
        await fetchVerifiedRole(session.access_token);
      } else {
        setUser(null);
        setAccessToken(null);
        setRole('resident');
      }
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [fetchVerifiedRole]);

  async function signIn(email: string, pass: string) {
    if (!supabase) {
      return { error: 'Supabase authentication is not configured.' };
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: pass });
    if (error) {
      return { error: error.message };
    }
    if (data.session) {
      setUser(data.session.user);
      setAccessToken(data.session.access_token);
      await fetchVerifiedRole(data.session.access_token);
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

  function signInAsDemo(demoRole: 'resident' | 'officer') {
    const email = demoRole === 'officer' ? 'officer.demo@vayudrishti.local' : 'resident.demo@vayudrishti.local';
    const demoUser = {
      id: `demo-${demoRole}`,
      email,
      app_metadata: { demo: true },
      user_metadata: { demo: true },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
    } as User;
    setUser(demoUser);
    setRole(demoRole);
    setIsDemoSession(true);
    setAccessToken(null);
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
    setUser(null);
    setAccessToken(null);
    setIsDemoSession(false);
    setRole('resident');
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        isDemoSession,
        loading,
        accessToken,
        signIn,
        signUp,
        signOut,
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
