'use client';

import React, { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';

const PageFallback = () => (
  <div className="min-h-screen bg-[#04251f] flex items-center justify-center">
    <div className="w-8 h-8 rounded-full border-2 border-[#B0EFD1] border-t-transparent animate-spin" />
  </div>
);

const LivingEcosystemLanding = dynamic(
  () => import('@/components/landing/LivingEcosystemLanding').then((mod) => ({ default: mod.LivingEcosystemLanding })),
  { loading: PageFallback }
);

/**
 * Root route (/):
 * - Signed-out public visitors see the animated photorealistic landing page.
 * - Signed-in users redirect cleanly to /overview (single authoritative dashboard route).
 */
export default function HomePage() {
  const router = useRouter();
  const { user, authState, loading } = useAuth();

  useEffect(() => {
    if (!loading && user && authState !== 'checking') {
      router.replace('/overview');
    }
  }, [loading, user, authState, router]);

  if (loading || (user && authState === 'checking') || user) {
    return <PageFallback />;
  }

  return <LivingEcosystemLanding />;
}
