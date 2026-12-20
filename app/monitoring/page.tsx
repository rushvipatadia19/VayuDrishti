'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';
import { MonitoringView } from '@/components/officer/MonitoringView';
import { Card } from '@/components/ui/Card';

export default function MonitoringPage() {
  const { user, role, authState, loading } = useAuth();

  if (loading || (user && authState === 'checking')) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#103C32] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!user || authState !== 'verified' || (role !== 'officer' && role !== 'admin')) {
    return (
      <Card className="max-w-lg mx-auto my-12 p-8 bg-white border-[#DCE7DF] rounded-[24px] text-center space-y-3">
        <h1 className="text-xl font-semibold text-[#103C32]">Officer access required</h1>
        <p className="text-sm text-[#5B7066]">
          The operational monitoring register is restricted to verified officers and administrators.
        </p>
        <Link href="/overview" className="inline-block px-5 py-2 rounded-full bg-[#103C32] text-white text-xs font-semibold">
          Back to Overview
        </Link>
      </Card>
    );
  }

  return <MonitoringView />;
}
