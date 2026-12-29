import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { DbError, listOfficerQueue } from '@/lib/db';
import { demoListOfficerQueue } from '@/lib/demo/store';
import type { CaseStatus, IncidentCategory, PriorityAssessment } from '@/lib/types';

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

/**
 * GET /api/officer/map
 * Returns ALL active incidents (not limited by queue pagination) split into
 * mapped (valid lat/lng) and unmapped (missing coordinates).
 * Strictly officer/admin only — never exposes confidential coordinates to residents/public.
 */
export async function GET(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (!isOfficerOrAdmin(user.role)) return fail('Forbidden', 403, 'FORBIDDEN');

  try {
    const queue = user.isDemoSession
      ? demoListOfficerQueue({
          viewerId: user.id,
          tab: 'active',
          category: 'all',
          assigned: 'all',
          sort: 'priority',
          q: '',
          page: 1,
          pageSize: 500,
        })
      : await listOfficerQueue({
          viewerId: user.id,
          tab: 'active',
          category: 'all',
          assigned: 'all',
          sort: 'priority',
          q: '',
          page: 1,
          pageSize: 500,
        });

    const mapped: OfficerMapIncident[] = [];
    const unmapped: OfficerMapIncident[] = [];

    for (const item of queue.items) {
      const entry: OfficerMapIncident = {
        id: item.id,
        title: item.title,
        category: item.category,
        status: item.status,
        locationName: item.locationName,
        stationId: item.stationId,
        lat: item.lat,
        lng: item.lng,
        priority: item.priority,
        createdAt: item.createdAt,
      };
      const hasCoords =
        typeof item.lat === 'number' &&
        typeof item.lng === 'number' &&
        Number.isFinite(item.lat) &&
        Number.isFinite(item.lng) &&
        item.lat >= -90 &&
        item.lat <= 90 &&
        item.lng >= -180 &&
        item.lng <= 180;
      if (hasCoords) mapped.push(entry);
      else unmapped.push(entry);
    }

    return ok({ mapped, unmapped, totalActive: queue.total });
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to load officer map incidents.', 500, 'INTERNAL');
  }
}
