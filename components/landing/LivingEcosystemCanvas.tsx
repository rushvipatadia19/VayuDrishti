'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { createKoiActor, updateKoiActor, disposeKoiActor, type KoiActor } from './koiBuilder';
import { buildShorelineEnvironment } from './shorelineScene';
import type { HotspotId } from './types';

interface LivingEcosystemCanvasProps {
  /** Ref containing continuous 0..1 journey progress (read every frame without React re-renders) */
  progressRef: React.MutableRefObject<number>;
  /** Active hotspot highlight in Moment 03 */
  activeHotspot: HotspotId | null;
  /** Whether autonomous motion is paused */
  paused: boolean;
  /** Whether mobile optimizations apply */
  isMobile: boolean;
  /** Optional callback updating projected screen position of the shoreline example pin */
  onPinProject?: (pos: { x: number; y: number; visible: boolean }) => void;
  /** Callback once first frame has rendered cleanly */
  onReady?: () => void;
  /** Callback if WebGL context cannot be created or is lost */
  onFallback?: () => void;
}

const MAX_RIPPLES = 4;

// Color stops for smooth daylight → golden sunset → dusk violet → midnight → sunrise grading
const SKY_KEYS = [
  { p: 0.0, top: '#1d4d44', mid: '#3a7268', hor: '#70a294', sun: '#ffe3bd', sunI: 0.5, stars: 0.0, city: 0.0, sunElev: 0.35, sunAz: 0.65 },
  { p: 0.32, top: '#437696', mid: '#9ec0cc', hor: '#dfeaec', sun: '#fff1d9', sunI: 0.85, stars: 0.0, city: 0.0, sunElev: 0.32, sunAz: 0.58 }, // Crisp afternoon
  { p: 0.48, top: '#4b6175', mid: '#d99e82', hor: '#ffba82', sun: '#ffd39d', sunI: 1.25, stars: 0.0, city: 0.05, sunElev: 0.088, sunAz: 0.59 }, // Reference golden hour!
  { p: 0.59, top: '#313757', mid: '#aa6a63', hor: '#f28b59', sun: '#ffa066', sunI: 1.05, stars: 0.12, city: 0.42, sunElev: 0.025, sunAz: 0.59 }, // Deep orange-violet dusk
  { p: 0.72, top: '#04121b', mid: '#071f2b', hor: '#11303f', sun: '#a8c8dc', sunI: 0.18, stars: 1.0, city: 1.15, sunElev: -0.06, sunAz: 0.56 }, // Midnight
  { p: 0.86, top: '#0a2530', mid: '#2c5358', hor: '#83ad9d', sun: '#ffe2ba', sunI: 0.45, stars: 0.35, city: 0.55, sunElev: 0.01, sunAz: 0.61 }, // Softening toward mint
  { p: 1.0, top: '#6d94aa', mid: '#edd7c4', hor: '#ffd2a3', sun: '#ffe4b8', sunI: 1.15, stars: 0.0, city: 0.08, sunElev: 0.11, sunAz: 0.55 }, // Serene sunrise
];

