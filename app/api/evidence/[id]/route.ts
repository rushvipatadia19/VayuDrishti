import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getAdminSupabase } from '@/lib/supabase/server';
import { getServerEnv } from '@/lib/env';
import { getAuthenticatedUser, isOfficerOrAdmin } from '@/lib/auth';
import { DbError, getIncident } from '@/lib/db';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * GET /api/evidence/[id]
 * Returns a short-lived signed URL (5 minutes) ONLY to the owning reporter or verified officer/admin.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');

  const adminDb = getAdminSupabase();
  if (!adminDb) return fail('Storage unavailable', 503, 'UNAVAILABLE');

  const { id } = await params;
  const { data: ev, error } = await adminDb
    .from('case_evidence')
    .select('id, incident_id, storage_key, original_name, media_type, verification_state')
    .eq('id', id)
    .maybeSingle();

  if (error || !ev) {
    return fail('Evidence record not found.', 404, 'NOT_FOUND');
  }

  let caseData: Awaited<ReturnType<typeof getIncident>>;
  try {
    caseData = await getIncident(ev.incident_id);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    logger.error('Failed to look up incident for evidence download', {
      evidenceId: id,
      incidentId: ev.incident_id,
      error: err instanceof Error ? err.message : String(err),
    });
    return fail('Failed to verify case.', 500, 'INTERNAL');
  }
  if (!caseData) return fail('Case not found.', 404, 'NOT_FOUND');

  const canRead =
    isOfficerOrAdmin(user.role) ||
    (caseData.incident.reporterId && caseData.incident.reporterId === user.id);

  if (!canRead) {
    return fail('Forbidden', 403, 'FORBIDDEN');
  }

  const env = getServerEnv();
  const bucket = env.SUPABASE_EVIDENCE_BUCKET || 'case-evidence';
  const { data: signed, error: signErr } = await adminDb.storage
    .from(bucket)
    .createSignedUrl(ev.storage_key, 300);

  if (signErr || !signed?.signedUrl) {
    return fail('Could not generate temporary download link.', 500, 'STORAGE_ERROR');
  }

  return ok({
    id: ev.id,
    originalName: ev.original_name,
    mediaType: ev.media_type,
    verificationState: ev.verification_state,
    signedUrl: signed.signedUrl,
    expiresInSeconds: 300,
  });
}
