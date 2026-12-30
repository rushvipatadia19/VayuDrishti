import { createHash, randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import {
  DbError,
  createIncident,
  getDbClient,
  getStation,
  listPublicIncidents,
  toPublicIncidentSummary,
} from '@/lib/db';
import { CreateIncidentSchema } from '@/lib/schemas';
import { getAuthenticatedUser, getDemoOrAuthUser } from '@/lib/auth';
import { getDemoUserFromRequest } from '@/lib/demo/auth';
import { demoCreateIncident, getDemoWorkspace } from '@/lib/demo/store';

export async function GET(req: NextRequest) {
  const demoUser = getDemoUserFromRequest(req);
  if (demoUser) {
    // Privacy-safe community summaries derived directly from the shared demo workspace
    const ws = getDemoWorkspace();
    const summaries = ws.incidents.map(toPublicIncidentSummary);
    return ok(summaries);
  }

  try {
    const publicItems = await listPublicIncidents();
    return ok(publicItems);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to load public community reports.', 500, 'INTERNAL');
  }
}

// In-memory per-instance rate limiter (not distributed across serverless instances)
const INCIDENT_RATE_LIMIT = 15;
const INCIDENT_RATE_WINDOW_MS = 60_000;
const MAX_INCIDENT_RATE_ENTRIES = 1000;
const incidentRateMap = new Map<string, number[]>();

function isIncidentRateLimited(key: string): boolean {
  const now = Date.now();
  if (incidentRateMap.size >= MAX_INCIDENT_RATE_ENTRIES) {
    for (const [k, timestamps] of incidentRateMap) {
      if (timestamps.every((t) => now - t >= INCIDENT_RATE_WINDOW_MS)) {
        incidentRateMap.delete(k);
      }
    }
    if (incidentRateMap.size >= MAX_INCIDENT_RATE_ENTRIES) {
      const oldest = incidentRateMap.keys().next().value;
      if (oldest) incidentRateMap.delete(oldest);
    }
  }
  const recent = (incidentRateMap.get(key) ?? []).filter((t) => now - t < INCIDENT_RATE_WINDOW_MS);
  if (recent.length >= INCIDENT_RATE_LIMIT) {
    incidentRateMap.set(key, recent);
    return true;
  }
  recent.push(now);
  incidentRateMap.set(key, recent);
  return false;
}

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  const demoUser = getDemoUserFromRequest(req);
  const authUser = !demoUser && authHeader ? await getAuthenticatedUser(req) : null;
  // No verified trusted proxy IP header is configured; anonymous callers share a single temporary bucket
  // (which can throttle multiple anonymous visitors together) until distributed/proxy IP rate limiting is added.
  const rateKey = demoUser?.id
    ? `demo:${demoUser.id}`
    : authUser?.id
      ? `user:${authUser.id}`
      : 'anonymous:shared';
  if (isIncidentRateLimited(rateKey)) {
    return fail('Too many incident submissions. Please wait a minute before trying again.', 429, 'RATE_LIMITED');
  }
  let reporterId: string | null = null;
  let isDemo = false;

  if (demoUser && !authHeader) {
    reporterId = demoUser.id;
    isDemo = true;
  } else if (authHeader) {
    if (!authUser) {
      return fail(
        'Your session could not be verified. Please sign in again before submitting.',
        401,
        'INVALID_SESSION'
      );
    }
    reporterId = authUser.id;
  } else {
    const anyUser = await getDemoOrAuthUser(req);
    if (anyUser?.isDemoSession) {
      reporterId = anyUser.id;
      isDemo = true;
    }
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }

  const parsed = CreateIncidentSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Invalid input';
    return fail(firstIssue, 400, 'VALIDATION');
  }

  if (isDemo && reporterId) {
    const created = demoCreateIncident({
      ...parsed.data,
      reporterId,
    });
    return ok(created, 'Created in isolated demo workspace', 201);
  }

  if (parsed.data.stationId) {
    const station = await getStation(parsed.data.stationId);
    if (!station) {
      return fail('Selected monitoring station was not found.', 404, 'NOT_FOUND');
    }
  }

  // Idempotent retry by the same operation ID and verified owner only
  if (parsed.data.submissionId) {
    const dbCheck = getDbClient();
    if (dbCheck) {
      const { data: existing } = await dbCheck
        .from('incidents')
        .select('*')
        .eq('submission_id', parsed.data.submissionId)
        .limit(1)
        .maybeSingle();
      if (existing) {
        const row = existing as { id: string; reporter_id?: string | null };
        if (row.reporter_id === reporterId) {
          return ok({ id: row.id, submissionId: parsed.data.submissionId }, 'Already submitted', 200);
        }
        return fail('This submission ID is already used by another report.', 409, 'CONFLICT');
      }
    }
  }

  try {
    const incident = await createIncident({
      ...parsed.data,
      reporterId,
    });

    // Issue a one-time server-hashed claim token for guest submissions (Phase 1.4)
    let claimToken: string | undefined;
    if (!reporterId) {
      const db = getDbClient();
      if (db) {
        const rawToken = randomBytes(24).toString('base64url');
        const tokenHash = createHash('sha256').update(rawToken).digest('hex');
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        const { error: tokErr } = await db
          .from('incidents')
          .update({ claim_token_hash: tokenHash, claim_token_expires_at: expiresAt })
          .eq('id', incident.id);
        if (!tokErr) {
          claimToken = rawToken;
        }
      }
    }

    return ok(claimToken ? { ...incident, claimToken } : incident, 'Created', 201);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to save incident report.', 500, 'INTERNAL');
  }
}
