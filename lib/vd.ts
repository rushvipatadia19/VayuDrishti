import { getAdminSupabase } from '@/lib/supabase/server';
import { isTableMissingError, isColumnMissingError } from '@/lib/db';
import { logger } from '@/lib/logger';
import { distanceM } from '@/lib/environment-logic';

type Row = Record<string, unknown>;

export function vdDb() {
  return getAdminSupabase();
}

export function vdCamel<T>(obj: unknown): T {
  if (obj === null || obj === undefined) return obj as T;
  if (Array.isArray(obj)) return obj.map((i) => vdCamel(i)) as unknown as T;
  if (typeof obj === 'object' && (obj as object).constructor === Object) {
    const out: Row = {};
    for (const [k, v] of Object.entries(obj as Row)) {
      const ck = k.replace(/_([a-z0-9])/g, (_, l: string) => l.toUpperCase());
      out[ck] = vdCamel(v);
    }
    return out as T;
  }
  return obj as T;
}

// ---------------------------------------------------------------------------
// Quota (shared with demo fallback)
// ---------------------------------------------------------------------------
const localWindows = new Map<string, { start: number; hits: number }>();

export async function takeQuota(key: string, limit: number, seconds: number): Promise<boolean> {
  const db = vdDb();
  if (db) {
    const res = await db.rpc('vd_take_quota', { p_key: key, p_limit: limit, p_seconds: seconds });
    if (!res.error && typeof res.data === 'boolean') return res.data;
    if (res.error && !isTableMissingError(res.error) && res.error.code !== '42883' && res.error.code !== 'PGRST202') {
      logger.warn('vd_take_quota failed; using local quota fallback', { code: res.error.code });
    }
  }
  const windowStart = Math.floor(Date.now() / (seconds * 1000)) * seconds * 1000;
  const entry = localWindows.get(key);
  const hits = entry && entry.start === windowStart ? entry.hits + 1 : 1;
  localWindows.set(key, { start: windowStart, hits });
  if (localWindows.size > 5000) {
    for (const [k, v] of localWindows) {
      if (Date.now() - v.start > seconds * 2000) localWindows.delete(k);
    }
  }
  return hits <= limit;
}

// ---------------------------------------------------------------------------
// Departments
// ---------------------------------------------------------------------------
export interface Department {
  id: string;
  name: string;
  jurisdiction: string;
  categories: string[];
  areaCodes: string[];
  responseMinutes: number | null;
  seniorId: string | null;
  enabled: boolean;
}

export async function listDepartments(includeDisabled = false): Promise<Department[]> {
  const db = vdDb();
  if (!db) return [];
  let q = db.from('vd_departments').select('*').order('name', { ascending: true });
  if (!includeDisabled) q = q.eq('enabled', true);
  const { data, error } = await q;
  if (error) {
    if (!isTableMissingError(error)) logger.warn('Failed to list departments', { code: error.code });
    return [];
  }
  return vdCamel<Department[]>(data || []);
}

export async function upsertDepartment(
  input: Partial<Department> & { name: string; jurisdiction: string; categories: string[] },
  id?: string
): Promise<{ department?: Department; error?: string; code?: string }> {
  const db = vdDb();
  if (!db) return { error: 'Database not configured', code: 'UNAVAILABLE' };
  const payload = {
    name: input.name.trim(),
    jurisdiction: input.jurisdiction.trim(),
    categories: input.categories,
    area_codes: input.areaCodes ?? [],
    response_minutes: input.responseMinutes ?? null,
    senior_id: input.seniorId ?? null,
    enabled: input.enabled ?? true,
  };
  const res = id
    ? await db.from('vd_departments').update(payload).eq('id', id).select('*').single()
    : await db.from('vd_departments').insert(payload).select('*').single();
  if (res.error) {
    if (res.error.code === '23505') return { error: 'A department with this name and jurisdiction already exists.', code: 'CONFLICT' };
    if (isTableMissingError(res.error)) return { error: 'Run migration 008 to enable departments.', code: 'SCHEMA_MISSING' };
    return { error: 'Could not save department.', code: 'INTERNAL' };
  }
  return { department: vdCamel<Department>(res.data) };
}

// ---------------------------------------------------------------------------
// Officer requests / verification
// ---------------------------------------------------------------------------
export interface OfficerRequest {
  id: string;
  applicantId: string;
  departmentId: string;
  objectKey: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  reason: string | null;
  submittedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  purgeAfter: string | null;
  applicantEmail?: string;
  applicantName?: string;
  departmentName?: string;
  jurisdiction?: string;
}

