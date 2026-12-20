'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { PublicTrackSummary } from '@/lib/types';

export function AirtraceTrackComplaint() {
  const [reportId, setReportId] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicTrackSummary | null>(null);

  async function handleTrack(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = reportId.trim();
    if (!trimmed) return;

    setSearching(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch(`/api/incidents/${encodeURIComponent(trimmed)}/track`);
      const json = (await res.json()) as {
        success?: boolean;
        data?: PublicTrackSummary;
        error?: string;
      };

      if (!res.ok || !json.success || !json.data) {
        throw new Error(
          json.error ||
            `No registered complaint found matching ID "${trimmed}". Please check your reference code.`
        );
      }

      setResult(json.data);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  return (
    <section id="track" className="py-24 bg-[#1b412c] text-[#f5f5e9] border-t border-[#235338]">
      <div className="max-w-4xl mx-auto px-6 lg:px-12">
        <div className="text-[11px] font-bold tracking-[0.25em] text-[#d7e5d0] uppercase font-mono mb-3">
          TRACK MY COMPLAINT
        </div>

        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-4">
          Enter your report ID.
        </h2>

        <p className="text-sm text-[#d7e5d0] mb-8 max-w-xl">
          Enter your reference ID to check public status progress. Private descriptions, photos, and internal officer notes remain hidden.
        </p>

        <form onSubmit={handleTrack} className="max-w-md space-y-4">
          <div>
            <label htmlFor="landing-track-id" className="block text-xs font-mono uppercase text-[#d7e5d0] mb-2">
              Complaint / Report ID
            </label>
            <input
              id="landing-track-id"
              type="text"
              value={reportId}
              onChange={(e) => setReportId(e.target.value)}
              placeholder="Paste your case reference UUID"
              required
              className="w-full px-4 py-3 rounded-xl bg-[#143222] border border-[#285d40] text-white placeholder-[#93aa93] focus:outline-none focus:border-[#d5e9a0] text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={searching}
            className="w-full py-3.5 rounded-xl bg-[#cce3b2] hover:bg-[#d8edbf] text-[#123024] font-bold text-xs uppercase tracking-wider transition-all shadow-sm cursor-pointer disabled:opacity-60"
          >
            {searching ? 'Looking up record...' : 'Track Report'}
          </button>
        </form>

        {error && (
          <div role="alert" className="mt-6 p-4 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs max-w-md">
            {error}
          </div>
        )}

        {result && (
          <div className="mt-8 p-6 rounded-2xl bg-[#143222] border border-[#2f6847] max-w-lg space-y-4 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-[#d7e5d0] truncate">
                Ref #{result.id}
              </span>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#214c33] text-[#d5e9a0] capitalize border border-[#2f6847] shrink-0">
                {result.status.replace('_', ' ')}
              </span>
            </div>

            <div>
              <h4 className="text-base font-bold text-white mb-1">{result.title}</h4>
              <p className="text-xs text-[#cbd6cb]">
                Category: <span className="uppercase">{result.category}</span> · Area: {result.areaLabel}
              </p>
            </div>

            <div className="pt-2 border-t border-[#235338]">
              <Link
                href={`/cases/${encodeURIComponent(result.id)}`}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#d5e9a0] hover:underline"
              >
                <span>Open Progress View</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
