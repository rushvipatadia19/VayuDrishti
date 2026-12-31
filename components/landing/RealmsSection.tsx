'use client';

import React, { useEffect, useRef } from 'react';

type RealmId = 'air' | 'water' | 'land';

interface RealmSignal {
  label: string;
  tag: string;
}

interface Realm {
  id: RealmId;
  kicker: string;
  nativeName: string;
  name: string;
  description: string;
  signals: readonly RealmSignal[];
}

const REALMS: readonly Realm[] = [
  {
    id: 'air',
    kicker: 'Realm 01',
    nativeName: 'Vayu',
    name: 'Air',
    description:
      'Ambient and industrial emissions — spikes, drifts and the sources behind them.',
    signals: [
      { label: 'PM2.5 / PM10', tag: 'ambient' },
      { label: 'NO₂ · SO₂ · O₃', tag: 'gases' },
      { label: 'Stack emissions', tag: 'industrial' },
    ],
  },
  {
    id: 'water',
    kicker: 'Realm 02',
    nativeName: 'Jal',
    name: 'Water',
    description:
      'Rivers, groundwater and effluent outfalls — quality issues before they spread downstream.',
    signals: [
      { label: 'pH · DO · BOD · COD', tag: 'quality' },
      { label: 'Heavy metals', tag: 'toxic' },
      { label: 'Effluent discharge', tag: 'industrial' },
    ],
  },
  {
    id: 'land',
    kicker: 'Realm 03',
    nativeName: 'Bhoomi',
    name: 'Land',
    description:
      'Waste disposal and soil — dumping, burning and leachate, mapped and tracked.',
    signals: [
      { label: 'Unsafe dumping', tag: 'waste' },
      { label: 'Open burning', tag: 'waste → air' },
      { label: 'Soil & leachate', tag: 'contamination' },
    ],
  },
];

const REALM_COLORS: Record<RealmId, readonly [number, number, number]> = {
  air: [150, 220, 240],
  water: [60, 190, 190],
  land: [230, 170, 90],
};

const ALERT_RGB = '245, 158, 66';

