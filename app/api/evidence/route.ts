import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getAdminSupabase } from '@/lib/supabase/server';
import { getServerEnv } from '@/lib/env';
import { getAuthenticatedUser } from '@/lib/auth';
import { DbError, getIncident, recordCaseEvidence } from '@/lib/db';
import { logger } from '@/lib/logger';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_BYTES = 10 * 1024 * 1024;

function extForMime(mime: string): string {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'pdf';
}

/**
 * POST /api/evidence
 * Server-mediated private evidence upload to Supabase Storage.
 * Validates MIME type, size, and ownership; writes randomized storage key; stores metadata only.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return fail('Please sign in to upload private evidence files.', 401, 'UNAUTHORIZED');
  }

  const adminDb = getAdminSupabase();
  if (!adminDb) {
    return fail('Private evidence storage is not configured on the server.', 503, 'UNAVAILABLE');
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return fail('Expected multipart/form-data upload.', 400, 'VALIDATION');
  }

  const file = formData.get('file');
  const incidentId = String(formData.get('incidentId') ?? '').trim();

  if (!(file instanceof File)) {
    return fail('Missing file field.', 400, 'VALIDATION');
  }
  if (!incidentId) {
    return fail('incidentId is required to attach evidence.', 400, 'VALIDATION');
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return fail('Unsupported file type. Allowed: JPEG, PNG, WebP, or PDF.', 400, 'VALIDATION');
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return fail('File must be between 1 byte and 10 MB.', 400, 'VALIDATION');
  }

  let existing: Awaited<ReturnType<typeof getIncident>>;
  try {
    existing = await getIncident(incidentId);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    logger.error('Failed to look up incident for evidence upload', {
      incidentId,
      error: err instanceof Error ? err.message : String(err),
    });
    return fail('Failed to verify incident.', 500, 'INTERNAL');
  }
  if (!existing) {
    return fail('Incident not found.', 404, 'NOT_FOUND');
  }
  const isAllowed =
    user.role === 'officer' ||
    user.role === 'admin' ||
    (existing.incident.reporterId && existing.incident.reporterId === user.id);

  if (!isAllowed) {
    return fail('Forbidden: You cannot attach evidence to another user’s case.', 403, 'FORBIDDEN');
  }

  const env = getServerEnv();
  const bucket = env.SUPABASE_EVIDENCE_BUCKET || 'case-evidence';
  const storageKey = `${incidentId}/${randomUUID()}.${extForMime(file.type)}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const isWebp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  const isPdf =
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d;

  const signatureMatches =
    (file.type === 'image/jpeg' && isJpeg) ||
    (file.type === 'image/png' && isPng) ||
    (file.type === 'image/webp' && isWebp) ||
    (file.type === 'application/pdf' && isPdf);

  if (!signatureMatches) {
    return fail('File content does not match the declared file type.', 400, 'VALIDATION');
  }

  const { error: uploadErr } = await adminDb.storage
    .from(bucket)
    .upload(storageKey, bytes, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    return fail(
      'Storage upload failed. Ensure the private "case-evidence" bucket exists in Supabase.',
      503,
      'STORAGE_ERROR'
    );
  }

  try {
    const meta = await recordCaseEvidence({
      incidentId,
      uploaderId: user.id,
      storageKey,
      originalName: file.name,
      mediaType: file.type,
      sizeBytes: file.size,
    });
    return ok(meta, 'Uploaded', 201);
  } catch (err) {
    // Clean up orphaned object if metadata save failed
    await adminDb.storage.from(bucket).remove([storageKey]).catch(() => null);
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to save evidence metadata.', 500, 'INTERNAL');
  }
}
