import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { parsePibReleasePage } from '@/lib/bulletins';
import { saveBulletin } from '@/lib/vd';

export const dynamic = 'force-dynamic';

const ImportSchema = z.object({
  url: z.string().url().max(500),
});

/** POST /api/admin/bulletins — admin URL import with strict official source and date verification. */
export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (user.role !== 'admin') return fail('Admin role required.', 403, 'FORBIDDEN');

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }
  const parsed = ImportSchema.safeParse(body);
  if (!parsed.success) return fail('Enter a valid official release URL.', 400, 'VALIDATION');

  let src: URL;
  try {
    src = new URL(parsed.data.url);
  } catch {
    return fail('Invalid URL.', 400, 'VALIDATION');
  }
  // Only official PIB press releases are accepted for direct import; other gov sources can be added via owner-run verify-bulletin script.
  if (!['pib.gov.in', 'www.pib.gov.in'].includes(src.hostname) || src.protocol !== 'https:' || !/^\/PressReleasePage\.aspx$/i.test(src.pathname) || !/^\d+$/.test(src.searchParams.get('PRID') || '')) {
    return fail('Only https://pib.gov.in/PressReleasePage.aspx?PRID=... links are accepted.', 400, 'VALIDATION');
  }

  let res: Response;
  try {
    res = await fetch(src.href, { redirect: 'error', signal: AbortSignal.timeout(12_000), headers: { 'User-Agent': 'VayuDrishti-Environmental-Intelligence/1.0' } });
  } catch {
    return fail('Could not reach the official release. Try again later.', 502, 'UPSTREAM');
  }
  if (!res.ok || !res.headers.get('content-type')?.includes('html')) {
    return fail('Official release unavailable or not HTML.', 502, 'UPSTREAM');
  }
  const html = await res.text();
  const extracted = parsePibReleasePage(html, src.href);
  if (!extracted.ok) return fail(extracted.error, 400, 'VALIDATION');

  const saved = await saveBulletin({
    sourceUrl: extracted.item.url,
    sourceName: extracted.item.source,
    title: extracted.item.title,
    description: extracted.item.description,
    category: extracted.item.category,
    publishedAt: extracted.item.publishedAt,
    locationName: extracted.item.locationName,
    lat: extracted.item.lat,
    lng: extracted.item.lng,
    isInferredLocation: extracted.item.isInferredLocation,
    origin: 'admin_verified',
  });
  if (saved.error) return fail(saved.error, 500, saved.code);
  return ok(extracted.item, 'Official release cached', 201);
}
