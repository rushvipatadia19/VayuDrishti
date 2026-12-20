import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { resetDemoWorkspace } from '@/lib/demo/store';

/**
 * POST /api/demo/reset
 * Restricted server-controlled demo reset — NEVER exposed to ordinary public demo sessions in production.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.DEMO_RESET_SECRET;
  const provided = req.headers.get('x-demo-reset-secret');

  if (process.env.NODE_ENV === 'production') {
    if (!secret || provided !== secret) {
      return fail('Forbidden: Demo reset requires a valid server reset secret.', 403, 'FORBIDDEN');
    }
  } else if (secret && provided !== secret) {
    return fail('Forbidden: Invalid reset secret.', 403, 'FORBIDDEN');
  }

  const ws = resetDemoWorkspace();
  return ok({
    reset: true,
    seedVersion: ws.seedVersion,
    incidentsCount: ws.incidents.length,
    tasksCount: ws.tasks.length,
    notificationsCount: ws.notifications.length,
    readingsCount: ws.readings.length,
  });
}
