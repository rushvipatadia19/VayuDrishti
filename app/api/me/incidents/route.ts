import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, listReporterIncidents } from '@/lib/db';
import { getAuthenticatedUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/me/incidents
 * Returns only incidents owned by the verified authenticated user.
 */
export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return fail('Authentication required to view your reports.', 401, 'UNAUTHORIZED');
  }

  try {
    const mine = await listReporterIncidents(user.id);
    return ok(mine);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to load your reports.', 500, 'INTERNAL');
  }
}
