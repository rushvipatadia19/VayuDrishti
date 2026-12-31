'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { HotspotId } from './types';

interface PhotorealEcosystemCanvasProps {
  /** Normalized 0..1 continuous progress. The waterfront scene is visible for the
   *  ENTIRE journey: Golden hour hold (0..0.44) -> Blue hour (0.65..0.80) -> Night (0.72..1.0) */
  progressRef: React.MutableRefObject<number>;
  /** Active hotspot highlight in Scene 03 */
  activeHotspot: HotspotId | null;
  /** Whether autonomous ambient motion is paused */
  paused: boolean;
  /** Whether mobile optimizations apply */
  isMobile: boolean;
  onReady?: () => void;
  onFallback?: () => void;
}

const MAX_RIPPLES = 4;

/**
 * Hybrid Cinematic GLSL Ecosystem Canvas (70% Photorealistic Cinema, 30% Immersive Motion).
 * Opens directly on the Mumbai waterfront (skyline + sea bridge) and carries it continuously
 * through golden hour -> blue hour -> midnight as the page scrolls. Adds:
 * - A slow, time-based "breathing" zoom/pan so the opening frame never reads as a static photo
 * - Real-time Voronoi-free ambient water ripple physics (pointer/click/tap + periodic ambient ripple)
 * - Drifting volumetric FBM clouds, subtle banyan foliage breeze sway, gliding distant birds
 * - Tripod-locked golden hour -> blue hour -> midnight time-lapse with twinkling city lights & bay shimmer
 */
