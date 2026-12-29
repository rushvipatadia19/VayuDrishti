'use client';

import React from 'react';
import Link from 'next/link';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-6 py-16">
      <div className="max-w-md w-full rounded-xl bg-white border border-[#DCE7DF] p-8 text-center space-y-4">
        <h1 className="text-2xl font-semibold text-[#103C32]">Something went wrong</h1>
        <p className="text-sm text-[#4A5F55]">
          {error?.message || 'An unexpected error occurred while loading this page.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="px-5 py-2.5 rounded-full bg-[#103C32] text-white text-sm font-semibold hover:bg-[#0c2f27] transition"
          >
            Try again
          </button>
          <Link
            href="/overview"
            className="px-5 py-2.5 rounded-full border border-[#DCE7DF] text-[#103C32] text-sm font-medium hover:bg-[#F3F7F4] transition"
          >
            Go to overview
          </Link>
        </div>
      </div>
    </div>
  );
}
