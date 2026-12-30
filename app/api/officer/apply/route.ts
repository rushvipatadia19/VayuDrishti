import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase/server';
import { getServerEnv } from '@/lib/env';
import {
  createOfficerApplication,
  getMyOfficerRequest,
  listDepartments,
  vdDb,
  createAlert,
} from '@/lib/vd';
import { OFFICER_POLICY } from '@/lib/casePolicy';
import { validateEvidenceBytes, sanitizeFileName, extForMediaType } from '@/lib/evidence';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ApplicationSchema = z.object({
  departmentId: z.string().uuid('Select a department.'),
  workEmail: z.string().email('Enter a valid work email address.'),
  jurisdiction: z.string().trim().min(2, 'Enter your declared jurisdiction.').max(160),
  consent: z.literal('true', { message: 'Consent is required to verify your department card.' }),
});

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  const [departments, request] = await Promise.all([listDepartments(), getMyOfficerRequest(user.id)]);
  return ok({ departments, request, role: user.role });
}

/**
 * POST /api/officer/apply
 * Accepts a verified officer application with a private department ID card.
 * New applicants keep resident rights until a separate admin approves.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Please sign in as a resident to apply.', 401, 'UNAUTHORIZED');
  if (user.role === 'officer') return fail('This account is already an officer.', 409, 'ALREADY_OFFICER');

  const adminDb = getAdminSupabase();
  if (!adminDb) return fail('Storage is not configured.', 503, 'UNAVAILABLE');

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return fail('Expected multipart/form-data application.', 400, 'VALIDATION');
  }
  const parsed = ApplicationSchema.safeParse({
    departmentId: String(formData.get('departmentId') ?? ''),
    workEmail: String(formData.get('workEmail') ?? ''),
    jurisdiction: String(formData.get('jurisdiction') ?? ''),
    consent: String(formData.get('consent') ?? ''),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid application.', 400, 'VALIDATION');
  const card = formData.get('card');
  if (!(card instanceof File)) return fail('Upload a department ID card (JPEG, PNG, WebP or PDF).', 400, 'VALIDATION');

  const raw = new Uint8Array(await card.arrayBuffer());
  if (raw.length > OFFICER_POLICY.idCardMaxBytes) {
    return fail('Department card must be 5 MB or smaller.', 400, 'VALIDATION');
  }
  const validation = validateEvidenceBytes(raw, card.type, OFFICER_POLICY.idCardMaxBytes);
  if (!validation.ok) {
    return fail(`${validation.error} (stage: ${validation.stage})`, 400, 'VALIDATION');
  }

  const env = getServerEnv();
  const bucket = 'officer-ids';
  const objectKey = `${user.id}/${randomUUID()}.${extForMediaType(validation.mediaType)}`;
  const { error: upErr } = await adminDb.storage.from(bucket).upload(objectKey, validation.bytes, {
    contentType: validation.mediaType,
    upsert: false,
  });
  if (upErr) {
    return fail('Could not store the department card in the private officer-ids bucket.', 503, 'STORAGE_ERROR');
  }

  const created = await createOfficerApplication({
    applicantId: user.id,
    departmentId: parsed.data.departmentId,
    objectKey,
  });
  if (!created.request) {
    await adminDb.storage.from(bucket).remove([objectKey]).catch(() => null);
    return fail(created.error || 'Could not submit application.', created.code === 'CONFLICT' ? 409 : 400, created.code);
  }

  // Store declared work email/jurisdiction in the review log? Keep it in a safe metadata alert message only.
  await adminDb
    .from('vd_officer_requests')
    .update({
      reason: `Declared work email: ${parsed.data.workEmail}; jurisdiction: ${parsed.data.jurisdiction}`,
      purge_after: new Date(Date.now() + OFFICER_POLICY.idCardRetentionDays * 86400_000).toISOString(),
    })
    .eq('id', created.request.id)
    .then(() => null, () => null);

  const db = vdDb();
  if (db) {
    const { data: admins } = await db.from('profiles').select('id').eq('role', 'admin').eq('is_demo', false);
    for (const admin of (admins || []) as { id: string }[]) {
      await createAlert({
        userId: admin.id,
        kind: 'officer_application',
        message: `New officer application from ${user.email || 'a resident'} (${sanitizeFileName(card.name)}). Review in Admin.`,
        dedupeKey: `officer-application:${created.request.id}`,
      });
    }
  }

  return ok({ id: created.request.id, status: created.request.status }, 'Application submitted for admin review', 201);
}
