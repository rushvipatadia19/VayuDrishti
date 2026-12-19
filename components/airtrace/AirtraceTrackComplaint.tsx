'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Incident } from '@/lib/types';

export function AirtraceTrackComplaint() {
  const router = useRouter();
  const [reportId, setReportId] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Incident | null>(null);

  async function handleTrack(e: React.FormEvent) {
    e.preventDefault();
    if (!reportId.trim()) return;

    setSearching(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch(`/api/incidents/${reportId.trim()}`);
      const json = await res.json();

      if (!res.ok || !json.success || !json.data?.incident) {
        throw new Error(
          json.error || `No registered complaint found matching ID "${reportId.trim()}". Please check your reference code.`
        );
      }

      setResult(json.data.incident);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  return (
    <section id="track" className="py-24 bg-[#1b412c] text-[#f5f5e9] border-t border-[#235338]">
      <div className="max-w-4xl mx-auto px-6 lg:px-12">
        {/* Eyebrow */}
        <div className="text-[11px] font-bold tracking-[0.25em] text-[#a3b899] uppercase font-mono mb-3">
          TRACK MY COMPLAINT
        </div>

        {/* Headline */}
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-4">
          Enter your report ID.
        </h2>

        {/* Subtitle matching reference */}
        <p className="text-sm text-[#b8c7b8] mb-8 max-w-xl">
          This page is the first place to look up your report. Enter the report ID to review its recorded status.
        </p>

        {/* Form */}
        <form onSubmit={handleTrack} className="max-w-md space-y-4">
          <div>
            <label className="block text-xs font-mono uppercase text-[#a3b899] mb-2">
              Complaint / Report ID
            </label>
            <input
              type="text"
              value={reportId}
              onChange={(e) => setReportId(e.target.value)}
              placeholder="e.g. inc-demo-1 or ENV-2026-00124"
              required
              className="w-full px-4 py-3 rounded-xl bg-[#143222] border border-[#285d40] text-white placeholder-[#7e977e] focus:outline-none focus:border-[#d5e9a0] text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={searching}
            className="w-full py-3.5 rounded-xl bg-[#cce3b2] hover:bg-[#d8edbf] text-[#123024] font-bold text-xs uppercase tracking-wider transition-all shadow-sm cursor-pointer"
          >
            {searching ? 'Looking up record...' : 'Track Report'}
          </button>
        </form>

        {/* Error message */}
        {error && (
          <div className="mt-6 p-4 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs max-w-md">
            {error}
          </div>
        )}

        {/* Result Card */}
        {result && (
          <div className="mt-8 p-6 rounded-2xl bg-[#143222] border border-[#2f6847] max-w-lg space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase tracking-wider text-[#a3b899]">
                Report #{result.id}
              </span>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#214c33] text-[#d5e9a0] capitalize border border-[#2f6847]">
                {result.status.replace('_', ' ')}
              </span>
            </div>

            <div>
              <h4 className="text-base font-bold text-white mb-1">
                {result.title}
              </h4>
              <p className="text-xs text-[#cbd6cb]">
                {result.description || 'Visual observation reported to local monitoring node.'}
              </p>
            </div>

            <div className="text-xs text-[#a3b899] pt-2 border-t border-[#235338] flex justify-between items-center">
              <span>{result.locationName}</span>
              <span>Pollutant: {result.pollutant}</span>
            </div>

            <div className="pt-2">
              <Link
                href={`/cases/${result.id}`}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#d5e9a0] hover:underline"
              >
                <span>View Full Case File & Timeline</span>
                <span>→</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

