'use client';

import React from 'react';
import Link from 'next/link';
import type { StationSummary } from '@/lib/types';
import { Badge } from '@/components/ui/Badge';
import { MiniReadingsChart } from './MiniReadingsChart';
import { formatDateOnly } from '@/lib/format';

const aqiBadgeColor: Record<string, 'green' | 'yellow' | 'orange' | 'red' | 'maroon' | 'grey'> = {
  Good: 'green',
  Satisfactory: 'green',
  Moderate: 'yellow',
  Poor: 'orange',
  'Very Poor': 'red',
  Severe: 'maroon',
  Unknown: 'grey',
};

function getDataAgeLabel(iso: string | null | undefined): string {
  if (!iso) return 'Date unavailable';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Date unavailable';
  const days = Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
  if (days === 0) return 'Today';
  if (days === 1) return '1 day ago';
  if (days < 60) return `${days} days ago`;
  return `Historical (${Math.round(days / 30)} mo old)`;
}

export function StationPanel({
  station,
  onClose,
  showChart = true,
  isOfficer = false,
  analyticsHref,
}: {
  station: StationSummary | null;
  onClose?: () => void;
  showChart?: boolean;
  isOfficer?: boolean;
  analyticsHref?: string;
}) {
  if (!station) {
    return (
      <div className="h-full rounded-xl bg-white border border-[#DCE7DF] p-6 flex flex-col items-center justify-center text-center space-y-2 shadow-xs">
        <h3 className="font-semibold text-[#103C32] text-base">Select a station</h3>
        <p className="text-xs text-[#5B7066] max-w-xs">
          Pick a station marker on the map or from the selector above to inspect PM2.5 and PM10 readings and timestamps.
        </p>
        <Link
          href="/report"
          className="mt-2 inline-flex items-center px-4 py-2 rounded-full bg-[#FFB67D] text-[#103C32] text-xs font-semibold hover:bg-[#ffa863] transition"
        >
          Report without station data →
        </Link>
      </div>
    );
  }

  const badgeColor = station.aqiBucket ? aqiBadgeColor[station.aqiBucket] || 'grey' : 'grey';
  const resolvedAnalyticsHref =
    analyticsHref || `/analytics?stationId=${encodeURIComponent(station.id)}`;

  return (
    <div className="h-full rounded-xl bg-white border border-[#DCE7DF] p-5 flex flex-col justify-between gap-4 shadow-xs">
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-[#103C32] leading-snug">
              {station.name}
            </h2>
            <p className="text-xs text-[#5B7066] mt-0.5">
              {station.city}, {station.state} · <span className="font-mono">{station.id}</span>
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="md:hidden text-[#5B7066] hover:text-[#103C32] text-lg leading-none px-1"
              aria-label="Close station panel"
            >
              ×
            </button>
          )}
        </div>

        {/* PM2.5 Sub-Index Banner (never falsely labelled official overall AQI) */}
        <div className="rounded-2xl bg-[#F4F8F5] p-3.5 border border-[#E3EBE5] flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5B7066]">
              PM2.5 sub-index
            </div>
            <div className="text-3xl font-bold tabular-nums text-[#103C32] mt-0.5 leading-none">
              {station.aqi ?? '—'}
            </div>
            <div className="text-[11px] text-[#4A5F55] mt-1">
              {getDataAgeLabel(station.measuredAt)}
            </div>
          </div>
          <Badge label={station.aqiBucket ?? 'Unavailable'} color={badgeColor} className="text-xs px-2.5 py-1" />
        </div>

        {/* Individual Pollutant Cards with Individual Timestamps */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-[#F8FAF8] p-3 border border-[#E6EEE8]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1B7A54]">PM2.5</div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-xl font-bold tabular-nums text-[#103C32]">
                {station.latestPm25 !== null && station.latestPm25 !== undefined ? station.latestPm25.toFixed(1) : '—'}
              </span>
              <span className="text-[11px] text-[#4A5F55]">µg/m³</span>
            </div>
            <div className="text-[11px] text-[#4A5F55] mt-1">
              24h limit: 60 µg/m³
            </div>
            <div className="text-[11px] text-[#5B7066] mt-0.5">
              {station.pm25MeasuredAt ? formatDateOnly(station.pm25MeasuredAt) : 'Date unavailable'}
            </div>
          </div>

          <div className="rounded-xl bg-[#F8FAF8] p-3 border border-[#E6EEE8]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#B85F24]">PM10</div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-xl font-bold tabular-nums text-[#103C32]">
                {station.latestPm10 !== null && station.latestPm10 !== undefined ? station.latestPm10.toFixed(1) : '—'}
              </span>
              <span className="text-[11px] text-[#4A5F55]">µg/m³</span>
            </div>
            <div className="text-[11px] text-[#4A5F55] mt-1">
              24h limit: 100 µg/m³
            </div>
            <div className="text-[11px] text-[#5B7066] mt-0.5">
              {station.pm10MeasuredAt ? formatDateOnly(station.pm10MeasuredAt) : 'Date unavailable'}
            </div>
          </div>
        </div>

        <div className="text-[11px] text-[#5B7066]">
          Source: {station.source || 'Historical baseline (not live)'}
        </div>

        {showChart && <MiniReadingsChart stationId={station.id} pollutant="PM2.5" />}
      </div>

      {/* Actions */}
      <div className="space-y-2 pt-2 border-t border-[#E9EFEA]">
        {isOfficer ? (
          <div className="grid grid-cols-2 gap-2">
            <Link
              href={`/monitoring?stationId=${encodeURIComponent(station.id)}`}
              className="text-center px-3 py-2 rounded-full bg-[#103C32] text-white text-xs font-semibold hover:bg-[#0c2f27] transition"
            >
              Monitoring →
            </Link>
            <Link
              href={`/cases?stationId=${encodeURIComponent(station.id)}`}
              className="text-center px-3 py-2 rounded-full border border-[#C8DDD0] text-[#103C32] text-xs font-semibold hover:bg-[#F3F7F4] transition"
            >
              Linked cases
            </Link>
          </div>
        ) : (
          <>
            <Link
              href={`/report?stationId=${encodeURIComponent(station.id)}`}
              className="block w-full text-center px-4 py-2.5 rounded-full bg-[#FFB67D] hover:bg-[#ffa863] text-[#103C32] text-xs font-semibold transition"
            >
              + Report concern here
            </Link>
            <Link
              href={resolvedAnalyticsHref}
              className="block w-full text-center px-4 py-2 rounded-full border border-[#DCE7DF] text-[#103C32] text-xs font-medium hover:bg-[#F3F7F4] transition"
            >
              View station trends →
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