export async function getMyOfficerRequest(applicantId: string): Promise<OfficerRequest | null> {
  const db = vdDb();
  if (!db) return null;
  const { data, error } = await db
    .from('vd_officer_requests')
    .select('*')
    .eq('applicant_id', applicantId)
    .order('submitted_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return vdCamel<OfficerRequest>(data);
}

export async function listOfficerRequests(): Promise<OfficerRequest[]> {
  const db = vdDb();
  if (!db) return [];
  const { data, error } = await db
    .from('vd_officer_requests')
    .select('*')
    .order('submitted_at', { ascending: false })
    .limit(200);
  if (error || !data) return [];
  const rows = vdCamel<OfficerRequest[]>(data);
  const [profRes, deptRes] = await Promise.all([
    db.from('profiles').select('id, email, role, full_name').limit(1000),
    db.from('vd_departments').select('id, name, jurisdiction'),
  ]);
  let profiles = profRes.data as { id: string; email?: string; role?: string; full_name?: string | null }[] | null;
  if (profRes.error) {
    const fallback = await db.from('profiles').select('id, email, role').limit(1000);
    profiles = fallback.data as { id: string; email?: string; role?: string }[] | null;
  }
  const depts = deptRes.data as { id: string; name: string; jurisdiction?: string }[] | null;
  const pMap = new Map((profiles || []).map((p) => [p.id, p]));
  const dMap = new Map((depts || []).map((d) => [d.id, d]));
  return rows.map((r) => ({
    ...r,
    applicantEmail: pMap.get(r.applicantId)?.email,
    applicantName: pMap.get(r.applicantId)?.full_name ?? undefined,
    departmentName: dMap.get(r.departmentId)?.name,
    jurisdiction: dMap.get(r.departmentId)?.jurisdiction,
  }));
}

export async function createOfficerApplication(input: {
  applicantId: string;
  departmentId: string;
  objectKey: string;
}): Promise<{ request?: OfficerRequest; error?: string; code?: string }> {
  const db = vdDb();
  if (!db) return { error: 'Database not configured', code: 'UNAVAILABLE' };
  const dept = await db
    .from('vd_departments')
    .select('id, enabled')
    .eq('id', input.departmentId)
    .maybeSingle();
  if (dept.error || !dept.data || !dept.data.enabled) {
    if (isTableMissingError(dept.error)) return { error: 'Run migration 008 to enable officer applications.', code: 'SCHEMA_MISSING' };
    return { error: 'Select an active department.', code: 'VALIDATION' };
  }
  const existing = await getMyOfficerRequest(input.applicantId);
  if (existing && (existing.status === 'pending' || existing.status === 'approved')) {
    return { error: 'You already have an active or pending officer application.', code: 'CONFLICT' };
  }
  if (existing && existing.status === 'suspended') {
    return { error: 'Suspended officer accounts cannot resubmit. Contact an administrator.', code: 'FORBIDDEN' };
  }
  const { data, error } = await db
    .from('vd_officer_requests')
    .insert({
      applicant_id: input.applicantId,
      department_id: input.departmentId,
      object_key: input.objectKey,
      status: 'pending',
    })
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') return { error: 'An active application already exists.', code: 'CONFLICT' };
    return { error: 'Could not submit application.', code: 'INTERNAL' };
  }
  return { request: vdCamel<OfficerRequest>(data) };
}

export async function reviewOfficerRequest(
  actorId: string,
  requestId: string,
  decision: 'approved' | 'rejected' | 'suspended',
  reason: string | null
): Promise<{ status?: string; error?: string; code?: string }> {
  const db = vdDb();
  if (!db) return { error: 'Database not configured', code: 'UNAVAILABLE' };
  const res = await db.rpc('vd_review_officer', {
    p_actor: actorId,
    p_request: requestId,
    p_decision: decision,
    p_reason: reason,
  });
  if (res.error) {
    const msg = res.error.message || '';
    if (msg.includes('ADMIN_REQUIRED')) return { error: 'Administrator access is required.', code: 'FORBIDDEN' };
    if (msg.includes('INVALID_REVIEW')) return { error: 'This decision is not valid for the current application status.', code: 'BAD_TRANSITION' };
    if (msg.includes('ROLE_CONFLICT')) return { error: 'The applicant role changed; refresh before reviewing.', code: 'CONFLICT' };
    if (msg.includes('ID_OR_DEPARTMENT_MISSING')) return { error: 'A verified department card and enabled department are required.', code: 'VALIDATION' };
    if (res.error.code === '42883' || res.error.code === 'PGRST202') return { error: 'Run migration 009 to enable officer review.', code: 'SCHEMA_MISSING' };
    return { error: 'Could not record the review decision.', code: 'INTERNAL' };
  }
  return { status: String(res.data) };
}

