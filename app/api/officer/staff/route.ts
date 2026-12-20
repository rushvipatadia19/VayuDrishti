import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, listStaffProfiles } from '@/lib/db';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { demoListStaff } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (!isOfficerOrAdmin(user.role)) return fail('Forbidden', 403, 'FORBIDDEN');

  if (user.isDemoSession) {
    return ok(demoListStaff());
  }

  try {
    const staff = await listStaffProfiles();
    return ok(staff);
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to load staff directory.', 500, 'INTERNAL');
  }
}
