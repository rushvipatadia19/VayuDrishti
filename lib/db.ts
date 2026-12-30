import seedData from '@/data/seed.json';
import type {
  Analysis,
  CaseEvent,
  CaseEvidence,
  CaseMeasurement,
  CaseStatus,
  CorrectiveAction,
  CorrectiveActionStatus,
  EventVisibility,
  Incident,
  IncidentCategory,
  IncidentResearch,
  NotificationItem,
  OfficerQueueCounts,
  Pollutant,
  PublicIncidentSummary,
  PublicTrackSummary,
  Reading,
  StaffProfile,
  Station,
  StationSummary,
} from '@/lib/types';
import { pm25ToAqi } from '@/lib/aqi';
import { assessIncidentPriority, compareByPriority, getIstDateString } from '@/lib/priority';
import { getAdminSupabase, getAnonServerSupabase } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

// Server-only Supabase client (service-role preferred for RLS-protected writes & authorized lookups)
export function getDbClient() {
  return getAdminSupabase() || getAnonServerSupabase();
}

export class DbError extends Error {
  code: 'UNAVAILABLE' | 'NOT_FOUND' | 'BAD_TRANSITION' | 'CONFLICT' | 'SCHEMA_MISSING' | 'INTERNAL';
  status: number;

  constructor(
    message: string,
    code: DbError['code'],
    status = 500
  ) {
    super(message);
    this.name = 'DbError';
    this.code = code;
    this.status = status;
  }
}

export function isTableMissingError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    Boolean(err.message && /relation .* does not exist|schema cache/i.test(err.message))
  );
}

export function isColumnMissingError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    Boolean(err.message && /column .* does not exist|Could not find the .* column/i.test(err.message))
  );
}

// Generic snake_case to camelCase conversion
export function toCamel<T>(obj: unknown): T {
  if (obj === null || obj === undefined) {
    return obj as T;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => toCamel(item)) as unknown as T;
  }
  if (typeof obj === 'object' && obj.constructor === Object) {
    const newObj: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      const camelKey = key.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
      newObj[camelKey] = toCamel(value);
    }
    return newObj as T;
  }
  return obj as T;
}

// Generic camelCase to snake_case conversion
export function toSnake<T>(obj: unknown): T {
  if (obj === null || obj === undefined) {
    return obj as T;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => toSnake(item)) as unknown as T;
  }
  if (typeof obj === 'object' && obj.constructor === Object) {
    const newObj: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      const snakeKey = key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
      newObj[snakeKey] = toSnake(value);
    }
    return newObj as T;
  }
  return obj as T;
}

// Single CaseStatus state machine
export function isAllowedTransition(from: CaseStatus, to: CaseStatus): boolean {
  if (from === 'open' && to === 'under_review') return true;
  if (from === 'under_review' && (to === 'action_taken' || to === 'open')) return true;
  if (from === 'action_taken' && (to === 'closed' || to === 'under_review')) return true;
  return false;
}

/**
 * Safely extract a short summary sentence without splitting decimal numbers (e.g. 61.5 µg/m³).
 */
export function summarizeText(text: string, maxLen = 220): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const match = clean.match(/^.{20,}?[.!?](?=\s|$)/);
  if (match && match[0].length <= maxLen) return match[0];
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Normalize an incident row from either pre-002 or post-002 Supabase schema cleanly.
 */
function normalizeIncidentRow(raw: Record<string, unknown>): Incident {
  const c = toCamel<Record<string, unknown>>(raw);
  const pollutant = c.pollutant === 'PM2.5' || c.pollutant === 'PM10' ? (c.pollutant as Pollutant) : null;
  const categoryRaw = String(c.category ?? '').toLowerCase();
  const category: IncidentCategory =
    categoryRaw === 'waste' || categoryRaw === 'noise' || categoryRaw === 'water' || categoryRaw === 'air'
      ? categoryRaw
      : 'air';
  const statusRaw = String(c.status ?? 'open');
  const status: CaseStatus =
    statusRaw === 'open' || statusRaw === 'under_review' || statusRaw === 'action_taken' || statusRaw === 'closed'
      ? statusRaw
      : 'open';

  return {
    id: String(c.id),
    title: String(c.title ?? ''),
    description: typeof c.description === 'string' ? c.description : '',
    category,
    pollutant,
    reportedValue:
      typeof c.reportedValue === 'number' && Number.isFinite(c.reportedValue)
        ? c.reportedValue
        : c.reportedValue === '0'
        ? 0
        : c.reportedValue !== null && c.reportedValue !== undefined && !Number.isNaN(Number(c.reportedValue))
        ? Number(c.reportedValue)
        : null,
    stationId: typeof c.stationId === 'string' && c.stationId.trim() ? c.stationId : null,
    locationName: String(c.locationName ?? ''),
    lat: typeof c.lat === 'number' && Number.isFinite(c.lat) ? c.lat : null,
    lng: typeof c.lng === 'number' && Number.isFinite(c.lng) ? c.lng : null,
    imageUrl: typeof c.imageUrl === 'string' && c.imageUrl.trim() ? c.imageUrl : null,
    status,
    observationTypes: Array.isArray(c.observationTypes) ? c.observationTypes.map(String) : undefined,
    observedAt: typeof c.observedAt === 'string' ? c.observedAt : null,
    measurementSource: typeof c.measurementSource === 'string' ? c.measurementSource : null,
    averagingPeriod: typeof c.averagingPeriod === 'string' ? c.averagingPeriod : null,
    reporterId: typeof c.reporterId === 'string' ? c.reporterId : null,
    assignedOfficerId: typeof c.assignedOfficerId === 'string' ? c.assignedOfficerId : null,
    isUrgent: Boolean(c.isUrgent),
    urgentReason: typeof c.urgentReason === 'string' ? c.urgentReason : null,
    monitoringRequired: Boolean(c.monitoringRequired),
    isDemo: Boolean(c.isDemo),
    version: typeof c.version === 'number' ? c.version : 1,
    createdAt: String(c.createdAt ?? ''),
    updatedAt: typeof c.updatedAt === 'string' ? c.updatedAt : undefined,
  };
}

/**
 * Coarse area label for public-safe community projections (suppresses exact street addresses/coordinates).
 */
export function coarseAreaLabel(locationName: string): string {
  const parts = locationName
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return 'India';

  const isStreetOrUnit = (segment: string) =>
    /^(?:\d+|flat|plot|house|apt|apartment|door|shop|bldg|building)\b/i.test(segment) ||
    /\b(?:road|rd|street|st|lane|ln|avenue|ave|highway|hwy)\b/i.test(segment);

  const safeParts = parts.filter((p) => !isStreetOrUnit(p));
  if (safeParts.length >= 2) {
    return safeParts.slice(-2).join(', ');
  }
  if (safeParts.length === 1) {
    return safeParts[0];
  }
  return 'India';
}

