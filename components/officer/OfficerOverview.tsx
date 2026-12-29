'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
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
import { StationPanel } from '@/components/dashboard/StationPanel';
import type { OfficerMapIncident } from '@/app/api/officer/map/route';

const IndiaMap = dynamic(
  () => import('@/components/dashboard/IndiaMap').then((m) => ({ default: m.IndiaMap })),
  { ssr: false, loading: () => <Skeleton className="h-[340px] sm:h-[390px] w-full rounded-2xl" /> }
);

interface EnrichedIncident extends Incident {
  priority: PriorityAssessment;
  openTasksCount: number;
  overdueTasksCount: number;
  nextDueDate?: string | null;
}

interface QueuePayload {
  items: EnrichedIncident[];
  counts: OfficerQueueCounts;
  total: number;
  tasksSchemaReady: boolean;
}

function tierBadge(tier: PriorityAssessment['tier']): string {
  if (tier === 'urgent') return 'bg-rose-100 text-rose-800 border-rose-200';
  if (tier === 'needs_review') return 'bg-amber-100 text-amber-800 border-amber-200';
  if (tier === 'resolved') return 'bg-[#D8F3E5] text-[#104A2E] border-[#B4E0C8]';
  return 'bg-[#E9EFEA] text-[#355246] border-[#D5E1DA]';
}

function OfficerOverviewInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isDemoSession } = useAuth();
  const urlStationId = searchParams.get('stationId') || '';

  const [queue, setQueue] = useState<QueuePayload | null>(null);
  const [stationCases, setStationCases] = useState<EnrichedIncident[] | null>(null);
  const [stations, setStations] = useState<StationSummary[]>([]);
  const [mapIncidents, setMapIncidents] = useState<OfficerMapIncident[]>([]);
  const [unmappedIncidents, setUnmappedIncidents] = useState<OfficerMapIncident[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string>(urlStationId);
  const [loading, setLoading] = useState(true);
  const [loadingStations, setLoadingStations] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      api<QueuePayload>('/api/officer/incidents?tab=active&sort=priority&pageSize=6'),
      api<{ mapped: OfficerMapIncident[]; unmapped: OfficerMapIncident[] }>('/api/officer/map').catch(() => ({
        mapped: [],
        unmapped: [],
      })),
    ])
      .then(([qData, mapData]) => {
        setQueue(qData);
        setMapIncidents(mapData.mapped || []);
        setUnmappedIncidents(mapData.unmapped || []);
      })
      .catch((err) => setError((err as Error).message || 'Could not load officer overview.'))
      .finally(() => setLoading(false));
  };

  const loadStations = () => {
    setLoadingStations(true);
    fetch('/api/stations')
      .then((r) => r.json())
      .then((j) => {
        if (j?.success && Array.isArray(j.data)) {
          setStations(j.data as StationSummary[]);
        }
      })
      .catch(() => setStations([]))
      .finally(() => setLoadingStations(false));
  };

  useEffect(() => {
    loadQueue();
    loadStations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isDemoSession]);

  useEffect(() => {
    setSelectedStationId(urlStationId);
  }, [urlStationId]);

  useEffect(() => {
    if (!selectedStationId) {
      setStationCases(null);
      return;
    }
    const ctrl = new AbortController();
    api<QueuePayload>(
      `/api/officer/incidents?tab=active&sort=priority&pageSize=6&stationId=${encodeURIComponent(selectedStationId)}`,
      { signal: ctrl.signal }
    )
      .then((res) => setStationCases(res.items || []))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') setStationCases([]);
      });
    return () => ctrl.abort();
  }, [selectedStationId]);

  const handleSelectStation = (id: string) => {
    const next = id === selectedStationId ? '' : id;
    setSelectedStationId(next);
    router.replace(next ? `/overview?stationId=${encodeURIComponent(next)}` : '/overview', { scroll: false });
  };

  const clearStationFilter = () => {
    setSelectedStationId('');
    router.replace('/overview', { scroll: false });
  };

  const selectedStation = useMemo(
    () => stations.find((s) => s.id === selectedStationId) || null,
    [stations, selectedStationId]
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full rounded-xl" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
        </div>
        <Skeleton className="h-[360px] w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !queue) {
    return <ErrorBanner message={error || 'Officer overview unavailable.'} onRetry={loadQueue} />;
  }

  const { counts } = queue;
  const displayedItems = selectedStationId && stationCases !== null ? stationCases : queue.items;

  // Exact predicate links matching queue counts across BOTH stores
  const kpis = [
    { label: 'New', value: counts.newCount ?? 0, href: '/cases?tab=new', tone: 'text-[#087C68]' },
    { label: 'Needs action', value: counts.needsAction, href: '/cases?tab=needs_action', tone: 'text-rose-700' },
    { label: 'Active', value: counts.active, href: '/cases?tab=active', tone: 'text-[#103C32]' },
    { label: 'Unassigned', value: counts.unassigned, href: '/cases?tab=active&assigned=unassigned', tone: 'text-amber-800' },
    { label: 'Cases with overdue tasks', value: counts.overdue, href: '/cases?tab=overdue', tone: 'text-rose-800' },
    { label: 'Monitoring', value: counts.monitoring, href: '/cases?tab=monitoring', tone: 'text-[#087C68]' },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Header Banner */}
      <section className="rounded-xl bg-[#103C32] text-white px-5 py-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-[#B0EFD1] font-semibold">
            Officer Operations
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Overview</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/monitoring"
            className="px-3.5 py-2 rounded-full border border-white/25 text-xs font-medium text-white hover:bg-white/10 transition"
          >
            Monitoring →
          </Link>
          <Link
            href="/report"
            className="px-4 py-2 rounded-full bg-[#FFB67D] hover:bg-[#ffa863] text-[#103C32] text-xs font-semibold transition"
          >
            + Report issue
          </Link>
        </div>
      </section>

      {!isDemoSession && !queue.tasksSchemaReady && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2 text-xs text-amber-900">
          Corrective task tracking is not enabled on this server yet. Contact your administrator to complete database setup.
        </div>
      )}

      {/* Compact Single-Row Summary Bar */}
      <section
        className="rounded-xl bg-white border border-[#DCE7DF] px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2.5"
        aria-label="National case queue counts"
      >
        {kpis.map((k) => (
          <Link
            key={k.label}
            href={k.href}
            className="inline-flex items-baseline gap-2 hover:underline underline-offset-4"
          >
            <span className={`text-xl font-bold tabular-nums leading-none ${k.tone}`}>
              {k.value}
            </span>
            <span className="text-[13px] font-medium text-[#355246]">{k.label}</span>
          </Link>
        ))}
      </section>

      {/* FIRST SUBSTANTIVE ROW: Wide Real Leaflet Map (~2/3) + Compact Priority Queue (~1/3) */}
      <section id="air-map" className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start scroll-mt-4">
        <div className="lg:col-span-7 xl:col-span-8 space-y-3 min-w-0">
          {loadingStations ? (
            <Skeleton className="h-[340px] sm:h-[390px] w-full rounded-xl" />
          ) : (
            <IndiaMap
              stations={stations}
              incidents={mapIncidents}
              selectedStationId={selectedStationId || null}
              onSelectStation={handleSelectStation}
              heightClassName="h-[340px] sm:h-[390px]"
            />
          )}

          {selectedStation && (
            <StationPanel
              station={selectedStation}
              showChart={false}
              isOfficer
              onClose={clearStationFilter}
            />
          )}

          {unmappedIncidents.length > 0 && (
            <div className="rounded-xl bg-white border border-[#DCE7DF] p-4 space-y-2">
              <div className="text-[13px] font-semibold text-[#103C32]">
                Active cases without map coordinates ({unmappedIncidents.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {unmappedIncidents.slice(0, 6).map((u) => (
                  <Link
                    key={u.id}
                    href={`/cases/${encodeURIComponent(u.id)}`}
                    className="px-3 py-2 rounded-lg bg-[#F7FAF8] hover:bg-[#EAF6F0] border border-[#E3EBE5] text-[13px] transition truncate"
                  >
                    <span className="font-medium text-[#103C32]">{u.title}</span>
                    <span className="block text-xs text-[#4A5F55] truncate">{u.locationName}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Priority Queue */}
        <aside className="lg:col-span-5 xl:col-span-4 rounded-xl bg-white border border-[#DCE7DF] p-4 sm:p-5 shadow-xs space-y-3 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#103C32]">Priority Queue</h2>
              <p className="text-xs text-[#5B7066]">
                {selectedStation ? `Linked to ${selectedStation.name}` : `National active queue (${counts.active})`}
              </p>
            </div>
            <Link
              href={selectedStation ? `/cases?stationId=${encodeURIComponent(selectedStation.id)}` : '/cases'}
              className="text-xs font-semibold text-[#087C68] hover:underline shrink-0"
            >
              All ({selectedStation ? displayedItems.length : counts.all}) →
            </Link>
          </div>

          {selectedStation && (
            <div className="flex items-center justify-between gap-2 rounded-full bg-[#EAF6F0] border border-[#C8DDD0] px-3 py-1 text-xs text-[#103C32]">
              <span className="truncate font-medium">Station: {selectedStation.name}</span>
              <button
                type="button"
                onClick={clearStationFilter}
                className="font-semibold underline shrink-0"
              >
                Clear
              </button>
            </div>
          )}

          {displayedItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#5B7066] bg-[#F7FAF8] rounded-xl border border-[#E3EBE5]">
              {selectedStation
                ? 'No active cases linked to this station.'
                : 'No active cases in the queue right now.'}
            </div>
          ) : (
            <div className="divide-y divide-[#EDF3EF]">
              {displayedItems.slice(0, 6).map((inc) => (
                <Link
                  key={inc.id}
                  href={`/cases/${encodeURIComponent(inc.id)}`}
                  className="py-2.5 block hover:bg-[#F7FAF8] -mx-2 px-2 rounded-xl transition space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`px-2 py-0.5 rounded-full border font-semibold ${tierBadge(inc.priority.tier)}`}>
                      {inc.priority.label}
                    </span>
                    <span className="capitalize text-[#5B7066]">{inc.status.replace('_', ' ')}</span>
                  </div>
                  <div className="text-xs font-semibold text-[#103C32] line-clamp-1">
                    {inc.title}
                  </div>
                  <div className="text-xs text-[#5B7066] truncate">
                    Owner: <strong>{inc.assignedOfficerName || 'Unassigned'}</strong> · {formatDateOnly(inc.createdAt)}
                  </div>
                  <div className="text-xs text-[#4A5F55] line-clamp-1">
                    {inc.priority.reasons[0]}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </aside>
      </section>

      {/* Secondary Compliance References BELOW work queue */}
      <section className="rounded-xl bg-white border border-[#DCE7DF] p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#103C32]">Standards Reference</h2>
          <Link href="/compliance" className="text-xs font-semibold text-[#087C68] hover:underline">
            Compliance library →
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {STANDARDS_REGISTRY.slice(0, 4).map((std) => (
            <Link
              key={std.id}
              href={`/compliance?standard=${encodeURIComponent(std.id)}`}
              className="block p-3 rounded-xl bg-[#F7FAF8] hover:bg-[#ECF5F0] border border-[#E3EBE5] transition"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-[#087C68]">
                <span>{std.code}</span>
                <span className="capitalize text-[#5B7066]">{std.category === 'waste' ? 'Waste & land' : std.category}</span>
              </div>
              <div className="text-xs font-semibold text-[#103C32] mt-1">{std.name}</div>
              <div className="text-xs text-[#5B7066] mt-0.5 line-clamp-2">
                {std.thresholdText}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

export function OfficerOverview() {
  return (
    <Suspense fallback={<Skeleton className="h-[420px] w-full rounded-2xl" />}>
      <OfficerOverviewInner />
    </Suspense>
  );
}
