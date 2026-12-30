import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { vdDb } from '@/lib/vd';

export const dynamic = 'force-dynamic';

/**
 * GET /api/analytics/public?days=90
 * Public-safe accountability metrics: aggregated counts only, demo rows excluded,
 * sparse ward groups suppressed. No personal identifiers or rankings of individuals.
 */
export async function GET(req: NextRequest) {
  const db = vdDb();
  if (!db) return fail('Database unavailable', 503, 'UNAVAILABLE');
  const daysRaw = Number(req.nextUrl.searchParams.get('days') || 90);
  const days = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(365, Math.floor(daysRaw)) : 90;
  const since = new Date(Date.now() - days * 86400_000).toISOString();

  try {
    const [incRes, resRes, opsRes, eventRes] = await Promise.all([
      db.from('incidents').select('id, category, status, created_at, updated_at, location_name, assigned_officer_id, reporter_id').is('is_demo', false).is('is_demo', false).gte('created_at', since).limit(5000),
      db.from('vd_resolutions').select('id, incident_id, outcome, submitted_at, reviewed_at').limit(5000),
      db.from('vd_case_ops').select('incident_id, first_response_at, response_due_at, department_id').limit(5000),
      db.from('case_events').select('incident_id, kind, created_at').eq('kind', 'action').limit(5000),
    ]);
    if (incRes.error) return fail('Could not read incidents.', 500, 'INTERNAL');
    const incidents = (incRes.data || []) as { id: string; category: string; status: string; created_at: string; updated_at: string | null; location_name: string; assigned_officer_id: string | null; reporter_id: string | null }[];
    const resolutions = (resRes.data || []) as { id: string; incident_id: string; outcome: string; submitted_at: string; reviewed_at: string | null }[];
    const ops = (opsRes.data || []) as { incident_id: string; first_response_at: string | null; response_due_at: string | null; department_id: string | null }[];
    const actions = (eventRes.data || []) as { incident_id: string }[];
    const incidentIds = new Set(incidents.map((i) => i.id));
    const scopedRes = resolutions.filter((r) => incidentIds.has(r.incident_id));
    const scopedOps = ops.filter((o) => incidentIds.has(o.incident_id));
    const actionSet = new Set(actions.map((a) => a.incident_id));

    const resolvedByIncident = new Map<string, typeof scopedRes>();
    for (const r of scopedRes) {
      const arr = resolvedByIncident.get(r.incident_id) ?? [];
      arr.push(r);
      resolvedByIncident.set(r.incident_id, arr);
    }

    let confirmed = 0;
    let disputed = 0;
    let adminVerified = 0;
    let followUpRecurrence = 0;
    for (const r of scopedRes) {
      if (r.outcome === 'confirmed') confirmed += 1;
      if (r.outcome === 'disputed') disputed += 1;
      if (r.outcome === 'admin_verified') adminVerified += 1;
    }
    const followUpIds = new Set(scopedRes.filter((r) => r.outcome === 'disputed').map((r) => r.incident_id));
    followUpRecurrence = followUpIds.size;

    const responseTimes: number[] = [];
    let overdue = 0;
    const nowMs = Date.now();
    for (const o of scopedOps) {
      if (o.first_response_at && o.response_due_at) {
        responseTimes.push(Math.max(0, (Date.parse(o.first_response_at) - Date.parse(o.response_due_at) + 0) / 60000));
      }
      if (!o.first_response_at && o.response_due_at && Date.parse(o.response_due_at) < nowMs) overdue += 1;
    }
    const resolutionTimes: number[] = [];
    for (const inc of incidents) {
      if (inc.status !== 'closed') continue;
      const res = resolvedByIncident.get(inc.id)?.find((r) => r.reviewed_at && (r.outcome === 'confirmed' || r.outcome === 'admin_verified'));
      if (res?.reviewed_at) resolutionTimes.push((Date.parse(res.reviewed_at) - Date.parse(inc.created_at)) / 3600_000);
    }
    const median = (arr: number[]) => {
      if (arr.length === 0) return null;
      const s = [...arr].sort((a, b) => a - b);
      const m = Math.floor(s.length / 2);
      return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
    };

    // Response time should measure time to first substantive officer response after creation.
    const createdById = new Map(incidents.map((i) => [i.id, Date.parse(i.created_at)]));
    const responseMinutes: number[] = [];
    for (const o of scopedOps) {
      if (!o.first_response_at) continue;
      const created = createdById.get(o.incident_id);
      if (created) responseMinutes.push(Math.max(0, (Date.parse(o.first_response_at) - created) / 60000));
    }

    // Ward-level comparison with sparse-group suppression (min group size 3)
    const wardGroups = new Map<string, { total: number; unresolved: number; confirmed: number; overdue: number }>();
    const resolutionById = new Map<string, string>();
    for (const r of scopedRes) resolutionById.set(r.incident_id, r.outcome);
    const opsById = new Map(scopedOps.map((o) => [o.incident_id, o]));
    for (const inc of incidents) {
      const label = inc.location_name.split(',').slice(-2).join(',').trim() || 'Unspecified';
      const g = wardGroups.get(label) ?? { total: 0, unresolved: 0, confirmed: 0, overdue: 0 };
      g.total += 1;
      if (inc.status !== 'closed') g.unresolved += 1;
      if (resolutionById.get(inc.id) === 'confirmed' || resolutionById.get(inc.id) === 'admin_verified') g.confirmed += 1;
      const op = opsById.get(inc.id);
      if (op && !op.first_response_at && op.response_due_at && Date.parse(op.response_due_at) < nowMs) g.overdue += 1;
      wardGroups.set(label, g);
    }
    const MIN_GROUP = 3;
    const wards = [...wardGroups.entries()]
      .filter(([, g]) => g.total >= MIN_GROUP)
      .map(([ward, g]) => ({
        ward,
        submitted: g.total,
        unresolved: g.unresolved,
        independentlyConfirmed: g.confirmed,
        overdue: g.overdue,
        confirmationRate: g.total > 0 ? +(g.confirmed / g.total).toFixed(2) : null,
      }))
      .sort((a, b) => b.submitted - a.submitted)
      .slice(0, 25);

    return ok({
      rangeDays: days,
      denominator: incidents.length,
      scope: 'Non-demo cases created in the selected window. Residents cannot see personal identifiers; sparse ward groups (<3 cases) are suppressed.',
      submitted: incidents.length,
      unresolved: incidents.filter((i) => i.status !== 'closed').length,
      independentlyConfirmed: confirmed + adminVerified,
      residentConfirmed: confirmed,
      adminVerified,
      disputed,
      overdue,
      followUpRecurrence,
      withRecordedAction: actionSet.size,
      administrativeClosures: incidents.filter((i) => i.status === 'closed').length - confirmed - adminVerified,
      medianResponseMinutes: median(responseMinutes),
      medianResponseAfterDueMinutes: median(responseTimes),
      medianResolutionHours: median(resolutionTimes),
      satisfactionVoluntary: confirmed + disputed > 0 ? +(confirmed / (confirmed + disputed)).toFixed(2) : null,
      coverage: {
        withDepartmentOps: scopedOps.length,
        withResolutionRecord: scopedRes.length,
        limitedData: incidents.length < 5,
      },
      wards,
      generatedAt: new Date().toISOString(),
    });
  } catch {
    return fail('Could not compute public analytics.', 500, 'INTERNAL');
  }
}
