'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  match?: (pathname: string) => boolean;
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

export function Sidebar() {
  const pathname = usePathname();
  const { user, role, isDemoSession, loading, signOut } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isOfficerOrAdmin = Boolean(user) && !loading && (role === 'officer' || role === 'admin');

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && drawerOpen) setDrawerOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const workspaceItems: NavItem[] = [
    {
      href: '/',
      label: 'Overview',
      icon: <Icon d="M4 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />,
      match: (p) => p === '/',
    },
    {
      href: '/#air-map',
      label: 'Air quality map',
      icon: <Icon d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />,
      match: () => false,
    },
    {
      href: '/report',
      label: 'Report pollution',
      icon: <Icon d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />,
      match: (p) => p === '/report',
    },
    {
      href: '/cases',
      label: isOfficerOrAdmin ? 'Case queue' : 'My reports',
      icon: <Icon d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />,
      match: (p) => p === '/cases' || p.startsWith('/cases/'),
    },
  ];

  const exploreItems: NavItem[] = [
    {
      href: '/#updates-community',
      label: 'Community reports',
      icon: <Icon d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />,
      match: () => false,
    },
    {
      href: '/#updates-bulletins',
      label: 'Bulletins',
      icon: <Icon d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />,
      match: () => false,
    },
    {
      href: '/#vayu-assistant',
      label: 'Vayu Assistant',
      icon: <Icon d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23-.693L5 14.5" />,
      match: () => false,
    },
  ];

  const displayName = user?.email ? user.email.split('@')[0] : 'Guest';
  const initials = displayName.slice(0, 2).toUpperCase();

  const renderLinks = (items: NavItem[], onNavigate?: () => void) =>
    items.map((item) => {
      const active = item.match ? item.match(pathname) : pathname === item.href;
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B0EFD1] ${
            active
              ? 'bg-[#B0EFD1] text-[#103C32] font-semibold'
              : 'text-[#DCEBE4] hover:bg-white/10 hover:text-white'
          }`}
        >
          {item.icon}
          <span className="truncate">{item.label}</span>
        </Link>
      );
    });

  const sidebarContent = (onNavigate?: () => void) => (
    <div className="flex flex-col h-full bg-[#103C32] text-white rounded-[26px] px-4 py-5 shadow-sm overflow-hidden">
      {/* Brand mark */}
      <Link
        href="/"
        onClick={onNavigate}
        className="flex items-center gap-2.5 px-2 pb-5 mb-2 shrink-0"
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
            Workspace
          </div>
          <nav aria-label="Workspace navigation" className="space-y-1">
            {renderLinks(workspaceItems, onNavigate)}
          </nav>
        </div>

        <div>
          <div className="px-3.5 mb-2 text-[10px] font-semibold tracking-[0.14em] uppercase text-[#8FB5A6]">
            Explore
          </div>
          <nav aria-label="Explore navigation" className="space-y-1">
            {renderLinks(exploreItems, onNavigate)}
          </nav>
        </div>
      </div>

      {/* Bottom account section */}
      <div className="pt-4 mt-3 border-t border-white/10 space-y-1 shrink-0">
        <Link
          href="/login"
          onClick={onNavigate}
          className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-[13.5px] font-medium text-[#DCEBE4] hover:bg-white/10 hover:text-white transition-colors"
        >
          <Icon d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <span>Account settings</span>
        </Link>

        {user && (
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              signOut();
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
              {loading ? 'Pending' : user ? `${role}${isDemoSession ? ' (Demo)' : ''}` : 'Sign in'}
            </div>
          </div>
        </Link>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop inset rounded sidebar (243px) */}
      <aside className="hidden lg:block w-[243px] shrink-0 sticky top-6 h-[calc(100vh-48px)]">
        {sidebarContent()}
      </aside>

      {/* Mobile top bar + drawer */}
      <div className="lg:hidden sticky top-0 z-40 flex items-center justify-between px-4 h-14 bg-[#103C32] text-white rounded-2xl mb-4 shadow-sm">
        <Link href="/" className="flex items-center gap-2 font-semibold text-sm">
          <svg className="w-5 h-5 text-[#B0EFD1]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h11a3 3 0 100-6M3 14h15a2.5 2.5 0 110 5M3 18h8" />
          </svg>
          <span>VayuDrishti</span>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          aria-expanded={drawerOpen}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 text-xs font-medium text-white hover:bg-white/20"
        >
          <Icon d="M4 6h16M4 12h16M4 18h16" />
          <span>Menu</span>
        </button>
      </div>

      {drawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex p-3"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div className="w-[260px] h-full relative z-10">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close menu"
              className="absolute top-4 right-4 z-20 px-2.5 py-1 rounded-lg bg-white/15 text-xs text-white hover:bg-white/25"
            >
              Close
            </button>
            {sidebarContent(() => setDrawerOpen(false))}
          </div>
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="fixed inset-0 bg-black/35"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}
    </>
  );
}
