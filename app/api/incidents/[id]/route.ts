import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import {
  DbError,
  filterEventsForViewer,
  getIncident,
  getLatestResearch,
  getReadings,
  listCaseEvidence,
  listCorrectiveActions,
  toPublicTrackSummary,
  updateIncidentFields,
} from '@/lib/db';
import { PatchIncidentSchema } from '@/lib/schemas';
import { getAuthenticatedUser, isOfficerOrAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/incidents/[id]
 * Viewer-scoped response:
 * - Officer / Admin: full case, all events (incl. internal notes), analysis, research, readings, tasks, evidence.
 * - Owning Resident: own case, resident-visible events only, analysis, readings, evidence (no internal notes/research drafts).
 * - Guest / Other resident: strictly sanitized PublicTrackSummary (no private narrative, coords, photos, or internal notes).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const user = await getAuthenticatedUser(req);

  try {
    const result = await getIncident(id);
    if (!result) {
      return fail('Not found', 404, 'NOT_FOUND');
    }

    const isStaff = Boolean(user && isOfficerOrAdmin(user.role));
    const isOwner = Boolean(user && result.incident.reporterId && result.incident.reporterId === user.id);

    // Unauthenticated or non-owner resident -> safe public tracking view only!
    if (!isStaff && !isOwner) {
      return ok({
        viewerScope: 'public' as const,
        track: toPublicTrackSummary(result.incident, result.events),
      });
    }

    const [readings, research, tasksRes, evidenceRes] = await Promise.all([
      result.incident.category === 'air' && result.incident.stationId && result.incident.pollutant
        ? getReadings(result.incident.stationId, result.incident.pollutant, 30)
        : Promise.resolve([]),
      isStaff ? getLatestResearch(id) : Promise.resolve(null),
      isStaff ? listCorrectiveActions(id) : Promise.resolve({ tasks: [], schemaReady: true }),
      listCaseEvidence(id),
    ]);

    return ok({
      viewerScope: isStaff ? ('officer' as const) : ('owner' as const),
      incident: result.incident,
      events: filterEventsForViewer(result.events, isStaff),
      analysis: result.analysis,
      research,
      readings,
      tasks: isStaff ? tasksRes.tasks : [],
      tasksSchemaReady: isStaff ? tasksRes.schemaReady : true,
      evidence: evidenceRes.items,
      evidenceSchemaReady: evidenceRes.schemaReady,
    });
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to retrieve incident.', 500, 'INTERNAL');
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return fail('Unauthorized: Please sign in with an officer account', 401, 'UNAUTHORIZED');
  }
  if (!isOfficerOrAdmin(user.role)) {
    return fail('Forbidden: Only authorized officers can modify case status or assignment', 403, 'FORBIDDEN');
  }

  const { id } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid input', 400, 'VALIDATION');
  }

  const parsed = PatchIncidentSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || 'Invalid input', 400, 'VALIDATION');
  }

  try {
    const updated = await updateIncidentFields(id, parsed.data, {
      id: user.id,
      role: user.role,
    });
    return ok(updated);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to update incident', 500, 'INTERNAL');
  }
}
