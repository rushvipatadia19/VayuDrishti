'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
}

function Icon({ d }: { d: string }) {
  return (
    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const { user, role, loading, signOut } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isOfficerOrAdmin = Boolean(user) && (role === 'officer' || role === 'admin');

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && drawerOpen) setDrawerOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const items: NavItem[] = [
    {
      href: '/',
      label: isOfficerOrAdmin ? 'Overview' : 'Overview',
      icon: <Icon d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0h6" />,
    },
    {
      href: '/cases',
      label: isOfficerOrAdmin ? 'Case queue' : 'My reports',
      icon: <Icon d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />,
    },
    {
      href: '/report',
      label: 'Report pollution',
      icon: <Icon d="M12 4v16m8-8H4" />,
    },
    {
      href: '/login',
      label: 'Account',
      icon: <Icon d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />,
    },
  ];

  const navContent = (onNavigate?: () => void) => (
    <div className="flex flex-col h-full bg-[#FFFFFF] border-r border-[#DDE7DF] text-[#162D24]">
      {/* Brand */}
      <div className="px-4 py-4 border-b border-[#DDE7DF]">
        <Link href="/" onClick={onNavigate} className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#14553D] text-white flex items-center justify-center font-serif font-bold text-base shrink-0">
            व
          </span>
          <div className="min-w-0">
            <div className="font-semibold text-sm leading-tight text-[#162D24] truncate">
              VayuDrishti
            </div>
            <div className="text-[11px] text-[#50665C] leading-tight truncate">
              वायुदृष्टि · Air Compliance
            </div>
          </div>
        </Link>
      </div>

      {/* Primary destinations */}
      <nav aria-label="Application navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {items.map((item) => {
          const active =
            item.href === '/'
              ? pathname === '/'
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14553D] ${
                active
                  ? 'bg-[#E1F2E8] text-[#14553D]'
                  : 'text-[#50665C] hover:bg-[#F6F8F5] hover:text-[#162D24]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Account footer */}
      <div className="p-3 border-t border-[#DDE7DF] space-y-2">
        {loading ? (
          <div className="text-xs text-[#50665C] px-2">Checking session…</div>
        ) : user ? (
          <>
            <div className="px-2 py-1.5 rounded-lg bg-[#F6F8F5] border border-[#DDE7DF]">
              <div className="text-xs font-semibold text-[#162D24] truncate">
                {user.email?.split('@')[0] || 'Account'}
              </div>
              <div className="text-[11px] text-[#50665C] capitalize">
                {role}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onNavigate?.();
                signOut();
              }}
              className="w-full px-3 py-1.5 rounded-lg border border-[#DDE7DF] text-xs font-medium text-[#162D24] hover:bg-[#F6F8F5] transition-colors"
            >
              Sign out
            </button>
          </>
        ) : (
          <Link
            href="/login"
            onClick={onNavigate}
            className="block w-full text-center px-3 py-2 rounded-lg bg-[#14553D] text-white text-xs font-semibold hover:bg-[#0f422f] transition-colors"
          >
            Sign in
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar (248px) */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {navContent()}
      </aside>

      {/* Mobile top bar + drawer */}
      <div className="lg:hidden sticky top-0 z-40 flex items-center justify-between px-4 h-14 bg-[#FFFFFF] border-b border-[#DDE7DF]">
        <Link href="/" className="flex items-center gap-2 font-semibold text-sm text-[#162D24]">
          <span className="w-7 h-7 rounded-md bg-[#14553D] text-white flex items-center justify-center font-serif font-bold text-sm">
            व
          </span>
          <span>VayuDrishti</span>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          aria-expanded={drawerOpen}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDE7DF] text-xs font-medium text-[#162D24] hover:bg-[#F6F8F5]"
        >
          <Icon d="M4 6h16M4 12h16M4 18h16" />
          <span>Menu</span>
        </button>
      </div>

      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="w-[260px] h-full shadow-xl relative">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close menu"
              className="absolute top-3 right-3 z-10 px-2 py-1 rounded bg-[#F6F8F5] border border-[#DDE7DF] text-xs text-[#162D24]"
            >
              Close
            </button>
            {navContent(() => setDrawerOpen(false))}
          </div>
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="flex-1 bg-black/30"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}
    </>
  );
}