// ---------------------------------------------------------------------------
// Uploads (signed direct upload intent + finalize)
// ---------------------------------------------------------------------------
export interface UploadRow {
  id: string;
  ownerId: string;
  incidentId: string | null;
  purpose: 'report' | 'resolution' | 'inspection' | 'officer_id';
  bucket: string;
  objectKey: string;
  expiresAt: string;
  usedAt: string | null;
}

export async function createUploadIntentRow(input: {
  ownerId: string;
  incidentId: string | null;
  purpose: UploadRow['purpose'];
  bucket: string;
  objectKey: string;
  ttlMinutes?: number;
}): Promise<{ upload?: UploadRow; error?: string; code?: string }> {
  const db = vdDb();
  if (!db) return { error: 'Database not configured', code: 'UNAVAILABLE' };
  const expiresAt = new Date(Date.now() + (input.ttlMinutes ?? 15) * 60_000).toISOString();
  const { data, error } = await db
    .from('vd_uploads')
    .insert({
      owner_id: input.ownerId,
      incident_id: input.incidentId,
      purpose: input.purpose,
      bucket: input.bucket,
      object_key: input.objectKey,
      expires_at: expiresAt,
    })
    .select('*')
    .single();
  if (error) {
    if (isTableMissingError(error)) return { error: 'Run migration 008 to enable direct uploads.', code: 'SCHEMA_MISSING' };
    return { error: 'Could not start upload.', code: 'INTERNAL' };
  }
  return { upload: vdCamel<UploadRow>(data) };
}

export async function getUploadRow(uploadId: string): Promise<UploadRow | null> {
  const db = vdDb();
  if (!db) return null;
  const { data, error } = await db.from('vd_uploads').select('*').eq('id', uploadId).maybeSingle();
  if (error || !data) return null;
  return vdCamel<UploadRow>(data);
}

export async function markUploadUsed(uploadId: string): Promise<boolean> {
  const db = vdDb();
  if (!db) return false;
  const { data, error } = await db
    .from('vd_uploads')
    .update({ used_at: new Date().toISOString() })
    .eq('id', uploadId)
    .is('used_at', null)
    .select('id')
    .maybeSingle();
  return !error && Boolean(data);
}

// ---------------------------------------------------------------------------
// Resolutions (proof -> confirm/dispute)
// ---------------------------------------------------------------------------
export async function callResolution(input: {
  actorId: string;
  caseId: string;
  version: number;
  action: 'submit' | 'confirmed' | 'disputed' | 'admin_verified' | 'withdrawn';
  note: string;
  proofEvidenceId?: string | null;
}): Promise<{ incident?: unknown; error?: string; code?: string }> {
  const db = vdDb();
  if (!db) return { error: 'Database not configured', code: 'UNAVAILABLE' };
  const res = await db.rpc('vd_resolution', {
    p_actor: input.actorId,
    p_case: input.caseId,
    p_version: input.version,
    p_action: input.action,
    p_note: input.note,
    p_proof: input.proofEvidenceId ?? null,
  });
  if (res.error) {
    const msg = res.error.message || '';
    if (res.error.code === '40001' || msg.includes('VERSION_CONFLICT')) {
      return { error: 'This case changed concurrently. Refresh and try again.', code: 'CONFLICT' };
    }
    if (msg.includes('ACTION_TAKEN_AND_NOTE_REQUIRED')) return { error: 'The case must be in Action taken with a resolution note of at least 3 characters.', code: 'BAD_TRANSITION' };
    if (msg.includes('ASSIGNED_STAFF_REQUIRED')) return { error: 'Only the assigned officer (or an admin) may submit resolution proof.', code: 'FORBIDDEN' };
    if (msg.includes('AFTER_PHOTO_REQUIRED')) return { error: 'Upload a verified after-photo (JPEG/PNG/WebP) for this case first.', code: 'VALIDATION' };
    if (msg.includes('FINISH_CORRECTIVE_WORK')) return { error: 'Complete all corrective tasks and record an action before submitting proof.', code: 'BAD_TRANSITION' };
    if (msg.includes('PROOF_STALE_WITHDRAW_AND_RESUBMIT')) return { error: 'This proof is stale. Withdraw and resubmit it before closing.', code: 'CONFLICT' };
    if (msg.includes('REVIEW_NOT_ALLOWED')) return { error: 'You are not allowed to make this resolution decision.', code: 'FORBIDDEN' };
    if (res.error.code === '42883' || res.error.code === 'PGRST202') return { error: 'Run migration 009 to enable resolution reviews.', code: 'SCHEMA_MISSING' };
    return { error: 'Could not update the resolution.', code: 'INTERNAL' };
  }
  return { incident: res.data };
}

