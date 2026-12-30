'use client';

import React, { useEffect, useState } from 'react';
import type { CaseEvidence, Incident } from '@/lib/types';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EvidenceUploader } from './EvidenceUploader';

interface ResolutionRow {
  id: string;
  evidenceId: string;
  submittedBy: string;
  submittedAt: string;
  summary: string;
  outcome: string;
  reason: string | null;
  reviewedAt: string | null;
  versionAtSubmission: number;
}

interface ImpactResult {
  available: boolean;
  reason?: string;
  baseline?: number;
  followUp?: number;
  delta?: number;
  percentChange?: number | null;
  coverage?: number;
  matched?: number;
  sampleSize?: number;
  note?: string;
}

interface Props {
  incident: Incident;
  evidence: CaseEvidence[];
  isOfficer: boolean;
  isOwner: boolean;
  onRefresh: () => void;
}

export function CaseResolutionPanel({ incident, evidence, isOfficer, isOwner, onRefresh }: Props) {
  const { user } = useAuth();
  const [resolutions, setResolutions] = useState<ResolutionRow[]>([]);
  const [impact, setImpact] = useState<ImpactResult | null>(null);
  const [note, setNote] = useState('');
  const [proofId, setProofId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);

  const isAdmin = user?.app_metadata?.demo ? false : false; // role resolved on server; UI uses isOfficer plus endpoint checks
  const isDemo = Boolean(incident.isDemo);

  useEffect(() => {
    if (isDemo) {
      setSupported(false);
      return;
    }
    let active = true;
    Promise.all([
      api<{ resolutions: ResolutionRow[] }>(`/api/incidents/${encodeURIComponent(incident.id)}/resolution`).catch(() => ({ resolutions: [] })),
      api<ImpactResult>(`/api/incidents/${encodeURIComponent(incident.id)}/impact`).catch(() => ({ available: false, reason: 'Comparison unavailable.' })),
    ])
      .then(([res, imp]) => {
        if (!active) return;
        setResolutions(res.resolutions || []);
        setImpact(imp);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [incident.id, incident.status, incident.version, isDemo]);

  const pending = resolutions.find((r) => r.outcome === 'pending') || null;
  const proofOptions = evidence.filter((e) => e.mediaType.startsWith('image/'));

  async function act(action: 'submit' | 'confirmed' | 'disputed' | 'admin_verified' | 'withdrawn') {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api(`/api/incidents/${encodeURIComponent(incident.id)}/resolution`, {
        method: 'POST',
        body: JSON.stringify({
          version: incident.version ?? 1,
          action,
          note: note.trim() || (action === 'withdrawn' ? 'Proof withdrawn for resubmission' : ''),
          proofEvidenceId: action === 'submit' ? proofId || null : undefined,
        }),
      });
      setNote('');
      setMessage('Resolution updated.');
      onRefresh();
      const res = await api<{ resolutions: ResolutionRow[] }>(`/api/incidents/${encodeURIComponent(incident.id)}/resolution`).catch(() => ({ resolutions: [] }));
      setResolutions(res.resolutions || []);
    } catch (err) {
      setError((err as Error).message || 'Could not update resolution.');
    } finally {
      setBusy(false);
    }
  }

  const isSubmitter = user ? pending?.submittedBy === user.id : false;

  return (
    <Card className="p-5 bg-white border-[#DCE7DF] rounded-2xl space-y-4" >
      <div>
        <h2 className="text-sm font-semibold text-[#103C32]">Corrective action proof &amp; confirmation</h2>
        <p className="text-xs text-[#5B7066]">
          Closure needs after-photo proof and resident confirmation (or independent admin review for unclaimed guest reports). A photo alone does not prove chemical improvement.
        </p>
      </div>

      {!supported ? (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
          This demo workspace does not support private proof uploads. Direct closure is blocked here; use the live proof flow for closure.
        </p>
      ) : (
        <>
          {error && <div role="alert" className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">{error}</div>}
          {message && <div role="status" className="p-2.5 rounded-xl bg-[#EAF6F0] border border-[#C8DDD0] text-xs text-[#103C32]">{message}</div>}

          {impact && (
            <div className="p-3 rounded-xl bg-[#F7FAF8] border border-[#E3EBE5] text-xs space-y-1">
              <div className="font-semibold text-[#103C32]">Before / after comparison</div>
              {impact.available ? (
                <>
                  <div className="text-[#355246]">
                    Baseline case mean {impact.baseline?.toFixed(1)} → follow-up {impact.followUp?.toFixed(1)} (absolute change {impact.delta !== undefined ? impact.delta.toFixed(1) : '—'}{impact.percentChange !== null && impact.percentChange !== undefined ? `, ${impact.percentChange.toFixed(1)}%` : ', % not shown at zero baseline'}).
                  </div>
                  <div className="text-[#5B7066]">Matched windows: {impact.matched}, coverage {impact.coverage !== undefined ? Math.round(impact.coverage * 100) : '—'}%, samples {impact.sampleSize ?? '—'}. {impact.note}</div>
                </>
              ) : (
                <div className="text-[#5B7066]">Insufficient evidence for comparison: {impact.reason}</div>
              )}
            </div>
          )}

          {isOfficer && incident.status === 'action_taken' && !pending && (
            <div className="space-y-2.5 border-t border-[#EEF3EF] pt-3">
              <div className="text-xs font-semibold text-[#103C32]">Submit after-photo proof (assigned staff/admin)</div>
              {proofOptions.length === 0 ? (
                <EvidenceUploader
                  incidentId={incident.id}
                  purpose="resolution"
                  label="Upload after-photo"
                  onUploaded={(ev) => {
                    setProofId(ev.id);
                    onRefresh();
                  }}
                />
              ) : (
                <select
                  aria-label="After-photo proof"
                  value={proofId}
                  onChange={(e) => setProofId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#D5E1DA] bg-white"
                >
                  <option value="">Uploaded images — choose an after-photo</option>
                  {proofOptions.map((e) => (
                    <option key={e.id} value={e.id}>{e.originalName}</option>
                  ))}
                </select>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <EvidenceUploader incidentId={incident.id} purpose="resolution" label="Add another photo" onUploaded={() => onRefresh()} />
              </div>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Summary of the corrective action and observed result…"
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-[#D5E1DA] bg-white"
              />
              <Button type="button" disabled={busy || !note.trim() || note.trim().length < 3} onClick={() => act('submit')} className="bg-[#103C32] text-white text-xs px-3.5 py-2 rounded-full">
                {busy ? 'Submitting…' : 'Submit proof for confirmation'}
              </Button>
            </div>
          )}

          {pending && (
            <div className="space-y-2.5 border-t border-[#EEF3EF] pt-3 text-xs">
              <div className="font-semibold text-[#103C32]">Pending confirmation</div>
              <p className="text-[#355246]">{pending.summary}</p>
              <p className="text-[#5B7066]">Submitted {new Date(pending.submittedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
              {isOwner && !isSubmitter && (
                <>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Add a note (required for Still unresolved)…"
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-[#D5E1DA] bg-white"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" disabled={busy || note.trim().length < 3} onClick={() => act('confirmed')} className="bg-[#103C32] text-white text-xs px-3.5 py-2 rounded-full">
                      Confirm resolution
                    </Button>
                    <Button type="button" disabled={busy || note.trim().length < 3} onClick={() => act('disputed')} variant="secondary" className="text-xs px-3.5 py-2 rounded-full">
                      Still unresolved
                    </Button>
                  </div>
                </>
              )}
              {isOfficer && !isSubmitter && !incident.reporterId && (
                <>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Independent admin verification reason…"
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-[#D5E1DA] bg-white"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" disabled={busy || note.trim().length < 3} onClick={() => act('admin_verified')} className="bg-[#103C32] text-white text-xs px-3.5 py-2 rounded-full">
                      Independently verify (admin)
                    </Button>
                  </div>
                </>
              )}
              {isOfficer && (isSubmitter || user?.app_metadata?.provider) && (
                <Button type="button" disabled={busy} onClick={() => act('withdrawn')} variant="secondary" className="text-xs px-3.5 py-2 rounded-full">
                  Withdraw stale proof
                </Button>
              )}
            </div>
          )}

          {resolutions.length > 0 && (
            <div className="border-t border-[#EEF3EF] pt-3">
              <div className="text-xs font-semibold text-[#103C32] mb-1.5">Resolution history</div>
              <ul className="space-y-1.5 text-xs">
                {resolutions.map((r) => (
                  <li key={r.id} className="rounded-lg bg-[#F7FAF8] border border-[#E3EBE5] p-2">
                    <span className="font-semibold capitalize text-[#103C32]">{r.outcome.replace('_', ' ')}</span> · {new Date(r.submittedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    <div className="text-[#4A5F55]">{r.summary}{r.reason ? ` — Reviewer: ${r.reason}` : ''}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
