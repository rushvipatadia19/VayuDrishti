import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { addSupport, supportCounts, vdDb } from '@/lib/vd';
import { getIncident } from '@/lib/db';
import { createAlert } from '@/lib/vd';

export const dynamic = 'force-dynamic';

/** GET /api/incidents/[id]/support — corroboration count and whether the viewer corroborated. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getAuthenticatedUser(req);
  const db = vdDb();
  if (!db) return ok({ count: 0, mine: false });
  const counts = await supportCounts([id]);
  let mine = false;
  if (user) {
    const { data } = await db.from('vd_support').select('incident_id').eq('incident_id', id).eq('user_id', user.id).maybeSingle();
    mine = Boolean(data);
  }
  return ok({ count: counts.get(id) ?? 0, mine });
}

/** POST /api/incidents/[id]/support — one "I noticed this too" per verified user. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Please sign in to corroborate a report.', 401, 'UNAUTHORIZED');
  const { id } = await params;
  const existing = await getIncident(id).catch(() => null);
  if (!existing) return fail('Case not found.', 404, 'NOT_FOUND');
  if (existing.incident.reporterId === user.id) {
    return fail('You cannot corroborate your own report.', 400, 'VALIDATION');
  }
  const res = await addSupport(id, user.id);
  if (res.error) {
    if (res.code === 'DUPLICATE') return fail(res.error, 409, 'DUPLICATE');
    const unavailable = res.code === 'UNAVAILABLE' || res.code === 'SCHEMA_MISSING';
    if (res.error.toLowerCase().includes('relation') || res.error.toLowerCase().includes('schema')) {
      return fail('Corroboration requires migration 008.', 503, 'SCHEMA_MISSING');
    }
    if (!unavailable) return fail(res.error, 500, res.code);
    return fail(res.error, 503, res.code);
  }
  const counts = await supportCounts([id]);
  if (existing.incident.assignedOfficerId) {
    await createAlert({
      userId: existing.incident.assignedOfficerId,
      kind: 'corroboration',
      message: `A resident corroborated report "${existing.incident.title.slice(0, 80)}" (${counts.get(id) ?? 1} total).`,
      dedupeKey: `support:${id}:${counts.get(id) ?? 1}`,
    });
  }
  return ok({ count: counts.get(id) ?? 1, mine: true }, 'Corroboration recorded', 201);
}
