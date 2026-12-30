import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { listOfficerRequests } from '@/lib/vd';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (user.role !== 'admin') return fail('Admin role required.', 403, 'FORBIDDEN');
  const requests = await listOfficerRequests();
  return ok(requests);
}
