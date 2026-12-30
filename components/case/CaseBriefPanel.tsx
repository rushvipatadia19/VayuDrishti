'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/Button';

interface BriefResult {
  narrative: string | null;
  modelAvailable: boolean;
  cached: boolean;
  missingObservations: string[];
  contradictions: string[];
  suggestions: string[];
  sources: { id: string; type: string; title: string; url?: string }[];
}

/** Officer AI decision-support brief. Deterministic factual view is always returned. */
export function CaseBriefPanel({ incidentId }: { incidentId: string }) {
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<BriefResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<BriefResult>(`/api/incidents/${encodeURIComponent(incidentId)}/brief`, { method: 'POST' });
      setData(res);
    } catch (err) {
      setError((err as Error).message || 'Could not generate brief.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#E3EBE5] space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="font-semibold text-[#103C32]">Officer decision-support brief</div>
          <div className="text-[11px] text-[#5B7066]">Uses this case&apos;s records and approved standards only. Advisory, not a compliance decision.</div>
        </div>
        <Button type="button" onClick={generate} disabled={busy} className="bg-[#103C32] text-white text-xs px-3 py-1.5 rounded-full shrink-0">
          {busy ? 'Building…' : 'Generate brief'}
        </Button>
      </div>
      {error && <div role="alert" className="text-rose-800">{error}</div>}
      {data && (
        <div className="space-y-2 text-[#355246]">
          {data.narrative ? (
            <p className="whitespace-pre-wrap">{data.narrative}</p>
          ) : (
            <p className="text-[#5B7066]">
              {data.modelAvailable ? 'Model narrative was suppressed because it contained numbers not present in the case records. The verified facts are below.' : 'No language model is configured. Deterministic brief is shown.'}
            </p>
          )}
          {data.missingObservations.length > 0 && (
            <div><span className="font-semibold">Missing data:</span> {data.missingObservations.join(' ')}</div>
          )}
          {data.contradictions.length > 0 && (
            <div><span className="font-semibold">Cautions:</span> {data.contradictions.join(' ')}</div>
          )}
          {data.suggestions.length > 0 && (
            <div><span className="font-semibold">Suggested next steps:</span> {data.suggestions.join(' ')}</div>
          )}
          <div className="text-[11px] text-[#5B7066]">
            Sources: {data.sources.map((s) => s.title).join(' · ')} {data.cached ? '· cached for identical inputs' : ''}
          </div>
        </div>
      )}
    </div>
  );
}
