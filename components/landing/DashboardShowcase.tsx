'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';

type PreviewRole = 'resident' | 'officer';

const HIGHLIGHTS: Record<PreviewRole, { id: string; label: string; detail: string }[]> = {
  resident: [
    {
      id: 'report',
      label: 'Observation-first report',
      detail: 'Log visible smoke, dust, or haze with location search and an optional evidence photo.',
    },
    {
      id: 'trends',
      label: 'Local trends & baseline',
      detail: 'Review PM2.5 and PM10 history from the nearest station clearly marked with its observation date.',
    },
    {
      id: 'track',
      label: 'Traceable case progress',
      detail: 'Follow status changes from Open through Under review, Action taken, and Closed.',
    },
  ],
  officer: [
    {
      id: 'queue',
      label: 'Priority case queue',
      detail: 'Filter open investigations, spot unanalysed reports, and jump straight into evidence review.',
    },
    {
      id: 'assess',
      label: 'Deterministic screening',
      detail: 'Review z-score anomaly checks, 24-hour CPCB NAAQS thresholds, and cited standards.',
    },
    {
      id: 'resolve',
      label: 'Action log & PDF audit',
      detail: 'Record corrective actions, apply permitted status transitions, and export verifiable case PDFs.',
    },
  ],
};

export function DashboardShowcase({ reducedMotion }: { reducedMotion: boolean }) {
  const [role, setRole] = useState<PreviewRole>('resident');
  const [activeHighlight, setActiveHighlight] = useState<string>(HIGHLIGHTS.resident[0].id);

  const switchRole = (next: PreviewRole) => {
    setRole(next);
    setActiveHighlight(HIGHLIGHTS[next][0].id);
  };

  const currentTip =
    HIGHLIGHTS[role].find((h) => h.id === activeHighlight) || HIGHLIGHTS[role][0];

  return (
    <section
      id="dashboard-showcase"
      className="bg-gradient-to-b from-[#DDEFE6] via-[#EEF5F0] to-[#F3F2EA] text-[#103C32] py-20 sm:py-28 px-[4.5%]"
    >
      <div className="max-w-7xl mx-auto space-y-10">
        {/* Heading + Functional 2-Way Toggle */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-xl">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#087C68] font-semibold mb-3">
              Illustrative product preview · Not live data
            </div>
            <h2 className="vayu-serif text-[clamp(2.4rem,4.8vw,4.4rem)] leading-[0.98] text-[#073F35]">
              One report,
              <br />
              <span className="vayu-serif-italic">two perspectives.</span>
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Preview role perspective"
            className="inline-flex p-1 rounded-full bg-white border border-[#CFE0D6] shadow-xs self-start"
          >
            {(['resident', 'officer'] as const).map((r) => {
              const active = role === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchRole(r)}
                  className={`px-6 py-2.5 rounded-full text-sm font-semibold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#073F35] ${
                    active ? 'bg-[#073F35] text-white' : 'text-[#395B50] hover:text-[#073F35]'
                  }`}
                >
                  {r}
                </button>
              );
            })}
          </div>
        </div>

        {/* Highlight Selector Pills */}
        <div className="flex flex-wrap items-center gap-2.5">
          {HIGHLIGHTS[role].map((h) => {
            const on = h.id === activeHighlight;
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => setActiveHighlight(h.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  on
                    ? 'bg-[#B0EFD1] border-[#087C68]/40 text-[#073F35]'
                    : 'bg-white/80 border-[#CFE0D6] text-[#456358] hover:bg-white'
                }`}
              >
                {h.label}
              </button>
            );
          })}
          <p className="w-full text-sm text-[#3E5C52] mt-1">{currentTip.detail}</p>
        </div>

        {/* Single Clear Responsive Product Preview */}
        <div className="rounded-[26px] border border-[#CFE0D6] bg-white/75 p-4 sm:p-6 shadow-sm overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.div
              key={role}
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: reducedMotion ? 0 : 0.28 }}
              className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-4"
            >
              {/* Preview Inset Forest Sidebar */}
              <div className="rounded-[20px] bg-[#103C32] text-white p-4 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="text-sm font-semibold tracking-tight px-2">VayuDrishti</div>
                  <div className="space-y-1 text-xs">
                    {(role === 'resident'
                      ? ['Overview', 'Air quality map', 'Report pollution', 'My reports', 'Community']
                      : ['Overview', 'Case queue', 'Air quality map', 'Evidence review', 'Audit PDFs']
                    ).map((item, idx) => (
                      <div
                        key={item}
                        className={`px-3 py-2 rounded-xl ${
                          idx === 0 ? 'bg-[#B0EFD1] text-[#103C32] font-semibold' : 'text-[#DCEBE4]'
                        }`}
                      >
                        {item}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="px-2 pt-3 border-t border-white/10 text-[11px] text-[#A8C9BA]">
                  Example · {role === 'resident' ? 'Resident View' : 'Officer View'}
                </div>
              </div>

              {/* Preview Workspace */}
              {role === 'resident' ? (
                <div className="space-y-4">
                  <div className="rounded-[20px] bg-[#103C32] text-white p-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-[#B8D9CB]">Mumbai, Maharashtra · Historical example</div>
                      <div className="text-2xl vayu-serif mt-0.5">
                        Air quality in <span className="vayu-serif-italic">Mumbai</span>
                      </div>
                    </div>
                    <span className="px-4 py-2 rounded-full bg-[#FFB67D] text-[#103C32] text-xs font-semibold">
                      + Report pollution
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-2xl bg-white border border-[#E3EBE5] p-4">
                      <div className="text-xs text-[#5B7066]">PM2.5 (Example)</div>
                      <div className="text-2xl font-bold tabular-nums mt-1">32.3 <span className="text-xs font-normal">µg/m³</span></div>
                    </div>
                    <div className="rounded-2xl bg-white border border-[#E3EBE5] p-4">
                      <div className="text-xs text-[#5B7066]">PM10 (Example)</div>
                      <div className="text-2xl font-bold tabular-nums mt-1">61.4 <span className="text-xs font-normal">µg/m³</span></div>
                    </div>
                    <div className="rounded-2xl bg-white border border-[#E3EBE5] p-4">
                      <div className="text-xs text-[#5B7066]">My reports</div>
                      <div className="text-2xl font-bold tabular-nums mt-1">3 <span className="text-xs font-normal text-[#087C68]">2 active</span></div>
                    </div>
                  </div>
                  <div className="rounded-2xl bg-white border border-[#E3EBE5] p-4 space-y-2 text-xs">
                    <div className="font-semibold text-[#103C32]">Example tracked report</div>
                    <div className="flex flex-wrap items-center justify-between gap-2 py-2 border-t border-[#EEF3EF]">
                      <span>Smoke &amp; dust near shoreline · Example location</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#FBE6B8] text-[#6B4A08] font-semibold">Under review</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-[20px] bg-[#103C32] text-white p-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-[#B8D9CB]">Compliance Queue · Illustrative Officer View</div>
                      <div className="text-2xl vayu-serif mt-0.5">
                        Cases awaiting <span className="vayu-serif-italic">review</span>
                      </div>
                    </div>
                    <span className="px-4 py-2 rounded-full bg-[#B0EFD1] text-[#103C32] text-xs font-semibold">
                      Export PDF Audit
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-2xl bg-white border border-[#E3EBE5] p-4">
                      <div className="text-xs text-[#5B7066]">Needs triage</div>
                      <div className="text-2xl font-bold tabular-nums mt-1">4</div>
                    </div>
                    <div className="rounded-2xl bg-white border border-[#E3EBE5] p-4">
                      <div className="text-xs text-[#5B7066]">CPCB screening</div>
                      <div className="text-xs font-medium mt-2 text-[#087C68]">Deterministic threshold check</div>
                    </div>
                    <div className="rounded-2xl bg-white border border-[#E3EBE5] p-4">
                      <div className="text-xs text-[#5B7066]">Status transition</div>
                      <div className="text-xs font-medium mt-2 text-[#103C32]">Open → Under review → Closed</div>
                    </div>
                  </div>
                  <div className="rounded-2xl bg-white border border-[#E3EBE5] p-4 space-y-2 text-xs">
                    <div className="font-semibold text-[#103C32]">Example officer action record</div>
                    <div className="flex flex-wrap items-center justify-between gap-2 py-2 border-t border-[#EEF3EF]">
                      <span>Field inspection note logged · Evidence attached</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#D6E7FA] text-[#1B4A82] font-semibold">Action taken</span>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <p className="text-xs text-[#4F685E]">
          This preview uses illustrative sample figures only and does not change your signed-in role or query protected APIs.
        </p>
      </div>
    </section>
  );
}
