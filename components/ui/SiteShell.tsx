'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Navigation } from '@/components/ui/Navigation';
import { VayuAssistant } from '@/components/chat/VayuAssistant';

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();
  
  // Show full-bleed landing view only when on '/' AND unauthenticated
  const isPublicLanding = pathname === '/' && !user;

  if (isPublicLanding) {
    return (
      <>
        <main className="w-full">
          {children}
        </main>
        <VayuAssistant />
      </>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-[#f7f8f5] text-stone-900">
      <Navigation />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 md:py-8">
        {children}
      </main>
      <footer className="border-t border-stone-200 bg-stone-100 py-6 text-center text-xs text-stone-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row justify-between items-center gap-2">
          <div>
            VayuDrishti (वायुदृष्टि) · Environmental Incident Response & Decision Support System
          </div>
          <div>
            CPCB NAAQS 2009 Standards · OpenStreetMap · Press Information Bureau
          </div>
        </div>
      </footer>
      <VayuAssistant />
    </div>
  );
}
