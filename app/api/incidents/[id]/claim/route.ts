import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { getDbClient } from '@/lib/db';

const ClaimSchema = z.object({
  token: z.string().trim().min(16).max(200),
});

/**
 * POST /api/incidents/[id]/claim
 * Allows a signed-in real user to claim an orphaned guest report using the
 * one-time claim token issued at submission time (hashed with SHA-256 in DB).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return fail('Please sign in with your account to claim this report.', 401, 'UNAUTHORIZED');
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }

  const parsed = ClaimSchema.safeParse(body);
  if (!parsed.success) {
    return fail('Please provide a valid claim token.', 400, 'VALIDATION');
  }

  const { id } = await params;
  const db = getDbClient();
  if (!db) {
    return fail('Database is not configured.', 503, 'UNAVAILABLE');
  }

  try {
    const { data: row, error } = await db
      .from('incidents')
      .select('id, reporter_id, claim_token_hash, claim_token_expires_at')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      return fail('Unable to verify claim token right now. Run migration 006 if claim columns are missing.', 503, 'SCHEMA_MISSING');
    }
    if (!row) {
      return fail('Report not found.', 404, 'NOT_FOUND');
    }
    if (row.reporter_id) {
      return fail('This report has already been claimed by an account.', 409, 'ALREADY_CLAIMED');
    }
    if (!row.claim_token_hash || !row.claim_token_expires_at) {
      return fail('No active claim token exists for this report.', 400, 'TOKEN_MISSING');
    }
    if (Date.parse(String(row.claim_token_expires_at)) < Date.now()) {
      return fail('This claim token has expired.', 410, 'TOKEN_EXPIRED');
    }

    const providedHash = createHash('sha256').update(parsed.data.token).digest('hex');
    const a = Buffer.from(providedHash, 'utf8');
    const b = Buffer.from(String(row.claim_token_hash), 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return fail('Invalid claim token.', 403, 'INVALID_TOKEN');
    }

    const { error: updErr } = await db
      .from('incidents')
      .update({
        reporter_id: user.id,
        claim_token_hash: null,
        claim_token_expires_at: null,
      })
      .eq('id', id)
      .is('reporter_id', null);

    if (updErr) {
      return fail('Could not claim report. Please retry.', 500, 'INTERNAL');
    }

    return ok({ claimed: true, incidentId: id }, 'Report linked to your account.');
  } catch {
    return fail('Failed to claim report.', 500, 'INTERNAL');
  }
}
