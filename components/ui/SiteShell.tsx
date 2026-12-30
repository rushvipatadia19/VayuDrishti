'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Sidebar } from '@/components/ui/Sidebar';
import { VayuAssistant, type AssistantCaseContext } from '@/components/chat/VayuAssistant';

interface AssistantControlContextValue {
  openAssistant: (prefill?: string, caseContext?: AssistantCaseContext) => void;
}

const AssistantControlContext = createContext<AssistantControlContextValue>({
  openAssistant: () => {},
});

export function useAssistant() {
  return useContext(AssistantControlContext);
}

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isDemoSession, authState, signOut } = useAuth();

  const [assistantReq, setAssistantReq] = useState<{
    id: number;
    prefill?: string;
    caseContext?: AssistantCaseContext;
  }>({ id: 0 });

  const openAssistant = useCallback((prefill?: string, caseContext?: AssistantCaseContext) => {
    setAssistantReq((prev) => ({
      id: prev.id + 1,
      prefill,
      caseContext,
    }));
  }, []);

  // Standalone full-bleed routes: NO sidebar, NO Vayu Assistant, NO outer wrapper
  const isAuthRoute = pathname === '/login' || pathname.startsWith('/login/');
  const isPublicLanding = pathname === '/' && !user;

  if (isAuthRoute || isPublicLanding) {
    return (
      <AssistantControlContext.Provider value={{ openAssistant }}>
        <main className="w-full">{children}</main>
      </AssistantControlContext.Provider>
    );
  }

  // Guest visiting inner route (/report, /updates, public case tracking) gets clean minimal header
  if (!user && authState !== 'checking') {
    return (
      <AssistantControlContext.Provider value={{ openAssistant }}>
        <div className="min-h-screen bg-[#F4F5F0] text-[#103C32]">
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
                  href={pathname === '/apply-officer' ? '/login?next=/apply-officer' : '/login'}
                  className="px-3.5 py-1.5 rounded-full bg-[#B0EFD1] text-[#103C32] text-xs font-semibold hover:bg-[#9ae5c1] transition-colors"
                >
                  Sign in
                </Link>
              </nav>
            </div>
          </header>
          <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 lg:py-8">{children}</main>
        </div>
      </AssistantControlContext.Provider>
    );
  }

  return (
    <AssistantControlContext.Provider value={{ openAssistant }}>
      <div className="min-h-screen bg-[#F4F5F0] text-[#103C32]">
        <div className="max-w-[1540px] mx-auto p-3 sm:p-4 lg:p-5 flex flex-col lg:flex-row gap-4 lg:gap-5 items-start">
          <Sidebar />
          <main className="flex-1 w-full min-w-0 space-y-4 pb-16 lg:pb-8">
            {isDemoSession && (
              <div className="rounded-2xl bg-[#FFF6E5] border border-[#F0D5A8] px-4 py-2 text-xs text-[#6B4A08] flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Sample workspace</strong> · Changes here stay separate from live records and are not saved permanently on serverless hosting.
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
        {user && (
          <VayuAssistant
            key={user.id}
            externalOpen={assistantReq.id > 0}
            externalPrefill={assistantReq.prefill}
            externalRequestId={assistantReq.id}
            caseContext={assistantReq.caseContext}
          />
        )}
      </div>
    </AssistantControlContext.Provider>
  );
}
