import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { listUserNotifications, markNotificationsRead } from '@/lib/db';
import { getDemoOrAuthUser } from '@/lib/auth';
import { demoListNotifications, demoMarkNotificationsRead } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');

  if (user.isDemoSession) {
    return ok(demoListNotifications(user.id));
  }

  const data = await listUserNotifications(user.id);
  return ok(data);
}

export async function PATCH(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');

  let ids: string[] | undefined;
  try {
    const body = (await req.json()) as { ids?: unknown };
    if (Array.isArray(body?.ids)) {
      ids = body.ids.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    // Allow empty body to mark all read
  }

  if (user.isDemoSession) {
    demoMarkNotificationsRead(user.id, ids);
    return ok({ updated: true, ...demoListNotifications(user.id) });
  }

  await markNotificationsRead(user.id, ids);
  return ok({ updated: true, ...(await listUserNotifications(user.id)) });
}