export function toPublicIncidentSummary(inc: Incident): PublicIncidentSummary {
  return {
    id: inc.id,
    title: inc.title,
    category: inc.category,
    status: inc.status,
    areaLabel: coarseAreaLabel(inc.locationName),
    pollutant: inc.category === 'air' ? inc.pollutant : null,
    createdAt: inc.createdAt,
    updatedAt: inc.updatedAt ?? inc.createdAt,
  };
}

export function filterEventsForViewer(events: CaseEvent[], isStaff: boolean): CaseEvent[] {
  if (isStaff) return events;
  return events.filter((e) => e.visibility !== 'internal');
}

export function toPublicTrackSummary(inc: Incident, events: CaseEvent[]): PublicTrackSummary {
  const safeEvents = events
    .filter((e) => e.visibility !== 'internal' && e.kind !== 'note' && e.kind !== 'assignment')
    .slice(0, 12)
    .map((e) => ({
      id: e.id,
      kind: (e.kind === 'report' || e.kind === 'status_change' || e.kind === 'action' || e.kind === 'analysis'
        ? e.kind
        : 'status_change') as 'report' | 'status_change' | 'action' | 'analysis',
      summary:
        e.kind === 'status_change' && e.toStatus
          ? `Status updated to ${e.toStatus.replace('_', ' ')}`
          : e.kind === 'report'
          ? 'Report submitted'
          : e.kind === 'analysis'
          ? 'Screening review recorded'
          : 'Follow-up update recorded',
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      createdAt: e.createdAt,
    }));

  return {
    id: inc.id,
    title: inc.title,
    category: inc.category,
    status: inc.status,
    areaLabel: coarseAreaLabel(inc.locationName),
    createdAt: inc.createdAt,
    updatedAt: inc.updatedAt ?? inc.createdAt,
    publicUpdates: safeEvents,
  };
}

// ---------------------------------------------------------------------------
// STATIONS & READINGS (batched — no 2 x N query storm!)
// ---------------------------------------------------------------------------
const STATIC_STATION_CATALOG = (seedData.stations || []) as Station[];

export async function getStation(id: string | null | undefined): Promise<Station | null> {
  if (!id) return null;
  const db = getDbClient();
  if (db) {
    const { data, error } = await db
      .from('stations')
      .select('id, name, city, state, lat, lng')
      .eq('id', id)
      .maybeSingle();
    if (!error && data) {
      return data as Station;
    }
  }
  return STATIC_STATION_CATALOG.find((s) => s.id === id) || null;
}

let stationsCache: { data: StationSummary[]; expiresAt: number } | null = null;
let stationsViewUnavailable = false;
const STATIONS_CACHE_TTL_MS = 60_000;

export async function getStations(): Promise<StationSummary[]> {
  if (stationsCache && stationsCache.expiresAt > Date.now()) {
    return stationsCache.data;
  }

  const db = getDbClient();
  if (!db) {
    throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);
  }

  // Load station directory from DB if present, else static reference catalogue
  let stations: Station[] = STATIC_STATION_CATALOG;
  const { data: dbStations, error: stnErr } = await db
    .from('stations')
    .select('id, name, city, state, lat, lng')
    .order('city', { ascending: true });

  if (!stnErr && dbStations && dbStations.length > 0) {
    stations = dbStations as Station[];
  }

  // 1) Try batched station_latest_readings view (1 single query!)
  const latestMap = new Map<string, { pm25: number | null; pm25At: string | null; pm10: number | null; pm10At: string | null }>();
  let populatedFromView = false;

  if (!stationsViewUnavailable) {
    const { data: viewRows, error: viewErr } = await db
      .from('station_latest_readings')
      .select('station_id, pollutant, value, measured_at');

    if (!viewErr && viewRows) {
      populatedFromView = true;
      for (const row of viewRows as { station_id: string; pollutant: string; value: number; measured_at: string }[]) {
        const entry = latestMap.get(row.station_id) ?? { pm25: null, pm25At: null, pm10: null, pm10At: null };
        if (row.pollutant === 'PM2.5') {
          entry.pm25 = row.value;
          entry.pm25At = row.measured_at;
        } else if (row.pollutant === 'PM10') {
          entry.pm10 = row.value;
          entry.pm10At = row.measured_at;
        }
        latestMap.set(row.station_id, entry);
      }
    } else if (viewErr && (viewErr.code === '42P01' || viewErr.code === 'PGRST205')) {
      stationsViewUnavailable = true;
    }
  }

  if (!populatedFromView) {
    // 2) Fallback before view migration: single batched descending scan on readings (still 1 query vs 2*N!)
    const { data: recentRows, error: readErr } = await db
      .from('readings')
      .select('station_id, pollutant, value, measured_at')
      .in('station_id', stations.map((s) => s.id))
      .order('measured_at', { ascending: false })
      .limit(Math.max(500, stations.length * 16));

    if (readErr) {
      logger.error('Failed to batch-load latest readings', { code: readErr.code });
      throw new DbError('Failed to load monitoring readings.', 'INTERNAL', 500);
    }

    for (const row of (recentRows || []) as { station_id: string; pollutant: string; value: number; measured_at: string }[]) {
      const entry = latestMap.get(row.station_id) ?? { pm25: null, pm25At: null, pm10: null, pm10At: null };
      if (row.pollutant === 'PM2.5' && entry.pm25 === null) {
        entry.pm25 = row.value;
        entry.pm25At = row.measured_at;
      } else if (row.pollutant === 'PM10' && entry.pm10 === null) {
        entry.pm10 = row.value;
        entry.pm10At = row.measured_at;
      }
      latestMap.set(row.station_id, entry);
    }
  }

  const summaries = stations.map((stn) => {
    const entry = latestMap.get(stn.id);
    const latestPm25 = entry?.pm25 ?? null;
    const latestPm10 = entry?.pm10 ?? null;
    const pm25MeasuredAt = entry?.pm25At ?? null;
    const pm10MeasuredAt = entry?.pm10At ?? null;
    const { aqi, aqiBucket } =
      latestPm25 !== null && Number.isFinite(latestPm25)
        ? pm25ToAqi(latestPm25)
        : { aqi: null, aqiBucket: null };

    // NEVER substitute current time for a missing timestamp!
    const measuredAt = pm25MeasuredAt ?? pm10MeasuredAt ?? null;

    return {
      ...stn,
      latestPm25,
      latestPm10,
      pm25MeasuredAt,
      pm10MeasuredAt,
      aqi,
      aqiBucket,
      measuredAt,
      source: 'Historical baseline (2015–2020)',
    };
  });

  stationsCache = { data: summaries, expiresAt: Date.now() + STATIONS_CACHE_TTL_MS };
  return summaries;
}

