'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Incident, IncidentCategory, OfficerQueueCounts, PriorityAssessment } from '@/lib/types';
import { useAuth } from '@/lib/AuthContext';
import { api } from '@/lib/api';
import { formatDateOnly } from '@/lib/format';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';

type TabKey = 'all' | 'new' | 'active' | 'needs_action' | 'overdue' | 'monitoring' | 'closed';

interface EnrichedIncident extends Incident {
  priority: PriorityAssessment;
  openTasksCount: number;
  overdueTasksCount: number;
}

interface QueuePayload {
  items: EnrichedIncident[];
  counts: OfficerQueueCounts;
  total: number;
  page: number;
  pageSize: number;
  tasksSchemaReady: boolean;
}

const VALID_TABS = new Set<TabKey>(['all', 'new', 'active', 'needs_action', 'overdue', 'monitoring', 'closed']);

/**
 * Single-source-of-truth URL-driven Officer Queue View.
 * - No competing state/URL effects.
 * - Cancels stale in-flight requests with AbortController.
 * - Keeps previous rows visible during refreshes (no skeleton flash on focus/30s poll).
 * - Clamps page when results shrink.
 */
export function OfficerQueueView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isDemoSession } = useAuth();

  const rawTab = searchParams.get('tab') as TabKey | null;
  const tab: TabKey = rawTab && VALID_TABS.has(rawTab) ? rawTab : 'all';
  const rawCat = searchParams.get('category');
  const category: 'all' | IncidentCategory =
    rawCat === 'air' || rawCat === 'waste' || rawCat === 'noise' || rawCat === 'water' ? rawCat : 'all';
  const rawAssigned = searchParams.get('assigned');
  const assigned: 'all' | 'me' | 'unassigned' =
    rawAssigned === 'me' || rawAssigned === 'unassigned' ? rawAssigned : 'all';
  const stationId = searchParams.get('stationId') || '';
  const sort: 'priority' | 'newest' = searchParams.get('sort') === 'newest' ? 'newest' : 'priority';
  const qParam = searchParams.get('q') || '';
  const page = Math.max(1, Number(searchParams.get('page') || 1) || 1);

  const [searchDraft, setSearchDraft] = useState(qParam);
  const [data, setData] = useState<QueuePayload | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setSearchDraft(qParam);
  }, [qParam]);

  const updateParams = useCallback(
    (patch: Record<string, string | number | null | undefined>) => {
      const sp = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === '' || (k === 'tab' && v === 'all') || (k === 'category' && v === 'all') || (k === 'assigned' && v === 'all') || (k === 'sort' && v === 'priority') || (k === 'page' && Number(v) <= 1)) {
          sp.delete(k);
        } else {
          sp.set(k, String(v));
        }
      }
      const qs = sp.toString();
      router.replace(qs ? `/cases?${qs}` : '/cases', { scroll: false });
    },
    [router, searchParams]
  );

  // Debounce search input -> URL update
  useEffect(() => {
    if (searchDraft.trim() === qParam.trim()) return;
    const t = setTimeout(() => {
      updateParams({ q: searchDraft.trim(), page: 1 });
    }, 280);
    return () => clearTimeout(t);
  }, [searchDraft, qParam, updateParams]);

  const fetchQueue = useCallback(
    (silent = false) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      if (!silent) {
        if (data === null) setInitialLoading(true);
        else setRefreshing(true);
      }
      setError(null);

      const sp = new URLSearchParams({
        tab,
        category,
        assigned,
        sort,
        q: qParam.trim(),
        page: String(page),
        pageSize: '20',
      });
      if (stationId) sp.set('stationId', stationId);

      api<QueuePayload>(`/api/officer/incidents?${sp.toString()}`, { signal: ctrl.signal })
        .then((res) => {
          setData(res);
          const maxPage = Math.max(1, Math.ceil(res.total / res.pageSize));
          if (page > maxPage) {
            updateParams({ page: maxPage });
          }
        })
        .catch((err) => {
          if ((err as Error).name !== 'AbortError') {
            setError((err as Error).message || 'Could not load case queue.');
          }
        })
        .finally(() => {
          if (abortRef.current === ctrl) {
            setInitialLoading(false);
            setRefreshing(false);
          }
        });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, category, assigned, stationId, sort, qParam, page, isDemoSession]
  );

  useEffect(() => {
    fetchQueue(false);
    return () => abortRef.current?.abort();
  }, [fetchQueue]);

  // Silent background refresh on window focus and every 30s (no skeleton flash)
  useEffect(() => {
    const onFocus = () => fetchQueue(true);
    const interval = setInterval(() => fetchQueue(true), 30_000);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchQueue]);

  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: 'all', label: 'All', count: data?.counts.all },
    { key: 'new', label: 'New', count: data?.counts.newCount },
    { key: 'active', label: 'Active', count: data?.counts.active },
    { key: 'needs_action', label: 'Needs action', count: data?.counts.needsAction },
    { key: 'overdue', label: 'Cases with overdue tasks', count: data?.counts.overdue },
    { key: 'monitoring', label: 'Monitoring', count: data?.counts.monitoring },
    { key: 'closed', label: 'Closed', count: data?.counts.closed },
  ];

  const clearFilters = () => {
    setSearchDraft('');
    router.replace('/cases', { scroll: false });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#103C32]">Case queue</h1>
          <p className="text-sm text-[#4A5F55] mt-0.5">
            Filter, assign, investigate, and resolve air, waste &amp; land, noise, and water complaints.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {refreshing && <span className="text-xs text-[#4A5F55]">Updating…</span>}
          <Link
            href="/report"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[#FFB67D] hover:bg-[#ffa863] text-[#103C32] text-sm font-semibold transition"
          >
            New report
          </Link>
        </div>
      </div>

      <section className="rounded-xl bg-white border border-[#DCE7DF] shadow-xs overflow-hidden">
        {/* Tabs */}
        <div role="tablist" aria-label="Filter cases by stage" className="flex flex-wrap gap-1 px-4 pt-2 border-b border-[#E9EFEA]">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => updateParams({ tab: t.key, page: 1 })}
                className={`px-3 py-2.5 text-xs font-semibold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'border-[#103C32] text-[#103C32]'
                    : 'border-transparent text-[#4A5F55] hover:text-[#103C32]'
                }`}
              >
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span className={`px-1.5 py-0.5 rounded-full text-xs tabular-nums ${active ? 'bg-[#B0EFD1] text-[#103C32]' : 'bg-[#EFF4F1] text-[#355246]'}`}>
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Toolbar */}
        <div className="p-4 flex flex-col lg:flex-row gap-3 border-b border-[#E9EFEA] bg-[#FBFDFB]">
          <input
            type="search"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Search by ID, title, area, or owner"
            aria-label="Search cases"
            className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-[#D5E1DA] bg-white text-[#103C32] focus:outline-none focus:ring-2 focus:ring-[#103C32]/20"
          />
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => updateParams({ category: e.target.value, page: 1 })}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-[#D5E1DA] bg-white text-[#103C32]"
            >
              <option value="all">All categories</option>
              <option value="air">Air</option>
              <option value="waste">Waste &amp; land</option>
              <option value="noise">Noise</option>
              <option value="water">Water</option>
            </select>
            <select
              aria-label="Filter by owner"
              value={assigned}
              onChange={(e) => updateParams({ assigned: e.target.value, page: 1 })}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-[#D5E1DA] bg-white text-[#103C32]"
            >
              <option value="all">All owners</option>
              <option value="me">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
            </select>
            {stationId && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EAF6F0] border border-[#C8DDD0] text-xs font-medium text-[#103C32]">
                <span>Station: {stationId}</span>
                <button
                  type="button"
                  onClick={() => updateParams({ stationId: null, page: 1 })}
                  aria-label="Clear station filter"
                  className="font-bold hover:text-rose-700"
                >
                  ×
                </button>
              </div>
            )}
            <select
              aria-label="Sort queue"
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value, page: 1 })}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-[#D5E1DA] bg-white text-[#103C32]"
            >
              <option value="priority">Sort: priority (newest first)</option>
              <option value="newest">Sort: newest update</option>
            </select>
          </div>
        </div>

        {/* Queue Rows */}
        <div className="p-4">
          {initialLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </div>
          ) : error ? (
            <ErrorBanner message={error} onRetry={() => fetchQueue(false)} />
          ) : !data || data.items.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="text-sm font-semibold text-[#103C32]">No matching cases</div>
              <p className="text-xs text-[#4A5F55]">
                {tab === 'all' && !qParam && category === 'all' && assigned === 'all' && !stationId
                  ? 'No incidents have been submitted yet.'
                  : 'Try broadening your filters or clearing your search.'}
              </p>
              {(tab !== 'all' || qParam || category !== 'all' || assigned !== 'all' || stationId) && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-2 px-4 py-1.5 rounded-full border border-[#DCE7DF] text-xs font-medium text-[#103C32] hover:bg-[#F3F7F4]"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className={`divide-y divide-[#EDF3EF] ${refreshing ? 'opacity-70 transition-opacity' : ''}`}>
              {data.items.map((inc) => (
                <Link
                  key={inc.id}
                  href={`/cases/${encodeURIComponent(inc.id)}`}
                  className="py-3.5 px-2 -mx-2 rounded-lg hover:bg-[#F7FAF8] flex flex-col md:flex-row md:items-center justify-between gap-3 transition"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          inc.priority.tier === 'urgent'
                            ? 'bg-rose-100 text-rose-800'
                            : inc.priority.tier === 'needs_review'
                              ? 'bg-amber-100 text-amber-800'
                              : inc.priority.tier === 'resolved'
                                ? 'bg-[#D8F3E5] text-[#104A2E]'
                                : 'bg-[#EFF4F1] text-[#355246]'
                        }`}
                      >
                        {inc.priority.label}
                      </span>
                      <span className="capitalize font-medium px-2 py-0.5 rounded-full bg-[#EFF5F1] text-[#103C32]">
                        {inc.category === 'waste' ? 'Waste & land' : inc.category}
                      </span>
                      {inc.pollutant && (
                        <span className="text-[#355246] font-mono tabular-nums">
                          {inc.pollutant}: {inc.reportedValue !== null ? `${inc.reportedValue} µg/m³` : 'unmetered'}
                        </span>
                      )}
                      <span className="text-[#4A5F55] font-mono">{inc.id.slice(0, 8)}</span>
                    </div>
                    <div className="text-[15px] font-semibold text-[#103C32]">{inc.title}</div>
                    <div className="text-[13px] text-[#4A5F55]">
                      {inc.locationName} — Owner: <strong>{inc.assignedOfficerName || 'Unassigned'}</strong>
                      {inc.openTasksCount > 0 && (
                        <>, {inc.openTasksCount} open task{inc.openTasksCount === 1 ? '' : 's'}</>
                      )}
                    </div>
                    <div className="text-xs text-[#4A5F55]">{inc.priority.reasons.join('; ')}</div>
                  </div>
                  <div className="flex md:flex-col items-center md:items-end justify-between shrink-0 gap-1 text-xs">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#E9EFEA] text-[#103C32] font-medium capitalize">
                      {inc.status.replace('_', ' ')}
                    </span>
                    <span className="text-xs text-[#4A5F55] tabular-nums">
                      {formatDateOnly(inc.createdAt)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Pagination */}
        {data && data.total > data.pageSize && (
          <div className="px-4 py-3 border-t border-[#E9EFEA] flex items-center justify-between text-xs text-[#4A5F55]">
            <span className="tabular-nums">
              Page {data.page} of {Math.ceil(data.total / data.pageSize)} ({data.total} cases)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => updateParams({ page: Math.max(1, page - 1) })}
                className="px-3 py-1.5 rounded-full border border-[#DCE7DF] disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page * data.pageSize >= data.total}
                onClick={() => updateParams({ page: page + 1 })}
                className="px-3 py-1.5 rounded-full border border-[#DCE7DF] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
