import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase/server';
import { vdDb } from '@/lib/vd';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/officer-requests/[id]/card
 * Returns a short-lived signed URL for the private department card.
 * Only verified admins can inspect it, and every access is logged (no tokens/URLs).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (user.role !== 'admin') return fail('Admin role required.', 403, 'FORBIDDEN');

  const db = vdDb();
  const adminDb = getAdminSupabase();
  if (!db || !adminDb) return fail('Storage unavailable', 503, 'UNAVAILABLE');

  const { id } = await params;
  const { data: request, error } = await db
    .from('vd_officer_requests')
    .select('id, object_key, status')
    .eq('id', id)
    .maybeSingle();
  if (error || !request) return fail('Application not found.', 404, 'NOT_FOUND');
  const objectKey = (request as { object_key?: string | null }).object_key;
  if (!objectKey) return fail('No department card is stored for this application.', 404, 'NOT_FOUND');

  const { data: signed, error: signErr } = await adminDb.storage.from('officer-ids').createSignedUrl(objectKey, 120);
  if (signErr || !signed?.signedUrl) return fail('Could not create a temporary card link.', 500, 'STORAGE_ERROR');

  logger.info('Officer card accessed', { adminId: user.id, requestId: id });

  const lower = objectKey.toLowerCase();
  const isPdf = lower.endsWith('.pdf');
  const mediaType = isPdf
    ? 'application/pdf'
    : lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';

  return ok({ signedUrl: signed.signedUrl, expiresInSeconds: 120, isPdf, mediaType });
}
