import { getBrowserSupabase } from '@/lib/supabase/browser';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function isSameOriginRelative(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//');
}

/** Builds headers with a freshly read Supabase bearer token for real same-origin calls (demo cookies travel automatically). */
export async function getAuthHeaders(extra?: HeadersInit): Promise<Headers> {
  const supabase = getBrowserSupabase();
  const headers = new Headers(extra);
  if (supabase && !headers.has('Authorization')) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) {
      headers.set('Authorization', `Bearer ${session.access_token}`);
    }
  }
  return headers;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  if (!isSameOriginRelative(path)) {
    throw new ApiError('Only same-origin relative API paths are allowed.', 400, 'INVALID_URL');
  }

  const headers = await getAuthHeaders(init?.headers);

  // Only set JSON content-type when sending a non-FormData body
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type') && init?.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...init,
    headers,
    cache: init?.cache ?? 'no-store',
  });

  const text = await res.text();
  let json: { success?: boolean; data?: T; error?: string; code?: string };
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(`Unexpected response from server (${res.status})`, res.status, 'BAD_RESPONSE');
  }

  if (!res.ok || !json.success) {
    throw new ApiError(
      json.error ?? `Request failed (${res.status})`,
      res.status,
      json.code
    );
  }
  return json.data as T;
}
