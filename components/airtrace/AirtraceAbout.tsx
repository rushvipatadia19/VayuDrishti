'use client';

import React from 'react';

export function AirtraceAbout() {
  return (
    <section id="about" className="py-24 bg-[#1b412c] text-[#f5f5e9] border-t border-[#235338]">
      <div className="max-w-7xl mx-auto px-6 lg:px-12">
        {/* Eyebrow */}
        <div className="text-[11px] font-bold tracking-[0.25em] text-[#a3b899] uppercase font-mono mb-3">
          ABOUT US
        </div>

        {/* Section Headline */}
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-6">
          Cleaner air begins with awareness.
        </h2>

        {/* Body Text */}
        <p className="text-base sm:text-lg text-[#cbd6cb] max-w-4xl leading-relaxed mb-16">
          Our platform brings citizens, industries and environmental authorities together to report air
          pollution, understand environmental conditions and support informed action. By connecting
          community observations with environmental data and intelligent analysis, we aim to make air-quality
          monitoring more accessible, transparent and actionable.
        </p>

        {/* 3 Pillars matching reference */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 pt-10 border-t border-[#285d40]">
          {/* Citizens */}
          <div className="space-y-3">
            <h3 className="text-lg font-bold text-white tracking-wide">
              Citizens
            </h3>
            <p className="text-sm text-[#b8c7b8] leading-relaxed">
              Report what they observe and support each other's reports.
            </p>
          </div>

          {/* Industries */}
          <div className="space-y-3">
            <h3 className="text-lg font-bold text-white tracking-wide">
              Industries
            </h3>
            <p className="text-sm text-[#b8c7b8] leading-relaxed">
              Submit emission monitoring data and corrective actions.
            </p>
          </div>

          {/* Authorities */}
          <div className="space-y-3">
            <h3 className="text-lg font-bold text-white tracking-wide">
              Authorities
            </h3>
            <p className="text-sm text-[#b8c7b8] leading-relaxed">
              Investigate, inspect and track action through to closure.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

