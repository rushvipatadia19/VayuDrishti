'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ReportForm } from '@/components/report/ReportForm';

type ReporterRole = 'select' | 'citizen' | 'industry' | 'officer';

export function AirtraceReportFlow() {
  const [role, setRole] = useState<ReporterRole>('select');
  const router = useRouter();

  return (
    <section id="report-flow" className="py-24 bg-[#1b412c] text-[#f5f5e9] border-t border-[#235338]">
      <div className="max-w-4xl mx-auto px-6 lg:px-12">
        {/* Eyebrow */}
        <div className="text-[11px] font-bold tracking-[0.25em] text-[#a3b899] uppercase font-mono mb-3">
          REPORT AIR POLLUTION
        </div>

        {/* Dynamic Title based on step */}
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-4">
          {role === 'select'
            ? 'Who are you submitting this report as?'
            : role === 'citizen'
            ? 'Citizen report'
            : role === 'industry'
            ? 'Industry / Factory report'
            : 'Environmental Authority report'}
        </h2>

        {role !== 'select' && (
          <div className="mb-6">
            <button
              onClick={() => setRole('select')}
              className="text-xs text-[#a3b899] hover:text-white underline transition-colors cursor-pointer"
            >
              ← Choose a different role
            </button>
          </div>
        )}

        {/* Step 1: Role Selection matching reference */}
        {role === 'select' && (
          <div className="space-y-2 divide-y divide-[#285d40] border-y border-[#285d40] my-8">
            {/* Citizen option */}
            <div
              onClick={() => setRole('citizen')}
              className="py-6 flex items-center justify-between text-left group hover:text-[#d5e9a0] transition-colors cursor-pointer"
            >
              <div className="space-y-1 pr-4">
                <h3 className="text-xl font-bold tracking-wide">
                  Citizen
                </h3>
                <p className="text-sm text-[#b8c7b8]">
                  Report smoke, dust, fumes or burning you have observed. Mobile OTP only, no account needed.
                </p>
              </div>
              <span className="text-2xl group-hover:translate-x-1.5 transition-transform text-[#a3b899] group-hover:text-[#d5e9a0]">
                →
              </span>
            </div>

            {/* Industry option */}
            <div
              onClick={() => setRole('industry')}
              className="py-6 flex items-center justify-between text-left group hover:text-[#d5e9a0] transition-colors cursor-pointer"
            >
              <div className="space-y-1 pr-4">
                <h3 className="text-xl font-bold tracking-wide">
                  Industry / Factory Representative
                </h3>
                <p className="text-sm text-[#b8c7b8]">
                  Submit emission monitoring data and corrective actions. One-time facility verification required.
                </p>
              </div>
              <span className="text-2xl group-hover:translate-x-1.5 transition-transform text-[#a3b899] group-hover:text-[#d5e9a0]">
                →
              </span>
            </div>

            {/* Officer option */}
            <div
              onClick={() => setRole('officer')}
              className="py-6 flex items-center justify-between text-left group hover:text-[#d5e9a0] transition-colors cursor-pointer"
            >
              <div className="space-y-1 pr-4">
                <h3 className="text-xl font-bold tracking-wide">
                  Environmental Authority / Officer
                </h3>
                <p className="text-sm text-[#b8c7b8]">
                  Record inspections and follow-up actions. Verified official access required.
                </p>
              </div>
              <span className="text-2xl group-hover:translate-x-1.5 transition-transform text-[#a3b899] group-hover:text-[#d5e9a0]">
                →
              </span>
            </div>
          </div>
        )}

        {role === 'select' && (
          <p className="text-xs text-[#7e977e] mt-4">
            Selecting a role only chooses the form. Official access is granted by verification, not by this choice.
          </p>
        )}

        {/* Step 2: Integrated Real Reporting Form */}
        {role !== 'select' && (
          <div className="bg-[#143222] p-6 sm:p-8 rounded-2xl border border-[#235338] shadow-lg mt-6">
            <div className="mb-6 pb-4 border-b border-[#235338] flex items-center justify-between">
              <div>
                <div className="text-xs uppercase font-mono tracking-wider text-[#a3b899]">
                  Active Submission Channel
                </div>
                <div className="text-base font-bold text-white capitalize">
                  {role} Submission Portal
                </div>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#214c33] text-[#d5e9a0] border border-[#2f6847]">
                Authenticated Workflow
              </span>
            </div>

            {/* Embed existing real ReportForm with all Cloudinary & Geoapify logic */}
            <div className="text-stone-900">
              <ReportForm />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

