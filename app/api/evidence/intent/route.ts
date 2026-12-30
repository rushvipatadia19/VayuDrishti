import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getAdminSupabase } from '@/lib/supabase/server';
import { getServerEnv } from '@/lib/env';
import { getAuthenticatedUser, isOfficerOrAdmin } from '@/lib/auth';
import { DbError, getIncident } from '@/lib/db';
import { createUploadIntentRow } from '@/lib/vd';
import { MAX_EVIDENCE_BYTES } from '@/lib/evidence';

const IntentSchema = z.object({
  incidentId: z.string().trim().min(1),
  purpose: z.enum(['report', 'resolution', 'inspection']).default('report'),
  fileName: z.string().trim().max(200),
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  sizeBytes: z.number().int().min(1).max(MAX_EVIDENCE_BYTES),
});

/**
 * POST /api/evidence/intent
 * Issues an owner-scoped, short-lived signed upload URL into a random quarantine key.
 * The object is not readable until finalized and validated by the server.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Please sign in to upload evidence.', 401, 'UNAUTHORIZED');
  const adminDb = getAdminSupabase();
  if (!adminDb) return fail('Storage is not configured.', 503, 'UNAVAILABLE');

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }
  const parsed = IntentSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid upload request.', 400, 'VALIDATION');
  const { incidentId, purpose, mediaType, sizeBytes } = parsed.data;

  if (purpose === 'resolution' && user.role === 'resident') {
    return fail('Only assigned staff can upload resolution proof.', 403, 'FORBIDDEN');
  }

  let existing: Awaited<ReturnType<typeof getIncident>>;
  try {
    existing = await getIncident(incidentId);
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to verify incident.', 500, 'INTERNAL');
  }
  if (!existing) return fail('Incident not found.', 404, 'NOT_FOUND');
  const isStaff = isOfficerOrAdmin(user.role);
  const isOwner = Boolean(existing.incident.reporterId && existing.incident.reporterId === user.id);
  if (!isStaff && !isOwner) return fail('You cannot attach evidence to this case.', 403, 'FORBIDDEN');

  const env = getServerEnv();
  const bucket = env.SUPABASE_EVIDENCE_BUCKET || 'case-evidence';
  // Random quarantine key; never derived from client-provided paths.
  const objectKey = `quarantine/${user.id}/${randomUUID()}`;

  const created = await createUploadIntentRow({
    ownerId: user.id,
    incidentId,
    purpose,
    bucket,
    objectKey,
    ttlMinutes: 15,
  });
  if (!created.upload) return fail(created.error || 'Could not start upload.', created.code === 'SCHEMA_MISSING' ? 503 : 500, created.code);

  const { data: signed, error: signErr } = await adminDb.storage.from(bucket).createSignedUploadUrl(objectKey, { upsert: false });
  if (signErr || !signed) {
    return fail('Could not create a signed upload URL. Check bucket permissions.', 503, 'STORAGE_ERROR');
  }

  return ok({
    uploadId: created.upload.id,
    bucket,
    path: signed.path,
    token: signed.token,
    mediaType,
    sizeBytes,
    expiresAt: created.upload.expiresAt,
  }, 'Upload intent created', 201);
}
