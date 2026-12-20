'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import type { Incident, PublicIncidentSummary, Reading, StationSummary } from '@/lib/types';
import type { NewsItem } from '@/app/api/news/route';
import { useAuth } from '@/lib/AuthContext';
import { api } from '@/lib/api';
import { formatDateOnly, formatDateTime } from '@/lib/format';
import { Skeleton } from '@/components/ui/Skeleton';

// Lazy-load the heavy Leaflet map only when the user opens it
const IndiaMap = dynamic(
  () => import('./IndiaMap').then((mod) => ({ default: mod.IndiaMap })),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[360px] w-full rounded-2xl" />,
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

function MiniBars({ values, color }: { values: number[]; color: string }) {
  const safe = values.length > 0 ? values.slice(-8) : [18, 28, 34, 42, 30, 38, 26, 32];
  const max = Math.max(...safe, 1);
  return (
    <div className="flex items-end gap-[3px] h-10" aria-hidden="true">
      {safe.map((v, i) => (
        <span
          key={i}
          className="w-[5px] rounded-full transition-all"
          style={{
            height: `${Math.max(18, Math.round((v / max) * 100))}%`,
            backgroundColor: color,
            opacity: i >= safe.length - 3 ? 1 : 0.45,
          }}
        />
      ))}
    </div>
  );
}

function TrendChart({
  pm25,
  pm10,
}: {
  pm25: Reading[];
  pm10: Reading[];
}) {
  if (pm25.length === 0 && pm10.length === 0) {
    return (
      <div className="h-[200px] flex items-center justify-center text-sm text-[#5B7066] bg-[#F6F8F5] rounded-2xl border border-[#E4ECE6]">
        No readings available for the selected window.
      </div>
    );
  }

  const allDates = Array.from(
    new Set([...pm25, ...pm10].map((r) => r.measuredAt.slice(0, 10)))
  ).sort();

  const pm25Map = new Map(pm25.map((r) => [r.measuredAt.slice(0, 10), r.value]));
  const pm10Map = new Map(pm10.map((r) => [r.measuredAt.slice(0, 10), r.value]));

  const maxVal = Math.max(
    120,
    ...pm25.map((r) => r.value),
    ...pm10.map((r) => r.value)
  );
  const yMax = Math.ceil(maxVal / 30) * 30;
  const w = 680;
  const h = 190;
  const padL = 36;
  const padR = 14;
  const padT = 12;
  const padB = 26;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const toX = (i: number) =>
    allDates.length <= 1 ? padL + innerW / 2 : padL + (i / (allDates.length - 1)) * innerW;
  const toY = (v: number) => padT + innerH - (v / yMax) * innerH;

  const buildPath = (map: Map<string, number>) => {
    const pts: { x: number; y: number }[] = [];
    allDates.forEach((d, i) => {
      const val = map.get(d);
      if (val !== undefined) pts.push({ x: toX(i), y: toY(val) });
    });
    if (pts.length === 0) return { line: '', area: '', last: null as { x: number; y: number } | null };
    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;
    return { line, area, last: pts[pts.length - 1] };
  };

  const p25 = buildPath(pm25Map);
  const p10 = buildPath(pm10Map);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(t * yMax));
  const labelStep = Math.max(1, Math.floor(allDates.length / 6));

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-[210px]"
      role="img"
      aria-label="PM2.5 and PM10 concentration trend chart"
    >
      <defs>
        <linearGradient id="pm25Fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1B7A54" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#1B7A54" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id="pm10Fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#D98245" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#D98245" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {yTicks.map((t) => {
        const y = toY(t);
        return (
          <g key={t}>
            <line
              x1={padL}
              y1={y}
              x2={w - padR}
              y2={y}
              stroke="#E4ECE6"
              strokeWidth="1"
            />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#6F857B">
              {t}
            </text>
          </g>
        );
      })}

      {p10.area && <path d={p10.area} fill="url(#pm10Fill)" />}
      {p25.area && <path d={p25.area} fill="url(#pm25Fill)" />}
      {p10.line && <path d={p10.line} fill="none" stroke="#D98245" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
      {p25.line && <path d={p25.line} fill="none" stroke="#1B7A54" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}

      {p10.last && <circle cx={p10.last.x} cy={p10.last.y} r="4" fill="#D98245" stroke="#fff" strokeWidth="1.5" />}
      {p25.last && <circle cx={p25.last.x} cy={p25.last.y} r="4" fill="#1B7A54" stroke="#fff" strokeWidth="1.5" />}

      {allDates.map((d, i) => {
        if (i !== 0 && i !== allDates.length - 1 && i % labelStep !== 0) return null;
        return (
          <text key={d} x={toX(i)} y={h - 6} textAnchor="middle" fontSize="10" fill="#6F857B">
            {formatDateOnly(d)}
          </text>
        );
      })}
    </svg>
  );
}

