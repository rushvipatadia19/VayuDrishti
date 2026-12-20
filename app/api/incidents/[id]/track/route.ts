import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, getIncident, toPublicTrackSummary } from '@/lib/db';
import { getDemoUserFromRequest } from '@/lib/demo/auth';
import { demoGetIncident } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // Check demo workspace first for demo-case-* IDs or active demo sessions
  const demoUser = getDemoUserFromRequest(req);
  if (demoUser || id.startsWith('demo-case-')) {
    const demoRes = demoGetIncident(id);
    if (demoRes) {
      return ok(toPublicTrackSummary(demoRes.incident, demoRes.events));
    }
    if (demoUser) {
      return fail('No complaint found matching that reference ID.', 404, 'NOT_FOUND');
    }
  }

  try {
    const result = await getIncident(id);
    if (!result) {
      return fail('No complaint found matching that reference ID.', 404, 'NOT_FOUND');
    }
    return ok(toPublicTrackSummary(result.incident, result.events));
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to look up complaint status.', 500, 'INTERNAL');
  }
}
