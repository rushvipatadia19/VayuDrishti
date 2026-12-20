import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, getStations } from '@/lib/db';
import { getDemoUserFromRequest } from '@/lib/demo/auth';
import { demoGetStations } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (getDemoUserFromRequest(req)) {
    return ok(demoGetStations());
  }

  try {
    const stations = await getStations();
    return ok(stations);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to load monitoring stations.', 500, 'INTERNAL');
  }
}
