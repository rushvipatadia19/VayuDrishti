import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { DbError, addResidentSiteData } from '@/lib/db';
import { getDemoOrAuthUser } from '@/lib/auth';
import { demoAddResidentData } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

const SiteDataSchema = z.object({
  metric: z.string().trim().max(64).optional().nullable(),
  value: z.number().finite().min(0).max(100_000).optional().nullable(),
  unit: z.string().trim().max(24).optional().nullable(),
  observedAt: z.string().trim().max(40).optional().nullable(),
  note: z.string().trim().min(3, 'Please add a short description of the new site data.').max(1000),
});

/**
 * POST /api/incidents/[id]/measurements
 * Allows the reporting resident (or assigned/enrolled staff) to submit updated site
 * readings or observations. Automatically notifies the assigned officer (or staff if
 * unassigned) so they can review and re-run screening analysis using the new data.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getDemoOrAuthUser(req);
  if (!user) {
    return fail('Please sign in to submit site data.', 401, 'UNAUTHORIZED');
  }

  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }

  const parsed = SiteDataSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || 'Invalid input.', 400, 'VALIDATION');
  }

  if (user.isDemoSession) {
    const res = demoAddResidentData(
      id,
      {
        metric: parsed.data.metric ?? null,
        value: parsed.data.value ?? null,
        unit: parsed.data.unit ?? null,
        observedAt: parsed.data.observedAt ?? null,
        note: parsed.data.note,
      },
      { id: user.id, role: user.role === 'officer' ? 'officer' : 'resident' }
    );
    if ('error' in res) return fail(res.error, res.status, 'CONFLICT');
    return ok(res, 'Site data added and officer notified.', 201);
  }

  try {
    const res = await addResidentSiteData(
      id,
      {
        metric: parsed.data.metric ?? null,
        value: parsed.data.value ?? null,
        unit: parsed.data.unit ?? null,
        observedAt: parsed.data.observedAt ?? null,
        note: parsed.data.note,
      },
      { id: user.id, role: user.role }
    );
    return ok(res, 'Site data added and officer notified.', 201);
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to save site data.', 500, 'INTERNAL');
  }
}
