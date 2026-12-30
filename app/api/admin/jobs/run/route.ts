import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import {
  runJobExclusive,
  escalateOverdueCases,
  escalatePendingResolutions,
  generateWatchlistAlerts,
  purgeExpiredOfficerCards,
} from '@/lib/vd';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

async function executeJobs(req: NextRequest) {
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
  const idPurge = await runJobExclusive('officer-id-purge', 'interval', async () => purgeExpiredOfficerCards());

  logger.info('Job run completed', {
    escalationRan: escalation.ran,
    remindersRan: reminders.ran,
    watchlistsRan: watchlists.ran,
    idPurgeRan: idPurge.ran,
  });

  return ok({
    escalation: escalation.result ?? null,
    escalationRan: escalation.ran,
    reminders: reminders.result ?? null,
    remindersRan: reminders.ran,
    watchlists: watchlists.result ?? null,
    watchlistsRan: watchlists.ran,
    idPurge: idPurge.result ?? null,
    idPurgeRan: idPurge.ran,
    ranAt: new Date().toISOString(),
  });
}

/**
 * GET /api/admin/jobs/run — used by Vercel Cron (sends GET with Authorization: Bearer CRON_SECRET).
 */
export async function GET(req: NextRequest) {
  return executeJobs(req);
}

/**
 * POST /api/admin/jobs/run — used by the admin "Run jobs now" button or manual worker calls.
 */
export async function POST(req: NextRequest) {
  return executeJobs(req);
}
