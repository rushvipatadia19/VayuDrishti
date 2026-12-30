import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getDemoOrAuthUser } from '@/lib/auth';
import { callResolution, listResolutions } from '@/lib/vd';
import { getIncident } from '@/lib/db';
import { demoGetIncident } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

const ResolutionSchema = z.object({
  version: z.number().int().positive(),
  action: z.enum(['submit', 'confirmed', 'disputed', 'admin_verified', 'withdrawn']),
  note: z.string().trim().min(3, 'Please add a short note (at least 3 characters).').max(1000),
  proofEvidenceId: z.string().uuid().nullable().optional(),
});

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  const { id } = await params;
  if (user.isDemoSession) {
    const d = demoGetIncident(id);
    if (!d) return fail('Not found', 404, 'NOT_FOUND');
    return ok({ resolutions: [], schemaReady: false });
  }
  const list = await listResolutions(id);
  return ok({ resolutions: list, schemaReady: true });
}

/**
 * POST /api/incidents/[id]/resolution
 * All closure paths go through the vd_resolution RPC (submit proof, confirm, dispute,
 * admin verify unclaimed guest cases, or withdraw stale proof). Direct closure is blocked.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Please sign in.', 401, 'UNAUTHORIZED');
  if (user.isDemoSession) {
    return fail('Resolution proof review requires a verified account in the live workspace.', 403, 'DEMO_UNSUPPORTED');
  }
  const { id } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }
  const parsed = ResolutionSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid resolution request.', 400, 'VALIDATION');

  const caseData = await getIncident(id).catch(() => null);
  if (!caseData) return fail('Case not found.', 404, 'NOT_FOUND');

  const res = await callResolution({
    actorId: user.id,
    caseId: id,
    version: parsed.data.version,
    action: parsed.data.action,
    note: parsed.data.note,
    proofEvidenceId: parsed.data.proofEvidenceId ?? null,
  });
  if (res.error) {
    const status = res.code === 'FORBIDDEN' ? 403 : res.code === 'VALIDATION' ? 400 : res.code === 'SCHEMA_MISSING' ? 503 : 409;
    return fail(res.error, status, res.code);
  }
  return ok(res.incident, 'Resolution updated');
}