export async function getReadings(
  stationId: string | null | undefined,
  pollutant: Pollutant | null | undefined,
  days: number
): Promise<Reading[]> {
  if (!stationId || !pollutant) return [];
  const db = getDbClient();
  if (!db) {
    throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);
  }

  const { data, error } = await db
    .from('readings')
    .select('id, station_id, pollutant, value, aqi, aqi_bucket, measured_at')
    .eq('station_id', stationId)
    .eq('pollutant', pollutant)
    .order('measured_at', { ascending: false })
    .limit(days);

  if (error) {
    logger.error('Failed to load station readings', { stationId, pollutant, code: error.code });
    throw new DbError('Failed to load readings.', 'INTERNAL', 500);
  }

  const camel = toCamel<Reading[]>(data || []);
  return camel.reverse();
}

// ---------------------------------------------------------------------------
// INCIDENTS — NO silent memory / seed fallback!
// ---------------------------------------------------------------------------
async function loadStaffProfilesRaw(): Promise<StaffProfile[]> {
  const db = getAdminSupabase() || getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  type RawStaffRow = {
    id: string;
    email?: string | null;
    role: 'officer' | 'admin';
    full_name?: string | null;
    is_demo?: boolean | null;
  };
  let data: RawStaffRow[] = [];
  let error: { code?: string; message?: string } | null = null;

  const fullRes = await db
    .from('profiles')
    .select('id, email, role, full_name, is_demo')
    .in('role', ['officer', 'admin'])
    .order('email', { ascending: true });

  if (!fullRes.error) {
    data = (fullRes.data || []) as RawStaffRow[];
  } else if (isColumnMissingError(fullRes.error)) {
    const basicRes = await db
      .from('profiles')
      .select('id, email, role')
      .in('role', ['officer', 'admin'])
      .order('email', { ascending: true });
    data = (basicRes.data || []) as RawStaffRow[];
    error = basicRes.error;
  } else {
    error = fullRes.error;
  }

  if (error) {
    logger.error('Failed to list staff profiles', { code: error.code });
    throw new DbError('Failed to load enrolled officers.', 'INTERNAL', 500);
  }

  return data
    .filter((r) => !r.is_demo)
    .map((r) => {
      const email = r.email || '';
      const cleanName = r.full_name?.trim();
      return {
        id: r.id,
        email,
        role: r.role,
        displayName: cleanName || (email ? email.split('@')[0] : r.role),
      };
    });
}

async function loadStaffMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const staff = await loadStaffProfilesRaw();
    for (const s of staff) {
      map.set(s.id, s.displayName);
    }
  } catch {
    // Non-fatal fallback for case detail header labels
  }
  return map;
}

export async function listStaffProfiles(): Promise<StaffProfile[]> {
  return loadStaffProfilesRaw();
}

export async function listIncidentsRaw(): Promise<Incident[]> {
  const db = getDbClient();
  if (!db) {
    throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);
  }

  const PAGE_SIZE = 500;
  const allRows: Record<string, unknown>[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await db
      .from('incidents')
      .select('*')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      logger.error('Failed to list incidents', { code: error.code });
      throw new DbError('Failed to load incidents.', 'INTERNAL', 500);
    }

    const batch = (data || []) as Record<string, unknown>[];
    allRows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  const normalized = allRows.map((row) => normalizeIncidentRow(row));
  // Exclude demo rows from real queues & metrics
  return normalized.filter((inc) => !inc.isDemo);
}

export async function listPublicIncidents(): Promise<PublicIncidentSummary[]> {
  const all = await listIncidentsRaw();
  return all.slice(0, 50).map(toPublicIncidentSummary);
}

export async function listReporterIncidents(reporterId: string): Promise<Incident[]> {
  const db = getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  const { data, error } = await db
    .from('incidents')
    .select('*')
    .eq('reporter_id', reporterId)
    .order('created_at', { ascending: false });

  if (error) {
    if (isColumnMissingError(error)) {
      throw new DbError(
        'Database schema requires migration 002 (reporter_id column missing).',
        'SCHEMA_MISSING',
        503
      );
    }
    logger.error('Failed to list reporter incidents', { code: error.code });
    throw new DbError('Failed to load your reports.', 'INTERNAL', 500);
  }

  return (data || [])
    .map((row) => normalizeIncidentRow(row as Record<string, unknown>))
    .filter((inc) => !inc.isDemo);
}

