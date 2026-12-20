'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import type {
  Incident,
  OfficerQueueCounts,
  PriorityAssessment,
  StationSummary,
} from '@/lib/types';
import { useAuth } from '@/lib/AuthContext';
import { api } from '@/lib/api';
import { STANDARDS_REGISTRY } from '@/lib/standards';
import { formatDateOnly } from '@/lib/format';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';

const IndiaMap = dynamic(
  () => import('@/components/dashboard/IndiaMap').then((m) => ({ default: m.IndiaMap })),
  { ssr: false, loading: () => <Skeleton className="h-[320px] w-full rounded-2xl" /> }
);

interface EnrichedIncident extends Incident {
  priority: PriorityAssessment;
  openTasksCount: number;
  overdueTasksCount: number;
}

interface QueuePayload {
  items: EnrichedIncident[];
  counts: OfficerQueueCounts;
  total: number;
  tasksSchemaReady: boolean;
}

function tierBadge(tier: PriorityAssessment['tier'], label: string): string {
  if (tier === 'urgent') return 'bg-rose-100 text-rose-800 border-rose-200';
  if (tier === 'needs_review') return 'bg-amber-100 text-amber-800 border-amber-200';
  if (tier === 'resolved') return 'bg-[#D8F3E5] text-[#104A2E] border-[#B4E0C8]';
  return 'bg-[#E9EFEA] text-[#355246] border-[#D5E1DA]';
}

