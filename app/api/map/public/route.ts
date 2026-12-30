import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { listIncidentsRaw, coarseAreaLabel } from '@/lib/db';
import { aggregatePublicCells } from '@/lib/map';
import { PUBLIC_MAP } from '@/lib/casePolicy';

export const dynamic = 'force-dynamic';

/**
 * GET /api/map/public
 * Public-safe aggregated hotspot cells under a configurable minimum group size.
 * Exact case points are never returned to resident or anonymous callers.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const daysRaw = Number(sp.get('days') || 0);
  const days = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(365, Math.floor(daysRaw)) : null;
  const category = sp.get('category') || 'all';
  const status = sp.get('status') || 'all';

  try {
    let incidents = await listIncidentsRaw();
    if (days) {
      const cutoff = Date.now() - days * 86400_000;
      incidents = incidents.filter((i) => Date.parse(i.createdAt) >= cutoff);
    }
    if (category !== 'all') incidents = incidents.filter((i) => i.category === category);
    if (status === 'active') incidents = incidents.filter((i) => i.status !== 'closed');
    if (status === 'closed') incidents = incidents.filter((i) => i.status === 'closed');

    const minGroup = Math.max(1, Number(process.env.MAP_MIN_GROUP_SIZE || PUBLIC_MAP.minGroupSize));
    const cellDegrees = PUBLIC_MAP.cellDegrees;

    const points = incidents.map((i) => ({
      id: i.id,
      lat: i.lat,
      lng: i.lng,
      category: i.category,
      status: i.status,
      createdAt: i.createdAt,
      areaLabel: coarseAreaLabel(i.locationName),
    }));
    const { cells, suppressedCount, totalLocated } = aggregatePublicCells(points, { cellDegrees, minGroupSize: minGroup });

    const summary = {
      submitted: incidents.length,
      active: incidents.filter((i) => i.status !== 'closed').length,
      located: totalLocated,
      unlocated: incidents.length - totalLocated,
      byCategory: incidents.reduce<Record<string, number>>((acc, i) => {
        acc[i.category] = (acc[i.category] ?? 0) + 1;
        return acc;
      }, {}),
      byStatus: incidents.reduce<Record<string, number>>((acc, i) => {
        acc[i.status] = (acc[i.status] ?? 0) + 1;
        return acc;
      }, {}),
    };

    return ok({
      cells,
      suppressedCount,
      minGroupSize: minGroup,
      cellDegrees,
      summary,
      generatedAt: new Date().toISOString(),
      policy: 'Aggregated grid cells only. Cells with fewer reports than the minimum group size are suppressed.',
    });
  } catch (err) {
    return fail((err as Error).message || 'Could not load public map data.', 500, 'INTERNAL');
  }
}
