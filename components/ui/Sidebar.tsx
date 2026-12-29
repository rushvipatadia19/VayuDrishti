'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { useAssistant } from '@/components/ui/SiteShell';
import { api } from '@/lib/api';
import type { NotificationItem } from '@/lib/types';

interface NavItem {
  id: string;
  href?: string;
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  nested?: boolean;
}

function Icon({ d }: { d: string }) {
  return (
    <svg
      className="w-[18px] h-[18px] shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

function SidebarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, displayName: ctxName, role, authState, isDemoSession, loading, signOut } = useAuth();
  const { openAssistant } = useAssistant();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const tab = searchParams.get('tab') || '';
  const assigned = searchParams.get('assigned') || '';

  // Never show officer navigation until server role verification completes
  const isOfficerOrAdmin =
    Boolean(user) && !loading && authState === 'verified' && (role === 'officer' || role === 'admin');

  // Escape & focus management for mobile drawer
  useEffect(() => {
    if (drawerOpen) {
      closeBtnRef.current?.focus();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (notifOpen) {
          setNotifOpen(false);
        } else if (drawerOpen) {
          setDrawerOpen(false);
          menuBtnRef.current?.focus();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, notifOpen]);

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname, tab, assigned]);

  // Fetch scoped notifications for real or isolated demo accounts
  useEffect(() => {
    if (!user || authState !== 'verified') {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    let active = true;
    api<{ items: NotificationItem[]; unreadCount: number }>('/api/notifications')
      .then((res) => {
        if (!active) return;
        setNotifications(res.items || []);
        setUnreadCount(res.unreadCount || 0);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [user, authState, pathname]);

  async function markOneRead(id: string) {
    try {
      const res = await api<{ items?: NotificationItem[]; unreadCount?: number }>('/api/notifications', {
        method: 'PATCH',
        body: JSON.stringify({ ids: [id] }),
      });
      if (Array.isArray(res.items)) setNotifications(res.items);
      if (typeof res.unreadCount === 'number') setUnreadCount(res.unreadCount);
    } catch {
      // keep current state on error
    }
  }

  async function markAllRead() {
    try {
      await api('/api/notifications', { method: 'PATCH', body: JSON.stringify({}) });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // keep current state on error
    }
  }

  const closeDrawer = () => {
    setDrawerOpen(false);
    menuBtnRef.current?.focus();
  };

  // Single route config — guarantees at most ONE active destination
  const isCases = pathname === '/cases';
  const isCaseDetail = pathname.startsWith('/cases/');
  const isOfficerAssigned = isCases && assigned === 'me';
  const isOfficerNeedsAction = isCases && tab === 'needs_action' && !isOfficerAssigned;
  const isOfficerQueueRoot = (isCases && !isOfficerAssigned && !isOfficerNeedsAction) || isCaseDetail;

  const primaryItems: NavItem[] = isOfficerOrAdmin
    ? [
        {
          id: 'overview',
          href: '/overview',
          label: 'Overview',
          icon: <Icon d="M4 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />,
          active: pathname === '/overview',
        },
        {
          id: 'queue',
          href: '/cases',
          label: 'Case queue',
          icon: <Icon d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />,
          active: isOfficerQueueRoot,
        },
        {
          id: 'assigned-me',
          href: '/cases?tab=active&assigned=me',
          label: 'Assigned to me',
          icon: <Icon d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />,
          active: isOfficerAssigned,
          nested: true,
        },
        {
          id: 'needs-action',
          href: '/cases?tab=needs_action',
          label: 'Needs action',
          icon: <Icon d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-3L13.73 4c-.77-1.33-2.69-1.33-3.46 0L3.34 16c-.77 1.33.19 3 1.73 3z" />,
          active: isOfficerNeedsAction,
          nested: true,
        },
        {
          id: 'monitoring',
          href: '/monitoring',
          label: 'Monitoring',
          icon: <Icon d="M3 12h3l3-7 4 14 3-7h5" />,
          active: pathname === '/monitoring',
        },
        {
          id: 'compliance',
          href: '/compliance',
          label: 'Compliance library',
          icon: <Icon d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />,
          active: pathname === '/compliance',
        },
        {
          id: 'report',
          href: '/report',
          label: 'Report issue',
          icon: <Icon d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />,
          active: pathname === '/report',
        },
      ]
    : [
        {
          id: 'overview',
          href: '/overview',
          label: 'Overview',
          icon: <Icon d="M4 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />,
          active: pathname === '/overview',
        },
        {
          id: 'report',
          href: '/report',
          label: 'Report pollution',
          icon: <Icon d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />,
          active: pathname === '/report',
        },
        {
          id: 'my-reports',
          href: '/cases',
          label: 'My reports',
          icon: <Icon d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />,
          active: isCases || isCaseDetail,
        },
        {
          id: 'analytics',
          href: '/analytics',
          label: 'Analytics',
          icon: <Icon d="M3 3v18h18M7 16l4-4 4 4 5-6" />,
          active: pathname === '/analytics',
        },
      ];

  const secondaryItems: NavItem[] = isOfficerOrAdmin
    ? []
    : [
        {
          id: 'air-map',
          href: '/overview#air-map',
          label: 'Air quality map',
          icon: <Icon d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />,
          active: false,
        },
        {
          id: 'community',
          href: '/updates?tab=community',
          label: 'Community reports',
          icon: <Icon d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />,
          active: pathname === '/updates' && tab !== 'bulletins',
        },
        {
          id: 'bulletins',
          href: '/updates?tab=bulletins',
          label: 'Bulletins',
          icon: <Icon d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />,
          active: pathname === '/updates' && tab === 'bulletins',
        },
        {
          id: 'assistant',
          label: 'Vayu Assistant',
          icon: <Icon d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />,
          onClick: () => openAssistant(),
        },
      ];

  const displayName = ctxName || (user?.email ? user.email.split('@')[0] : 'Guest');
  const initials = displayName.slice(0, 2).toUpperCase();

  const renderLinks = (items: NavItem[], onNavigate?: () => void) =>
    items.map((item) => {
      const cls = `w-full flex items-center gap-3 ${item.nested ? 'pl-8 pr-3.5 py-2 text-[13px]' : 'px-3.5 py-2.5 text-[14px]'} rounded-2xl font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B0EFD1] text-left ${
        item.active
          ? 'bg-[#B0EFD1] text-[#103C32] font-semibold'
          : 'text-[#DCEBE4] hover:bg-white/10 hover:text-white'
      }`;

      if (item.onClick) {
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              item.onClick?.();
              onNavigate?.();
            }}
            className={cls}
          >
            {item.icon}
            <span className="truncate flex-1">{item.label}</span>
          </button>
        );
      }

      return (
        <Link
          key={item.id}
          href={item.href || '/overview'}
          onClick={onNavigate}
          aria-current={item.active ? 'page' : undefined}
          className={cls}
        >
          {item.icon}
          <span className="truncate flex-1">{item.label}</span>
        </Link>
      );
    });

  const sidebarContent = (onNavigate?: () => void) => (
    <div className="flex flex-col h-full bg-[#103C32] text-white rounded-2xl px-4 py-5 shadow-sm overflow-hidden relative">
      {/* Brand mark */}
      <Link
        href="/overview"
        onClick={onNavigate}
        className="flex items-center gap-2.5 px-2 pb-4 mb-2 shrink-0"
      >
        <span className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
          <svg className="w-5 h-5 text-[#B0EFD1]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h11a3 3 0 100-6M3 14h15a2.5 2.5 0 110 5M3 18h8" />
          </svg>
        </span>
        <span className="text-[19px] font-semibold tracking-tight text-white">
          VayuDrishti
        </span>
      </Link>

      {/* Scrollable navigation groups */}
      <div className="flex-1 overflow-y-auto space-y-5 pr-0.5 min-h-0">
        <div>
          <div className="px-3.5 mb-2 text-[10px] font-semibold tracking-[0.14em] uppercase text-[#8FB5A6]">
            {isOfficerOrAdmin ? 'Operations' : 'Workspace'}
          </div>
          <nav aria-label="Workspace navigation" className="space-y-1">
            {renderLinks(primaryItems, onNavigate)}
          </nav>
        </div>

        <div>
          <div className="px-3.5 mb-2 text-[10px] font-semibold tracking-[0.14em] uppercase text-[#8FB5A6]">
            {isOfficerOrAdmin ? 'Updates' : 'Explore'}
          </div>
          {secondaryItems.length > 0 && (
            <nav aria-label="Secondary navigation" className="space-y-1">
              {renderLinks(secondaryItems, onNavigate)}
            </nav>
          )}

          {/* Notifications Trigger */}
          {user && (
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-expanded={notifOpen}
              className="mt-1 w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-[14px] font-medium text-[#DCEBE4] hover:bg-white/10 hover:text-white transition-colors"
            >
              <Icon d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              <span className="truncate flex-1 text-left">Notifications</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[#FFB67D] text-[#103C32] font-bold">
                  {unreadCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Inline Notification Popover */}
      {notifOpen && (
        <div className="mb-3 rounded-2xl bg-[#0b2a23] border border-white/15 p-3 max-h-52 overflow-y-auto space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">Updates</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-[11px] text-[#B0EFD1] hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="text-[11px] text-[#A8C9BA]">No notifications yet.</p>
          ) : (
            notifications.slice(0, 6).map((n) => (
              <Link
                key={n.id}
                href={`/cases/${encodeURIComponent(n.incidentId)}`}
                onClick={() => {
                  if (!n.read) void markOneRead(n.id);
                  setNotifOpen(false);
                  onNavigate?.();
                }}
                className={`block p-2 rounded-lg transition ${
                  n.read ? 'bg-white/5 text-[#C6E2D6]' : 'bg-[#087C68]/40 text-white'
                }`}
              >
                <div className="line-clamp-2">{n.message}</div>
              </Link>
            ))
          )}
        </div>
      )}

      {/* Bottom account section */}
      <div className="pt-3 mt-2 border-t border-white/10 space-y-1 shrink-0">
        <Link
          href="/login"
          onClick={onNavigate}
          className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-[13.5px] font-medium text-[#DCEBE4] hover:bg-white/10 hover:text-white transition-colors"
        >
          <Icon d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <span>Account &amp; demo</span>
        </Link>

        {user && (
          <button
            type="button"
            onClick={async () => {
              onNavigate?.();
              await signOut();
              router.push('/');
            }}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-[13.5px] font-medium text-[#DCEBE4] hover:bg-white/10 hover:text-white transition-colors"
          >
            <Icon d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            <span>Sign out</span>
          </button>
        )}

        <Link
          href="/login"
          onClick={onNavigate}
          className="mt-2 flex items-center gap-2.5 px-2.5 py-2 rounded-2xl bg-white/5 hover:bg-white/10 transition-colors"
        >
          <span className="w-9 h-9 rounded-full bg-[#F5D3B3] text-[#103C32] font-semibold text-xs flex items-center justify-center shrink-0">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-white truncate">
              {loading ? 'Checking…' : displayName}
            </div>
            <div className="text-[11px] text-[#A8C9BA] capitalize truncate">
              {loading
                ? 'Verifying role'
                : authState === 'error'
                ? 'Role check failed'
                : user
                ? `${role}${isDemoSession ? ' (Demo)' : ''}`
                : 'Sign in'}
            </div>
          </div>
        </Link>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[243px] shrink-0 sticky top-5 h-[calc(100vh-40px)]">
        {sidebarContent()}
      </aside>

      <div className="lg:hidden sticky top-0 z-40 flex items-center justify-between px-4 h-14 bg-[#103C32] text-white rounded-2xl shadow-sm w-full">
        <Link href="/overview" className="flex items-center gap-2 font-semibold text-sm">
          <svg className="w-5 h-5 text-[#B0EFD1]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h11a3 3 0 100-6M3 14h15a2.5 2.5 0 110 5M3 18h8" />
          </svg>
          <span>VayuDrishti</span>
        </Link>
        <button
          ref={menuBtnRef}
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          aria-expanded={drawerOpen}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 text-xs font-medium text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B0EFD1]"
        >
          <Icon d="M4 6h16M4 12h16M4 18h16" />
          <span>Menu</span>
        </button>
      </div>

      {drawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[1100] flex p-3"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div className="w-[268px] max-w-[85vw] h-full relative z-10">
            <button
              ref={closeBtnRef}
              type="button"
              onClick={closeDrawer}
              aria-label="Close menu"
              className="absolute top-4 right-4 z-20 px-2.5 py-1 rounded-lg bg-white/15 text-xs text-white hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B0EFD1]"
            >
              Close
            </button>
            {sidebarContent(closeDrawer)}
          </div>
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="fixed inset-0 bg-black/40"
            onClick={closeDrawer}
          />
        </div>
      )}
    </>
  );
}

export function Sidebar() {
  return (
    <Suspense fallback={<aside className="hidden lg:block w-[243px] shrink-0 h-[600px] rounded-2xl bg-[#103C32]/80" />}>
      <SidebarInner />
    </Suspense>
  );
}
