'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { EmptyState } from '@/components/ui/EmptyState';
import { MiniReadingsChart } from '@/components/dashboard/MiniReadingsChart';
import { AqiLegend } from '@/components/dashboard/AqiLegend';
import { getBand } from '@/lib/aqi';
import type { PublicIncidentSummary, StationSummary } from '@/lib/types';

export default function AnalyticsPage() {
  const [stations, setStations] = useState<StationSummary[]>([]);
  const [incidents, setIncidents] = useState<PublicIncidentSummary[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const [stateFilter, setStateFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [stRes, incRes] = await Promise.all([
          fetch('/api/stations'),
          fetch('/api/incidents'),
        ]);
        if (!stRes.ok || !incRes.ok) {
          if (active) setError('Failed to load analytics data from the server.');
          return;
        }
        const stJson = await stRes.json();
        const incJson = await incRes.json();
        if (!active) return;

        if (!stJson?.success || !Array.isArray(stJson.data) || !incJson?.success || !Array.isArray(incJson.data)) {
          setError('Received an unexpected response format from analytics endpoints.');
          return;
        }

        const loadedStations: StationSummary[] = stJson.data;
        const loadedIncidents: PublicIncidentSummary[] = incJson.data;
        setStations(loadedStations);
        setIncidents(loadedIncidents);
        if (loadedStations.length > 0) {
          setSelectedStationId((prev) => prev || loadedStations[0].id);
        }
      } catch {
        if (active) setError('Failed to load analytics data. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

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
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#162D24]">Environmental Analytics</h1>
          <p className="text-sm text-[#50665C] mt-1">
            Station AQI trends, regional coverage, and incident resolution metrics.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="analytics-state-filter" className="text-xs font-medium text-[#50665C]">
            State:
          </label>
          <select
            id="analytics-state-filter"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="text-sm border border-[#DDE7DF] rounded-lg px-3 py-1.5 bg-white text-[#162D24]"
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

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <Card className="p-6 text-sm text-[#50665C]">Loading analytics...</Card>
      ) : filteredStations.length === 0 && incidents.length === 0 ? (
        <EmptyState
          title="No analytics data available"
          body="No stations or incidents were found for the current filter."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="text-xs text-[#50665C] uppercase font-semibold">Stations</div>
              <div className="text-2xl font-bold text-[#162D24] mt-1">{filteredStations.length}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#50665C] uppercase font-semibold">Mean AQI</div>
              <div className="text-2xl font-bold text-[#162D24] mt-1">
                {avgAqi !== null ? `${avgAqi} (${getBand(avgAqi).label})` : 'N/A'}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#50665C] uppercase font-semibold">
                Open / Review (All Regions)
              </div>
              <div className="text-2xl font-bold text-[#162D24] mt-1">
                {statusCounts.open + statusCounts.under_review}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#50665C] uppercase font-semibold">
                Actioned / Closed (All Regions)
              </div>
              <div className="text-2xl font-bold text-[#162D24] mt-1">
                {statusCounts.action_taken + statusCounts.closed}
              </div>
            </Card>
          </div>

          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#162D24]">Station PM2.5 Trend</h2>
              {filteredStations.length > 0 && (
                <select
                  value={selectedStationId}
                  onChange={(e) => setSelectedStationId(e.target.value)}
                  className="text-sm border border-[#DDE7DF] rounded-lg px-3 py-1.5 bg-white text-[#162D24]"
                >
                  {filteredStations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.city})
                    </option>
                  ))}
                </select>
              )}
            </div>
            {selectedStationId ? (
              <MiniReadingsChart stationId={selectedStationId} pollutant="PM2.5" />
            ) : (
              <p className="text-sm text-[#50665C]">No stations available for the selected state.</p>
            )}
            <AqiLegend />
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-[#162D24]">
                All-Region Community Report Counts
              </h2>
              <Link href="/cases" className="text-xs font-semibold text-[#166534] hover:underline">
                View all cases →
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div className="p-3 rounded-lg bg-[#F4F8F5]">
                <div className="text-xs text-[#50665C]">Open</div>
                <div className="text-lg font-bold text-[#162D24]">{statusCounts.open}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F8F5]">
                <div className="text-xs text-[#50665C]">Under Review</div>
                <div className="text-lg font-bold text-[#162D24]">{statusCounts.under_review}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F8F5]">
                <div className="text-xs text-[#50665C]">Action Taken</div>
                <div className="text-lg font-bold text-[#162D24]">{statusCounts.action_taken}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F8F5]">
                <div className="text-xs text-[#50665C]">Closed</div>
                <div className="text-lg font-bold text-[#162D24]">{statusCounts.closed}</div>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