function lerpSky(p: number) {
  const clamped = Math.max(0, Math.min(1, p));
  let a = SKY_KEYS[0];
  let b = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (clamped >= SKY_KEYS[i].p && clamped <= SKY_KEYS[i + 1].p) {
      a = SKY_KEYS[i];
      b = SKY_KEYS[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, b.p - a.p);
  const t = (clamped - a.p) / span;
  const smooth = t * t * (3 - 2 * t);
  const mix = (x: number, y: number) => x + (y - x) * smooth;
  return {
    top: new THREE.Color(a.top).lerp(new THREE.Color(b.top), smooth),
    mid: new THREE.Color(a.mid).lerp(new THREE.Color(b.mid), smooth),
    hor: new THREE.Color(a.hor).lerp(new THREE.Color(b.hor), smooth),
    sun: new THREE.Color(a.sun).lerp(new THREE.Color(b.sun), smooth),
    sunI: mix(a.sunI, b.sunI),
    stars: mix(a.stars, b.stars),
    city: mix(a.city, b.city),
    sunElev: mix(a.sunElev, b.sunElev),
    sunAz: mix(a.sunAz, b.sunAz),
  };
}

export function LivingEcosystemCanvas({
  progressRef,
  activeHotspot,
  paused,
  isMobile,
  onPinProject,
  onReady,
  onFallback,
}: LivingEcosystemCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const hotspotRef = useRef<HotspotId | null>(activeHotspot);
  const pausedRef = useRef<boolean>(paused);
  const onPinProjectRef = useRef(onPinProject);
  const onReadyRef = useRef(onReady);
  const onFallbackRef = useRef(onFallback);

  hotspotRef.current = activeHotspot;
  pausedRef.current = paused;
  onPinProjectRef.current = onPinProject;
  onReadyRef.current = onReady;
  onFallbackRef.current = onFallback;

  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobile,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      onFallbackRef.current?.();
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1 : 1.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#073f35', 0.0085);

    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      360
    );
    camera.position.set(0, 7.6, 0.35);
    camera.lookAt(0, 0, -0.15);

    // Lighting rig (cool emerald overhead + dynamic warm directional sun)
    const hemi = new THREE.HemisphereLight('#bfe6dc', '#072a23', 1.15);
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight('#ffddb2', 2.2);
    sunLight.position.set(6, 12, 4);
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#5fd1b4', 0.85);
    rimLight.position.set(-5, 6, -4);
    scene.add(rimLight);

    // Submerged pond floor with animated caustic network shader
    const bedGeo = new THREE.PlaneGeometry(24, 24);
    bedGeo.rotateX(-Math.PI / 2);
    const bedMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float causticRidge(vec2 p, float t) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          float d1 = 8.0;
          float d2 = 8.0;
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec2 nb = vec2(float(x), float(y));
              vec2 rnd = fract(sin(vec2(dot(i + nb, vec2(127.1, 311.7)), dot(i + nb, vec2(269.5, 183.3)))) * 43758.5453);
              vec2 pt = 0.5 + 0.44 * sin(t * 0.65 + 6.2831 * rnd);
              float d = length(nb + pt - f);
              if (d < d1) { d2 = d1; d1 = d; }
              else if (d < d2) { d2 = d; }
            }
          }
          // Sharp luminous cell-border caustic filaments like real sunlit water!
          return exp(-(d2 - d1) * 14.0);
        }

        float rockShade(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          float d1 = 8.0;
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec2 nb = vec2(float(x), float(y));
              vec2 rnd = fract(sin(vec2(dot(i + nb, vec2(41.2, 289.5)), dot(i + nb, vec2(173.7, 97.3)))) * 43758.5453);
              float d = length(nb + rnd * 0.72 - f);
              d1 = min(d1, d);
            }
          }
          return smoothstep(0.65, 0.14, d1);
        }

        void main() {
          vec2 p = vWorldPos.xz * 0.96;
          float c1 = causticRidge(p + vec2(uTime * 0.05, -uTime * 0.03), uTime);
          float c2 = causticRidge(p * 1.55 - vec2(uTime * 0.04, uTime * 0.05), uTime * 1.12);
          float web = clamp(c1 * 0.78 + c2 * 0.45, 0.0, 1.0);

          // Procedural dappled submerged pebbles & moss river bed (no flat black blobs!)
          float pebbles = rockShade(vWorldPos.xz * 0.85) * 0.6 + rockShade(vWorldPos.xz * 1.85 + 2.3) * 0.4;
          float rightGlow = smoothstep(-2.1, 4.0, vWorldPos.x);

          vec3 deepCol = vec3(0.011, 0.095, 0.078);
          vec3 bedCol = mix(vec3(0.025, 0.14, 0.10), vec3(0.11, 0.24, 0.15), pebbles);
          vec3 col = mix(deepCol, bedCol, 0.35 + 0.65 * rightGlow);

          // Luminous emerald-gold caustic filaments wrapping cleanly over the stones
          vec3 causticCol = mix(vec3(0.24, 0.66, 0.49), vec3(0.76, 0.78, 0.42), pow(rightGlow, 1.5));
          col += causticCol * web * (0.20 + 0.85 * rightGlow) * 0.68;

          gl_FragColor = vec4(col, uOpacity);
        }
      `,
    });
    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.position.y = -0.62;
    scene.add(bedMesh);

    // Build shoreline, skyline, bridge, banyan canopy, birds, lily pads, sky dome
    const env = buildShorelineEnvironment();
    scene.add(env.group);

    // Interactive Ripple Ring Buffer (max 4 simultaneous disturbances)
    const ripples = [
      new THREE.Vector4(0, 0, -10, 0),
      new THREE.Vector4(0, 0, -10, 0),
      new THREE.Vector4(0, 0, -10, 0),
      new THREE.Vector4(0, 0, -10, 0),
    ];
    let rippleIdx = 0;

    // Continuous GLSL Water Plane (covers overhead pond + stretches seamlessly to far horizon)
    const waterGeo = new THREE.PlaneGeometry(240, 240, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uHorizonMix: { value: 0 },
        uRipples: { value: ripples },
        uSunDir: { value: new THREE.Vector3(0.58, 0.088, -0.81).normalize() },
        uSunColor: { value: new THREE.Color('#ffd39d') },
        uHorizonColor: { value: new THREE.Color('#ffba82') },
        uMidColor: { value: new THREE.Color('#d99e82') },
        uTopColor: { value: new THREE.Color('#4b6175') },
        uSunIntensity: { value: 1.0 },
        uHotspotWater: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uHorizonMix;
        uniform vec4 uRipples[4];
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uMidColor;
        uniform vec3 uTopColor;
        uniform float uSunIntensity;
        uniform float uHotspotWater;
        varying vec3 vWorldPos;

        float waveNoise(vec2 p, float t) {
          float w = sin(p.x * 2.1 + t * 1.1) * 0.5;
          w += sin(p.y * 2.9 - t * 0.9) * 0.4;
          w += sin((p.x * 1.3 + p.y * 1.7) * 2.6 + t * 1.3) * 0.25;
          return w;
        }

        void main() {
          vec2 pos = vWorldPos.xz;
          vec3 N = vec3(0.0, 1.0, 0.0);

          // Subtle ambient wave ripples
          float w1 = waveNoise(pos * 0.72, uTime);
          float w2 = waveNoise(pos * 0.72 + vec2(0.04, 0.0), uTime);
          float w3 = waveNoise(pos * 0.72 + vec2(0.0, 0.04), uTime);
          float waveAmp = mix(0.025, 0.095, uHorizonMix);
          N.x += (w1 - w2) * waveAmp * 4.5;
          N.z += (w1 - w3) * waveAmp * 4.5;

          // Multi-crest interactive ripples (2-3 thin diminishing crests fading over ~1.8s)
          float rippleSpec = 0.0;
          for (int i = 0; i < 4; i++) {
            vec4 rp = uRipples[i];
            float age = uTime - rp.z;
            if (age > 0.0 && age < 2.0 && rp.w > 0.01) {
              vec2 dVec = pos - rp.xy;
              float dist = length(dVec);
              float radius = age * 1.65;
              float delta = dist - radius;
              float env = exp(-delta * delta * 6.5) * exp(-age * 1.25) * rp.w;
              float crest = sin(delta * 17.0) * env;
              vec2 dir = dist > 0.001 ? dVec / dist : vec2(0.0);
              N.xz += dir * crest * 0.38;
              rippleSpec += max(0.0, crest) * 1.3;
            }
          }

          N = normalize(N);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);

          // Sky reflection gradient
          vec3 R = reflect(-V, N);
          float rh = clamp(R.y, 0.0, 1.0);
          vec3 skyRefl = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.35, rh));
          skyRefl = mix(skyRefl, uTopColor, smoothstep(0.25, 0.85, rh));

          // Sun glitter path continuously aligned with moving sun
          vec3 sunDir = normalize(uSunDir);
          float spec = pow(max(dot(R, sunDir), 0.0), mix(140.0, 52.0, uHorizonMix));
          float broadSpec = pow(max(dot(R, sunDir), 0.0), 12.0);
          vec3 sunGlint = uSunColor * (spec * 2.8 + broadSpec * 0.45) * uSunIntensity;

          // Fine crisp sunlit surface glints clustered organically near upper-right edge
          float sparkZone = smoothstep(2.0, 4.8, pos.x) * smoothstep(2.4, -2.8, pos.y) * (1.0 - uHorizonMix);
          float sHash = fract(sin(dot(floor(pos * 9.0), vec2(127.1, 311.7))) * 43758.5453);
          float sLocal = length(fract(pos * 9.0) - 0.5);
          float twinkle = pow(max(0.0, sin(uTime * 2.6 + sHash * 42.0)), 6.0);
          float glintCore = smoothstep(0.16, 0.0, sLocal) * step(0.86, sHash) * twinkle;
          vec3 pondSpark = vec3(1.0, 0.98, 0.88) * glintCore * sparkZone * 2.4;

          // Calm water base
          vec3 deepWater = mix(vec3(0.015, 0.145, 0.12), vec3(0.03, 0.13, 0.16), uHorizonMix);
          vec3 col = mix(deepWater, skyRefl, clamp(fresnel * 0.85 + uHorizonMix * 0.42, 0.0, 0.92));
          col += sunGlint + pondSpark;
          // Crisp silver-emerald crest highlight on pointer ripples
          col += mix(vec3(0.82, 0.96, 0.90), uSunColor, uHorizonMix * 0.5) * rippleSpec * 0.52;
          // Water hotspot subtle turquoise emphasis
          col += vec3(0.18, 0.68, 0.58) * uHotspotWater * 0.18 * (0.5 + 0.5 * sin(pos.y * 2.0 - uTime * 3.0));

          // Overhead pond stays crystal clear so koi & sharp caustics shine clearly underneath!
          float alpha = mix(0.24 + fresnel * 0.48 + rippleSpec * 0.38 + glintCore * sparkZone, 0.94, uHorizonMix);
          gl_FragColor = vec4(col, clamp(alpha, 0.16, 0.98));
        }
      `,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(0, 0, -40);
    waterMesh.renderOrder = 2;
    scene.add(waterMesh);

    // 3 Procedurally Modelled Swimming Koi matching exact reference opening frame!
    const koiList: KoiActor[] = [
      // 1) Ivory koi near upper centre-right facing down-right
      createKoiActor({
        variant: 'ivory',
        length: 1.55,
        depthY: -0.22,
        speed: 0.42,
        swimFreq: 3.1,
        phase: 0.4,
        orbitCenter: new THREE.Vector2(1.45, -0.75),
        orbitRx: 1.15,
        orbitRz: 0.85,
        orbitSpeed: 0.22,
        orbitPhase: -0.4,
        initialPos: new THREE.Vector2(1.15, -0.95),
        initialHeading: -0.88,
      }),
      // 2) Smaller vermilion koi below it
      createKoiActor({
        variant: 'vermilion',
        length: 1.02,
        depthY: -0.34,
        speed: 0.48,
        swimFreq: 3.9,
        phase: 2.1,
        orbitCenter: new THREE.Vector2(1.05, 0.72),
        orbitRx: 1.05,
        orbitRz: 0.72,
        orbitSpeed: 0.28,
        orbitPhase: 1.2,
        initialPos: new THREE.Vector2(0.85, 0.65),
        initialHeading: -0.68,
      }),
      // 3) Large orange-and-white kohaku longfin koi on lower right curving up toward the light
      createKoiActor({
        variant: 'kohaku',
        length: 2.15,
        depthY: -0.18,
        speed: 0.36,
        swimFreq: 2.7,
        phase: 4.0,
        orbitCenter: new THREE.Vector2(2.65, 0.65),
        orbitRx: 1.35,
        orbitRz: 1.12,
        orbitSpeed: 0.18,
        orbitPhase: 2.4,
        initialPos: new THREE.Vector2(2.45, 0.78),
        initialHeading: 0.72,
      }),
    ];

    for (const koi of koiList) {
      scene.add(koi.shadowMesh);
      scene.add(koi.group);
    }

    // Raycaster for exact pointer-to-water ripple mapping at every aspect ratio
    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();

    let lastMoveTime = 0;
    let lastMoveX = -999;
    let lastMoveY = -999;
    let elapsedTime = 0;

    function triggerRippleAt(clientX: number, clientY: number, strength: number) {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      if (raycaster.ray.intersectPlane(waterPlane, hitPoint)) {
        ripples[rippleIdx].set(hitPoint.x, hitPoint.z, elapsedTime, strength);
        rippleIdx = (rippleIdx + 1) % MAX_RIPPLES;

        // Gently startle koi within ripple radius
        if (progressRef.current < 0.25) {
          for (const koi of koiList) {
            const dx = koi.pos.x - hitPoint.x;
            const dz = koi.pos.y - hitPoint.z;
            const d = Math.hypot(dx, dz);
            if (d > 0.01 && d < 2.2) {
              koi.fleeVel.set(dx / d, dz / d);
              koi.fleeTimer = 1.5;
            }
          }
        }
      }
    }

    function isInteractiveTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      return Boolean(target.closest('button, a, input, textarea, select, [role="dialog"], [role="tablist"], .leaflet-container'));
    }

    const onPointerMove = (e: PointerEvent) => {
      if (progressRef.current > 0.45 || isInteractiveTarget(e.target)) return;
      const now = performance.now();
      const travel = Math.hypot(e.clientX - lastMoveX, e.clientY - lastMoveY);
      if (now - lastMoveTime > 150 && travel >= 28) {
        lastMoveTime = now;
        lastMoveX = e.clientX;
        lastMoveY = e.clientY;
        triggerRippleAt(e.clientX, e.clientY, 0.42);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (progressRef.current > 0.45 || isInteractiveTarget(e.target)) return;
      triggerRippleAt(e.clientX, e.clientY, 0.95);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });

    // Resize handling
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // WebGL context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
      onFallbackRef.current?.();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    // Visibility pause
    let isDocHidden = document.hidden;
    const onVisChange = () => {
      isDocHidden = document.hidden;
    };
    document.addEventListener('visibilitychange', onVisChange);

    // Smoothly pre-seed one crisp concentric ripple right beside the ivory koi matching the reference
    ripples[0].set(1.85, -0.45, -0.58, 0.92);
    ripples[1].set(1.85, -0.45, -0.22, 0.65);

    const lookAtVec = new THREE.Vector3();
    const projVec = new THREE.Vector3();
    let rafId = 0;
    let lastClock = performance.now();
    let firstFrameSent = false;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (isDocHidden) return;

      const now = performance.now();
      const dt = Math.min(0.05, (now - lastClock) / 1000);
      lastClock = now;

      const pausedNow = pausedRef.current;
      if (!pausedNow) {
        elapsedTime += dt;
      }

      const p = Math.max(0, Math.min(1, progressRef.current));

      // Continuous camera lift (0.00 -> 0.34 lifts smoothly from overhead pond to horizon view)
      const liftT = Math.max(0, Math.min(1, (p - 0.04) / 0.28));
      const liftEase = liftT * liftT * (3 - 2 * liftT);

      // Overhead pond camera -> Shoreline horizon view looking across Mumbai bay & bridge
      const camX = THREE.MathUtils.lerp(0.0, 0.0, liftEase);
      const camY = THREE.MathUtils.lerp(7.6, 2.55, liftEase);
      const camZ = THREE.MathUtils.lerp(0.35, -3.2, liftEase);
      camera.position.set(camX, camY, camZ);

      const lookX = THREE.MathUtils.lerp(0.0, 4.5, liftEase);
      const lookY = THREE.MathUtils.lerp(0.0, 2.2, liftEase);
      const lookZ = THREE.MathUtils.lerp(-0.15, -62.0, liftEase);
      lookAtVec.set(lookX, lookY, lookZ);
      camera.lookAt(lookAtVec);

      // Dynamic sky/sun/dusk/night/sunrise interpolation
      const sky = lerpSky(p);
      const sunDir = new THREE.Vector3(
        Math.sin(sky.sunAz) * Math.cos(sky.sunElev),
        Math.sin(sky.sunElev),
        -Math.cos(sky.sunAz) * Math.cos(sky.sunElev)
      ).normalize();

      env.skyMat.uniforms.uTime.value = elapsedTime;
      env.skyMat.uniforms.uTopColor.value.copy(sky.top);
      env.skyMat.uniforms.uMidColor.value.copy(sky.mid);
      env.skyMat.uniforms.uHorizonColor.value.copy(sky.hor);
      env.skyMat.uniforms.uSunDir.value.copy(sunDir);
      env.skyMat.uniforms.uSunColor.value.copy(sky.sun);
      env.skyMat.uniforms.uSunIntensity.value = sky.sunI;
      env.skyMat.uniforms.uStarIntensity.value = sky.stars;

      // Haze subtly intensifies if Air hotspot is selected
      const airBoost = hotspotRef.current === 'air' ? 0.0045 : 0;
      (scene.fog as THREE.FogExp2).color.copy(sky.hor);
      (scene.fog as THREE.FogExp2).density = THREE.MathUtils.lerp(0.006, 0.0075 + airBoost, liftEase);

      // Delay city window lights & bridge deck lamps until dusk
      env.cityWindowMat.emissiveIntensity = sky.city * 1.35;
      env.bridgeLightMat.opacity = Math.min(1, Math.max(0, (sky.city - 0.15) * 1.4));
      for (const g of env.stationGlows) {
        (g.material as THREE.MeshBasicMaterial).opacity = Math.max(0, sky.stars * 0.62);
      }

      // Update directional sun light
      sunLight.color.copy(sky.sun);
      sunLight.intensity = 0.6 + sky.sunI * 1.85;
      sunLight.position.set(sunDir.x * 40, Math.max(6, sunDir.y * 40), sunDir.z * 40);

      // Water shader uniforms
      waterMat.uniforms.uTime.value = elapsedTime;
      waterMat.uniforms.uHorizonMix.value = liftEase;
      waterMat.uniforms.uSunDir.value.copy(sunDir);
      waterMat.uniforms.uSunColor.value.copy(sky.sun);
      waterMat.uniforms.uHorizonColor.value.copy(sky.hor);
      waterMat.uniforms.uMidColor.value.copy(sky.mid);
      waterMat.uniforms.uTopColor.value.copy(sky.top);
      waterMat.uniforms.uSunIntensity.value = sky.sunI;
      waterMat.uniforms.uHotspotWater.value = hotspotRef.current === 'water' ? 1.0 : 0.0;

      bedMat.uniforms.uTime.value = elapsedTime;
      bedMat.uniforms.uOpacity.value = Math.max(0.05, 1.0 - liftEase * 0.9);

      // Koi animation (visible while overhead & gracefully receding during lift)
      const koiVisible = liftEase < 0.72;
      for (const koi of koiList) {
        koi.group.visible = koiVisible;
        koi.shadowMesh.visible = koiVisible;
        if (koiVisible) {
          updateKoiActor(koi, koiList, elapsedTime, dt, pausedNow);
        }
      }

      // Lily pads drift slightly
      for (const pad of env.lilyPads) {
        pad.group.position.x = pad.basePos.x + Math.sin(elapsedTime * 0.45 + pad.phase) * 0.04;
        pad.group.position.z = pad.basePos.z + Math.cos(elapsedTime * 0.38 + pad.phase) * 0.03;
      }

      // Distant birds glide & flap gently
      for (const b of env.birds) {
        const a = elapsedTime * b.speed + b.phase;
        b.mesh.position.set(16 + Math.cos(a) * b.radius * 0.45, b.yBase + Math.sin(a * 2.0) * 1.1, -46 + Math.sin(a) * 6);
        b.mesh.rotation.y = -a;
        const flap = Math.sin(elapsedTime * 5.2 + b.phase * 2.0) * 0.48;
        b.leftWing.rotation.z = flap;
        b.rightWing.rotation.z = -flap;
      }

      // Project shoreline example pin ("Waste by the lake") to screen coords
      if (onPinProjectRef.current) {
        const showPin = p >= 0.43 && p <= 0.72;
        if (showPin) {
          env.pinAnchor.getWorldPosition(projVec);
          projVec.project(camera);
          const w = container.clientWidth || window.innerWidth;
          const h = container.clientHeight || window.innerHeight;
          onPinProjectRef.current({
            x: (projVec.x * 0.5 + 0.5) * w,
            y: (-projVec.y * 0.5 + 0.5) * h,
            visible: projVec.z < 1,
          });
        } else {
          onPinProjectRef.current({ x: 0, y: 0, visible: false });
        }
      }

      renderer.render(scene, camera);

      if (!firstFrameSent) {
        firstFrameSent = true;
        onReadyRef.current?.();
      }
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);

      for (const koi of koiList) disposeKoiActor(koi);
      env.dispose();
      bedGeo.dispose();
      bedMat.dispose();
      waterGeo.dispose();
      waterMat.dispose();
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
