'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Incident, PublicIncidentSummary, Reading, StationSummary } from '@/lib/types';
import type { NewsItem } from '@/app/api/news/route';
import { useAuth } from '@/lib/AuthContext';
import { useAssistant } from '@/components/ui/SiteShell';
import { api } from '@/lib/api';
import { formatDateOnly, formatDateTime } from '@/lib/format';
import { safeHttpUrl } from '@/lib/safeUrl';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { StationPanel } from './StationPanel';

const IndiaMap = dynamic(
  () => import('./IndiaMap').then((mod) => ({ default: mod.IndiaMap })),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[340px] sm:h-[390px] w-full rounded-2xl" />,
  }
);

function getStatusPill(status: string): { label: string; cls: string } {
  switch (status) {
    case 'under_review':
      return { label: 'Under review', cls: 'bg-[#FBE6B8] text-[#6B4A08]' };
    case 'action_taken':
      return { label: 'Action taken', cls: 'bg-[#D6E7FA] text-[#1B4A82]' };
    case 'closed':
      return { label: 'Closed', cls: 'bg-[#C8F0DA] text-[#104A2E]' };
    default:
      return { label: 'Open', cls: 'bg-[#E9EFEA] text-[#3B5247]' };
  }
}

function TrendChart({
  readings,
  pollutant,
}: {
  readings: Reading[];
  pollutant: 'PM2.5' | 'PM10';
}) {
  if (readings.length === 0) {
    return (
      <div className="h-[190px] flex items-center justify-center text-xs text-[#5B7066] bg-[#F6F8F5] rounded-2xl border border-[#E4ECE6]">
        No {pollutant} readings available for the selected station and window.
      </div>
    );
  }

  const sorted = [...readings].sort((a, b) => Date.parse(a.measuredAt) - Date.parse(b.measuredAt));
  const limit = pollutant === 'PM10' ? 100 : 60;
  const maxVal = Math.max(limit * 1.2, ...sorted.map((r) => r.value), 10);
  const yMax = Math.ceil(maxVal / 20) * 20;
  const w = 680;
  const h = 180;
  const padL = 38;
  const padR = 14;
  const padT = 12;
  const padB = 26;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const strokeColor = pollutant === 'PM10' ? '#D98245' : '#1B7A54';
  const fillColor = pollutant === 'PM10' ? 'rgba(217,130,69,0.18)' : 'rgba(27,122,84,0.18)';

  const toX = (i: number) => (sorted.length <= 1 ? padL + innerW / 2 : padL + (i / (sorted.length - 1)) * innerW);
  const toY = (v: number) => padT + innerH - (v / yMax) * innerH;
  const line = sorted.map((r, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(r.value).toFixed(1)}`).join(' ');
  const area = `${line} L ${toX(sorted.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${toX(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;
  const yTicks = [0, 0.5, 1].map((t) => Math.round(t * yMax));
  const labelStep = Math.max(1, Math.floor(sorted.length / 5));
  const limitY = toY(limit);

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-[190px]"
      role="img"
      aria-label={`${pollutant} concentration trend chart`}
    >
      {yTicks.map((t) => {
        const y = toY(t);
        return (
          <g key={t}>
            <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#E4ECE6" strokeWidth="1" />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#6F857B">
              {t}
            </text>
          </g>
        );
      })}
      <line x1={padL} y1={limitY} x2={w - padR} y2={limitY} stroke="#B85F24" strokeDasharray="4 4" strokeWidth="1" opacity="0.7" />
      <text x={w - padR} y={Math.max(10, limitY - 4)} textAnchor="end" fontSize="9.5" fill="#B85F24">
        24h limit {limit} µg/m³
      </text>
      <path d={area} fill={fillColor} />
      <path d={line} fill="none" stroke={strokeColor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {sorted.map((r, i) => {
        if (i !== 0 && i !== sorted.length - 1 && i % labelStep !== 0) return null;
        return (
          <text key={`${r.measuredAt}-${i}`} x={toX(i)} y={h - 6} textAnchor="middle" fontSize="10" fill="#6F857B">
            {formatDateOnly(r.measuredAt)}
          </text>
        );
      })}
    </svg>
  );
}

function DashboardViewInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isDemoSession } = useAuth();
  const { openAssistant } = useAssistant();

  const urlStationId = searchParams.get('stationId') || '';
  const urlPollutant = searchParams.get('pollutant') === 'PM10' ? 'PM10' : 'PM2.5';
  const rawDays = Number(searchParams.get('days'));
  const urlDays: 7 | 14 | 30 = rawDays === 7 || rawDays === 30 ? rawDays : 14;

  const [stations, setStations] = useState<StationSummary[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const [invalidStationNotice, setInvalidStationNotice] = useState<string | null>(null);
  const [pollutant, setPollutant] = useState<'PM2.5' | 'PM10'>(urlPollutant);
  const [days, setDays] = useState<7 | 14 | 30>(urlDays);

  const [trendReadings, setTrendReadings] = useState<Reading[]>([]);
  const [myIncidents, setMyIncidents] = useState<Incident[]>([]);
  const [communityIncidents, setCommunityIncidents] = useState<PublicIncidentSummary[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);

  const [loadingStations, setLoadingStations] = useState(true);
  const [stationsError, setStationsError] = useState<string | null>(null);
  const [loadingReadings, setLoadingReadings] = useState(false);

  const storageKey = user ? `vayu:resident-station:${isDemoSession ? 'demo' : 'live'}:${user.id}` : null;

  // 1) Load stations independently so the map renders immediately!
  const fetchStations = () => {
    setLoadingStations(true);
    setStationsError(null);
    fetch('/api/stations')
      .then(async (r) => {
        const json = await r.json().catch(() => null);
        if (!r.ok || !json?.success || !Array.isArray(json.data)) {
          throw new Error(json?.error || (r.status === 503 ? 'Database not connected.' : 'Could not load monitoring stations.'));
        }
        const list = json.data as StationSummary[];
        setStations(list);

        if (list.length > 0) {
          if (urlStationId) {
            if (list.some((s) => s.id === urlStationId)) {
              setSelectedStationId(urlStationId);
              setInvalidStationNotice(null);
            } else {
              const fallback = list.find((s) => s.city.toLowerCase() === 'mumbai') || list[0];
              setSelectedStationId(fallback.id);
              setInvalidStationNotice(`Station "${urlStationId}" was not found; showing ${fallback.name}.`);
            }
          } else {
            let remembered: string | null = null;
            try {
              remembered = storageKey ? localStorage.getItem(storageKey) : null;
            } catch {
              remembered = null;
            }
            const pick =
              (remembered && list.find((s) => s.id === remembered)) ||
              list.find((s) => s.city.toLowerCase() === 'mumbai') ||
              list[0];
            setSelectedStationId(pick.id);
            setInvalidStationNotice(null);
          }
        }
      })
      .catch((err) => {
        setStationsError((err as Error).message || 'Could not load stations.');
      })
      .finally(() => setLoadingStations(false));
  };

  useEffect(() => {
    fetchStations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isDemoSession]);

  // Sync when URL stationId/pollutant/days changes (Back/Forward)
  useEffect(() => {
    if (urlStationId && stations.length > 0 && stations.some((s) => s.id === urlStationId) && urlStationId !== selectedStationId) {
      setSelectedStationId(urlStationId);
      setInvalidStationNotice(null);
    }
    setPollutant(urlPollutant);
    setDays(urlDays);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlStationId, urlPollutant, urlDays]);

  // 2) Load personal reports, community preview, and bulletins independently (never blocks map!)
  useEffect(() => {
    let active = true;
    if (user) {
      api<Incident[]>('/api/me/incidents')
        .then((mine) => {
          if (active) setMyIncidents(mine || []);
        })
        .catch(() => null);
    } else {
      setMyIncidents([]);
    }
    fetch('/api/incidents')
      .then((r) => r.json())
      .then((j) => {
        if (active && j?.success && Array.isArray(j.data)) setCommunityIncidents(j.data);
      })
      .catch(() => null);
    fetch('/api/news')
      .then((r) => r.json())
      .then((j) => {
        if (active && j?.success && Array.isArray(j.data)) setNews(j.data);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [user?.id, isDemoSession]);

  // 3) Load station trend readings for active selection
  useEffect(() => {
    if (!selectedStationId) return;
    const ctrl = new AbortController();
    setLoadingReadings(true);
    fetch(
      `/api/stations/${encodeURIComponent(selectedStationId)}/readings?pollutant=${encodeURIComponent(pollutant)}&days=${days}`,
      { signal: ctrl.signal }
    )
      .then((r) => r.json())
      .then((j) => {
        setTrendReadings(j?.success && Array.isArray(j.data) ? j.data : []);
      })
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') setTrendReadings([]);
      })
      .finally(() => setLoadingReadings(false));
    return () => ctrl.abort();
  }, [selectedStationId, pollutant, days]);

  const updateUrl = (nextStationId: string, nextPollutant: 'PM2.5' | 'PM10', nextDays: 7 | 14 | 30) => {
    const sp = new URLSearchParams();
    if (nextStationId) sp.set('stationId', nextStationId);
    if (nextPollutant !== 'PM2.5') sp.set('pollutant', nextPollutant);
    if (nextDays !== 14) sp.set('days', String(nextDays));
    const qs = sp.toString();
    router.replace(qs ? `/overview?${qs}` : '/overview', { scroll: false });
  };

  const handleSelectStation = (id: string) => {
    setSelectedStationId(id);
    setInvalidStationNotice(null);
    try {
      if (storageKey) localStorage.setItem(storageKey, id);
    } catch {
      // ignore storage quota errors
    }
    updateUrl(id, pollutant, days);
  };

  const activeStation = useMemo(
    () => stations.find((s) => s.id === selectedStationId) || stations[0] || null,
    [stations, selectedStationId]
  );

  const analyticsHref = activeStation
    ? `/analytics?stationId=${encodeURIComponent(activeStation.id)}&pollutant=${encodeURIComponent(pollutant)}&days=${days}`
    : '/analytics';

  const activeCount = myIncidents.filter((i) => i.status !== 'closed').length;
  const closedCount = myIncidents.filter((i) => i.status === 'closed').length;

  return (
    <div className="space-y-4">
      {/* 1. Compact Header */}
      <section className="rounded-xl bg-[#103C32] text-white px-5 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#C6E2D6]">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white mr-1">
                Overview
              </h1>
              <span aria-hidden="true" className="opacity-40">|</span>
              <span className="text-xs">
                {activeStation?.source || (isDemoSession ? 'Synthetic demo dataset (not live)' : 'Historical baseline (2015–2020)')}
                {activeStation?.measuredAt ? ` · Latest ${formatDateOnly(activeStation.measuredAt)}` : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="overview-station-select" className="text-xs font-medium text-[#B0EFD1]">
                Station
              </label>
              <select
                id="overview-station-select"
                value={selectedStationId}
                onChange={(e) => handleSelectStation(e.target.value)}
                disabled={loadingStations || stations.length === 0}
                className="bg-[#175244] hover:bg-[#1E6352] border border-white/25 rounded-lg px-3 py-1.5 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#B0EFD1] cursor-pointer max-w-full"
              >
                {stations.map((s) => (
                  <option key={s.id} value={s.id} className="bg-white text-[#103C32]">
                    {s.name} · {s.city}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Link
            href={activeStation ? `/report?stationId=${encodeURIComponent(activeStation.id)}` : '/report'}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-[#FFB67D] hover:bg-[#ffa863] text-[#103C32] text-xs sm:text-sm font-semibold shadow-sm transition shrink-0 self-start sm:self-center"
          >
            <span aria-hidden="true">+</span>
            <span>Report pollution</span>
          </Link>
        </div>
      </section>

      {invalidStationNotice && (
        <div role="status" className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2 text-xs text-amber-900 flex items-center justify-between gap-2">
          <span>{invalidStationNotice}</span>
          <button
            type="button"
            onClick={() => setInvalidStationNotice(null)}
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 2. FIRST SUBSTANTIVE ROW: Real Leaflet Map (~2/3) + Station Panel (~1/3) */}
      <section
        id="air-map"
        aria-label="Interactive air quality map and selected station"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch scroll-mt-4"
      >
        <div className="lg:col-span-8 min-w-0 h-full">
          {stationsError ? (
            <ErrorBanner message={stationsError} onRetry={fetchStations} />
          ) : loadingStations ? (
            <Skeleton className="h-[380px] sm:h-[420px] lg:h-full lg:min-h-[420px] w-full rounded-2xl" />
          ) : (
            <IndiaMap
              stations={stations}
              selectedStationId={selectedStationId}
              onSelectStation={handleSelectStation}
              newsItems={news}
              heightClassName="h-[380px] sm:h-[420px] lg:h-full lg:min-h-[420px]"
            />
          )}
        </div>
        <div className="lg:col-span-4 min-w-0">
          {loadingStations ? (
            <Skeleton className="h-[340px] sm:h-[390px] w-full rounded-2xl" />
          ) : (
            <StationPanel
              station={activeStation}
              showChart={false}
              analyticsHref={analyticsHref}
            />
          )}
        </div>
      </section>

      {/* 3. Recent Personal Reports */}
      <section className="rounded-xl bg-white p-5 border border-[#DCE7DF] shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-[17px] font-semibold text-[#103C32]">My recent reports</h2>
            <p className="text-xs text-[#4A5F55]">
              {activeCount} active · {closedCount} closed
            </p>
          </div>
          <Link href="/cases" className="text-xs font-semibold text-[#087C68] hover:underline">
            View all my reports →
          </Link>
        </div>

        {myIncidents.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#5B7066] bg-[#F7FAF8] rounded-xl border border-[#E6EEE8]">
            No reports submitted under your account yet.{' '}
            <Link href="/report" className="font-semibold text-[#087C68] underline">
              Report pollution
            </Link>{' '}
            to track your first case.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs text-[#4A5F55] border-b border-[#E9EFEA]">
                  <th className="pb-2 font-medium">Report</th>
                  <th className="pb-2 font-medium hidden sm:table-cell">Location</th>
                  <th className="pb-2 font-medium hidden md:table-cell">Last updated</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 w-6" aria-hidden="true" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F4F1]">
                {myIncidents.slice(0, 5).map((inc) => {
                  const pill = getStatusPill(inc.status);
                  return (
                    <tr key={inc.id} className="hover:bg-[#F7FAF8] transition-colors">
                      <td className="py-2.5 pr-3 font-medium text-[#103C32] max-w-[260px] truncate">
                        <Link href={`/cases/${encodeURIComponent(inc.id)}`} className="hover:underline">
                          {inc.title}
                        </Link>
                        <div className="text-xs font-normal text-[#4A5F55] sm:hidden">
                          {inc.locationName} · {formatDateOnly(inc.updatedAt || inc.createdAt)}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-[#4F665B] hidden sm:table-cell">
                        {inc.locationName}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-[#4F665B] hidden md:table-cell tabular-nums">
                        {formatDateTime(inc.updatedAt || inc.createdAt)}
                      </td>
                      <td className="py-2.5 pr-2">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${pill.cls}`}>
                          {pill.label}
                        </span>
                      </td>
                      <td className="py-2.5 text-right text-[#4A5F55]">
                        <Link href={`/cases/${encodeURIComponent(inc.id)}`} aria-label={`Open ${inc.title}`}>
                          ›
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. Compact Trend Chart + Community/Bulletins + Assistant */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <section
          id="pollution-trends"
          className="xl:col-span-7 rounded-xl bg-white p-5 border border-[#DCE7DF] shadow-xs space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#103C32]">
                {activeStation ? `${activeStation.name} trend` : 'Station trend'}
              </h2>
              <p className="text-xs text-[#4A5F55]">
                {pollutant} concentration (µg/m³) · Last {days} days of available readings
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full bg-[#F3F7F4] p-0.5 border border-[#DCE7DF]" role="group" aria-label="Select pollutant">
                {(['PM2.5', 'PM10'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={pollutant === m}
                    onClick={() => {
                      setPollutant(m);
                      updateUrl(selectedStationId, m, days);
                    }}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                      pollutant === m ? 'bg-[#103C32] text-white' : 'text-[#4F665B] hover:text-[#103C32]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <label htmlFor="overview-trend-days" className="sr-only">
                Trend window
              </label>
              <select
                id="overview-trend-days"
                value={days}
                onChange={(e) => {
                  const next = Number(e.target.value) as 7 | 14 | 30;
                  setDays(next);
                  updateUrl(selectedStationId, pollutant, next);
                }}
                className="px-2.5 py-1 rounded-full border border-[#DDE7DF] bg-[#F6F8F5] text-xs font-medium text-[#103C32]"
              >
                <option value={7}>7 days</option>
                <option value={14}>14 days</option>
                <option value={30}>30 days</option>
              </select>
            </div>
          </div>

          {loadingReadings ? (
            <Skeleton className="h-[190px] w-full rounded-2xl" />
          ) : (
            <TrendChart readings={trendReadings} pollutant={pollutant} />
          )}

          <div className="flex justify-end">
            <Link href={analyticsHref} className="text-xs font-semibold text-[#087C68] hover:underline">
              Open detailed Analytics →
            </Link>
          </div>
        </section>

        <div className="xl:col-span-5 grid grid-cols-1 gap-4">
          {/* Community & Bulletins Preview */}
          <section className="rounded-xl bg-white p-5 border border-[#DCE7DF] shadow-xs grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#103C32]">Community</h2>
                <Link href="/updates?tab=community" className="text-xs font-semibold text-[#087C68] hover:underline">
                  View all →
                </Link>
              </div>
              {communityIncidents.length === 0 ? (
                <p className="text-xs text-[#4A5F55]">No public summaries yet.</p>
              ) : (
                communityIncidents.slice(0, 2).map((c) => (
                  <Link
                    key={c.id}
                    href={`/cases/${encodeURIComponent(c.id)}`}
                    className="block p-2.5 rounded-xl bg-[#F7FAF8] hover:bg-[#ECF5F0] transition"
                  >
                    <div className="text-xs font-semibold text-[#103C32] line-clamp-1">{c.title}</div>
                    <div className="text-xs text-[#4A5F55] mt-0.5">{c.areaLabel} · {formatDateOnly(c.createdAt)}</div>
                  </Link>
                ))
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#103C32]">Bulletins</h2>
                <Link href="/updates?tab=bulletins" className="text-xs font-semibold text-[#087C68] hover:underline">
                  View all →
                </Link>
              </div>
              {news.length === 0 ? (
                <p className="text-xs text-[#4A5F55]">No PIB bulletins available right now.</p>
              ) : (
                news.slice(0, 2).map((n) => {
                  const href = safeHttpUrl(n.url);
                  if (!href) {
                    return (
                      <div key={n.id} className="block p-2.5 rounded-lg bg-[#F7FAF8]">
                        <div className="text-xs font-semibold text-[#103C32] line-clamp-1">{n.title}</div>
                        <div className="text-xs text-[#4A5F55] mt-0.5">{n.source} · {formatDateOnly(n.publishedAt)}</div>
                      </div>
                    );
                  }
                  return (
                    <a
                      key={n.id}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block p-2.5 rounded-lg bg-[#F7FAF8] hover:bg-[#ECF5F0] transition"
                    >
                      <div className="text-xs font-semibold text-[#103C32] line-clamp-1">{n.title}</div>
                      <div className="text-xs text-[#4A5F55] mt-0.5">{n.source} · {formatDateOnly(n.publishedAt)}</div>
                    </a>
                  );
                })
              )}
            </div>
          </section>

          {/* Vayu Assistant Entry Card (uses shared openAssistant action) */}
          <section className="rounded-xl bg-[#C9F0DD] p-4 border border-[#B0E4CC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#103C32]">Vayu Assistant</h2>
              <p className="text-xs text-[#2B5A48] mt-0.5">
                Ask about PM2.5, CPCB limits, or your reports.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAssistant('What does PM2.5 mean?')}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#103C32] shadow-xs hover:bg-[#F8FCFA] transition shrink-0"
            >
              <span>Ask “What does PM2.5 mean?”</span>
              <span aria-hidden="true">→</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}

export function DashboardView() {
  return (
    <Suspense fallback={<Skeleton className="h-[420px] w-full rounded-2xl" />}>
      <DashboardViewInner />
    </Suspense>
  );
}
