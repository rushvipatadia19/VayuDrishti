import React from 'react';

export default function Loading() {
  return (
    <div className="min-h-[50vh] flex items-center justify-center px-6 py-12" role="status" aria-label="Loading page">
      <div className="flex items-center gap-3 text-sm text-[#4A5F55]">
        <span className="w-5 h-5 rounded-full border-2 border-[#103C32] border-t-transparent animate-spin" />
        <span>Loading…</span>
      </div>
    </div>
  );
}
