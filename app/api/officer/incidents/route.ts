import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, listOfficerQueue } from '@/lib/db';
import { OfficerQueueQuerySchema } from '@/lib/schemas';
import { getAuthenticatedUser, isOfficerOrAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/officer/incidents
 * Verified officer/admin operational queue with full-dataset counts, filters, priority ordering & pagination.
 */
export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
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
    sort: sp.get('sort') ?? 'priority',
    q: sp.get('q') ?? '',
    page: sp.get('page') ?? 1,
    pageSize: sp.get('pageSize') ?? 20,
  });

  if (!parsed.success) {
    return fail('Invalid queue query parameters.', 400, 'VALIDATION');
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
