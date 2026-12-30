'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Reading, StationSummary } from '@/lib/types';
import type { NewsItem } from '@/app/api/news/route';
import type { OfficerMapIncident } from '@/app/api/officer/map/route';
import type { PublicAreaCell } from '@/lib/map';
import { useAuth } from '@/lib/AuthContext';
import { api } from '@/lib/api';
import { getBand } from '@/lib/aqi';
import { formatDateOnly } from '@/lib/format';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { StationPanel } from '@/components/dashboard/StationPanel';
import { EvidenceUploader } from '@/components/case/EvidenceUploader';

const IndiaMap = dynamic(() => import('@/components/dashboard/IndiaMap').then((m) => ({ default: m.IndiaMap })), {
  ssr: false,
  loading: () => <Skeleton className="h-[420px] lg:h-[600px] w-full rounded-2xl" />,
});

const LAYERS = [
  { id: 'all', label: 'All layers' },
  { id: 'air', label: 'Air reports' },
  { id: 'water', label: 'Water reports' },
  { id: 'waste', label: 'Waste & land' },
  { id: 'noise', label: 'Noise reports' },
] as const;

const RANGES = [
  { id: '1', label: '24h' },
  { id: '7', label: '7 days' },
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: '0', label: 'All time' },
] as const;

function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r;
  const dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

interface PublicMapPayload {
  cells: PublicAreaCell[];
  suppressedCount: number;
  minGroupSize: number;
  summary: { submitted: number; active: number; located: number; unlocated: number };
}

function MapPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, role, authState, loading: authLoading } = useAuth();
  const isStaff = Boolean(user) && authState === 'verified' && (role === 'officer' || role === 'admin');

  const urlStation = searchParams.get('stationId') || '';
  const urlLayer = searchParams.get('layer') || 'air';
  const urlDays = searchParams.get('days') || '30';
  const urlCategory = searchParams.get('category') || 'all';

  const [stations, setStations] = useState<StationSummary[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [publicData, setPublicData] = useState<PublicMapPayload | null>(null);
  const [staffCases, setStaffCases] = useState<OfficerMapIncident[]>([]);
  const [clusters, setClusters] = useState<{ key: string; lat: number; lng: number; count: number }[]>([]);
  const [selectedStationId, setSelectedStationId] = useState(urlStation);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [nearest, setNearest] = useState<{ id: string; name: string; km: number }[] | null>(null);
  const [locateMsg, setLocateMsg] = useState<string | null>(null);
  const [watchMsg, setWatchMsg] = useState<string | null>(null);
  const [watchBusy, setWatchBusy] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);

  // Sync safe selection state to URL (no precise private coordinates)
  function updateUrl(next: { stationId?: string; layer?: string; days?: string; category?: string }) {
    const sp = new URLSearchParams();
    const stationId = next.stationId ?? selectedStationId;
    const layer = next.layer ?? urlLayer;
    const days = next.days ?? urlDays;
    const category = next.category ?? urlCategory;
    if (stationId) sp.set('stationId', stationId);
    if (layer && layer !== 'air') sp.set('layer', layer);
    if (days !== '30') sp.set('days', days);
    if (category !== 'all') sp.set('category', category);
    const qs = sp.toString();
    router.replace(qs ? `/map?${qs}` : '/map', { scroll: false });
  }

  useEffect(() => {
    setSelectedStationId(urlStation);
  }, [urlStation]);

  const loadCore = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      fetch('/api/stations').then((r) => r.json()),
      fetch('/api/news').then((r) => r.json()).catch(() => ({ success: false })),
    ])
      .then(([stJson, newsJson]) => {
        if (!stJson?.success || !Array.isArray(stJson.data)) throw new Error(stJson?.error || 'Could not load stations.');
        setStations(stJson.data as StationSummary[]);
        if (newsJson?.success && Array.isArray(newsJson.data)) setNews(newsJson.data as NewsItem[]);
      })
      .catch((err) => setError((err as Error).message || 'Could not load map data.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Layer/window-specific data with abort of stale requests
  useEffect(() => {
    if (authLoading) return;
    const ctrl = new AbortController();
    if (isStaff) {
      const params = new URLSearchParams({ tab: 'active', days: urlDays, pageSize: '500', cluster: 'true' });
      if (urlCategory !== 'all') params.set('category', urlCategory);
      api<{ mapped: OfficerMapIncident[]; clusters: { key: string; lat: number; lng: number; count: number }[] }>(`/api/officer/map?${params.toString()}`, { signal: ctrl.signal })
        .then((res) => {
          setStaffCases(res.mapped || []);
          setClusters(res.clusters || []);
        })
        .catch((err) => {
          if ((err as Error).name !== 'AbortError') setStaffCases([]);
        });
    } else {
      const params = new URLSearchParams({ days: urlDays, category: urlCategory });
      api<PublicMapPayload>(`/api/map/public?${params.toString()}`, { signal: ctrl.signal })
        .then((res) => setPublicData(res))
        .catch((err) => {
          if ((err as Error).name !== 'AbortError') setPublicData(null);
        });
    }
    return () => ctrl.abort();
  }, [isStaff, urlDays, urlCategory, authLoading]);

  // Selected station readings (trend strip)
  useEffect(() => {
    if (!selectedStationId) {
      setReadings([]);
      return;
    }
    const ctrl = new AbortController();
    fetch(`/api/stations/${encodeURIComponent(selectedStationId)}/readings?pollutant=PM2.5&days=30`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((j) => setReadings(j?.success && Array.isArray(j.data) ? j.data : []))
      .catch(() => {
        if (!ctrl.signal.aborted) setReadings([]);
      });
    return () => ctrl.abort();
  }, [selectedStationId]);

  const filteredStations = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = stations;
    if (urlLayer !== 'all' && urlLayer !== 'air') {
      // Non-air layers only highlight stations as context, complaints are in the case/area layer.
    }
    if (urlLayer === 'air') {
      list = list.filter((s) => s.latestPm25 !== null || s.latestPm10 !== null);
    }
    if (!q) return list;
    return list.filter((s) => `${s.name} ${s.city} ${s.state}`.toLowerCase().includes(q));
  }, [stations, search, urlLayer]);

  const selectedStation = useMemo(() => stations.find((s) => s.id === selectedStationId) || null, [stations, selectedStationId]);

  function handleSelectStation(id: string) {
    setSelectedStationId(id);
    updateUrl({ stationId: id });
  }

  function handleLocateMe() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocateMsg('Location is not supported in this browser. Use search instead.');
      return;
    }
    setLocateMsg('Getting your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const list = stations
          .map((s) => ({ id: s.id, name: s.name, km: +haversineKm(pos.coords.latitude, pos.coords.longitude, s.lat, s.lng).toFixed(1) }))
          .sort((a, b) => a.km - b.km)
          .slice(0, 5);
        setNearest(list);
        setLocateMsg('Nearest stations by distance. Your coordinates are not stored or shared.');
      },
      () => setLocateMsg('Location permission was denied or unavailable. Use search instead.'),
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  async function handleWatch() {
    if (!user) {
      setWatchMsg('Sign in to save a watched place.');
      return;
    }
    if (isStaff) {
      setWatchMsg('Watched places are for resident accounts.');
      return;
    }
    const target = closesSource();
    if (!target) {
      setWatchMsg('Select a station or area cell first.');
      return;
    }
    setWatchBusy(true);
    setWatchMsg(null);
    try {
      await api('/api/watchlists', {
        method: 'POST',
        body: JSON.stringify({
          label: target.label,
          lat: target.lat,
          lng: target.lng,
          radiusM: 2000,
          categories: urlCategory === 'all' ? [] : [urlCategory],
        }),
      });
      setWatchMsg(`Saved "${target.label}" to your watched places. Alerts appear in Notifications.`);
    } catch (err) {
      setWatchMsg((err as Error).message || 'Could not save watched place.');
    } finally {
      setWatchBusy(false);
    }
  }

  function closesSource(): { label: string; lat: number; lng: number } | null {
    if (selectedStation) return { label: selectedStation.name, lat: selectedStation.lat, lng: selectedStation.lng };
    if (publicData?.cells[0]) return { label: publicData.cells[0].areaLabel, lat: publicData.cells[0].lat, lng: publicData.cells[0].lng };
    return null;
  }

  function copyShareLink() {
    if (typeof window === 'undefined') return;
    void navigator.clipboard?.writeText(window.location.href).catch(() => null);
    setWatchMsg('Safe share link copied (contains only layer and selection state).');
  }

  const airMapHref = selectedStation ? `/overview?stationId=${encodeURIComponent(selectedStation.id)}` : '/overview';

  return (
    <div className="space-y-4">
      <section className="rounded-xl bg-[#103C32] text-white px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-[#B0EFD1] font-semibold">Environmental map</div>
          <h1 className="text-2xl font-semibold tracking-tight">Explore stations, reports and bulletins</h1>
          <p className="text-xs text-[#C6E2D6] mt-1">
            {isStaff ? 'Staff view: exact case coordinates for authorized work.' : 'Resident view: aggregated area cells only; sparse areas are suppressed.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copyShareLink} className="px-3.5 py-2 rounded-full border border-white/25 text-xs font-medium hover:bg-white/10">Copy share link</button>
          <Link href={airMapHref} className="px-3.5 py-2 rounded-full bg-[#FFB67D] text-[#103C32] text-xs font-semibold">Open station overview →</Link>
        </div>
      </section>

      {error && <ErrorBanner message={error} onRetry={loadCore} />}

      {/* Controls */}
      <section className="rounded-xl bg-white border border-[#DCE7DF] p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div>
          <label htmlFor="map-search" className="block text-xs font-semibold text-[#4F665B] mb-1">Search stations</label>
          <input
            id="map-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name, city or state"
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#D5E1DA] bg-white text-[#103C32]"
          />
        </div>
        <div>
          <label htmlFor="map-layer" className="block text-xs font-semibold text-[#4F665B] mb-1">Layer</label>
          <select
            id="map-layer"
            value={urlLayer}
            onChange={(e) => updateUrl({ layer: e.target.value })}
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#D5E1DA] bg-white text-[#103C32]"
          >
            {LAYERS.map((l) => (
              <option key={l.id} value={l.id}>{l.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="map-range" className="block text-xs font-semibold text-[#4F665B] mb-1">Time window</label>
          <select
            id="map-range"
            value={urlDays}
            onChange={(e) => updateUrl({ days: e.target.value })}
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#D5E1DA] bg-white text-[#103C32]"
          >
            {RANGES.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="map-category" className="block text-xs font-semibold text-[#4F665B] mb-1">Report category</label>
          <select
            id="map-category"
            value={urlCategory}
            onChange={(e) => updateUrl({ category: e.target.value })}
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#D5E1DA] bg-white text-[#103C32]"
          >
            <option value="all">All categories</option>
            <option value="air">Air</option>
            <option value="water">Water</option>
            <option value="waste">Waste &amp; land</option>
            <option value="noise">Noise</option>
          </select>
        </div>
        <div className="md:col-span-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleLocateMe} className="px-3 py-1.5 rounded-full border border-[#D5E1DA] text-xs font-semibold text-[#103C32] hover:bg-[#F3F8F5]">Locate me (opt-in)</button>
          <button type="button" onClick={handleWatch} disabled={watchBusy} className="px-3 py-1.5 rounded-full border border-[#D5E1DA] text-xs font-semibold text-[#103C32] hover:bg-[#F3F8F5] disabled:opacity-50">
            {watchBusy ? 'Saving…' : 'Watch selected place'}
          </button>
          <button type="button" onClick={() => { setSelectedStationId(''); updateUrl({ stationId: '' }); setNearest(null); }} className="px-3 py-1.5 rounded-full border border-[#D5E1DA] text-xs font-semibold text-[#103C32] hover:bg-[#F3F8F5]">Reset selection</button>
          {locateMsg && <span className="text-xs text-[#4F665B]">{locateMsg}</span>}
          {watchMsg && <span role="status" className="text-xs text-[#087C68]">{watchMsg}</span>}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <div ref={mapRef} className="min-w-0">
          {loading ? (
            <Skeleton className="h-[420px] lg:h-[600px] w-full rounded-2xl" />
          ) : (
            <IndiaMap
              stations={filteredStations}
              selectedStationId={selectedStationId || null}
              onSelectStation={handleSelectStation}
              newsItems={news}
              incidents={isStaff ? staffCases : []}
              areaCells={!isStaff ? publicData?.cells || [] : []}
              heightClassName="h-[420px] lg:h-[600px]"
            />
          )}
          {isStaff && clusters.length > 0 && (
            <p className="text-xs text-[#4F665B] mt-2">
              Server clustered {clusters.length} dense area{clusters.length === 1 ? '' : 's'} (showing up to 500 individual pins). Zoom or filter to narrow results.
            </p>
          )}
        </div>

        <aside className="space-y-3">
          {selectedStation ? (
            <StationPanel station={selectedStation} showChart={false} analyticsHref={airMapHref} />
          ) : (
            <div className="rounded-xl bg-white border border-[#DCE7DF] p-4 text-xs text-[#5B7066]">
              Select a station on the map or from the list to see timestamped readings, source and data age.
            </div>
          )}

          {selectedStation && readings.length > 0 && (
            <div className="rounded-xl bg-white border border-[#DCE7DF] p-4">
              <div className="text-xs font-semibold text-[#103C32] mb-2">Recent PM2.5 readings (30 records)</div>
              <ul className="space-y-1 text-xs text-[#4F665B] max-h-40 overflow-y-auto">
                {readings.slice(-8).reverse().map((r) => (
                  <li key={r.id} className="flex justify-between gap-2">
                    <span>{formatDateOnly(r.measuredAt)}</span>
                    <span className="tabular-nums font-semibold text-[#103C32]">{r.value} µg/m³ · {getBand(r.aqi).label}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {nearest && nearest.length > 0 && (
            <div className="rounded-xl bg-white border border-[#DCE7DF] p-4">
              <div className="text-xs font-semibold text-[#103C32] mb-2">Nearest stations to you</div>
              <ul className="space-y-1 text-xs">
                {nearest.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => handleSelectStation(n.id)} className="text-[#087C68] hover:underline text-left">
                      {n.name} · {n.km} km away
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!isStaff && publicData && (
            <div className="rounded-xl bg-white border border-[#DCE7DF] p-4 space-y-2">
              <div className="text-xs font-semibold text-[#103C32]">Community hotspots (aggregated)</div>
              <p className="text-[11px] text-[#5B7066]">
                {publicData.summary.submitted} reports in window · {publicData.summary.located} located · {publicData.suppressedCount} sparse cell(s) suppressed (min group {publicData.minGroupSize}).
              </p>
              {publicData.cells.length === 0 ? (
                <p className="text-xs text-[#5B7066]">Not enough reports in this window to show aggregated areas.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {publicData.cells.slice(0, 8).map((c) => (
                    <li key={c.key} className="rounded-lg bg-[#F7FAF8] border border-[#E3EBE5] p-2">
                      <div className="font-semibold text-[#103C32]">{c.areaLabel}</div>
                      <div className="text-[#4F665B]">{c.count} reports</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {isStaff && staffCases.length > 0 && (
            <div className="rounded-xl bg-white border border-[#DCE7DF] p-4">
              <div className="text-xs font-semibold text-[#103C32] mb-2">Active cases on map ({staffCases.length})</div>
              <ul className="space-y-1 text-xs max-h-56 overflow-y-auto">
                {staffCases.slice(0, 20).map((c) => (
                  <li key={c.id}>
                    <Link href={`/cases/${encodeURIComponent(c.id)}`} className="text-[#087C68] hover:underline">
                      {c.title} · {c.category}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!isStaff && user && (
            <div className="rounded-xl bg-white border border-[#DCE7DF] p-4">
              <div className="text-xs font-semibold text-[#103C32] mb-2">Add evidence to a case</div>
              <EvidenceUploader incidentId={searchParams.get('caseId') || ''} disabled={!searchParams.get('caseId')} label="Choose a case first" />
              <p className="text-[11px] text-[#5B7066] mt-1">Open a report you own and upload from its case page.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function EnvironmentalMapPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[520px] w-full rounded-2xl" />}>
      <MapPageInner />
    </Suspense>
  );
}
