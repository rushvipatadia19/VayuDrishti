import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getServerEnv } from '@/lib/env';

let adminClient: SupabaseClient | null = null;
let anonServerClient: SupabaseClient | null = null;

/**
 * Server-only privileged client using SUPABASE_SERVICE_ROLE_KEY.
 * Must ONLY be imported in Route Handlers or Server Components after authorizing the caller.
 */
export function getAdminSupabase(): SupabaseClient | null {
  if (adminClient) return adminClient;
  const env = getServerEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  adminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return adminClient;
}

/**
 * Server-only anon client for token verification (`auth.getUser(jwt)`) and public reads.
 */
export function getAnonServerSupabase(): SupabaseClient | null {
  if (anonServerClient) return anonServerClient;
  const env = getServerEnv();
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !key) {
    return null;
  }
  anonServerClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return anonServerClient;
}
