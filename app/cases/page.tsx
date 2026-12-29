'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Incident } from '@/lib/types';
import { useAuth } from '@/lib/AuthContext';
import { api } from '@/lib/api';
import { OfficerQueueView } from '@/components/officer/OfficerQueueView';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatDateOnly } from '@/lib/format';

function statusBadgeCls(status: string): string {
  if (status === 'under_review') return 'bg-[#FBE6B8] text-[#6B4A08]';
  if (status === 'action_taken') return 'bg-[#D6E7FA] text-[#1B4A82]';
  if (status === 'closed') return 'bg-[#C8F0DA] text-[#104A2E]';
  return 'bg-[#E9EFEA] text-[#3B5247]';
}

function ResidentReportsView() {
  const router = useRouter();
  const { user } = useAuth();
  const [reports, setReports] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(Boolean(user));
  const [error, setError] = useState<string | null>(null);
  const [trackId, setTrackId] = useState('');

  const loadMine = () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    api<Incident[]>('/api/me/incidents')
      .then((res) => setReports(res || []))
      .catch((err) => setError((err as Error).message || 'Could not load your reports.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-[0.16em] text-[#087C68] font-semibold">
            Personal Case History
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#103C32] mt-0.5">My Reports</h1>
          <p className="text-sm text-[#5B7066]">
            Only complaints submitted under your verified account appear here.
          </p>
        </div>
        <Link
          href="/report"
          className="inline-flex items-center justify-center rounded-full bg-[#FFB67D] hover:bg-[#ffa863] px-5 py-2.5 text-sm font-semibold text-[#103C32] transition shrink-0"
        >
          + Report issue
        </Link>
      </div>

      {/* Track by Reference ID */}
      <Card className="p-4 bg-white border-[#DCE7DF] rounded-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (trackId.trim()) {
              router.push(`/cases/${encodeURIComponent(trackId.trim())}`);
            }
          }}
          className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center"
        >
          <label htmlFor="track-ref-id" className="text-xs font-semibold text-[#103C32] shrink-0">
            Track by Reference ID:
          </label>
          <input
            id="track-ref-id"
            type="text"
            value={trackId}
            onChange={(e) => setTrackId(e.target.value)}
            placeholder="Paste case reference UUID…"
            className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#D5E1DA] bg-white text-[#103C32]"
          />
          <button
            type="submit"
            disabled={!trackId.trim()}
            className="px-4 py-2 rounded-full bg-[#103C32] text-white text-xs font-semibold disabled:opacity-40"
          >
            Look up →
          </button>
        </form>
      </Card>

      {!user ? (
        <Card className="p-8 bg-white border-[#DCE7DF] rounded-2xl text-center space-y-3">
          <h2 className="text-lg font-semibold text-[#103C32]">Sign in to view your private reports</h2>
          <p className="text-sm text-[#5B7066]">
            Guest submissions can still be tracked above using their reference ID.
          </p>
          <Link
            href="/login"
            className="inline-block px-5 py-2 rounded-full bg-[#103C32] text-white text-xs font-semibold"
          >
            Sign in →
          </Link>
        </Card>
      ) : loading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <ErrorBanner message={error} onRetry={loadMine} />
      ) : reports.length === 0 ? (
        <EmptyState
          title="No personal reports yet"
          body="Submit an air, waste, noise, or water observation to track its progress here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {reports.map((inc) => (
            <Link key={inc.id} href={`/cases/${encodeURIComponent(inc.id)}`} className="block">
              <Card className="p-4 bg-white border-[#DCE7DF] hover:border-[#087C68] rounded-2xl transition flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`px-2.5 py-0.5 rounded-full font-semibold capitalize ${statusBadgeCls(inc.status)}`}>
                      {inc.status.replace('_', ' ')}
                    </span>
                    <span className="uppercase tracking-wider text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF5F1] text-[#103C32]">
                      {inc.category}
                    </span>
                    <span className="text-[#6B8076]">{formatDateOnly(inc.createdAt)}</span>
                  </div>
                  <div className="font-semibold text-[#103C32]">{inc.title}</div>
                  <div className="text-xs text-[#5B7066]">{inc.locationName}</div>
                </div>
                <span className="text-xs font-semibold text-[#087C68] shrink-0">View updates →</span>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CasesPage() {
  const { user, role, authState, loading } = useAuth();

  if (loading || (user && authState === 'checking')) {
    return (
      <div className="space-y-3 py-6">
        <Skeleton className="h-12 w-64 rounded-xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    );
  }

  if (user && authState === 'verified' && (role === 'officer' || role === 'admin')) {
    return (
      <Suspense fallback={<Skeleton className="h-80 w-full rounded-2xl" />}>
        <OfficerQueueView />
      </Suspense>
    );
  }

  return <ResidentReportsView />;
}
