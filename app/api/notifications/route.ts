import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, listUserNotifications, markNotificationsRead } from '@/lib/db';
import { getDemoOrAuthUser } from '@/lib/auth';
import { demoListNotifications, demoMarkNotificationsRead } from '@/lib/demo/store';
import { listAlerts, markAlertsRead } from '@/lib/vd';
import type { NotificationItem } from '@/lib/types';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');

  if (user.isDemoSession) {
    return ok(demoListNotifications(user.id));
  }

  try {
    const data = await listUserNotifications(user.id);
    const alerts = await listAlerts(user.id).catch(() => []);
    const alertItems: NotificationItem[] = alerts.map((a) => ({
      id: a.id,
      incidentId: '',
      incidentTitle: a.kind.replace(/_/g, ' '),
      kind: a.kind,
      message: a.message,
      createdAt: a.createdAt,
      read: Boolean(a.readAt),
    }));
    if (alertItems.length === 0) return ok(data);
    const merged = [...data.items, ...alertItems].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 40);
    const unreadAlertCount = alertItems.filter((a) => !a.read).length;
    return ok({ items: merged, unreadCount: data.unreadCount + unreadAlertCount, schemaReady: data.schemaReady });
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    logger.error('Failed to list notifications', { error: err instanceof Error ? err.message : String(err) });
    return fail('Failed to load notifications.', 500, 'INTERNAL');
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');

  let ids: string[] | undefined;
  let markAll = false;
  const raw = await req.text();

  if (!raw.trim()) {
    return fail('Provide { ids: string[] } or { markAll: true }.', 400, 'VALIDATION');
  }

  let body: { ids?: unknown; markAll?: unknown };
  try {
    body = JSON.parse(raw) as { ids?: unknown; markAll?: unknown };
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }

  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return fail('Invalid notification update payload.', 400, 'VALIDATION');
  }

  if (Array.isArray(body.ids)) {
    ids = body.ids.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    if (ids.length === 0) {
      return fail('Provide at least one valid notification id.', 400, 'VALIDATION');
    }
  } else if (body.markAll === true || Object.keys(body).length === 0) {
    markAll = true;
  } else {
    return fail('Provide { ids: string[] } or { markAll: true }.', 400, 'VALIDATION');
  }

  if (user.isDemoSession) {
    demoMarkNotificationsRead(user.id, markAll ? undefined : ids);
    return ok({ updated: true, ...demoListNotifications(user.id) });
  }

  try {
    await markNotificationsRead(user.id, markAll ? undefined : ids);
    await markAlertsRead(user.id, markAll ? undefined : ids).catch(() => null);
    return ok({ updated: true, ...(await listUserNotifications(user.id)) });
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    logger.error('Failed to update notifications', { error: err instanceof Error ? err.message : String(err) });
    return fail('Failed to update notifications.', 500, 'INTERNAL');
  }
}
