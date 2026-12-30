import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { reviewOfficerRequest } from '@/lib/vd';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const DecisionSchema = z
  .object({
    decision: z.enum(['approved', 'rejected', 'suspended']),
    reason: z.string().trim().max(500).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.decision !== 'approved' && (!v.reason || v.reason.trim().length < 3)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A short reason (at least 3 characters) is required for rejection or suspension.' });
    }
  });

/**
 * POST /api/admin/officer-requests/[id]
 * Actor UUID is derived from the freshly verified Supabase token + profile lookup,
 * never from request JSON. Decision is recorded atomically by vd_review_officer.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (user.role !== 'admin') return fail('Admin role required.', 403, 'FORBIDDEN');

  const { id } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }
  const parsed = DecisionSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid decision.', 400, 'VALIDATION');

  const res = await reviewOfficerRequest(user.id, id, parsed.data.decision, parsed.data.reason ?? null);
  if (res.error) {
    const status = res.code === 'FORBIDDEN' ? 403 : res.code === 'VALIDATION' ? 400 : res.code === 'CONFLICT' || res.code === 'BAD_TRANSITION' ? 409 : res.code === 'SCHEMA_MISSING' ? 503 : 500;
    logger.warn('Officer review failed', { code: res.code, requestId: id });
    return fail(res.error, status, res.code);
  }
  return ok({ id, status: res.status }, 'Review decision recorded');
}
