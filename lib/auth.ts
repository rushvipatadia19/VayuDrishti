import { NextRequest } from 'next/server';
import { getAdminSupabase, getAnonServerSupabase } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

import { getDemoUserFromRequest } from '@/lib/demo/auth';

export type UserRole = 'resident' | 'officer' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  role: UserRole;
  isDemoSession?: boolean;
}

/**
 * Returns EITHER an isolated server-verified demo cookie user OR a verified Supabase Bearer JWT user.
 * Never promotes roles from client headers/storage, and keeps demo sessions strictly marked `isDemoSession: true`
 * so API handlers route demo traffic exclusively to the isolated demo store.
 */
export async function getDemoOrAuthUser(req: NextRequest): Promise<AuthUser | null> {
  const demoUser = getDemoUserFromRequest(req);
  if (demoUser) {
    return {
      id: demoUser.id,
      email: demoUser.email,
      name: demoUser.name,
      role: demoUser.role,
      isDemoSession: true,
    };
  }
  const supaUser = await getAuthenticatedUser(req);
  return supaUser ? { ...supaUser, isDemoSession: false } : null;
}

/**
 * Extracts the Bearer token, verifies the JWT with Supabase Auth,
 * and loads the authoritative role from `public.profiles` via the service-role client.
 * Returns null if unauthenticated or if token verification fails.
 */
export async function getAuthenticatedUser(req: NextRequest): Promise<AuthUser | null> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const anonClient = getAnonServerSupabase();
  if (!anonClient) {
    logger.warn('Auth client unavailable: Supabase env not configured');
    return null;
  }

  try {
    const {
      data: { user },
      error,
    } = await anonClient.auth.getUser(token);

    if (error || !user) {
      return null;
    }

    // Role lookup MUST use service-role client so profiles RLS stays locked down
    const adminDb = getAdminSupabase();
    let role: UserRole = 'resident';

    if (adminDb) {
      const { data: profile, error: profileErr } = await adminDb
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

      if (profileErr) {
        logger.error('Failed to look up user profile role', { userId: user.id, code: profileErr.code });
      } else if (profile?.role === 'officer' || profile?.role === 'admin' || profile?.role === 'resident') {
        role = profile.role;
      }
    } else {
      logger.warn('SUPABASE_SERVICE_ROLE_KEY not configured; defaulting authenticated role to resident');
    }

    return {
      id: user.id,
      email: user.email || '',
      role,
    };
  } catch (err) {
    logger.error('Unexpected error verifying auth token', { error: (err as Error).message });
    return null;
  }
}

export function isOfficerOrAdmin(role?: UserRole | null): boolean {
  return role === 'officer' || role === 'admin';
}
