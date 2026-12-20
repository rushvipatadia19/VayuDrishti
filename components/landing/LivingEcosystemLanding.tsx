'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { AnimatePresence, motion } from 'motion/react';
import './landing.css';
import { ENVIRONMENT_HOTSPOTS, STORY_BEATS, STORY_TABS } from './content';
import type { HotspotId, StoryTabId } from './types';
import { useMotionPreferences } from './useReducedMotionAndPrefs';
import { LivingHeader } from './LivingHeader';
import { NightMapSection } from './NightMapSection';
import { DashboardShowcase } from './DashboardShowcase';
import { AirtraceReportFlow } from '@/components/airtrace/AirtraceReportFlow';
import { AirtraceTrackComplaint } from '@/components/airtrace/AirtraceTrackComplaint';
import { AirtraceFooter } from '@/components/airtrace/AirtraceFooter';

// Lazy-load the photorealistic WebGL GLSL shader canvas strictly on the client
const PhotorealEcosystemCanvas = dynamic(
  () => import('./PhotorealEcosystemCanvas').then((m) => ({ default: m.PhotorealEcosystemCanvas })),
  { ssr: false }
);

gsap.registerPlugin(ScrollTrigger);

export function LivingEcosystemLanding() {
  const prefs = useMotionPreferences();
  const useStaticFallback = prefs.reducedMotion || prefs.saveData || !prefs.webglSupported;

  const [webglReady, setWebglReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [scrolledHeader, setScrolledHeader] = useState(false);
  const [activeHotspot, setActiveHotspot] = useState<HotspotId>('air');
  const [activeBeat, setActiveBeat] = useState<number>(0);
  const [pinVisible, setPinVisible] = useState(false);
  const [reportOpen, setReportOpen] = useState(true);
  const [trackOpen, setTrackOpen] = useState(true);

  // Continuous normalized progress (0..1) mutated by GSAP ScrollTrigger outside React state
  const progressRef = useRef<number>(0);
  const journeyRef = useRef<HTMLDivElement>(null);
  const heroOverlayRef = useRef<HTMLDivElement>(null);
  const exploreOverlayRef = useRef<HTMLDivElement>(null);
  const sunsetOverlayRef = useRef<HTMLDivElement>(null);
  const sunsetLockRef = useRef<number>(0);

  const showWebgl = !useStaticFallback && !webglFailed;

  const currentBeat = STORY_BEATS[activeBeat] || STORY_BEATS[0];
  const currentHotspot =
    ENVIRONMENT_HOTSPOTS.find((h) => h.id === activeHotspot) || ENVIRONMENT_HOTSPOTS[0];

  // Jump cleanly to any named section or sticky journey progress (including #explore-environment & #how-it-works)
  const handleJump = useCallback((id: string) => {
    if (id === 'report-flow') setReportOpen(true);
    if (id === 'track') setTrackOpen(true);

    // Sticky journey milestones scroll directly to the matching camera angle!
    if (journeyRef.current && !useStaticFallback) {
      const rect = journeyRef.current.getBoundingClientRect();
      const topAbs = rect.top + window.scrollY;
      const scrollable = Math.max(1, journeyRef.current.offsetHeight - window.innerHeight);

      if (id === 'living-pond') {
        window.scrollTo({ top: topAbs, behavior: prefs.reducedMotion ? 'auto' : 'smooth' });
        return;
      }
      if (id === 'explore-environment') {
        window.scrollTo({
          top: topAbs + 0.44 * scrollable,
          behavior: prefs.reducedMotion ? 'auto' : 'smooth',
        });
        return;
      }
      if (id === 'how-it-works') {
        sunsetLockRef.current = performance.now() + 1200;
        setActiveBeat(0);
        window.scrollTo({
          top: topAbs + 0.62 * scrollable,
          behavior: prefs.reducedMotion ? 'auto' : 'smooth',
        });
        return;
      }
    }

    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({
      behavior: prefs.reducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });

    if (id === 'report-flow') {
      window.setTimeout(() => {
        const focusable = el.querySelector<HTMLElement>('button, input, textarea, [tabindex="0"]');
        focusable?.focus({ preventScroll: true });
      }, 450);
    }
  }, [prefs.reducedMotion, useStaticFallback]);

  // Support direct hash navigation on initial load (e.g. /#how-it-works or /#explore-environment)
  useEffect(() => {
    const hash = window.location.hash.replace('#', '');
    if (hash === 'how-it-works' || hash === 'explore-environment') {
      const t = window.setTimeout(() => handleJump(hash), 180);
      return () => window.clearTimeout(t);
    }
  }, [handleJump]);

  // Synchronized tab click -> scroll cleanly into that beat's scroll interval without fighting listener
  const jumpToBeat = useCallback((beatIdx: number) => {
    const clamped = Math.max(0, Math.min(STORY_BEATS.length - 1, beatIdx));
    sunsetLockRef.current = performance.now() + 950;
    setActiveBeat(clamped);

    if (journeyRef.current && !prefs.reducedMotion) {
      const rect = journeyRef.current.getBoundingClientRect();
      const topAbs = rect.top + window.scrollY;
      const scrollable = Math.max(1, journeyRef.current.offsetHeight - window.innerHeight);
      // Sunset story spans progress 0.60 -> 0.96 inside the unhurried 740vh sticky journey
      const targetP = 0.61 + (clamped / STORY_BEATS.length) * 0.34;
      window.scrollTo({
        top: topAbs + targetP * scrollable,
        behavior: 'smooth',
      });
    }
  }, [prefs.reducedMotion]);

  // Header tint listener
  useEffect(() => {
    const onScroll = () => {
      setScrolledHeader(window.scrollY > 80);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // ONE single GSAP ScrollTrigger with silky scrub: 1.35 inertia across a generous 740vh journey
  useEffect(() => {
    if (useStaticFallback || !journeyRef.current) return;

    const trigger = ScrollTrigger.create({
      trigger: journeyRef.current,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 1.35,
      onUpdate: (self) => {
        const p = self.progress;
        progressRef.current = p;

        // Scene 01 Pond Hero: steady hold 0..0.15, calm fade 0.15..0.27
        if (heroOverlayRef.current) {
          const heroAlpha = Math.max(0, 1 - Math.max(0, (p - 0.15) / 0.12));
          const active = heroAlpha > 0.08;
          heroOverlayRef.current.style.opacity = String(heroAlpha);
          heroOverlayRef.current.style.visibility = active ? 'visible' : 'hidden';
          heroOverlayRef.current.style.pointerEvents = active ? 'auto' : 'none';
          heroOverlayRef.current.style.zIndex = active ? '25' : '10';
          heroOverlayRef.current.style.transform = `translate3d(0, ${(1 - heroAlpha) * -18}px, 0)`;
        }

        // Scene 03 Connected Waterfront: smooth fade in 0.34..0.41, generous hold 0.41..0.52, clean fade 0.52..0.58
        if (exploreOverlayRef.current) {
          const fadeIn = Math.max(0, Math.min(1, (p - 0.34) / 0.07));
          const fadeOut = Math.max(0, 1 - Math.max(0, (p - 0.52) / 0.06));
          const alpha = fadeIn * fadeOut;
          const active = alpha > 0.08;
          exploreOverlayRef.current.style.opacity = String(alpha);
          exploreOverlayRef.current.style.visibility = active ? 'visible' : 'hidden';
          exploreOverlayRef.current.style.pointerEvents = active ? 'auto' : 'none';
          exploreOverlayRef.current.style.zIndex = active ? '25' : '10';
        }

        // Scene 04 Observation to Action (Golden Sunset -> Blue Hour -> Midnight): 0.58..0.98
        if (sunsetOverlayRef.current) {
          const alpha = Math.max(0, Math.min(1, (p - 0.57) / 0.06));
          const active = alpha > 0.08;
          sunsetOverlayRef.current.style.opacity = String(alpha);
          sunsetOverlayRef.current.style.visibility = active ? 'visible' : 'hidden';
          sunsetOverlayRef.current.style.pointerEvents = active ? 'auto' : 'none';
          sunsetOverlayRef.current.style.zIndex = active ? '25' : '10';
        }

        setPinVisible(p >= 0.59 && p <= 0.89);

        if (performance.now() > sunsetLockRef.current && p >= 0.59) {
          const local = Math.max(0, Math.min(0.999, (p - 0.60) / 0.36));
          const idx = Math.floor(local * STORY_BEATS.length);
          setActiveBeat((prev) => (prev === idx ? prev : idx));
        }
      },
    });

    return () => {
      trigger.kill();
    };
  }, [useStaticFallback]);

  // Static / reduced-motion layout renders every moment cleanly in normal flow
  if (useStaticFallback) {
    return (
      <div className="vayu-living-root">
        <LivingHeader
          scrolled={scrolledHeader}
          paused={true}
          reducedMotion={true}
          onTogglePause={() => {}}
          onJump={handleJump}
        />

        {/* 01 · Static Pond Hero */}
        <section id="living-pond" className="relative min-h-screen flex items-center overflow-hidden bg-[#04251f]">
          <img
            src="/landing/poster-pond.jpg"
            alt="Deep jade koi pond with lily pads and dappled sunlight"
            className="absolute inset-0 w-full h-full object-cover object-[72%_50%] sm:object-center"
          />
          <div className="absolute inset-0 vayu-scrim-hero" aria-hidden="true" />
          <div className="relative z-10 w-full px-[4.8%] pt-28 pb-20 max-w-2xl">
            <h1 className="vayu-hero-title vayu-serif">
              Notice a change?
              <br />
              <span className="vayu-serif-italic">Report it here.</span>
            </h1>
            <p className="text-[18px] sm:text-[21px] text-[#F5F5ED]/90 mt-6 max-w-lg leading-snug">
              Report pollution near you and follow the response from first alert to action.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-6">
              <button type="button" onClick={() => handleJump('report-flow')} className="vayu-btn-peach px-6 py-3 text-[15px] inline-flex items-center gap-2">
                <span>Report an issue</span>
                <span aria-hidden="true">↗</span>
              </button>
              <button type="button" onClick={() => handleJump('track')} className="text-[15px] text-[#F5F5ED] hover:text-[#FFAB79] transition-colors inline-flex items-center gap-2">
                <span>Track a report</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleJump('explore-environment')}
            className="absolute bottom-7 left-[4.8%] z-10 text-sm text-[#F5F5ED]/90 hover:text-white inline-flex items-center gap-2"
          >
            <span aria-hidden="true">↓</span>
            <span>Scroll to explore</span>
          </button>
        </section>

        {/* 03 · Explorer (Reduced motion flow) */}
        <section id="explore-environment" className="bg-[#073F35] py-20 px-[4.8%]">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#FFAB79]">Explore the environment</div>
            <h2 className="vayu-section-title vayu-serif">One environment. Multiple concerns.</h2>
            <div className="flex flex-wrap gap-2">
              {ENVIRONMENT_HOTSPOTS.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setActiveHotspot(h.id)}
                  className={`px-4 py-2 rounded-full text-sm border transition-colors ${
                    activeHotspot === h.id ? 'bg-[#FFAB79] text-[#082b24] border-[#FFAB79] font-semibold' : 'border-white/25 text-[#F5F5ED]'
                  }`}
                >
                  {h.label} · {h.status}
                </button>
              ))}
            </div>
            <div className="rounded-2xl bg-[#04251f]/80 border border-white/15 p-6 space-y-3 text-sm text-[#F5F5ED]/90">
              <div className="flex items-center gap-2">
                <strong className="text-lg vayu-serif">{currentHotspot.label}</strong>
                <span className="text-xs px-2 py-0.5 rounded-full bg-white/10">{currentHotspot.status}</span>
              </div>
              <p>{currentHotspot.whatToNotice}</p>
              <p className="text-[#F5F5ED]/75">{currentHotspot.platformSupport}</p>
            </div>
          </div>
        </section>

        {/* 04 · Sunset Story (Static poster fallback) */}
        <section id="how-it-works" className="relative min-h-[680px] flex items-center overflow-hidden bg-[#0a2326]">
          <img
            src="/landing/poster-sunset.jpg"
            alt="Sunset over Mumbai-inspired skyline and cable-stayed bridge"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 vayu-scrim-sunset" aria-hidden="true" />
          <div className="relative z-10 w-full px-[4.8%] py-20 max-w-2xl space-y-6">
            <div className="text-[12px] uppercase tracking-[0.2em] text-[#F5F5ED]/85">
              HOW IT WORKS &nbsp;/&nbsp; {currentBeat.tabNumber} — 03
            </div>
            <h2 className="vayu-section-title vayu-serif">
              From a report
              <br />
              <span className="vayu-serif-italic">to a response.</span>
            </h2>
            <div role="tablist" aria-label="Case story stages" className="flex items-center gap-7 border-b border-white/20">
              {STORY_TABS.map((t) => {
                const isActive = currentBeat.tab === t.id;
                return (
                  <button
                    key={t.id}
                    role="tab"
                    type="button"
                    aria-selected={isActive}
                    onClick={() => setActiveBeat(t.firstBeat)}
                    className={`pb-3 text-[15px] border-b-2 transition-colors ${
                      isActive ? 'border-[#FFAB79] text-[#F5F5ED] font-medium' : 'border-transparent text-[#F5F5ED]/70'
                    }`}
                  >
                    <span className="text-xs opacity-70 mr-1.5">{t.number}</span>
                    {t.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[18px] leading-relaxed text-[#F5F5ED]/92 max-w-md">{currentBeat.copy}</p>
            <p className="text-sm text-[#F5F5ED]/75 max-w-md">{currentBeat.detail}</p>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setActiveBeat((b) => Math.max(0, b - 1))} disabled={activeBeat === 0} className="vayu-btn-outline px-4 py-1.5 text-xs disabled:opacity-40">
                ← Previous
              </button>
              <button type="button" onClick={() => setActiveBeat((b) => Math.min(STORY_BEATS.length - 1, b + 1))} disabled={activeBeat === STORY_BEATS.length - 1} className="vayu-btn-outline px-4 py-1.5 text-xs disabled:opacity-40">
                Next →
              </button>
            </div>
          </div>
        </section>

        <NightMapSection onReportHere={() => handleJump('report-flow')} />
        <DashboardShowcase reducedMotion={true} />
        <ClosingSunrise
          reportOpen={reportOpen}
          setReportOpen={setReportOpen}
          trackOpen={trackOpen}
          setTrackOpen={setTrackOpen}
          onJump={handleJump}
        />
        <AirtraceFooter />
      </div>
    );
  }

  return (
    <div className="vayu-living-root">
      <LivingHeader
        scrolled={scrolledHeader}
        paused={paused}
        reducedMotion={prefs.reducedMotion}
        onTogglePause={() => setPaused((p) => !p)}
        onJump={handleJump}
      />

      {/* CONTINUOUS STICKY PHOTOREALISTIC WEBGL JOURNEY (Moments 01 -> 02 -> 03 -> 04) */}
      <div
        ref={journeyRef}
        id="living-pond"
        className="relative"
        style={{ height: prefs.isMobile ? '520vh' : '740vh' }}
      >
        <div className="sticky top-0 h-[100svh] w-full overflow-hidden bg-[#04251f]">
          {/* Instant photorealistic poster shown immediately before WebGL mounts */}
          <img
            src="/landing/poster-pond.jpg"
            alt="Deep jade koi pond with lily pads and dappled sunlight"
            className={`absolute inset-0 w-full h-full object-cover object-[72%_50%] sm:object-center transition-opacity duration-500 ${
              webglReady && showWebgl ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          />

          {/* Shared GLSL Photorealistic Shader Canvas (real pond ripples + sun shimmer + locked sunset→night time-lapse) */}
          {showWebgl && (
            <PhotorealEcosystemCanvas
              progressRef={progressRef}
              activeHotspot={activeHotspot}
              paused={paused}
              isMobile={prefs.isMobile}
              onReady={() => setWebglReady(true)}
              onFallback={() => setWebglFailed(true)}
            />
          )}

          {/* MOMENT 01 · OPENING HERO OVERLAY */}
          <div
            ref={heroOverlayRef}
            style={{ zIndex: 25, visibility: 'visible', opacity: 1, pointerEvents: 'auto' }}
            className="absolute inset-0 flex flex-col justify-between vayu-scrim-hero transition-opacity duration-200 max-w-full overflow-hidden"
          >
            <div className="pt-[20vh] sm:pt-[24vh] px-5 sm:px-[4.8%] w-full max-w-3xl box-border">
              <h1 className="vayu-hero-title vayu-serif break-words">
                Notice a change?
                <br />
                <span className="vayu-serif-italic">Report it here.</span>
              </h1>
              <p className="text-[16px] sm:text-[20px] text-[#F5F5ED]/92 mt-5 sm:mt-6 w-full max-w-[440px] leading-snug">
                Report pollution near you and follow the response from first alert to action.
              </p>
              <div className="mt-7 sm:mt-8 flex flex-wrap items-center gap-5 sm:gap-7">
                <button
                  type="button"
                  onClick={() => handleJump('report-flow')}
                  className="vayu-btn-peach px-6 py-3 min-h-[44px] text-[15px] inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Report an issue</span>
                  <span aria-hidden="true">↗</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleJump('track')}
                  className="min-h-[44px] text-[15px] text-[#F5F5ED] hover:text-[#FFAB79] transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Track a report</span>
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </div>

            <div className="px-[4.8%] pb-8 vayu-safe-bottom">
              <button
                type="button"
                onClick={() => handleJump('explore-environment')}
                className="text-sm text-[#F5F5ED]/90 hover:text-white inline-flex items-center gap-2 cursor-pointer"
              >
                <span aria-hidden="true">↓</span>
                <span>Scroll to explore</span>
              </button>
            </div>
          </div>

          {/* MOMENT 03 · EXPLORE THE ENVIRONMENT OVERLAY */}
          <div
            ref={exploreOverlayRef}
            style={{ zIndex: 10, visibility: 'hidden', opacity: 0, pointerEvents: 'none' }}
            className="absolute inset-0 flex flex-col justify-between px-[4.8%] pt-24 pb-8 vayu-scrim-explorer transition-opacity duration-300"
          >
            <div className="max-w-xl">
              <div className="text-[11px] uppercase tracking-[0.22em] text-[#FFAB79] font-medium mb-2">
                Explore the environment
              </div>
              <h2 className="vayu-serif text-[clamp(2rem,4.2vw,3.8rem)] leading-[1.02] text-[#F5F5ED] drop-shadow">
                One environment. Multiple concerns.
              </h2>
            </div>

            {/* Interactive floating hotspots on desktop — positioned clearly in open canvas away from bottom-left card */}
            <div className="hidden md:block absolute inset-0 pointer-events-none">
              {ENVIRONMENT_HOTSPOTS.map((h) => {
                const selected = h.id === activeHotspot;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setActiveHotspot(h.id)}
                    style={{ left: `${h.xPct}%`, top: `${h.yPct}%` }}
                    className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold border backdrop-blur-sm transition-all cursor-pointer shadow-lg ${
                      selected
                        ? 'bg-[#FFAB79] text-[#082b24] border-[#FFAB79] scale-105'
                        : 'bg-[#041d19]/80 text-[#F5F5ED] border-white/45 hover:border-[#FFAB79]'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${selected ? 'bg-[#082b24]' : 'bg-[#FFAB79]'}`} aria-hidden="true" />
                    <span>{h.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Calm high-contrast bottom-left info area (narrowed so all 4 scene pins remain unobstructed) */}
            <div className="max-w-[440px] rounded-2xl bg-[#041d19]/92 backdrop-blur-md border border-white/25 p-5 shadow-2xl space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {ENVIRONMENT_HOTSPOTS.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setActiveHotspot(h.id)}
                    className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                      activeHotspot === h.id
                        ? 'bg-[#FFAB79] text-[#082b24] border-[#FFAB79]'
                        : 'border-white/20 text-[#F5F5ED]/85 hover:bg-white/10'
                    }`}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <h3 className="vayu-serif text-2xl text-[#F5F5ED]">{currentHotspot.label}</h3>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${currentHotspot.status === 'Active' ? 'bg-[#087C68] text-white' : 'bg-white/15 text-[#F5F5ED]/85'}`}>
                  {currentHotspot.status}
                </span>
              </div>
              <p className="text-sm text-[#F5F5ED]/90">{currentHotspot.whatToNotice}</p>
              <p className="text-xs text-[#F5F5ED]/75">{currentHotspot.platformSupport}</p>
              {currentHotspot.ctaLabel && currentHotspot.ctaTarget && (
                <button
                  type="button"
                  onClick={() => handleJump(currentHotspot.ctaTarget!.replace('#', ''))}
                  className="text-xs font-semibold text-[#FFAB79] hover:underline"
                >
                  {currentHotspot.ctaLabel} →
                </button>
              )}
            </div>
          </div>

          {/* MOMENT 04 · SUNSET CASE STORY OVERLAY (reproduces lower reference frame!) */}
          <div
            ref={sunsetOverlayRef}
            style={{ zIndex: 10, visibility: 'hidden', opacity: 0, pointerEvents: 'none' }}
            className="absolute inset-0 flex flex-col justify-center px-[4.8%] vayu-scrim-sunset transition-opacity duration-300"
          >
            <div className="max-w-lg space-y-5 sm:space-y-6">
              <div className="text-[11px] sm:text-[12px] uppercase tracking-[0.22em] text-[#F5F5ED]/90">
                HOW IT WORKS &nbsp;&nbsp;/&nbsp;&nbsp; {currentBeat.tabNumber} — 03
              </div>
              <h2 className="vayu-section-title vayu-serif">
                From a report
                <br />
                <span className="vayu-serif-italic">to a response.</span>
              </h2>

              {/* Exact 3 Tabs matching reference with thin peach underline */}
              <div role="tablist" aria-label="Incident lifecycle stages" className="flex items-center gap-7 sm:gap-9 border-b border-white/22">
                {STORY_TABS.map((t) => {
                  const active = currentBeat.tab === t.id;
                  return (
                    <button
                      key={t.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => jumpToBeat(t.firstBeat)}
                      className={`pb-3 text-[15px] sm:text-[16px] relative transition-colors cursor-pointer ${
                        active ? 'text-[#F5F5ED] font-medium' : 'text-[#F5F5ED]/68 hover:text-[#F5F5ED]'
                      }`}
                    >
                      <span className="text-xs opacity-70 mr-1.5">{t.number}</span>
                      <span>{t.label}</span>
                      {active && (
                        <motion.span
                          layoutId="vayu-story-underline"
                          className="absolute left-0 right-0 -bottom-[1px] h-[3px] bg-[#FFAB79] rounded-full"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={currentBeat.index}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24 }}
                  className="space-y-3"
                >
                  <p className="text-[17px] sm:text-[19px] text-[#F5F5ED]/95 leading-snug max-w-[420px]">
                    {currentBeat.copy}
                  </p>
                  <p className="text-xs sm:text-sm text-[#F5F5ED]/75 max-w-[420px] leading-relaxed">
                    {currentBeat.detail}
                  </p>
                </motion.div>
              </AnimatePresence>

              {/* Accessible Previous / Next beat controls */}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => jumpToBeat(activeBeat - 1)}
                  disabled={activeBeat === 0}
                  className="vayu-btn-outline px-3.5 py-1.5 text-xs disabled:opacity-35 cursor-pointer"
                >
                  ← Prev
                </button>
                <span className="text-xs text-[#F5F5ED]/70 tabular-nums">
                  {activeBeat + 1} / {STORY_BEATS.length} · {currentBeat.stageName}
                </span>
                <button
                  type="button"
                  onClick={() => jumpToBeat(activeBeat + 1)}
                  disabled={activeBeat === STORY_BEATS.length - 1}
                  className="vayu-btn-outline px-3.5 py-1.5 text-xs disabled:opacity-35 cursor-pointer"
                >
                  Next →
                </button>
              </div>
            </div>

            {/* Anchored shoreline pin ("Waste by the lake / Example report") positioned squarely on the sunlit wet rock */}
            {pinVisible && (
              <div
                style={{ left: '53.5%', top: '82%' }}
                className="hidden sm:block absolute pointer-events-none transition-opacity duration-500"
              >
                <span className="vayu-pin-halo absolute w-7 h-7 rounded-full border border-[#FFAB79]/80" />
                <span className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#FFAB79] text-[#082b24] flex items-center justify-center shadow-lg">
                  <span className="w-2 h-2 rounded-full bg-[#082b24]" />
                </span>
                <svg className="absolute left-0 top-0 overflow-visible" width="120" height="80" aria-hidden="true">
                  <polyline points="4,-4 46,-46 68,-46" fill="none" stroke="rgba(245,245,237,0.85)" strokeWidth="1.3" />
                </svg>
                <div className="absolute left-[68px] -top-[72px] rounded-md bg-[#061816]/88 backdrop-blur-sm border border-white/25 px-3.5 py-2 whitespace-nowrap shadow-xl">
                  <div className="vayu-serif-italic text-[16px] text-[#F5F5ED] leading-tight">
                    Waste by the lake
                  </div>
                  <div className="text-[11px] text-[#F5F5ED]/80">Example report</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Anchor markers for direct hash links inside sticky flow */}
      <div id="explore-environment" className="sr-only" aria-hidden="true" />
      <div id="how-it-works" className="sr-only" aria-hidden="true" />

      {/* MOMENT 05 · NIGHTFALL — REAL INTERACTIVE MAP & PUBLIC OBSERVATIONS */}
      <NightMapSection onReportHere={() => handleJump('report-flow')} />

      {/* MOMENT 06 · INTERACTIVE DASHBOARD SHOWCASE */}
      <DashboardShowcase reducedMotion={prefs.reducedMotion} />

      {/* MOMENT 07 · SUNRISE, REAL REPORTING, TRACKING & FOOTER */}
      <ClosingSunrise
        reportOpen={reportOpen}
        setReportOpen={setReportOpen}
        trackOpen={trackOpen}
        setTrackOpen={setTrackOpen}
        onJump={handleJump}
      />

      <AirtraceFooter />
    </div>
  );
}

function ClosingSunrise({
  reportOpen,
  setReportOpen,
  trackOpen,
  setTrackOpen,
  onJump,
}: {
  reportOpen: boolean;
  setReportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  trackOpen: boolean;
  setTrackOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onJump: (id: string) => void;
}) {
  return (
    <section className="relative overflow-hidden bg-[#102624] text-[#F5F5ED]">
      {/* Serene Early Morning Sunrise Hero */}
      <div className="relative min-h-[540px] flex items-center px-[4.8%] py-24 overflow-hidden">
        <img
          src="/landing/poster-sunrise.jpg"
          alt="Early morning sunrise over calm bay water and Mumbai skyline"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#041815]/90 via-[#041815]/60 to-[#041815]/22"
          aria-hidden="true"
        />
        <div className="relative z-10 max-w-2xl space-y-6">
          <div className="text-[11px] uppercase tracking-[0.22em] text-[#FFAB79] font-medium">
            Early morning · Next steps
          </div>
          <h2 className="vayu-section-title vayu-serif">
            A healthier tomorrow
            <br />
            <span className="vayu-serif-italic">starts with what you notice today.</span>
          </h2>
          <div className="flex flex-wrap items-center gap-5 pt-2">
            <button
              type="button"
              onClick={() => onJump('report-flow')}
              className="vayu-btn-peach px-6 py-3 min-h-[44px] text-[15px] inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Report an issue</span>
              <span aria-hidden="true">↗</span>
            </button>
            <button
              type="button"
              onClick={() => onJump('environmental-intelligence')}
              className="vayu-btn-outline px-6 py-3 min-h-[44px] text-[15px] cursor-pointer"
            >
              Explore your surroundings
            </button>
            <Link href="/login" className="text-sm text-[#F5F5ED]/90 hover:text-[#FFAB79] underline">
              Sign in ↗
            </Link>
          </div>
        </div>
      </div>

      {/* Integrated REAL Reporting Flow (#report-flow) */}
      <div className="bg-[#1b412c]">
        <div className="max-w-4xl mx-auto px-6 pt-10 flex items-center justify-between border-t border-white/10">
          <span className="text-xs uppercase tracking-[0.18em] text-[#d7e5d0] font-mono">
            Live Reporting Form
          </span>
          <button
            type="button"
            onClick={() => setReportOpen((v) => !v)}
            className="text-xs text-[#F5F5ED]/80 hover:text-white underline"
          >
            {reportOpen ? 'Collapse form' : 'Expand form'}
          </button>
        </div>
        <div className={reportOpen ? 'block' : 'hidden'}>
          <AirtraceReportFlow />
        </div>
      </div>

      {/* Integrated REAL Complaint Tracking (#track) */}
      <div className="bg-[#143222]">
        <div className="max-w-4xl mx-auto px-6 pt-10 flex items-center justify-between border-t border-white/10">
          <span className="text-xs uppercase tracking-[0.18em] text-[#d7e5d0] font-mono">
            Live Case Lookup
          </span>
          <button
            type="button"
            onClick={() => setTrackOpen((v) => !v)}
            className="text-xs text-[#F5F5ED]/80 hover:text-white underline"
          >
            {trackOpen ? 'Collapse tracker' : 'Expand tracker'}
          </button>
        </div>
        <div className={trackOpen ? 'block' : 'hidden'}>
          <AirtraceTrackComplaint />
        </div>
      </div>
    </section>
  );
}
