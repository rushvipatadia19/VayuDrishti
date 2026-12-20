'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Sidebar } from '@/components/ui/Sidebar';
import { VayuAssistant } from '@/components/chat/VayuAssistant';

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();

  // Keep full-bleed public landing page untouched for signed-out visitors on '/'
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
    <div className="min-h-screen bg-gradient-to-br from-[#D0ECE0]/50 via-[#EBF2EC] to-[#F3F2EA] text-[#103C32]">
      <div className="max-w-[1540px] mx-auto p-4 lg:p-6 flex flex-col lg:flex-row gap-5 lg:gap-6 items-start">
        <Sidebar />
        <main className="flex-1 w-full min-w-0">
          {children}
        </main>
      </div>
      {/* Single shared assistant instance */}
      <VayuAssistant />
    </div>
  );
}
