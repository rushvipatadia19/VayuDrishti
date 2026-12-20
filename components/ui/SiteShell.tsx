'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Sidebar } from '@/components/ui/Sidebar';
import { VayuAssistant } from '@/components/chat/VayuAssistant';

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isDemoSession, authState, signOut } = useAuth();

  // Standalone full-bleed routes: NO sidebar, NO Vayu Assistant, NO outer wrapper
  const isAuthRoute = pathname === '/login' || pathname.startsWith('/login/');
  const isPublicLanding = pathname === '/' && !user;

  if (isAuthRoute || isPublicLanding) {
    return <main className="w-full">{children}</main>;
  }

  // Guest visiting inner route (/report or public case tracking) gets clean minimal header
  if (!user && authState !== 'checking') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#D0ECE0]/50 via-[#EBF2EC] to-[#F3F2EA] text-[#103C32]">
        <header className="sticky top-0 z-40 bg-[#103C32] text-white border-b border-white/10">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-2 font-semibold text-base tracking-tight">
              <svg className="w-5 h-5 text-[#B0EFD1]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h11a3 3 0 100-6M3 14h15a2.5 2.5 0 110 5M3 18h8" />
              </svg>
              <span>VayuDrishti</span>
            </Link>
            <nav className="flex items-center gap-4 text-sm">
              <Link href="/" className="text-[#DCEBE4] hover:text-white transition-colors">
                Home
              </Link>
              <Link href="/report" className="text-[#DCEBE4] hover:text-white transition-colors">
                Report issue
              </Link>
              <Link
                href="/login"
                className="px-3.5 py-1.5 rounded-full bg-[#B0EFD1] text-[#103C32] text-xs font-semibold hover:bg-[#9ae5c1] transition-colors"
              >
                Sign in
              </Link>
            </nav>
          </div>
        </header>
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 lg:py-8">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#D0ECE0]/50 via-[#EBF2EC] to-[#F3F2EA] text-[#103C32]">
      <div className="max-w-[1540px] mx-auto p-4 lg:p-6 flex flex-col lg:flex-row gap-5 lg:gap-6 items-start">
        <Sidebar />
        <main className="flex-1 w-full min-w-0 space-y-4">
          {isDemoSession && (
            <div className="rounded-2xl bg-[#FFF6E5] border border-[#F0D5A8] px-4 py-2 text-xs text-[#6B4A08] flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Demo mode</strong> · Isolated synthetic Mumbai workspace (40 seeded cases). Production database is never modified.
              </span>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  router.push('/login');
                }}
                className="font-semibold underline hover:text-[#103C32] shrink-0"
              >
                Exit demo
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
      {/* Single shared assistant instance — scoped cleanly by identity */}
      {user && <VayuAssistant key={user.id} />}
    </div>
  );
}
