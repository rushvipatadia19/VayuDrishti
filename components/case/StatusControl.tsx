'use client';

import React, { useState } from 'react';
import type { CaseStatus, Incident } from '@/lib/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { api } from '@/lib/api';

const ALLOWED_TRANSITIONS: Record<CaseStatus, CaseStatus[]> = {
  open: ['under_review'],
  under_review: ['action_taken', 'open'],
  action_taken: ['closed', 'under_review'],
  closed: [],
};

const STATUS_LABEL: Record<CaseStatus, string> = {
  open: 'Open',
  under_review: 'Under review',
  action_taken: 'Action taken',
  closed: 'Closed',
};

interface StatusControlProps {
  incident: Incident;
  onStatusUpdated: (updated: Incident) => void;
  onConflictRefresh?: () => void | Promise<void>;
  openTasksCount?: number;
  actionEventsCount?: number;
}

function formatClosureError(rawError: string | undefined, status: number): string {
  const msg = (rawError ?? '').trim();
  if (msg.includes('INCOMPLETE_TASKS')) {
    return 'Complete all corrective tasks before closing this case.';
  }
  if (msg.includes('ACTION_REQUIRED')) {
    return 'Record at least one corrective action before closing this case.';
  }
  if (msg.includes('REASON_REQUIRED')) {
    return 'A resolution reason is required before closing this case.';
  }
  if (msg.includes('CASE_CLOSED')) {
    return 'This case is already closed and locked.';
  }
  if (msg) {
    return msg;
  }
  if (status === 409) {
    return 'The case could not be updated due to a status conflict. Please refresh and try again.';
  }
  return 'The case could not be updated. Please try again.';
}

export function StatusControl({
  incident,
  onStatusUpdated,
  onConflictRefresh,
  openTasksCount = 0,
  actionEventsCount = 0,
}: StatusControlProps) {
  const [targetStatus, setTargetStatus] = useState<CaseStatus | ''>('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const nextOptions = ALLOWED_TRANSITIONS[incident.status] ?? [];

  if (incident.status === 'closed' || nextOptions.length === 0) {
    return (
      <Card className="p-4 border-[#DDE7DF] bg-[#FFFFFF]">
        <div className="text-xs font-semibold text-[#50665C] uppercase tracking-wider">
          Case Status
        </div>
        <p className="text-sm text-[#162D24] mt-1">
          This case is <strong>Closed</strong> and locked against further transitions.
        </p>
      </Card>
    );
  }

  const requiresReason =
    targetStatus === 'closed' ||
    (incident.status === 'under_review' && targetStatus === 'open') ||
    (incident.status === 'action_taken' && targetStatus === 'under_review');

  const closureBlockers: string[] = [];
  if (targetStatus === 'closed') {
    if (openTasksCount > 0) {
      closureBlockers.push(`Complete ${openTasksCount} open task${openTasksCount === 1 ? '' : 's'} first.`);
    }
    if (actionEventsCount === 0) {
      closureBlockers.push('Record at least one corrective action before closing.');
    }
    if (reason.trim().length < 3) {
      closureBlockers.push('Enter a resolution reason (at least 3 characters).');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!targetStatus || saving) return;
    if (requiresReason && reason.trim().length < 3) {
      setError('A resolution or reopening reason of at least 3 characters is required.');
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const updated = await api<Incident>(`/api/incidents/${encodeURIComponent(incident.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: targetStatus,
          expectedVersion: incident.version,
          reason: reason.trim() || undefined,
        }),
      });
      onStatusUpdated(updated);
      setTargetStatus('');
      setReason('');
      setNotice(`Status updated to ${STATUS_LABEL[updated.status]}.`);
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg.includes('conflict') || msg.includes('concurrently') || msg.includes('locked')) {
        if (onConflictRefresh) await onConflictRefresh();
      }
      setError(formatClosureError(msg, msg.includes('conflict') ? 409 : 400));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-5 border-[#DDE7DF] bg-[#FFFFFF] space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-[#162D24]">Update Case Status</h3>
        <p className="text-xs text-[#50665C]">
          Current status: <strong>{STATUS_LABEL[incident.status]}</strong>. Only permitted transitions are shown.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="p-2.5 rounded-lg bg-[#E1F2E8] border border-[#DDE7DF] text-xs text-[#14553D]">
          {notice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="next-status" className="block text-xs font-medium text-[#162D24] mb-1">
              Next status
            </label>
            <select
              id="next-status"
              value={targetStatus}
              onChange={(e) => setTargetStatus(e.target.value as CaseStatus | '')}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDE7DF] bg-white text-[#162D24] focus:outline-none focus:ring-2 focus:ring-[#14553D]"
            >
              <option value="">Select transition…</option>
              {nextOptions.map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABEL[st]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="status-reason" className="block text-xs font-medium text-[#162D24] mb-1">
              Reason {requiresReason ? '(required)' : '(optional)'}
            </label>
            <input
              id="status-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Document the basis for this transition"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDE7DF] bg-white text-[#162D24] focus:outline-none focus:ring-2 focus:ring-[#14553D]"
            />
          </div>
        </div>

        {closureBlockers.length > 0 && (
          <div role="status" className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
            <div className="font-semibold">Before closing this case:</div>
            <ul className="list-disc list-inside space-y-0.5">
              {closureBlockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        )}

        <Button
          type="submit"
          disabled={!targetStatus || saving || closureBlockers.length > 0}
          className="bg-[#14553D] hover:bg-[#0f422f] text-white text-xs"
        >
          {saving ? 'Updating…' : 'Save status change'}
        </Button>
      </form>
    </Card>
  );
}
