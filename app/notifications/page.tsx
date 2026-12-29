'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';
import { api } from '@/lib/api';
import type { NotificationItem } from '@/lib/types';
import { formatDateTime } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';

export default function NotificationsPage() {
  const { user, authState, loading: authLoading } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    if (!user || authState !== 'verified') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    api<{ items: NotificationItem[]; unreadCount: number }>('/api/notifications')
      .then((res) => {
        setItems(res.items || []);
        setUnreadCount(res.unreadCount || 0);
      })
      .catch((err) => setError((err as Error).message || 'Could not load notifications.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!authLoading) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, authState, authLoading]);

  async function markOneRead(id: string) {
    try {
      const res = await api<{ items?: NotificationItem[]; unreadCount?: number }>('/api/notifications', {
        method: 'PATCH',
        body: JSON.stringify({ ids: [id] }),
      });
      if (Array.isArray(res.items)) setItems(res.items);
      if (typeof res.unreadCount === 'number') setUnreadCount(res.unreadCount);
    } catch {
      // keep existing state on error
    }
  }

  async function markAllRead() {
    setBusy(true);
    try {
      await api('/api/notifications', { method: 'PATCH', body: JSON.stringify({}) });
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (err) {
      setError((err as Error).message || 'Failed to mark notifications as read.');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) {
    return <Skeleton className="h-64 w-full rounded-xl" />;
  }

  if (!user) {
    return (
      <Card className="max-w-lg mx-auto my-12 p-8 text-center space-y-4 bg-white border-[#DCE7DF] rounded-xl">
        <h1 className="text-xl font-semibold text-[#103C32]">Sign in to view notifications</h1>
        <p className="text-sm text-[#4A5F55]">
          Notifications show status updates, task assignments, and actions on your permitted cases.
        </p>
        <Link
          href="/login"
          className="inline-block px-5 py-2.5 rounded-full bg-[#103C32] text-white text-sm font-semibold hover:bg-[#0c2f27] transition"
        >
          Sign in →
        </Link>
      </Card>
    );
  }

  const visible = filter === 'unread' ? items.filter((n) => !n.read) : items;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-[0.14em] text-[#087C68] font-semibold">
            Inbox
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#103C32] mt-0.5">
            Notifications
          </h1>
          <p className="text-sm text-[#4A5F55]">
            {unreadCount > 0 ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}.` : 'All caught up.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-white border border-[#DCE7DF] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3.5 py-1.5 rounded-full transition ${
                filter === 'all' ? 'bg-[#103C32] text-white' : 'text-[#4A5F55] hover:text-[#103C32]'
              }`}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3.5 py-1.5 rounded-full transition ${
                filter === 'unread' ? 'bg-[#103C32] text-white' : 'text-[#4A5F55] hover:text-[#103C32]'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={markAllRead}
              className="px-4 py-1.5 rounded-full border border-[#C8DDD0] bg-white text-xs font-semibold text-[#103C32] hover:bg-[#EAF6F0] disabled:opacity-50 transition"
            >
              Mark all read
            </button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      ) : visible.length === 0 ? (
        <Card className="p-8 bg-white border-[#DCE7DF] rounded-xl text-center text-sm text-[#4A5F55]">
          {filter === 'unread' ? 'No unread notifications right now.' : 'No notifications yet.'}
        </Card>
      ) : (
        <Card className="bg-white border-[#DCE7DF] rounded-xl overflow-hidden divide-y divide-[#EDF3EF]">
          {visible.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                n.read ? 'bg-white' : 'bg-[#F0FAF5]'
              }`}
            >
              <Link
                href={`/cases/${encodeURIComponent(n.incidentId)}`}
                onClick={() => {
                  if (!n.read) void markOneRead(n.id);
                }}
                className="flex items-start gap-3 min-w-0 flex-1 group"
              >
                <span
                  className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${
                    n.read ? 'bg-[#C8DDD0]' : 'bg-[#087C68]'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className={`text-sm ${n.read ? 'text-[#355246]' : 'font-semibold text-[#103C32]'} group-hover:underline`}>
                    {n.message}
                  </div>
                  <div className="text-xs text-[#4A5F55] flex flex-wrap items-center gap-2">
                    <span className="capitalize">{n.kind.replace('_', ' ')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatDateTime(n.createdAt)}</span>
                  </div>
                </div>
              </Link>

              <div className="flex items-center gap-2 shrink-0 pl-5 sm:pl-0">
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => markOneRead(n.id)}
                    className="px-3 py-1 rounded-full border border-[#C8DDD0] text-xs font-medium text-[#103C32] hover:bg-white transition"
                  >
                    Mark read
                  </button>
                )}
                <Link
                  href={`/cases/${encodeURIComponent(n.incidentId)}`}
                  onClick={() => {
                    if (!n.read) void markOneRead(n.id);
                  }}
                  className="text-xs font-semibold text-[#087C68] hover:underline"
                >
                  View case →
                </Link>
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
