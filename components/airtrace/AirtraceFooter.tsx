'use client';

import React from 'react';
import Link from 'next/link';

export function AirtraceFooter() {
  return (
    <footer className="py-16 bg-[#122c21] text-[#f5f5e9] border-t border-[#1f4a36]">
      <div className="max-w-7xl mx-auto px-6 lg:px-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-12 items-start">
          {/* Left Brand Summary matching video */}
          <div className="md:col-span-6 space-y-4">
            <div className="text-xl font-extrabold tracking-wider uppercase text-white font-sans">
              VayuDrishti
            </div>
            <p className="text-xs sm:text-sm text-[#a3b899] max-w-sm leading-relaxed">
              Connecting citizens, industries and environmental authorities around air-pollution
              reporting and monitoring.
            </p>
          </div>

          {/* Middle Column: Platform Links */}
          <div className="md:col-span-3 space-y-3">
            <div className="text-xs font-bold font-mono tracking-wider uppercase text-white">
              Platform
            </div>
            <ul className="space-y-2 text-xs text-[#a3b899]">
              <li>
                <Link href="/login" className="hover:text-white transition-colors">
                  Contact
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white transition-colors">
                  Terms & Conditions
                </Link>
              </li>
            </ul>
          </div>

          {/* Right Column: Data Sources */}
          <div className="md:col-span-3 space-y-3">
            <div className="text-xs font-bold font-mono tracking-wider uppercase text-white">
              Data sources
            </div>
            <ul className="space-y-2 text-xs text-[#a3b899]">
              <li>CPCB (Central Pollution Control Board)</li>
              <li>SPCB / DPCC Ambient Stations</li>
              <li>OpenAQ Historical Baselines</li>
            </ul>
          </div>
        </div>

        {/* Bottom copyright line */}
        <div className="mt-14 pt-8 border-t border-[#1a3d2e] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#7e977e]">
          <div>
            © {new Date().getFullYear()} VayuDrishti (वायुदृष्टि) · Statutory Environmental Intelligence
          </div>
          <div>
            CPCB NAAQS 2009 Standards Compliant
          </div>
        </div>
      </div>
    </footer>
  );
}

