import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { vdDb, listWatchlists } from '@/lib/vd';

export const dynamic = 'force-dynamic';

const CreateSchema = z.object({
  label: z.string().trim().min(1).max(80),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  radiusM: z.number().int().min(100).max(50000),
  categories: z.array(z.enum(['air', 'water', 'waste', 'noise'])).max(4).default([]),
  quietHours: z.boolean().optional(),
  alertsEnabled: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  return ok(await listWatchlists(user.id));
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Sign in to save a watched place.', 401, 'UNAUTHORIZED');
  const db = vdDb();
  if (!db) return fail('Database unavailable', 503, 'UNAVAILABLE');
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid watchlist entry.', 400, 'VALIDATION');
  const { data, error } = await db
    .from('vd_watchlists')
    .insert({
      user_id: user.id,
      label: parsed.data.label,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      radius_m: parsed.data.radiusM,
      categories: parsed.data.categories,
      settings: { quietHours: Boolean(parsed.data.quietHours), alertsEnabled: parsed.data.alertsEnabled !== false },
    })
    .select('*')
    .single();
  if (error) return fail('Could not save watched place.', 500, 'INTERNAL');
  return ok(data, 'Watched place saved', 201);
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  const db = vdDb();
  if (!db) return fail('Database unavailable', 503, 'UNAVAILABLE');
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return fail('id is required', 400, 'VALIDATION');
  const { data, error } = await db.from('vd_watchlists').delete().eq('id', id).eq('user_id', user.id).select('id').maybeSingle();
  if (error || !data) return fail('Watched place not found.', 404, 'NOT_FOUND');
  return ok({ deleted: true });
}
