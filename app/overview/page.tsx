'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';
import { DashboardView } from '@/components/dashboard/DashboardView';
import { OfficerOverview } from '@/components/officer/OfficerOverview';
import { Card } from '@/components/ui/Card';

/**
 * Dedicated signed-in Overview route (/overview).
 * Keeps Dashboard Overview strictly separate from the public landing page (/).
 */
export default function OverviewPage() {
  const { user, role, authState, authError, loading, refreshRole } = useAuth();

  if (loading || (user && authState === 'checking')) {
    return (
      <div className="min-h-[55vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-sm text-[#4F665B]">
          <div className="w-8 h-8 rounded-full border-2 border-[#103C32] border-t-transparent animate-spin" />
          <span>Verifying your workspace…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <Card className="max-w-lg mx-auto my-16 p-8 bg-white border-[#DCE7DF] rounded-[24px] text-center space-y-4">
        <h1 className="text-2xl font-serif text-[#103C32]">Sign in to open your Overview</h1>
        <p className="text-sm text-[#5B7066]">
          Your workspace overview shows personal air-quality reports, updates, and role-appropriate tools separately from the public landing page.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href="/login"
            className="px-6 py-2.5 rounded-full bg-[#103C32] text-white text-sm font-semibold hover:bg-[#0c2f27] transition"
          >
            Sign in →
          </Link>
          <Link
            href="/"
            className="px-6 py-2.5 rounded-full border border-[#DCE7DF] text-[#103C32] text-sm font-medium hover:bg-[#F3F7F4] transition"
          >
            Public landing page
          </Link>
        </div>
      </Card>
    );
  }

  if (authState === 'error') {
    return (
      <Card className="max-w-lg mx-auto my-16 p-8 bg-white border-amber-200 rounded-[24px] text-center space-y-4">
        <h1 className="text-xl font-semibold text-[#103C32]">Account verification paused</h1>
        <p className="text-sm text-[#5B7066]">
          {authError || 'Could not confirm your account role right now. Officer views remain hidden until verification succeeds.'}
        </p>
        <button
          type="button"
          onClick={() => refreshRole()}
          className="px-5 py-2 rounded-full bg-[#103C32] text-white text-sm font-semibold"
        >
          Retry verification
        </button>
      </Card>
    );
  }

  if (role === 'officer' || role === 'admin') {
    return <OfficerOverview />;
  }

  return <DashboardView />;
}