export function PhotorealEcosystemCanvas({
  progressRef,
  activeHotspot,
  paused,
  isMobile,
  onReady,
  onFallback,
}: PhotorealEcosystemCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const hotspotRef = useRef<HotspotId | null>(activeHotspot);
  const pausedRef = useRef<boolean>(paused);
  const onReadyRef = useRef(onReady);
  const onFallbackRef = useRef(onFallback);

  hotspotRef.current = activeHotspot;
  pausedRef.current = paused;
  onReadyRef.current = onReady;
  onFallbackRef.current = onFallback;

  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      onFallbackRef.current?.();
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1 : 1.5);
    renderer.setPixelRatio(dpr);
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const loader = new THREE.TextureLoader();
    let sunsetLoaded = false;
    let disposed = false;

    const loadTex = (
      url: string,
      onLoaded?: () => void,
      onError?: () => void
    ) => {
      const tex = loader.load(
        url,
        () => {
          if (disposed) return;
          tex.needsUpdate = true;
          onLoaded?.();
        },
        undefined,
        () => {
          if (disposed) return;
          onError?.();
        }
      );
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.colorSpace = THREE.LinearSRGBColorSpace;
      return tex;
    };

    // NOTE: if poster-sunset.jpg's pixel aspect ratio differs from 1344x756,
    // update uTexAspect below to match (width / height) or the cover-mapping will
    // letterbox/crop incorrectly.
    const texSunset = loadTex(
      '/landing/poster-sunset.jpg',
      () => {
        sunsetLoaded = true;
        uniforms.uSunsetReady.value = 1;
      },
      () => {
        onFallbackRef.current?.();
      }
    );
    const texNight = loadTex('/landing/poster-night.jpg', () => {
      uniforms.uNightReady.value = 1;
    });

    const ripples = [
      new THREE.Vector4(0.75, 0.48, -0.5, 0.72),
      new THREE.Vector4(0, 0, -10, 0),
      new THREE.Vector4(0, 0, -10, 0),
      new THREE.Vector4(0, 0, -10, 0),
    ];
    let rippleIdx = 1;

    const uniforms = {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uResolution: { value: new THREE.Vector2(width, height) },
      uTexAspect: { value: 1344 / 756 },
      uPointer: { value: new THREE.Vector2(0.5, 0.5) },
      uRipples: { value: ripples },
      uTexSunset: { value: texSunset },
      uTexNight: { value: texNight },
      uSunsetReady: { value: 0 },
      uNightReady: { value: 0 },
      uHotspotAir: { value: 0 },
      uHotspotWater: { value: 0 },
      uHotspotWaste: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        uniform float uProgress;
        uniform vec2 uResolution;
        uniform float uTexAspect;
        uniform vec2 uPointer;
        uniform vec4 uRipples[4];
        uniform sampler2D uTexSunset;
        uniform sampler2D uTexNight;
        uniform float uSunsetReady;
        uniform float uNightReady;
        uniform float uHotspotAir;
        uniform float uHotspotWater;
        uniform float uHotspotWaste;
        varying vec2 vUv;

        // Aspect-preserving cover mapping with clamped portrait shift so the skyline/bridge
        // stay visible on mobile without edge stretch
        vec2 coverUv(vec2 uv, float zoom, vec2 pan, float portraitBias) {
          float viewAspect = uResolution.x / max(uResolution.y, 1.0);
          vec2 s = vec2(1.0);
          if (viewAspect > uTexAspect) {
            s.y = uTexAspect / viewAspect;
          } else {
            s.x = viewAspect / uTexAspect;
          }
          vec2 halfSpan = 0.5 * (s / zoom);
          float pShift = viewAspect < 0.9 ? portraitBias * (1.0 - smoothstep(0.6, 0.9, viewAspect)) : 0.0;
          float cx = clamp(0.5 + pShift, halfSpan.x, 1.0 - halfSpan.x);
          return (uv - 0.5) * (s / zoom) + vec2(cx, 0.5) + pan;
        }

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.05;
            a *= 0.5;
          }
          return v;
        }

        // Subtle curved silhouette bird flying slowly across the horizon
        float distantBird(vec2 uv, vec2 center, float scale, float flap) {
          vec2 p = (uv - center) / scale;
          if (abs(p.x) > 1.6 || abs(p.y) > 0.9) return 0.0;
          float arch = -0.35 * p.x * p.x + abs(p.x) * (0.28 + 0.24 * flap);
          float dist = abs(p.y - arch);
          float taper = 1.0 - smoothstep(0.0, 1.35, abs(p.x));
          return smoothstep(0.08 * taper, 0.015, dist) * taper;
        }

        void main() {
          vec2 par = (uPointer - 0.5) * -0.012;
          float viewAspect = uResolution.x / max(uResolution.y, 1.0);

          // --- SLOW "BREATHING" DRIFT so the opening frame is never a dead-static photo ---
          // Time-based (not scroll-based), so it keeps feeling alive even if the visitor pauses.
          float breathZoom = 0.015 * sin(uTime * 0.045);
          vec2 breathPan = vec2(0.012 * sin(uTime * 0.035), 0.007 * cos(uTime * 0.028));

          // --- MUMBAI WATERFRONT: visible from scroll position 0, golden hour -> blue hour -> night ---
          float shoreZoom = 1.035 + smoothstep(0.45, 0.98, uProgress) * 0.035 + breathZoom;
          vec2 shorePan = par * 0.55 + breathPan;
          vec2 sUv = coverUv(vUv, shoreZoom, shorePan, 0.08);

          // Gentle live breeze sway in the upper-left banyan canopy
          float canopyMask = smoothstep(0.42, 0.08, vUv.x) * smoothstep(0.48, 0.92, vUv.y);
          vec2 leafSway = vec2(sin(uTime * 0.85 + vUv.y * 9.0) * 0.0022, cos(uTime * 0.65 + vUv.x * 7.0) * 0.0014) * canopyMask;

          // Live gentle bay waves below horizon (y ≈ 0.50)
          float bayWater = smoothstep(0.515, 0.465, vUv.y);
          vec2 bayWave = vec2(
            sin(sUv.y * 88.0 + uTime * 1.25) * 0.0022 + sin(sUv.x * 42.0 - uTime * 0.7) * 0.0009,
            cos(sUv.x * 52.0 - uTime * 0.82) * 0.0008
          ) * bayWater;

          // Interactive multi-crest ripples (pointer move / click / tap + gentle periodic ambient ripple)
          vec2 rippleDisp = vec2(0.0);
          float rippleHighlight = 0.0;
          for (int i = 0; i < 4; i++) {
            vec4 rp = uRipples[i];
            float age = uTime - rp.z;
            if (age > 0.0 && age < 2.6 && rp.w > 0.01) {
              vec2 d = vUv - rp.xy;
              d.x *= viewAspect;
              float dist = length(d);
              float rad = age * 0.21;
              float delta = dist - rad;
              float env = exp(-delta * delta * 210.0) * exp(-age * 0.95) * rp.w;
              float wave = sin(delta * 78.0) * env;
              vec2 dir = dist > 0.001 ? normalize(d) : vec2(0.0);
              rippleDisp += dir * wave * 0.009;
              rippleHighlight += max(0.0, wave) * 0.46;
            }
          }

          vec2 shoreSample = clamp(sUv + leafSway + bayWave + rippleDisp * bayWater * 0.65, 0.002, 0.998);
          vec3 sunsetCol = mix(vec3(0.03, 0.05, 0.05), texture2D(uTexSunset, shoreSample).rgb, uSunsetReady);
          vec3 nightCol = mix(sunsetCol, texture2D(uTexNight, shoreSample).rgb, uNightReady);

          // Smooth daylight afternoon grading as the visitor holds on the opening/explore scenes (0 -> 0.44)
          float dayGrade = 1.0 - smoothstep(0.44, 0.63, uProgress);
          vec3 afternoonCol = mix(
            sunsetCol,
            sunsetCol * vec3(0.91, 1.03, 1.14) + vec3(0.015, 0.045, 0.065),
            dayGrade * 0.48
          );

          // Soft drifting wispy cloud band across sky
          float skyMask = smoothstep(0.50, 0.68, vUv.y) * (1.0 - canopyMask * 0.85);
          float clouds = smoothstep(0.42, 0.80, fbm(vec2(vUv.x * 3.8 - uTime * 0.012, vUv.y * 5.2)));
          afternoonCol += vec3(0.11, 0.09, 0.07) * clouds * skyMask * 0.35;

          // Smooth twilight blue-hour / violet dusk transition before midnight
          float duskViolet = smoothstep(0.65, 0.80, uProgress) * (1.0 - smoothstep(0.84, 0.98, uProgress));
          vec3 duskCol = mix(afternoonCol, afternoonCol * vec3(0.84, 0.60, 0.80), duskViolet * 0.52);

          float nightMix = smoothstep(0.72, 0.98, uProgress);
          // Subtle living twinkle on distant city/bridge lights at night
          float cityBand = smoothstep(0.42, 0.56, vUv.y) * smoothstep(0.62, 0.48, vUv.y);
          float cityTwinkle = 0.94 + 0.14 * sin(uTime * 3.2 + noise(vUv * 85.0) * 30.0);
          vec3 litNight = nightCol * mix(1.0, cityTwinkle, cityBand * 0.6);

          vec3 shoreCol = mix(duskCol, litNight, nightMix);

          // Continuous shimmering sun reflection path down the water directly under the sun (x=0.83)
          float sunReflCol = exp(-pow((vUv.x - 0.83) * 10.5, 2.0));
          float glintWave = pow(max(0.0, sin(sUv.y * 115.0 + uTime * 1.95) * cos(sUv.x * 58.0 - uTime * 1.0)), 4.5);
          shoreCol += vec3(1.0, 0.78, 0.52) * sunReflCol * bayWater * glintWave * (1.0 - nightMix) * 0.24;

          // Soft white-blue highlight where pointer/tap ripples cross the bay water
          shoreCol += vec3(0.82, 0.92, 0.95) * rippleHighlight * bayWater * 0.6;

          // 3 tiny graceful distant gliding birds in the sunlit sky
          if (nightMix < 0.7) {
            float bMask = 0.0;
            for (int b = 0; b < 3; b++) {
              float bf = float(b);
              float bx = fract(0.28 + bf * 0.14 + uTime * (0.011 + bf * 0.002));
              float by = 0.71 + bf * 0.045 + sin(uTime * 0.6 + bf * 2.1) * 0.012;
              float flap = sin(uTime * (4.2 + bf * 0.6) + bf * 1.7);
              bMask += distantBird(vUv, vec2(bx, by), 0.012 - bf * 0.0015, flap);
            }
            shoreCol = mix(shoreCol, vec3(0.06, 0.08, 0.09), clamp(bMask, 0.0, 1.0) * (1.0 - nightMix) * 0.72);
          }

          // Subtle environmental hotspot cues (Scene 03)
          shoreCol = mix(shoreCol, shoreCol + vec3(0.18, 0.22, 0.22), uHotspotAir * smoothstep(0.45, 0.88, vUv.y) * 0.26);
          shoreCol += vec3(0.10, 0.42, 0.36) * uHotspotWater * bayWater * (0.14 + rippleHighlight * 0.5);
          shoreCol += vec3(0.45, 0.28, 0.14) * uHotspotWaste * smoothstep(0.32, 0.04, vUv.y) * smoothstep(0.62, 0.12, vUv.x) * 0.24;

          gl_FragColor = vec4(shoreCol, 1.0);
        }
      `,
    });

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(quadGeo, mat);
    scene.add(quad);

    const targetPtr = new THREE.Vector2(0.5, 0.5);
    const smoothPtr = new THREE.Vector2(0.5, 0.5);
    let lastMoveTime = 0;
    let lastMoveX = -999;
    let lastMoveY = -999;
    let lastAmbientRipple = 0;
    let elapsedTime = 0;
    let smoothProgress = progressRef.current;

    const addRipple = (nx: number, ny: number, strength: number) => {
      ripples[rippleIdx].set(nx, ny, elapsedTime, strength);
      rippleIdx = (rippleIdx + 1) % MAX_RIPPLES;
    };

    const addRippleClient = (clientX: number, clientY: number, strength: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      addRipple((clientX - rect.left) / rect.width, 1.0 - (clientY - rect.top) / rect.height, strength);
    };

    const isInteractiveTarget = (t: EventTarget | null) =>
      t instanceof HTMLElement &&
      Boolean(t.closest('button, a, input, textarea, select, [role="dialog"], [role="tablist"], .leaflet-container'));

    // Ripples stay active through golden hour, blue hour, and into dusk — only switched off
    // once the scene is fully night (ripples on dark water read oddly past this point).
    const RIPPLE_ACTIVE_UNTIL = 0.9;

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        targetPtr.set(
          Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
          Math.max(0, Math.min(1, 1.0 - (e.clientY - rect.top) / rect.height))
        );
      }
      if (progressRef.current > RIPPLE_ACTIVE_UNTIL || isInteractiveTarget(e.target)) return;
      const now = performance.now();
      if (now - lastMoveTime > 150 && Math.hypot(e.clientX - lastMoveX, e.clientY - lastMoveY) >= 28) {
        lastMoveTime = now;
        lastMoveX = e.clientX;
        lastMoveY = e.clientY;
        addRippleClient(e.clientX, e.clientY, 0.44);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (progressRef.current > RIPPLE_ACTIVE_UNTIL || isInteractiveTarget(e.target)) return;
      addRippleClient(e.clientX, e.clientY, 0.90);
    };

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      renderer.setSize(w, h);
      uniforms.uResolution.value.set(w, h);
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
      onFallbackRef.current?.();
    };

    let isDocHidden = document.hidden;
    const onVisChange = () => {
      isDocHidden = document.hidden;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisChange);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    let rafId = 0;
    let lastClock = performance.now();
    let readySent = false;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (isDocHidden) return;

      const now = performance.now();
      const dt = Math.min(0.05, (now - lastClock) / 1000);
      lastClock = now;

      if (!pausedRef.current) {
        elapsedTime += dt;

        // Gentle autonomous ambient ripple every ~4.6s so the opening scene always feels alive!
        if (progressRef.current < 0.25 && elapsedTime - lastAmbientRipple > 4.6) {
          lastAmbientRipple = elapsedTime;
          addRipple(0.73 + Math.sin(elapsedTime) * 0.04, 0.48 + Math.cos(elapsedTime * 0.7) * 0.04, 0.52);
        }
      }

      // Ultra-smooth damped inertia so camera movement & transitions NEVER feel snappy or rushed
      smoothProgress += (progressRef.current - smoothProgress) * Math.min(1, dt * 3.6);
      smoothPtr.lerp(targetPtr, Math.min(1, dt * 2.5));

      uniforms.uTime.value = elapsedTime;
      uniforms.uProgress.value = smoothProgress;
      uniforms.uPointer.value.copy(smoothPtr);

      const hs = hotspotRef.current;
      uniforms.uHotspotAir.value += ((hs === 'air' ? 1 : 0) - uniforms.uHotspotAir.value) * Math.min(1, dt * 3.5);
      uniforms.uHotspotWater.value += ((hs === 'water' ? 1 : 0) - uniforms.uHotspotWater.value) * Math.min(1, dt * 3.5);
      uniforms.uHotspotWaste.value += ((hs === 'waste' ? 1 : 0) - uniforms.uHotspotWaste.value) * Math.min(1, dt * 3.5);

      renderer.render(scene, camera);

      if (!readySent && sunsetLoaded) {
        readySent = true;
        onReadyRef.current?.();
      }
    };

    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      texSunset.dispose();
      texNight.dispose();
      quadGeo.dispose();
      mat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [isMobile]);

  if (contextLost) return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full"
    />
  );
}
