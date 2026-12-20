import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, createEvent } from '@/lib/db';
import { AddEventSchema } from '@/lib/schemas';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { demoAddEvent } from '@/lib/demo/store';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getDemoOrAuthUser(req);
  if (!user) {
    return fail('Unauthorized: Please sign in with an officer account', 401, 'UNAUTHORIZED');
  }
  if (!isOfficerOrAdmin(user.role)) {
    return fail('Forbidden: Only authorized officers can log corrective actions or notes', 403, 'FORBIDDEN');
  }

  const { id } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid input', 400, 'VALIDATION');
  }

  const parsed = AddEventSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || 'Invalid input', 400, 'VALIDATION');
  }

  if (user.isDemoSession) {
    const res = demoAddEvent(id, {
      kind: parsed.data.kind,
      text: parsed.data.text,
      visibility: parsed.data.kind === 'note' ? 'internal' : parsed.data.visibility,
      actorId: user.id,
    });
    if ('error' in res) return fail(res.error, res.status, 'CONFLICT');
    return ok(res, 'Created', 201);
  }

  try {
    const ev = await createEvent(id, {
      kind: parsed.data.kind,
      text: parsed.data.text,
      visibility: parsed.data.kind === 'note' ? 'internal' : parsed.data.visibility,
      imageUrl: parsed.data.imageUrl ?? null,
      actorId: user.id,
      actorRole: user.role,
    });
    return ok(ev, 'Created', 201);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Failed to record case event.', 500, 'INTERNAL');
  }
}
