// Bramble River scenery: flowing water ribbon, waterfalls, banks, footbridges,
// docks, the village waterwheel, the Glowcap Tunnel and bank frogs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ProceduralMaterialSet } from './materials';
import {
  DROP_INDEX,
  FALLS_INDEX,
  POND_CHANNEL,
  RIVER,
  RIVER_BRIDGES,
  RIVER_DOCKS,
  RiverSample,
} from './river';

interface Ctx {
  group: THREE.Group;
  uTime: { value: number };
  materials: ProceduralMaterialSet;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  ground: (x: number, z: number) => number;
}

export interface RiverScene {
  update: (time: number, dt: number, px: number, pz: number) => void;
}

const featureRough = (r: RiverSample) => (r.feature === 'rapids' ? 1 : r.feature === 'fast' ? 0.45 : 0);

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildRiverScene(ctx: Ctx): RiverScene {
  const { uTime, materials, trackGeo, trackMat, ground } = ctx;
  const group = ctx.group;
  // bridges, docks, the tunnel and lip rocks never move: built here, then merged per material
  const statics = new THREE.Group();

  // ---------------------------------------------------------------- water
  const waterMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime,
        uSun: { value: new THREE.Vector3(35, 52, 28).normalize() },
        uSky: { value: new THREE.Color('#a9d4e6') },
        uShallow: { value: new THREE.Color('#38aea6') },
        uDeep: { value: new THREE.Color('#14708a') },
        uSunCol: { value: new THREE.Color('#fff3d8') },
        uFog: { value: new THREE.Color('#d6e6ea') },
        uFogD: { value: 0.0026 },
      },
      vertexShader: `
        attribute float aDepth;
        attribute vec2 aFlow;
        attribute float aSpeed;
        attribute float aRough;
        uniform float uTime;
        varying float vDepth;
        varying vec2 vFlow;
        varying float vRough;
        varying vec3 vW;
        void main() {
          vDepth = aDepth;
          vRough = aRough;
          vFlow = vec2(aFlow.x, aFlow.y - uTime * (0.35 + aSpeed * 0.55));
          vec4 w = modelMatrix * vec4(position, 1.0);
          w.y += sin(aFlow.y * 0.9 - uTime * 2.4) * (0.02 + aRough * 0.05);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: `
        uniform float uTime, uFogD;
        uniform vec3 uSun, uSky, uShallow, uDeep, uSunCol, uFog;
        varying float vDepth;
        varying vec2 vFlow;
        varying float vRough;
        varying vec3 vW;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float wave(vec2 p) {
          return vnoise(p * vec2(0.9, 0.6)) * 0.6 + vnoise(p * vec2(2.3, 1.4) + 3.1) * 0.3 + vnoise(p * vec2(5.1, 3.0) + 7.7) * 0.1;
        }
        void main() {
          vec2 p = vFlow;
          float e = 0.08;
          float h0 = wave(p), hx = wave(p + vec2(e, 0.0)), hz = wave(p + vec2(0.0, e));
          float amp = 0.45 + vRough * 0.9;
          vec3 N = normalize(vec3((h0 - hx) / e * amp, 1.0, (h0 - hz) / e * amp));
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          float dF = smoothstep(0.0, 1.1, vDepth);
          vec3 col = mix(uShallow, uDeep, dF);
          col = mix(col, uSky, fres * 0.5 + 0.03);
          vec3 R = reflect(-V, N);
          float sp = pow(max(dot(R, uSun), 0.0), 220.0);
          float tw = smoothstep(0.62, 0.92, vnoise(vW.xz * 7.0 + vec2(uTime * 2.3, uTime * 3.1)));
          col += uSunCol * sp * (1.6 + tw * 6.0);
          float edge = 1.0 - smoothstep(0.0, 0.22, vDepth + (vnoise(vW.xz * 3.0 + uTime) - 0.5) * 0.18);
          float streak = smoothstep(0.55, 0.85, vnoise(vec2(p.x * 1.6, p.y * 0.35)) * 0.7 + vnoise(p * 3.7) * 0.4);
          float foam = clamp(max(edge, streak * vRough), 0.0, 1.0);
          col = mix(col, vec3(1.0), foam * 0.85);
          float a = mix(0.55, 0.9, dF);
          a = max(a, foam * 0.9);
          if (vDepth < -0.02) a = 0.0;
          float dist = length(cameraPosition - vW);
          col = mix(col, uFog, 1.0 - exp(-uFogD * uFogD * dist * dist));
          gl_FragColor = vec4(col, a);
        }
      `,
    }),
  );

  const buildRibbon = (samples: RiverSample[], breaks: Set<number>, across: number, flowBase = 0, closeLoop = false) => {
    const pos: number[] = [], depth: number[] = [], flow: number[] = [], speed: number[] = [], rough: number[] = [];
    const idx: number[] = [];
    samples.forEach((r, i) => {
      const w = r.hw + 0.7;
      for (let j = 0; j <= across; j++) {
        const u = (j / across) * 2 - 1;
        const x = r.x - r.tz * u * w, z = r.z + r.tx * u * w;
        pos.push(x, r.y, z);
        depth.push(r.y - ground(x, z));
        flow.push(u * w, flowBase + (r.s > 1 ? r.s : i));
        speed.push(r.current);
        rough.push(featureRough(r));
      }
      if (i < samples.length - 1 && !breaks.has(i + 1)) {
        for (let j = 0; j < across; j++) {
          const a = i * (across + 1) + j, b = a + across + 1;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    });
    if (closeLoop) {
      const last = (samples.length - 1) * (across + 1);
      for (let j = 0; j < across; j++) idx.push(last + j, j, last + j + 1, j, j + 1, last + j + 1);
    }
    const g = trackGeo(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
    g.setAttribute('aSpeed', new THREE.Float32BufferAttribute(speed, 1));
    g.setAttribute('aRough', new THREE.Float32BufferAttribute(rough, 1));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, waterMat);
    m.renderOrder = 2;
    m.frustumCulled = false;
    group.add(m);
  };
  buildRibbon(RIVER, new Set([DROP_INDEX, FALLS_INDEX + 1]), 12, 0, true);
  buildRibbon(POND_CHANNEL, new Set(), 6, 0);

  // Falling water curtains: Bramble Falls (loop lip → plunge pool) and the little Brook Falls drop
  const curtainMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float s = vnoise(vec2(vUv.x * 26.0, vUv.y * 3.0 + uTime * 3.2)) * 0.6 + vnoise(vec2(vUv.x * 60.0, vUv.y * 7.0 + uTime * 5.0)) * 0.4;
          vec3 col = mix(vec3(0.55, 0.82, 0.9), vec3(1.0), smoothstep(0.35, 0.8, s) * 0.85 + (1.0 - vUv.y) * 0.25);
          float a = 0.72 + s * 0.25;
          a *= smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
          gl_FragColor = vec4(col, a);
        }
      `,
    }),
  );
  const curtain = (top: RiverSample, bottom: RiverSample, lean: number) => {
    const w = Math.min(top.hw, bottom.hw) + 0.4;
    const geo = trackGeo(new THREE.PlaneGeometry(1, 1, 8, 6));
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5; // 0..1 across
      const v = p.getY(i) + 0.5; // 0 bottom .. 1 top
      const lat = (u * 2 - 1) * w;
      const cx = bottom.x + (top.x - bottom.x) * v + top.tx * lean * (1 - v) * v;
      const cz = bottom.z + (top.z - bottom.z) * v + top.tz * lean * (1 - v) * v;
      p.setXYZ(i, cx - top.tz * lat, bottom.y + (top.y - bottom.y) * Math.pow(v, 0.8), cz + top.tx * lat);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, curtainMat);
    m.renderOrder = 3;
    group.add(m);
    // spray puffs at the foot
    const sprayMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
    const sprayGeo = trackGeo(new THREE.SphereGeometry(0.6, 10, 8));
    for (let k = 0; k < 7; k++) {
      const lat = ((k / 6) * 2 - 1) * w * 0.85;
      const s = new THREE.Mesh(sprayGeo, sprayMat);
      s.position.set(bottom.x - bottom.tz * lat + bottom.tx * 0.6, bottom.y + 0.25, bottom.z + bottom.tx * lat + bottom.tz * 0.6);
      s.scale.set(1.4, 0.55, 1.1);
      group.add(s);
      sprays.push({ mesh: s, phase: k * 0.9, baseY: bottom.y + 0.25 });
    }
  };
  const sprays: Array<{ mesh: THREE.Mesh; phase: number; baseY: number }> = [];
  curtain(RIVER[FALLS_INDEX], RIVER[FALLS_INDEX + 1], 2.2);
  curtain(RIVER[DROP_INDEX - 1], RIVER[DROP_INDEX], 0.8);

  // Bramble Falls rocky lip
  {
    const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1, 1));
    const lip = RIVER[FALLS_INDEX];
    const rand = rng(71);
    for (let k = 0; k < 16; k++) {
      const side = k % 2 === 0 ? 1 : -1;
      const out = lip.hw + 0.5 + rand() * 3.5;
      const back = -rand() * 10;
      const x = lip.x - lip.tz * out * side + lip.tx * back;
      const z = lip.z + lip.tx * out * side + lip.tz * back;
      const r = new THREE.Mesh(rockGeo, materials.stone);
      const sc = 1.1 + rand() * 1.8;
      r.scale.set(sc, sc * (0.9 + rand()), sc);
      r.position.set(x, ground(x, z) - 0.2 - rand() * 2, z);
      r.rotation.set(rand() * 3, rand() * 3, 0);
      r.castShadow = true;
      statics.add(r);
    }
  }

  // ---------------------------------------------------------------- banks
  const rand = rng(1337);
  const reedGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.04, 1.3, 5));
  reedGeo.translate(0, 0.65, 0);
  const cattailGeo = trackGeo(new THREE.CapsuleGeometry(0.07, 0.26, 3, 6));
  cattailGeo.translate(0, 1.35, 0);
  const reedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6e9a3e, roughness: 0.85 }));
  const cattailMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.9 }));
  const bankRockGeo = trackGeo(new THREE.DodecahedronGeometry(0.5, 0));
  const lilyGeo = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 16, 1, false, 0.2, Math.PI * 1.85));
  const lilyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3ea859, roughness: 0.72 }));
  const lotusGeo = trackGeo(new THREE.SphereGeometry(0.15, 10, 8));
  lotusGeo.scale(1.15, 0.7, 1.15);
  const lotusMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffa8c8, roughness: 0.45 }));

  const nearCrossing = (x: number, z: number) =>
    RIVER_BRIDGES.some((b) => Math.hypot(x - b.x, z - b.z) < b.halfSpan + 1.5) ||
    RIVER_DOCKS.some((d) => Math.hypot(x - d.x, z - d.z) < 5.5 || Math.hypot(x - d.rootX, z - d.rootZ) < 4);

  const reeds: THREE.Matrix4[] = [], tails: THREE.Matrix4[] = [], rocks: THREE.Matrix4[] = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const padMats: THREE.Matrix4[] = [], lotusMats: THREE.Matrix4[] = [];
  for (let i = 2; i < RIVER.length - 2; i += 3) {
    const r = RIVER[i];
    if (r.feature === 'tunnel') continue;
    for (const side of [1, -1]) {
      if (rand() < 0.35) continue;
      const out = (rand() - 0.25) * 1.6;
      const x = r.x - r.tz * (r.hw + out) * side, z = r.z + r.tx * (r.hw + out) * side;
      if (nearCrossing(x, z)) continue;
      const y = Math.max(ground(x, z), r.y - 0.25);
      const clump = 2 + Math.floor(rand() * 4);
      for (let k = 0; k < clump; k++) {
        const ox = (rand() - 0.5) * 0.9, oz = (rand() - 0.5) * 0.9;
        e.set((rand() - 0.5) * 0.3, rand() * 6.3, (rand() - 0.5) * 0.3);
        q.setFromEuler(e);
        const h = 0.7 + rand() * 0.6;
        m4.compose(v.set(x + ox, y - 0.05, z + oz), q, sc.set(1, h, 1));
        if (r.feature !== 'rapids' && rand() < 0.35) tails.push(m4.clone());
        reeds.push(m4.clone());
      }
      if (rand() < (r.feature === 'rapids' || r.feature === 'fast' ? 0.7 : 0.25)) {
        const rx = r.x - r.tz * (r.hw - 0.4 - rand() * 1.2) * side, rz = r.z + r.tx * (r.hw - 0.4 - rand() * 1.2) * side;
        e.set(rand() * 3, rand() * 3, rand() * 3);
        q.setFromEuler(e);
        const s = 0.6 + rand() * 1.1;
        m4.compose(v.set(rx, r.y - 0.15, rz), q, sc.set(s * 1.3, s * 0.8, s));
        rocks.push(m4.clone());
      }
    }
    // lily pads on still water
    if ((r.feature === 'calm' || r.current < 1.2) && rand() < 0.3) {
      const lat = (rand() * 2 - 1) * (r.hw - 1.2);
      const lx = r.x - r.tz * lat, lz = r.z + r.tx * lat;
      if (nearCrossing(lx, lz)) continue;
      e.set(0, rand() * 6.3, 0);
      q.setFromEuler(e);
      const ls = 0.8 + rand() * 0.6;
      m4.compose(v.set(lx, r.y + 0.03, lz), q, sc.set(ls, ls, ls));
      padMats.push(m4.clone());
      if (rand() < 0.45) {
        m4.compose(v.set(lx + 0.08 * ls, r.y + 0.13, lz), q, sc.set(ls, ls, ls));
        lotusMats.push(m4.clone());
      }
    }
  }
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], shadow = false) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, k) => im.setMatrixAt(k, m));
    im.castShadow = shadow;
    im.receiveShadow = true;
    group.add(im);
  };
  inst(reedGeo, reedMat, reeds);
  inst(cattailGeo, cattailMat, tails);
  inst(bankRockGeo, materials.stone, rocks, true);
  inst(lilyGeo, lilyMat, padMats);
  inst(lotusGeo, lotusMat, lotusMats);

  // ---------------------------------------------------------------- footbridges
  const plankGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.14, 1));
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.12, 1.1, 8));
  const logSegGeo = trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 1, 12));
  logSegGeo.rotateX(Math.PI / 2);
  const mossMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5e8f3a, roughness: 0.95 }));
  const stoneBlockGeo = trackGeo(new THREE.BoxGeometry(1, 0.5, 1));
  for (const b of RIVER_BRIDGES) {
    const deckAt = (along: number) => {
      const t = Math.abs(along) / b.halfSpan;
      const sgn = Math.sign(along || 1);
      const endY = ground(b.x + b.ax * b.halfSpan * sgn, b.z + b.az * b.halfSpan * sgn);
      const peak = b.waterY + b.deckRise;
      return endY + (peak - endY) * Math.cos(t * Math.PI * 0.5) ** 0.7;
    };
    const yaw = Math.atan2(b.ax, b.az); // local +Z = across the river
    const bg = new THREE.Group();
    bg.position.set(b.x, 0, b.z);
    bg.rotation.y = yaw;
    statics.add(bg);
    const steps = Math.ceil(b.halfSpan * 2 / 0.7);
    for (let k = 0; k <= steps; k++) {
      const along = -b.halfSpan + (k / steps) * b.halfSpan * 2;
      const y = deckAt(along);
      const slope = (deckAt(along + 0.3) - deckAt(along - 0.3)) / 0.6;
      if (b.kind === 'log') {
        const seg = new THREE.Mesh(logSegGeo, materials.woodBark);
        seg.scale.set(b.halfWidth * 0.95, b.halfWidth * 0.75, 0.75);
        seg.position.set(0, y - b.halfWidth * 0.55, along);
        seg.rotation.x = -Math.atan(slope);
        seg.castShadow = true;
        bg.add(seg);
        if (k % 2 === 0) {
          const moss = new THREE.Mesh(plankGeo, mossMat);
          moss.scale.set(b.halfWidth * 1.3, 0.5, 0.75);
          moss.position.set(0, y - 0.08, along);
          moss.rotation.x = -Math.atan(slope);
          bg.add(moss);
        }
      } else if (b.kind === 'stone') {
        const blk = new THREE.Mesh(stoneBlockGeo, materials.stone);
        blk.scale.set(b.halfWidth * 2.2, 0.55, 0.78);
        blk.position.set(0, y - 0.28, along);
        blk.rotation.x = -Math.atan(slope);
        blk.castShadow = true;
        blk.receiveShadow = true;
        bg.add(blk);
        if (k % 2 === 0) {
          for (const sx of [-1, 1]) {
            const wall = new THREE.Mesh(stoneBlockGeo, materials.stone);
            wall.scale.set(0.32, 0.6, 0.7);
            wall.position.set(sx * (b.halfWidth + 0.1), y + 0.25, along);
            bg.add(wall);
          }
        }
      } else {
        const plank = new THREE.Mesh(plankGeo, materials.woodPlank);
        plank.scale.set(b.halfWidth * 2 / 0.62, 1, 0.66);
        plank.position.set(0, y - 0.07, along);
        plank.rotation.x = -Math.atan(slope);
        plank.castShadow = true;
        plank.receiveShadow = true;
        bg.add(plank);
        if (k % 3 === 0) {
          for (const sx of [-1, 1]) {
            const post = new THREE.Mesh(postGeo, materials.woodTimber);
            post.position.set(sx * (b.halfWidth - 0.08), y + 0.45, along);
            bg.add(post);
          }
        }
      }
    }
    if (b.kind === 'stone') {
      // under-arch so it reads as a proper stone bridge from the water
      const arch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(b.halfSpan * 0.72, 0.35, 6, 18, Math.PI)), materials.stone);
      arch.rotation.y = Math.PI / 2;
      for (const sx of [-1, 1]) {
        const a = arch.clone();
        a.position.set(sx * (b.halfWidth - 0.1), b.waterY - 0.6, 0);
        a.scale.set(1, (b.deckRise + 0.4) / (b.halfSpan * 0.72), 1);
        bg.add(a);
      }
    }
  }

  // ---------------------------------------------------------------- docks
  const dockSignTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#2d8fd0'; x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fff';
    x.beginPath(); x.moveTo(20, 74); x.lineTo(108, 74); x.lineTo(92, 96); x.lineTo(36, 96); x.closePath(); x.fill();
    x.fillRect(62, 26, 5, 48);
    x.beginPath(); x.moveTo(68, 28); x.lineTo(96, 66); x.lineTo(68, 66); x.closePath(); x.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const signMat = trackMat(new THREE.MeshBasicMaterial({ map: dockSignTex, transparent: true }));
  const signGeo = trackGeo(new THREE.CircleGeometry(0.42, 24));
  for (const d of RIVER_DOCKS) {
    const lx = d.x - d.rootX, lz = d.z - d.rootZ;
    const len = Math.hypot(lx, lz);
    const dg = new THREE.Group();
    dg.position.set(d.rootX, d.waterY + 0.55, d.rootZ);
    dg.rotation.y = Math.atan2(lx, lz);
    statics.add(dg);
    const n = Math.ceil(len / 0.55);
    for (let k = 0; k <= n; k++) {
      const plank = new THREE.Mesh(plankGeo, materials.woodPlank);
      plank.scale.set(2.2 / 0.62, 1, 0.5);
      plank.position.set(0, -0.07, (k / n) * len);
      plank.rotation.y = (k % 2 ? 0.03 : -0.03);
      plank.castShadow = true;
      plank.receiveShadow = true;
      dg.add(plank);
    }
    for (let k = 0; k <= 2; k++) {
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, materials.woodTimber);
        post.scale.set(1.2, 1.9, 1.2);
        post.position.set(sx * 1.05, -0.6, (k / 2) * len);
        dg.add(post);
      }
    }
    // boat sign post at the bank end
    const pole = new THREE.Mesh(postGeo, materials.woodTimber);
    pole.scale.set(0.8, 1.9, 0.8);
    pole.position.set(1.25, 1.0, 0.2);
    dg.add(pole);
    const sign = new THREE.Mesh(signGeo, signMat);
    sign.position.set(1.25, 2.1, 0.32);
    dg.add(sign);
    const back = sign.clone();
    back.rotation.y = Math.PI;
    back.position.z = 0.08;
    dg.add(back);
  }

  // ---------------------------------------------------------------- village waterwheel
  let wheel: THREE.Group | null = null;
  {
    const stone = RIVER_BRIDGES.find((b) => b.id === 'village_stone');
    if (stone) {
      const r = RIVER[Math.min(RIVER.length - 1, stone.index + 9)];
      const side = -1; // east bank
      const bx = r.x - r.tz * (r.hw + 0.3) * side, bz = r.z + r.tx * (r.hw + 0.3) * side;
      const base = new THREE.Group();
      base.position.set(bx, r.y + 1.0, bz);
      base.rotation.y = Math.atan2(r.tx, r.tz);
      group.add(base);
      wheel = new THREE.Group();
      base.add(wheel);
      const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.9, 0.12, 8, 28)), materials.woodTimber);
      rim.rotation.y = Math.PI / 2;
      for (const off of [-0.45, 0.45]) {
        const rr = rim.clone();
        rr.position.x = off;
        wheel.add(rr);
      }
      const paddleGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.08, 0.55));
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const pad = new THREE.Mesh(paddleGeo, materials.woodPlank);
        pad.position.set(0, Math.cos(a) * 1.9, Math.sin(a) * 1.9);
        pad.rotation.x = -a;
        pad.castShadow = true;
        wheel.add(pad);
        const spoke = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 3.8, 0.08)), materials.woodTimber);
        spoke.rotation.x = a;
        if (k < 6) wheel.add(spoke);
      }
      const axle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 2.2, 10)), materials.woodTimber);
      axle.rotation.z = Math.PI / 2;
      axle.position.x = 0.7;
      base.add(axle);
      // little stone mill house on the bank
      const mill = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 2.4, 2.6)), materials.cottageWall);
      mill.position.set(2.4, 0.4, 0);
      mill.castShadow = true;
      base.add(mill);
      const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.3, 1.6, 4)), materials.thatchWarm);
      roof.position.set(2.4, 2.4, 0);
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      base.add(roof);
    }
  }

  // ---------------------------------------------------------------- Glowcap Tunnel
  const glowCaps: THREE.Mesh[] = [];
  {
    const tunnel = RIVER.map((r, i) => ({ r, i })).filter(({ r }) => r.feature === 'tunnel');
    const rockMat = materials.stone;
    const archGeo = trackGeo(new THREE.TorusGeometry(1, 0.55, 6, 14, Math.PI));
    const capGeo = trackGeo(new THREE.SphereGeometry(0.28, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2));
    const stemGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.3, 6));
    const capMats = ['#7ff5ff', '#b78cff', '#9dffb0'].map((c) =>
      trackMat(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.4, roughness: 0.5 })),
    );
    const stemMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf1e7cf, roughness: 0.8 }));
    const tr = rng(99);
    for (let k = 0; k < tunnel.length; k += 2) {
      const { r } = tunnel[k];
      const a = new THREE.Mesh(archGeo, rockMat);
      const span = r.hw + 1.2;
      a.position.set(r.x, r.y - 0.2, r.z);
      a.rotation.y = Math.atan2(r.tx, r.tz) + Math.PI / 2;
      a.scale.set(span, 3.6, 1.35);
      a.castShadow = true;
      a.receiveShadow = true;
      statics.add(a);
      if (k % 4 === 0) {
        for (const side of [1, -1]) {
          const lat = (r.hw + 0.2) * side;
          const cx = r.x - r.tz * lat, cz = r.z + r.tx * lat;
          const cap = new THREE.Mesh(capGeo, capMats[Math.floor(tr() * 3)]);
          const y = r.y + 0.3 + tr() * 1.6;
          cap.position.set(cx, y + 0.15, cz);
          cap.scale.setScalar(0.8 + tr() * 0.8);
          const stem = new THREE.Mesh(stemGeo, stemMat);
          stem.position.set(cx, y, cz);
          statics.add(stem);
          group.add(cap);
          glowCaps.push(cap);
        }
      }
    }
    // soft teal glow inside the tunnel
    if (tunnel.length) {
      const mid = tunnel[Math.floor(tunnel.length / 2)].r;
      const glow = new THREE.PointLight(0x7ff5ff, 14, 26, 2);
      glow.position.set(mid.x, mid.y + 2.2, mid.z);
      group.add(glow);
    }
  }

  // ---------------------------------------------------------------- frogs
  interface Frog { g: THREE.Group; home: THREE.Vector3; water: THREE.Vector3; t: number; state: 'sit' | 'hop' | 'gone'; timer: number }
  const frogs: Frog[] = [];
  {
    const bodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5fb34a, roughness: 0.6 }));
    const eyeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.3 }));
    const bodyGeo = trackGeo(new THREE.SphereGeometry(0.2, 12, 10));
    bodyGeo.scale(1, 0.7, 1.15);
    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.055, 8, 6));
    const fr = rng(4242);
    for (let k = 0; k < 18; k++) {
      const i = Math.floor(fr() * (RIVER.length - 10)) + 5;
      const r = RIVER[i];
      if (r.feature === 'tunnel') continue;
      const side = fr() < 0.5 ? 1 : -1;
      const hx = r.x - r.tz * (r.hw + 0.9) * side, hz = r.z + r.tx * (r.hw + 0.9) * side;
      if (nearCrossing(hx, hz)) continue;
      const g = new THREE.Group();
      g.add(new THREE.Mesh(bodyGeo, bodyMat));
      for (const ex of [-0.08, 0.08]) {
        const eye = new THREE.Mesh(eyeGeo, eyeMat);
        eye.position.set(ex, 0.12, 0.12);
        g.add(eye);
      }
      const home = new THREE.Vector3(hx, ground(hx, hz) + 0.12, hz);
      const water = new THREE.Vector3(r.x - r.tz * (r.hw - 1.6) * side, r.y - 0.2, r.z + r.tx * (r.hw - 1.6) * side);
      g.position.copy(home);
      g.lookAt(water.x, home.y, water.z);
      group.add(g);
      frogs.push({ g, home, water, t: 0, state: 'sit', timer: 0 });
    }
  }

  // bake the static pieces: one mesh per material
  {
    statics.updateMatrixWorld(true);
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const shadowMats = new Set<THREE.Material>();
    statics.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.Material;
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.applyMatrix4(m.matrixWorld);
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat)!.push(g);
      if (m.castShadow) shadowMats.add(mat);
    });
    for (const [mat, geos] of byMat) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(trackGeo(merged), mat);
      mesh.castShadow = shadowMats.has(mat);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  return {
    update(time, dt, px, pz) {
      if (wheel) wheel.rotation.x -= dt * 0.9;
      for (const s of sprays) {
        s.mesh.position.y = s.baseY + Math.sin(time * 3 + s.phase) * 0.12;
        s.mesh.scale.y = 0.5 + Math.sin(time * 2.2 + s.phase) * 0.12;
      }
      for (let k = 0; k < glowCaps.length; k++) {
        const m = glowCaps[k].material as THREE.MeshStandardMaterial;
        if (k < 3) m.emissiveIntensity = 1.2 + Math.sin(time * 1.7 + k) * 0.35;
      }
      for (const f of frogs) {
        const d = Math.hypot(f.home.x - px, f.home.z - pz);
        if (f.state === 'sit') {
          f.g.position.y = f.home.y + Math.max(0, Math.sin(time * 5 + f.home.x)) * 0.02;
          if (d < 4.5) { f.state = 'hop'; f.t = 0; }
        } else if (f.state === 'hop') {
          f.t = Math.min(1, f.t + dt * 1.6);
          f.g.position.lerpVectors(f.home, f.water, f.t);
          f.g.position.y += Math.sin(f.t * Math.PI) * 1.1;
          if (f.t >= 1) { f.state = 'gone'; f.g.visible = false; f.timer = 25; }
        } else {
          f.timer -= dt;
          if (f.timer <= 0 && d > 14) { f.state = 'sit'; f.g.visible = true; f.g.position.copy(f.home); }
        }
      }
    },
  };
}
