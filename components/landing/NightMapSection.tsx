'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { PublicIncidentSummary, StationSummary } from '@/lib/types';
import { getBand } from '@/lib/aqi';
import { formatDateOnly, formatDateTime } from '@/lib/format';
import { Skeleton } from '@/components/ui/Skeleton';

const IndiaMap = dynamic(
  () => import('@/components/dashboard/IndiaMap').then((m) => ({ default: m.IndiaMap })),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[400px] w-full rounded-2xl bg-white/10" />,
  }
);

interface NightMapSectionProps {
  onReportHere: (stationId: string) => void;
}

export function NightMapSection({ onReportHere }: NightMapSectionProps) {
  const [stations, setStations] = useState<StationSummary[]>([]);
  const [incidents, setIncidents] = useState<PublicIncidentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');

  const fetchData = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      fetch('/api/stations').then((r) => r.json()),
      fetch('/api/incidents').then((r) => r.json()).catch(() => ({ success: false, data: [] })),
    ])
      .then(([stnJson, incJson]) => {
        if (!stnJson?.success || !Array.isArray(stnJson.data)) {
          throw new Error(stnJson?.error || 'Could not load monitoring stations.');
        }
        setStations(stnJson.data);
        if (stnJson.data.length > 0 && !selectedId) {
          const mumbai = stnJson.data.find((s: StationSummary) => s.city.toLowerCase() === 'mumbai');
          setSelectedId((mumbai || stnJson.data[0]).id);
        }
        if (incJson?.success && Array.isArray(incJson.data)) {
          setIncidents(incJson.data);
        }
      })
      .catch((err: unknown) => {
        setError((err as Error).message || 'Network error loading monitoring data.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return stations;
    return stations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        s.state.toLowerCase().includes(q)
    );
  }, [stations, query]);

  const selectedStation = useMemo(
    () => stations.find((s) => s.id === selectedId) || filtered[0] || stations[0] || null,
    [stations, filtered, selectedId]
  );

  const selectedBand = getBand(selectedStation?.aqi ?? null);

  return (
    <section
      id="environmental-intelligence"
      className="relative bg-[#071F2B] text-[#F5F5ED] py-20 sm:py-28 px-[4.5%] border-t border-white/10"
    >
      <div className="max-w-7xl mx-auto space-y-12">
        {/* Heading */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#FFAB79] font-medium mb-3">
              Environmental intelligence · Real station data
            </div>
            <h2 className="vayu-section-title vayu-serif">
              See what surrounds you.
              <br />
              <span className="vayu-serif-italic">Understand what changes.</span>
            </h2>
            <p className="text-[16px] sm:text-[18px] text-[#F5F5ED]/78 mt-5 max-w-xl leading-relaxed">
              Explore {stations.length > 0 ? stations.length : 'indexed'} monitoring stations across India.
              The atmospheric skyline above is illustrative — every pin and reading below comes directly from the VayuDrishti database.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1.5 rounded-full border border-white/15 bg-white/5 text-xs text-[#F5F5ED]/80">
              Historical baseline (2015–2020) · Not live
            </span>
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'map' ? 'list' : 'map'))}
              className="px-3.5 py-1.5 rounded-full border border-white/25 text-xs font-medium text-[#F5F5ED] hover:bg-white/10 transition-colors"
            >
              {viewMode === 'map' ? 'Show list view' : 'Show map view'}
            </button>
          </div>
        </div>

        {/* Error / Loading / Map & Directory */}
        {error ? (
          <div role="alert" className="p-6 rounded-2xl bg-rose-950/50 border border-rose-400/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="text-sm text-rose-100">{error}</div>
            <button
              type="button"
              onClick={fetchData}
              className="vayu-btn-outline px-4 py-2 text-xs font-medium shrink-0"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_350px] gap-6 items-start">
            {/* Map or Accessible List */}
            <div className="vayu-night-map rounded-2xl overflow-hidden border border-white/15 bg-[#0a2938]">
              {loading ? (
                <Skeleton className="h-[420px] w-full bg-white/10" />
              ) : viewMode === 'map' ? (
                <div className="bg-white">
                  <IndiaMap
                    stations={filtered}
                    selectedStationId={selectedStation?.id}
                    onSelectStation={(id) => setSelectedId(id)}
                  />
                </div>
              ) : (
                <div className="max-h-[420px] overflow-y-auto divide-y divide-white/10 p-2">
                  {filtered.length === 0 ? (
                    <p className="p-6 text-sm text-[#F5F5ED]/70">No stations match &ldquo;{query}&rdquo;.</p>
                  ) : (
                    filtered.map((s) => {
                      const band = getBand(s.aqi ?? null);
                      const isActive = s.id === selectedStation?.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSelectedId(s.id)}
                          className={`w-full text-left px-4 py-3 rounded-xl flex items-center justify-between gap-3 transition-colors ${
                            isActive ? 'bg-[#087C68]/35 text-white' : 'hover:bg-white/5 text-[#F5F5ED]/85'
                          }`}
                        >
                          <div>
                            <div className="text-sm font-medium">{s.name}</div>
                            <div className="text-xs text-[#F5F5ED]/60">
                              {s.city}, {s.state} · {s.measuredAt ? formatDateOnly(s.measuredAt) : 'No date'}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-sm font-semibold tabular-nums">
                              {s.aqi !== null ? `AQI ${s.aqi}` : '—'}
                            </div>
                            <div className="text-[11px] text-[#F5F5ED]/65">{band.label}</div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Right Station Selector & Details Panel */}
            <aside className="rounded-2xl bg-[#0b2a38] border border-white/15 p-5 space-y-5">
              <div>
                <label htmlFor="night-station-search" className="block text-xs uppercase tracking-[0.14em] text-[#F5F5ED]/65 mb-2">
                  Find a city or station
                </label>
                <input
                  id="night-station-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search Mumbai, Delhi, Bengaluru…"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#071F2B] border border-white/20 text-sm text-[#F5F5ED] placeholder-[#F5F5ED]/45 focus:outline-none focus:ring-2 focus:ring-[#FFAB79]"
                />
                {filtered.length > 0 && (
                  <select
                    aria-label="Select monitoring station"
                    value={selectedStation?.id || ''}
                    onChange={(e) => setSelectedId(e.target.value)}
                    className="w-full mt-2 px-3 py-2 rounded-xl bg-[#071F2B] border border-white/15 text-xs text-[#F5F5ED] focus:outline-none focus:ring-2 focus:ring-[#FFAB79]"
                  >
                    {filtered.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.city}, {s.state} ({s.aqi !== null ? `AQI ${s.aqi}` : 'No AQI'})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {selectedStation ? (
                <div className="space-y-4 pt-3 border-t border-white/10">
                  <div>
                    <div className="text-xs text-[#FFAB79] font-medium uppercase tracking-wider">
                      Selected Station
                    </div>
                    <h3 className="text-xl font-semibold text-white mt-0.5">
                      {selectedStation.name}
                    </h3>
                    <p className="text-xs text-[#F5F5ED]/65">
                      {selectedStation.city}, {selectedStation.state}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                      <div className="text-[11px] text-[#F5F5ED]/60">PM-based AQI</div>
                      <div className="text-2xl font-bold tabular-nums text-white mt-0.5">
                        {selectedStation.aqi ?? '—'}
                      </div>
                      <div className="text-[11px] text-[#FFAB79]">{selectedBand.label}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#F5F5ED]/60">PM2.5</span>
                        <span className="tabular-nums font-medium">
                          {selectedStation.latestPm25 !== null ? `${selectedStation.latestPm25} µg/m³` : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-[#F5F5ED]/60">PM10</span>
                        <span className="tabular-nums font-medium">
                          {selectedStation.latestPm10 !== null ? `${selectedStation.latestPm10} µg/m³` : '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-xs text-[#F5F5ED]/65 space-y-1">
                    <div>Observation date: <strong className="text-[#F5F5ED]">{selectedStation.measuredAt ? formatDateOnly(selectedStation.measuredAt) : 'Unavailable'}</strong></div>
                    <div>Source: Historical baseline dataset (2015–2020), not live sensor stream.</div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onReportHere(selectedStation.id)}
                    className="vayu-btn-peach w-full py-2.5 text-sm inline-flex items-center justify-center gap-1.5"
                  >
                    <span>Report near {selectedStation.city}</span>
                    <span aria-hidden="true">↗</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs text-[#F5F5ED]/65">No station data available.</p>
              )}
            </aside>
          </div>
        )}

        {/* Privacy-safe public Community Reports (#community-reports) */}
        <div id="community-reports" className="pt-12 border-t border-white/10 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-[11px] uppercase tracking-[0.2em] text-[#FFAB79] font-medium">
                Community reports
              </div>
              <h3 className="vayu-serif text-3xl sm:text-4xl text-[#F5F5ED] mt-1">
                Recent public observations
              </h3>
            </div>
            <a
              href="#report-flow"
              className="text-sm text-[#FFAB79] hover:underline"
            >
              Submit an observation →
            </a>
          </div>

          {incidents.length === 0 ? (
            <div className="rounded-2xl border border-white/15 bg-white/5 p-8 text-center text-sm text-[#F5F5ED]/70">
              No public reports available right now. Submit an issue below to start a traceable record.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {incidents.slice(0, 6).map((inc) => (
                <Link
                  key={inc.id}
                  href={`/cases/${encodeURIComponent(inc.id)}`}
                  className="rounded-2xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] p-5 flex flex-col gap-2.5 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-[#F5F5ED]/60">
                    <span>{inc.pollutant ?? inc.category}</span>
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-[#F5F5ED] capitalize">
                      {inc.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-[#F5F5ED] line-clamp-2">
                    {inc.title}
                  </div>
                  <div className="mt-auto text-xs text-[#F5F5ED]/60">
                    {inc.areaLabel} · {formatDateTime(inc.createdAt)}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
