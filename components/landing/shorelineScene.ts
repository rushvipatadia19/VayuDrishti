import * as THREE from 'three';

export interface ShorelineEnv {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  cityWindowMat: THREE.MeshStandardMaterial;
  bridgeLightMat: THREE.MeshBasicMaterial;
  birds: { mesh: THREE.Group; leftWing: THREE.Mesh; rightWing: THREE.Mesh; phase: number; speed: number; radius: number; yBase: number }[];
  lilyPads: { group: THREE.Group; basePos: THREE.Vector3; phase: number }[];
  pinAnchor: THREE.Object3D;
  stationGlows: THREE.Mesh[];
  dispose: () => void;
}

function createWindowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#08151d';
  ctx.fillRect(0, 0, 256, 512);

  for (let y = 12; y < 500; y += 16) {
    for (let x = 10; x < 246; x += 18) {
      const lit = Math.random() > 0.56;
      if (lit) {
        const warm = Math.random() > 0.22;
        ctx.fillStyle = warm
          ? `rgba(255, ${188 + Math.floor(Math.random() * 45)}, ${120 + Math.floor(Math.random() * 55)}, ${0.55 + Math.random() * 0.4})`
          : 'rgba(195, 228, 245, 0.5)';
        ctx.fillRect(x, y, 10, 7);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createLilyPadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(118, 122, 8, 128, 128, 132);
  grad.addColorStop(0, '#6a9449');
  grad.addColorStop(0.55, '#3d6830');
  grad.addColorStop(0.88, '#23451d');
  grad.addColorStop(1, '#1a3215');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle organic botanical mottling instead of harsh geometric stripes
  for (let i = 0; i < 65; i++) {
    const x = 18 + Math.random() * 220;
    const y = 18 + Math.random() * 220;
    const r = 8 + Math.random() * 24;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const bright = Math.random() > 0.45;
    g.addColorStop(0, bright ? 'rgba(130, 175, 92, 0.14)' : 'rgba(20, 42, 18, 0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint natural veins
  ctx.strokeStyle = 'rgba(170, 208, 132, 0.14)';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.1;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.quadraticCurveTo(
      128 + Math.cos(a + 0.08) * 60,
      128 + Math.sin(a + 0.08) * 60,
      128 + Math.cos(a) * 124,
      128 + Math.sin(a) * 124
    );
    ctx.stroke();
  }

  // Tiny delicate sparkling dew flecks
  for (let d = 0; d < 28; d++) {
    const dx = 45 + Math.random() * 166;
    const dy = 45 + Math.random() * 166;
    const dr = 1.0 + Math.random() * 1.9;
    ctx.fillStyle = 'rgba(226, 248, 228, 0.55)';
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLeafClusterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Organic cluster of silhouetted banyan leaves with backlit gaps
  for (let i = 0; i < 42; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.pow(Math.random(), 0.72) * 92;
    const lx = 128 + Math.cos(angle) * dist;
    const ly = 128 + Math.sin(angle) * dist;
    const rx = 14 + Math.random() * 14;
    const ry = 7 + Math.random() * 6;
    const rot = Math.random() * Math.PI;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    const shade = 12 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${shade}, ${shade + 16}, ${shade + 6})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildShorelineEnvironment(): ShorelineEnv {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  // 1. Atmospheric GLSL Sky Dome (afternoon → golden sunset → dusk violet → midnight → sunrise)
  const skyGeo = new THREE.SphereGeometry(240, 40, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color('#4a7fa1') },
      uMidColor: { value: new THREE.Color('#c8d8dc') },
      uHorizonColor: { value: new THREE.Color('#f7c39c') },
      uSunDir: { value: new THREE.Vector3(0.58, 0.08, -0.81).normalize() },
      uSunColor: { value: new THREE.Color('#ffd09e') },
      uSunIntensity: { value: 1.0 },
      uStarIntensity: { value: 0.0 },
      uCloudOpacity: { value: 0.42 },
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
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunIntensity;
      uniform float uStarIntensity;
      uniform float uCloudOpacity;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        col = mix(col, uTopColor, smoothstep(0.22, 0.85, h));

        // Subtle wispy drifting clouds
        if (dir.y > 0.01) {
          vec2 cloudUv = dir.xz / (dir.y + 0.22) * 0.9 + vec2(uTime * 0.008, uTime * 0.003);
          float c = fbm(cloudUv * 1.4);
          float cloudMask = smoothstep(0.46, 0.78, c) * smoothstep(0.01, 0.16, h) * (1.0 - smoothstep(0.55, 0.95, h));
          vec3 cloudCol = mix(uMidColor * 1.08, uSunColor * 1.06, clamp(dot(dir, uSunDir) * 0.6 + 0.4, 0.0, 1.0) * 0.65);
          col = mix(col, cloudCol, cloudMask * uCloudOpacity);
        }

        // Sun glow, corona, and disc
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunDot, 12.0) * 0.52 * uSunIntensity;
        col += uSunColor * pow(sunDot, 90.0) * 0.68 * uSunIntensity;
        float sunDisc = smoothstep(0.9985, 0.9994, sunDot);
        col += mix(uSunColor, vec3(1.0, 0.96, 0.88), 0.7) * sunDisc * 2.2 * uSunIntensity;

        // Crisp procedural twinkling stars at nightfall
        if (uStarIntensity > 0.01 && dir.y > 0.05) {
          vec2 suv = floor(dir.xz / (dir.y + 0.15) * 95.0);
          float s = hash(suv);
          if (s > 0.991) {
            float twinkle = 0.6 + 0.4 * sin(uTime * 2.2 + s * 200.0);
            col += vec3(0.88, 0.94, 1.0) * twinkle * uStarIntensity * smoothstep(0.05, 0.25, h);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  // 2. Submerged Pond Bed Stones (soft olive-emerald moss boulders tucked organically below caustics)
  const stoneGeo = new THREE.IcosahedronGeometry(0.45, 2);
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#203c31',
    roughness: 0.94,
    metalness: 0.02,
    transparent: true,
    opacity: 0.72,
  });
  disposables.push(stoneGeo, stoneMat);

  const stoneCount = 32;
  for (let i = 0; i < stoneCount; i++) {
    const stone = new THREE.Mesh(stoneGeo, stoneMat);
    const sx = -1.6 + Math.random() * 7.2;
    const sz = -3.4 + Math.random() * 6.8;
    const sc = 0.48 + Math.random() * 0.95;
    stone.scale.set(sc * (0.9 + Math.random() * 0.45), sc * 0.28, sc * (0.9 + Math.random() * 0.4));
    stone.position.set(sx, -0.78 + Math.random() * 0.08, sz);
    stone.rotation.set(Math.random() * 0.2, Math.random() * Math.PI * 2, Math.random() * 0.2);
    group.add(stone);
  }

  // 3. Dew-covered Lily Pads tucked organically at upper-right pond corner
  const padTex = createLilyPadTexture();
  const padMat = new THREE.MeshStandardMaterial({
    map: padTex,
    roughness: 0.42,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  disposables.push(padTex, padMat);

  const padConfigs = [
    { x: 3.45, z: -2.25, r: 0.74, rot: 0.65 },
    { x: 4.35, z: -1.72, r: 0.64, rot: 2.35 },
    { x: 4.55, z: -2.65, r: 0.56, rot: -1.0 },
    { x: 2.92, z: -2.78, r: 0.5, rot: 1.5 },
  ];
  const lilyPads: ShorelineEnv['lilyPads'] = [];
  for (let i = 0; i < padConfigs.length; i++) {
    const pc = padConfigs[i];
    const padGeo = new THREE.CircleGeometry(pc.r, 36, 0.24, Math.PI * 2 - 0.48);
    padGeo.rotateX(-Math.PI / 2);
    const padMesh = new THREE.Mesh(padGeo, padMat);
    const padGroup = new THREE.Group();
    padGroup.add(padMesh);
    const basePos = new THREE.Vector3(pc.x, 0.016, pc.z);
    padGroup.position.copy(basePos);
    padGroup.rotation.y = pc.rot;
    group.add(padGroup);
    lilyPads.push({ group: padGroup, basePos, phase: i * 1.4 });
    disposables.push(padGeo);
  }

  // 4. Wet Basalt Rocky Shoreline (foreground bank visible when camera lifts & at sunset/sunrise)
  const bankMat = new THREE.MeshStandardMaterial({
    color: '#1b201e',
    roughness: 0.42,
    metalness: 0.16,
  });
  const bankGeo = new THREE.DodecahedronGeometry(1.15, 2);
  disposables.push(bankMat, bankGeo);

  for (let i = 0; i < 24; i++) {
    const rock = new THREE.Mesh(bankGeo, bankMat);
    const rx = -14 + i * 1.25 + (Math.random() - 0.5) * 0.9;
    const rz = -12.5 - Math.abs(rx) * 0.14 + (Math.random() - 0.5) * 2.1;
    const sc = 0.75 + Math.random() * 1.15;
    rock.scale.set(sc * 1.25, sc * 0.52, sc * 0.92);
    rock.position.set(rx, -0.08 + Math.random() * 0.28, rz);
    rock.rotation.set(Math.random() * 0.4, Math.random() * Math.PI, Math.random() * 0.35);
    group.add(rock);
  }

  // Anchor object sitting directly on the sunlit wet rock for "Waste by the lake" pin projection
  const pinAnchor = new THREE.Object3D();
  pinAnchor.position.set(0.85, 0.36, -12.4);
  group.add(pinAnchor);

  // 5. Left Foreground Banyan Tree Trunk & Silhouette Canopy (framing Sunset/Night/Sunrise like reference)
  const barkMat = new THREE.MeshStandardMaterial({ color: '#141715', roughness: 0.95 });
  const trunkGeo = new THREE.CylinderGeometry(0.45, 0.85, 11.5, 10);
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.position.set(-10.8, 4.6, -14.8);
  trunk.rotation.z = -0.14;
  group.add(trunk);

  const branchGeo = new THREE.CylinderGeometry(0.14, 0.36, 9.5, 8);
  const branch = new THREE.Mesh(branchGeo, barkMat);
  branch.position.set(-6.4, 8.2, -14.4);
  branch.rotation.z = -1.22;
  group.add(branch);
  disposables.push(barkMat, trunkGeo, branchGeo);

  const leafTex = createLeafClusterTexture();
  const leafMat = new THREE.MeshBasicMaterial({
    map: leafTex,
    transparent: true,
    alphaTest: 0.12,
    side: THREE.DoubleSide,
  });
  const leafGeo = new THREE.PlaneGeometry(5.8, 5.2);
  disposables.push(leafTex, leafMat, leafGeo);

  const leafPositions = [
    [-9.5, 8.8, -14.0, 1.35],
    [-6.2, 9.2, -13.8, 1.25],
    [-3.1, 8.7, -14.2, 1.05],
    [-8.1, 6.9, -13.9, 1.15],
    [-5.0, 7.2, -14.1, 0.92],
    [-11.2, 7.2, -13.6, 1.2],
    [-1.4, 9.8, -14.4, 0.82],
  ];
  for (const [lx, ly, lz, sc] of leafPositions) {
    const lf = new THREE.Mesh(leafGeo, leafMat);
    lf.position.set(lx, ly, lz);
    lf.scale.setScalar(sc);
    lf.rotation.z = Math.random() * 0.6 - 0.3;
    group.add(lf);
  }

  // 6. Distant Layered Western Ghats-style Hills
  const hillGeo = new THREE.CylinderGeometry(110, 118, 18, 32, 1, true, Math.PI * 0.72, Math.PI * 0.56);
  const hillMat = new THREE.MeshBasicMaterial({ color: '#1b3134', transparent: true, opacity: 0.42, side: THREE.BackSide });
  const hills = new THREE.Mesh(hillGeo, hillMat);
  hills.position.set(0, 2.5, -18);
  group.add(hills);
  disposables.push(hillGeo, hillMat);

  // 7. Mumbai-Inspired Skyline with dusk/night emissive windows
  const winTex = createWindowTexture();
  const cityWindowMat = new THREE.MeshStandardMaterial({
    color: '#25373a',
    emissive: new THREE.Color('#ffcf91'),
    emissiveMap: winTex,
    emissiveIntensity: 0.0, // Stays dark during daylight, rises smoothly at dusk/night!
    roughness: 0.7,
    metalness: 0.25,
  });
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(winTex, cityWindowMat, towerGeo);

  const stationGlows: THREE.Mesh[] = [];
  const glowGeo = new THREE.SphereGeometry(1.15, 12, 12);
  const glowMat = new THREE.MeshBasicMaterial({
    color: '#6ff2cb',
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  disposables.push(glowGeo, glowMat);

  for (let i = 0; i < 42; i++) {
    const bw = 1.6 + Math.random() * 3.1;
    const bh = 4.2 + Math.random() * 14.5 * (i > 12 && i < 30 ? 1.4 : 0.85);
    const bd = 1.8 + Math.random() * 2.5;
    const bx = -46 + i * 1.95 + (Math.random() - 0.5) * 1.2;
    const bz = -78 - Math.random() * 14;
    const b = new THREE.Mesh(towerGeo, cityWindowMat);
    b.scale.set(bw, bh, bd);
    b.position.set(bx, bh / 2 - 0.2, bz);
    group.add(b);

    // Select a few skyline nodes as gentle station glows during Nightfall
    if (i % 9 === 4) {
      const g = new THREE.Mesh(glowGeo, glowMat);
      g.position.set(bx, bh + 1.2, bz + 1.5);
      group.add(g);
      stationGlows.push(g);
    }
  }

  // 8. Bandra-Worli-Inspired Cable-Stayed Bridge on the Right Bay
  const bridgeMat = new THREE.MeshStandardMaterial({ color: '#1b282c', roughness: 0.78 });
  const cableMat = new THREE.LineBasicMaterial({ color: '#64767b', transparent: true, opacity: 0.55 });
  const bridgeLightMat = new THREE.MeshBasicMaterial({ color: '#ffd99e', transparent: true, opacity: 0 });
  const deckGeo = new THREE.BoxGeometry(68, 0.75, 2.2);
  const deck = new THREE.Mesh(deckGeo, bridgeMat);
  deck.position.set(42, 3.6, -56);
  group.add(deck);

  const pylonGeo = new THREE.CylinderGeometry(0.28, 0.58, 17.5, 8);
  const lampGeo = new THREE.SphereGeometry(0.22, 6, 6);
  disposables.push(bridgeMat, cableMat, bridgeLightMat, deckGeo, pylonGeo, lampGeo);

  const pylonXs = [26, 46];
  for (const px of pylonXs) {
    // Sculpted A-frame dual pylon legs
    const legL = new THREE.Mesh(pylonGeo, bridgeMat);
    legL.position.set(px - 1.15, 8.5, -56);
    legL.rotation.z = -0.14;
    const legR = new THREE.Mesh(pylonGeo, bridgeMat);
    legR.position.set(px + 1.15, 8.5, -56);
    legR.rotation.z = 0.14;
    group.add(legL, legR);

    // Tensioned stay cables fanning down to the road deck
    for (let c = 1; c <= 8; c++) {
      const top = new THREE.Vector3(px, 12.2 + c * 0.48, -56);
      const botL = new THREE.Vector3(px - c * 1.9, 3.9, -56);
      const botR = new THREE.Vector3(px + c * 1.9, 3.9, -56);
      const geoL = new THREE.BufferGeometry().setFromPoints([top, botL]);
      const geoR = new THREE.BufferGeometry().setFromPoints([top, botR]);
      group.add(new THREE.Line(geoL, cableMat), new THREE.Line(geoR, cableMat));
      disposables.push(geoL, geoR);
    }
  }

  // Bridge deck warm lamps illuminated at dusk/night
  for (let lx = 14; lx <= 70; lx += 3.5) {
    const lamp = new THREE.Mesh(lampGeo, bridgeLightMat);
    lamp.position.set(lx, 4.35, -55);
    group.add(lamp);
  }

  // 9. Animated Flapping Distant Birds
  const birdMat = new THREE.MeshBasicMaterial({ color: '#111a1b', side: THREE.DoubleSide });
  const wingGeo = new THREE.PlaneGeometry(0.55, 0.12);
  wingGeo.translate(0.275, 0, 0);
  disposables.push(birdMat, wingGeo);

  const birds: ShorelineEnv['birds'] = [];
  for (let i = 0; i < 6; i++) {
    const bg = new THREE.Group();
    const lw = new THREE.Mesh(wingGeo, birdMat);
    const rw = new THREE.Mesh(wingGeo, birdMat);
    rw.scale.x = -1;
    bg.add(lw, rw);
    const sc = 0.65 + Math.random() * 0.65;
    bg.scale.setScalar(sc);
    group.add(bg);
    birds.push({
      mesh: bg,
      leftWing: lw,
      rightWing: rw,
      phase: i * 1.35,
      speed: 0.18 + Math.random() * 0.1,
      radius: 16 + i * 3.8,
      yBase: 10.5 + Math.random() * 6.5,
    });
  }

  return {
    group,
    skyMesh,
    skyMat,
    cityWindowMat,
    bridgeLightMat,
    birds,
    lilyPads,
    pinAnchor,
    stationGlows,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
