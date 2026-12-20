'use client';

import React from 'react';
import { useAuth } from '@/lib/AuthContext';
import { DashboardView } from '@/components/dashboard/DashboardView';
import { OfficerOverview } from '@/components/officer/OfficerOverview';
import { AirtraceHomeView } from '@/components/airtrace/AirtraceHomeView';

export default function HomePage() {
  const { user, role, authState, loading } = useAuth();

  if (loading || (user && authState === 'checking')) {
    return (
      <div className="min-h-screen bg-[#04251f] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#B0EFD1] border-t-transparent animate-spin" />
      </div>
    );
  }

  // Signed-in verified officers/admins see the EcoSignal-adapted OfficerOverview
  if (user && authState === 'verified' && (role === 'officer' || role === 'admin')) {
    return <OfficerOverview />;
  }

  // Signed-in residents (or verification-error safe fallback) see the resident DashboardView
  if (user) {
    return <DashboardView />;
  }

  // Signed-out public visitors see the animated photorealistic VayuDrishti landing page
  return <AirtraceHomeView />;
}
