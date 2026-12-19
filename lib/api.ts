import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  '';

const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
let authHeader: Record<string, string> = {};

if (supabase) {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session?.access_token) {
    authHeader = {
      Authorization: `Bearer ${session.access_token}`,
    };
  }
}

const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...authHeader,
      ...init?.headers,
    },
  });
  const text = await res.text();
  let json: { success?: boolean; data?: T; error?: string };
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Unexpected response from server (${res.status})`);
  }
  if (!res.ok || !json.success) {
    throw new Error(json.error ?? `Request failed (${res.status})`);
  }
  return json.data as T;
}
