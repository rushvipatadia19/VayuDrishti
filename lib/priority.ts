import type { CorrectiveAction, Incident, PriorityAssessment } from '@/lib/types';

/**
 * Deterministic, explainable queue ordering (replaces arbitrary 0–100 risk scores).
 * Highlights:
 *   1. Urgent: overdue corrective task OR officer-marked urgent with reason
 *   2. Needs review: open/unassigned or missing verification/measurement
 *   3. Standard: active case under review or action taken
 *   4. Resolved: closed cases
 */
export function getIstDateString(iso: string = new Date().toISOString()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function assessIncidentPriority(
  incident: Incident,
  tasks: CorrectiveAction[] = [],
  nowIso: string = new Date().toISOString()
): PriorityAssessment {
  if (incident.status === 'closed') {
    return {
      tier: 'resolved',
      label: 'Closed',
      reasons: ['Case resolved and locked'],
      hasOverdueTask: false,
      needsVerification: false,
    };
  }

  const todayStr = getIstDateString(nowIso);
  const hasOverdueTask = tasks.some(
    (t) =>
      t.incidentId === incident.id &&
      t.status !== 'completed' &&
      Boolean(t.dueDate && t.dueDate < todayStr)
  );

  const needsVerification =
    incident.category !== 'air' ||
    incident.reportedValue === null ||
    incident.reportedValue === undefined ||
    !incident.stationId;

  const reasons: string[] = [];

  if (incident.isUrgent) {
    reasons.push(incident.urgentReason?.trim() || 'Marked urgent by officer');
  }
  if (hasOverdueTask) {
    reasons.push('Has overdue corrective task');
  }

  if (incident.isUrgent || hasOverdueTask) {
    return {
      tier: 'urgent',
      label: 'Needs action',
      reasons,
      hasOverdueTask,
      needsVerification,
    };
  }

  if (incident.status === 'open') {
    reasons.push('Awaiting initial officer triage');
  }
  if (!incident.assignedOfficerId) {
    reasons.push('Unassigned case owner');
  }
  if (needsVerification) {
    reasons.push(
      incident.category === 'air'
        ? 'No numeric reading attached — awaiting verification'
        : 'Complaint-based report — awaiting field verification'
    );
  }

  if (reasons.length > 0 && (incident.status === 'open' || !incident.assignedOfficerId || needsVerification)) {
    return {
      tier: 'needs_review',
      label: 'Needs review',
      reasons,
      hasOverdueTask: false,
      needsVerification,
    };
  }

  if (incident.monitoringRequired) {
    reasons.push('Follow-up monitoring scheduled');
  } else {
    reasons.push('In active officer workflow');
  }

  return {
    tier: 'standard',
    label: incident.status === 'action_taken' ? 'Action taken' : 'Under review',
    reasons,
    hasOverdueTask: false,
    needsVerification,
  };
}

const TIER_RANK: Record<PriorityAssessment['tier'], number> = {
  urgent: 0,
  needs_review: 1,
  standard: 2,
  resolved: 3,
};

export function compareByPriority(
  a: { incident: Incident; priority: PriorityAssessment },
  b: { incident: Incident; priority: PriorityAssessment }
): number {
  const rankDiff = TIER_RANK[a.priority.tier] - TIER_RANK[b.priority.tier];
  if (rankDiff !== 0) return rankDiff;
  // Tie-break: oldest open/needs-action first, newest first for resolved
  const tA = new Date(a.incident.createdAt).getTime();
  const tB = new Date(b.incident.createdAt).getTime();
  if (a.priority.tier === 'resolved') return tB - tA;
  return tA - tB;
}
