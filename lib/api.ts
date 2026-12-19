export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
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
