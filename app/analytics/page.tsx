'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { MiniReadingsChart } from '@/components/dashboard/MiniReadingsChart';
import { AqiLegend } from '@/components/dashboard/AqiLegend';
import { getBand } from '@/lib/aqi';
import type { PublicIncidentSummary, StationSummary } from '@/lib/types';

function AnalyticsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlStationId = searchParams.get('stationId') || '';
  const urlPollutant: 'PM2.5' | 'PM10' = searchParams.get('pollutant') === 'PM10' ? 'PM10' : 'PM2.5';
  const urlState = searchParams.get('state') || 'ALL';

  const [stations, setStations] = useState<StationSummary[]>([]);
  const [incidents, setIncidents] = useState<PublicIncidentSummary[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string>(urlStationId);
  const [pollutant, setPollutant] = useState<'PM2.5' | 'PM10'>(urlPollutant);
  const [stateFilter, setStateFilter] = useState<string>(urlState);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [publicStats, setPublicStats] = useState<{
    rangeDays: number;
    denominator: number;
    submitted: number;
    unresolved: number;
    independentlyConfirmed: number;
    residentConfirmed: number;
    disputed: number;
    overdue: number;
    followUpRecurrence: number;
    administrativeClosures: number;
    medianResponseMinutes: number | null;
    medianResolutionHours: number | null;
    satisfactionVoluntary: number | null;
    coverage: { limitedData: boolean };
    wards: { ward: string; submitted: number; unresolved: number; independentlyConfirmed: number; overdue: number }[];
  } | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([fetch('/api/stations'), fetch('/api/incidents')])
      .then(async ([stRes, incRes]) => {
        if (!stRes.ok || !incRes.ok) {
          throw new Error('Failed to load analytics data from the server.');
        }
        const stJson = await stRes.json();
        const incJson = await incRes.json();
        if (!stJson?.success || !Array.isArray(stJson.data) || !incJson?.success || !Array.isArray(incJson.data)) {
          throw new Error('Received an unexpected response format from analytics endpoints.');
        }
        const loadedStations: StationSummary[] = stJson.data;
        setStations(loadedStations);
        setIncidents(incJson.data as PublicIncidentSummary[]);
        if (loadedStations.length > 0) {
          const validUrl = urlStationId && loadedStations.some((s) => s.id === urlStationId);
          setSelectedStationId(validUrl ? urlStationId : loadedStations[0].id);
        }
      })
      .catch((err) => setError((err as Error).message || 'Failed to load analytics data.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    fetch('/api/analytics/public?days=90')
      .then((r) => r.json())
      .then((j) => {
        if (j?.success && j.data) setPublicStats(j.data);
      })
      .catch(() => null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPollutant(urlPollutant);
    setStateFilter(urlState);
    if (urlStationId && stations.some((s) => s.id === urlStationId)) {
      setSelectedStationId(urlStationId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlStationId, urlPollutant, urlState]);

  const syncUrl = (nextState: string, nextStation: string, nextPollutant: 'PM2.5' | 'PM10') => {
    const sp = new URLSearchParams();
    if (nextState !== 'ALL') sp.set('state', nextState);
    if (nextStation) sp.set('stationId', nextStation);
    if (nextPollutant !== 'PM2.5') sp.set('pollutant', nextPollutant);
    const qs = sp.toString();
    router.replace(qs ? `/analytics?${qs}` : '/analytics', { scroll: false });
  };

  const states = useMemo(
    () => Array.from(new Set(stations.map((s) => s.state).filter(Boolean))).sort(),
    [stations]
  );

  const filteredStations = useMemo(
    () => (stateFilter === 'ALL' ? stations : stations.filter((s) => s.state === stateFilter)),
    [stations, stateFilter]
  );

  useEffect(() => {
    if (filteredStations.length === 0) {
      setSelectedStationId('');
    } else if (!filteredStations.some((s) => s.id === selectedStationId)) {
      setSelectedStationId(filteredStations[0].id);
    }
  }, [filteredStations, selectedStationId]);

  const statusCounts = useMemo(() => {
    const counts = { open: 0, under_review: 0, action_taken: 0, closed: 0 };
    for (const inc of incidents) {
      if (inc.status in counts) {
        counts[inc.status as keyof typeof counts] += 1;
      }
    }
    return counts;
  }, [incidents]);

  const validAqiStations = filteredStations.filter((s) => s.aqi !== null && s.aqi !== undefined);
  const avgAqi =
    validAqiStations.length > 0
      ? Math.round(validAqiStations.reduce((sum, s) => sum + (s.aqi ?? 0), 0) / validAqiStations.length)
      : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-[#087C68] font-semibold">
            Historical Baseline &amp; Summary Sample
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#103C32] mt-0.5">Environmental Analytics</h1>
          <p className="text-sm text-[#5B7066]">
            Station PM2.5/PM10 sub-index trends and recent public report counts. State filter applies to stations only.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="analytics-state-filter" className="text-xs font-medium text-[#5B7066]">
            State:
          </label>
          <select
            id="analytics-state-filter"
            value={stateFilter}
            onChange={(e) => {
              const nextState = e.target.value;
              setStateFilter(nextState);
              const nextStn =
                nextState === 'ALL'
                  ? selectedStationId
                  : stations.find((s) => s.state === nextState)?.id || '';
              syncUrl(nextState, nextStn, pollutant);
            }}
            className="text-xs border border-[#DCE7DF] rounded-xl px-3 py-1.5 bg-white text-[#103C32]"
          >
            <option value="ALL">All States ({stations.length})</option>
            {states.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : filteredStations.length === 0 && incidents.length === 0 ? (
        <EmptyState
          title="No analytics data available"
          body="No stations or incidents were found for the current filter."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Card className="p-4">
              <div className="text-xs text-[#5B7066] uppercase font-semibold">Stations ({stateFilter === 'ALL' ? 'All' : stateFilter})</div>
              <div className="text-2xl font-bold text-[#103C32] mt-1 tabular-nums">{filteredStations.length}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#5B7066] uppercase font-semibold">Mean PM2.5 sub-index</div>
              <div className="text-xl font-bold text-[#103C32] mt-1">
                {avgAqi !== null ? `${avgAqi} (${getBand(avgAqi).label})` : 'N/A'}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#5B7066] uppercase font-semibold">
                Sample Open / Review
              </div>
              <div className="text-2xl font-bold text-[#103C32] mt-1 tabular-nums">
                {statusCounts.open + statusCounts.under_review}
              </div>
              <div className="text-xs text-[#7A8F86]">From {incidents.length} recent public records</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#5B7066] uppercase font-semibold">
                Sample Actioned / Closed
              </div>
              <div className="text-2xl font-bold text-[#103C32] mt-1 tabular-nums">
                {statusCounts.action_taken + statusCounts.closed}
              </div>
              <div className="text-xs text-[#7A8F86]">From {incidents.length} recent public records</div>
            </Card>
          </div>

          {publicStats && (
            <Card className="p-5 space-y-3">
              <div>
                <h2 className="text-base font-semibold text-[#103C32]">Public accountability ({publicStats.rangeDays} days)</h2>
                <p className="text-xs text-[#6B8076]">
                  Non-demo cases only · denominator {publicStats.denominator} submitted · sparse wards (&lt;3 cases) suppressed. Administrative closures are separated from resident confirmations.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-[#F4F8F5]"><div className="text-xs text-[#5B7066]">Unresolved</div><div className="text-lg font-bold text-[#103C32] tabular-nums">{publicStats.unresolved}</div></div>
                <div className="p-3 rounded-xl bg-[#F4F8F5]"><div className="text-xs text-[#5B7066]">Independently confirmed</div><div className="text-lg font-bold text-[#103C32] tabular-nums">{publicStats.independentlyConfirmed}</div></div>
                <div className="p-3 rounded-xl bg-[#F4F8F5]"><div className="text-xs text-[#5B7066]">Resident disputed</div><div className="text-lg font-bold text-[#103C32] tabular-nums">{publicStats.disputed}</div></div>
                <div className="p-3 rounded-xl bg-[#F4F8F5]"><div className="text-xs text-[#5B7066]">Overdue first response</div><div className="text-lg font-bold text-[#103C32] tabular-nums">{publicStats.overdue}</div></div>
                <div className="p-3 rounded-xl bg-[#F4F8F5]"><div className="text-xs text-[#5B7066]">Follow-up after dispute</div><div className="text-lg font-bold text-[#103C32] tabular-nums">{publicStats.followUpRecurrence}</div></div>
                <div className="p-3 rounded-xl bg-[#F4F8F5]"><div className="text-xs text-[#5B7066]">Median response</div><div className="text-lg font-bold text-[#103C32] tabular-nums">{publicStats.medianResponseMinutes !== null ? `${Math.round(publicStats.medianResponseMinutes)} min` : 'No data'}</div></div>
                <div className="p-3 rounded-xl bg-[#F4F8F5]"><div className="text-xs text-[#5B7066]">Median resolution</div><div className="text-lg font-bold text-[#103C32] tabular-nums">{publicStats.medianResolutionHours !== null ? `${Math.round(publicStats.medianResolutionHours)} h` : 'No data'}</div></div>
                <div className="p-3 rounded-xl bg-[#F4F8F5]"><div className="text-xs text-[#5B7066]">Voluntary satisfaction</div><div className="text-lg font-bold text-[#103C32] tabular-nums">{publicStats.satisfactionVoluntary !== null ? `${Math.round(publicStats.satisfactionVoluntary * 100)}%` : 'No data'}</div></div>
              </div>
              {publicStats.coverage.limitedData && <p className="text-[11px] text-amber-800">Limited data: fewer than 5 cases in the window.</p>}
              {publicStats.wards.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead><tr className="text-left text-[#5B7066] border-b border-[#E9EFEA]"><th className="py-1.5">Ward / area</th><th className="py-1.5">Submitted</th><th className="py-1.5">Unresolved</th><th className="py-1.5">Confirmed</th><th className="py-1.5">Overdue</th></tr></thead>
                    <tbody className="divide-y divide-[#F0F4F1]">
                      {publicStats.wards.map((w) => (
                        <tr key={w.ward}><td className="py-1.5 text-[#103C32]">{w.ward}</td><td className="py-1.5 tabular-nums">{w.submitted}</td><td className="py-1.5 tabular-nums">{w.unresolved}</td><td className="py-1.5 tabular-nums">{w.independentlyConfirmed}</td><td className="py-1.5 tabular-nums">{w.overdue}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#103C32]">Station {pollutant} Trend</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-full bg-[#F3F7F4] p-0.5 border border-[#DCE7DF]" role="group" aria-label="Select pollutant">
                  {(['PM2.5', 'PM10'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={pollutant === m}
                      onClick={() => {
                        setPollutant(m);
                        syncUrl(stateFilter, selectedStationId, m);
                      }}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                        pollutant === m ? 'bg-[#103C32] text-white' : 'text-[#4F665B]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                {filteredStations.length > 0 && (
                  <select
                    aria-label="Select monitoring station"
                    value={selectedStationId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedStationId(nextId);
                      syncUrl(stateFilter, nextId, pollutant);
                    }}
                    className="text-xs border border-[#DCE7DF] rounded-xl px-3 py-1.5 bg-white text-[#103C32]"
                  >
                    {filteredStations.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.city})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            {selectedStationId ? (
              <MiniReadingsChart stationId={selectedStationId} pollutant={pollutant} />
            ) : (
              <p className="text-sm text-[#5B7066]">No stations available for the selected state.</p>
            )}
            <AqiLegend />
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#103C32]">
                  Recent Public Report Sample ({incidents.length} records)
                </h2>
                <p className="text-xs text-[#6B8076]">
                  Independent of the state selector above; capped to the latest public summaries returned by <code>/api/incidents</code>.
                </p>
              </div>
              <Link href="/updates?tab=community" className="text-xs font-semibold text-[#087C68] hover:underline">
                View community list →
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div className="p-3 rounded-xl bg-[#F4F8F5]">
                <div className="text-xs text-[#5B7066]">Open</div>
                <div className="text-lg font-bold text-[#103C32] tabular-nums">{statusCounts.open}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F4F8F5]">
                <div className="text-xs text-[#5B7066]">Under review</div>
                <div className="text-lg font-bold text-[#103C32] tabular-nums">{statusCounts.under_review}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F4F8F5]">
                <div className="text-xs text-[#5B7066]">Action taken</div>
                <div className="text-lg font-bold text-[#103C32] tabular-nums">{statusCounts.action_taken}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F4F8F5]">
                <div className="text-xs text-[#5B7066]">Closed</div>
                <div className="text-lg font-bold text-[#103C32] tabular-nums">{statusCounts.closed}</div>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
      <AnalyticsPageInner />
    </Suspense>
  );
}
