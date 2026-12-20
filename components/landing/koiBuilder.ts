import * as THREE from 'three';

export type KoiVariant = 'ivory' | 'vermilion' | 'kohaku';

export interface KoiActor {
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  bodyGeo: THREE.BufferGeometry;
  basePositions: Float32Array;
  tailMesh: THREE.Mesh;
  tailGeo: THREE.BufferGeometry;
  tailBasePositions: Float32Array;
  leftPec: THREE.Mesh;
  rightPec: THREE.Mesh;
  dorsalMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  variant: KoiVariant;
  length: number;
  phase: number;
  speed: number;
  swimFreq: number;
  depthY: number;
  pos: THREE.Vector2;
  heading: number;
  targetAngle: number;
  orbitCenter: THREE.Vector2;
  orbitRx: number;
  orbitRz: number;
  orbitSpeed: number;
  orbitPhase: number;
  fleeVel: THREE.Vector2;
  fleeTimer: number;
}

function createKoiSkinTexture(variant: KoiVariant): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  if (variant === 'ivory') {
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0, '#f3eedc');
    grad.addColorStop(0.55, '#ede4cb');
    grad.addColorStop(1, '#dfd2b3');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle warm platinum shading on head & dorsal ridge
    const head = ctx.createRadialGradient(440, 128, 10, 440, 128, 110);
    head.addColorStop(0, 'rgba(255, 226, 178, 0.55)');
    head.addColorStop(1, 'rgba(255, 226, 178, 0)');
    ctx.fillStyle = head;
    ctx.fillRect(300, 0, 212, 256);
  } else if (variant === 'vermilion') {
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0, '#bf2608');
    grad.addColorStop(0.45, '#e84917');
    grad.addColorStop(0.85, '#f06423');
    grad.addColorStop(1, '#d93f14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle pale belly edge
    const belly = ctx.createLinearGradient(0, 0, 0, 256);
    belly.addColorStop(0, 'rgba(255, 195, 145, 0.45)');
    belly.addColorStop(0.25, 'rgba(255, 195, 145, 0)');
    belly.addColorStop(0.75, 'rgba(255, 195, 145, 0)');
    belly.addColorStop(1, 'rgba(255, 195, 145, 0.45)');
    ctx.fillStyle = belly;
    ctx.fillRect(0, 0, 512, 256);
  } else {
    // Classic Kohaku: pearlescent white with vivid organic vermilion-orange hi patches
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0, '#f5efe2');
    grad.addColorStop(0.6, '#fffdf7');
    grad.addColorStop(1, '#f3e9d6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    ctx.fillStyle = '#e74c12';
    // Organic patches along the dorsal side
    const patches = [
      { x: 430, y: 128, rx: 52, ry: 68, rot: 0.15 },
      { x: 315, y: 105, rx: 68, ry: 72, rot: -0.2 },
      { x: 240, y: 155, rx: 48, ry: 55, rot: 0.3 },
      { x: 135, y: 118, rx: 58, ry: 64, rot: -0.1 },
      { x: 60, y: 136, rx: 34, ry: 42, rot: 0.05 },
    ];
    for (const p of patches) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Soft golden-orange blending halos
    ctx.fillStyle = 'rgba(255, 138, 38, 0.25)';
    ctx.beginPath();
    ctx.ellipse(310, 118, 76, 80, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Delicate diamond fish scale pattern
  ctx.strokeStyle = variant === 'vermilion' ? 'rgba(110, 18, 0, 0.22)' : 'rgba(120, 95, 65, 0.18)';
  ctx.lineWidth = 1.1;
  const stepX = 16;
  const stepY = 14;
  for (let row = 0; row < 256 / stepY + 1; row++) {
    for (let col = 0; col < 512 / stepX + 1; col++) {
      const cx = col * stepX + (row % 2 === 0 ? 0 : stepX / 2);
      const cy = row * stepY;
      ctx.beginPath();
      ctx.arc(cx, cy, 8, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFinTexture(variant: KoiVariant): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const baseColor =
    variant === 'vermilion'
      ? 'rgba(248, 128, 72,'
      : variant === 'kohaku'
      ? 'rgba(255, 246, 232,'
      : 'rgba(242, 238, 224,';

  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, `${baseColor} 0.82)`);
  grad.addColorStop(0.55, `${baseColor} 0.48)`);
  grad.addColorStop(1, `${baseColor} 0.04)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Delicate fin rays
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    const yEnd = t * 256;
    ctx.strokeStyle =
      variant === 'vermilion'
        ? `rgba(255, 195, 150, ${0.42 - Math.abs(t - 0.5) * 0.2})`
        : `rgba(255, 255, 248, ${0.5 - Math.abs(t - 0.5) * 0.22})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 128 + (t - 0.5) * 65);
    ctx.quadraticCurveTo(130, 128 + (t - 0.5) * 145, 254, yEnd);
    ctx.stroke();
  }

  // Faint vermilion blush near root for kohaku
  if (variant === 'kohaku') {
    const blush = ctx.createRadialGradient(20, 128, 5, 20, 128, 110);
    blush.addColorStop(0, 'rgba(235, 92, 30, 0.55)');
    blush.addColorStop(1, 'rgba(235, 92, 30, 0)');
    ctx.fillStyle = blush;
    ctx.fillRect(0, 0, 160, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);
  const grad = ctx.createRadialGradient(148, 64, 8, 138, 64, 102);
  grad.addColorStop(0, 'rgba(1, 16, 12, 0.34)');
  grad.addColorStop(0.55, 'rgba(1, 16, 12, 0.14)');
  grad.addColorStop(1, 'rgba(1, 16, 12, 0)');
  ctx.save();
  ctx.scale(1, 0.38);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(138, 168, 102, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildKoiBodyGeometry(length: number): THREE.BufferGeometry {
  const segsX = 28;
  const segsR = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segsX; i++) {
    const u = i / segsX; // 0 = tail base, 1 = snout
    const x = (u - 0.5) * length;

    // Anatomical koi width & height profile (broad shoulders around u=0.66)
    const widthProfile =
      u < 0.66
        ? Math.sin(Math.pow(u / 0.66, 0.72) * (Math.PI * 0.5)) * 0.145
        : Math.cos(((u - 0.66) / 0.34) * (Math.PI * 0.5)) * 0.145;
    const minW = 0.022;
    const rx = (minW + widthProfile * 0.92) * length;
    const ry = (minW * 0.9 + widthProfile * 0.78) * length;
    // Slight upward arch on dorsal profile
    const yOffset = Math.sin(u * Math.PI) * 0.022 * length;

    for (let j = 0; j <= segsR; j++) {
      const v = j / segsR;
      const theta = v * Math.PI * 2;
      const z = Math.cos(theta) * rx;
      // Flatten belly slightly, round back more
      const sinT = Math.sin(theta);
      const y = (sinT > 0 ? sinT * ry * 1.05 : sinT * ry * 0.72) + yOffset;

      positions.push(x, y, z);
      uvs.push(u, Math.abs(sinT) * 0.5 + (Math.cos(theta) > 0 ? 0.5 : 0));
    }
  }

  for (let i = 0; i < segsX; i++) {
    for (let j = 0; j < segsR; j++) {
      const a = i * (segsR + 1) + j;
      const b = a + segsR + 1;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildLongfinTailGeometry(length: number, isLongfin: boolean): THREE.BufferGeometry {
  const tailLen = length * (isLongfin ? 0.58 : 0.36);
  const segX = 12;
  const segY = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segX; i++) {
    const u = i / segX; // 0 = attached to body, 1 = trailing edge
    const x = -length * 0.48 - u * tailLen;
    const spread = length * (0.04 + Math.pow(u, 0.78) * (isLongfin ? 0.28 : 0.16));

    for (let j = 0; j <= segY; j++) {
      const v = j / segY; // 0..1 across fork width
      const centered = (v - 0.5) * 2; // -1..1
      // Bifurcated swallowtail notch in the middle
      const forkIndent = (1 - Math.abs(centered)) * u * tailLen * (isLongfin ? 0.42 : 0.3);
      const z = centered * spread;
      const y = Math.sin(u * Math.PI) * 0.015 * length + Math.abs(centered) * 0.01 * length;
      positions.push(x + forkIndent, y, z);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < segX; i++) {
    for (let j = 0; j < segY; j++) {
      const a = i * (segY + 1) + j;
      const b = a + segY + 1;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createKoiActor(config: {
  variant: KoiVariant;
  length: number;
  depthY: number;
  speed: number;
  swimFreq: number;
  phase: number;
  orbitCenter: THREE.Vector2;
  orbitRx: number;
  orbitRz: number;
  orbitSpeed: number;
  orbitPhase: number;
  initialPos: THREE.Vector2;
  initialHeading: number;
}): KoiActor {
  const { variant, length } = config;
  const isLongfin = variant === 'kohaku';

  const group = new THREE.Group();
  const skinTex = createKoiSkinTexture(variant);
  const finTex = createFinTexture(variant);

  // Smooth high-segment lofted body
  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: skinTex,
    roughness: 0.18,
    metalness: 0.04,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
    emissive: variant === 'vermilion' ? new THREE.Color('#3b0c00') : new THREE.Color('#0c1713'),
    emissiveIntensity: 0.34,
  });

  const bodyGeo = buildKoiBodyGeometry(length);
  const basePositions = new Float32Array(bodyGeo.attributes.position.array);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  group.add(bodyMesh);

  // Flowing translucent fins
  const finMat = new THREE.MeshStandardMaterial({
    map: finTex,
    transparent: true,
    opacity: isLongfin ? 0.88 : 0.78,
    roughness: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const tailGeo = buildLongfinTailGeometry(length, isLongfin);
  const tailBasePositions = new Float32Array(tailGeo.attributes.position.array);
  const tailMesh = new THREE.Mesh(tailGeo, finMat);
  group.add(tailMesh);

  // Pectoral fins (fan shaped)
  const pecGeo = new THREE.PlaneGeometry(length * 0.28, length * (isLongfin ? 0.26 : 0.19), 4, 4);
  pecGeo.translate(length * 0.09, 0, length * 0.1);
  const leftPec = new THREE.Mesh(pecGeo, finMat);
  leftPec.position.set(length * 0.16, -length * 0.02, length * 0.075);
  leftPec.rotation.set(Math.PI * 0.48, 0.28, -0.45);
  group.add(leftPec);

  const rightPec = new THREE.Mesh(pecGeo.clone(), finMat);
  rightPec.scale.z = -1;
  rightPec.position.set(length * 0.16, -length * 0.02, -length * 0.075);
  rightPec.rotation.set(-Math.PI * 0.48, -0.28, -0.45);
  group.add(rightPec);

  // Dorsal fin ridge
  const dorsalGeo = new THREE.PlaneGeometry(length * 0.36, length * 0.095, 6, 2);
  const dorsalMesh = new THREE.Mesh(dorsalGeo, finMat);
  dorsalMesh.position.set(-length * 0.04, length * 0.11, 0);
  dorsalMesh.rotation.set(0, 0, 0);
  group.add(dorsalMesh);

  // Eyes
  const eyeGeo = new THREE.SphereGeometry(length * 0.019, 10, 10);
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0c1012', roughness: 0.1, metalness: 0.3 });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(length * 0.39, length * 0.026, length * 0.056);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(length * 0.39, length * 0.026, -length * 0.056);
  group.add(eyeL, eyeR);

  // Soft bottom shadow plane (sits on pond bed, shifted slightly under body — never harsh through tail)
  const shadowGeo = new THREE.PlaneGeometry(length * 1.12, length * 0.42);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: createSoftShadowTexture(),
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(config.initialPos.x, -0.59, config.initialPos.y);
  shadowMesh.renderOrder = 0;
  group.renderOrder = 1;

  group.position.set(config.initialPos.x, config.depthY, config.initialPos.y);
  group.rotation.y = config.initialHeading;

  return {
    group,
    bodyMesh,
    bodyGeo,
    basePositions,
    tailMesh,
    tailGeo,
    tailBasePositions,
    leftPec,
    rightPec,
    dorsalMesh,
    shadowMesh,
    variant,
    length,
    phase: config.phase,
    speed: config.speed,
    swimFreq: config.swimFreq,
    depthY: config.depthY,
    pos: config.initialPos.clone(),
    heading: config.initialHeading,
    targetAngle: config.initialHeading,
    orbitCenter: config.orbitCenter.clone(),
    orbitRx: config.orbitRx,
    orbitRz: config.orbitRz,
    orbitSpeed: config.orbitSpeed,
    orbitPhase: config.orbitPhase,
    fleeVel: new THREE.Vector2(0, 0),
    fleeTimer: 0,
  };
}

/**
 * Updates fish position, separation, ripple avoidance, spine deformation, tail wave, and soft shadow.
 */
export function updateKoiActor(
  koi: KoiActor,
  allKoi: KoiActor[],
  time: number,
  dt: number,
  paused: boolean
) {
  if (!paused) {
    // Advance target along smooth elliptical patrol staying clear of the left copy region
    koi.orbitPhase += koi.orbitSpeed * dt;
    const tx = koi.orbitCenter.x + Math.cos(koi.orbitPhase) * koi.orbitRx;
    const tz = koi.orbitCenter.y + Math.sin(koi.orbitPhase) * koi.orbitRz;

    const toTargetX = tx - koi.pos.x;
    const toTargetZ = tz - koi.pos.y;
    const dist = Math.hypot(toTargetX, toTargetZ) || 1;
    let dirX = toTargetX / dist;
    let dirZ = toTargetZ / dist;

    // Gentle separation from sibling koi
    for (const other of allKoi) {
      if (other === koi) continue;
      const sx = koi.pos.x - other.pos.x;
      const sz = koi.pos.y - other.pos.y;
      const sd = Math.hypot(sx, sz);
      if (sd > 0.001 && sd < 1.35) {
        const push = (1.35 - sd) * 0.85;
        dirX += (sx / sd) * push;
        dirZ += (sz / sd) * push;
      }
    }

    // Add gentle ripple flee impulse if startled
    if (koi.fleeTimer > 0) {
      koi.fleeTimer = Math.max(0, koi.fleeTimer - dt);
      const decay = koi.fleeTimer / 1.5;
      dirX += koi.fleeVel.x * decay * 1.8;
      dirZ += koi.fleeVel.y * decay * 1.8;
    }

    // Keep mostly in right side of pond (clear of left H1 text)
    if (koi.pos.x < -0.15) dirX += (-0.15 - koi.pos.x) * 1.8;
    if (koi.pos.x > 4.4) dirX -= (koi.pos.x - 4.4) * 1.8;
    if (koi.pos.y < -2.6) dirZ += (-2.6 - koi.pos.y) * 1.6;
    if (koi.pos.y > 2.5) dirZ -= (koi.pos.y - 2.5) * 1.6;

    const desiredAngle = Math.atan2(-dirZ, dirX);
    let diff = desiredAngle - koi.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    const turnRate = koi.fleeTimer > 0 ? 3.2 : 1.35;
    koi.heading += diff * Math.min(1, dt * turnRate);

    const speedBoost = koi.fleeTimer > 0 ? 1.85 : 1.0;
    const step = koi.speed * speedBoost * dt;
    koi.pos.x += Math.cos(koi.heading) * step;
    koi.pos.y -= Math.sin(koi.heading) * step;
  }

  koi.group.position.set(koi.pos.x, koi.depthY + Math.sin(time * 0.7 + koi.phase) * 0.015, koi.pos.y);
  koi.group.rotation.y = koi.heading;

  // Soft shadow tracks beneath fish
  koi.shadowMesh.position.set(koi.pos.x - 0.14, -0.57, koi.pos.y + 0.16);
  koi.shadowMesh.rotation.y = koi.heading;

  // Sinusoidal spine deformation (head steady, tail sweeps organically)
  const swimSpeedMult = koi.fleeTimer > 0 ? 1.9 : 1.0;
  const swimTime = time * koi.swimFreq * swimSpeedMult + koi.phase;
  const bodyPos = koi.bodyGeo.attributes.position as THREE.BufferAttribute;
  const base = koi.basePositions;
  const halfLen = koi.length * 0.5;

  for (let i = 0; i < bodyPos.count; i++) {
    const idx = i * 3;
    const bx = base[idx];
    const by = base[idx + 1];
    const bz = base[idx + 2];
    // 0 at snout, 1 at tail base
    const tTail = Math.max(0, Math.min(1, (halfLen - bx) / koi.length));
    const amp = Math.pow(tTail, 1.85) * koi.length * 0.125;
    const wave = Math.sin(swimTime - tTail * 3.8) * amp;
    bodyPos.setXYZ(i, bx, by, bz + wave);
  }
  bodyPos.needsUpdate = true;

  // Flowing caudal tail wave
  const tailPos = koi.tailGeo.attributes.position as THREE.BufferAttribute;
  const tBase = koi.tailBasePositions;
  for (let i = 0; i < tailPos.count; i++) {
    const idx = i * 3;
    const bx = tBase[idx];
    const by = tBase[idx + 1];
    const bz = tBase[idx + 2];
    const tExtra = Math.max(0, (-halfLen - bx) / (koi.length * 0.55));
    const amp = koi.length * (0.125 + tExtra * 0.13);
    const wave = Math.sin(swimTime - 3.8 - tExtra * 2.2) * amp;
    tailPos.setXYZ(i, bx, by + Math.sin(swimTime * 0.5 + tExtra) * 0.012, bz + wave);
  }
  tailPos.needsUpdate = true;

  // Pectoral gentle sculling
  const pecFlap = Math.sin(swimTime * 0.72) * 0.22;
  koi.leftPec.rotation.z = -0.45 + pecFlap;
  koi.rightPec.rotation.z = -0.45 + pecFlap;
}

export function disposeKoiActor(koi: KoiActor) {
  koi.bodyGeo.dispose();
  koi.tailGeo.dispose();
  (koi.bodyMesh.material as THREE.Material).dispose();
  (koi.tailMesh.material as THREE.Material).dispose();
  (koi.shadowMesh.material as THREE.Material).dispose();
  koi.shadowMesh.geometry.dispose();
  koi.leftPec.geometry.dispose();
  koi.rightPec.geometry.dispose();
  koi.dorsalMesh.geometry.dispose();
}
