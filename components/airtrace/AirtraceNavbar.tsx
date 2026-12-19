'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';

interface NavigationProps {
  onNavClick?: (sectionId: string) => void;
}

export function AirtraceNavbar({ onNavClick }: NavigationProps) {
  const { user, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  function handleScroll(id: string) {
    setMobileMenuOpen(false);
    if (onNavClick) {
      onNavClick(id);
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }

  return (
    <header className="sticky top-0 z-50 bg-[#122c21]/95 backdrop-blur-md border-b border-[#1f4a36]/60 text-[#f5f5e9]">
      <div className="max-w-7xl mx-auto px-6 lg:px-12 h-20 flex items-center justify-between">
        {/* Brand Wordmark */}
        <Link href="/" className="flex items-center gap-3 group">
          <div className="flex flex-col">
            <span className="font-extrabold tracking-wider text-xl uppercase font-sans text-white group-hover:text-[#d5e9a0] transition-colors">
              VayuDrishti
            </span>
            <span className="text-[10px] tracking-widest text-[#a3b899] uppercase font-mono">
              वायुदृष्टि · Environmental Intelligence
            </span>
          </div>
        </Link>

        {/* Desktop Navigation Links matching video */}
        <nav className="hidden lg:flex items-center gap-8 text-[13px] font-medium tracking-wide text-[#d2ded2]">
          <button
            onClick={() => handleScroll('hero')}
            className="hover:text-white transition-colors cursor-pointer"
          >
            Home
          </button>
          <button
            onClick={() => handleScroll('about')}
            className="hover:text-white transition-colors cursor-pointer"
          >
            About Us
          </button>
          <button
            onClick={() => handleScroll('air-quality')}
            className="hover:text-white transition-colors cursor-pointer"
          >
            Air Quality
          </button>
          <button
            onClick={() => handleScroll('community-reports')}
            className="hover:text-white transition-colors cursor-pointer"
          >
            Community Reports
          </button>
          <button
            onClick={() => handleScroll('track')}
            className="hover:text-white transition-colors cursor-pointer"
          >
            Track My Complaint
          </button>
        </nav>

        {/* Action Button: Report Air Pollution (Pale lime with dark green text) */}
        <div className="hidden sm:flex items-center gap-3">
          <button
            onClick={() => handleScroll('report-flow')}
            className="px-5 py-2.5 rounded-xl bg-[#cce3b2] hover:bg-[#d8edbf] text-[#123024] font-semibold text-xs tracking-wide shadow-sm hover:shadow transition-all cursor-pointer"
          >
            Report Air Pollution
          </button>

          {user ? (
            <button
              onClick={() => signOut()}
              className="text-xs text-[#a3b899] hover:text-white underline cursor-pointer ml-1"
            >
              Sign Out
            </button>
          ) : (
            <Link
              href="/login"
              className="text-xs text-[#a3b899] hover:text-white underline cursor-pointer ml-1"
            >
              Sign In
            </Link>
          )}
        </div>

        {/* Mobile menu toggle */}
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="lg:hidden p-2 rounded-lg text-[#d2ded2] hover:bg-[#1a3d2e]"
          aria-label="Toggle Navigation Menu"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            {mobileMenuOpen ? (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
            )}
          </svg>
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#0d2219] border-b border-[#1f4a36] px-6 py-5 space-y-4 text-sm font-medium">
          <button
            onClick={() => handleScroll('hero')}
            className="block w-full text-left text-[#d2ded2] hover:text-white py-1"
          >
            Home
          </button>
          <button
            onClick={() => handleScroll('about')}
            className="block w-full text-left text-[#d2ded2] hover:text-white py-1"
          >
            About Us
          </button>
          <button
            onClick={() => handleScroll('air-quality')}
            className="block w-full text-left text-[#d2ded2] hover:text-white py-1"
          >
            Air Quality
          </button>
          <button
            onClick={() => handleScroll('community-reports')}
            className="block w-full text-left text-[#d2ded2] hover:text-white py-1"
          >
            Community Reports
          </button>
          <button
            onClick={() => handleScroll('track')}
            className="block w-full text-left text-[#d2ded2] hover:text-white py-1"
          >
            Track My Complaint
          </button>
          <button
            onClick={() => handleScroll('report-flow')}
            className="w-full text-center py-2.5 rounded-xl bg-[#cce3b2] text-[#123024] font-semibold text-xs mt-3 block"
          >
            Report Air Pollution
          </button>
        </div>
      )}
    </header>
  );
}

