import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import {
  DbError,
  createIncident,
  getStation,
  listPublicIncidents,
} from '@/lib/db';
import { CreateIncidentSchema } from '@/lib/schemas';
import { getAuthenticatedUser } from '@/lib/auth';

/**
 * GET /api/incidents
 * Intentionally public community listing — returns ONLY sanitized PublicIncidentSummary[]
 * (no reporterId, no assignedOfficerId, no precise coordinates, no private narrative or photos).
 * Personal reports live at GET /api/me/incidents.
 * Staff operational queue lives at GET /api/officer/incidents.
 */
export async function GET() {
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

/**
 * POST /api/incidents
 * Shared intake for residents, officers, and intentional guests.
 * - If an Authorization header is supplied, it MUST be valid (never silently downgrade invalid tokens to guest).
 * - Derives reporterId strictly on the server from the verified session.
 * - Allows non-air reports and unmetered air observations without stationId or pollutant.
 */
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  let reporterId: string | null = null;

  if (authHeader) {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return fail(
        'Your session could not be verified. Please sign in again before submitting.',
        401,
        'INVALID_SESSION'
      );
    }
    reporterId = user.id;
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

  if (parsed.data.stationId) {
    const station = await getStation(parsed.data.stationId);
    if (!station) {
      return fail('Selected monitoring station was not found.', 404, 'NOT_FOUND');
    }
  }

  try {
    const incident = await createIncident({
      ...parsed.data,
      reporterId,
    });
    return ok(incident, 'Created', 201);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to save incident report.', 500, 'INTERNAL');
  }
}
