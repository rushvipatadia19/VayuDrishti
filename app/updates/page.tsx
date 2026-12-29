'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { PublicIncidentSummary } from '@/lib/types';
import type { NewsItem } from '@/app/api/news/route';
import { formatDateOnly } from '@/lib/format';
import { safeHttpUrl } from '@/lib/safeUrl';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';

function UpdatesViewInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab: 'community' | 'bulletins' =
    searchParams.get('tab') === 'bulletins' ? 'bulletins' : 'community';

  const [community, setCommunity] = useState<PublicIncidentSummary[]>([]);
  const [bulletins, setBulletins] = useState<NewsItem[]>([]);
  const [feedUnavailable, setFeedUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      fetch('/api/incidents').then((r) => r.json()).catch(() => null),
      fetch('/api/news').then((r) => r.json()).catch(() => null),
    ])
      .then(([incJson, newsJson]) => {
        if (incJson?.success && Array.isArray(incJson.data)) {
          setCommunity(incJson.data);
        } else if (tab === 'community') {
          setError('Community reports are currently unavailable.');
        }
        if (newsJson?.success && Array.isArray(newsJson.data)) {
          setBulletins(newsJson.data);
          setFeedUnavailable(typeof newsJson.message === 'string' && newsJson.message.toLowerCase().includes('unavailable'));
        } else {
          setFeedUnavailable(true);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchTab = (next: 'community' | 'bulletins') => {
    router.replace(`/updates?tab=${next}`, { scroll: false });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-[#087C68] font-semibold">
            Public Information
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#103C32] mt-0.5">
            {tab === 'bulletins' ? 'Official Bulletins' : 'Community Reports'}
          </h1>
          <p className="text-sm text-[#5B7066]">
            {tab === 'bulletins'
              ? 'Public press releases and advisories retrieved from official sources.'
              : 'Anonymized public summaries of reported concerns across the workspace. Private reporter details and exact addresses are hidden.'}
          </p>
        </div>
        <Link href="/overview" className="text-xs font-semibold text-[#087C68] hover:underline">
          ← Back to Overview
        </Link>
      </div>

      <div className="inline-flex rounded-full bg-white border border-[#DCE7DF] p-1 gap-1" role="tablist" aria-label="Updates view">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'community'}
          onClick={() => switchTab('community')}
          className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
            tab === 'community' ? 'bg-[#103C32] text-white' : 'text-[#4F665B] hover:text-[#103C32]'
          }`}
        >
          Community reports ({community.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'bulletins'}
          onClick={() => switchTab('bulletins')}
          className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
            tab === 'bulletins' ? 'bg-[#103C32] text-white' : 'text-[#4F665B] hover:text-[#103C32]'
          }`}
        >
          Bulletins ({bulletins.length})
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : tab === 'bulletins' ? (
        bulletins.length === 0 ? (
          <div className="rounded-xl bg-white border border-[#DCE7DF] p-8 text-center text-sm text-[#4A5F55]">
            {feedUnavailable
              ? 'The official PIB bulletin feed is currently unavailable. Please retry later.'
              : 'No air-quality bulletins matched today.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {bulletins.map((item) => {
              const href = safeHttpUrl(item.url);
              const content = (
                <>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#087C68] font-semibold">
                    <span>{item.source}</span>
                    <span className="text-[#4A5F55] font-normal">{formatDateOnly(item.publishedAt)}</span>
                  </div>
                  <h2 className="text-sm font-semibold text-[#103C32]">{item.title}</h2>
                  {href && <div className="text-xs text-[#087C68] font-medium">Read official release ↗</div>}
                </>
              );
              return href ? (
                <a
                  key={item.id}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-white border border-[#DCE7DF] hover:border-[#087C68] p-5 transition space-y-2 block shadow-xs"
                >
                  {content}
                </a>
              ) : (
                <div
                  key={item.id}
                  className="rounded-xl bg-white border border-[#DCE7DF] p-5 space-y-2 shadow-xs"
                >
                  {content}
                </div>
              );
            })}
          </div>
        )
      ) : community.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#DCE7DF] p-8 text-center text-sm text-[#5B7066]">
          No public community summaries are currently available.
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-[#DCE7DF] divide-y divide-[#EEF3EF] shadow-xs overflow-hidden">
          {community.map((inc) => (
            <Link
              key={inc.id}
              href={`/cases/${encodeURIComponent(inc.id)}`}
              className="p-4 hover:bg-[#F7FAF8] flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#103C32] truncate">{inc.title}</div>
                <div className="text-xs text-[#5B7066] mt-0.5">
                  {inc.areaLabel} · {inc.category === 'waste' ? 'Waste & land' : inc.category} · {formatDateOnly(inc.createdAt)}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#EFF5F1] text-[#103C32] capitalize shrink-0 self-start sm:self-center">
                {inc.status.replace('_', ' ')}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function UpdatesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
      <UpdatesViewInner />
    </Suspense>
  );
}
