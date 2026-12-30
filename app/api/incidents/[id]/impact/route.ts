import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { getIncident, listCaseMeasurements } from '@/lib/db';
import { comparePeriods } from '@/lib/environment-logic';

export const dynamic = 'force-dynamic';

/**
 * GET /api/incidents/[id]/impact
 * Compares comparable pre/post intervention measurements with matched offsets using
 * lib/environment-logic.ts. Returns insufficient evidence when data is not comparable.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (user.isDemoSession) return ok({ available: false, reason: 'Before/after comparison requires verified live records.' });
  const { id } = await params;
  const loaded = await getIncident(id).catch(() => null);
  if (!loaded) return fail('Case not found.', 404, 'NOT_FOUND');
  const isStaff = isOfficerOrAdmin(user.role);
  if (!isStaff && loaded.incident.reporterId !== user.id) return fail('Forbidden', 403, 'FORBIDDEN');

  const actionEvent = loaded.events.find((e) => e.kind === 'action');
  if (!actionEvent) {
    return ok({ available: false, reason: 'No recorded intervention action exists yet for a before/after comparison.' });
  }
  const measurements = await listCaseMeasurements(id);
  const verified = measurements.filter((m) => m.verificationState !== 'unverified' && m.observedAt && typeof m.value === 'number');
  if (verified.length < 2) {
    return ok({ available: false, reason: 'Insufficient verified pre/post measurements. Add field-verified measurements before and after the action.' });
  }
  const first = verified[0];
  const seriesKey = `${first.metric}|${first.unit}|${first.averagingPeriod ?? 'spot'}`;
  const cadenceMs = 24 * 3600_000;
  const bins = 7;
  const rows = verified.map((m) => ({
    series: `${m.metric}|${m.unit}|${m.averagingPeriod ?? 'spot'}`,
    at: m.observedAt as string,
    value: m.value,
    verified: m.verificationState !== 'unverified',
  }));
  const result = comparePeriods(rows, seriesKey, actionEvent.createdAt, cadenceMs, bins, 0.5);
  return ok({
    ...result,
    actionAt: actionEvent.createdAt,
    series: seriesKey,
    sampleSize: rows.filter((r) => r.series === seriesKey).length,
    note: 'Compares matched pre/post windows on the same metric, unit, averaging period and verified quality. Does not establish causation.',
  });
}
