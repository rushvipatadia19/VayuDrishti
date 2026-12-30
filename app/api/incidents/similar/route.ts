import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getDemoOrAuthUser } from '@/lib/auth';
import { listIncidentsRaw } from '@/lib/db';
import { demoListOfficerQueue } from '@/lib/demo/store';
import { MATCH_POLICY, normalizeTags } from '@/lib/casePolicy';
import { suggestLink } from '@/lib/environment-logic';

export const dynamic = 'force-dynamic';

const SimilarSchema = z.object({
  category: z.enum(['air', 'waste', 'noise', 'water']),
  observedAt: z.string().datetime({ offset: true }).optional(),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
  observationTypes: z.array(z.string()).max(8).optional(),
  description: z.string().max(2000).optional(),
});

/**
 * POST /api/incidents/similar
 * Suggests nearby duplicate or post-closure recurrence reports using geographic/time
 * pre-filtering first, then normalized tag overlap (lib/environment-logic.ts).
 */
export async function POST(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Please sign in to check nearby reports.', 401, 'UNAUTHORIZED');

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }
  const parsed = SimilarSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid request.', 400, 'VALIDATION');
  const input = parsed.data;
  if (input.lat === null || input.lng === null || input.lat === undefined || input.lng === undefined) {
    return ok({ suggestions: [], policy: MATCH_POLICY, note: 'Location is required for nearby matching.' });
  }

  const incidents = user.isDemoSession
    ? demoListOfficerQueue({ viewerId: user.id, tab: 'all', category: 'all', assigned: 'all', sort: 'newest', q: '', page: 1, pageSize: 500 }).items
    : await listIncidentsRaw();

  const next = {
    id: 'new',
    category: input.category,
    observedAt: input.observedAt || new Date().toISOString(),
    point: { lat: input.lat, lng: input.lng },
    tags: normalizeTags(input.category, input.observationTypes, input.description),
    closedAt: null,
  };
  const suggestions: { id: string; title: string; status: string; locationName: string; createdAt: string; kind: string; metres: number; hours: number; shared: string[] }[] = [];

  for (const inc of incidents) {
    if (inc.category !== input.category) continue;
    if (typeof inc.lat !== 'number' || typeof inc.lng !== 'number') continue;
    // Cheap bbox pre-filter (~0.02 deg ≈ 2 km) before exact haversine
    if (Math.abs(inc.lat - input.lat) > 0.05 || Math.abs(inc.lng - input.lng) > 0.05) continue;
    const prior = {
      id: inc.id,
      category: inc.category,
      observedAt: inc.createdAt,
      point: { lat: inc.lat, lng: inc.lng },
      tags: normalizeTags(inc.category, inc.observationTypes, inc.description),
      closedAt: inc.status === 'closed' ? inc.updatedAt || inc.createdAt : null,
    };
    let match = suggestLink(next, prior, { ...MATCH_POLICY });
    if (!match && inc.status !== 'closed') {
      // Also match an older report created after the new observation time
      match = suggestLink({ ...next, observedAt: prior.observedAt }, { ...prior, observedAt: next.observedAt }, { ...MATCH_POLICY });
    }
    if (match) {
      suggestions.push({
        id: inc.id,
        title: inc.title,
        status: inc.status,
        locationName: inc.locationName,
        createdAt: inc.createdAt,
        kind: match.kind,
        metres: Math.round(match.metres),
        hours: Math.round(match.hours * 10) / 10,
        shared: match.shared,
      });
    }
  }
  suggestions.sort((a, b) => a.metres - b.metres);
  return ok({ suggestions: suggestions.slice(0, 5), policy: MATCH_POLICY });
}
