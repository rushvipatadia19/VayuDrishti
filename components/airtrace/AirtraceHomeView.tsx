'use client';

import React, { useState, useEffect } from 'react';
import { StationSummary } from '@/lib/types';
import { AirtraceNavbar } from './AirtraceNavbar';
import { AirtraceHero } from './AirtraceHero';
import { AirtraceAbout } from './AirtraceAbout';
import { AirtraceAirQuality } from './AirtraceAirQuality';
import { AirtraceCommunityReports } from './AirtraceCommunityReports';
import { AirtraceTakeAction } from './AirtraceTakeAction';
import { AirtraceReportFlow } from './AirtraceReportFlow';
import { AirtraceTrackComplaint } from './AirtraceTrackComplaint';
import { AirtraceFooter } from './AirtraceFooter';
import { IndiaMap } from '@/components/dashboard/IndiaMap';
import { RecentCases } from '@/components/dashboard/RecentCases';

export function AirtraceHomeView() {
  const [stations, setStations] = useState<StationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInteractiveMap, setShowInteractiveMap] = useState(false);

  useEffect(() => {
    fetch('/api/stations')
      .then((res) => res.json())
      .then((json) => {
        if (json.success && Array.isArray(json.data)) {
          setStations(json.data);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  function scrollToSection(id: string) {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }

  return (
    <div className="min-h-screen bg-[#1b412c] text-[#f5f5e9] font-sans antialiased selection:bg-[#d5e9a0] selection:text-[#123024]">
      {/* 1. Header Navigation Bar */}
      <AirtraceNavbar onNavClick={scrollToSection} />

      {/* 2. Hero Section */}
      <AirtraceHero
        onReportClick={() => scrollToSection('report-flow')}
        onExploreClick={() => scrollToSection('community-reports')}
      />

      {/* 3. About Us Section */}
      <AirtraceAbout />

      {/* 4. Air Quality Monitoring Section */}
      <AirtraceAirQuality stations={stations} loading={loading} />

      {/* Optional Pan-India Live Geographic Map Toggle */}
      <div className="bg-[#1b412c] pb-12 px-6 lg:px-12 max-w-7xl mx-auto">
        <div className="p-6 rounded-2xl bg-[#143222] border border-[#235338] shadow-md flex flex-col md:flex-row items-center justify-between gap-4">
          <div>
            <h4 className="text-base font-bold text-white">
              Pan-India Monitoring Station Geo-Map
            </h4>
            <p className="text-xs text-[#a3b899] mt-0.5">
              Inspect all 26 national telemetry nodes and active incidents directly on the geographic canvas.
            </p>
          </div>
          <button
            onClick={() => setShowInteractiveMap(!showInteractiveMap)}
            className="px-5 py-2.5 rounded-xl border border-[#d5e9a0]/60 text-[#d5e9a0] hover:bg-[#d5e9a0]/10 text-xs font-semibold tracking-wide transition-all cursor-pointer shrink-0"
          >
            {showInteractiveMap ? 'Hide Geo-Map ▲' : 'Open Interactive Geo-Map ▼'}
          </button>
        </div>

        {showInteractiveMap && (
          <div className="mt-6 rounded-2xl overflow-hidden border border-[#235338] shadow-xl bg-white">
            <IndiaMap stations={stations} onSelectStation={() => {}} />
          </div>
        )}
      </div>

      {/* 5. Community Reports Section */}
      <AirtraceCommunityReports />

      {/* 6. Take Action Section */}
      <AirtraceTakeAction
        onReportClick={() => scrollToSection('report-flow')}
        onExploreClick={() => scrollToSection('community-reports')}
        onTrackClick={() => scrollToSection('track')}
      />

      {/* 7. Step-by-Step Reporting Flow */}
      <AirtraceReportFlow />

      {/* 8. Track My Complaint Section */}
      <AirtraceTrackComplaint />

      {/* 9. Refined Footer */}
      <AirtraceFooter />
    </div>
  );
}
