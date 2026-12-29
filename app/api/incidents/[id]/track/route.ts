import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, getIncident, toPublicTrackSummary } from '@/lib/db';
import { getDemoUserFromRequest } from '@/lib/demo/auth';
import { demoGetIncident } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

// In-memory per-instance rate limiter (document distributed Redis/Upstash needed on multi-instance prod)
const TRACK_RATE_LIMIT = 30;
const TRACK_WINDOW_MS = 60_000;
const trackRateMap = new Map<string, number[]>();

function isTrackRateLimited(key: string): boolean {
  const now = Date.now();
  if (trackRateMap.size > 1000) {
    for (const [k, list] of trackRateMap) {
      if (list.every((t) => now - t >= TRACK_WINDOW_MS)) trackRateMap.delete(k);
    }
  }
  const recent = (trackRateMap.get(key) ?? []).filter((t) => now - t < TRACK_WINDOW_MS);
  if (recent.length >= TRACK_RATE_LIMIT) {
    trackRateMap.set(key, recent);
    return true;
  }
  recent.push(now);
  trackRateMap.set(key, recent);
  return false;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const demoUser = getDemoUserFromRequest(req);
  const trustedIp =
    req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'shared-anon';
  const rateKey = demoUser ? `demo:${demoUser.id}` : `ip:${trustedIp}`;
  if (isTrackRateLimited(rateKey)) {
    return fail('Too many tracking lookups. Please wait a minute and try again.', 429, 'RATE_LIMITED');
  }

  const { id } = await params;

  // Keep demo records strictly inside authenticated demo sessions (no demo-case-* leak to public)
  if (demoUser) {
    const demoRes = demoGetIncident(id);
    if (!demoRes) {
      return fail('No complaint found matching that reference ID.', 404, 'NOT_FOUND');
    }
    return ok(toPublicTrackSummary(demoRes.incident, demoRes.events));
  }

  try {
    const result = await getIncident(id);
    if (!result) {
      return fail('No complaint found matching that reference ID.', 404, 'NOT_FOUND');
    }
    return ok(toPublicTrackSummary(result.incident, result.events));
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to look up complaint status.', 500, 'INTERNAL');
  }
}
