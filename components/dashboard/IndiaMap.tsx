'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { StationSummary } from '@/lib/types';
import { NewsItem } from '@/app/api/news/route';
import { getBand, AqiBucket } from '@/lib/aqi';
import { safeHttpUrl } from '@/lib/safeUrl';
import type { OfficerMapIncident } from '@/app/api/officer/map/route';
import type { PublicAreaCell } from '@/lib/map';

function buildIncidentPopup(inc: OfficerMapIncident): HTMLElement {
  const root = document.createElement('div');
  root.style.cssText = 'font-family: system-ui, sans-serif; font-size: 12px; line-height: 1.45; max-width: 220px; color: #103C32;';

  const cat = document.createElement('div');
  cat.style.cssText = 'font-size: 11px; font-weight: 700; color: #087C68; text-transform: capitalize; margin-bottom: 2px;';
  cat.textContent = `${inc.category === 'waste' ? 'Waste & land' : inc.category} · ${inc.priority.label}`;
  root.appendChild(cat);

  const title = document.createElement('div');
  title.style.cssText = 'font-weight: 700; color: #103C32; margin-bottom: 3px;';
  title.textContent = inc.title;
  root.appendChild(title);

  const meta = document.createElement('div');
  meta.style.cssText = 'font-size: 11px; color: #4A5F55; margin-bottom: 6px;';
  meta.textContent = `${inc.locationName} · ${inc.status.replace('_', ' ')}`;
  root.appendChild(meta);

  const link = document.createElement('a');
  link.href = `/cases/${encodeURIComponent(inc.id)}`;
  link.style.cssText = 'display: inline-block; color: #087C68; font-weight: 600; text-decoration: underline; font-size: 12px;';
  link.textContent = 'Open case record';
  root.appendChild(link);

  return root;
}

const PRIORITY_COLORS: Record<string, string> = {
  urgent: '#dc2626',
  needs_review: '#d97706',
  standard: '#087c68',
  resolved: '#64748b',
};

const CATEGORY_SYMBOL: Record<string, string> = {
  air: 'A',
  water: 'W',
  waste: 'L',
  noise: 'N',
};