function drawRealm(
  ctx: CanvasRenderingContext2D,
  kind: RealmId,
  w: number,
  h: number,
  t: number,
  hover: number,
  mx: number,
  my: number
) {
  const [r, g, b] = REALM_COLORS[kind];
  const rgba = (alpha: number) => `rgba(${r},${g},${b},${alpha})`;

  if (kind === 'air') {
    // Concentric plume rings drifting from a source.
    const sx = w * (0.2 + mx * 0.1 * hover);
    const sy = h * 0.75;
    for (let i = 0; i < 16; i++) {
      const k = (t * 0.00012 + i / 16) % 1;
      const radius = k * w * 0.9;
      ctx.beginPath();
      ctx.ellipse(
        sx + radius * 0.6,
        sy - radius * 0.35,
        radius * 0.6,
        radius * 0.32,
        -0.35,
        0,
        Math.PI * 2
      );
      ctx.strokeStyle = rgba((1 - k) * (0.35 + hover * 0.4));
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    for (let i = 0; i < 60; i++) {
      const k =
        (t * 0.00008 * (1 + (i % 3) * 0.3) + i / 60) % 1;
      const x = sx + k * w * 0.85 + Math.sin(i * 9.1 + t * 0.001) * 20 * k;
      const y = sy - k * h * 0.7 + Math.cos(i * 3.7 + t * 0.0012) * 14 * k;
      ctx.fillStyle = rgba(0.9 * (1 - k));
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.fillStyle = rgba(1);
    ctx.beginPath();
    ctx.arc(sx, sy, 4, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (kind === 'water') {
    for (let j = 0; j < 14; j++) {
      ctx.beginPath();
      const y0 = h * 0.12 + j * h * 0.06;
      for (let x = 0; x <= w; x += 6) {
        const dist = Math.hypot(x / w - mx, y0 / h - my);
        const bump = hover * Math.max(0, 0.3 - dist) * 60;
        const y =
          y0 +
          Math.sin(x * 0.025 + t * 0.0018 + j * 0.6) * (4 + j * 0.4) -
          bump;
        if (x) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.strokeStyle = rgba(0.15 + (j / 14) * 0.55);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    const px = (t * 0.00005) % 1 * w;
    ctx.fillStyle = `rgba(${ALERT_RGB},0.9)`;
    ctx.beginPath();
    ctx.arc(
      px,
      h * 0.55 + Math.sin(px * 0.025 + t * 0.0018) * 7,
      4,
      0,
      Math.PI * 2
    );
    ctx.fill();
    return;
  }

  // Topographic contours for land.
  const cxm = w * (0.5 + (mx - 0.5) * 0.3 * hover);
  const cym = h * (0.5 + (my - 0.5) * 0.3 * hover);
  for (let radius = 10; radius < w * 0.8; radius += 14) {
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.12) {
      const n =
        Math.sin(a * 3 + radius * 0.03 + t * 0.0004) * radius * 0.08 +
        Math.cos(a * 5 - t * 0.0003) * radius * 0.05;
      const x = cxm + Math.cos(a) * (radius + n);
      const y = cym + Math.sin(a) * (radius + n) * 0.62;
      if (a) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.strokeStyle = rgba(Math.max(0.06, 0.55 - (radius / (w * 0.8)) * 0.5));
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = `rgba(${ALERT_RGB},0.9)`;
  ctx.fillRect(cxm - 5, cym - 5, 10, 10);
  ctx.strokeStyle = `rgba(${ALERT_RGB},0.5)`;
  ctx.strokeRect(cxm - 12, cym - 12, 24, 24);
}

interface RealmViz {
  el: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  kind: RealmId;
  hover: number;
  mx: number;
  my: number;
  on: boolean;
  visible: boolean;
}

export function RealmsSection({ reducedMotion = false }: { reducedMotion?: boolean }) {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = sectionRef.current;
    if (!root) return;

    const revealEls = Array.from(
      root.querySelectorAll<HTMLElement>('.vayu-realm-reveal')
    );
    if (reducedMotion || !('IntersectionObserver' in window)) {
      revealEls.forEach((el) => el.classList.add('is-in'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12 }
    );

    revealEls.forEach((el, index) => {
      const cardIndex = index - 1;
      el.style.transitionDelay = cardIndex >= 0 ? `${cardIndex * 0.1}s` : '0s';
      observer.observe(el);
    });

    return () => observer.disconnect();
  }, [reducedMotion]);

  useEffect(() => {
    const root = sectionRef.current;
    if (!root) return;

    const controller = new AbortController();
    const { signal } = controller;
    const cleanups: Array<() => void> = [];

    const vizzes: RealmViz[] = [];
    root
      .querySelectorAll<HTMLCanvasElement>('canvas[data-realm-viz]')
      .forEach((el) => {
        const kind = el.dataset.realmViz;
        if (kind !== 'air' && kind !== 'water' && kind !== 'land') return;
        const ctx = el.getContext('2d');
        if (!ctx) return;
        vizzes.push({
          el,
          ctx,
          kind,
          hover: 0,
          mx: 0.5,
          my: 0.5,
          on: false,
          visible: !reducedMotion,
        });
      });

    const finePointer = window.matchMedia('(pointer: fine)').matches;

    root.querySelectorAll<HTMLElement>('.vayu-realm-card').forEach((card) => {
      const viz = vizzes.find((v) => v.kind === card.dataset.realm);

      card.addEventListener(
        'pointerenter',
        () => {
          if (!reducedMotion && viz) viz.on = true;
        },
        { signal }
      );

      card.addEventListener(
        'pointerleave',
        () => {
          if (reducedMotion) return;
          if (viz) viz.on = false;
          card.style.transform = '';
        },
        { signal }
      );

      card.addEventListener(
        'pointermove',
        (event) => {
          if (reducedMotion) return;
          const rect = card.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
          const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));

          card.style.setProperty('--mx', `${px * 100}%`);
          card.style.setProperty('--my', `${py * 100}%`);
          if (finePointer) {
            card.style.transform = `perspective(900px) rotateY(${(px - 0.5) * 7}deg) rotateX(${(0.5 - py) * 7}deg) translateY(-4px)`;
          }

          if (viz) {
            const vizRect = viz.el.getBoundingClientRect();
            if (vizRect.width && vizRect.height) {
              viz.mx = Math.min(1, Math.max(0, (event.clientX - vizRect.left) / vizRect.width));
              viz.my = Math.min(1, Math.max(0, (event.clientY - vizRect.top) / vizRect.height));
            }
          }
        },
        { signal }
      );
    });

    let visibilityObserver: IntersectionObserver | null = null;
    if (!reducedMotion && 'IntersectionObserver' in window) {
      vizzes.forEach((viz) => {
        viz.visible = false;
      });
      visibilityObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          const viz = vizzes.find((v) => v.el === entry.target);
          if (viz) viz.visible = entry.isIntersecting;
        });
      });
      vizzes.forEach((viz) => visibilityObserver?.observe(viz.el));
    }

    const render = (t: number) => {
      for (const viz of vizzes) {
        if (!reducedMotion && !viz.visible) continue;
        if (!reducedMotion) {
          viz.hover += ((viz.on ? 1 : 0) - viz.hover) * 0.06;
        }

        const w = viz.el.clientWidth;
        const h = viz.el.clientHeight;
        if (!w || !h) continue;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const pixelWidth = Math.round(w * dpr);
        const pixelHeight = Math.round(h * dpr);
        if (viz.el.width !== pixelWidth || viz.el.height !== pixelHeight) {
          viz.el.width = pixelWidth;
          viz.el.height = pixelHeight;
        }

        viz.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        viz.ctx.clearRect(0, 0, w, h);
        drawRealm(viz.ctx, viz.kind, w, h, t, viz.hover, viz.mx, viz.my);
      }
    };

    if (reducedMotion) {
      render(0);
      const onResize = () => render(0);
      window.addEventListener('resize', onResize);
      cleanups.push(() => window.removeEventListener('resize', onResize));
    } else {
      let raf = 0;
      const frame = (t: number) => {
        render(t);
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      cleanups.push(() => cancelAnimationFrame(raf));
    }

    return () => {
      controller.abort();
      visibilityObserver?.disconnect();
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [reducedMotion]);

  return (
    <section
      ref={sectionRef}
      id="realms"
      aria-labelledby="realms-heading"
      className="vayu-realms"
    >
      <div className="vayu-realms-wrap">
        <div
          className={`vayu-realms-head vayu-realm-reveal${reducedMotion ? ' is-in' : ''}`}
        >
          <div className="vayu-realms-num">03 — Three realms</div>
          <div>
            <h2 id="realms-heading" className="vayu-serif">
              One system for <i className="vayu-serif-italic">air, water</i> and land.
            </h2>
            <p>
              Each realm has its own signals and its own rulebook. VayuDrishti speaks all
              three — and keeps them in the same case history.
            </p>
          </div>
        </div>

        <div className="vayu-realms-grid">
          {REALMS.map((realm) => (
            <div
              key={realm.id}
              className={`vayu-realm-reveal${reducedMotion ? ' is-in' : ''}`}
            >
              <article className="vayu-realm-card" data-realm={realm.id}>
                <div className="vayu-realm-kicker">
                  <span>{realm.kicker}</span>
                  <span>{realm.nativeName}</span>
                </div>
                <h3 className="vayu-serif vayu-realm-name">
                  <i className="vayu-serif-italic">{realm.name}</i>
                </h3>
                <p className="vayu-realm-desc">{realm.description}</p>
                <div className="vayu-realm-viz" aria-hidden="true">
                  <canvas data-realm-viz={realm.id} />
                </div>
                <ul className="vayu-realm-signals">
                  {realm.signals.map((signal) => (
                    <li key={signal.label}>
                      <span>{signal.label}</span>
                      <span>{signal.tag}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
