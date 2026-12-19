'use client';

import React from 'react';

interface TakeActionProps {
  onReportClick: () => void;
  onExploreClick: () => void;
  onTrackClick: () => void;
}

export function AirtraceTakeAction({ onReportClick, onExploreClick, onTrackClick }: TakeActionProps) {
  return (
    <section className="py-24 bg-[#1b412c] text-[#f5f5e9] border-t border-[#235338]">
      <div className="max-w-7xl mx-auto px-6 lg:px-12">
        {/* Eyebrow */}
        <div className="text-[11px] font-bold tracking-[0.25em] text-[#a3b899] uppercase font-mono mb-3">
          TAKE ACTION
        </div>

        {/* Headline */}
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-12">
          Every observation counts.
        </h2>

        {/* 3 Clickable Horizontal Action Rows matching video */}
        <div className="divide-y divide-[#285d40] border-y border-[#285d40]">
          {/* Row 1: Submit */}
          <button
            onClick={onReportClick}
            className="w-full py-6 flex items-center justify-between text-left group hover:text-[#d5e9a0] transition-colors cursor-pointer"
          >
            <span className="text-lg sm:text-xl font-medium tracking-wide">
              Submit an air-pollution complaint
            </span>
            <span className="text-xl group-hover:translate-x-1.5 transition-transform text-[#a3b899] group-hover:text-[#d5e9a0]">
              →
            </span>
          </button>

          {/* Row 2: Explore */}
          <button
            onClick={onExploreClick}
            className="w-full py-6 flex items-center justify-between text-left group hover:text-[#d5e9a0] transition-colors cursor-pointer"
          >
            <span className="text-lg sm:text-xl font-medium tracking-wide">
              Explore community reports
            </span>
            <span className="text-xl group-hover:translate-x-1.5 transition-transform text-[#a3b899] group-hover:text-[#d5e9a0]">
              →
            </span>
          </button>

          {/* Row 3: Track */}
          <button
            onClick={onTrackClick}
            className="w-full py-6 flex items-center justify-between text-left group hover:text-[#d5e9a0] transition-colors cursor-pointer"
          >
            <span className="text-lg sm:text-xl font-medium tracking-wide">
              Track an existing complaint
            </span>
            <span className="text-xl group-hover:translate-x-1.5 transition-transform text-[#a3b899] group-hover:text-[#d5e9a0]">
              →
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}