function formatStationDate(iso: string | null | undefined): string {
  if (!iso) return 'Date unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Date unavailable';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

function buildStationPopup(stn: StationSummary, bandColor: string): HTMLElement {
  const root = document.createElement('div');
  root.style.cssText = 'font-family: system-ui, sans-serif; font-size: 12px; line-height: 1.45; min-width: 190px; color: #103C32;';

  const title = document.createElement('div');
  title.style.cssText = 'font-weight: 700; font-size: 13px; color: #103C32; margin-bottom: 1px;';
  title.textContent = stn.name;
  root.appendChild(title);

  const loc = document.createElement('div');
  loc.style.cssText = 'color: #5B7066; font-size: 11px; margin-bottom: 6px;';
  loc.textContent = `${stn.city}, ${stn.state}`;
  root.appendChild(loc);

  const row = document.createElement('div');
  row.style.cssText = 'display: flex; align-items: center; gap: 6px; margin-bottom: 6px; flex-wrap: wrap;';

  const badge = document.createElement('span');
  badge.style.cssText = `background-color: ${bandColor}; color: #ffffff; padding: 2px 6px; border-radius: 6px; font-weight: 700; font-size: 10.5px;`;
  badge.textContent = stn.aqi !== null ? `PM2.5 sub-index ${stn.aqi}` : 'Sub-index N/A';
  row.appendChild(badge);

  const bucket = document.createElement('span');
  bucket.style.cssText = 'color: #355246; font-weight: 600; font-size: 11px;';
  bucket.textContent = stn.aqiBucket ?? 'Unavailable';
  row.appendChild(bucket);
  root.appendChild(row);

  const details = document.createElement('div');
  details.style.cssText = 'font-size: 11px; color: #4F665B; border-top: 1px solid #E3EBE5; padding-top: 5px;';

  const pm25 = document.createElement('div');
  pm25.textContent = 'PM2.5: ';
  const pm25Val = document.createElement('b');
  pm25Val.textContent = stn.latestPm25 !== null ? `${stn.latestPm25} µg/m³` : 'Unavailable';
  pm25.appendChild(pm25Val);
  details.appendChild(pm25);

  const pm10 = document.createElement('div');
  pm10.textContent = 'PM10: ';
  const pm10Val = document.createElement('b');
  pm10Val.textContent = stn.latestPm10 !== null ? `${stn.latestPm10} µg/m³` : 'Unavailable';
  pm10.appendChild(pm10Val);
  details.appendChild(pm10);

  const measured = document.createElement('div');
  measured.style.cssText = 'color: #6B8076; font-size: 10px; margin-top: 4px;';
  measured.textContent = `Latest: ${formatStationDate(stn.measuredAt)} · ${stn.source || 'Historical baseline'}`;
  details.appendChild(measured);

  root.appendChild(details);
  return root;
}

function buildAreaPopup(cell: PublicAreaCell): HTMLElement {
  const root = document.createElement('div');
  root.style.cssText = 'font-family: system-ui, sans-serif; font-size: 12px; line-height: 1.45; max-width: 220px; color: #103C32;';
  const title = document.createElement('div');
  title.style.cssText = 'font-weight: 700; color: #103C32; margin-bottom: 2px;';
  title.textContent = cell.areaLabel;
  root.appendChild(title);
  const count = document.createElement('div');
  count.style.cssText = 'color: #355246;';
  count.textContent = `${cell.count} public reports in this area`;
  root.appendChild(count);
  const cats = document.createElement('div');
  cats.style.cssText = 'color: #5B7066; font-size: 11px; margin-top: 3px;';
  cats.textContent = Object.entries(cell.categories)
    .map(([k, v]) => `${k === 'waste' ? 'waste & land' : k}: ${v}`)
    .join(' · ');
  root.appendChild(cats);
  const note = document.createElement('div');
  note.style.cssText = 'color: #6B8076; font-size: 10px; margin-top: 4px;';
  note.textContent = 'Aggregated area cell (exact report locations are not shown).';
  root.appendChild(note);
  return root;
}

function buildNewsPopup(item: NewsItem): HTMLElement {
  const root = document.createElement('div');
  root.style.cssText = 'font-family: system-ui, sans-serif; font-size: 12px; line-height: 1.4; max-width: 220px;';

  const tag = document.createElement('span');
  tag.style.cssText = 'background-color: #0284c7; color: white; padding: 2px 5px; border-radius: 3px; font-size: 9px; font-weight: bold; text-transform: uppercase;';
  tag.textContent = 'Govt Bulletin';
  root.appendChild(tag);

  const title = document.createElement('div');
  title.style.cssText = 'font-weight: 700; color: #0c4a6e; margin-top: 5px; font-size: 12px;';
  title.textContent = item.title;
  root.appendChild(title);

  const meta = document.createElement('div');
  meta.style.cssText = 'color: #64748b; font-size: 10px; margin-top: 3px;';
  meta.textContent = `${item.source} · ${formatStationDate(item.publishedAt)}`;
  root.appendChild(meta);

  if (item.isInferredLocation) {
    const inferred = document.createElement('div');
    inferred.style.cssText = 'font-size: 10px; color: #475569; margin-top: 5px; font-style: italic;';
    inferred.textContent = 'Approximate location inferred from announcement text';
    root.appendChild(inferred);
  }

  const safeHref = safeHttpUrl(item.url);
  if (safeHref) {
    const link = document.createElement('a');
    link.href = safeHref;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.cssText = 'display: inline-block; margin-top: 6px; color: #0369a1; font-weight: 600; text-decoration: underline; font-size: 11px;';
    link.textContent = 'Read Official Release →';
    root.appendChild(link);
  }

  return root;
}

const BAND_COLORS: Record<AqiBucket, string> = {
  Good: '#10b981',
  Satisfactory: '#84cc16',
  Moderate: '#eab308',
  Poor: '#f97316',
  'Very Poor': '#ef4444',
  Severe: '#7f1d1d',
  Unknown: '#64748b',
};

interface IndiaMapProps {
  stations: StationSummary[];
  selectedStationId?: string | null;
  onSelectStation: (stationId: string) => void;
  newsItems?: NewsItem[];
  incidents?: OfficerMapIncident[];
  areaCells?: PublicAreaCell[];
  className?: string;
  heightClassName?: string;
}

export function IndiaMap({
  stations,
  selectedStationId,
  onSelectStation,
  newsItems = [],
  incidents = [],
  areaCells = [],
  className = '',
  heightClassName = 'h-[400px] sm:h-[440px]',
}: IndiaMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const tileLayerRef = useRef<any>(null);
  const markersLayerRef = useRef<any>(null);
  const newsLayerRef = useRef<any>(null);
  const incidentsLayerRef = useRef<any>(null);
  const areasLayerRef = useRef<any>(null);
  const leafletRef = useRef<any>(null);
  const markerMapRef = useRef<Map<string, any>>(new Map());
  const onSelectRef = useRef(onSelectStation);
  const hasFittedBoundsRef = useRef(false);
  const prevSelectedRef = useRef<string | null | undefined>(null);

  onSelectRef.current = onSelectStation;

  const [showStations, setShowStations] = useState(true);
  const [showNews, setShowNews] = useState(true);
  const [showIncidents, setShowIncidents] = useState(true);
  const [incidentCatFilter, setIncidentCatFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [mapReady, setMapReady] = useState(false);
  const [tileError, setTileError] = useState(false);

  const validStations = useMemo(
    () =>
      stations.filter(
        (s) =>
          Number.isFinite(s.lat) &&
          Number.isFinite(s.lng) &&
          s.lat >= -90 &&
          s.lat <= 90 &&
          s.lng >= -180 &&
          s.lng <= 180
      ),
    [stations]
  );

  const geolocatedNews = useMemo(
    () => newsItems.filter((item) => item.lat !== null && item.lng !== null && Number.isFinite(item.lat) && Number.isFinite(item.lng)),
    [newsItems]
  );

  // Initialize Leaflet once per mounted map container
  useEffect(() => {
    let isMounted = true;
    let resizeObserver: ResizeObserver | null = null;
    let initTimer: ReturnType<typeof setTimeout> | null = null;

    async function initMap() {
      if (!mapContainerRef.current || mapInstanceRef.current) return;

      const L = (await import('leaflet')).default;
      leafletRef.current = L;

      if (!isMounted || !mapContainerRef.current) return;

      const map = L.map(mapContainerRef.current, {
        center: [22.5, 78.9],
        zoom: 5,
        minZoom: 4,
        maxZoom: 14,
        scrollWheelZoom: false,
      });

      const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
        maxZoom: 18,
      });

      tileLayer.on('tileerror', () => {
        if (isMounted) setTileError(true);
      });
      tileLayer.on('tileload', () => {
        if (isMounted) setTileError(false);
      });

      tileLayer.addTo(map);
      tileLayerRef.current = tileLayer;
      markersLayerRef.current = L.layerGroup().addTo(map);
      newsLayerRef.current = L.layerGroup().addTo(map);
      incidentsLayerRef.current = L.layerGroup().addTo(map);
      areasLayerRef.current = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
      setMapReady(true);

      initTimer = setTimeout(() => {
        if (isMounted && mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
        }
      }, 150);

      if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          if (mapInstanceRef.current) {
            mapInstanceRef.current.invalidateSize({ animate: false });
          }
        });
        resizeObserver.observe(mapContainerRef.current);
      }
    }

    initMap();

    return () => {
      isMounted = false;
      if (initTimer) clearTimeout(initTimer);
      if (resizeObserver) resizeObserver.disconnect();
      markerMapRef.current.clear();
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      newsLayerRef.current = null;
      incidentsLayerRef.current = null;
      hasFittedBoundsRef.current = false;
    };
  }, []);

  // Re-measure when returning from list view to map view
  useEffect(() => {
    if (viewMode === 'map' && mapInstanceRef.current) {
      const t = setTimeout(() => mapInstanceRef.current?.invalidateSize(), 60);
      return () => clearTimeout(t);
    }
  }, [viewMode]);

  // Reconcile station markers by ID (preserves open popups & zoom/pan state)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    const L = leafletRef.current;
    if (!map || !markersLayer || !L || !mapReady) return;

    const markerMap = markerMapRef.current;

    if (!showStations) {
      markerMap.forEach((m) => markersLayer.removeLayer(m));
      return;
    }

    // Group co-located coordinates for slight deterministic offset
    const coordCount = new Map<string, number>();
    const activeIds = new Set<string>();

    validStations.forEach((stn) => {
      activeIds.add(stn.id);
      const key = `${stn.lat.toFixed(3)},${stn.lng.toFixed(3)}`;
      const dupIdx = coordCount.get(key) ?? 0;
      coordCount.set(key, dupIdx + 1);
      const angle = dupIdx * 2.1;
      const offsetLat = dupIdx > 0 ? Math.sin(angle) * 0.012 : 0;
      const offsetLng = dupIdx > 0 ? Math.cos(angle) * 0.012 : 0;

      const isSelected = stn.id === selectedStationId;
      const band = getBand(stn.aqi);
      const bandColor = BAND_COLORS[band.label] || '#64748b';

      const style = {
        radius: isSelected ? 12 : 8,
        fillColor: bandColor,
        color: isSelected ? '#103C32' : '#ffffff',
        weight: isSelected ? 3.5 : 1.75,
        opacity: 1,
        fillOpacity: isSelected ? 0.98 : 0.86,
      };

      const existing = markerMap.get(stn.id);
      if (existing) {
        existing.setStyle(style);
        existing.setRadius(style.radius);
        existing.setPopupContent(buildStationPopup(stn, bandColor));
        if (!markersLayer.hasLayer(existing)) {
          markersLayer.addLayer(existing);
        }
        if (isSelected && existing.bringToFront) {
          existing.bringToFront();
        }
      } else {
        const marker = L.circleMarker([stn.lat + offsetLat, stn.lng + offsetLng], style);
        marker.bindPopup(buildStationPopup(stn, bandColor));
        marker.on('click', () => {
          onSelectRef.current(stn.id);
        });
        markersLayer.addLayer(marker);
        markerMap.set(stn.id, marker);
        if (isSelected && marker.bringToFront) {
          marker.bringToFront();
        }
      }
    });

    // Remove stale markers that are no longer in validStations
    for (const [id, marker] of markerMap.entries()) {
      if (!activeIds.has(id)) {
        markersLayer.removeLayer(marker);
        markerMap.delete(id);
      }
    }

    // Fit valid bounds once on initial load
    if (!hasFittedBoundsRef.current && validStations.length > 0) {
      hasFittedBoundsRef.current = true;
      if (validStations.length === 1) {
        map.setView([validStations[0].lat, validStations[0].lng], 9, { animate: false });
      } else {
        const bounds = L.latLngBounds(validStations.map((s) => [s.lat, s.lng]));
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 11, animate: false });
      }
    }
  }, [validStations, selectedStationId, showStations, mapReady]);

  // Recenter smoothly only on deliberate selection change
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    if (selectedStationId === prevSelectedRef.current) return;
    const hadPrevious = prevSelectedRef.current !== null && prevSelectedRef.current !== undefined;
    prevSelectedRef.current = selectedStationId;
    if (!selectedStationId || !hadPrevious) return;

    const target = validStations.find((s) => s.id === selectedStationId);
    if (!target) return;
    const nextZoom = Math.max(map.getZoom(), 6);
    map.setView([target.lat, target.lng], nextZoom, { animate: true });
    const marker = markerMapRef.current.get(target.id);
    if (marker && typeof marker.openPopup === 'function' && viewMode === 'map') {
      marker.openPopup();
    }
  }, [selectedStationId, validStations, mapReady, viewMode]);

  // Update public-safe aggregated area cells
  useEffect(() => {
    const layer = areasLayerRef.current;
    const L = leafletRef.current;
    if (!layer || !L || !mapReady) return;
    layer.clearLayers();
    if (!areaCells || areaCells.length === 0) return;
    const maxCount = Math.max(...areaCells.map((c) => c.count), 1);
    areaCells.forEach((cell) => {
      if (!Number.isFinite(cell.lat) || !Number.isFinite(cell.lng)) return;
      const radius = 10 + Math.round((cell.count / maxCount) * 16);
      const marker = L.circleMarker([cell.lat, cell.lng], {
        radius,
        fillColor: '#FFB67D',
        color: '#103C32',
        weight: 1.5,
        opacity: 0.9,
        fillOpacity: 0.45,
      });
      marker.bindPopup(buildAreaPopup(cell));
      layer.addLayer(marker);
    });
  }, [areaCells, mapReady]);

  // Update optional geolocated bulletin markers
  useEffect(() => {
    const newsLayer = newsLayerRef.current;
    const L = leafletRef.current;
    if (!newsLayer || !L || !mapReady) return;

    newsLayer.clearLayers();
    if (!showNews || geolocatedNews.length === 0) return;

    geolocatedNews.forEach((item) => {
      const newsMarker = L.circleMarker([item.lat!, item.lng!], {
        radius: 7,
        fillColor: '#0284c7',
        color: '#ffffff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9,
      });

      newsMarker.bindPopup(buildNewsPopup(item));
      newsLayer.addLayer(newsMarker);
    });
  }, [geolocatedNews, showNews, mapReady]);

  // Update officer active incidents layer (priority-coloured, category-coded pins)
  useEffect(() => {
    const layer = incidentsLayerRef.current;
    const L = leafletRef.current;
    if (!layer || !L || !mapReady) return;

    layer.clearLayers();
    if (!showIncidents || incidents.length === 0) return;

    const coordSeen = new Map<string, number>();
    incidents
      .filter((i) => incidentCatFilter === 'all' || i.category === incidentCatFilter)
      .filter((i) => typeof i.lat === 'number' && typeof i.lng === 'number' && Number.isFinite(i.lat) && Number.isFinite(i.lng))
      .forEach((inc) => {
        const key = `${inc.lat!.toFixed(3)},${inc.lng!.toFixed(3)}`;
        const n = coordSeen.get(key) ?? 0;
        coordSeen.set(key, n + 1);
        const angle = n * 2.2;
        const lat = inc.lat! + (n > 0 ? Math.sin(angle) * 0.015 : 0);
        const lng = inc.lng! + (n > 0 ? Math.cos(angle) * 0.015 : 0);
        const color = PRIORITY_COLORS[inc.priority.tier] || '#087c68';
        const sym = CATEGORY_SYMBOL[inc.category] || '•';

        const icon = L.divIcon({
          className: '',
          html: `<div style="width:22px;height:22px;border-radius:6px;background:${color};color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.35);">${sym}</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });

        const marker = L.marker([lat, lng], { icon });
        marker.bindPopup(buildIncidentPopup(inc));
        layer.addLayer(marker);
      });
  }, [incidents, showIncidents, incidentCatFilter, mapReady]);

  const handleRetryTiles = () => {
    setTileError(false);
    tileLayerRef.current?.redraw?.();
  };

  return (
    <div
      className={`isolate relative z-0 w-full ${heightClassName} rounded-2xl overflow-hidden border border-[#DCE7DF] bg-[#eef4f0] ${className}`}
    >
      {/* Controls Overlay (kept below app drawers z-50) */}
      <div className="absolute top-3 right-3 z-[400] flex flex-wrap items-center gap-2 bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl shadow-sm border border-[#DCE7DF] text-xs">
        <label className="flex items-center gap-1.5 cursor-pointer font-medium text-[#103C32]">
          <input
            type="checkbox"
            checked={showStations}
            onChange={(e) => setShowStations(e.target.checked)}
            className="rounded accent-[#103C32]"
          />
          <span>Stations ({validStations.length})</span>
        </label>
        {incidents.length > 0 && (
          <>
            <label className="flex items-center gap-1.5 cursor-pointer font-medium text-rose-800">
              <input
                type="checkbox"
                checked={showIncidents}
                onChange={(e) => setShowIncidents(e.target.checked)}
                className="rounded accent-rose-700"
              />
              <span>Cases ({incidents.length})</span>
            </label>
            <select
              aria-label="Filter case markers by category"
              value={incidentCatFilter}
              onChange={(e) => setIncidentCatFilter(e.target.value)}
              className="rounded border border-[#DCE7DF] bg-white px-1.5 py-0.5 text-xs text-[#103C32]"
            >
              <option value="all">All types</option>
              <option value="air">Air (A)</option>
              <option value="water">Water (W)</option>
              <option value="waste">Waste (L)</option>
              <option value="noise">Noise (N)</option>
            </select>
          </>
        )}
        {geolocatedNews.length > 0 && (
          <label className="flex items-center gap-1.5 cursor-pointer font-medium text-sky-800">
            <input
              type="checkbox"
              checked={showNews}
              onChange={(e) => setShowNews(e.target.checked)}
              className="rounded accent-sky-700"
            />
            <span>Bulletins ({geolocatedNews.length})</span>
          </label>
        )}
        <div className="h-3.5 w-[1px] bg-[#D5E1DA]" aria-hidden="true" />
        <button
          type="button"
          onClick={() => setViewMode((m) => (m === 'map' ? 'list' : 'map'))}
          className="text-[#087C68] hover:text-[#103C32] font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#103C32] rounded"
        >
          {viewMode === 'map' ? 'List view' : 'Map view'}
        </button>
      </div>

      {/* Tile failure banner */}
      {tileError && viewMode === 'map' && (
        <div
          role="status"
          className="absolute top-14 left-3 right-3 sm:right-auto z-[400] bg-amber-50/95 border border-amber-300 text-amber-900 rounded-xl px-3 py-2 text-xs flex items-center gap-3 shadow-sm"
        >
          <span>Map tiles failed to load. You can still use the station list.</span>
          <button type="button" onClick={handleRetryTiles} className="font-semibold underline shrink-0">
            Retry tiles
          </button>
        </div>
      )}

      {/* Map View */}
      <div
        ref={mapContainerRef}
        className={`w-full h-full ${viewMode === 'map' ? 'block' : 'hidden'}`}
        aria-label="Interactive monitoring station map"
      />

      {/* Accessible List View */}
      {viewMode === 'list' && (
        <div className="w-full h-full overflow-y-auto p-4 pt-14 bg-white">
          <div className="text-sm font-semibold text-[#103C32] mb-3">
            Monitoring Stations ({validStations.length})
          </div>
          {validStations.length === 0 ? (
            <p className="text-xs text-[#5B7066]">No monitoring stations available right now.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {validStations.map((stn) => {
                const band = getBand(stn.aqi);
                const bandColor = BAND_COLORS[band.label] || '#64748b';
                const selected = stn.id === selectedStationId;
                return (
                  <button
                    key={stn.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      onSelectRef.current(stn.id);
                      setViewMode('map');
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#103C32] ${
                      selected
                        ? 'border-[#103C32] bg-[#EAF6F0]'
                        : 'border-[#E3EBE5] hover:border-[#087C68] bg-[#F7FAF8]'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#103C32] text-xs truncate">{stn.name}</div>
                        <div className="text-[11px] text-[#5B7066] truncate">{stn.city}, {stn.state}</div>
                      </div>
                      <span
                        style={{ backgroundColor: bandColor }}
                        className="px-2 py-0.5 rounded text-[10px] font-bold text-white shrink-0"
                      >
                        {stn.aqi ?? 'N/A'}
                      </span>
                    </div>
                    <div className="mt-1.5 text-[11px] text-[#4F665B]">
                      PM2.5: <b>{stn.latestPm25 ?? '—'}</b> · PM10: <b>{stn.latestPm10 ?? '—'}</b> µg/m³
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Compact Legend Overlay (kept away from Leaflet attribution bottom-right) */}
      <div className="absolute bottom-2 left-2 z-[400] bg-white/95 backdrop-blur px-2.5 py-1.5 rounded-lg shadow-xs border border-[#DCE7DF] text-[11px] text-[#355246] hidden md:flex items-center gap-2.5">
        <span className="font-semibold text-[#103C32]">PM2.5 sub-index:</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#10b981]" /> Good</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#84cc16]" /> Satisfactory</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#eab308]" /> Moderate</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#f97316]" /> Poor</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#ef4444]" /> Very Poor</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#7f1d1d]" /> Severe</span>
      </div>
    </div>
  );
}
