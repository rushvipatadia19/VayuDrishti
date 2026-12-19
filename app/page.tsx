'use client';

import React from 'react';
import { useAuth } from '@/lib/AuthContext';
import { DashboardView } from '@/components/dashboard/DashboardView';
import { AirtraceHomeView } from '@/components/airtrace/AirtraceHomeView';

export default function HomePage() {
  const { user, loading } = useAuth();

  // If loading session state, show clean loader
  if (loading) {
    return (
      <div className="min-h-screen bg-[#1b412c] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#d5e9a0] border-t-transparent animate-spin" />
      </div>
    );
  }

  // Once user signs in (as Resident, Officer, or Admin), show the full National Observatory Dashboard!
  if (user) {
    return <DashboardView />;
  }

  // Public visitors see the Airtrace-style landing page
  return <AirtraceHomeView />;
}