export interface ResolutionRow {
  id: string;
  incidentId: string;
  evidenceId: string;
  submittedBy: string;
  submittedAt: string;
  summary: string;
  outcome: 'pending' | 'confirmed' | 'disputed' | 'admin_verified' | 'withdrawn';
  reviewedBy: string | null;
  reviewedAt: string | null;
  reason: string | null;
  versionAtSubmission: number;
}

export async function listResolutions(incidentId: string): Promise<ResolutionRow[]> {
  const db = vdDb();
  if (!db) return [];
  const { data, error } = await db
    .from('vd_resolutions')
    .select('*')
    .eq('incident_id', incidentId)
    .order('submitted_at', { ascending: false });
  if (error || !data) return [];
  return vdCamel<ResolutionRow[]>(data);
}

// ---------------------------------------------------------------------------
// Links, support, watchlists, alerts
// ---------------------------------------------------------------------------
export async function listLinkRows(incidentId: string) {
  const db = vdDb();
  if (!db) return [];
  const { data } = await db
    .from('vd_links')
    .select('*')
    .or(`incident_id.eq.${incidentId},related_id.eq.${incidentId}`)
    .limit(50);
  return vdCamel<Row[]>(data || []);
}

export async function upsertLink(input: {
  incidentId: string;
  relatedId: string;
  kind: 'duplicate' | 'recurrence';
  state: 'suggested' | 'confirmed' | 'dismissed';
  reasons: unknown;
  reviewerId?: string | null;
}) {
  const db = vdDb();
  if (!db) return { error: 'Database not configured', code: 'UNAVAILABLE' };
  const { error } = await db.from('vd_links').upsert(
    {
      incident_id: input.incidentId,
      related_id: input.relatedId,
      kind: input.kind,
      state: input.state,
      reasons: input.reasons,
      reviewed_by: input.reviewerId ?? null,
    },
    { onConflict: 'incident_id,related_id,kind' }
  );
  if (error) return { error: 'Could not save link.', code: 'INTERNAL' };
  return { ok: true };
}

export async function addSupport(incidentId: string, userId: string) {
  const db = vdDb();
  if (!db) return { error: 'Database not configured', code: 'UNAVAILABLE' };
  const { error } = await db.from('vd_support').insert({ incident_id: incidentId, user_id: userId });
  if (error) {
    if (error.code === '23505') return { error: 'You already marked that you noticed this too.', code: 'DUPLICATE' };
    return { error: 'Could not record corroboration.', code: 'INTERNAL' };
  }
  return { ok: true };
}

export async function supportCounts(incidentIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const db = vdDb();
  if (!db || incidentIds.length === 0) return map;
  const { data } = await db.from('vd_support').select('incident_id').in('incident_id', incidentIds);
  for (const row of (data || []) as { incident_id: string }[]) {
    map.set(row.incident_id, (map.get(row.incident_id) ?? 0) + 1);
  }
  return map;
}

export interface WatchlistRow {
  id: string;
  userId: string;
  label: string;
  lat: number;
  lng: number;
  radiusM: number;
  categories: string[];
  settings: Record<string, unknown>;
  enabled: boolean;
}

export async function listWatchlists(userId: string): Promise<WatchlistRow[]> {
  const db = vdDb();
  if (!db) return [];
  const { data, error } = await db.from('vd_watchlists').select('*').eq('user_id', userId).order('label');
  if (error || !data) return [];
  return vdCamel<WatchlistRow[]>(data);
}

