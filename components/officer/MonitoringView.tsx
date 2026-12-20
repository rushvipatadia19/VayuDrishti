'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import type { Incident, Reading, StationSummary } from '@/lib/types';
import { api } from '@/lib/api';
import { formatDateOnly } from '@/lib/format';
import { getBand } from '@/lib/aqi';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';

const IndiaMap = dynamic(
  () => import('@/components/dashboard/IndiaMap').then((m) => ({ default: m.IndiaMap })),
  { ssr: false, loading: () => <Skeleton className="h-[320px] w-full rounded-2xl" /> }
);

export function MonitoringView() {
  const [stations, setStations] = useState<StationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [metric, setMetric] = useState<'PM2.5' | 'PM10'>('PM2.5');
  const [readings, setReadings] = useState<Reading[]>([]);
  const [cases, setCases] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStations = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      fetch('/api/stations').then((r) => r.json()),
      api<{ items: Incident[] }>('/api/officer/incidents?tab=all&pageSize=50').catch(() => ({ items: [] })),
    ])
      .then(([stnJson, qRes]) => {
        if (!stnJson?.success || !Array.isArray(stnJson.data)) {
          throw new Error(stnJson?.error || 'Could not load monitoring stations.');
        }
        setStations(stnJson.data);
        if (stnJson.data.length > 0 && !selectedId) {
          setSelectedId(stnJson.data[0].id);
        }
        setCases(qRes.items || []);
      })
      .catch((err) => setError((err as Error).message || 'Failed to load monitoring view.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadStations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    fetch(`/api/stations/${encodeURIComponent(selectedId)}/readings?pollutant=${encodeURIComponent(metric)}&days=30`)
      .then((r) => r.json())
      .then((j) => setReadings(j?.success && Array.isArray(j.data) ? j.data : []))
      .catch(() => setReadings([]));
  }, [selectedId, metric]);

  const selected = useMemo(
    () => stations.find((s) => s.id === selectedId) || stations[0] || null,
    [stations, selectedId]
  );

  const linkedCases = useMemo(
    () => (selected ? cases.filter((c) => c.stationId === selected.id) : []),
    [cases, selected]
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    );
  }

  if (error) {
    return <ErrorBanner message={error} onRetry={loadStations} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-[0.16em] text-[#087C68] font-semibold">
            Station Register · Historical Baseline (2015–2020)
          </div>
          <h1 className="text-3xl font-serif text-[#103C32] mt-0.5">Monitoring</h1>
          <p className="text-sm text-[#5B7066]">
            Station coordinates, latest available timestamps, and linked cases. No live sensor uptime is claimed for historical baseline records.
          </p>
        </div>
        <Link
          href="/report"
          className="px-4 py-2 rounded-full bg-[#FFB67D] text-[#103C32] text-xs font-semibold hover:bg-[#ffa863] transition"
        >
          + File report
        </Link>
      </div>

      {/* Honest Coverage Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-[#DCE7DF] p-4">
          <div className="text-xs text-[#5B7066]">Air baseline stations (PM2.5/PM10)</div>
          <div className="text-2xl font-bold tabular-nums text-[#103C32] mt-1">{stations.length}</div>
          <div className="text-[11px] text-[#7A8F86] mt-0.5">Historical 2015–2020 dataset</div>
        </div>
        <div className="rounded-2xl bg-white border border-[#DCE7DF] p-4">
          <div className="text-xs text-[#5B7066]">Water &amp; Noise live telemetry</div>
          <div className="text-sm font-semibold text-[#6B8076] mt-2">Not connected</div>
          <div className="text-[11px] text-[#7A8F86] mt-0.5">Complaint-based field verification only</div>
        </div>
        <div className="rounded-2xl bg-white border border-[#DCE7DF] p-4">
          <div className="text-xs text-[#5B7066]">Selected station cases</div>
          <div className="text-2xl font-bold tabular-nums text-[#103C32] mt-1">{linkedCases.length}</div>
          <div className="text-[11px] text-[#7A8F86] mt-0.5">{selected ? selected.city : 'Select a station'}</div>
        </div>
      </div>

      {/* Map + Selected Station Details */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
        <div className="rounded-[22px] bg-white border border-[#DCE7DF] p-4 overflow-hidden">
          <IndiaMap
            stations={stations}
            selectedStationId={selected?.id}
            onSelectStation={(id) => setSelectedId(id)}
          />
        </div>

        <aside className="rounded-[22px] bg-white border border-[#DCE7DF] p-5 space-y-4">
          {selected ? (
            <>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#087C68] font-semibold">
                  Selected Station
                </div>
                <h2 className="text-xl font-semibold text-[#103C32]">{selected.name}</h2>
                <div className="text-xs text-[#5B7066]">
                  {selected.city}, {selected.state} · <span className="font-mono">{selected.id}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-3 rounded-xl bg-[#F7FAF8] border border-[#E3EBE5]">
                  <div className="text-[#5B7066]">PM2.5</div>
                  <div className="text-lg font-bold tabular-nums text-[#103C32]">
                    {selected.latestPm25 !== null ? `${selected.latestPm25}` : '—'}
                  </div>
                  <div className="text-[10px] text-[#6B8076]">
                    {selected.pm25MeasuredAt ? formatDateOnly(selected.pm25MeasuredAt) : 'No timestamp'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F7FAF8] border border-[#E3EBE5]">
                  <div className="text-[#5B7066]">PM10</div>
                  <div className="text-lg font-bold tabular-nums text-[#103C32]">
                    {selected.latestPm10 !== null ? `${selected.latestPm10}` : '—'}
                  </div>
                  <div className="text-[10px] text-[#6B8076]">
                    {selected.pm10MeasuredAt ? formatDateOnly(selected.pm10MeasuredAt) : 'No timestamp'}
                  </div>
                </div>
              </div>

              <div className="text-xs text-[#5B7066]">
                PM2.5 sub-index: <strong>{selected.aqi ?? 'Unavailable'}</strong>{' '}
                {selected.aqi !== null && `(${getBand(selected.aqi).label})`}
                <div className="text-[11px] text-[#7A8F86] mt-0.5">
                  Single-pollutant sub-index, not overall multi-pollutant AQI.
                </div>
              </div>

              <div className="pt-3 border-t border-[#E9EFEA] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#103C32]">
                    Recent {metric} ({readings.length})
                  </div>
                  <div className="inline-flex rounded-full bg-[#EFF4F1] p-0.5 text-[10px] font-semibold">
                    {(['PM2.5', 'PM10'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMetric(m)}
                        className={`px-2 py-0.5 rounded-full transition ${
                          metric === m ? 'bg-[#103C32] text-white' : 'text-[#4F665B]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                {readings.length === 0 ? (
                  <p className="text-xs text-[#6B8076]">No readings available for this station.</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto divide-y divide-[#EEF3EF] text-xs">
                    {readings.slice(-8).reverse().map((r) => (
                      <div key={r.id} className="py-1.5 flex justify-between">
                        <span className="text-[#5B7066]">{formatDateOnly(r.measuredAt)}</span>
                        <span className="font-mono font-medium text-[#103C32]">{r.value} µg/m³</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#E9EFEA] space-y-2">
                <div className="text-xs font-semibold text-[#103C32]">
                  Linked cases ({linkedCases.length})
                </div>
                {linkedCases.length === 0 ? (
                  <p className="text-xs text-[#6B8076]">No incidents reference this station yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {linkedCases.map((c) => (
                      <Link
                        key={c.id}
                        href={`/cases/${encodeURIComponent(c.id)}`}
                        className="block p-2 rounded-lg bg-[#F7FAF8] hover:bg-[#ECF5F0] text-xs text-[#103C32]"
                      >
                        <div className="font-semibold truncate">{c.title}</div>
                        <div className="text-[11px] text-[#5B7066] capitalize">{c.status.replace('_', ' ')}</div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-[#5B7066]">No monitoring station selected.</p>
          )}
        </aside>
      </div>

      {/* Station Register Table */}
      <section className="rounded-[22px] bg-white border border-[#DCE7DF] overflow-hidden">
        <div className="p-4 border-b border-[#E9EFEA] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#103C32]">All Indexed Stations</h2>
          <span className="text-xs text-[#5B7066]">{stations.length} records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7FAF8] text-[#5B7066] border-b border-[#E9EFEA]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Station</th>
                <th className="px-4 py-2.5 font-semibold">Location</th>
                <th className="px-4 py-2.5 font-semibold">PM2.5 (µg/m³)</th>
                <th className="px-4 py-2.5 font-semibold">PM10 (µg/m³)</th>
                <th className="px-4 py-2.5 font-semibold">Latest date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF3EF]">
              {stations.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => setSelectedId(s.id)}
                  className={`cursor-pointer hover:bg-[#F3F8F5] ${s.id === selected?.id ? 'bg-[#E9F6EF]' : ''}`}
                >
                  <td className="px-4 py-2.5 font-semibold text-[#103C32]">{s.name}</td>
                  <td className="px-4 py-2.5 text-[#5B7066]">{s.city}, {s.state}</td>
                  <td className="px-4 py-2.5 tabular-nums">{s.latestPm25 ?? 'Unavailable'}</td>
                  <td className="px-4 py-2.5 tabular-nums">{s.latestPm10 ?? 'Unavailable'}</td>
                  <td className="px-4 py-2.5 text-[#5B7066]">{s.measuredAt ? formatDateOnly(s.measuredAt) : 'Missing'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
