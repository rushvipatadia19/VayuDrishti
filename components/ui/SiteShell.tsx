'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Sidebar } from '@/components/ui/Sidebar';
import { VayuAssistant } from '@/components/chat/VayuAssistant';

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();

  // Show full-bleed public landing view only when on '/' AND unauthenticated
  const isPublicLanding = pathname === '/' && !user;

  if (isPublicLanding) {
    return (
      <>
        <main className="w-full">{children}</main>
        <VayuAssistant />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F6F8F5] text-[#162D24]">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        {/* Historical data + automated-screening notice */}
        <div className="bg-[#E1F2E8] border-b border-[#DDE7DF] px-4 py-1.5 text-center text-xs text-[#162D24]">
          Historical monitoring baseline (<strong>2015–2020</strong>, not live sensor feeds). Automated assessments support human review and are not official regulatory decisions.
        </div>
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
          {children}
        </main>
        <footer className="border-t border-[#DDE7DF] bg-[#FFFFFF] py-4 px-4 sm:px-6 text-xs text-[#50665C]">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-2">
            <div>VayuDrishti (वायुदृष्टि) · Environmental Intelligence & Compliance</div>
            <div>CPCB NAAQS 2009 · OpenStreetMap · Press Information Bureau</div>
          </div>
        </footer>
      </div>
      {/* Single global assistant instance */}
      <VayuAssistant />
    </div>
  );
}
