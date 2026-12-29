import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, listOfficerQueue } from '@/lib/db';
import { OfficerQueueQuerySchema } from '@/lib/schemas';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { demoListOfficerQueue } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) {
    return fail('Unauthorized: Please sign in.', 401, 'UNAUTHORIZED');
  }
  if (!isOfficerOrAdmin(user.role)) {
    return fail('Forbidden: Officer or admin role required.', 403, 'FORBIDDEN');
  }

  const sp = req.nextUrl.searchParams;
  const parsed = OfficerQueueQuerySchema.safeParse({
    tab: sp.get('tab') ?? 'all',
    category: sp.get('category') ?? 'all',
    assigned: sp.get('assigned') ?? 'all',
    stationId: sp.get('stationId') ?? undefined,
    sort: sp.get('sort') ?? 'priority',
    q: sp.get('q') ?? '',
    page: sp.get('page') ?? 1,
    pageSize: sp.get('pageSize') ?? 20,
  });

  if (!parsed.success) {
    return fail('Invalid queue query parameters.', 400, 'VALIDATION');
  }

  if (user.isDemoSession) {
    return ok(demoListOfficerQueue({ viewerId: user.id, ...parsed.data }));
  }

  try {
    const data = await listOfficerQueue({
      viewerId: user.id,
      ...parsed.data,
    });
    return ok(data);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to load officer case queue.', 500, 'INTERNAL');
  }
}
