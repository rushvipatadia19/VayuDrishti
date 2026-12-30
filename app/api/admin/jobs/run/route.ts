import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { runJobExclusive, escalateOverdueCases, escalatePendingResolutions, generateWatchlistAlerts } from '@/lib/vd';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/jobs/run
 * Authenticated worker entry (admin session or CRON_SECRET bearer for scheduled hosting).
 * Uses vd_jobs leases/deduplication; safe to call repeatedly.
 */
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization') || '';
  const authorizedByCron = Boolean(cronSecret && cronSecret.length >= 16 && auth === `Bearer ${cronSecret}`);
  if (!authorizedByCron) {
    const user = await getAuthenticatedUser(req);
    if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
    if (user.role !== 'admin') return fail('Admin or worker secret required.', 403, 'FORBIDDEN');
  }

  const escalation = await runJobExclusive('response-escalation', 'interval', async () => escalateOverdueCases());
  const reminders = await runJobExclusive('resolution-reminders', 'interval', async () => escalatePendingResolutions());
  const watchlists = await runJobExclusive('watchlist-alerts', 'interval', async () => generateWatchlistAlerts());
  logger.info('Manual job run completed', { escalationRan: escalation.ran, remindersRan: reminders.ran, watchlistsRan: watchlists.ran });
  return ok({
    escalation: escalation.result ?? null,
    escalationRan: escalation.ran,
    reminders: reminders.result ?? null,
    remindersRan: reminders.ran,
    watchlists: watchlists.result ?? null,
    watchlistsRan: watchlists.ran,
    ranAt: new Date().toISOString(),
  });
}
