'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type {
  Analysis,
  CaseEvent,
  CaseEvidence,
  CaseMeasurement,
  CorrectiveAction,
  Incident,
  IncidentResearch,
  PublicTrackSummary,
  Reading,
} from '@/lib/types';
import { useAuth } from '@/lib/AuthContext';
import { api } from '@/lib/api';
import { CaseView } from '@/components/case/CaseView';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { formatDateTime } from '@/lib/format';

type CasePayload =
  | {
      viewerScope: 'public';
      track: PublicTrackSummary;
    }
  | {
      viewerScope: 'owner' | 'officer';
      incident: Incident;
      events: CaseEvent[];
      analysis: Analysis | null;
      research: IncidentResearch | null;
      readings: Reading[];
      measurements?: CaseMeasurement[];
      tasks: CorrectiveAction[];
      tasksSchemaReady: boolean;
      evidence: CaseEvidence[];
      evidenceSchemaReady: boolean;
    };

/**
 * Safe authenticated client shell for /cases/[id].
 * Never serializes private case records, notes, readings, or research into unauthenticated SSR/RSC HTML.
 */
export default function CasePage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const { user, loading: authLoading } = useAuth();

  const [payload, setPayload] = useState<CasePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCase = (silent = false) => {
    if (!id) return;
    if (!silent) setLoading(true);
    setError(null);
    api<CasePayload>(`/api/incidents/${encodeURIComponent(id)}`)
      .then((res) => setPayload(res))
      .catch((err) => {
        if (!silent) {
          setError((err as Error).message || 'Could not load case record.');
          setPayload(null);
        }
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
  };

  useEffect(() => {
    if (authLoading) return;
    loadCase();
    // Re-fetch strictly whenever the authenticated identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, authLoading, user?.id]);

  if (authLoading || loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !payload) {
    return (
      <div className="space-y-4">
        <ErrorBanner message={error || 'Case not found.'} onRetry={loadCase} />
        <Link href="/cases" className="text-sm font-medium text-[#087C68] hover:underline">
          ← Back to cases
        </Link>
      </div>
    );
  }

  // Public / Non-owner safe tracking card (never reveals private notes, coords, photos, or narratives)
  if (payload.viewerScope === 'public') {
    const { track } = payload;
    return (
      <div className="max-w-2xl mx-auto space-y-5">
        <Link href="/" className="text-xs font-medium text-[#087C68] hover:underline">
          ← Back to VayuDrishti
        </Link>

        <Card className="p-6 bg-white border-[#DCE7DF] rounded-[24px] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-[#5B7066]">REF: {track.id}</span>
            <span className="px-3 py-1 rounded-full bg-[#E9EFEA] text-[#103C32] font-semibold capitalize">
              {track.status.replace('_', ' ')}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full bg-[#EFF5F1] text-[#087C68]">
              {track.category}
            </span>
            <h1 className="text-2xl font-serif text-[#103C32] mt-2">{track.title}</h1>
            <p className="text-xs text-[#5B7066] mt-1">
              General area: {track.areaLabel} · Submitted {formatDateTime(track.createdAt)}
            </p>
          </div>

          <div className="pt-3 border-t border-[#E9EFEA] space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5B7066]">
              Public Progress Updates
            </h2>
            {track.publicUpdates.length === 0 ? (
              <p className="text-xs text-[#6B8076]">No public status updates recorded yet.</p>
            ) : (
              <ol className="space-y-2">
                {track.publicUpdates.map((u) => (
                  <li key={u.id} className="p-3 rounded-xl bg-[#F7FAF8] border border-[#E3EBE5] text-xs flex justify-between gap-2">
                    <span className="font-medium text-[#103C32]">{u.summary}</span>
                    <time className="text-[#6B8076] shrink-0">{formatDateTime(u.createdAt)}</time>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="pt-2 text-xs text-[#5B7066] bg-[#F6F8F5] rounded-xl p-3 border border-[#E3EBE5]">
            Private details, attached photos, and internal officer notes are hidden in public tracking view.{' '}
            <Link href="/login" className="font-semibold text-[#087C68] underline">
              Sign in
            </Link>{' '}
            with the reporting account or an authorized officer account to view permitted details.
          </div>
        </Card>
      </div>
    );
  }

  return (
    <CaseView
      viewerScope={payload.viewerScope}
      initialIncident={payload.incident}
      initialEvents={payload.events}
      initialAnalysis={payload.analysis}
      initialResearch={payload.research}
      readings={payload.readings}
      measurements={payload.measurements || []}
      initialTasks={payload.tasks}
      tasksSchemaReady={payload.tasksSchemaReady}
      initialEvidence={payload.evidence}
      evidenceSchemaReady={payload.evidenceSchemaReady}
      onRefresh={() => loadCase(true)}
    />
  );
}
