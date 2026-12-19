export interface SafeUrlOptions {
  allowedHosts?: string[];
  requireHttps?: boolean;
}

/**
 * Validates that a URL is a safe http/https URL (rejects javascript:, data:, vbscript:, etc.)
 * and optionally enforces an exact or subdomain match against allowedHosts.
 */
export function safeHttpUrl(
  raw: string | null | undefined,
  options: SafeUrlOptions = {}
): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const allowedProtocols = options.requireHttps ? ['https:'] : ['https:', 'http:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return null;
  }

  if (options.allowedHosts && options.allowedHosts.length > 0) {
    const host = parsed.hostname.toLowerCase();
    const ok = options.allowedHosts.some((allowed) => {
      const a = allowed.toLowerCase();
      return host === a || host.endsWith(`.${a}`);
    });
    if (!ok) return null;
  }

  return parsed.toString();
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
