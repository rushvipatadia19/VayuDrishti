import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import {
  DbError,
  createIncident,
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
    // 25 privacy-safe community summaries derived directly from the shared 40 demo incidents
    const ws = getDemoWorkspace();
    const summaries = ws.incidents.slice(0, 25).map(toPublicIncidentSummary);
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

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  const demoUser = getDemoUserFromRequest(req);
  let reporterId: string | null = null;
  let isDemo = false;

  if (demoUser && !authHeader) {
    reporterId = demoUser.id;
    isDemo = true;
  } else if (authHeader) {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return fail(
        'Your session could not be verified. Please sign in again before submitting.',
        401,
        'INVALID_SESSION'
      );
    }
    reporterId = user.id;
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
