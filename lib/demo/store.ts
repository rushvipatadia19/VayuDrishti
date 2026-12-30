import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type {
  Analysis,
  CaseEvent,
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
  Reading,
  StaffProfile,
  StationSummary,
} from '@/lib/types';
import { pm25ToAqi } from '@/lib/aqi';
import { assessIncidentPriority, compareByPriority, getIstDateString } from '@/lib/priority';
import {
  DEMO_EXTRA_STAFF,
  DEMO_OFFICER_ACCOUNT,
} from './constants';
import { buildDemoWorkspace, type DemoReading, type DemoWorkspace } from './dataset';

const STORE_DIR = path.join(process.cwd(), '.demo-store');
const STORE_PATH = path.join(STORE_DIR, 'workspace.json');

declare global {
  // eslint-disable-next-line no-var
  var __vayu_demo_workspace: DemoWorkspace | undefined;
}

function persistWorkspace(ws: DemoWorkspace): void {
  globalThis.__vayu_demo_workspace = ws;
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true });
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(ws), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // On read-only serverless filesystems keep process-level memory copy cleanly
  }
}

export function getDemoWorkspace(): DemoWorkspace {
  if (globalThis.__vayu_demo_workspace) {
    return globalThis.__vayu_demo_workspace;
  }
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as DemoWorkspace;
      if (parsed && Array.isArray(parsed.incidents) && parsed.incidents.length > 0) {
        globalThis.__vayu_demo_workspace = parsed;
        return parsed;
      }
    }
  } catch {
    // rebuild fresh deterministic seed if corrupt
  }
  const fresh = buildDemoWorkspace();
  persistWorkspace(fresh);
  return fresh;
}

export function resetDemoWorkspace(): DemoWorkspace {
  const fresh = buildDemoWorkspace();
  persistWorkspace(fresh);
  return fresh;
}

export function demoListStaff(): StaffProfile[] {
  return [
    {
      id: DEMO_OFFICER_ACCOUNT.id,
      email: DEMO_OFFICER_ACCOUNT.email,
      displayName: DEMO_OFFICER_ACCOUNT.name,
      role: 'officer',
    },
    ...DEMO_EXTRA_STAFF,
  ];
}

export function demoGetStations(): StationSummary[] {
  const ws = getDemoWorkspace();
  return ws.stations.map((stn) => {
    const pm25Rows = ws.readings
      .filter((r) => r.stationId === stn.id && r.metric === 'PM2.5')
      .sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt));
    const pm10Rows = ws.readings
      .filter((r) => r.stationId === stn.id && r.metric === 'PM10')
      .sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt));
    const latestPm25 = pm25Rows[0]?.value ?? null;
    const latestPm10 = pm10Rows[0]?.value ?? null;
    const { aqi, aqiBucket } = latestPm25 !== null ? pm25ToAqi(latestPm25) : { aqi: null, aqiBucket: null };
    return {
      ...stn,
      latestPm25,
      latestPm10,
      pm25MeasuredAt: pm25Rows[0]?.measuredAt ?? null,
      pm10MeasuredAt: pm10Rows[0]?.measuredAt ?? null,
      aqi,
      aqiBucket,
      measuredAt: pm25Rows[0]?.measuredAt ?? pm10Rows[0]?.measuredAt ?? null,
      source: 'Demonstration synthetic 90-day dataset (not live)',
    };
  });
}

export function demoGetReadings(stationId: string, pollutant: Pollutant, days: number): Reading[] {
  const ws = getDemoWorkspace();
  return ws.readings
    .filter((r) => r.stationId === stationId && r.metric === pollutant)
    .sort((a, b) => Date.parse(a.measuredAt) - Date.parse(b.measuredAt))
    .slice(-days)
    .map((r) => ({
      id: r.id,
      stationId: r.stationId,
      pollutant,
      value: r.value,
      aqi: pollutant === 'PM2.5' ? pm25ToAqi(r.value).aqi : null,
      aqiBucket: pollutant === 'PM2.5' ? pm25ToAqi(r.value).aqiBucket : null,
      measuredAt: r.measuredAt,
    }));
}

export function demoGetMultiDomainReadings(
  stationId: string,
  metric: string,
  days: number
): DemoReading[] {
  const ws = getDemoWorkspace();
  return ws.readings
    .filter((r) => r.stationId === stationId && r.metric === metric)
    .sort((a, b) => Date.parse(a.measuredAt) - Date.parse(b.measuredAt))
    .slice(-days);
}

