'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

interface LivingHeaderProps {
  scrolled: boolean;
  paused: boolean;
  reducedMotion: boolean;
  onTogglePause: () => void;
  onJump: (id: string) => void;
}

export function LivingHeader({
  scrolled,
  paused,
  reducedMotion,
  onTogglePause,
  onJump,
}: LivingHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const handleLink = (id: string) => {
    setMenuOpen(false);
    onJump(id);
  };

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-300 ${
        scrolled
          ? 'bg-[#041d19]/80 backdrop-blur-md border-b border-white/10 py-3.5'
          : 'vayu-scrim-header pt-6 pb-8 sm:pt-[30px]'
      }`}
    >
      <div className="w-full max-w-[100vw] px-4 sm:px-[4.5%] flex items-center justify-between gap-3 box-border">
        {/* Brand mark + wordmark */}
        <button
          type="button"
          onClick={() => handleLink('living-pond')}
          className="flex items-center gap-2.5 text-[#F5F5ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFAB79] rounded-md"
          aria-label="VayuDrishti home"
        >
          <svg
            className="w-8 h-6 text-[#F5F5ED] shrink-0"
            viewBox="0 0 36 22"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 7c5-4 10-4 15 0s10 4 15-1" />
            <path d="M5 13c5-3.5 9-3.5 14 0s8 3.5 13-1" />
            <path d="M9 18.5c4-2 7-2 11 0" opacity="0.72" />
          </svg>
          <span className="vayu-serif text-[22px] sm:text-[25px] leading-none tracking-[-0.01em] text-[#F5F5ED]">
            VayuDrishti
          </span>
        </button>

        {/* Desktop navigation in exact reference order */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7 lg:gap-8 text-[15px] text-[#F5F5ED]">
          <button
            type="button"
            onClick={() => handleLink('explore-environment')}
            className="hover:text-[#FFAB79] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFAB79] rounded"
          >
            Explore
          </button>
          <button
            type="button"
            onClick={() => handleLink('how-it-works')}
            className="hover:text-[#FFAB79] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFAB79] rounded"
          >
            How it works
          </button>
          <button
            type="button"
            onClick={() => handleLink('track')}
            className="hover:text-[#FFAB79] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFAB79] rounded"
          >
            Track report
          </button>
          <Link
            href="/login"
            className="vayu-btn-outline inline-flex items-center gap-1.5 px-4 py-1.5 text-[14px] font-medium"
          >
            <span>Sign in</span>
            <span aria-hidden="true">↗</span>
          </Link>

          {!reducedMotion && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-pressed={paused}
              aria-label={paused ? 'Resume background motion' : 'Pause background motion'}
              title={paused ? 'Resume motion' : 'Pause motion'}
              className="w-8 h-8 rounded-full border border-white/25 hover:border-white/60 flex items-center justify-center text-[#F5F5ED]/85 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFAB79]"
            >
              {paused ? (
                <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M4 2.5v11l9-5.5L4 2.5z" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <rect x="3.5" y="3" width="3" height="10" rx="0.8" />
                  <rect x="9.5" y="3" width="3" height="10" rx="0.8" />
                </svg>
              )}
            </button>
          )}
        </nav>

        {/* Mobile Menu Trigger (44px target) */}
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-expanded={menuOpen}
          aria-label="Open menu"
          className="md:hidden min-w-[44px] min-h-[44px] px-3 rounded-full border border-white/35 bg-[#041d19]/50 text-[#F5F5ED] text-sm font-medium inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFAB79]"
        >
          <span>Menu</span>
        </button>
      </div>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-[#041a16]/95 backdrop-blur-md flex flex-col p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div className="flex items-center justify-between pb-6 border-b border-white/15">
            <span className="vayu-serif text-2xl text-[#F5F5ED]">VayuDrishti</span>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={() => {
                setMenuOpen(false);
                triggerRef.current?.focus();
              }}
              aria-label="Close menu"
              className="min-w-[44px] min-h-[44px] px-4 rounded-full border border-white/35 text-sm text-[#F5F5ED]"
            >
              Close
            </button>
          </div>
          <nav className="flex flex-col gap-3 py-8 text-xl text-[#F5F5ED]">
            <button type="button" onClick={() => handleLink('explore-environment')} className="text-left py-2.5 border-b border-white/10">
              Explore
            </button>
            <button type="button" onClick={() => handleLink('how-it-works')} className="text-left py-2.5 border-b border-white/10">
              How it works
            </button>
            <button type="button" onClick={() => handleLink('track')} className="text-left py-2.5 border-b border-white/10">
              Track report
            </button>
            <button type="button" onClick={() => handleLink('report-flow')} className="text-left py-2.5 border-b border-white/10 text-[#FFAB79]">
              Report an issue ↗
            </button>
            <Link href="/login" onClick={() => setMenuOpen(false)} className="py-2.5">
              Sign in ↗
            </Link>
          </nav>
          {!reducedMotion && (
            <button
              type="button"
              onClick={onTogglePause}
              className="mt-auto py-3 px-4 rounded-full border border-white/25 text-sm text-[#F5F5ED]"
            >
              {paused ? 'Resume background motion' : 'Pause background motion'}
            </button>
          )}
        </div>
      )}
    </header>
  );
}