export async function createAlert(input: {
  userId: string;
  kind: string;
  message: string;
  dedupeKey: string;
}): Promise<void> {
  const db = vdDb();
  if (!db) return;
  await db
    .from('vd_alerts')
    .upsert(
      { user_id: input.userId, kind: input.kind, message: input.message, dedupe_key: input.dedupeKey },
      { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }
    )
    .then(() => null, () => null);
}

export async function markAlertsRead(userId: string, ids?: string[]): Promise<void> {
  const db = vdDb();
  if (!db) return;
  let q = db.from('vd_alerts').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null);
  if (ids && ids.length > 0) q = q.in('id', ids);
  await q.then(() => null, () => null);
}

export async function listAlerts(userId: string) {
  const db = vdDb();
  if (!db) return [];
  const { data } = await db
    .from('vd_alerts')
    .select('id, kind, message, read_at, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);
  return vdCamel<{ id: string; kind: string; message: string; readAt: string | null; createdAt: string }[]>(data || []);
}

// ---------------------------------------------------------------------------
// Inspections
// ---------------------------------------------------------------------------
export async function listInspections(incidentId: string) {
  const db = vdDb();
  if (!db) return [];
  const { data, error } = await db
    .from('vd_inspections')
    .select('*')
    .eq('incident_id', incidentId)
    .order('observed_at', { ascending: false });
  if (error) return [];
  return vdCamel<Row[]>(data || []);
}

export async function createInspection(input: {
  incidentId: string;
  officerId: string;
  observedAt: string;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  checklist: Record<string, unknown>;
  notes: string | null;
  followUpAt: string | null;
}) {
  const db = vdDb();
  if (!db) return { error: 'Database not configured', code: 'UNAVAILABLE' };
  const { data, error } = await db
    .from('vd_inspections')
    .insert({
      incident_id: input.incidentId,
      officer_id: input.officerId,
      observed_at: input.observedAt,
      lat: input.lat,
      lng: input.lng,
      accuracy_m: input.accuracyM,
      checklist: input.checklist,
      notes: input.notes,
      follow_up_at: input.followUpAt,
    })
    .select('*')
    .single();
  if (error) {
    if (isTableMissingError(error)) return { error: 'Run migration 008 to enable field inspections.', code: 'SCHEMA_MISSING' };
    return { error: 'Could not save inspection.', code: 'INTERNAL' };
  }
  return { inspection: vdCamel<Row>(data) };
}

export async function addInspectionMeasurement(input: {
  incidentId: string;
  inspectionId: string;
  metric: string;
  value: number;
  unit: string;
  observedAt: string;
  source: string | null;
  averagingPeriod: string | null;
  verificationState?: string;
}) {
  const db = vdDb();
  if (!db) return { error: 'Database not configured' };
  const { error } = await db.from('case_measurements').insert({
    incident_id: input.incidentId,
    inspection_id: input.inspectionId,
    metric: input.metric,
    value: input.value,
    unit: input.unit,
    observed_at: input.observedAt,
    source: input.source,
    averaging_period: input.averagingPeriod,
    verification_state: input.verificationState ?? 'field_verified',
  });
  if (error) {
    if (isColumnMissingError(error) || isTableMissingError(error)) return { error: 'Run migration 008 to link inspection measurements.' };
    return { error: 'Could not save measurement.' };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Bulletins
// ---------------------------------------------------------------------------
export interface BulletinRow {
  sourceUrl: string;
  sourceName: string;
  title: string;
  description: string | null;
  category: string;
  publishedAt: string | null;
  retrievedAt: string;
  locationName: string | null;
  lat: number | null;
  lng: number | null;
  isInferredLocation: boolean;
  origin: string;
  active: boolean;
}

export async function listBulletins(limit = 60): Promise<BulletinRow[]> {
  const db = vdDb();
  if (!db) return [];
  const { data, error } = await db
    .from('vd_bulletins')
    .select('*')
    .eq('active', true)
    .order('published_at', { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) return [];
  const mapped = vdCamel<BulletinRow[]>(data || []);
  return mapped.map((b) => ({
    ...b,
    publishedAt: b.publishedAt ?? null,
    retrievedAt: b.retrievedAt,
  }));
}

export async function saveBulletin(b: Partial<BulletinRow> & { sourceUrl: string; sourceName: string; title: string; category: string; origin: string }) {
  const db = vdDb();
  if (!db) return { error: 'Database not configured', code: 'UNAVAILABLE' };
  const { error } = await db.from('vd_bulletins').upsert(
    {
      source_url: b.sourceUrl,
      source_name: b.sourceName,
      title: b.title,
      description: b.description ?? null,
      category: b.category,
      published_at: b.publishedAt ?? null,
      retrieved_at: new Date().toISOString(),
      location_name: b.locationName ?? null,
      lat: b.lat ?? null,
      lng: b.lng ?? null,
      is_inferred_location: Boolean(b.isInferredLocation),
      origin: b.origin,
      active: true,
    },
    { onConflict: 'source_url' }
  );
  if (error) return { error: 'Could not save bulletin.', code: 'INTERNAL' };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Chat threads/messages
// ---------------------------------------------------------------------------
export async function createChatThread(userId: string, incidentId: string | null, ttlHours = 24) {
  const db = vdDb();
  if (!db) return null;
  const { data, error } = await db
    .from('vd_chat_threads')
    .insert({
      user_id: userId,
      incident_id: incidentId,
      expires_at: new Date(Date.now() + ttlHours * 3600_000).toISOString(),
    })
    .select('*')
    .single();
  if (error || !data) return null;
  return vdCamel<{ id: string; userId: string; incidentId: string | null; expiresAt: string; createdAt: string }>(data);
}

export async function getChatThread(threadId: string, userId: string) {
  const db = vdDb();
  if (!db) return null;
  const { data, error } = await db
    .from('vd_chat_threads')
    .select('*')
    .eq('id', threadId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  const t = vdCamel<{ id: string; userId: string; incidentId: string | null; expiresAt: string; createdAt: string; summary: string | null }>(data);
  if (Date.parse(t.expiresAt) < Date.now()) return null;
  return t;
}

export async function listChatMessages(threadId: string, limit = 40) {
  const db = vdDb();
  if (!db) return [];
  const { data, error } = await db
    .from('vd_chat_messages')
    .select('id, turn_id, role, content, sources, created_at')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return vdCamel<{ id: string; turnId: string; role: 'user' | 'assistant'; content: string; sources: unknown; createdAt: string }[]>(data).reverse();
}

export async function appendChatMessage(input: {
  threadId: string;
  turnId: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: unknown;
}) {
  const db = vdDb();
  if (!db) return;
  await db
    .from('vd_chat_messages')
    .upsert(
      {
        thread_id: input.threadId,
        turn_id: input.turnId,
        role: input.role,
        content: input.content,
        sources: input.sources ?? [],
      },
      { onConflict: 'thread_id,turn_id,role' }
    )
    .then(() => null, () => null);
}

export async function listUserChatThreads(userId: string) {
  const db = vdDb();
  if (!db) return [];
  const { data, error } = await db
    .from('vd_chat_threads')
    .select('id, incident_id, summary, expires_at, created_at')
    .eq('user_id', userId)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(20);
  if (error || !data) return [];
  return vdCamel<{ id: string; incidentId: string | null; summary: string | null; expiresAt: string; createdAt: string }[]>(data);
}

export async function deleteChatThread(threadId: string, userId: string) {
  const db = vdDb();
  if (!db) return false;
  const { data, error } = await db
    .from('vd_chat_threads')
    .delete()
    .eq('id', threadId)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  return !error && Boolean(data);
}

// ---------------------------------------------------------------------------
// Assessments (image assist, case brief, before/after impact)
// ---------------------------------------------------------------------------
export async function saveAssessment(input: {
  incidentId: string;
  kind: 'impact' | 'image' | 'brief' | 'routing';
  evidenceId?: string | null;
  inputRef: string;
  method: string;
  result: unknown;
  sources?: unknown;
}) {
  const db = vdDb();
  if (!db) return null;
  const { data, error } = await db
    .from('vd_assessments')
    .upsert(
      {
        incident_id: input.incidentId,
        kind: input.kind,
        evidence_id: input.evidenceId ?? null,
        input_ref: input.inputRef,
        method: input.method,
        result: input.result,
        sources: input.sources ?? [],
      },
      { onConflict: 'incident_id,kind,input_ref' }
    )
    .select('*')
    .single();
  if (error || !data) return null;
  return vdCamel<Row>(data);
}

export async function getAssessment(incidentId: string, kind: string, inputRef?: string) {
  const db = vdDb();
  if (!db) return null;
  let q = db.from('vd_assessments').select('*').eq('incident_id', incidentId).eq('kind', kind);
  if (inputRef) q = q.eq('input_ref', inputRef);
  const { data, error } = await q.order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error || !data) return null;
  return vdCamel<Row>(data);
}

// ---------------------------------------------------------------------------
// Case ops (response timers) and jobs
// ---------------------------------------------------------------------------
export async function ensureCaseOps(incidentId: string, departmentId?: string | null, areaCode?: string | null, responseMinutes?: number | null, policy?: unknown) {
  const db = vdDb();
  if (!db) return;
  const existing = await db.from('vd_case_ops').select('incident_id').eq('incident_id', incidentId).maybeSingle();
  if (existing.data) return;
  const dueAt = responseMinutes && responseMinutes > 0 ? new Date(Date.now() + responseMinutes * 60_000).toISOString() : null;
  await db
    .from('vd_case_ops')
    .insert({
      incident_id: incidentId,
      department_id: departmentId ?? null,
      area_code: areaCode ?? null,
      response_due_at: dueAt,
      policy_snapshot: policy ?? {},
    })
    .then(() => null, () => null);
}

export async function markFirstResponse(incidentId: string) {
  const db = vdDb();
  if (!db) return;
  await db
    .from('vd_case_ops')
    .update({ first_response_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('incident_id', incidentId)
    .is('first_response_at', null)
    .then(() => null, () => null);
}

export async function runJobExclusive<T>(jobKey: string, kind: string, fn: () => Promise<T>): Promise<{ ran: boolean; result?: T; error?: string }> {
  const db = vdDb();
  const leaseUntil = new Date(Date.now() + 2 * 60_000).toISOString();
  if (db) {
    const row = await db.from('vd_jobs').select('*').eq('job_key', jobKey).maybeSingle();
    if (row.error && isTableMissingError(row.error)) {
      const result = await fn();
      return { ran: true, result };
    }
    if (!row.data) {
      await db.from('vd_jobs').insert({ job_key: jobKey, kind }).then(() => null, () => null);
    } else {
      const r = row.data as { locked_until: string | null; next_run: string };
      if (r.locked_until && Date.parse(r.locked_until) > Date.now()) return { ran: false };
      if (Date.parse(r.next_run) > Date.now()) return { ran: false };
    }
    const lock = await db
      .from('vd_jobs')
      .update({ locked_until: leaseUntil, attempts: ((row.data as { attempts?: number } | null)?.attempts ?? 0) + 1 })
      .eq('job_key', jobKey)
      .select('job_key')
      .maybeSingle();
    if (lock.error || !lock.data) return { ran: false };
  }
  try {
    const result = await fn();
    if (db) {
      await db
        .from('vd_jobs')
        .update({ locked_until: null, last_success: new Date().toISOString(), next_run: new Date(Date.now() + 5 * 60_000).toISOString(), last_error_code: null })
        .eq('job_key', jobKey)
        .then(() => null, () => null);
    }
    return { ran: true, result };
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 80) : 'ERROR';
    if (db) {
      const attempts = 1;
      await db
        .from('vd_jobs')
        .update({ locked_until: null, last_error_code: msg, next_run: new Date(Date.now() + Math.min(30, 2 ** attempts) * 60_000).toISOString() })
        .eq('job_key', jobKey)
        .then(() => null, () => null);
    }
    return { ran: false, error: msg };
  }
}

export async function escalateOverdueCases(): Promise<{ escalated: number; checked: number }> {
  const db = vdDb();
  if (!db) return { escalated: 0, checked: 0 };
  const nowIso = new Date().toISOString();
  const { data, error } = await db
    .from('vd_case_ops')
    .select('incident_id, response_due_at, escalated_at, department_id')
    .is('first_response_at', null)
    .is('escalated_at', null)
    .lt('response_due_at', nowIso)
    .limit(100);
  if (error || !data) return { escalated: 0, checked: 0 };
  let escalated = 0;
  for (const row of data as { incident_id: string; department_id: string | null }[]) {
    let recipient: string | null = null;
    if (row.department_id) {
      const dept = await db.from('vd_departments').select('senior_id').eq('id', row.department_id).maybeSingle();
      recipient = (dept.data as { senior_id?: string | null } | null)?.senior_id ?? null;
    }
    if (!recipient) {
      const admin = await db.from('profiles').select('id').eq('role', 'admin').eq('is_demo', false).limit(1).maybeSingle();
      recipient = (admin.data as { id?: string } | null)?.id ?? null;
    }
    await db
      .from('vd_case_ops')
      .update({ escalated_at: nowIso, escalated_to: recipient, updated_at: nowIso })
      .eq('incident_id', row.incident_id)
      .then(() => null, () => null);
    if (recipient) {
      await createAlert({
        userId: recipient,
        kind: 'response_overdue',
        message: `Case ${row.incident_id} has passed its first-response target without an officer response.`,
        dedupeKey: `overdue:${row.incident_id}`,
      });
    }
    escalated += 1;
  }
  return { escalated, checked: data.length };
}

export async function generateWatchlistAlerts(): Promise<{ checked: number; created: number }> {
  const db = vdDb();
  if (!db) return { checked: 0, created: 0 };
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const [{ data: lists }, { data: incs }] = await Promise.all([
    db.from('vd_watchlists').select('id, user_id, label, lat, lng, radius_m, categories').eq('enabled', true).limit(200),
    db.from('incidents').select('id, category, lat, lng, title, created_at').is('is_demo', false).gte('created_at', since).not('lat', 'is', null).not('lng', 'is', null).limit(1000),
  ]);
  const watchlists = (lists || []) as { id: string; user_id: string; label: string; lat: number; lng: number; radius_m: number; categories: string[] | null }[];
  const incidents = (incs || []) as { id: string; category: string; lat: number; lng: number; title: string; created_at: string }[];
  let created = 0;
  for (const w of watchlists) {
    for (const inc of incidents) {
      if (Array.isArray(w.categories) && w.categories.length > 0 && !w.categories.includes(inc.category)) continue;
      let metres: number;
      try {
        metres = distanceM({ lat: w.lat, lng: w.lng }, { lat: inc.lat, lng: inc.lng });
      } catch {
        continue;
      }
      if (metres > w.radius_m) continue;
      const before = await db.from('vd_alerts').select('id').eq('user_id', w.user_id).eq('dedupe_key', `watchlist:${w.id}:${inc.id}`).maybeSingle();
      if (before.data) continue;
      await createAlert({
        userId: w.user_id,
        kind: 'watchlist_match',
        message: `${w.label}: a ${inc.category} report was recorded near your saved place (about ${Math.max(50, Math.round(metres / 50) * 50)} m away).`,
        dedupeKey: `watchlist:${w.id}:${inc.id}`,
      });
      created += 1;
    }
  }
  return { checked: watchlists.length, created };
}

export async function escalatePendingResolutions(): Promise<{ reminded: number }> {
  const db = vdDb();
  if (!db) return { reminded: 0 };
  const cutoff = new Date(Date.now() - 48 * 3600_000).toISOString();
  const { data } = await db
    .from('vd_resolutions')
    .select('id, incident_id')
    .eq('outcome', 'pending')
    .lt('submitted_at', cutoff)
    .limit(100);
  let reminded = 0;
  for (const row of (data || []) as { id: string; incident_id: string }[]) {
    const inc = await db.from('incidents').select('reporter_id').eq('id', row.incident_id).maybeSingle();
    const reporter = (inc.data as { reporter_id?: string | null } | null)?.reporter_id;
    if (reporter) {
      await createAlert({
        userId: reporter,
        kind: 'resolution_reminder',
        message: `A corrective action for your report ${row.incident_id} awaits your confirmation or dispute.`,
        dedupeKey: `resolution-reminder:${row.id}`,
      });
      reminded += 1;
    }
  }
  return { reminded };
}

/**
 * Deletes expired officer ID card files from the private officer-ids bucket
 * once purge_after has passed, and clears object_key in vd_officer_requests.
 */
export async function purgeExpiredOfficerCards(): Promise<{ checked: number; purged: number }> {
  const db = vdDb();
  if (!db) return { checked: 0, purged: 0 };
  const nowIso = new Date().toISOString();
  const { data, error } = await db
    .from('vd_officer_requests')
    .select('id, object_key')
    .not('object_key', 'is', null)
    .not('purge_after', 'is', null)
    .lte('purge_after', nowIso)
    .limit(100);
  if (error || !data) return { checked: 0, purged: 0 };
  const rows = data as { id: string; object_key: string }[];
  let purged = 0;
  for (const row of rows) {
    const rm = await db.storage.from('officer-ids').remove([row.object_key]);
    if (!rm.error) {
      await db.from('vd_officer_requests').update({ object_key: null }).eq('id', row.id);
      purged += 1;
    } else {
      logger.warn('Failed to purge expired officer ID card', { requestId: row.id });
    }
  }
  return { checked: rows.length, purged };
}
