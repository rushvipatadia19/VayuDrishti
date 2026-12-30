import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { DbError, listIncidentsRaw, listAllCorrectiveActionsSafePublic } from '@/lib/db';
import { demoListOfficerQueue } from '@/lib/demo/store';
import { assessIncidentPriority, getIstDateString } from '@/lib/priority';
import { clusterPoints, validPoint } from '@/lib/map';
import type { CaseStatus, CorrectiveAction, Incident, IncidentCategory, PriorityAssessment } from '@/lib/types';

export const dynamic = 'force-dynamic';

export interface OfficerMapIncident {
  id: string;
  title: string;
  category: IncidentCategory;
  status: CaseStatus;
  locationName: string;
  stationId: string | null;
  lat: number | null;
  lng: number | null;
  priority: PriorityAssessment;
  createdAt: string;
}

interface Enriched extends Incident {
  priority: PriorityAssessment;
}

/**
 * GET /api/officer/map
 * Staff-only exact point endpoint with server-side date/category/bbox filtering,
 * complete totals, server clustering and explicit pagination (no 500-row cap).
 */
export async function GET(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (!isOfficerOrAdmin(user.role)) return fail('Forbidden', 403, 'FORBIDDEN');

  const sp = req.nextUrl.searchParams;
  const category = sp.get('category') || 'all';
  const statusParam = sp.get('tab') || 'active';
  const daysRaw = Number(sp.get('days') || 0);
  const fromParam = sp.get('from');
  const toParam = sp.get('to');
  const bboxRaw = sp.get('bbox'); // minLng,minLat,maxLng,maxLat
  const clusterParam = sp.get('cluster');
  const cluster = clusterParam !== 'false';
  const page = Math.max(1, Number(sp.get('page') || 1));
  const pageSize = Math.min(2000, Math.max(1, Number(sp.get('pageSize') || 500)));
  const cell = Math.min(5, Math.max(0.05, Number(sp.get('cell') || 0.25)));

  let bbox: [number, number, number, number] | null = null;
  if (bboxRaw) {
    const parts = bboxRaw.split(',').map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) bbox = parts as [number, number, number, number];
  }
  const fromMs = fromParam ? Date.parse(fromParam) : daysRaw > 0 ? Date.now() - Math.min(365, daysRaw) * 86400_000 : null;
  const toMs = toParam ? Date.parse(toParam) : null;

  try {
    let incidents: Enriched[];
    if (user.isDemoSession) {
      incidents = demoListOfficerQueue({
        viewerId: user.id,
        tab: 'all',
        category: 'all',
        assigned: 'all',
        sort: 'priority',
        q: '',
        page: 1,
        pageSize: 100000,
      }).items;
    } else {
      const [all, tasksRes] = await Promise.all([listIncidentsRaw(), listAllCorrectiveActionsSafePublic()]);
      const tasksByInc = new Map<string, CorrectiveAction[]>();
      for (const t of tasksRes.tasks) {
        const arr = tasksByInc.get(t.incidentId) ?? [];
        arr.push(t);
        tasksByInc.set(t.incidentId, arr);
      }
      incidents = all.map((inc) => ({ ...inc, priority: assessIncidentPriority(inc, tasksByInc.get(inc.id) ?? []) }));
    }

    const todayStr = getIstDateString();
    let filtered = incidents.filter((inc) => {
      if (statusParam === 'active' && inc.status === 'closed') return false;
      if (statusParam === 'closed' && inc.status !== 'closed') return false;
      if (category !== 'all' && inc.category !== category) return false;
      if (fromMs && Number.isFinite(fromMs) && Date.parse(inc.createdAt) < fromMs) return false;
      if (toMs && Number.isFinite(toMs) && Date.parse(inc.createdAt) > toMs) return false;
      if (bbox && typeof inc.lat === 'number' && typeof inc.lng === 'number' && validPoint(inc.lat, inc.lng)) {
        const [minLng, minLat, maxLng, maxLat] = bbox;
        if (inc.lng < minLng || inc.lng > maxLng || inc.lat < minLat || inc.lat > maxLat) return false;
      }
      return true;
    });

    // Include overdue/recurrence info in priority reasons without dropping unlocated cases.
    const mappedAll: OfficerMapIncident[] = [];
    const unmapped: OfficerMapIncident[] = [];
    for (const item of filtered) {
      const priority = item.priority ?? assessIncidentPriority(item, []);
      const entry: OfficerMapIncident = {
        id: item.id,
        title: item.title,
        category: item.category,
        status: item.status,
        locationName: item.locationName,
        stationId: item.stationId,
        lat: item.lat,
        lng: item.lng,
        priority,
        createdAt: item.createdAt,
      };
      if (validPoint(item.lat, item.lng)) mappedAll.push(entry);
      else unmapped.push(entry);
    }
    void todayStr;

    // Explicit pagination over mapped points, plus server clusters across ALL mapped points.
    const { clusters, unclustered } = cluster ? clusterPoints(mappedAll, cell) : { clusters: [], unclustered: mappedAll };
    const total = mappedAll.length;
    const start = (page - 1) * pageSize;
    const mapped = mappedAll.slice(start, start + pageSize);
    const unclusteredPage = cluster ? unclustered.slice(start, start + pageSize) : mapped;

    return ok({
      mapped,
      unclustered: unclusteredPage,
      clusters,
      unmapped,
      totalActive: filtered.length,
      totalMapped: total,
      totalUnmapped: unmapped.length,
      total: filtered.length,
      page,
      pageSize,
      hasMore: start + pageSize < total,
      clusterCellDegrees: cell,
      filters: { category, tab: statusParam, from: fromMs ?? null, to: toMs ?? null, bbox },
    });
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to load officer map incidents.', 500, 'INTERNAL');
  }
}