export function DashboardView() {
  const { user, role, isDemoSession, loading: authLoading } = useAuth();
  const isOfficerOrAdmin = Boolean(user) && !authLoading && (role === 'officer' || role === 'admin');

  const [stations, setStations] = useState<StationSummary[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const [pm25Readings, setPm25Readings] = useState<Reading[]>([]);
  const [pm10Readings, setPm10Readings] = useState<Reading[]>([]);
  const [myIncidents, setMyIncidents] = useState<Incident[]>([]);
  const [communityIncidents, setCommunityIncidents] = useState<PublicIncidentSummary[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [updateTab, setUpdateTab] = useState<'reports' | 'community' | 'bulletins'>('reports');
  const [showFullMap, setShowFullMap] = useState(false);
  const [selectedDayIdx, setSelectedDayIdx] = useState(3);
  const [weekOffset, setWeekOffset] = useState(0);
  const [loadingStations, setLoadingStations] = useState(true);
  const [loadingReadings, setLoadingReadings] = useState(false);

  // Initial load: stations, public community summary, bulletins, and authenticated personal reports
  useEffect(() => {
    let active = true;
    const personalPromise =
      user && !isDemoSession
        ? api<Incident[]>('/api/me/incidents').catch(() => [])
        : Promise.resolve<Incident[]>([]);

    Promise.all([
      fetch('/api/stations').then((r) => r.json()).catch(() => null),
      fetch('/api/incidents').then((r) => r.json()).catch(() => null),
      fetch('/api/news').then((r) => r.json()).catch(() => null),
      personalPromise,
    ]).then(([stnJson, commJson, newsJson, mine]) => {
      if (!active) return;
      if (stnJson?.success && Array.isArray(stnJson.data) && stnJson.data.length > 0) {
        setStations(stnJson.data);
        const preferred =
          stnJson.data.find((s: StationSummary) => s.city.toLowerCase() === 'mumbai') ||
          stnJson.data[0];
        setSelectedStationId(preferred.id);
      }
      if (commJson?.success && Array.isArray(commJson.data)) {
        setCommunityIncidents(commJson.data);
      }
      if (newsJson?.success && Array.isArray(newsJson.data)) {
        setNews(newsJson.data);
      }
      setMyIncidents(mine);
      setLoadingStations(false);
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Load PM2.5 + PM10 readings whenever station or window changes
  useEffect(() => {
    if (!selectedStationId) return;
    let active = true;
    setLoadingReadings(true);
    Promise.all([
      fetch(`/api/stations/${encodeURIComponent(selectedStationId)}/readings?pollutant=PM2.5&days=${days}`)
        .then((r) => r.json())
        .catch(() => null),
      fetch(`/api/stations/${encodeURIComponent(selectedStationId)}/readings?pollutant=PM10&days=${days}`)
        .then((r) => r.json())
        .catch(() => null),
    ]).then(([r25, r10]) => {
      if (!active) return;
      setPm25Readings(r25?.success && Array.isArray(r25.data) ? r25.data : []);
      setPm10Readings(r10?.success && Array.isArray(r10.data) ? r10.data : []);
      setLoadingReadings(false);
    });
    return () => {
      active = false;
    };
  }, [selectedStationId, days]);

  const activeStation = useMemo(
    () => stations.find((s) => s.id === selectedStationId) || stations[0] || null,
    [stations, selectedStationId]
  );

  // Build week strip anchored strictly to real latest reading timestamp (no hardcoded 2019 fallback)
  const weekDays = useMemo(() => {
    const anchorStr = activeStation?.measuredAt;
    if (!anchorStr) return [];
    const anchor = new Date(anchorStr);
    if (Number.isNaN(anchor.getTime())) return [];
    anchor.setUTCDate(anchor.getUTCDate() - 3 + weekOffset * 7);
    const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(anchor);
      d.setUTCDate(anchor.getUTCDate() + i);
      return {
        label: labels[d.getUTCDay()],
        day: d.getUTCDate(),
        monthYear: d.toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
      };
    });
  }, [activeStation, weekOffset]);

  const activeCount = myIncidents.filter((i) => i.status !== 'closed').length;
  const closedCount = myIncidents.filter((i) => i.status === 'closed').length;
  const closedPct = myIncidents.length > 0 ? Math.round((closedCount / myIncidents.length) * 100) : 0;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_336px] gap-5 items-start">
      {/* CENTER WORKSPACE */}
      <div className="space-y-5 min-w-0">
        {/* Location Hero Banner */}
        <section className="relative overflow-hidden rounded-[24px] bg-[#103C32] text-white px-6 py-6 sm:px-7 sm:py-7 shadow-sm">
          {/* Decorative lightweight skyline SVG */}
          <svg
            className="hidden sm:block absolute right-0 bottom-0 h-full w-[48%] pointer-events-none opacity-80"
            viewBox="0 0 420 180"
            preserveAspectRatio="xMaxYMax slice"
            aria-hidden="true"
          >
            <circle cx="325" cy="68" r="24" fill="#F9C598" opacity="0.92" />
            <path d="M0 155 Q110 130 220 150 T420 138 L420 180 L0 180 Z" fill="#175244" />
            <path d="M120 180 L195 62 L270 180" fill="none" stroke="#8CC3B0" strokeWidth="2.5" opacity="0.65" />
            <path d="M195 62 L145 180 M195 62 L165 180 M195 62 L225 180 M195 62 L245 180" stroke="#8CC3B0" strokeWidth="1" opacity="0.4" />
            <rect x="290" y="102" width="18" height="78" fill="#1C5E4E" />
            <rect x="314" y="88" width="22" height="92" fill="#1C5E4E" />
            <rect x="342" y="110" width="16" height="70" fill="#1C5E4E" />
            <rect x="364" y="96" width="26" height="84" fill="#175244" />
            <rect x="396" y="118" width="20" height="62" fill="#1C5E4E" />
            <path d="M0 162 Q120 146 250 164 T420 158 L420 180 L0 180 Z" fill="#0C2E26" />
          </svg>

          <div className="relative z-10 max-w-md space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#C6E2D6]">
              <label htmlFor="dashboard-station-select" className="sr-only">
                Select monitoring location
              </label>
              <select
                id="dashboard-station-select"
                value={selectedStationId}
                onChange={(e) => setSelectedStationId(e.target.value)}
                disabled={loadingStations || stations.length === 0}
                className="bg-white/10 hover:bg-white/15 border border-white/15 rounded-full px-3 py-1 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#B0EFD1] cursor-pointer"
              >
                {stations.map((s) => (
                  <option key={s.id} value={s.id} className="text-[#103C32]">
                    {s.city}, {s.state}
                  </option>
                ))}
              </select>
              <span aria-hidden="true" className="opacity-50">|</span>
              <span>Historical baseline (2015–2020)</span>
            </div>

            <h1 className="text-[28px] sm:text-[32px] font-semibold leading-tight tracking-tight text-white">
              Air quality in{' '}
              <span className="font-serif italic font-normal text-[#E9F7EF]">
                {activeStation?.city || 'India'}
              </span>
            </h1>

            <Link
              href={selectedStationId ? `/report?stationId=${encodeURIComponent(selectedStationId)}` : '/report'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#FFB67D] hover:bg-[#ffa863] text-[#103C32] text-sm font-semibold shadow-sm transition-colors"
            >
              <span aria-hidden="true">+</span>
              <span>Report pollution</span>
            </Link>
          </div>
        </section>

        {/* 3 Metric Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Air quality summary metrics">
          {/* PM2.5 */}
          <div className="rounded-[22px] bg-white p-5 border border-[#E3EBE5] shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#103C32]">
                <span className="w-7 h-7 rounded-xl bg-[#DDF5E8] text-[#14553D] flex items-center justify-center text-xs" aria-hidden="true">
                  ●
                </span>
                <span>PM2.5</span>
              </div>
              <Link
                href="#pollution-trends"
                aria-label="View PM2.5 trend"
                className="w-7 h-7 rounded-full border border-[#DDE7DF] flex items-center justify-center text-xs text-[#3D574C] hover:bg-[#F3F7F4]"
              >
                ↗
              </Link>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="text-[28px] font-bold tracking-tight tabular-nums text-[#103C32] leading-none">
                  {activeStation?.latestPm25 !== null && activeStation?.latestPm25 !== undefined
                    ? activeStation.latestPm25.toFixed(1)
                    : '—'}
                  <span className="text-xs font-normal text-[#6B8076] ml-1">µg/m³</span>
                </div>
                <div className="text-xs text-[#6B8076] mt-2">
                  Fine particles · {activeStation?.pm25MeasuredAt ? formatDateOnly(activeStation.pm25MeasuredAt) : activeStation?.measuredAt ? formatDateOnly(activeStation.measuredAt) : 'N/A'}
                </div>
              </div>
              <MiniBars values={pm25Readings.map((r) => r.value)} color="#1B7A54" />
            </div>
          </div>

          {/* PM10 */}
          <div className="rounded-[22px] bg-white p-5 border border-[#E3EBE5] shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#103C32]">
                <span className="w-7 h-7 rounded-xl bg-[#FDEBD8] text-[#B85F24] flex items-center justify-center text-xs" aria-hidden="true">
                  ●
                </span>
                <span>PM10</span>
              </div>
              <Link
                href="#pollution-trends"
                aria-label="View PM10 trend"
                className="w-7 h-7 rounded-full border border-[#DDE7DF] flex items-center justify-center text-xs text-[#3D574C] hover:bg-[#F3F7F4]"
              >
                ↗
              </Link>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="text-[28px] font-bold tracking-tight tabular-nums text-[#103C32] leading-none">
                  {activeStation?.latestPm10 !== null && activeStation?.latestPm10 !== undefined
                    ? activeStation.latestPm10.toFixed(1)
                    : '—'}
                  <span className="text-xs font-normal text-[#6B8076] ml-1">µg/m³</span>
                </div>
                <div className="text-xs text-[#6B8076] mt-2">
                  Coarse &amp; fine · {activeStation?.pm10MeasuredAt ? formatDateOnly(activeStation.pm10MeasuredAt) : activeStation?.measuredAt ? formatDateOnly(activeStation.measuredAt) : 'N/A'}
                </div>
              </div>
              <MiniBars values={pm10Readings.map((r) => r.value)} color="#D98245" />
            </div>
          </div>

          {/* My reports / Case queue */}
          <div className="rounded-[22px] bg-white p-5 border border-[#E3EBE5] shadow-xs flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#103C32]">
                <span className="w-7 h-7 rounded-xl bg-[#E1ECFA] text-[#1D4ED8] flex items-center justify-center text-xs" aria-hidden="true">
                  ≡
                </span>
                <span>{isOfficerOrAdmin ? 'Case queue' : 'My reports'}</span>
              </div>
              <Link
                href="/cases"
                aria-label="View all reports"
                className="w-7 h-7 rounded-full border border-[#DDE7DF] flex items-center justify-center text-xs text-[#3D574C] hover:bg-[#F3F7F4]"
              >
                ↗
              </Link>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="text-[28px] font-bold tracking-tight tabular-nums text-[#103C32] leading-none">
                  {myIncidents.length}
                </div>
                <div className="text-xs text-[#6B8076] mt-2">
                  {activeCount} active · {closedCount} closed
                </div>
              </div>
              {/* Progress ring */}
              <svg className="w-11 h-11 -rotate-90 shrink-0" viewBox="0 0 36 36" aria-hidden="true">
                <circle cx="18" cy="18" r="14" fill="none" stroke="#E4ECE6" strokeWidth="4" />
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="#1B7A54"
                  strokeWidth="4"
                  strokeDasharray={`${Math.max(12, closedPct)} 100`}
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
        </section>

        {/* Pollution trends chart card */}
        <section
          id="pollution-trends"
          className="rounded-[22px] bg-white p-5 sm:p-6 border border-[#E3EBE5] shadow-xs space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[18px] font-semibold text-[#103C32]">Pollution trends</h2>
              <div className="flex items-center gap-4 text-xs text-[#5B7066] mt-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#1B7A54]" aria-hidden="true" />
                  PM2.5
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#D98245]" aria-hidden="true" />
                  PM10
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1">
              <label htmlFor="trend-days" className="sr-only">
                Select trend window
              </label>
              <select
                id="trend-days"
                value={days}
                onChange={(e) => setDays(Number(e.target.value) as 7 | 14 | 30)}
                className="px-3 py-1.5 rounded-full border border-[#DDE7DF] bg-[#F6F8F5] text-xs font-medium text-[#103C32] focus:outline-none focus:ring-2 focus:ring-[#14553D]"
              >
                <option value={7}>Last 7 days</option>
                <option value={14}>Last 14 days</option>
                <option value={30}>Last 30 days</option>
              </select>
              <span className="text-[11px] text-[#6B8076]">Concentration (µg/m³)</span>
            </div>
          </div>

          {loadingReadings ? (
            <Skeleton className="h-[210px] w-full rounded-2xl" />
          ) : (
            <TrendChart pm25={pm25Readings} pm10={pm10Readings} />
          )}
        </section>

        {/* Expandable Interactive Air Quality Map */}
        {showFullMap && (
          <section id="air-map" className="rounded-[22px] bg-white p-5 border border-[#E3EBE5] shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#103C32]">Interactive Air Quality Map</h2>
              <button
                type="button"
                onClick={() => setShowFullMap(false)}
                className="text-xs font-medium text-[#14553D] hover:underline"
              >
                Hide map
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden border border-[#DDE7DF]">
              <IndiaMap
                stations={stations}
                selectedStationId={selectedStationId}
                onSelectStation={(id) => setSelectedStationId(id)}
              />
            </div>
          </section>
        )}

        {/* My recent reports / Recent cases */}
        <section className="rounded-[22px] bg-white p-5 sm:p-6 border border-[#E3EBE5] shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[18px] font-semibold text-[#103C32]">
              {isOfficerOrAdmin ? 'Recent cases' : 'My recent reports'}
            </h2>
            <Link href="/cases" className="text-xs font-semibold text-[#14553D] hover:underline">
              View all →
            </Link>
          </div>

          {myIncidents.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#5B7066]">
              No reports submitted under your account yet.{' '}
              <Link href="/report" className="font-semibold text-[#14553D] underline">
                Report an issue
              </Link>{' '}
              to create one.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-xs text-[#6B8076] border-b border-[#E9EFEA]">
                    <th className="pb-2.5 font-medium">Report</th>
                    <th className="pb-2.5 font-medium hidden sm:table-cell">Location</th>
                    <th className="pb-2.5 font-medium hidden md:table-cell">Submitted</th>
                    <th className="pb-2.5 font-medium">Status</th>
                    <th className="pb-2.5 w-6" aria-hidden="true" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F4F1]">
                  {myIncidents.slice(0, 5).map((inc) => {
                    const pill = getStatusPill(inc.status);
                    return (
                      <tr key={inc.id} className="hover:bg-[#F7FAF8] transition-colors">
                        <td className="py-3 pr-3 font-medium text-[#103C32] max-w-[240px] truncate">
                          <Link href={`/cases/${encodeURIComponent(inc.id)}`} className="hover:underline">
                            {inc.title}
                          </Link>
                          <div className="text-xs font-normal text-[#6B8076] sm:hidden">
                            {inc.locationName} · {formatDateOnly(inc.createdAt)}
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-[#4F665B] hidden sm:table-cell">
                          {inc.locationName}
                        </td>
                        <td className="py-3 pr-3 text-[#4F665B] hidden md:table-cell tabular-nums">
                          {formatDateOnly(inc.createdAt)}
                        </td>
                        <td className="py-3 pr-2">
                          <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${pill.cls}`}>
                            {pill.label}
                          </span>
                        </td>
                        <td className="py-3 text-right text-[#6B8076]">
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
      </div>

      {/* RIGHT ACTIVITY COLUMN */}
      <aside className="space-y-5 w-full">
        {/* Compact Week Selector */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[17px] font-semibold text-[#103C32]">
              {weekDays[3]?.monthYear || 'No dated readings'}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous week"
                onClick={() => setWeekOffset((w) => w - 1)}
                className="w-7 h-7 rounded-full bg-white border border-[#DDE7DF] text-[#103C32] flex items-center justify-center hover:bg-[#F3F7F4]"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Next week"
                onClick={() => setWeekOffset((w) => w + 1)}
                className="w-7 h-7 rounded-full bg-white border border-[#DDE7DF] text-[#103C32] flex items-center justify-center hover:bg-[#F3F7F4]"
              >
                ›
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {weekDays.map((d, idx) => {
              const selected = idx === selectedDayIdx;
              return (
                <button
                  key={`${d.label}-${d.day}`}
                  type="button"
                  onClick={() => setSelectedDayIdx(idx)}
                  aria-pressed={selected}
                  className={`py-2.5 rounded-full flex flex-col items-center gap-1 transition-colors ${
                    selected
                      ? 'bg-[#103C32] text-white shadow-xs'
                      : 'text-[#4F665B] hover:bg-white/70'
                  }`}
                >
                  <span className="text-[11px] opacity-80">{d.label}</span>
                  <span className="text-sm font-semibold tabular-nums">{d.day}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Map Preview Card */}
        <section id="air-map" className="relative overflow-hidden rounded-[22px] border border-[#DDE7DF] bg-[#DCEEE5] h-[168px] shadow-xs">
          {/* Subtle grid map preview */}
          <svg className="absolute inset-0 w-full h-full opacity-55" viewBox="0 0 320 168" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 40 L320 90 M0 110 L320 50 M70 0 L120 168 M210 0 L180 168 M270 0 L300 168" stroke="#FFFFFF" strokeWidth="4" />
            <circle cx="108" cy="68" r="7" fill="#103C32" stroke="#FFFFFF" strokeWidth="2.5" />
            <circle cx="205" cy="48" r="5" fill="#1B7A54" stroke="#FFFFFF" strokeWidth="2" opacity="0.8" />
            <circle cx="58" cy="36" r="5" fill="#1B7A54" stroke="#FFFFFF" strokeWidth="2" opacity="0.7" />
          </svg>
          <div className="relative z-10 h-full p-3 flex flex-col justify-end">
            <button
              type="button"
              onClick={() => setShowFullMap((v) => !v)}
              className="w-full rounded-2xl bg-white px-4 py-3 flex items-center justify-between shadow-sm hover:bg-[#F7FAF8] transition-colors text-left"
            >
              <div>
                <div className="text-sm font-semibold text-[#103C32]">
                  {showFullMap ? 'Hide the air map' : 'Explore the air map'}
                </div>
                <div className="text-xs text-[#6B8076]">
                  {stations.length || 26} locations across India
                </div>
              </div>
              <span className="w-9 h-9 rounded-full bg-[#103C32] text-white flex items-center justify-center shrink-0">
                ↗
              </span>
            </button>
          </div>
        </section>

        {/* Updates Card */}
        <section id="updates-community" className="rounded-[22px] bg-white p-5 border border-[#E3EBE5] shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold text-[#103C32]">Updates</h2>
            <Link href="/cases" className="text-xs font-semibold text-[#14553D] hover:underline">
              View all →
            </Link>
          </div>

          <div className="flex items-center gap-4 border-b border-[#E9EFEA] text-xs font-medium">
            {(['reports', 'community', 'bulletins'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setUpdateTab(tab)}
                className={`pb-2.5 border-b-2 transition-colors capitalize ${
                  updateTab === tab
                    ? 'border-[#103C32] text-[#103C32] font-semibold'
                    : 'border-transparent text-[#6B8076] hover:text-[#103C32]'
                }`}
              >
                {tab === 'reports' ? (isOfficerOrAdmin ? 'Queue' : 'My reports') : tab}
              </button>
            ))}
          </div>

          <div id="updates-bulletins" className="space-y-3.5">
            {updateTab === 'bulletins' ? (
              news.length === 0 ? (
                <p className="text-xs text-[#6B8076] py-3">
                  No air-quality bulletins available from PIB right now.
                </p>
              ) : (
                news.slice(0, 3).map((item) => (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-2.5 rounded-xl hover:bg-[#F7FAF8] transition-colors"
                  >
                    <div className="text-xs font-semibold text-[#103C32] line-clamp-2">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[#6B8076] mt-1">
                      {item.source} · {formatDateOnly(item.publishedAt)}
                    </div>
                  </a>
                ))
              )
            ) : updateTab === 'community' ? (
              communityIncidents.length === 0 ? (
                <p className="text-xs text-[#6B8076] py-3">No public community updates yet.</p>
              ) : (
                communityIncidents.slice(0, 3).map((inc) => {
                  const pill = getStatusPill(inc.status);
                  return (
                    <Link
                      key={inc.id}
                      href={`/cases/${encodeURIComponent(inc.id)}`}
                      className="flex items-start gap-3 p-1.5 rounded-xl hover:bg-[#F7FAF8] transition-colors"
                    >
                      <span className={`w-8 h-8 rounded-full flex items-center justify-center text-xs shrink-0 ${pill.cls}`} aria-hidden="true">
                        ●
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#103C32] truncate">
                          {pill.label} · {inc.areaLabel}
                        </div>
                        <div className="text-xs text-[#5B7066] line-clamp-2 mt-0.5">
                          {inc.title}
                        </div>
                        <div className="text-[11px] text-[#7D9187] mt-0.5">
                          {formatDateTime(inc.createdAt)}
                        </div>
                      </div>
                    </Link>
                  );
                })
              )
            ) : myIncidents.length === 0 ? (
              <p className="text-xs text-[#6B8076] py-3">No updates on your reports yet.</p>
            ) : (
              myIncidents.slice(0, 3).map((inc) => {
                const pill = getStatusPill(inc.status);
                return (
                  <Link
                    key={inc.id}
                    href={`/cases/${encodeURIComponent(inc.id)}`}
                    className="flex items-start gap-3 p-1.5 rounded-xl hover:bg-[#F7FAF8] transition-colors"
                  >
                    <span className={`w-8 h-8 rounded-full flex items-center justify-center text-xs shrink-0 ${pill.cls}`} aria-hidden="true">
                      ●
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#103C32] truncate">
                        {pill.label}
                      </div>
                      <div className="text-xs text-[#5B7066] line-clamp-2 mt-0.5">
                        {inc.title}
                      </div>
                      <div className="text-[11px] text-[#7D9187] mt-0.5">
                        {formatDateTime(inc.createdAt)}
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </section>

        {/* Mint Vayu Assistant Entry Card */}
        <section id="vayu-assistant" className="rounded-[22px] bg-[#C9F0DD] p-5 border border-[#B0E4CC] space-y-3">
          <div>
            <h2 className="text-[16px] font-semibold text-[#103C32]">Vayu Assistant</h2>
            <p className="text-xs text-[#2B5A48] mt-0.5">
              Ask about air quality, CPCB standards, or your reports.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const btn = document.querySelector<HTMLButtonElement>('button[aria-label*="Vayu Assistant"], button[aria-label*="assistant"]');
              btn?.click();
            }}
            className="w-full rounded-full bg-white px-4 py-2.5 flex items-center justify-between text-xs text-[#5B7066] shadow-xs hover:bg-[#F8FCFA] transition-colors"
          >
            <span>What does PM2.5 mean?</span>
            <span className="w-7 h-7 rounded-full bg-[#103C32] text-white flex items-center justify-center shrink-0">
              →
            </span>
          </button>
        </section>
      </aside>
    </div>
  );
}
