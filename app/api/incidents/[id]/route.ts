import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import {
  DbError,
  filterEventsForViewer,
  getIncident,
  getLatestResearch,
  getReadings,
  listCaseEvidence,
  listCaseMeasurements,
  listCorrectiveActions,
  toPublicTrackSummary,
  updateIncidentFields,
} from '@/lib/db';
import { PatchIncidentSchema } from '@/lib/schemas';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { demoGetIncident, demoGetLatestResearch, demoGetReadings, demoUpdateIncident } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const user = await getDemoOrAuthUser(req);

  // Isolated Demo Realm
  if (user?.isDemoSession) {
    const demoRes = demoGetIncident(id);
    if (!demoRes) return fail('Not found', 404, 'NOT_FOUND');

    const isStaff = isOfficerOrAdmin(user.role);
    const isOwner = demoRes.incident.reporterId === user.id;
    if (!isStaff && !isOwner) {
      return ok({
        viewerScope: 'public' as const,
        track: toPublicTrackSummary(demoRes.incident, demoRes.events),
      });
    }

    const readings =
      demoRes.incident.category === 'air' && demoRes.incident.stationId && demoRes.incident.pollutant
        ? demoGetReadings(demoRes.incident.stationId, demoRes.incident.pollutant, 30)
        : [];

    return ok({
      viewerScope: isStaff ? ('officer' as const) : ('owner' as const),
      incident: demoRes.incident,
      events: filterEventsForViewer(demoRes.events, isStaff),
      analysis: demoRes.analysis,
      research: isStaff ? demoGetLatestResearch(id) : null,
      readings,
      measurements: demoRes.measurements ?? [],
      tasks: isStaff ? demoRes.tasks : [],
      tasksSchemaReady: true,
      evidence: [],
      evidenceSchemaReady: true,
    });
  }

  try {
    const result = await getIncident(id);
    if (!result) {
      return fail('Not found', 404, 'NOT_FOUND');
    }

    const isStaff = Boolean(user && isOfficerOrAdmin(user.role));
    const isOwner = Boolean(user && result.incident.reporterId && result.incident.reporterId === user.id);

    if (!isStaff && !isOwner) {
      return ok({
        viewerScope: 'public' as const,
        track: toPublicTrackSummary(result.incident, result.events),
      });
    }

    const [readings, research, tasksRes, evidenceRes, measurements] = await Promise.all([
      result.incident.category === 'air' && result.incident.stationId && result.incident.pollutant
        ? getReadings(result.incident.stationId, result.incident.pollutant, 30)
        : Promise.resolve([]),
      isStaff ? getLatestResearch(id) : Promise.resolve(null),
      isStaff ? listCorrectiveActions(id) : Promise.resolve({ tasks: [], schemaReady: true }),
      listCaseEvidence(id),
      listCaseMeasurements(id),
    ]);

    return ok({
      viewerScope: isStaff ? ('officer' as const) : ('owner' as const),
      incident: result.incident,
      events: filterEventsForViewer(result.events, isStaff),
      analysis: result.analysis,
      research,
      readings,
      measurements,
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
  const user = await getDemoOrAuthUser(req);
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

  if (user.isDemoSession) {
    const res = demoUpdateIncident(id, parsed.data, user.id);
    if ('error' in res) {
      return fail(res.error, res.status, res.code);
    }
    return ok(res);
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
