'use client';

import React, { useEffect, useRef, useState } from 'react';

interface Fragment {
  label: string;
  meta: string;
  title: string;
  note: string;
  tag: string;
  x: number;
  y: number;
  r: number;
}

const FRAGMENTS: Fragment[] = [
  {
    label: 'Monitoring station',
    meta: '06:00',
    title: 'PM2.5 hourly series, Station 03',
    note: 'Readings climb overnight — is it routine or a spike?',
    tag: 'CSV · sensor feed',
    x: -520,
    y: -90,
    r: -8,
  },
  {
    label: 'Citizen complaint',
    meta: '07:42',
    title: '"Thick smoke near the brick kilns again"',
    note: 'Photo attached · approximate location',
    tag: 'Mobile report',
    x: 330,
    y: -130,
    r: 7,
  },
  {
    label: 'Inspection report',
    meta: 'Last quarter',
    title: 'Unit B — stack monitoring overdue',
    note: 'Filed in a separate department system',
    tag: 'PDF · 14 pages',
    x: -430,
    y: 150,
    r: 5,
  },
  {
    label: 'Regulatory document',
    meta: 'Ref.',
    title: 'National Ambient Air Quality Standards',
    note: 'Which limit applies — 24h or annual?',
    tag: 'Standard',
    x: 380,
    y: 140,
    r: -6,
  },
  {
    label: 'Follow-up',
    meta: '?',
    title: 'Was corrective action ever taken?',
    note: 'No single history of the incident',
    tag: 'Email thread',
    x: -60,
    y: -250,
    r: 2,
  },
];

const CASE_ROWS = [
  ['Observation', 'Station 03 · 112 µg/m³'],
  ['Complaint', 'Linked · 07:42'],
  ['Standard', 'NAAQS 24h · 60'],
  ['Inspection', 'Overdue · Unit B'],
  ['Next step', 'Assign inspector'],
];

