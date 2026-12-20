'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Incident, IncidentCategory, OfficerQueueCounts, PriorityAssessment } from '@/lib/types';
import { useAuth } from '@/lib/AuthContext';
import { api } from '@/lib/api';
import { formatDateOnly } from '@/lib/format';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';

type TabKey = 'all' | 'active' | 'needs_action' | 'monitoring' | 'closed';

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

export function OfficerQueueView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isDemoSession } = useAuth();

  const [tab, setTab] = useState<TabKey>((searchParams.get('tab') as TabKey) || 'all');
  const [category, setCategory] = useState<'all' | IncidentCategory>(
    (searchParams.get('category') as 'all' | IncidentCategory) || 'all'
  );
  const [assigned, setAssigned] = useState<'all' | 'me' | 'unassigned'>(
    (searchParams.get('assigned') as 'all' | 'me' | 'unassigned') || 'all'
  );
  const [sort, setSort] = useState<'priority' | 'newest'>(
    (searchParams.get('sort') as 'priority' | 'newest') || 'priority'
  );
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [page, setPage] = useState(Number(searchParams.get('page') || 1));

  const [data, setData] = useState<QueuePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Sync filters into URL so back navigation restores the queue cleanly
  useEffect(() => {
    const sp = new URLSearchParams();
    if (tab !== 'all') sp.set('tab', tab);
    if (category !== 'all') sp.set('category', category);
    if (assigned !== 'all') sp.set('assigned', assigned);
    if (sort !== 'priority') sp.set('sort', sort);
    if (query.trim()) sp.set('q', query.trim());
    if (page > 1) sp.set('page', String(page));
    const qs = sp.toString();
    router.replace(qs ? `/cases?${qs}` : '/cases', { scroll: false });
  }, [tab, category, assigned, sort, query, page, router]);

  const fetchQueue = () => {
    if (isDemoSession) {
      setData({
        items: [],
        counts: { all: 0, active: 0, needsAction: 0, unassigned: 0, overdue: 0, monitoring: 0, closed: 0 },
        total: 0,
        page: 1,
        pageSize: 20,
        tasksSchemaReady: true,
      });
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    const sp = new URLSearchParams({
      tab,
      category,
      assigned,
      sort,
      q: query.trim(),
      page: String(page),
      pageSize: '20',
    });
    api<QueuePayload>(`/api/officer/incidents?${sp.toString()}`)
      .then((res) => setData(res))
      .catch((err) => setError((err as Error).message || 'Could not load case queue.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, category, assigned, sort, query, page, isDemoSession]);

  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: 'all', label: 'All', count: data?.counts.all },
    { key: 'active', label: 'Active', count: data?.counts.active },
    { key: 'needs_action', label: 'Needs action', count: data?.counts.needsAction },
    { key: 'monitoring', label: 'Monitoring', count: data?.counts.monitoring },
    { key: 'closed', label: 'Closed', count: data?.counts.closed },
  ];

  const clearFilters = () => {
    setTab('all');
    setCategory('all');
    setAssigned('all');
    setSort('priority');
    setQuery('');
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-[0.16em] text-[#087C68] font-semibold">
            Officer Operations
          </div>
          <h1 className="text-3xl font-serif text-[#103C32] mt-0.5">Case Queue</h1>
          <p className="text-sm text-[#5B7066]">
            Filter, assign, investigate, and resolve air, waste, noise, and water complaints from one verified record.
          </p>
        </div>
        <Link
          href="/report"
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[#FFB67D] hover:bg-[#ffa863] text-[#103C32] text-sm font-semibold transition shrink-0"
        >
          + New report
        </Link>
      </div>

      {isDemoSession && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900">
          <strong>Demo Officer Preview:</strong> Protected case records and status actions require a verified officer Supabase sign-in.
        </div>
      )}

      <section className="rounded-[22px] bg-white border border-[#DCE7DF] shadow-xs overflow-hidden">
        {/* Tabs */}
        <div role="tablist" aria-label="Filter cases by stage" className="flex flex-wrap gap-1 px-4 pt-3 border-b border-[#E9EFEA]">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(t.key);
                  setPage(1);
                }}
                className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition flex items-center gap-1.5 ${
                  active
                    ? 'border-[#103C32] text-[#103C32]'
                    : 'border-transparent text-[#6B8076] hover:text-[#103C32]'
                }`}
              >
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${active ? 'bg-[#B0EFD1] text-[#103C32]' : 'bg-[#EFF4F1] text-[#4F665B]'}`}>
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
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by ID, title, area, or owner…"
            aria-label="Search cases"
            className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-[#D5E1DA] bg-white text-[#103C32] focus:outline-none focus:ring-2 focus:ring-[#103C32]/20"
          />
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as 'all' | IncidentCategory);
                setPage(1);
              }}
              className="px-3 py-2 text-xs font-medium rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
            >
              <option value="all">All categories</option>
              <option value="air">Air</option>
              <option value="waste">Waste &amp; Land</option>
              <option value="noise">Noise</option>
              <option value="water">Water</option>
            </select>
            <select
              aria-label="Filter by owner"
              value={assigned}
              onChange={(e) => {
                setAssigned(e.target.value as 'all' | 'me' | 'unassigned');
                setPage(1);
              }}
              className="px-3 py-2 text-xs font-medium rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
            >
              <option value="all">All owners</option>
              <option value="me">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
            </select>
            <select
              aria-label="Sort queue"
              value={sort}
              onChange={(e) => setSort(e.target.value as 'priority' | 'newest')}
              className="px-3 py-2 text-xs font-medium rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
            >
              <option value="priority">Sort: explainable priority</option>
              <option value="newest">Sort: newest update</option>
            </select>
          </div>
        </div>

        {/* Queue Rows */}
        <div className="p-4">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </div>
          ) : error ? (
            <ErrorBanner message={error} onRetry={fetchQueue} />
          ) : !data || data.items.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="text-sm font-semibold text-[#103C32]">No matching cases</div>
              <p className="text-xs text-[#5B7066]">
                {tab === 'all' && !query && category === 'all' && assigned === 'all'
                  ? 'No incidents have been submitted yet.'
                  : 'Try broadening your filters or clearing your search.'}
              </p>
              {(tab !== 'all' || query || category !== 'all' || assigned !== 'all') && (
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
            <div className="divide-y divide-[#EDF3EF]">
              {data.items.map((inc) => (
                <Link
                  key={inc.id}
                  href={`/cases/${encodeURIComponent(inc.id)}`}
                  className="py-3.5 px-2 -mx-2 rounded-xl hover:bg-[#F7FAF8] flex flex-col md:flex-row md:items-center justify-between gap-3 transition"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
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
                      <span className="uppercase tracking-wider text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF5F1] text-[#103C32]">
                        {inc.category}
                      </span>
                      {inc.pollutant && (
                        <span className="text-[#4F665B] font-mono">
                          {inc.pollutant}: {inc.reportedValue !== null ? `${inc.reportedValue} µg/m³` : 'unmetered'}
                        </span>
                      )}
                      <span className="text-[#7A8F86] font-mono">{inc.id.slice(0, 8)}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#103C32]">{inc.title}</div>
                    <div className="text-xs text-[#5B7066]">
                      {inc.locationName} · Owner: <strong>{inc.assignedOfficerName || 'Unassigned'}</strong>
                      {inc.openTasksCount > 0 && (
                        <> · {inc.openTasksCount} open task{inc.openTasksCount === 1 ? '' : 's'}</>
                      )}
                    </div>
                    <div className="text-[11px] text-[#6B8076]">{inc.priority.reasons.join(' · ')}</div>
                  </div>
                  <div className="flex md:flex-col items-center md:items-end justify-between shrink-0 gap-1 text-xs">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#E9EFEA] text-[#103C32] font-medium capitalize">
                      {inc.status.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] text-[#6B8076] tabular-nums">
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
          <div className="px-4 py-3 border-t border-[#E9EFEA] flex items-center justify-between text-xs text-[#5B7066]">
            <span>
              Page {data.page} of {Math.ceil(data.total / data.pageSize)} ({data.total} cases)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-full border border-[#DCE7DF] disabled:opacity-40"
              >
                ← Prev
              </button>
              <button
                type="button"
                disabled={page * data.pageSize >= data.total}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-full border border-[#DCE7DF] disabled:opacity-40"
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