export async function listOfficerQueue(params: {
  viewerId: string;
  tab: 'all' | 'new' | 'active' | 'needs_action' | 'overdue' | 'monitoring' | 'closed';
  category: 'all' | IncidentCategory;
  assigned: 'all' | 'me' | 'unassigned';
  stationId?: string;
  sort: 'priority' | 'newest';
  q: string;
  page: number;
  pageSize: number;
}): Promise<{
  items: (Incident & { priority: ReturnType<typeof assessIncidentPriority>; openTasksCount: number; overdueTasksCount: number })[];
  counts: OfficerQueueCounts;
  total: number;
  page: number;
  pageSize: number;
  tasksSchemaReady: boolean;
}> {
  const [incidents, staffMap, allTasksRes] = await Promise.all([
    listIncidentsRaw(),
    loadStaffMap(),
    listAllCorrectiveActionsSafe(),
  ]);

  const tasksByInc = new Map<string, CorrectiveAction[]>();
  for (const t of allTasksRes.tasks) {
    const arr = tasksByInc.get(t.incidentId) ?? [];
    arr.push(t);
    tasksByInc.set(t.incidentId, arr);
  }

  const todayStr = getIstDateString();

  const enriched = incidents.map((inc) => {
    const incTasks = tasksByInc.get(inc.id) ?? [];
    const priority = assessIncidentPriority(inc, incTasks);
    const openTasksCount = incTasks.filter((t) => t.status !== 'completed').length;
    const overdueTasksCount = incTasks.filter(
      (t) => t.status !== 'completed' && Boolean(t.dueDate && t.dueDate < todayStr)
    ).length;
    return {
      ...inc,
      assignedOfficerName: inc.assignedOfficerId ? staffMap.get(inc.assignedOfficerId) ?? 'Assigned officer' : null,
      priority,
      openTasksCount,
      overdueTasksCount,
    };
  });

  // Compute full-dataset counts BEFORE pagination
  const counts: OfficerQueueCounts = {
    all: enriched.length,
    active: enriched.filter((i) => i.status !== 'closed').length,
    newCount: enriched.filter((i) => i.status === 'open' && !i.assignedOfficerId).length,
    needsAction: enriched.filter((i) => i.status !== 'closed' && (i.priority.tier === 'urgent' || i.priority.tier === 'needs_review')).length,
    unassigned: enriched.filter((i) => i.status !== 'closed' && !i.assignedOfficerId).length,
    overdue: enriched.filter((i) => i.status !== 'closed' && i.priority.hasOverdueTask).length,
    monitoring: enriched.filter((i) => i.status !== 'closed' && Boolean(i.monitoringRequired)).length,
    closed: enriched.filter((i) => i.status === 'closed').length,
  };

  const needle = params.q.trim().toLowerCase();
  const filtered = enriched.filter((inc) => {
    if (params.tab === 'new' && !(inc.status === 'open' && !inc.assignedOfficerId)) return false;
    if (params.tab === 'active' && inc.status === 'closed') return false;
    if (params.tab === 'needs_action' && !(inc.status !== 'closed' && (inc.priority.tier === 'urgent' || inc.priority.tier === 'needs_review'))) return false;
    if (params.tab === 'overdue' && !(inc.status !== 'closed' && inc.priority.hasOverdueTask)) return false;
    if (params.tab === 'monitoring' && !(inc.status !== 'closed' && Boolean(inc.monitoringRequired))) return false;
    if (params.tab === 'closed' && inc.status !== 'closed') return false;

    if (params.category !== 'all' && inc.category !== params.category) return false;
    if (params.assigned === 'me' && inc.assignedOfficerId !== params.viewerId) return false;
    if (params.assigned === 'unassigned' && inc.assignedOfficerId) return false;
    if (params.stationId && inc.stationId !== params.stationId) return false;

    if (needle) {
      const hay = [
        inc.id,
        inc.title,
        inc.locationName,
        inc.assignedOfficerName ?? 'unassigned',
        inc.category,
        inc.pollutant ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  if (params.sort === 'priority') {
    filtered.sort((a, b) => compareByPriority({ incident: a, priority: a.priority }, { incident: b, priority: b.priority }));
  } else {
    filtered.sort((a, b) => Date.parse(b.updatedAt ?? b.createdAt) - Date.parse(a.updatedAt ?? a.createdAt));
  }

  const total = filtered.length;
  const start = (params.page - 1) * params.pageSize;
  const items = filtered.slice(start, start + params.pageSize);

  return {
    items,
    counts,
    total,
    page: params.page,
    pageSize: params.pageSize,
    tasksSchemaReady: allTasksRes.schemaReady,
  };
}

export async function listCaseMeasurements(incidentId: string): Promise<CaseMeasurement[]> {
  const db = getDbClient();
  if (!db) return [];
  const { data, error } = await db
    .from('case_measurements')
    .select('id, incident_id, metric, value, unit, observed_at, source, averaging_period, context, verification_state, created_at')
    .eq('incident_id', incidentId)
    .order('created_at', { ascending: false });
  if (error || !data) {
    if (error && !isTableMissingError(error)) {
      logger.warn('Failed to load case measurements', { code: error.code });
    }
    return [];
  }
  return (data as Record<string, unknown>[]).map((r) => toCamel<CaseMeasurement>(r));
}

export async function getIncident(id: string): Promise<{
  incident: Incident;
  events: CaseEvent[];
  analysis: Analysis | null;
} | null> {
  const db = getDbClient();
  if (!db) {
    throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);
  }

  const { data: incData, error: incError } = await db
    .from('incidents')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (incError) {
    // Invalid UUID syntax in Postgres -> treat cleanly as not found
    if (incError.code === '22P02') return null;
    logger.error('Failed to fetch incident', { id, code: incError.code });
    throw new DbError('Failed to retrieve case record.', 'INTERNAL', 500);
  }

  if (!incData) return null;

  const incident = normalizeIncidentRow(incData as Record<string, unknown>);

  const [eventsRes, analysisRes, staffMap] = await Promise.all([
    db
      .from('case_events')
      .select('*')
      .eq('incident_id', id)
      .order('created_at', { ascending: false }),
    db
      .from('analyses')
      .select('*')
      .eq('incident_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    incident.assignedOfficerId ? loadStaffMap() : Promise.resolve(new Map<string, string>()),
  ]);

  if (incident.assignedOfficerId) {
    incident.assignedOfficerName = staffMap.get(incident.assignedOfficerId) ?? 'Assigned officer';
  }

  return {
    incident,
    events: eventsRes.data ? toCamel<CaseEvent[]>(eventsRes.data) : [],
    analysis: analysisRes.data ? toCamel<Analysis>(analysisRes.data) : null,
  };
}

export interface CreateIncidentInput {
  category: IncidentCategory;
  title: string;
  description?: string;
  observationTypes?: string[];
  observedAt?: string | null;
  pollutant?: Pollutant | null;
  reportedValue?: number | null;
  measurementUnit?: string | null;
  measurementMetric?: string | null;
  measurementSource?: string | null;
  averagingPeriod?: string | null;
  measurementContext?: string | null;
  stationId?: string | null;
  locationName: string;
  lat?: number | null;
  lng?: number | null;
  imageUrl?: string | null;
  reporterId?: string | null;
  submissionId?: string | null;
}

export async function createIncident(data: CreateIncidentInput): Promise<Incident> {
  const db = getDbClient();
  if (!db) {
    throw new DbError('Database is not configured. Report could not be saved.', 'UNAVAILABLE', 503);
  }

  const station = data.stationId ? await getStation(data.stationId) : null;
  const now = new Date().toISOString();
  const latitude = data.lat !== undefined && data.lat !== null ? data.lat : station?.lat ?? null;
  const longitude = data.lng !== undefined && data.lng !== null ? data.lng : station?.lng ?? null;

  // Strict non-air separation: keep legacy reported_value / pollutant NULL on non-air rows
  // so legacy CHECK (reported_value IS NULL OR pollutant IS NOT NULL) is never violated!
  const isAir = data.category === 'air';
  const payload: Record<string, unknown> = {
    title: data.title,
    description: data.description || null,
    category: data.category,
    pollutant: isAir ? (data.pollutant ?? null) : null,
    reported_value: isAir ? (data.reportedValue ?? null) : null,
    station_id: data.stationId ?? null,
    location_name: data.locationName,
    lat: latitude,
    lng: longitude,
    image_url: data.imageUrl || null,
    status: 'open' as CaseStatus,
    reporter_id: data.reporterId ?? null,
    observed_at: data.observedAt || null,
    observation_types: data.observationTypes ?? [],
    measurement_source: data.measurementSource || null,
    averaging_period: data.averagingPeriod || null,
    created_at: now,
    submission_id: data.submissionId || null,
  };

  let res = await db.from('incidents').insert(payload).select('*').single();
  if (res.error && isColumnMissingError(res.error)) {
    const { submission_id: _drop, ...withoutSubmission } = payload;
    void _drop;
    res = await db.from('incidents').insert(withoutSubmission).select('*').single();
  }

  if (res.error) {
    if (isColumnMissingError(res.error)) {
      throw new DbError(
        'Database schema requires migrations 002 & 003 before saving full incident metadata.',
        'SCHEMA_MISSING',
        503
      );
    }
    logger.error('Incident insert failed', { code: res.error.code, message: res.error.message });
    throw new DbError(
      'Unable to persist incident report to database. Please try again.',
      'INTERNAL',
      500
    );
  }

  if (!res.data) {
    throw new DbError('Database returned empty record after insert.', 'INTERNAL', 500);
  }

  const incident = normalizeIncidentRow(res.data as Record<string, unknown>);

  // Save category-specific measurement if provided (never forces non-air into PM enum)
  if (data.reportedValue !== null && data.reportedValue !== undefined && data.category !== 'air') {
    const measRes = await db.from('case_measurements').insert({
      incident_id: incident.id,
      metric: data.measurementMetric || data.category,
      value: data.reportedValue,
      unit: data.measurementUnit || '',
      observed_at: data.observedAt || null,
      source: data.measurementSource || 'citizen_report',
      averaging_period: data.averagingPeriod || null,
      context: data.measurementContext || null,
      verification_state: 'unverified',
    });
    if (measRes.error && !isTableMissingError(measRes.error)) {
      logger.warn('Failed to store auxiliary case measurement', { code: measRes.error.code });
    }
  }

  // Ensure EXACTLY ONE report-created event (works whether vayu_report_created trigger exists or not!)
  const { data: existingReportEv } = await db
    .from('case_events')
    .select('id')
    .eq('incident_id', incident.id)
    .eq('kind', 'report')
    .limit(1);

  if (!existingReportEv || existingReportEv.length === 0) {
    const evInsert = await db.from('case_events').insert({
      incident_id: incident.id,
      kind: 'report',
      text: data.title,
      visibility: 'resident',
      actor_id: data.reporterId ?? null,
      actor_role: data.reporterId ? 'resident' : 'guest',
      created_at: now,
    });
    if (evInsert.error && isColumnMissingError(evInsert.error)) {
      await db.from('case_events').insert({
        incident_id: incident.id,
        kind: 'report',
        text: data.title,
        created_at: now,
      });
    }
  }

  return incident;
}

export async function createAnalysis(
  incidentId: string,
  analysisInput: Omit<Analysis, 'id' | 'createdAt'>,
  actor?: { id: string; role: string }
): Promise<Analysis> {
  const db = getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  const now = new Date().toISOString();
  const summary = summarizeText(analysisInput.explanation);

  // Try versioned atomic RPC first (avoids 15-arg vs 17-arg record_analysis overload)
  const rpcRes = await db.rpc('v2_record_analysis', {
    p_incident_id: incidentId,
    p_is_anomaly: analysisInput.isAnomaly,
    p_z_score: analysisInput.zScore,
    p_forecast: analysisInput.forecast,
    p_forecast_kind: analysisInput.forecastKind ?? 'unavailable',
    p_forecast_reason: analysisInput.forecastReason ?? null,
    p_threshold: analysisInput.threshold,
    p_standard_ref: analysisInput.standardRef,
    p_current_aqi: analysisInput.currentAqi,
    p_aqi_bucket: analysisInput.aqiBucket,
    p_data_quality: analysisInput.dataQuality,
    p_unknowns: analysisInput.unknowns,
    p_explanation: analysisInput.explanation,
    p_next_step: analysisInput.nextStep,
    p_cache_hit: analysisInput.cacheHit,
    p_fallback: analysisInput.fallback,
    p_fingerprint: analysisInput.fingerprint ?? null,
    p_summary: summary,
    p_actor_id: actor?.id ?? null,
    p_actor_role: actor?.role ?? null,
  });

  if (!rpcRes.error && rpcRes.data) {
    return toCamel<Analysis>(rpcRes.data);
  }

  // Fallback to direct insert if v2_record_analysis migration has not been applied yet
  const baseInsert = {
    incident_id: incidentId,
    is_anomaly: analysisInput.isAnomaly,
    z_score: analysisInput.zScore ?? 0,
    forecast: analysisInput.forecast,
    threshold: analysisInput.threshold,
    standard_ref: analysisInput.standardRef,
    current_aqi: analysisInput.currentAqi,
    aqi_bucket: analysisInput.aqiBucket,
    data_quality: analysisInput.dataQuality,
    unknowns: analysisInput.unknowns,
    explanation: analysisInput.explanation,
    next_step: analysisInput.nextStep,
    cache_hit: analysisInput.cacheHit,
    fallback: analysisInput.fallback,
    created_at: now,
  };

  const { data: resData, error: resError } = await db
    .from('analyses')
    .insert(baseInsert)
    .select('*')
    .single();

  if (resError || !resData) {
    logger.error('Failed to persist analysis', { code: resError?.code });
    throw new DbError('Failed to save screening analysis.', 'INTERNAL', 500);
  }

  await db.from('case_events').insert({
    incident_id: incidentId,
    kind: 'analysis',
    text: summary,
    created_at: now,
  });

  return toCamel<Analysis>(resData);
}

export async function createEvent(
  incidentId: string,
  event: {
    kind: 'action' | 'note' | 'assignment' | 'task';
    text: string;
    visibility?: EventVisibility;
    imageUrl?: string | null;
    actorId?: string | null;
    actorRole?: string | null;
    taskId?: string | null;
  }
): Promise<CaseEvent> {
  const existing = await getIncident(incidentId);
  if (!existing) throw new DbError('Incident not found.', 'NOT_FOUND', 404);
  if (existing.incident.status === 'closed') {
    throw new DbError('Case is closed and locked.', 'BAD_TRANSITION', 409);
  }

  const db = getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  const now = new Date().toISOString();
  const extended = {
    incident_id: incidentId,
    kind: event.kind,
    text: event.text,
    image_url: event.imageUrl ?? null,
    visibility: event.visibility ?? (event.kind === 'note' ? 'internal' : 'resident'),
    actor_id: event.actorId ?? null,
    actor_role: event.actorRole ?? null,
    task_id: event.taskId ?? null,
    created_at: now,
  };

  let res = await db.from('case_events').insert(extended).select('*').single();

  if (res.error && isColumnMissingError(res.error)) {
    res = await db
      .from('case_events')
      .insert({
        incident_id: incidentId,
        kind: event.kind === 'action' ? 'action' : 'action',
        text: event.visibility === 'internal' ? `[INTERNAL] ${event.text}` : event.text,
        image_url: event.imageUrl ?? null,
        created_at: now,
      })
      .select('*')
      .single();
  }

  if (res.error || !res.data) {
    logger.error('Failed to insert case event', { code: res.error?.code });
    throw new DbError('Failed to record case update.', 'INTERNAL', 500);
  }

  const created = toCamel<CaseEvent>(res.data);

  // Create resident notification if visible to reporter
  if (
    existing.incident.reporterId &&
    (event.visibility ?? 'resident') === 'resident' &&
    event.kind !== 'note'
  ) {
    await createNotificationSafe({
      userId: existing.incident.reporterId,
      incidentId,
      eventId: created.id,
      kind: event.kind,
      message: summarizeText(event.text, 160),
    });
  }

  return created;
}

export function mapPatchIncidentRpcError(err: { code?: string; message?: string }): DbError {
  if (err.code === '40001') {
    if (err.message?.includes('CASE_CLOSED')) {
      return new DbError('Closed cases are locked and cannot be modified.', 'BAD_TRANSITION', 409);
    }
    return new DbError('Concurrent status conflict. Please refresh.', 'CONFLICT', 409);
  }
  if (err.code === 'P0001') {
    if (err.message?.includes('VERSION_REQUIRED')) {
      return new DbError('expectedVersion is required.', 'VALIDATION' as never, 400);
    }
    return new DbError(err.message || 'Invalid status transition.', 'BAD_TRANSITION', 409);
  }
  if (err.code === 'P0002') {
    return new DbError('Incident not found.', 'NOT_FOUND', 404);
  }
  if (err.code === '42883' || err.code === 'PGRST202') {
    return new DbError(
      'Atomic patch procedure v2_patch_incident missing — run migration 005.',
      'SCHEMA_MISSING',
      503
    );
  }
  return new DbError('Failed to update incident atomically.', 'INTERNAL', 500);
}

export async function updateIncidentFields(
  id: string,
  patch: {
    status?: CaseStatus;
    expectedStatus?: CaseStatus;
    expectedVersion?: number;
    reason?: string;
    assignedOfficerId?: string | null;
    isUrgent?: boolean;
    urgentReason?: string | null;
    monitoringRequired?: boolean;
  },
  actor: { id: string; role: string }
): Promise<Incident> {
  const existing = await getIncident(id);
  if (!existing) throw new DbError('Incident not found.', 'NOT_FOUND', 404);

  const db = getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  const current = existing.incident;

  // Direct generic closure is not allowed: closure requires the verified resolution proof flow.
  if (patch.status === 'closed' && current.status !== 'closed') {
    throw new DbError(
      'Direct closure is blocked. Submit after-photo proof and get resident confirmation (or an independent admin review) through the resolution flow.',
      'BAD_TRANSITION',
      409
    );
  }

  if (patch.expectedStatus && patch.expectedStatus !== current.status) {
    throw new DbError(
      'This case changed in another session. Please refresh before saving.',
      'CONFLICT',
      409
    );
  }
  if (patch.expectedVersion && current.version && patch.expectedVersion !== current.version) {
    throw new DbError(
      'This case was modified concurrently. Please refresh before saving.',
      'CONFLICT',
      409
    );
  }

  let updatedIncident = current;

  const hasStatusChange = Boolean(patch.status && patch.status !== current.status);
  const hasExtraPatch =
    patch.assignedOfficerId !== undefined ||
    patch.isUrgent !== undefined ||
    patch.urgentReason !== undefined ||
    patch.monitoringRequired !== undefined;

  if (!hasStatusChange && !hasExtraPatch) {
    return current;
  }

  const rpcRes = await db.rpc('v2_patch_incident', {
    p_id: id,
    p_expected_status: current.status,
    p_expected_version: patch.expectedVersion ?? current.version ?? 1,
    p_to: hasStatusChange ? patch.status : null,
    p_reason: patch.reason ?? null,
    p_set_assigned_officer: patch.assignedOfficerId !== undefined,
    p_assigned_officer_id: patch.assignedOfficerId ?? null,
    p_set_is_urgent: patch.isUrgent !== undefined,
    p_is_urgent: patch.isUrgent ?? false,
    p_set_urgent_reason: patch.urgentReason !== undefined,
    p_set_monitoring_required: patch.monitoringRequired !== undefined,
    p_urgent_reason: patch.urgentReason ?? null,
    p_monitoring_required: patch.monitoringRequired ?? false,
    p_actor_id: actor.id,
    p_actor_role: actor.role,
  });

  if (rpcRes.error) {
    const mapped = mapPatchIncidentRpcError(rpcRes.error);
    if (mapped.code === 'INTERNAL') {
      logger.error('v2_patch_incident failed', { code: rpcRes.error.code });
    }
    throw mapped;
  }

  updatedIncident = normalizeIncidentRow(rpcRes.data as Record<string, unknown>);

  if (hasStatusChange && patch.status && current.reporterId) {
    await createNotificationSafe({
      userId: current.reporterId,
      incidentId: id,
      eventId: null,
      kind: 'status_change',
      message: `Case status updated to ${patch.status.replace('_', ' ')}`,
    });
  }

  if (
    patch.assignedOfficerId !== undefined &&
    patch.assignedOfficerId !== current.assignedOfficerId &&
    patch.assignedOfficerId
  ) {
    await createNotificationSafe({
      userId: patch.assignedOfficerId,
      incidentId: id,
      eventId: null,
      kind: 'assignment',
      message: `You were assigned case: ${summarizeText(current.title, 80)}`,
    });
  }

  return updatedIncident;
}

// ---------------------------------------------------------------------------
// CORRECTIVE ACTIONS (tasks — separate from CaseStatus)
// ---------------------------------------------------------------------------
export async function listAllCorrectiveActionsSafePublic(): Promise<{ tasks: CorrectiveAction[]; schemaReady: boolean }> {
  return listAllCorrectiveActionsSafe();
}

async function listAllCorrectiveActionsSafe(): Promise<{ tasks: CorrectiveAction[]; schemaReady: boolean }> {
  const db = getDbClient();
  if (!db) return { tasks: [], schemaReady: false };

  const { data, error } = await db
    .from('corrective_actions')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    if (isTableMissingError(error)) {
      return { tasks: [], schemaReady: false };
    }
    logger.warn('Failed to fetch corrective actions', { code: error.code });
    return { tasks: [], schemaReady: false };
  }

  const staffMap = await loadStaffMap();
  const tasks = (data || []).map((row) => {
    const c = toCamel<CorrectiveAction>(row);
    return {
      ...c,
      assigneeName: c.assigneeId ? staffMap.get(c.assigneeId) ?? 'Officer' : null,
    };
  });
  return { tasks, schemaReady: true };
}

export async function listCorrectiveActions(incidentId: string): Promise<{
  tasks: CorrectiveAction[];
  schemaReady: boolean;
}> {
  const db = getDbClient();
  if (!db) return { tasks: [], schemaReady: false };

  const { data, error } = await db
    .from('corrective_actions')
    .select('*')
    .eq('incident_id', incidentId)
    .order('created_at', { ascending: false });

  if (error) {
    if (isTableMissingError(error)) return { tasks: [], schemaReady: false };
    throw new DbError('Failed to load corrective tasks.', 'INTERNAL', 500);
  }

  const staffMap = await loadStaffMap();
  const tasks = (data || []).map((row) => {
    const c = toCamel<CorrectiveAction>(row);
    return {
      ...c,
      assigneeName: c.assigneeId ? staffMap.get(c.assigneeId) ?? 'Officer' : null,
    };
  });
  return { tasks, schemaReady: true };
}

export async function createCorrectiveAction(
  incidentId: string,
  input: { title: string; assigneeId?: string | null; dueDate?: string | null },
  actor: { id: string; role: string }
): Promise<CorrectiveAction> {
  const db = getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  const existing = await getIncident(incidentId);
  if (!existing) throw new DbError('Incident not found.', 'NOT_FOUND', 404);
  if (existing.incident.status === 'closed') {
    throw new DbError('Cannot add tasks to a closed case.', 'BAD_TRANSITION', 409);
  }

  const { data, error } = await db
    .from('corrective_actions')
    .insert({
      incident_id: incidentId,
      title: input.title,
      assignee_id: input.assigneeId ?? null,
      due_date: input.dueDate ?? null,
      status: 'pending',
      created_by: actor.id,
      revision: 1,
    })
    .select('*')
    .single();

  if (error) {
    if (isTableMissingError(error)) {
      throw new DbError('Corrective tasks require SQL migration 002.', 'SCHEMA_MISSING', 503);
    }
    throw new DbError('Failed to create corrective task.', 'INTERNAL', 500);
  }

  const created = toCamel<CorrectiveAction>(data);
  await createEvent(incidentId, {
    kind: 'task',
    text: `Task added: ${input.title}`,
    visibility: 'internal',
    actorId: actor.id,
    actorRole: actor.role,
    taskId: created.id,
  }).catch(() => null);

  if (input.assigneeId) {
    await createNotificationSafe({
      userId: input.assigneeId,
      incidentId,
      eventId: null,
      kind: 'task',
      message: `New task assigned: ${summarizeText(input.title, 100)}`,
    });
  }

  return created;
}

export async function updateCorrectiveAction(
  taskId: string,
  patch: {
    status?: CorrectiveActionStatus;
    title?: string;
    assigneeId?: string | null;
    dueDate?: string | null;
    expectedRevision?: number;
  },
  actor: { id: string; role: string }
): Promise<CorrectiveAction> {
  const db = getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  const { data: currentRow, error: curErr } = await db
    .from('corrective_actions')
    .select('*')
    .eq('id', taskId)
    .maybeSingle();

  if (curErr) {
    if (isTableMissingError(curErr)) {
      throw new DbError('Corrective tasks require SQL migration 002.', 'SCHEMA_MISSING', 503);
    }
    throw new DbError('Failed to load corrective task.', 'INTERNAL', 500);
  }
  if (!currentRow) throw new DbError('Corrective task not found.', 'NOT_FOUND', 404);

  const current = toCamel<CorrectiveAction>(currentRow);
  const parentInc = await getIncident(current.incidentId);
  if (parentInc?.incident.status === 'closed') {
    throw new DbError('Tasks are locked on closed cases.', 'BAD_TRANSITION', 409);
  }
  if (patch.expectedRevision && current.revision !== patch.expectedRevision) {
    throw new DbError('Task changed concurrently. Please refresh.', 'CONFLICT', 409);
  }

  const upd: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
    revision: current.revision + 1,
  };
  if (patch.status !== undefined) {
    upd.status = patch.status;
    upd.completed_at = patch.status === 'completed' ? new Date().toISOString() : null;
  }
  if (patch.title !== undefined) upd.title = patch.title;
  if (patch.assigneeId !== undefined) upd.assignee_id = patch.assigneeId;
  if (patch.dueDate !== undefined) upd.due_date = patch.dueDate;

  const { data: updatedRow, error: updErr } = await db
    .from('corrective_actions')
    .update(upd)
    .eq('id', taskId)
    .eq('revision', current.revision)
    .select('*')
    .maybeSingle();

  if (updErr) throw new DbError('Failed to update task.', 'INTERNAL', 500);
  if (!updatedRow) throw new DbError('Task changed concurrently. Please refresh.', 'CONFLICT', 409);

  const updated = toCamel<CorrectiveAction>(updatedRow);

  if (patch.status && patch.status !== current.status) {
    await createEvent(updated.incidentId, {
      kind: 'task',
      text: `Task "${updated.title}" marked ${patch.status.replace('_', ' ')}`,
      visibility: 'internal',
      actorId: actor.id,
      actorRole: actor.role,
      taskId: updated.id,
    }).catch(() => null);
  }

  if (
    patch.assigneeId !== undefined &&
    patch.assigneeId !== current.assigneeId &&
    patch.assigneeId
  ) {
    await createNotificationSafe({
      userId: patch.assigneeId,
      incidentId: updated.incidentId,
      eventId: null,
      kind: 'task',
      message: `Task assigned to you: ${summarizeText(updated.title, 100)}`,
    });
  }

  return updated;
}

export async function addResidentSiteData(
  incidentId: string,
  input: {
    metric?: string | null;
    value?: number | null;
    unit?: string | null;
    observedAt?: string | null;
    note: string;
  },
  actor: { id: string; role: 'resident' | 'officer' | 'admin' }
): Promise<{ event: CaseEvent; measurement: CaseMeasurement | null; updatedIncident: Incident }> {
  const db = getAdminSupabase() || getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  const existing = await getIncident(incidentId);
  if (!existing) throw new DbError('Incident not found.', 'NOT_FOUND', 404);
  const inc = existing.incident;
  if (inc.status === 'closed') {
    throw new DbError('Cannot add new site data to a closed case.', 'BAD_TRANSITION', 409);
  }

  const isStaff = actor.role === 'officer' || actor.role === 'admin';
  if (!isStaff && inc.reporterId !== actor.id) {
    throw new DbError('Only the reporting resident or staff can add site data.', 'INTERNAL', 403);
  }

  const hasNumeric = input.value !== undefined && input.value !== null && Number.isFinite(input.value);
  const metric = (input.metric || (inc.category === 'air' ? inc.pollutant || 'PM2.5' : inc.category)).trim();
  const unit = (input.unit || (inc.category === 'air' ? 'µg/m³' : '')).trim();
  const observedAt = input.observedAt || new Date().toISOString();

  let measurement: CaseMeasurement | null = null;
  if (hasNumeric) {
    const verificationState = isStaff ? 'field_verified' : 'unverified';
    const mRes = await db
      .from('case_measurements')
      .insert({
        incident_id: incidentId,
        metric,
        value: input.value,
        unit: unit || 'unit',
        observed_at: observedAt,
        source: isStaff ? 'field_officer' : 'resident_update',
        averaging_period: 'spot',
        context: input.note.slice(0, 140),
        verification_state: verificationState,
      })
      .select('id, incident_id, metric, value, unit, observed_at, source, averaging_period, context, verification_state, created_at')
      .maybeSingle();
    if (!mRes.error && mRes.data) {
      measurement = toCamel<CaseMeasurement>(mRes.data);
    } else if (mRes.error && !isTableMissingError(mRes.error)) {
      logger.warn('Failed to persist site measurement', { code: mRes.error.code });
    }
  }

  // Update air reading fields on the incident so re-analysis directly reflects the new reading
  let updatedIncident = inc;
  if (hasNumeric && inc.category === 'air' && (metric === 'PM2.5' || metric === 'PM10')) {
    const updRes = await db
      .from('incidents')
      .update({
        pollutant: metric,
        reported_value: input.value,
        observed_at: observedAt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', incidentId)
      .select('*')
      .maybeSingle();
    if (!updRes.error && updRes.data) {
      updatedIncident = normalizeIncidentRow(updRes.data as Record<string, unknown>);
    }
  }

  const eventText = hasNumeric
    ? `New site reading (${metric}: ${input.value}${unit ? ` ${unit}` : ''}) — ${input.note}`
    : `New site data update — ${input.note}`;

  const ev = await createEvent(incidentId, {
    kind: 'note',
    text: eventText,
    visibility: 'resident',
    actorId: actor.id,
    actorRole: actor.role,
  });

  // Notify assigned officer (or all enrolled officers/admins when unassigned)
  if (!isStaff) {
    if (inc.assignedOfficerId) {
      await createNotificationSafe({
        userId: inc.assignedOfficerId,
        incidentId,
        eventId: ev.id,
        kind: 'status_change',
        message: `Resident added new site data on "${summarizeText(inc.title, 60)}" — ready to re-analyse.`,
      });
    } else {
      const staff = await loadStaffProfilesRaw().catch(() => []);
      for (const s of staff) {
        await createNotificationSafe({
          userId: s.id,
          incidentId,
          eventId: ev.id,
          kind: 'status_change',
          message: `New resident site data on unassigned case "${summarizeText(inc.title, 60)}" — ready to review & re-analyse.`,
        });
      }
    }
  }

  return { event: ev, measurement, updatedIncident };
}

// ---------------------------------------------------------------------------
// PRIVATE CASE EVIDENCE METADATA
// ---------------------------------------------------------------------------
export async function listCaseEvidence(incidentId: string): Promise<{
  items: CaseEvidence[];
  schemaReady: boolean;
}> {
  const db = getDbClient();
  if (!db) return { items: [], schemaReady: false };

  const { data, error } = await db
    .from('case_evidence')
    .select('*')
    .eq('incident_id', incidentId)
    .order('created_at', { ascending: false });

  if (error) {
    if (isTableMissingError(error)) return { items: [], schemaReady: false };
    logger.warn('Failed to fetch case evidence', { code: error.code });
    return { items: [], schemaReady: false };
  }

  return { items: toCamel<CaseEvidence[]>(data || []), schemaReady: true };
}

export async function recordCaseEvidence(input: {
  incidentId: string;
  uploaderId: string | null;
  storageKey: string;
  originalName: string;
  mediaType: string;
  sizeBytes: number;
  purpose?: 'report' | 'inspection' | 'resolution';
  inspectionId?: string | null;
  uploadId?: string | null;
}): Promise<CaseEvidence> {
  const db = getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  const base = {
    incident_id: input.incidentId,
    uploader_id: input.uploaderId,
    storage_key: input.storageKey,
    original_name: input.originalName.slice(0, 180),
    media_type: input.mediaType,
    size_bytes: input.sizeBytes,
    verification_state: 'unverified',
  };
  const extended = {
    ...base,
    purpose: input.purpose ?? 'report',
    inspection_id: input.inspectionId ?? null,
    upload_id: input.uploadId ?? null,
  };

  let { data, error } = await db.from('case_evidence').insert(extended).select('*').single();
  if (error && isColumnMissingError(error)) {
    const fallback = await db.from('case_evidence').insert(base).select('*').single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    if (isTableMissingError(error)) {
      throw new DbError('Private evidence tracking requires SQL migration 002.', 'SCHEMA_MISSING', 503);
    }
    throw new DbError('Failed to save evidence record.', 'INTERNAL', 500);
  }

  return toCamel<CaseEvidence>(data);
}

// ---------------------------------------------------------------------------
// SCOPED NOTIFICATIONS
// ---------------------------------------------------------------------------
async function createNotificationSafe(input: {
  userId: string;
  incidentId: string;
  eventId: string | null;
  kind: string;
  message: string;
}) {
  const db = getDbClient();
  if (!db) return;
  await db
    .from('notifications')
    .insert({
      user_id: input.userId,
      incident_id: input.incidentId,
      event_id: input.eventId,
      kind: input.kind,
      message: input.message,
    })
    .then(
      () => null,
      () => null
    );
}

export async function listUserNotifications(userId: string): Promise<{
  items: NotificationItem[];
  unreadCount: number;
  schemaReady: boolean;
}> {
  const db = getDbClient();
  if (!db) return { items: [], unreadCount: 0, schemaReady: false };

  const [listRes, countRes] = await Promise.all([
    db
      .from('notifications')
      .select('id, incident_id, kind, message, read_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
    db
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('read_at', null),
  ]);

  if (listRes.error) {
    if (isTableMissingError(listRes.error)) {
      return { items: [], unreadCount: 0, schemaReady: false };
    }
    return { items: [], unreadCount: 0, schemaReady: false };
  }

  const rows = (listRes.data || []) as {
    id: string;
    incident_id: string;
    kind: string;
    message: string;
    read_at: string | null;
    created_at: string;
  }[];

  const items: NotificationItem[] = rows.map((r) => ({
    id: r.id,
    incidentId: r.incident_id,
    incidentTitle: r.message,
    kind: r.kind,
    message: r.message,
    createdAt: r.created_at,
    read: Boolean(r.read_at),
  }));

  return {
    items,
    unreadCount: countRes.count ?? items.filter((i) => !i.read).length,
    schemaReady: true,
  };
}

export async function markNotificationsRead(userId: string, ids?: string[]): Promise<void> {
  const db = getDbClient();
  if (!db) return;
  let query = db
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('read_at', null);

  if (ids && ids.length > 0) {
    query = query.in('id', ids);
  }
  await query;
}

// ---------------------------------------------------------------------------
// INCIDENT RESEARCH (NO silent memory fallback!)
// ---------------------------------------------------------------------------
export async function getLatestResearch(incidentId: string): Promise<IncidentResearch | null> {
  const db = getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  const { data, error } = await db
    .from('incident_research')
    .select('*')
    .eq('incident_id', incidentId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (error.code === '22P02' || isTableMissingError(error)) return null;
    logger.error('Failed to fetch incident research', { code: error.code });
    return null;
  }

  return data ? toCamel<IncidentResearch>(data) : null;
}

export async function saveIncidentResearch(
  incidentId: string,
  researchData: Omit<IncidentResearch, 'id' | 'incidentId' | 'createdAt'> & { fingerprint?: string }
): Promise<IncidentResearch> {
  const db = getDbClient();
  if (!db) throw new DbError('Database is not configured.', 'UNAVAILABLE', 503);

  const record = {
    incident_id: incidentId,
    summary: researchData.summary,
    similar_incidents: researchData.similarIncidents,
    recommended_actions: researchData.recommendedActions,
    sources: researchData.sources,
    limitations: researchData.limitations,
    fingerprint: researchData.fingerprint || null,
    created_at: new Date().toISOString(),
  };

  const { data, error } = await db
    .from('incident_research')
    .insert(record)
    .select('*')
    .single();

  if (error || !data) {
    logger.error('Failed to persist incident research', { code: error?.code });
    throw new DbError('Failed to save research synthesis.', 'INTERNAL', 500);
  }

  return toCamel<IncidentResearch>(data);
}