function CaseCard({ className = '' }: { className?: string }) {
  return (
    <div
      className={`rounded-[22px] bg-[#ECF0E8] text-[#0A0E0D] p-6 shadow-[0_30px_80px_-20px_rgba(245,158,66,0.45)] ${className}`}
    >
      <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] opacity-55 flex justify-between gap-3">
        <span>Case #VD-0412</span>
        <span>Under review</span>
      </div>
      <h4 className="vayu-serif text-[28px] sm:text-[30px] leading-[1.05] tracking-[-0.01em] mt-3.5 mb-4">
        PM2.5 spike near the kiln cluster, Ward 14
      </h4>
      <ul className="list-none grid gap-1.5 text-[13px]">
        {CASE_ROWS.map(([label, value]) => (
          <li
            key={label}
            className="flex justify-between gap-4 border-t border-black/10 pt-1.5"
          >
            <span>{label}</span>
            <b className="font-mono text-[11px] font-semibold text-right">{value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FragmentCard({ fragment }: { fragment: Fragment }) {
  return (
    <div className="w-[250px] max-[1000px]:w-[190px] max-sm:w-[min(190px,66vw)] rounded-2xl bg-[#111715] border border-white/15 p-4 text-[13px] shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)]">
      <div className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-white/40 flex justify-between gap-3 mb-2.5">
        <span>{fragment.label}</span>
        <span>{fragment.meta}</span>
      </div>
      <div className="font-semibold text-[14px] leading-[1.35]">{fragment.title}</div>
      <div className="text-white/60 mt-1.5 text-[12px] leading-snug">{fragment.note}</div>
      <span className="inline-block mt-2.5 font-mono text-[10px] leading-none px-2 py-1.5 rounded-md bg-white/[0.06] text-white/60">
        {fragment.tag}
      </span>
    </div>
  );
}

export function ProblemSection({ reducedMotion = false }: { reducedMotion?: boolean }) {
  const sectionRef = useRef<HTMLElement>(null);
  const fragRefs = useRef<(HTMLDivElement | null)[]>([]);
  const coreRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<'scatter' | 'one'>('scatter');
  const rafRef = useRef<number>(0);
  const [titleMode, setTitleMode] = useState<'scatter' | 'one'>('scatter');

  useEffect(() => {
    if (reducedMotion) return;
    const section = sectionRef.current;
    if (!section) return;

    const update = () => {
      rafRef.current = 0;
      const rect = section.getBoundingClientRect();
      const span = Math.max(1, rect.height - window.innerHeight);
      const p = Math.min(1, Math.max(0, -rect.top / span));

      const s = Math.min(1, window.innerWidth / 1300);
      const k = Math.min(1, Math.max(0, (p - 0.15) / 0.55));
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;

      fragRefs.current.forEach((el, i) => {
        const f = FRAGMENTS[i];
        if (!el || !f) return;
        const x = f.x * s * (1 - e);
        const y = f.y * s * (1 - e);
        const rot = f.r * (1 - e);
        el.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) rotate(${rot}deg) scale(${1 - e * 0.35})`;
        el.style.opacity = String(1 - Math.max(0, (e - 0.6) / 0.4));
      });

      const c2 = Math.min(1, Math.max(0, (p - 0.6) / 0.25));
      if (coreRef.current) {
        coreRef.current.style.opacity = String(c2);
        coreRef.current.style.transform = `translate(-50%, -50%) scale(${0.6 + c2 * 0.4})`;
      }

      const want = c2 > 0.3 ? 'one' : 'scatter';
      if (modeRef.current !== want) {
        modeRef.current = want;
        setTitleMode(want);
      }
    };

    const onScroll = () => {
      if (!rafRef.current) rafRef.current = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [reducedMotion]);

  if (reducedMotion) {
    return (
      <section
        id="environmental-intelligence"
        aria-label="01 — The problem"
        className="vayu-problem relative bg-[#04120f] text-[#F5F5ED] py-20 sm:py-28 px-[4.8%] border-t border-white/10"
      >
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-3xl mx-auto">
            <div className="font-mono text-[11px] sm:text-xs uppercase tracking-[0.22em] text-white/45 mb-4">
              01 — The problem
            </div>
            <h2 className="vayu-serif text-[clamp(2rem,4.6vw,4.5rem)] leading-none tracking-[-0.03em]">
              The evidence exists.{' '}
              <span className="italic text-[#f59e42]">It’s just scattered.</span>
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mt-12 items-start">
            {FRAGMENTS.map((f) => (
              <FragmentCard key={f.label} fragment={f} />
            ))}
            <CaseCard className="w-full" />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      ref={sectionRef}
      id="environmental-intelligence"
      aria-label="01 — The problem"
      className="vayu-problem relative bg-[#04120f] text-[#F5F5ED] border-t border-white/10"
      style={{ height: '260vh' }}
    >
      <div className="sticky top-0 h-[100svh] overflow-hidden flex items-center justify-center">
        <div className="vayu-problem-bg absolute inset-0" aria-hidden="true" />

        <div className="absolute top-[12vh] sm:top-[13vh] left-0 right-0 text-center px-6 z-20 pointer-events-none">
          <div className="font-mono text-[11px] sm:text-xs uppercase tracking-[0.22em] text-white/45 mb-4">
            01 — The problem
          </div>
          <h2
            key={titleMode}
            className="vayu-serif vayu-problem-title-swap text-[clamp(2rem,4.6vw,4.5rem)] leading-none tracking-[-0.03em]"
          >
            {titleMode === 'scatter' ? (
              <>
                The evidence exists.{' '}
                <span className="italic text-[#f59e42]">It’s just scattered.</span>
              </>
            ) : (
              <>
                Until it becomes <span className="italic text-[#f59e42]">one case.</span>
              </>
            )}
          </h2>
        </div>

        <div className="absolute left-1/2 top-[56%] w-0 h-0">
          {FRAGMENTS.map((f, i) => (
            <div
              key={f.label}
              ref={(el) => {
                fragRefs.current[i] = el;
              }}
              className="absolute left-0 top-0 will-change-transform"
              style={{ transform: 'translate(-50%, -50%)' }}
            >
              <FragmentCard fragment={f} />
            </div>
          ))}

          <div
            ref={coreRef}
            className="absolute left-0 top-0 w-[340px] max-[1000px]:w-[min(340px,86vw)] will-change-transform"
            style={{ opacity: 0, transform: 'translate(-50%, -50%) scale(0.6)' }}
          >
            <CaseCard className="w-full" />
          </div>
        </div>
      </div>
    </section>
  );
}
