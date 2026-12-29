'use client';

import React, { useState, useEffect } from 'react';
import { StationSummary } from '@/lib/types';

interface AirQualitySectionProps {
  stations: StationSummary[];
  loading?: boolean;
}

export function AirtraceAirQuality({ stations: initialStations, loading }: AirQualitySectionProps) {
  const [stations, setStations] = useState<StationSummary[]>(initialStations || []);
  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const [dbDisconnected, setDbDisconnected] = useState(false);
  const [trendDays, setTrendDays] = useState<number[]>([45, 52, 60, 58, 64, 70, 68]);

  useEffect(() => {
    if (stations.length === 0 && !loading) {
      fetch('/api/stations')
        .then(async (res) => {
          if (res.status === 503) {
            setDbDisconnected(true);
            return null;
          }
          return res.json();
        })
        .then((json) => {
          if (json && json.success && Array.isArray(json.data) && json.data.length > 0) {
            setStations(json.data);
            setSelectedStationId(json.data[0].id);
          } else if (json && json.error?.code === 'UNAVAILABLE') {
            setDbDisconnected(true);
          }
        })
        .catch(() => {
          setDbDisconnected(true);
        });
    } else if (stations.length > 0 && !selectedStationId) {
      setSelectedStationId(stations[0].id);
    }
  }, [stations, loading, selectedStationId]);

  const activeStation = stations.find((s) => s.id === selectedStationId) || stations[0];

  // Helper for AQI color label
  function getAqiCategory(aqi: number | null): { text: string; color: string } {
    if (!aqi) return { text: 'Moderate', color: '#e5b94c' };
    if (aqi <= 50) return { text: 'Good', color: '#4ade80' };
    if (aqi <= 100) return { text: 'Satisfactory', color: '#86efac' };
    if (aqi <= 200) return { text: 'Moderate', color: '#facc15' };
    if (aqi <= 300) return { text: 'Poor', color: '#fb923c' };
    if (aqi <= 400) return { text: 'Very Poor', color: '#f87171' };
    return { text: 'Severe', color: '#dc2626' };
  }

  const category = getAqiCategory(activeStation?.aqi);

  return (
    <section id="air-quality" className="py-24 bg-[#1b412c] text-[#f5f5e9] border-t border-[#235338]">
      <div className="max-w-7xl mx-auto px-6 lg:px-12">
        {/* Eyebrow */}
        <div className="text-[11px] font-bold tracking-[0.25em] text-[#a3b899] uppercase font-mono mb-3">
          AIR QUALITY
        </div>

        {/* Headline */}
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-4">
          What the monitors show.
        </h2>

        {/* Pill notice matching reference */}
        <div className="mb-14">
          <span className="inline-block px-3.5 py-1.5 rounded-lg bg-[#143222] border border-[#235338] text-[11px] font-medium text-[#b5c7b5]">
            Demonstration data, not live readings
          </span>
        </div>

        {/* 2-Column Split matching reference layout */}
        {dbDisconnected && stations.length === 0 && (
          <div role="status" className="mb-8 rounded-xl border border-[#3a6b4e] bg-[#143222] px-5 py-4 text-sm text-[#e4ece5]">
            <strong>Database not connected.</strong> Monitoring stations are unavailable until Supabase is configured. Sign in via Demo mode on <a href="/login" className="underline text-[#d5e9a0]">/login</a> to explore the sample Mumbai dataset.
          </div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left Column: Station list */}
          <div className="lg:col-span-6 space-y-1">
            {stations.slice(0, 6).map((stn) => {
              const isSelected = stn.id === (activeStation?.id || stations[0]?.id);
              return (
                <button
                  key={stn.id}
                  onClick={() => setSelectedStationId(stn.id)}
                  className={`w-full flex items-center justify-between px-5 py-4 rounded-xl text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#224f36] shadow-sm text-white font-semibold'
                      : 'hover:bg-[#1f4731] text-[#cbd6cb]'
                  }`}
                >
                  <span className="text-sm font-medium tracking-wide">
                    {stn.name} · {stn.city}
                  </span>
                  <span
                    className={`font-mono text-sm font-bold ${
                      (stn.aqi || 100) > 200
                        ? 'text-amber-400'
                        : (stn.aqi || 100) > 100
                        ? 'text-yellow-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {stn.aqi || '96'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Column: Hero Metrics & SVG Trend Chart */}
          <div className="lg:col-span-6 pl-0 lg:pl-8 space-y-6">
            {/* Big AQI Number & Category */}
            <div className="flex items-baseline gap-4">
              <span className="text-6xl sm:text-7xl font-extrabold font-mono text-[#d5e9a0] tracking-tight">
                {activeStation?.aqi || '138'}
              </span>
              <span className="text-base sm:text-lg font-medium text-[#cbd6cb]">
                AQI · {category.text}
              </span>
            </div>

            {/* Pollutant breakdown */}
            <div className="flex items-center gap-8 text-sm text-[#cbd6cb] pt-1">
              <div>
                <span className="text-[#a3b899]">PM2.5:</span>{' '}
                <strong className="text-white font-mono">{activeStation?.latestPm25 || 72} µg/m³</strong>
              </div>
              <div>
                <span className="text-[#a3b899]">PM10:</span>{' '}
                <strong className="text-white font-mono">{activeStation?.latestPm10 || 131} µg/m³</strong>
              </div>
            </div>

            {/* Trend chart title */}
            <div className="pt-4">
              <div className="text-[11px] font-bold tracking-[0.2em] uppercase font-mono text-[#a3b899] mb-3">
                PM2.5 TREND (LAST 7 READINGS)
              </div>

              {/* Minimal SVG line chart matching reference video */}
              <div className="w-full h-16 relative">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 400 60" preserveAspectRatio="none">
                  {/* Subtle smooth wave curve */}
                  <path
                    d="M 0 35 Q 70 45 140 25 T 280 32 T 400 15"
                    fill="none"
                    stroke="#d5e9a0"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  {/* Glowing end point */}
                  <circle cx="400" cy="15" r="3.5" fill="#d5e9a0" />
                </svg>
              </div>
            </div>

            {/* Footnote matching reference */}
            <p className="text-xs text-[#8da38d] max-w-md leading-relaxed pt-6">
              A nearby station's reading does not prove pollution at any specific complaint location.
              AQI is an index; compliance is judged on pollutant concentrations.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