export function OfficerOverview() {
  const { isDemoSession } = useAuth();
  const [queue, setQueue] = useState<QueuePayload | null>(null);
  const [stations, setStations] = useState<StationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = () => {
    setLoading(true);
    setError(null);
    const queuePromise: Promise<QueuePayload> = isDemoSession
      ? Promise.resolve({
          items: [],
          counts: { all: 0, active: 0, needsAction: 0, unassigned: 0, overdue: 0, monitoring: 0, closed: 0 },
          total: 0,
          page: 1,
          pageSize: 6,
          tasksSchemaReady: true,
        })
      : api<QueuePayload>('/api/officer/incidents?tab=active&sort=priority&pageSize=6');

    Promise.all([
      queuePromise,
      fetch('/api/stations')
        .then((r) => r.json())
        .then((j) => (j?.success && Array.isArray(j.data) ? (j.data as StationSummary[]) : []))
        .catch(() => []),
    ])
      .then(([qData, stns]) => {
        setQueue(qData);
        setStations(stns);
      })
      .catch((err) => {
        setError((err as Error).message || 'Could not load officer overview.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemoSession]);

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-28 w-full rounded-[24px]" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !queue) {
    return <ErrorBanner message={error || 'Officer overview unavailable.'} onRetry={loadData} />;
  }

  const { counts, items } = queue;
  const kpis = [
    { label: 'Needs action', value: counts.needsAction, href: '/cases?tab=needs_action', tone: 'text-rose-700', hint: 'Urgent or awaiting triage' },
    { label: 'Active cases', value: counts.active, href: '/cases?tab=active', tone: 'text-[#103C32]', hint: 'Open through action taken' },
    { label: 'Unassigned', value: counts.unassigned, href: '/cases?assigned=unassigned', tone: 'text-amber-800', hint: 'No owner assigned yet' },
    { label: 'Overdue tasks', value: counts.overdue, href: '/cases?tab=needs_action', tone: 'text-rose-800', hint: 'Past due corrective work' },
    { label: 'Monitoring', value: counts.monitoring, href: '/cases?tab=monitoring', tone: 'text-[#087C68]', hint: 'Follow-up scheduled' },
  ];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="rounded-[24px] bg-[#103C32] text-white px-6 py-6 sm:px-7 shadow-sm flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-[11px] uppercase tracking-[0.18em] text-[#B0EFD1] font-semibold">
            Officer Operations · Human-in-the-loop screening
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif font-normal text-white">
            Case Overview &amp; Priority Queue
          </h1>
          <p className="text-xs sm:text-sm text-[#C6E2D6] max-w-xl">
            Every count reflects real database records. Priority ordering uses explainable workflow reasons — never arbitrary 0–100 risk scores.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/monitoring"
            className="px-4 py-2 rounded-full border border-white/25 text-xs font-medium text-white hover:bg-white/10 transition"
          >
            Monitoring →
          </Link>
          <Link
            href="/report"
            className="px-4 py-2 rounded-full bg-[#FFB67D] hover:bg-[#ffa863] text-[#103C32] text-xs font-semibold transition"
          >
            + File report
          </Link>
        </div>
      </section>

      {isDemoSession && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900">
          <strong>Demo Officer Preview:</strong> Protected queue data and case actions require a verified officer Supabase sign-in. Public station coordinates, Monitoring, and the Compliance Library remain browsable.
        </div>
      )}

      {!isDemoSession && !queue.tasksSchemaReady && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900">
          Optional migration notice: run <code className="font-mono">002_ecosignal_integration.sql</code> in Supabase to enable persistent corrective tasks, assignments, and overdue tracking.
        </div>
      )}

      {/* 5 Clickable KPI Tiles (counts across full dataset) */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5" aria-label="Case queue counts">
        {kpis.map((k) => (
          <Link
            key={k.label}
            href={k.href}
            className="rounded-[20px] bg-white border border-[#DCE7DF] hover:border-[#087C68] p-4 shadow-xs transition flex flex-col justify-between gap-2"
          >
            <div className="text-xs font-medium text-[#5B7066]">{k.label}</div>
            <div className={`text-3xl font-bold tabular-nums leading-none ${k.tone}`}>
              {k.value}
            </div>
            <div className="text-[11px] text-[#7A8F86]">{k.hint}</div>
          </Link>
        ))}
      </section>

      {/* Priority Queue + Standards Watch */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
        <section className="rounded-[22px] bg-white border border-[#DCE7DF] p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[#103C32]">Priority Queue</h2>
              <p className="text-xs text-[#5B7066]">
                Ordered by: urgent/overdue → needs review or missing verification → active workflow.
              </p>
            </div>
            <Link href="/cases" className="text-xs font-semibold text-[#087C68] hover:underline shrink-0">
              All cases ({counts.all}) →
            </Link>
          </div>

          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#5B7066] bg-[#F7FAF8] rounded-xl border border-[#E3EBE5]">
              No active cases in the queue right now.
            </div>
          ) : (
            <div className="divide-y divide-[#EDF3EF]">
              {items.map((inc) => (
                <Link
                  key={inc.id}
                  href={`/cases/${encodeURIComponent(inc.id)}`}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7FAF8] -mx-2 px-2 rounded-xl transition"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`px-2 py-0.5 rounded-full border font-semibold text-[11px] ${tierBadge(inc.priority.tier, inc.priority.label)}`}>
                        {inc.priority.label}
                      </span>
                      <span className="uppercase tracking-wider text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF5F1] text-[#355246]">
                        {inc.category}
                      </span>
                      <span className="text-[#6B8076] font-mono text-[11px]">{inc.id.slice(0, 8)}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#103C32] truncate">
                      {inc.title}
                    </div>
                    <div className="text-xs text-[#5B7066]">
                      {inc.locationName} · Owner: <strong>{inc.assignedOfficerName || 'Unassigned'}</strong>
                    </div>
                    <div className="text-[11px] text-[#6B8076]">
                      Why here: {inc.priority.reasons.join(' · ')}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-xs text-[#5B7066]">
                    <div className="capitalize font-medium text-[#103C32]">
                      {inc.status.replace('_', ' ')}
                    </div>
                    <div className="text-[11px] tabular-nums">{formatDateOnly(inc.createdAt)}</div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Compliance Watch */}
        <aside className="rounded-[22px] bg-white border border-[#DCE7DF] p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#103C32]">Standards Reference</h2>
            <Link href="/compliance" className="text-xs font-semibold text-[#087C68] hover:underline">
              Library →
            </Link>
          </div>
          <div className="space-y-2.5">
            {STANDARDS_REGISTRY.slice(0, 4).map((std) => (
              <Link
                key={std.id}
                href={`/compliance?standard=${encodeURIComponent(std.id)}`}
                className="block p-3 rounded-xl bg-[#F7FAF8] hover:bg-[#ECF5F0] border border-[#E3EBE5] transition"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#087C68]">
                  <span>{std.code}</span>
                  <span className="capitalize text-[#5B7066]">{std.category}</span>
                </div>
                <div className="text-xs font-semibold text-[#103C32] mt-1">{std.name}</div>
                <div className="text-[11px] text-[#5B7066] mt-0.5 line-clamp-2">
                  {std.thresholdText}
                </div>
              </Link>
            ))}
          </div>
        </aside>
      </div>

      {/* Linked Geographic Map */}
      <section className="rounded-[22px] bg-white border border-[#DCE7DF] p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#103C32]">Station Network Map</h2>
            <p className="text-xs text-[#5B7066]">
              Real geographic station coordinates ({stations.length} indexed) · Historical baseline 2015–2020 (not live).
            </p>
          </div>
          <Link href="/monitoring" className="text-xs font-semibold text-[#087C68] hover:underline">
            Open station register →
          </Link>
        </div>
        <div className="rounded-2xl overflow-hidden border border-[#DCE7DF]">
          <IndiaMap stations={stations} onSelectStation={() => {}} />
        </div>
      </section>
    </div>
  );
}
