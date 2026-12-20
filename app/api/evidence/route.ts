import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getAdminSupabase } from '@/lib/supabase/server';
import { getServerEnv } from '@/lib/env';
import { getAuthenticatedUser } from '@/lib/auth';
import { DbError, getIncident, recordCaseEvidence } from '@/lib/db';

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

  const existing = await getIncident(incidentId);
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
