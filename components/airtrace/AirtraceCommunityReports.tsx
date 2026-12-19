'use client';

import React, { useState } from 'react';
import Link from 'next/link';

interface ReportCardItem {
  id: string;
  category: string;
  statusBadge: string;
  title: string;
  location: string;
  timeStr: string;
  refCode: string;
  observationsCount: number;
}

export function AirtraceCommunityReports() {
  const [reports, setReports] = useState<ReportCardItem[]>([
    {
      id: 'ENV-2026-00124',
      category: 'INDUSTRIAL EMISSIONS',
      statusBadge: 'Under Investigation',
      title: 'Thick black smoke from a factory chimney near the residential area every evening.',
      location: 'Andheri East',
      timeStr: 'Today, 07:40',
      refCode: 'ENV-2026-00124',
      observationsCount: 37,
    },
    {
      id: 'ENV-2026-00121',
      category: 'OPEN WASTE BURNING',
      statusBadge: 'Awaiting Preliminary Review',
      title: 'Garbage burning behind the market, strong smell and reduced visibility.',
      location: 'Govandi',
      timeStr: 'Yesterday, 19:10',
      refCode: 'ENV-2026-00121',
      observationsCount: 13,
    },
    {
      id: 'ENV-2026-00117',
      category: 'DUST POLLUTION',
      statusBadge: 'Inspection Scheduled',
      title: 'Heavy dust from a construction site, visible on cars and windows by morning.',
      location: 'Mulund West',
      timeStr: '2 days ago',
      refCode: 'ENV-2026-00117',
      observationsCount: 22,
    },
    {
      id: 'ENV-2026-00109',
      category: 'CHEMICAL FUMES',
      statusBadge: 'Submitted',
      title: 'Sharp chemical smell near the industrial belt after 9 pm.',
      location: 'Chembur',
      timeStr: '4 days ago',
      refCode: 'ENV-2026-00109',
      observationsCount: 7,
    },
  ]);

  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});

  function handleConfirm(id: string) {
    if (confirmed[id]) return;
    setConfirmed((prev) => ({ ...prev, [id]: true }));
    setReports((prev) =>
      prev.map((r) => (r.id === id ? { ...r, observationsCount: r.observationsCount + 1 } : r))
    );
  }

  return (
    <section id="community-reports" className="py-24 bg-[#1b412c] text-[#f5f5e9] border-t border-[#235338]">
      <div className="max-w-7xl mx-auto px-6 lg:px-12">
        {/* Eyebrow */}
        <div className="text-[11px] font-bold tracking-[0.25em] text-[#a3b899] uppercase font-mono mb-3">
          COMMUNITY REPORTS
        </div>

        {/* Headline */}
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-2">
          What people are noticing.
        </h2>

        {/* Subtitle */}
        <p className="text-sm text-[#b8c7b8] mb-12">
          Confirmations are supporting observations, not scientific measurements.
        </p>

        {/* 2-Column Grid of 4 Cards matching reference footage */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {reports.map((r) => (
            <div
              key={r.id}
              className="p-7 rounded-2xl bg-[#163825] border border-[#214c33] shadow-xs space-y-4 hover:border-[#2f6847] transition-all"
            >
              {/* Card Header: Category & Status Badge */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-wider uppercase font-mono text-[#a3b899]">
                  {r.category}
                </span>
                <span className="px-3 py-1 rounded-full text-[11px] font-medium bg-[#1e4832] text-[#d2ded2] border border-[#285d40]">
                  {r.statusBadge}
                </span>
              </div>

              {/* Title / Description */}
              <p className="text-base font-semibold text-white leading-snug">
                {r.title}
              </p>

              {/* Location & Metadata */}
              <div className="text-xs text-[#a3b899] font-medium">
                {r.location} · {r.timeStr} · {r.refCode}
              </div>

              {/* Supporting Observations counter */}
              <div className="text-xs text-[#d2ded2] pt-1">
                1 original + {r.observationsCount - 1} confirmations ={' '}
                <strong className="text-white font-semibold">{r.observationsCount} supporting observations</strong>
              </div>

              {/* Action Buttons matching reference */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={() => handleConfirm(r.id)}
                  disabled={confirmed[r.id]}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                    confirmed[r.id]
                      ? 'bg-[#295c3e] text-white border border-[#408a5e]'
                      : 'bg-[#1f4934] hover:bg-[#25573e] text-white border border-[#2b6445]'
                  }`}
                >
                  {confirmed[r.id] ? '✓ Confirmed by you' : "I've experienced this too"}
                </button>

                <button
                  type="button"
                  className="text-xs text-[#a3b899] hover:text-white transition-colors cursor-pointer"
                >
                  This issue is no longer happening
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Small Bottom Disclaimer matching video */}
        <p className="text-xs text-[#7e977e] mt-8 text-center sm:text-left">
          Demonstration reports. In the real flow, confirming will need a verified mobile number (one per report).
        </p>
      </div>
    </section>
  );
}

