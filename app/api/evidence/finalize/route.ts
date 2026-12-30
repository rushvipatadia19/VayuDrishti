import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getAdminSupabase } from '@/lib/supabase/server';
import { getServerEnv } from '@/lib/env';
import { getAuthenticatedUser, isOfficerOrAdmin } from '@/lib/auth';
import { DbError, getIncident, recordCaseEvidence } from '@/lib/db';
import { getUploadRow, markUploadUsed } from '@/lib/vd';
import { validateEvidenceBytes, extForMediaType, MAX_EVIDENCE_BYTES } from '@/lib/evidence';

const FinalizeSchema = z.object({
  uploadId: z.string().uuid(),
  originalName: z.string().trim().max(200).optional(),
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']).optional(),
});

/**
 * POST /api/evidence/finalize
 * Owner-scoped finalization. Downloads the quarantine object, checks signature, dimensions,
 * strips metadata, writes to a fresh private key with no overwrite, and records metadata once.
 * Retrying with the same uploadId returns the existing record safely.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Please sign in.', 401, 'UNAUTHORIZED');
  const adminDb = getAdminSupabase();
  if (!adminDb) return fail('Storage is not configured.', 503, 'UNAVAILABLE');

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }
  const parsed = FinalizeSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid finalize request.', 400, 'VALIDATION');

  const upload = await getUploadRow(parsed.data.uploadId);
  if (!upload) return fail('Upload intent not found.', 404, 'NOT_FOUND');
  if (upload.ownerId !== user.id) return fail('Forbidden', 403, 'FORBIDDEN');
  if (upload.purpose === 'officer_id') return fail('Use the officer application endpoint to finalize an ID card.', 400, 'VALIDATION');
  if (upload.usedAt) {
    // Idempotent retry: return the single metadata record created for this upload.
    const { data: existing } = await adminDb
      .from('case_evidence')
      .select('*')
      .eq('upload_id', upload.id)
      .maybeSingle();
    if (existing) return ok(existing);
    return fail('This upload was already consumed.', 409, 'CONFLICT');
  }
  if (Date.parse(upload.expiresAt) < Date.now()) {
    return fail('Upload intent expired. Start a new upload.', 410, 'EXPIRED');
  }
  if (!upload.incidentId) return fail('Upload is not linked to a case.', 400, 'VALIDATION');

  let existing: Awaited<ReturnType<typeof getIncident>>;
  try {
    existing = await getIncident(upload.incidentId);
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to verify case.', 500, 'INTERNAL');
  }
  if (!existing) return fail('Case not found.', 404, 'NOT_FOUND');
  const isStaff = isOfficerOrAdmin(user.role);
  const isOwner = Boolean(existing.incident.reporterId && existing.incident.reporterId === user.id);
  if (!isStaff && !isOwner) return fail('Forbidden', 403, 'FORBIDDEN');
  if (upload.purpose === 'resolution' && user.role === 'resident') return fail('Forbidden', 403, 'FORBIDDEN');

  const { data: downloaded, error: dlErr } = await adminDb.storage.from(upload.bucket).download(upload.objectKey);
  if (dlErr || !downloaded) {
    return fail('Uploaded file was not found in quarantine. Retry the upload.', 400, 'NOT_UPLOADED');
  }
  const raw = new Uint8Array(await downloaded.arrayBuffer());
  const validation = validateEvidenceBytes(raw, parsed.data.mediaType || '', MAX_EVIDENCE_BYTES);
  if (!validation.ok) {
    await adminDb.storage.from(upload.bucket).remove([upload.objectKey]).catch(() => null);
    return fail(`${validation.error} (stage: ${validation.stage})`, 400, validation.code);
  }

  const env = getServerEnv();
  const finalBucket = env.SUPABASE_EVIDENCE_BUCKET || 'case-evidence';
  const finalKey = `${upload.incidentId}/${randomUUID()}.${extForMediaType(validation.mediaType)}`;
  const { error: upErr } = await adminDb.storage.from(finalBucket).upload(finalKey, validation.bytes, {
    contentType: validation.mediaType,
    upsert: false,
  });
  if (upErr) {
    return fail('Could not store the processed file.', 503, 'STORAGE_ERROR');
  }

  try {
    const meta = await recordCaseEvidence({
      incidentId: upload.incidentId,
      uploaderId: user.id,
      storageKey: finalKey,
      originalName: (parsed.data.originalName || 'evidence').replace(/[^\w.\-() ]/g, '').slice(0, 180) || 'evidence',
      mediaType: validation.mediaType,
      sizeBytes: validation.sizeBytes,
      purpose: upload.purpose,
      uploadId: upload.id,
    });
    await markUploadUsed(upload.id);
    await adminDb.storage.from(upload.bucket).remove([upload.objectKey]).catch(() => null);
    return ok({ ...meta, metadataStripped: validation.metadataStripped }, 'Upload finalized', 201);
  } catch (err) {
    await adminDb.storage.from(finalBucket).remove([finalKey]).catch(() => null);
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to save evidence metadata.', 500, 'METADATA_ERROR');
  }
}
