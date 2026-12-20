import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, getIncident, toPublicTrackSummary } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * GET /api/incidents/[id]/track
 * Public-safe complaint progress lookup by reference ID.
 * Never returns reporter ID, exact coordinates, private narrative, photos, or internal notes.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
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
