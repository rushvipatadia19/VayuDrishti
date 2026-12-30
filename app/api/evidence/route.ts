import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getAdminSupabase } from '@/lib/supabase/server';
import { getServerEnv } from '@/lib/env';
import { getAuthenticatedUser, isOfficerOrAdmin } from '@/lib/auth';
import { DbError, getIncident, recordCaseEvidence } from '@/lib/db';
import { validateEvidenceBytes, sanitizeFileName, extForMediaType, MAX_EVIDENCE_BYTES } from '@/lib/evidence';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const maxDuration = 30;

const PURPOSES = new Set(['report', 'resolution', 'inspection']);

/**
 * POST /api/evidence
 * Small-file private upload path (multipart). Large files use POST /api/evidence/intent + finalize.
 * Validates signature, dimensions, size, strips EXIF/geotag metadata, then stores metadata.
 */
export async function POST(req: NextRequest) {
  const requestId = randomUUID().slice(0, 8);
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return fail('Please sign in to upload private evidence files.', 401, 'UNAUTHORIZED');
  }

  const adminDb = getAdminSupabase();
  if (!adminDb) {
    return fail('Private evidence storage is not configured on the server.', 503, 'UNAVAILABLE');
  }

  const contentLength = Number(req.headers.get('content-length') || 0);
  if (contentLength > MAX_EVIDENCE_BYTES + 64 * 1024) {
    return fail('Upload is too large for the direct route. Use the signed upload path.', 413, 'PAYLOAD_TOO_LARGE');
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return fail('Expected multipart/form-data upload.', 400, 'VALIDATION');
  }

  const file = formData.get('file');
  const incidentId = String(formData.get('incidentId') ?? '').trim();
  const purposeRaw = String(formData.get('purpose') ?? 'report').trim();
  const purposes = purposeRaw === 'resolution' || purposeRaw === 'inspection' ? purposeRaw : 'report';

  if (!PURPOSES.has(purposes)) {
    return fail('Invalid upload purpose.', 400, 'VALIDATION');
  }
  if (!(file instanceof File)) {
    return fail('Missing file field.', 400, 'VALIDATION');
  }
  if (!incidentId) {
    return fail('incidentId is required to attach evidence.', 400, 'VALIDATION');
  }
  if (purposes === 'resolution' && user.role === 'resident') {
    return fail('Only assigned staff can upload after-photo resolution proof.', 403, 'FORBIDDEN');
  }

  let existing: Awaited<ReturnType<typeof getIncident>>;
  try {
    existing = await getIncident(incidentId);
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    logger.error('Failed to look up incident for evidence upload', { requestId, error: (err as Error).message });
    return fail('Failed to verify incident.', 500, 'INTERNAL');
  }
  if (!existing) return fail('Incident not found.', 404, 'NOT_FOUND');

  const isStaff = isOfficerOrAdmin(user.role);
  const isOwner = Boolean(existing.incident.reporterId && existing.incident.reporterId === user.id);
  if (!isStaff && !isOwner) {
    return fail('You cannot attach evidence to another user’s case.', 403, 'FORBIDDEN');
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const validation = validateEvidenceBytes(rawBytes, file.type, MAX_EVIDENCE_BYTES);
  if (!validation.ok) {
    return fail(`${validation.error} (stage: ${validation.stage})`, 400, validation.code);
  }

  const env = getServerEnv();
  const bucket = env.SUPABASE_EVIDENCE_BUCKET || 'case-evidence';
  const storageKey = `${incidentId}/${randomUUID()}.${extForMediaType(validation.mediaType)}`;

  const { error: uploadErr } = await adminDb.storage.from(bucket).upload(storageKey, validation.bytes, {
    contentType: validation.mediaType,
    upsert: false,
  });
  if (uploadErr) {
    logger.warn('Evidence storage upload failed', { requestId, stage: 'storage', status: (uploadErr as { statusCode?: string }).statusCode });
    return fail('Storage upload failed. Check the private case-evidence bucket, MIME rules and quotas.', 503, 'STORAGE_ERROR');
  }

  try {
    const meta = await recordCaseEvidence({
      incidentId,
      uploaderId: user.id,
      storageKey,
      originalName: sanitizeFileName(file.name),
      mediaType: validation.mediaType,
      sizeBytes: validation.sizeBytes,
      purpose: purposes,
    });
    return ok({ ...meta, requestId, metadataStripped: validation.metadataStripped }, 'Uploaded', 201);
  } catch (err) {
    await adminDb.storage.from(bucket).remove([storageKey]).catch(() => null);
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    logger.error('Evidence metadata write failed', { requestId, stage: 'metadata' });
    return fail('Failed to save evidence metadata.', 500, 'METADATA_ERROR');
  }
}