export function demoListReporterIncidents(reporterId: string): Incident[] {
  const ws = getDemoWorkspace();
  return ws.incidents
    .filter((i) => i.reporterId === reporterId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function demoListOfficerQueue(params: {
  viewerId: string;
  tab: 'all' | 'new' | 'active' | 'needs_action' | 'overdue' | 'monitoring' | 'closed';
  category: 'all' | IncidentCategory;
  assigned: 'all' | 'me' | 'unassigned';
  stationId?: string;
  sort: 'priority' | 'newest';
  q: string;
  page: number;
  pageSize: number;
}) {
  const ws = getDemoWorkspace();
  const todayStr = getIstDateString();

  const enriched = ws.incidents.map((inc) => {
    const incTasks = ws.tasks.filter((t) => t.incidentId === inc.id);
    const priority = assessIncidentPriority(inc, incTasks);
    return {
      ...inc,
      priority,
      openTasksCount: incTasks.filter((t) => t.status !== 'completed').length,
      overdueTasksCount: incTasks.filter(
        (t) => t.status !== 'completed' && Boolean(t.dueDate && t.dueDate < todayStr)
      ).length,
    };
  });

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
      const hay = [inc.id, inc.title, inc.locationName, inc.assignedOfficerName ?? 'unassigned', inc.category]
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
  return {
    items: filtered.slice(start, start + params.pageSize),
    counts,
    total,
    page: params.page,
    pageSize: params.pageSize,
    tasksSchemaReady: true,
  };
}

export function demoGetIncident(id: string) {
  const ws = getDemoWorkspace();
  const inc = ws.incidents.find((i) => i.id === id);
  if (!inc) return null;
  const events = ws.events
    .filter((e) => e.incidentId === id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const analysis = ws.analyses.find((a) => a.incidentId === id) || null;
  const tasks = ws.tasks.filter((t) => t.incidentId === id);
  const measurements = (ws.measurements || []).filter((m) => m.incidentId === id);
  return { incident: inc, events, analysis, tasks, measurements };
}

export function demoCreateIncident(input: {
  category: IncidentCategory;
  title: string;
  description?: string;
  observationTypes?: string[];
  observedAt?: string | null;
  pollutant?: Pollutant | null;
  reportedValue?: number | null;
  measurementUnit?: string | null;
  measurementMetric?: string | null;
  averagingPeriod?: string | null;
  stationId?: string | null;
  locationName: string;
  lat?: number | null;
  lng?: number | null;
  reporterId: string;
}): Incident {
  const ws = getDemoWorkspace();
  const now = new Date().toISOString();
  const id = `demo-case-${randomUUID().slice(0, 8)}`;

  const incident: Incident = {
    id,
    title: input.title,
    description: input.description || '',
    category: input.category,
    pollutant: input.category === 'air' ? (input.pollutant ?? null) : null,
    reportedValue: input.category === 'air' ? (input.reportedValue ?? null) : null,
    stationId: input.category === 'air' ? (input.stationId ?? null) : null,
    locationName: input.locationName,
    lat: input.lat ?? null,
    lng: input.lng ?? null,
    imageUrl: null,
    status: 'open',
    observationTypes: input.observationTypes ?? [],
    observedAt: input.observedAt ?? now,
    averagingPeriod: input.averagingPeriod ?? null,
    reporterId: input.reporterId,
    assignedOfficerId: null,
    assignedOfficerName: null,
    isUrgent: false,
    monitoringRequired: false,
    isDemo: true,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  ws.incidents.unshift(incident);
  if (input.category !== 'air' && input.reportedValue !== null && input.reportedValue !== undefined) {
    ws.measurements.push({
      id: `demo-meas-${randomUUID().slice(0, 6)}`,
      incidentId: id,
      metric: input.measurementMetric || input.category,
      value: input.reportedValue,
      unit: input.measurementUnit || '',
      observedAt: input.observedAt ?? now,
      source: 'demo_citizen_entry',
      averagingPeriod: input.averagingPeriod ?? 'spot',
      context: input.locationName,
      verificationState: 'unverified',
    });
  }

  ws.events.unshift({
    id: `demo-ev-${randomUUID().slice(0, 8)}`,
    incidentId: id,
    kind: 'report',
    text: `Report submitted: ${input.title}`,
    imageUrl: null,
    fromStatus: null,
    toStatus: null,
    visibility: 'resident',
    actorId: input.reporterId,
    actorRole: 'resident',
    createdAt: now,
  });

  ws.notifications.unshift({
    id: `demo-notif-${randomUUID().slice(0, 8)}`,
    userId: DEMO_OFFICER_ACCOUNT.id,
    incidentId: id,
    incidentTitle: input.title,
    kind: 'report',
    message: `New ${input.category} report submitted: "${input.title}".`,
    createdAt: now,
    read: false,
  });

  persistWorkspace(ws);
  return incident;
}

export function demoUpdateIncident(
  id: string,
  patch: {
    status?: CaseStatus;
    reason?: string;
    assignedOfficerId?: string | null;
    isUrgent?: boolean;
    monitoringRequired?: boolean;
    expectedVersion?: number;
  },
  actorId: string
): Incident | { error: string; status: number; code: string } {
  const ws = getDemoWorkspace();
  const inc = ws.incidents.find((i) => i.id === id);
  if (!inc) return { error: 'Incident not found.', status: 404, code: 'NOT_FOUND' };
  if (patch.expectedVersion !== undefined && (inc.version ?? 1) !== patch.expectedVersion) {
    return { error: 'Case changed concurrently. Refresh and try again.', status: 409, code: 'CONFLICT' };
  }

  const now = new Date().toISOString();

  if (patch.status && patch.status !== inc.status) {
    if (inc.status === 'closed') {
      return { error: 'Case is closed and locked.', status: 409, code: 'BAD_TRANSITION' };
    }
    const allowed =
      (inc.status === 'open' && patch.status === 'under_review') ||
      (inc.status === 'under_review' && (patch.status === 'action_taken' || patch.status === 'open')) ||
      (inc.status === 'action_taken' && (patch.status === 'closed' || patch.status === 'under_review'));

    if (!allowed) {
      return { error: `Invalid transition from ${inc.status} to ${patch.status}.`, status: 409, code: 'BAD_TRANSITION' };
    }

    if (patch.status === 'closed') {
      return {
        error: 'Direct closure is blocked in the demo workspace. Closure needs verified after-photo proof and resident confirmation in the live proof flow.',
        status: 409,
        code: 'VERIFIED_RESOLUTION_REQUIRED',
      };
    }

    const from = inc.status;
    inc.status = patch.status;
    inc.version = (inc.version ?? 1) + 1;
    inc.updatedAt = now;

    ws.events.unshift({
      id: `demo-ev-${randomUUID().slice(0, 8)}`,
      incidentId: id,
      kind: 'status_change',
      text: patch.reason || `Status updated to ${patch.status.replace('_', ' ')}`,
      imageUrl: null,
      fromStatus: from,
      toStatus: patch.status,
      visibility: 'resident',
      actorId,
      actorRole: 'officer',
      createdAt: now,
    });

    if (inc.reporterId) {
      ws.notifications.unshift({
        id: `demo-notif-${randomUUID().slice(0, 8)}`,
        userId: inc.reporterId,
        incidentId: id,
        incidentTitle: inc.title,
        kind: 'status_change',
        message: `"${inc.title}" status updated to ${patch.status.replace('_', ' ')}.`,
        createdAt: now,
        read: false,
      });
    }
  }

  if (patch.assignedOfficerId !== undefined && patch.assignedOfficerId !== inc.assignedOfficerId) {
    const staff = demoListStaff();
    const target = staff.find((s) => s.id === patch.assignedOfficerId);
    inc.assignedOfficerId = patch.assignedOfficerId;
    inc.assignedOfficerName = target?.displayName ?? null;
    inc.updatedAt = now;

    ws.events.unshift({
      id: `demo-ev-${randomUUID().slice(0, 8)}`,
      incidentId: id,
      kind: 'assignment',
      text: target ? `Assigned to ${target.displayName}` : 'Case unassigned',
      imageUrl: null,
      fromStatus: null,
      toStatus: null,
      visibility: 'internal',
      actorId,
      actorRole: 'officer',
      createdAt: now,
    });

    if (target) {
      ws.notifications.unshift({
        id: `demo-notif-${randomUUID().slice(0, 8)}`,
        userId: target.id,
        incidentId: id,
        incidentTitle: inc.title,
        kind: 'assignment',
        message: `You were assigned case: "${inc.title}".`,
        createdAt: now,
        read: false,
      });
    }
  }

  if (patch.isUrgent !== undefined) inc.isUrgent = patch.isUrgent;
  if (patch.monitoringRequired !== undefined) inc.monitoringRequired = patch.monitoringRequired;

  persistWorkspace(ws);
  return inc;
}

export function demoAddEvent(
  incidentId: string,
  input: { kind: 'action' | 'note'; text: string; visibility: EventVisibility; actorId: string }
): CaseEvent | { error: string; status: number } {
  const ws = getDemoWorkspace();
  const inc = ws.incidents.find((i) => i.id === incidentId);
  if (!inc) return { error: 'Incident not found.', status: 404 };
  if (inc.status === 'closed' && input.kind === 'action') {
    return { error: 'Case is closed and locked.', status: 409 };
  }
  const now = new Date().toISOString();
  const ev: CaseEvent = {
    id: `demo-ev-${randomUUID().slice(0, 8)}`,
    incidentId,
    kind: input.kind,
    text: input.text,
    imageUrl: null,
    fromStatus: null,
    toStatus: null,
    visibility: input.kind === 'note' ? 'internal' : input.visibility,
    actorId: input.actorId,
    actorRole: 'officer',
    createdAt: now,
  };
  ws.events.unshift(ev);
  if (inc.reporterId && ev.visibility === 'resident' && input.kind !== 'note') {
    ws.notifications.unshift({
      id: `demo-notif-${randomUUID().slice(0, 8)}`,
      userId: inc.reporterId,
      incidentId,
      incidentTitle: inc.title,
      kind: 'action',
      message: `Officer update on "${inc.title}": ${input.text.slice(0, 100)}`,
      createdAt: now,
      read: false,
    });
  }
  persistWorkspace(ws);
  return ev;
}

export function demoCreateTask(
  incidentId: string,
  input: { title: string; dueDate?: string | null; assigneeId?: string | null },
  actorId: string
): CorrectiveAction | { error: string; status: number } {
  const ws = getDemoWorkspace();
  const inc = ws.incidents.find((i) => i.id === incidentId);
  if (!inc) return { error: 'Incident not found.', status: 404 };
  if (inc.status === 'closed') return { error: 'Cannot add tasks to a closed case.', status: 409 };

  const staff = demoListStaff();
  const assignee = staff.find((s) => s.id === input.assigneeId);
  const now = new Date().toISOString();
  const task: CorrectiveAction = {
    id: `demo-task-${randomUUID().slice(0, 8)}`,
    incidentId,
    title: input.title,
    assigneeId: input.assigneeId ?? null,
    assigneeName: assignee?.displayName ?? null,
    dueDate: input.dueDate ?? null,
    status: 'pending',
    createdBy: actorId,
    revision: 1,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  ws.tasks.unshift(task);
  ws.events.unshift({
    id: `demo-ev-${randomUUID().slice(0, 8)}`,
    incidentId,
    kind: 'task',
    text: `Task added: ${input.title}`,
    imageUrl: null,
    fromStatus: null,
    toStatus: null,
    visibility: 'internal',
    actorId,
    actorRole: 'officer',
    taskId: task.id,
    createdAt: now,
  });
  if (assignee) {
    ws.notifications.unshift({
      id: `demo-notif-${randomUUID().slice(0, 8)}`,
      userId: assignee.id,
      incidentId,
      incidentTitle: inc.title,
      kind: 'task',
      message: `New task assigned: "${input.title}"`,
      createdAt: now,
      read: false,
    });
  }
  persistWorkspace(ws);
  return task;
}

export function demoAddResidentData(
  incidentId: string,
  input: { metric?: string | null; value?: number | null; unit?: string | null; observedAt?: string | null; note: string },
  actor: { id: string; role: 'resident' | 'officer' }
): { event: CaseEvent; measurement: CaseMeasurement | null; updatedIncident: Incident } | { error: string; status: number } {
  const ws = getDemoWorkspace();
  const inc = ws.incidents.find((i) => i.id === incidentId);
  if (!inc) return { error: 'Incident not found.', status: 404 };
  if (inc.status === 'closed') return { error: 'Cannot add data to a closed case.', status: 409 };
  if (actor.role !== 'officer' && inc.reporterId !== actor.id) {
    return { error: 'Only the reporting resident or staff can add site data.', status: 403 };
  }
  const now = new Date().toISOString();
  const hasNumeric = input.value !== undefined && input.value !== null && Number.isFinite(input.value);
  const metric = (input.metric || (inc.category === 'air' ? inc.pollutant || 'PM2.5' : inc.category)).trim();
  const unit = (input.unit || (inc.category === 'air' ? 'µg/m³' : '')).trim();
  const observedAt = input.observedAt || now;
  let measurement: CaseMeasurement | null = null;
  if (hasNumeric) {
    const m: CaseMeasurement = {
      id: `demo-meas-${randomUUID().slice(0, 8)}`,
      incidentId,
      metric,
      value: input.value as number,
      unit: unit || 'unit',
      observedAt,
      source: actor.role === 'officer' ? 'field_officer' : 'resident_update',
      averagingPeriod: 'spot',
      context: input.note.slice(0, 140),
      verificationState: actor.role === 'officer' ? 'field_verified' : 'unverified',
    };
    measurement = m;
    ws.measurements.unshift(m);
    if (inc.category === 'air' && (metric === 'PM2.5' || metric === 'PM10')) {
      inc.pollutant = metric;
      inc.reportedValue = input.value as number;
      inc.observedAt = observedAt;
      inc.updatedAt = now;
    }
  }
  const event: CaseEvent = {
    id: `demo-ev-${randomUUID().slice(0, 8)}`,
    incidentId,
    kind: 'note',
    text: hasNumeric
      ? `New site reading (${metric}: ${input.value}${unit ? ` ${unit}` : ''}) — ${input.note}`
      : `New site data update — ${input.note}`,
    imageUrl: null,
    fromStatus: null,
    toStatus: null,
    visibility: 'resident',
    actorId: actor.id,
    actorRole: actor.role,
    createdAt: now,
  };
  ws.events.unshift(event);
  if (actor.role !== 'officer') {
    const targetId = inc.assignedOfficerId || DEMO_OFFICER_ACCOUNT.id;
    ws.notifications.unshift({
      id: `demo-notif-${randomUUID().slice(0, 8)}`,
      userId: targetId,
      incidentId,
      incidentTitle: inc.title,
      kind: 'status_change',
      message: `Resident added new site data on "${inc.title}" — ready to re-analyse.`,
      createdAt: now,
      read: false,
    });
  }
  persistWorkspace(ws);
  return { event, measurement, updatedIncident: inc };
}

export function demoUpdateTask(
  taskId: string,
  patch: { status?: CorrectiveActionStatus; expectedRevision?: number },
  actorId: string
): CorrectiveAction | { error: string; status: number } {
  const ws = getDemoWorkspace();
  const task = ws.tasks.find((t) => t.id === taskId);
  if (!task) return { error: 'Task not found.', status: 404 };
  const inc = ws.incidents.find((i) => i.id === task.incidentId);
  if (inc?.status === 'closed') return { error: 'Tasks are locked on a closed case.', status: 409 };
  if (patch.expectedRevision && task.revision !== patch.expectedRevision) {
    return { error: 'Task modified concurrently.', status: 409 };
  }
  const now = new Date().toISOString();
  if (patch.status && patch.status !== task.status) {
    task.status = patch.status;
    task.completedAt = patch.status === 'completed' ? now : null;
    task.revision += 1;
    task.updatedAt = now;
    ws.events.unshift({
      id: `demo-ev-${randomUUID().slice(0, 8)}`,
      incidentId: task.incidentId,
      kind: 'task',
      text: `Task "${task.title}" marked ${patch.status.replace('_', ' ')}`,
      imageUrl: null,
      fromStatus: null,
      toStatus: null,
      visibility: 'internal',
      actorId,
      actorRole: 'officer',
      taskId: task.id,
      createdAt: now,
    });
  }
  persistWorkspace(ws);
  return task;
}

export function demoListNotifications(userId: string) {
  const ws = getDemoWorkspace();
  const allMine = ws.notifications
    .filter((n) => n.userId === userId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return {
    items: allMine.slice(0, 30).map(({ userId: _u, ...rest }) => rest),
    unreadCount: allMine.filter((n) => !n.read).length, // exact count across ALL rows!
    schemaReady: true,
  };
}

export function demoMarkNotificationsRead(userId: string, ids?: string[]) {
  const ws = getDemoWorkspace();
  for (const n of ws.notifications) {
    if (n.userId !== userId) continue;
    if (!ids || ids.length === 0 || ids.includes(n.id)) {
      n.read = true;
    }
  }
  persistWorkspace(ws);
}

export function demoSaveAnalysis(analysis: Analysis): Analysis {
  const ws = getDemoWorkspace();
  ws.analyses = ws.analyses.filter((a) => a.incidentId !== analysis.incidentId);
  ws.analyses.unshift(analysis);
  ws.events.unshift({
    id: `demo-ev-${randomUUID().slice(0, 8)}`,
    incidentId: analysis.incidentId,
    kind: 'analysis',
    text: analysis.explanation.slice(0, 200),
    imageUrl: null,
    fromStatus: null,
    toStatus: null,
    visibility: 'resident',
    actorId: DEMO_OFFICER_ACCOUNT.id,
    actorRole: 'officer',
    createdAt: analysis.createdAt,
  });
  persistWorkspace(ws);
  return analysis;
}

export function demoGetLatestResearch(incidentId: string): IncidentResearch | null {
  const ws = getDemoWorkspace();
  const list = ws.research ?? [];
  return list.find((r) => r.incidentId === incidentId) ?? null;
}

export function demoBuildAndSaveSampleResearch(incident: Incident, fingerprint: string): IncidentResearch {
  const ws = getDemoWorkspace();
  const now = new Date().toISOString();
  const pollutantLabel = incident.pollutant ?? incident.category.toUpperCase();
  const sample: IncidentResearch = {
    id: `demo-res-${randomUUID().slice(0, 8)}`,
    incidentId: incident.id,
    fingerprint,
    createdAt: now,
    summary: `[SAMPLE DEMO RESEARCH] Placeholder synthesis for "${incident.title}" (${incident.locationName}, ${pollutantLabel}). No live Tavily web search or OpenRouter credits were used in demo mode.`,
    similarIncidents: [
      {
        title: `Sample ${pollutantLabel} compliance review (${incident.locationName} zone)`,
        location: incident.locationName,
        timePeriod: 'Sample historical reference',
        pollutant: pollutantLabel,
        conditions: 'Elevated localized reading flagged during routine screening',
        authorityInvolved: 'State Pollution Control Board (sample reference)',
        documentedResponse: 'Field verification, site log review, and follow-up monitoring note.',
        reportedOutcome: 'Outcome illustrative only — not a live external record.',
        relevance: 'Demonstrates how grounded precedent comparisons appear for officers.',
        limitations: 'Synthetic demo example; does not cite an external public order or case.',
        citationIds: ['S1'],
      },
    ],
    recommendedActions: [
      {
        priority: 'High',
        action: 'Verify field conditions and confirm instrument calibration before escalation.',
        why: 'Separates localized transient events from sustained exceedances.',
        incidentEvidence: `Incident status: ${incident.status}; reported value: ${incident.reportedValue ?? 'not provided'}.`,
        historicalOrGuidanceEvidence: 'Sample guidance aligned with standard screening checklists.',
        citationIds: ['S1'],
        suggestedRole: 'Field Inspection Officer',
        preconditionsAndLimitations: 'Sample demo recommendation — verify against applicable local rules.',
        verificationStep: 'Document a follow-up reading or photographic inspection note on the case timeline.',
      },
    ],
    sources: [
      {
        id: 'S1',
        title: 'CPCB National Ambient Air Quality Standards (Sample Demo Reference)',
        url: 'https://cpcb.nic.in/',
        publisher: 'Central Pollution Control Board (sample placeholder)',
        domain: 'cpcb.nic.in',
        publishedAt: null,
        retrievedAt: now,
        relevantExcerpt:
          'Demo mode returns this clearly labelled sample placeholder instead of executing live Tavily web searches or spending OpenRouter tokens.',
        sourceType: 'official',
        verificationStatus: 'Sample demo placeholder (no live search performed)',
      },
    ],
    limitations: [
      'SAMPLE DEMO RESEARCH: No live Tavily or OpenRouter API calls were made.',
      'Stored only in the isolated local demo workspace (.demo-store).',
      'Recommendations support human review and are not official regulatory decisions.',
    ],
  };

  ws.research = [sample, ...(ws.research ?? []).filter((r) => r.incidentId !== incident.id)];
  persistWorkspace(ws);
  return sample;
}
