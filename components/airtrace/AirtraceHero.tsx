'use client';

import React from 'react';

interface HeroProps {
  onReportClick: () => void;
  onExploreClick: () => void;
}

export function AirtraceHero({ onReportClick, onExploreClick }: HeroProps) {
  return (
    <section id="hero" className="relative min-h-[88vh] bg-[#f7f7f3] overflow-hidden flex items-center">
      {/* Background container: Right half contains the original reference torn paper landscape illustration */}
      <div className="absolute inset-0 pointer-events-none flex justify-end">
        <div className="w-full lg:w-3/5 h-full relative">
          <img
            src="/airtrace-hero-right.png"
            alt="Environmental monitoring landscape"
            className="w-full h-full object-cover object-left"
          />
        </div>
      </div>

      {/* Left content container */}
      <div className="max-w-7xl mx-auto px-6 lg:px-12 w-full py-16 sm:py-24 z-10">
        <div className="max-w-xl">
          {/* Eyebrow */}
          <div className="text-[11px] font-bold tracking-[0.25em] text-[#3d5a49] uppercase font-mono mb-4">
            AIR POLLUTION · REPORT · MONITOR
          </div>

          {/* Main Headline */}
          <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold text-[#113123] tracking-tight leading-[1.08] mb-6">
            The air we breathe <br />
            <span className="text-[#1b4332]">matters.</span>
          </h1>

          {/* Subtitle */}
          <p className="text-base sm:text-lg text-[#3f574a] leading-relaxed mb-8 max-w-md">
            Monitor air pollution. Report concerns. Make every observation count.
          </p>

          {/* CTAs */}
          <div className="flex flex-wrap items-center gap-4">
            <button
              onClick={onReportClick}
              className="px-6 py-3.5 rounded-xl bg-[#204a37] hover:bg-[#153426] text-white text-xs sm:text-sm font-bold tracking-wider uppercase shadow-md transition-all cursor-pointer"
            >
              Report Air Pollution
            </button>
            <button
              onClick={onExploreClick}
              className="px-6 py-3.5 rounded-xl border border-[#204a37]/40 hover:bg-black/5 text-[#204a37] text-xs sm:text-sm font-bold tracking-wider uppercase transition-all cursor-pointer"
            >
              Community Reports
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

