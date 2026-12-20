import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, listReporterIncidents } from '@/lib/db';
import { getDemoOrAuthUser } from '@/lib/auth';
import { demoListReporterIncidents } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) {
    return fail('Authentication required to view your reports.', 401, 'UNAUTHORIZED');
  }

  if (user.isDemoSession) {
    return ok(demoListReporterIncidents(user.id));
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
