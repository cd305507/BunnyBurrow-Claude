// =============================================================================
// Burrow furniture — procedural storybook models + cached thumbnails
// Every model sits on y = 0, is centred on its footprint, and faces +z.
// =============================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FURNITURE_BY_ID, footprint, type FurnitureDef } from './burrowData';
import { FISH_BY_ID } from '../fishing/fishingData';

export interface FurnitureModel {
  group: THREE.Group;
  /** emissive materials that light up when the item is "on" */
  glowMats: THREE.MeshStandardMaterial[];
  glowColor: number;
  /** where a lamp's light sits (local) */
  lightPos?: THREE.Vector3;
  /** seat height & local offset for sitting / sleeping */
  seat?: { y: number; z: number; lie?: boolean };
  /** per-frame animation (rocking, fireflies, spinning records...) */
  animate?: (t: number, on: boolean) => void;
}

// ----------------------------------------------------------------------------
// shared geometry & material caches
// ----------------------------------------------------------------------------
const geoCache = new Map<string, THREE.BufferGeometry>();
const g = <T extends THREE.BufferGeometry>(key: string, make: () => T): T => {
  let geo = geoCache.get(key) as T | undefined;
  if (!geo) {
    geo = make();
    geoCache.set(key, geo);
  }
  return geo;
};
const matCache = new Map<string, THREE.MeshStandardMaterial>();
const mat = (color: number | string, rough = 0.78, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
  const key = `${color}|${rough}|${JSON.stringify(extra)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
    matCache.set(key, m);
  }
  return m;
};
/** glow materials are never shared, so each lamp can switch on/off by itself */
const glowMat = (color: number, emissive = color, intensity = 1.6, onIntensity = 1.7) => {
  const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: 0.4 });
  m.userData.on = onIntensity;
  return m;
};

const r2 = (n: number) => Math.round(n * 1000) / 1000;
const rbox = (w: number, h: number, d: number, r = 0.04) =>
  g(`rb${r2(w)},${r2(h)},${r2(d)},${r2(r)}`, () => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)));
const cyl = (rt: number, rb: number, h: number, seg = 16) => g(`cy${r2(rt)},${r2(rb)},${r2(h)},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const sph = (r: number, seg = 16) => g(`sp${r2(r)},${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(8, seg * 0.75)));
const dome = (r: number, frac = 0.5) => g(`dm${r2(r)},${frac}`, () => new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI * frac));
const tor = (r: number, t: number, arc = Math.PI * 2) => g(`to${r2(r)},${r2(t)},${r2(arc)}`, () => new THREE.TorusGeometry(r, t, 8, 24, arc));
const cone = (r: number, h: number, seg = 12) => g(`co${r2(r)},${r2(h)},${seg}`, () => new THREE.ConeGeometry(r, h, seg));

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D) {
  const me = new THREE.Mesh(geo, m);
  me.position.set(x, y, z);
  me.castShadow = true;
  me.receiveShadow = true;
  parent?.add(me);
  return me;
}

// ----------------------------------------------------------------------------
// palette
// ----------------------------------------------------------------------------
const C: Record<string, number> = {
  oak: 0xb07a4a,
  oakDark: 0x80522f,
  walnut: 0x6b432a,
  birch: 0xe2c79a,
  cream: 0xf6ecd6,
  linen: 0xeee3c8,
  red: 0xd6453a,
  rose: 0xe88a96,
  pink: 0xf2b6c1,
  mustard: 0xe6b04a,
  sage: 0x8fb36e,
  leaf: 0x5f9b45,
  moss: 0x6fa15a,
  sky: 0x8cc6e3,
  teal: 0x4aaec9,
  plum: 0x7a5aa8,
  lilac: 0xb79be8,
  brass: 0xd4a650,
  iron: 0x4a4a52,
  stone: 0xa59c90,
  brick: 0xb8613e,
  white: 0xfbf7ee,
  bark: 0x6e4a2e,
  carrot: 0xf08a2c,
};
const brass = () => mat(C.brass, 0.35, { metalness: 0.6 });

// ----------------------------------------------------------------------------
// canvas textures (rugs, wallpaper preview, quilts, book spines)
// ----------------------------------------------------------------------------
const texCache = new Map<string, THREE.CanvasTexture>();
function canvasTex(key: string, draw: (c: CanvasRenderingContext2D, s: number) => void, size = 128) {
  let t = texCache.get(key);
  if (t) return t;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  draw(ctx, size);
  t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}
const patternMat = (key: string, draw: (c: CanvasRenderingContext2D, s: number) => void, rough = 0.95) => {
  const k = 'pat_' + key;
  let m = matCache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: canvasTex(key, draw), roughness: rough });
    matCache.set(k, m);
  }
  return m;
};
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

const RUG_DRAW: Record<string, (c: CanvasRenderingContext2D, s: number) => void> = {
  rug_patch: (c, s) => {
    const cols = ['#e7a07a', '#f3d9a6', '#a9c98c', '#e88a96', '#8cc6e3', '#f6ecd6'];
    const n = 4;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      c.fillStyle = cols[(i * 3 + j * 5) % cols.length];
      c.fillRect((i * s) / n, (j * s) / n, s / n, s / n);
      c.strokeStyle = 'rgba(90,60,40,.35)';
      c.setLineDash([3, 3]);
      c.strokeRect((i * s) / n + 2, (j * s) / n + 2, s / n - 4, s / n - 4);
    }
  },
  rug_clover: (c, s) => {
    c.fillStyle = '#9fcb7c';
    c.fillRect(0, 0, s, s);
    c.fillStyle = '#6fa15a';
    for (let i = 0; i < 18; i++) {
      const x = ((i * 37) % 100) / 100 * s, y = ((i * 61) % 100) / 100 * s;
      for (let k = 0; k < 3; k++) {
        c.beginPath();
        c.arc(x + Math.cos(k * 2.1) * 5, y + Math.sin(k * 2.1) * 5, 5, 0, 7);
        c.fill();
      }
    }
  },
  rug_spore: (c, s) => {
    c.fillStyle = '#c9443a';
    c.fillRect(0, 0, s, s);
    c.fillStyle = '#fbf2e2';
    for (let i = 0; i < 26; i++) {
      c.beginPath();
      c.arc(((i * 47) % 113) / 113 * s, ((i * 71) % 109) / 109 * s, 4 + (i % 4) * 2.5, 0, 7);
      c.fill();
    }
  },
  rug_leaf: (c, s) => {
    c.fillStyle = '#d8964a';
    c.fillRect(0, 0, s, s);
    const cols = ['#b5562e', '#e6b04a', '#8a5a32', '#c9783a'];
    for (let i = 0; i < 22; i++) {
      c.save();
      c.translate(((i * 53) % 120) / 120 * s, ((i * 29) % 117) / 117 * s);
      c.rotate(i);
      c.fillStyle = cols[i % 4];
      c.beginPath();
      c.ellipse(0, 0, 10, 5, 0, 0, 7);
      c.fill();
      c.restore();
    }
  },
  rug_check: (c, s) => {
    const n = 8;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      c.fillStyle = (i + j) % 2 ? '#f6ecd6' : '#d6584a';
      c.fillRect((i * s) / n, (j * s) / n, s / n, s / n);
    }
  },
  rug_quartz: (c, s) => {
    const gr = c.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 1.4);
    gr.addColorStop(0, '#f1e6ff');
    gr.addColorStop(1, '#9a7bd8');
    c.fillStyle = gr;
    c.fillRect(0, 0, s, s);
    c.strokeStyle = 'rgba(255,255,255,.6)';
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      c.moveTo(s / 2, s / 2);
      c.lineTo(s / 2 + Math.cos(i * 0.785) * s, s / 2 + Math.sin(i * 0.785) * s);
      c.stroke();
    }
  },
  rug_bath: (c, s) => {
    c.fillStyle = '#bfe6f0';
    c.fillRect(0, 0, s, s);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    for (let y = 8; y < s; y += 12) {
      c.beginPath();
      for (let x = 0; x <= s; x += 4) c.lineTo(x, y + Math.sin(x / 8) * 3);
      c.stroke();
    }
  },
  rug_wave: (c, s) => {
    c.fillStyle = '#e8f4f8'; c.fillRect(0, 0, s, s);
    const cols = ['#4aaec9', '#8cc6e3', '#3f7fa8'];
    for (let y = 0; y < s; y += 14) {
      c.strokeStyle = cols[(y / 14) % 3]; c.lineWidth = 5;
      c.beginPath(); for (let x = 0; x <= s; x += 4) c.lineTo(x, y + 7 + Math.sin(x / 10 + y) * 4); c.stroke();
    }
  },
  rug_snowflake: (c, s) => {
    c.fillStyle = '#b8323a'; c.fillRect(0, 0, s, s);
    c.strokeStyle = '#fbf7ee'; c.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const x = ((i * 47) % 100) / 100 * s + 12, y = ((i * 71) % 100) / 100 * s + 12;
      for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(k * 1.047) * 11, y + Math.sin(k * 1.047) * 11); c.stroke(); }
    }
    c.strokeRect(6, 6, s - 12, s - 12);
  },
  rug_abc: (c, s) => {
    const cols = ['#f2b6c1', '#bfe0f2', '#f6e7a8', '#b8e0c0'];
    const n = 4;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      c.fillStyle = cols[(i + j * 2) % 4]; c.fillRect((i * s) / n, (j * s) / n, s / n, s / n);
      c.fillStyle = '#5a3a6a'; c.font = 'bold 20px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('ABCDEFGHIJKLMNOP'[i + j * n], (i + 0.5) * (s / n), (j + 0.5) * (s / n));
    }
  },
  rug_star: (c, s) => {
    c.fillStyle = '#26306a'; c.fillRect(0, 0, s, s);
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 14; i++) pts.push([((i * 37) % 100) / 100 * s, ((i * 61) % 100) / 100 * s]);
    c.strokeStyle = 'rgba(246,231,168,.5)'; c.lineWidth = 1;
    for (let i = 1; i < 7; i++) { c.beginPath(); c.moveTo(pts[i - 1][0], pts[i - 1][1]); c.lineTo(pts[i][0], pts[i][1]); c.stroke(); }
    c.fillStyle = '#f6e7a8';
    for (const [x, y] of pts) { c.beginPath(); c.arc(x, y, 2.5, 0, 7); c.fill(); }
  },
  rug_moss: (c, s) => {
    c.fillStyle = '#3f8a5e';
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 160; i++) {
      c.fillStyle = i % 5 ? 'rgba(120,220,160,.5)' : 'rgba(200,255,210,.9)';
      c.fillRect(((i * 37) % 127) / 127 * s, ((i * 83) % 125) / 125 * s, 2, 2);
    }
  },
};

const quiltMat = (a: string, b: string) =>
  patternMat('quilt' + a + b, (c, s) => {
    const n = 6;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      c.fillStyle = (i + j) % 2 ? a : b;
      c.fillRect((i * s) / n, (j * s) / n, s / n, s / n);
    }
    c.strokeStyle = 'rgba(255,255,255,.55)';
    c.setLineDash([2, 3]);
    for (let i = 1; i < n; i++) {
      c.beginPath(); c.moveTo((i * s) / n, 0); c.lineTo((i * s) / n, s); c.stroke();
      c.beginPath(); c.moveTo(0, (i * s) / n); c.lineTo(s, (i * s) / n); c.stroke();
    }
  });
const spinesMat = () =>
  patternMat('spines', (c, s) => {
    const cols = ['#b5452e', '#3f6fa8', '#5f9b45', '#e6b04a', '#7a5aa8', '#d9895b', '#2f7f7a'];
    let x = 0;
    let i = 0;
    while (x < s) {
      const w = 7 + ((i * 7) % 6);
      const h = s * (0.7 + ((i * 13) % 30) / 100);
      c.fillStyle = cols[i % cols.length];
      c.fillRect(x, s - h, w - 1, h);
      c.fillStyle = 'rgba(255,230,160,.7)';
      c.fillRect(x + 1, s - h + 6, w - 3, 2);
      x += w;
      i++;
    }
  });

// ----------------------------------------------------------------------------
// building blocks
// ----------------------------------------------------------------------------
function legs(parent: THREE.Object3D, w: number, d: number, h: number, m: THREE.Material, r = 0.045, inset = 0.08) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(cyl(r, r * 0.8, h, 8), m, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset), parent);
}
function rug(o: THREE.Group, key: string, w: number, d: number, round = false) {
  const m = patternMat(key, RUG_DRAW[key] ?? RUG_DRAW.rug_patch);
  if (round) {
    const me = mesh(g(`rugc${w}${d}`, () => new THREE.CylinderGeometry(0.5, 0.5, 0.025, 32)), m, 0, 0.012, 0, o);
    me.scale.set(w * 0.94, 1, d * 0.94);
  } else mesh(rbox(w * 0.94, 0.025, d * 0.94, 0.012), m, 0, 0.012, 0, o);
  // soft fringe border
  const fringe = mesh(rbox(w * 0.96, 0.012, d * 0.96, 0.006), mat(C.cream, 1), 0, 0.006, 0, o);
  fringe.castShadow = false;
}
function shelfUnit(o: THREE.Group, w: number, h: number, d: number, wood: number, shelves = 3) {
  const m = mat(wood);
  mesh(rbox(0.06, h, d), m, -w / 2 + 0.03, h / 2, 0, o);
  mesh(rbox(0.06, h, d), m, w / 2 - 0.03, h / 2, 0, o);
  mesh(rbox(w, h, 0.03), mat(wood, 0.85), 0, h / 2, -d / 2 + 0.015, o);
  for (let i = 0; i <= shelves; i++) mesh(rbox(w, 0.05, d), m, 0, 0.03 + (i * (h - 0.06)) / shelves, 0, o);
}
function lampShade(o: THREE.Group, y: number, r: number, color: number, glows: THREE.MeshStandardMaterial[]) {
  const shade = glowMat(color, color, 0.0);
  glows.push(shade);
  const sh = mesh(g(`shade${r2(r)}`, () => new THREE.CylinderGeometry(r * 0.6, r, r * 1.05, 18, 1, true)), shade, 0, y, 0, o);
  sh.castShadow = false;
  (sh.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  const bulb = glowMat(0xfff2c4, 0xffd98a, 0);
  glows.push(bulb);
  mesh(sph(r * 0.32, 10), bulb, 0, y - r * 0.15, 0, o).castShadow = false;
}
function mushroomCap(o: THREE.Group, r: number, y: number, color: number, spots = true, glow?: THREE.MeshStandardMaterial) {
  const cap = mesh(dome(r, 0.5), glow ?? mat(color, 0.6), 0, y, 0, o);
  cap.scale.y = 0.72;
  mesh(cyl(r * 0.98, r * 0.98, 0.02, 20), mat(C.cream, 0.9), 0, y + 0.005, 0, o);
  if (spots) {
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, el = 0.35 + (i % 3) * 0.3;
      const sp = mesh(sph(r * 0.13, 8), mat(C.white, 0.7), Math.cos(a) * Math.cos(el) * r, y + Math.sin(el) * r * 0.72, Math.sin(a) * Math.cos(el) * r, o);
      sp.scale.y = 0.45;
      sp.lookAt(0, y - r, 0);
    }
  }
  return cap;
}
function plantLeaves(o: THREE.Group, y: number, n: number, color: number, spread = 0.25, len = 0.32) {
  for (let i = 0; i < n; i++) {
    const leaf = mesh(g(`leaf${len}`, () => {
      const geo = new THREE.SphereGeometry(len / 2, 10, 6);
      geo.scale(0.5, 0.12, 1);
      geo.translate(0, 0, len / 2);
      return geo;
    }), mat(i % 2 ? color : new THREE.Color(color).offsetHSL(0.02, 0, 0.08).getHex(), 0.7), 0, y, 0, o);
    leaf.rotation.y = (i / n) * Math.PI * 2 + (i % 3) * 0.2;
    leaf.rotation.x = -0.75 - (i % 3) * 0.22;
    leaf.scale.setScalar(0.8 + ((i * 37) % 10) / 25);
    void spread;
  }
}
function pot(o: THREE.Group, r: number, h: number, color = 0xc8693e) {
  mesh(cyl(r, r * 0.78, h, 14), mat(color, 0.85), 0, h / 2, 0, o);
  mesh(tor(r * 0.98, 0.025), mat(color, 0.8), 0, h, 0, o).rotation.x = Math.PI / 2;
  mesh(cyl(r * 0.92, r * 0.92, 0.02, 14), mat(0x5a3a24, 1), 0, h - 0.02, 0, o);
}
function candle(o: THREE.Group, x: number, y: number, z: number, h: number, glows: THREE.MeshStandardMaterial[]) {
  mesh(cyl(0.035, 0.035, h, 10), mat(C.cream, 0.6), x, y + h / 2, z, o);
  const fl = glowMat(0xffc65a, 0xffa53a, 0);
  glows.push(fl);
  const f = mesh(g('flame', () => { const geo = new THREE.SphereGeometry(0.025, 8, 6); geo.scale(1, 1.8, 1); return geo; }), fl, x, y + h + 0.03, z, o);
  f.castShadow = false;
}

// ----------------------------------------------------------------------------
// model builders by archetype
// ----------------------------------------------------------------------------
type Ctx = { o: THREE.Group; w: number; d: number; def: FurnitureDef; glows: THREE.MeshStandardMaterial[]; out: Partial<FurnitureModel> };
type Builder = (c: Ctx) => void;

function chairBase(o: THREE.Group, wood: number, cushion: number, seatH = 0.46) {
  const m = mat(wood);
  legs(o, 0.5, 0.5, seatH - 0.04, m, 0.03, 0.06);
  mesh(rbox(0.52, 0.06, 0.52, 0.02), m, 0, seatH, 0, o);
  mesh(rbox(0.46, 0.06, 0.44, 0.03), mat(cushion, 0.95), 0, seatH + 0.05, 0.02, o);
  for (const sx of [-1, 1]) mesh(cyl(0.028, 0.028, 0.5, 8), m, sx * 0.22, seatH + 0.25, -0.23, o);
  mesh(rbox(0.5, 0.18, 0.04, 0.02), m, 0, seatH + 0.42, -0.23, o);
}
function bedBase(c: Ctx, frame: number, quilt: THREE.Material, head: (o: THREE.Group) => void) {
  const { o, w, d } = c;
  const m = mat(frame);
  mesh(rbox(w * 0.9, 0.24, d * 0.94, 0.05), m, 0, 0.2, 0, o);
  mesh(rbox(w * 0.84, 0.18, d * 0.86, 0.08), mat(C.white, 0.95), 0, 0.38, 0.02, o);
  mesh(rbox(w * 0.88, 0.06, d * 0.62, 0.03), quilt, 0, 0.48, d * 0.15, o);
  for (const sx of [-0.2, 0.2]) {
    const p = mesh(sph(0.22, 14), mat(C.cream, 0.95), sx * w, 0.52, -d * 0.36, o);
    p.scale.set(1.1, 0.42, 0.7);
  }
  head(o);
  c.out.seat = { y: 0.55, z: 0, lie: true };
}

const B: Record<string, Builder> = {
  // ---------------------------------------------------------------- cottage
  chair: ({ o, out }) => { chairBase(o, C.oak, C.rose); out.seat = { y: 0.52, z: 0.02 }; },
  rocking_chair: ({ o, out }) => {
    const m = mat(C.walnut);
    for (const sx of [-1, 1]) {
      const rk = mesh(tor(0.55, 0.025, Math.PI * 0.42), m, sx * 0.24, 0.6, 0, o);
      rk.rotation.set(0, Math.PI / 2, -Math.PI * 0.71);
    }
    const seat = new THREE.Group();
    o.add(seat);
    chairBase(seat, C.walnut, C.mustard, 0.44);
    seat.position.y = 0.02;
    out.seat = { y: 0.52, z: 0.02 };
    out.animate = (t) => (seat.rotation.x = Math.sin(t * 1.6) * 0.035);
  },
  bed_quilt: (c) =>
    bedBase(c, C.oak, quiltMat(hex(C.rose), hex(C.cream)), (o) => {
      mesh(rbox(c.w * 0.92, 0.9, 0.08, 0.04), mat(C.oak), 0, 0.5, -c.d / 2 + 0.06, o);
      mesh(g('hbArch', () => new THREE.CylinderGeometry(0.5, 0.5, 0.08, 24, 1, false, -Math.PI / 2, Math.PI)), mat(C.oak), 0, 0.95, -c.d / 2 + 0.06, o).rotation.x = Math.PI / 2;
    }),
  spinning_wheel: ({ o }) => {
    const m = mat(C.oak);
    mesh(rbox(0.7, 0.06, 0.22, 0.02), m, 0, 0.32, 0, o);
    legs(o, 0.6, 0.18, 0.3, m, 0.025, 0.04);
    const wheel = mesh(tor(0.3, 0.025), m, -0.08, 0.72, 0, o);
    for (let i = 0; i < 8; i++) {
      const sp = mesh(cyl(0.01, 0.01, 0.58, 6), m, -0.08, 0.72, 0, o);
      sp.rotation.z = (i / 8) * Math.PI;
    }
    void wheel;
    mesh(cyl(0.02, 0.02, 0.5, 6), m, 0.26, 0.6, 0, o).rotation.z = -0.2;
    mesh(sph(0.07, 10), mat(C.cream, 1), 0.3, 0.86, 0, o);
  },
  table_rect: ({ o, w, d }) => {
    const m = mat(C.oak);
    mesh(rbox(w * 0.92, 0.07, d * 0.78, 0.03), m, 0, 0.7, 0, o);
    legs(o, w * 0.86, d * 0.7, 0.68, m, 0.04, 0.07);
    mesh(rbox(w * 0.6, 0.012, d * 0.5, 0.005), mat(C.white, 1), 0, 0.74, 0, o);
  },
  rug_patch: ({ o, w, d }) => rug(o, 'rug_patch', w, d),
  dresser: ({ o, w, d }) => {
    const m = mat(C.birch);
    mesh(rbox(w * 0.88, 0.8, d * 0.62, 0.04), m, 0, 0.44, -0.12, o);
    legs(o, w * 0.82, d * 0.5, 0.06, mat(C.oakDark), 0.03);
    for (let i = 0; i < 3; i++) {
      mesh(rbox(w * 0.8, 0.2, 0.03, 0.02), mat(0xd9b98a), 0, 0.2 + i * 0.25, d * 0.2, o);
      for (const sx of [-0.25, 0.25]) mesh(sph(0.025, 8), brass(), sx * w, 0.2 + i * 0.25, d * 0.22, o);
    }
  },
  table_lamp: ({ o, glows, out }) => {
    mesh(cyl(0.08, 0.1, 0.06, 14), mat(C.sage, 0.6), 0, 0.03, 0, o);
    mesh(sph(0.09, 14), mat(C.sage, 0.5), 0, 0.14, 0, o).scale.y = 1.2;
    mesh(cyl(0.012, 0.012, 0.16, 6), brass(), 0, 0.3, 0, o);
    lampShade(o, 0.42, 0.15, 0xfbe3c2, glows);
    out.lightPos = new THREE.Vector3(0, 0.42, 0);
  },
  // ---------------------------------------------------------------- garden
  plant_fern: ({ o }) => {
    pot(o, 0.17, 0.26);
    plantLeaves(o, 0.26, 11, C.leaf, 0.3, 0.42);
  },
  lamp_sunflower: ({ o, glows, out }) => {
    mesh(cyl(0.14, 0.16, 0.05, 14), mat(C.leaf, 0.7), 0, 0.025, 0, o);
    mesh(cyl(0.02, 0.025, 1.2, 8), mat(C.leaf, 0.7), 0, 0.62, 0, o);
    for (const s of [-1, 1]) { const lf = mesh(sph(0.12, 10), mat(C.leaf, 0.7), s * 0.1, 0.55, 0, o); lf.scale.set(1, 0.2, 0.5); lf.rotation.z = s * 0.5; }
    const head = new THREE.Group();
    head.position.set(0, 1.28, 0.04);
    head.rotation.x = 0.35;
    o.add(head);
    for (let i = 0; i < 14; i++) {
      const p = mesh(g('petal', () => { const geo = new THREE.SphereGeometry(0.07, 8, 6); geo.scale(0.5, 1.4, 0.15); geo.translate(0, 0.12, 0); return geo; }), mat(C.mustard, 0.6), 0, 0, 0, head);
      p.rotation.z = (i / 14) * Math.PI * 2;
    }
    const center = glowMat(0x8a5a20, 0xffc05a, 0);
    glows.push(center);
    mesh(cyl(0.1, 0.1, 0.05, 18), center, 0, 0, 0.01, head).rotation.x = Math.PI / 2;
    out.lightPos = new THREE.Vector3(0, 1.3, 0.1);
  },
  watering_can: ({ o }) => {
    const m = mat(C.teal, 0.45, { metalness: 0.3 });
    mesh(cyl(0.09, 0.1, 0.17, 14), m, 0, 0.09, 0, o);
    const sp = mesh(cyl(0.015, 0.02, 0.2, 8), m, 0.12, 0.15, 0, o);
    sp.rotation.z = -0.9;
    mesh(tor(0.06, 0.012, Math.PI), m, -0.02, 0.18, 0, o).rotation.y = Math.PI / 2;
    for (let i = 0; i < 3; i++) mesh(sph(0.03, 8), mat([C.rose, C.mustard, C.lilac][i], 0.6), -0.03 + i * 0.03, 0.24 + (i % 2) * 0.03, 0.01 * i, o);
  },
  bench: ({ o, w, out }) => {
    const m = mat(C.sage, 0.6);
    for (const sx of [-1, 1]) {
      mesh(rbox(0.06, 0.44, 0.4, 0.02), mat(C.iron, 0.5), sx * (w / 2 - 0.15), 0.22, 0, o);
      mesh(rbox(0.06, 0.32, 0.06, 0.02), mat(C.iron, 0.5), sx * (w / 2 - 0.15), 0.6, -0.17, o);
    }
    for (let i = 0; i < 3; i++) mesh(rbox(w * 0.88, 0.04, 0.12, 0.015), m, 0, 0.45, -0.13 + i * 0.13, o);
    for (let i = 0; i < 2; i++) mesh(rbox(w * 0.88, 0.1, 0.03, 0.015), m, 0, 0.64 + i * 0.13, -0.2, o);
    out.seat = { y: 0.5, z: 0 };
  },
  shelf_flowers: ({ o, w, d }) => {
    shelfUnit(o, w * 0.9, 0.95, d * 0.4, C.birch, 2);
    o.children.forEach((ch) => (ch.position.z -= 0.25));
    for (let i = 0; i < 3; i++) {
      const pg = new THREE.Group();
      pg.position.set(-0.55 + i * 0.55, 0.06, -0.25);
      pg.scale.setScalar(0.5);
      pot(pg, 0.16, 0.22, [0xc8693e, 0xe6b04a, 0x8cc6e3][i]);
      for (let k = 0; k < 5; k++) mesh(sph(0.07, 8), mat([C.rose, C.mustard, C.lilac, C.red, C.white][(k + i) % 5], 0.6), Math.cos(k * 1.3) * 0.08, 0.34 + (k % 2) * 0.06, Math.sin(k * 1.3) * 0.08, pg);
      o.add(pg);
    }
  },
  trellis: ({ o }) => {
    const m = mat(C.white, 0.8);
    for (const sx of [-1, 1]) mesh(rbox(0.05, 1.5, 0.05, 0.015), m, sx * 0.36, 0.75, -0.3, o);
    for (let i = 0; i < 5; i++) mesh(rbox(0.72, 0.03, 0.03, 0.01), m, 0, 0.3 + i * 0.28, -0.3, o);
    mesh(tor(0.38, 0.03, Math.PI), m, 0, 1.5, -0.3, o);
    pot(o, 0.18, 0.2, 0xb8613e);
    o.children[o.children.length - 3].position.z = 0;
    for (let i = 0; i < 16; i++) {
      const x = Math.sin(i * 1.7) * 0.32, y = 0.3 + i * 0.08;
      mesh(sph(0.05, 8), mat(i % 3 ? C.leaf : C.rose, 0.7), x, y, -0.27, o);
    }
  },
  herb_pots: ({ o }) => {
    for (let i = 0; i < 3; i++) {
      const pg = new THREE.Group();
      pg.position.set(-0.22 + i * 0.22, 0, 0);
      pg.scale.setScalar(0.5);
      pot(pg, 0.17, 0.24, [0xc8693e, 0xd9b98a, 0xb8613e][i]);
      plantLeaves(pg, 0.24, 7, [C.leaf, C.sage, C.moss][i], 0.2, 0.3);
      o.add(pg);
    }
  },
  rug_clover: ({ o, w, d }) => rug(o, 'rug_clover', w, d, true),
  // ---------------------------------------------------------------- mushroom
  toadstool: ({ o, out }) => {
    mesh(cyl(0.12, 0.16, 0.38, 14), mat(C.cream, 0.8), 0, 0.19, 0, o);
    mushroomCap(o, 0.28, 0.38, C.red);
    out.seat = { y: 0.55, z: 0 };
  },
  lamp_mushroom: ({ o, glows, out }) => {
    mesh(cyl(0.07, 0.11, 0.9, 12), mat(C.cream, 0.8), 0, 0.45, 0, o);
    const cg = glowMat(C.red, C.red, 0, 0.55);
    glows.push(cg);
    mushroomCap(o, 0.34, 0.9, C.red, true, cg);
    out.lightPos = new THREE.Vector3(0, 0.85, 0);
  },
  rug_spore: ({ o, w, d }) => rug(o, 'rug_spore', w, d, true),
  table_mushroom: ({ o }) => {
    mesh(cyl(0.16, 0.24, 0.64, 16), mat(C.cream, 0.8), 0, 0.32, 0, o);
    const cap = mesh(cyl(0.82, 0.86, 0.1, 28), mat(C.red, 0.6), 0, 0.66, 0, o);
    void cap;
    for (let i = 0; i < 9; i++) mesh(cyl(0.06, 0.06, 0.012, 10), mat(C.white, 0.7), Math.cos(i * 2.3) * 0.58, 0.715, Math.sin(i * 2.3) * 0.58, o);
  },
  bed_mushroom: (c) =>
    bedBase(c, 0xf3e1c3, quiltMat('#d6453a', '#f6ecd6'), (o) => {
      const hg = new THREE.Group();
      hg.position.set(0, 0, -c.d / 2 + 0.1);
      o.add(hg);
      mesh(cyl(0.12, 0.14, 0.9, 12), mat(C.cream, 0.8), 0, 0.45, 0, hg);
      mushroomCap(hg, 0.7, 0.9, C.red);
    }),
  pouf: ({ o, out }) => {
    const p = mesh(sph(0.3, 18), mat(C.linen, 0.95), 0, 0.24, 0, o);
    p.scale.y = 0.72;
    for (let i = 0; i < 6; i++) mesh(sph(0.04, 8), mat(0xe8cfa6, 0.9), Math.cos(i) * 0.2, 0.34 + (i % 2) * 0.04, Math.sin(i) * 0.2, o);
    out.seat = { y: 0.42, z: 0 };
  },
  shelf_mushroom: ({ o, w }) => {
    mesh(rbox(0.1, 0.92, 0.1, 0.03), mat(C.cream, 0.8), 0, 0.46, -0.2, o);
    for (let i = 0; i < 3; i++) {
      const s = mesh(dome(0.32 + i * 0.05, 0.5), mat([C.red, C.mustard, 0xc9783a][i], 0.6), (i - 1) * 0.3, 0.3 + i * 0.3, -0.18, o);
      s.scale.set(w * 0.7, 0.35, 0.8);
    }
  },
  mini_mushroom: ({ o, glows, out }) => {
    mesh(cyl(0.035, 0.05, 0.14, 10), mat(C.cream, 0.8), 0, 0.07, 0, o);
    const cg = glowMat(C.teal, 0x5ff0c0, 0, 0.7);
    glows.push(cg);
    mushroomCap(o, 0.12, 0.14, C.teal, true, cg);
    mesh(cyl(0.025, 0.035, 0.08, 8), mat(C.cream, 0.8), 0.1, 0.04, 0.04, o);
    const s2 = mushroomCap(o, 0.06, 0.08, C.teal, false, cg);
    s2.position.x = 0.1;
    s2.position.z = 0.04;
    out.lightPos = new THREE.Vector3(0, 0.2, 0);
  },
  // ---------------------------------------------------------------- woodland
  sofa_log: ({ o, w, out }) => {
    const bark = mat(C.bark, 0.95);
    const base = mesh(cyl(0.26, 0.26, w * 0.92, 18), bark, 0, 0.26, 0.04, o);
    base.rotation.z = Math.PI / 2;
    for (const sx of [-1, 1]) mesh(cyl(0.25, 0.25, 0.02, 18), mat(C.birch, 0.9), sx * w * 0.46, 0.26, 0.04, o).rotation.z = Math.PI / 2;
    const back = mesh(cyl(0.2, 0.2, w * 0.92, 18), bark, 0, 0.62, -0.26, o);
    back.rotation.z = Math.PI / 2;
    for (let i = 0; i < 3; i++) mesh(rbox(w * 0.27, 0.12, 0.42, 0.06), mat(C.sage, 0.95), (i - 1) * w * 0.3, 0.55, 0.06, o);
    for (const sx of [-1, 1]) mesh(sph(0.12, 10), mat(C.moss, 0.95), sx * w * 0.38, 0.8, -0.24, o).scale.y = 0.5;
    out.seat = { y: 0.6, z: 0.05 };
  },
  clock_acorn: ({ o }) => {
    mesh(rbox(0.36, 1.2, 0.26, 0.06), mat(C.oak), 0, 0.6, -0.15, o);
    const cap = mesh(dome(0.3, 0.5), mat(C.oakDark, 0.95), 0, 1.25, -0.15, o);
    cap.scale.y = 0.6;
    mesh(cyl(0.025, 0.025, 0.12, 6), mat(C.bark), 0, 1.48, -0.15, o);
    mesh(cyl(0.15, 0.15, 0.02, 24), mat(C.cream, 0.6), 0, 1.0, -0.01, o).rotation.x = Math.PI / 2;
    const h1 = mesh(rbox(0.012, 0.1, 0.01, 0.004), mat(C.iron), 0, 1.04, 0.0, o); void h1;
    mesh(rbox(0.012, 0.07, 0.01, 0.004), mat(C.iron), 0.03, 1.0, 0.0, o).rotation.z = -1.2;
    mesh(cyl(0.06, 0.06, 0.02, 16), brass(), 0, 0.4, -0.01, o).rotation.x = Math.PI / 2;
  },
  shelf_pinecone: ({ o, w, d }) => {
    shelfUnit(o, w * 0.9, 0.95, d * 0.45, C.walnut, 2);
    for (let i = 0; i < 4; i++) {
      const pc = mesh(cone(0.07, 0.16, 8), mat(0x8a5a32, 0.9), -0.6 + i * 0.4, 0.53, 0, o);
      pc.rotation.x = Math.PI;
      pc.position.y = 0.6;
    }
  },
  stump: ({ o }) => {
    mesh(cyl(0.4, 0.46, 0.52, 18), mat(C.bark, 0.95), 0, 0.26, 0, o);
    mesh(cyl(0.4, 0.4, 0.03, 18), patternMat('rings', (c, s) => {
      c.fillStyle = '#e2c79a'; c.fillRect(0, 0, s, s);
      c.strokeStyle = 'rgba(140,90,50,.45)';
      for (let r = 6; r < s / 2; r += 7) { c.beginPath(); c.arc(s / 2, s / 2, r, 0, 7); c.stroke(); }
    }, 0.8), 0, 0.53, 0, o);
    for (let i = 0; i < 3; i++) mesh(sph(0.08, 8), mat(C.moss, 0.95), Math.cos(i * 2) * 0.42, 0.06, Math.sin(i * 2) * 0.42, o).scale.y = 0.5;
  },
  rug_leaf: ({ o, w, d }) => rug(o, 'rug_leaf', w, d, true),
  lamp_branch: ({ o, glows, out }) => {
    mesh(cyl(0.15, 0.18, 0.06, 12), mat(C.bark, 0.95), 0, 0.03, 0, o);
    const tr = mesh(cyl(0.03, 0.045, 1.25, 8), mat(C.bark, 0.95), 0, 0.65, 0, o);
    tr.rotation.z = 0.06;
    for (let i = 0; i < 3; i++) {
      const br = mesh(cyl(0.015, 0.02, 0.35, 6), mat(C.bark, 0.95), Math.cos(i * 2.1) * 0.1, 1.15 + i * 0.05, Math.sin(i * 2.1) * 0.1, o);
      br.rotation.set(Math.sin(i * 2.1) * 0.8, 0, -Math.cos(i * 2.1) * 0.8);
      const gm = glowMat(0xffe7a8, 0xffc75a, 0);
      glows.push(gm);
      mesh(sph(0.06, 10), gm, Math.cos(i * 2.1) * 0.22, 1.28 + i * 0.05, Math.sin(i * 2.1) * 0.22, o).castShadow = false;
    }
    out.lightPos = new THREE.Vector3(0, 1.3, 0);
  },
  owl: ({ o }) => {
    const b = mesh(sph(0.1, 14), mat(0x9a6a40, 0.8), 0, 0.12, 0, o);
    b.scale.set(1, 1.25, 0.9);
    mesh(sph(0.075, 12), mat(0x9a6a40, 0.8), 0, 0.25, 0, o);
    for (const sx of [-1, 1]) {
      mesh(sph(0.03, 10), mat(C.cream, 0.5), sx * 0.032, 0.26, 0.06, o);
      mesh(sph(0.015, 8), mat(0x222222, 0.3), sx * 0.032, 0.26, 0.085, o);
      mesh(cone(0.02, 0.05, 6), mat(0x9a6a40, 0.8), sx * 0.05, 0.33, 0, o);
    }
    mesh(cone(0.012, 0.03, 6), mat(C.mustard, 0.6), 0, 0.235, 0.08, o).rotation.x = Math.PI;
  },
  wardrobe: ({ o, w, d }) => {
    mesh(rbox(w * 0.86, 1.75, d * 0.6, 0.05), mat(C.bark, 0.95), 0, 0.9, -0.15, o);
    mesh(rbox(w * 0.92, 0.1, d * 0.66, 0.04), mat(C.walnut), 0, 1.82, -0.15, o);
    for (const sx of [-1, 1]) {
      mesh(rbox(w * 0.4, 1.5, 0.03, 0.02), mat(C.oak), sx * w * 0.21, 0.92, d * 0.16, o);
      mesh(sph(0.03, 8), brass(), sx * 0.08, 0.95, d * 0.18, o);
    }
    for (let i = 0; i < 4; i++) mesh(sph(0.07, 8), mat(C.leaf, 0.8), -0.7 + i * 0.45, 1.9, -0.1, o).scale.y = 0.4;
  },
  // ---------------------------------------------------------------- bakery
  oven: ({ o, w, d, glows, out }) => {
    const br = patternMat('brick', (c, s) => {
      c.fillStyle = '#e8d5bf'; c.fillRect(0, 0, s, s);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 5; x++) {
        c.fillStyle = ['#b8613e', '#c46e48', '#a9573a'][(x + y) % 3];
        c.fillRect(((x + (y % 2) * 0.5) * s) / 5 - 2, (y * s) / 8 + 1, s / 5 - 3, s / 8 - 2);
      }
    });
    const body = mesh(rbox(w * 0.9, 1.1, d * 0.8, 0.1), br, 0, 0.55, -0.05, o);
    void body;
    const top = mesh(dome(0.7, 0.5), br, 0, 1.1, -0.05, o);
    top.scale.set(w * 0.62, 0.55, d * 0.55);
    mesh(cyl(0.1, 0.12, 0.6, 10), br, 0.45, 1.6, -0.2, o);
    const fire = glowMat(0xff8a3a, 0xff6a1a, 0.0);
    glows.push(fire);
    const mouth = mesh(g('ovenMouth', () => new THREE.CircleGeometry(0.28, 20, 0, Math.PI)), fire, 0, 0.5, d * 0.36, o);
    mouth.castShadow = false;
    mesh(tor(0.3, 0.04, Math.PI), mat(C.stone, 0.9), 0, 0.5, d * 0.36, o);
    for (let i = 0; i < 2; i++) mesh(cyl(0.1, 0.1, 0.06, 12), mat(0xd99a4e, 0.7), -0.15 + i * 0.3, 1.13, d * 0.3, o);
    out.lightPos = new THREE.Vector3(0, 0.6, d * 0.45);
  },
  sacks: ({ o }) => {
    for (let i = 0; i < 2; i++) {
      const s = mesh(sph(0.2, 14), mat(C.linen, 1), -0.12 + i * 0.25, 0.2, i * 0.05, o);
      s.scale.set(0.95, 1.2, 0.85);
      mesh(cyl(0.06, 0.1, 0.1, 10), mat(C.linen, 1), -0.12 + i * 0.25, 0.44, i * 0.05, o);
      mesh(tor(0.065, 0.012), mat(0x8a5a32, 0.8), -0.12 + i * 0.25, 0.42, i * 0.05, o).rotation.x = Math.PI / 2;
    }
    mesh(sph(0.15, 12), mat(C.linen, 1), 0.02, 0.48, -0.06, o).scale.set(1.3, 0.6, 0.9);
  },
  pie_stand: ({ o }) => {
    mesh(cyl(0.03, 0.06, 0.1, 10), mat(C.white, 0.4), 0, 0.05, 0, o);
    mesh(cyl(0.15, 0.15, 0.015, 20), mat(C.white, 0.4), 0, 0.1, 0, o);
    mesh(cyl(0.13, 0.12, 0.05, 20), mat(0xd99a4e, 0.7), 0, 0.135, 0, o);
    for (let i = 0; i < 6; i++) mesh(rbox(0.2, 0.012, 0.02, 0.005), mat(0xe8b46a, 0.7), 0, 0.165, 0, o).rotation.y = (i / 6) * Math.PI;
  },
  table_baker: ({ o, w, d }) => {
    const m = mat(C.birch);
    mesh(rbox(w * 0.92, 0.08, d * 0.75, 0.02), m, 0, 0.8, 0, o);
    legs(o, w * 0.86, d * 0.66, 0.78, mat(C.oak), 0.045);
    mesh(rbox(w * 0.84, 0.04, d * 0.6, 0.02), mat(C.oak), 0, 0.22, 0, o);
    for (let i = 0; i < 3; i++) mesh(cyl(0.09, 0.09, 0.08, 12), mat(0xd99a4e, 0.7), -0.5 + i * 0.5, 0.28, 0, o);
  },
  bread_basket: ({ o }) => {
    mesh(cyl(0.16, 0.12, 0.1, 16), mat(0xc9a06a, 0.95), 0, 0.05, 0, o);
    for (let i = 0; i < 3; i++) {
      const b = mesh(sph(0.08, 12), mat(0xd99a4e, 0.7), -0.06 + i * 0.06, 0.12, (i - 1) * 0.04, o);
      b.scale.set(1.5, 0.7, 0.8);
      b.rotation.y = i;
    }
  },
  cake_display: ({ o }) => {
    mesh(rbox(0.6, 0.7, 0.5, 0.03), mat(C.birch), 0, 0.35, 0, o);
    mesh(cyl(0.16, 0.16, 0.18, 20), mat(C.pink, 0.6), 0, 0.8, 0, o);
    mesh(cyl(0.11, 0.11, 0.12, 20), mat(C.cream, 0.6), 0, 0.95, 0, o);
    mesh(sph(0.03, 8), mat(C.red, 0.5), 0, 1.03, 0, o);
    const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, roughness: 0.05 });
    mesh(dome(0.25, 0.5), glass, 0, 0.7, 0, o).castShadow = false;
  },
  rolling_pin: ({ o }) => {
    mesh(rbox(0.34, 0.03, 0.22, 0.01), mat(C.birch), 0, 0.015, 0, o);
    const rp = mesh(cyl(0.035, 0.035, 0.24, 12), mat(0xe2c79a), 0, 0.065, 0, o);
    rp.rotation.z = Math.PI / 2;
    for (const sx of [-1, 1]) mesh(cyl(0.015, 0.015, 0.07, 8), mat(C.oak), sx * 0.15, 0.065, 0, o).rotation.z = Math.PI / 2;
  },
  rug_check: ({ o, w, d }) => rug(o, 'rug_check', w, d),
  // ---------------------------------------------------------------- crystal
  table_geode: ({ o, glows }) => {
    const gm = glowMat(0xb79be8, 0x9a6af0, 0);
    glows.push(gm);
    mesh(cyl(0.2, 0.3, 0.66, 7), mat(0x8a7aa0, 0.6), 0, 0.33, 0, o);
    mesh(cyl(0.8, 0.82, 0.08, 9), mat(0x6a5a80, 0.4), 0, 0.68, 0, o);
    mesh(cyl(0.66, 0.66, 0.02, 9), gm, 0, 0.725, 0, o);
  },
  lamp_crystal: ({ o, glows, out }) => {
    mesh(cyl(0.14, 0.18, 0.1, 7), mat(0x6a5a80, 0.5), 0, 0.05, 0, o);
    const gm = glowMat(0xd7c4ff, 0xa77cf0, 0);
    glows.push(gm);
    const cr = mesh(g('crystalPt', () => new THREE.OctahedronGeometry(0.2, 0)), gm, 0, 0.6, 0, o);
    cr.scale.set(0.7, 2.2, 0.7);
    for (let i = 0; i < 3; i++) {
      const s = mesh(g('crystalPt', () => new THREE.OctahedronGeometry(0.2, 0)), gm, Math.cos(i * 2.1) * 0.12, 0.25, Math.sin(i * 2.1) * 0.12, o);
      s.scale.set(0.35, 1, 0.35);
      s.rotation.z = Math.cos(i * 2.1) * 0.5;
    }
    out.lightPos = new THREE.Vector3(0, 0.7, 0);
    out.animate = (t, on) => (cr.rotation.y = on ? t * 0.6 : 0);
  },
  crystal_cluster: ({ o }) => {
    mesh(sph(0.3, 10), mat(0x7a6a70, 0.9), 0, 0.05, 0, o).scale.y = 0.35;
    for (let i = 0; i < 6; i++) {
      const s = mesh(g('crystalPt', () => new THREE.OctahedronGeometry(0.2, 0)), mat(i % 2 ? 0xb79be8 : 0x9a6ad8, 0.15, { metalness: 0.1, emissive: 0x2a1450 }), Math.cos(i) * 0.12, 0.25, Math.sin(i) * 0.12, o);
      s.scale.set(0.4, 1.4 + (i % 3) * 0.4, 0.4);
      s.rotation.set(Math.sin(i) * 0.4, i, Math.cos(i) * 0.4);
    }
  },
  throne: ({ o, out }) => {
    const m = mat(0x9a7bd8, 0.25, { metalness: 0.2, emissive: 0x24104a });
    mesh(rbox(0.66, 0.46, 0.6, 0.05), m, 0, 0.23, 0, o);
    mesh(rbox(0.56, 0.08, 0.5, 0.04), mat(C.plum, 0.9), 0, 0.5, 0.02, o);
    mesh(rbox(0.66, 1.0, 0.12, 0.05), m, 0, 0.9, -0.26, o);
    for (let i = 0; i < 3; i++) {
      const c = mesh(g('crystalPt', () => new THREE.OctahedronGeometry(0.2, 0)), m, (i - 1) * 0.22, 1.5 + (i === 1 ? 0.12 : 0), -0.26, o);
      c.scale.set(0.4, 1.2, 0.4);
    }
    out.seat = { y: 0.6, z: 0.02 };
  },
  orb: ({ o, glows, out }) => {
    mesh(cyl(0.06, 0.08, 0.05, 10), brass(), 0, 0.025, 0, o);
    const gm = glowMat(0xe8f0ff, 0x9ab8ff, 0);
    glows.push(gm);
    const orb = mesh(sph(0.09, 16), gm, 0, 0.14, 0, o);
    orb.castShadow = false;
    out.lightPos = new THREE.Vector3(0, 0.16, 0);
    out.animate = (t, on) => (orb.position.y = 0.14 + (on ? Math.sin(t * 2) * 0.012 : 0));
  },
  rug_quartz: ({ o, w, d }) => rug(o, 'rug_quartz', w, d, true),
  // ---------------------------------------------------------------- library
  bookcase: ({ o, w, d }) => {
    shelfUnit(o, w * 0.9, 1.9, d * 0.5, C.walnut, 4);
    o.children.forEach((ch) => (ch.position.z -= 0.22));
    for (let i = 0; i < 4; i++) {
      const bk = mesh(rbox(w * 0.82, 0.34, d * 0.4, 0.01), spinesMat(), 0, 0.22 + i * 0.46, -0.22, o);
      bk.scale.x = 0.95 - (i % 2) * 0.12;
    }
  },
  armchair: ({ o, out }) => {
    const m = mat(C.plum, 0.95);
    mesh(rbox(0.8, 0.36, 0.76, 0.12), m, 0, 0.26, 0, o);
    mesh(rbox(0.66, 0.14, 0.62, 0.07), mat(C.lilac, 0.95), 0, 0.5, 0.06, o);
    mesh(rbox(0.8, 0.62, 0.2, 0.1), m, 0, 0.7, -0.3, o);
    for (const sx of [-1, 1]) mesh(rbox(0.14, 0.32, 0.72, 0.07), m, sx * 0.36, 0.56, 0, o);
    legs(o, 0.7, 0.66, 0.08, mat(C.walnut), 0.03);
    out.seat = { y: 0.58, z: 0.06 };
  },
  desk: ({ o, w, d }) => {
    const m = mat(C.walnut);
    mesh(rbox(w * 0.9, 0.06, d * 0.7, 0.02), m, 0, 0.75, 0, o);
    for (const sx of [-1, 1]) mesh(rbox(0.36, 0.7, d * 0.62, 0.03), m, sx * w * 0.3, 0.37, 0, o);
    for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) mesh(sph(0.022, 8), brass(), sx * w * 0.3, 0.2 + i * 0.3, d * 0.32, o);
    mesh(rbox(0.3, 0.01, 0.2, 0.004), mat(C.cream, 1), -0.25, 0.785, 0.05, o).rotation.y = 0.2;
    mesh(cyl(0.004, 0.004, 0.2, 4), mat(C.white, 0.5), 0.1, 0.8, 0, o).rotation.z = 1.2;
  },
  globe: ({ o }) => {
    legs(o, 0.4, 0.4, 0.45, mat(C.walnut), 0.025, 0.06);
    mesh(tor(0.22, 0.02), mat(C.walnut), 0, 0.48, 0, o).rotation.x = Math.PI / 2;
    const gl = mesh(sph(0.22, 24), patternMat('globe', (c, s) => {
      c.fillStyle = '#7ec0dc'; c.fillRect(0, 0, s, s);
      c.fillStyle = '#9fcb7c';
      for (let i = 0; i < 9; i++) { c.beginPath(); c.ellipse(((i * 41) % 120) / 120 * s, ((i * 23) % 100) / 100 * s * 0.8 + 10, 14 + (i % 3) * 8, 8 + (i % 2) * 6, i, 0, 7); c.fill(); }
    }, 0.5), 0, 0.72, 0, o);
    gl.rotation.z = 0.4;
    mesh(tor(0.25, 0.012, Math.PI), brass(), 0, 0.72, 0, o).rotation.z = 0.4 + Math.PI / 2;
  },
  candles: ({ o, glows, out }) => {
    mesh(cyl(0.12, 0.13, 0.02, 14), brass(), 0, 0.01, 0, o);
    candle(o, -0.05, 0.02, 0, 0.16, glows);
    candle(o, 0.05, 0.02, 0.03, 0.11, glows);
    candle(o, 0.02, 0.02, -0.06, 0.07, glows);
    out.lightPos = new THREE.Vector3(0, 0.22, 0);
  },
  books: ({ o }) => {
    const cols = [0xb5452e, 0x3f6fa8, 0x5f9b45, 0xe6b04a];
    for (let i = 0; i < 4; i++) {
      const b = mesh(rbox(0.26 - i * 0.02, 0.05, 0.19, 0.01), mat(cols[i], 0.8), 0, 0.025 + i * 0.052, 0, o);
      b.rotation.y = (i % 2 ? 1 : -1) * 0.15 * i;
    }
  },
  // ---------------------------------------------------------------- craft
  workbench: ({ o, w, d }) => {
    const m = mat(C.oak);
    mesh(rbox(w * 0.94, 0.1, d * 0.7, 0.02), mat(C.birch), 0, 0.82, 0, o);
    legs(o, w * 0.88, d * 0.6, 0.8, m, 0.05);
    mesh(rbox(w * 0.84, 0.04, d * 0.56, 0.02), m, 0, 0.24, 0, o);
    mesh(rbox(w * 0.92, 0.5, 0.04, 0.02), patternMat('pegboard', (c, s) => {
      c.fillStyle = '#c9a06a'; c.fillRect(0, 0, s, s);
      c.fillStyle = '#8a5a32';
      for (let y = 6; y < s; y += 12) for (let x = 6; x < s; x += 12) { c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill(); }
    }), 0, 1.15, -d * 0.33, o);
    mesh(rbox(0.04, 0.24, 0.02, 0.01), mat(C.iron), -0.5, 1.15, -d * 0.3, o);
    mesh(rbox(0.16, 0.05, 0.03, 0.01), mat(C.iron), -0.5, 1.26, -d * 0.3, o);
    mesh(cyl(0.012, 0.012, 0.22, 6), mat(C.oakDark), 0.3, 1.12, -d * 0.3, o);
  },
  yarn: ({ o }) => {
    mesh(cyl(0.17, 0.13, 0.13, 16), mat(0xc9a06a, 0.95), 0, 0.065, 0, o);
    for (let i = 0; i < 3; i++) mesh(sph(0.075, 12), mat([C.rose, C.teal, C.mustard][i], 0.95), Math.cos(i * 2.1) * 0.07, 0.15, Math.sin(i * 2.1) * 0.07, o);
    const n = mesh(cyl(0.006, 0.006, 0.26, 4), mat(C.white, 0.4), 0.04, 0.22, 0, o);
    n.rotation.z = 0.5;
  },
  easel: ({ o }) => {
    const m = mat(C.oak);
    for (const sx of [-1, 1]) {
      const l = mesh(cyl(0.022, 0.022, 1.5, 6), m, sx * 0.25, 0.72, 0.05, o);
      l.rotation.z = sx * 0.12;
      l.rotation.x = -0.12;
    }
    const back = mesh(cyl(0.022, 0.022, 1.4, 6), m, 0, 0.68, -0.25, o);
    back.rotation.x = 0.3;
    mesh(rbox(0.6, 0.04, 0.06, 0.01), m, 0, 0.62, 0.12, o);
    mesh(rbox(0.56, 0.46, 0.03, 0.01), patternMat('painting', (c, s) => {
      const gr = c.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, '#f7c58a'); gr.addColorStop(1, '#8cc6e3');
      c.fillStyle = gr; c.fillRect(0, 0, s, s);
      c.fillStyle = '#6fae4a'; c.beginPath(); c.ellipse(s * 0.35, s, s * 0.6, s * 0.35, 0, 0, 7); c.fill();
      c.fillStyle = '#fff3c2'; c.beginPath(); c.arc(s * 0.72, s * 0.3, 12, 0, 7); c.fill();
    }, 0.7), 0, 0.9, 0.1, o).rotation.x = -0.12;
  },
  table_sewing: ({ o, w, d }) => {
    const m = mat(C.birch);
    mesh(rbox(w * 0.88, 0.06, d * 0.7, 0.02), m, 0, 0.72, 0, o);
    legs(o, w * 0.82, d * 0.6, 0.7, mat(C.iron, 0.5), 0.03);
    const sm = new THREE.Group();
    sm.position.set(-0.3, 0.75, 0);
    o.add(sm);
    mesh(rbox(0.36, 0.06, 0.16, 0.02), mat(C.teal, 0.4), 0, 0.03, 0, sm);
    mesh(rbox(0.08, 0.2, 0.12, 0.03), mat(C.teal, 0.4), 0.13, 0.15, 0, sm);
    mesh(rbox(0.3, 0.07, 0.12, 0.03), mat(C.teal, 0.4), 0.0, 0.26, 0, sm);
    mesh(cyl(0.05, 0.05, 0.05, 10), mat(C.rose, 0.9), 0.4, 0.04, 0, sm);
  },
  paint_pots: ({ o }) => {
    const cols = [C.red, C.teal, C.mustard, C.lilac];
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * 0.12 - 0.06, z = Math.floor(i / 2) * 0.12 - 0.06;
      mesh(cyl(0.045, 0.045, 0.08, 12), mat(C.white, 0.5), x, 0.04, z, o);
      mesh(cyl(0.04, 0.04, 0.01, 12), mat(cols[i], 0.4), x, 0.081, z, o);
    }
    const br = mesh(cyl(0.007, 0.007, 0.2, 5), mat(C.oak), 0.05, 0.14, 0.05, o);
    br.rotation.z = 0.4;
  },
  // ---------------------------------------------------------------- bath
  tub: ({ o, w, glows, out }) => {
    const m = mat(C.white, 0.25);
    const shell = mesh(g('tubShell', () => {
      const geo = new THREE.SphereGeometry(0.5, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
      geo.scale(1.8, 0.95, 0.9);
      return geo;
    }), m, 0, 0.62, 0, o);
    (shell.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    mesh(g('tubRim', () => { const geo = new THREE.TorusGeometry(0.5, 0.04, 8, 32); geo.scale(1.8, 0.9, 1); return geo; }), m, 0, 0.62, 0, o).rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(sph(0.06, 8), brass(), sx * w * 0.36, 0.06, sz * 0.26, o);
    const water = new THREE.MeshStandardMaterial({ color: 0x9fdcef, transparent: true, opacity: 0.85, roughness: 0.1, emissive: 0x2a6a80, emissiveIntensity: 0.2 });
    const wm = mesh(g('tubWater', () => { const geo = new THREE.CircleGeometry(0.5, 28); geo.scale(1.7, 0.82, 1); return geo; }), water, 0, 0.5, 0, o);
    wm.rotation.x = -Math.PI / 2;
    wm.castShadow = false;
    mesh(cyl(0.02, 0.02, 0.3, 6), brass(), w * 0.42, 0.78, 0, o);
    mesh(cyl(0.02, 0.02, 0.15, 6), brass(), w * 0.38, 0.92, 0, o).rotation.z = Math.PI / 2;
    // bubbles (shown when "on")
    const bub = new THREE.Group();
    o.add(bub);
    const bm = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, roughness: 0.15, emissive: 0xaad8ff, emissiveIntensity: 0.15 });
    glows.push(bm);
    for (let i = 0; i < 26; i++) {
      const s = mesh(sph(0.05 + (i % 4) * 0.025, 10), bm, Math.cos(i * 2.4) * (0.15 + (i % 5) * 0.12), 0.56, Math.sin(i * 2.4) * (0.08 + (i % 3) * 0.08), bub);
      s.castShadow = false;
    }
    bub.visible = false;
    out.seat = { y: 0.42, z: 0 };
    out.animate = (t, on) => {
      bub.visible = on;
      if (on) bub.children.forEach((b, i) => (b.position.y = 0.56 + Math.abs(Math.sin(t * 1.4 + i)) * 0.06 + (i % 3) * 0.04));
    };
  },
  towel_rack: ({ o }) => {
    const m = brass();
    for (const sx of [-1, 1]) mesh(cyl(0.02, 0.02, 1.0, 8), m, sx * 0.3, 0.5, -0.2, o);
    for (let i = 0; i < 2; i++) mesh(cyl(0.016, 0.016, 0.62, 8), m, 0, 0.6 + i * 0.3, -0.2, o).rotation.z = Math.PI / 2;
    mesh(rbox(0.42, 0.42, 0.04, 0.02), mat(C.sky, 1), 0, 0.72, -0.17, o);
    mesh(rbox(0.36, 0.3, 0.04, 0.02), mat(C.pink, 1), 0.05, 0.86, -0.22, o);
    for (const sx of [-1, 1]) mesh(cyl(0.12, 0.14, 0.03, 12), m, sx * 0.3, 0.015, -0.2, o);
  },
  rug_bath: ({ o, w, d }) => rug(o, 'rug_bath', w, d),
  sink: ({ o }) => {
    mesh(rbox(0.6, 0.78, 0.46, 0.04), mat(C.birch), 0, 0.39, -0.12, o);
    mesh(rbox(0.66, 0.06, 0.52, 0.03), mat(C.white, 0.3), 0, 0.81, -0.12, o);
    mesh(cyl(0.18, 0.13, 0.1, 18), mat(C.white, 0.25), 0, 0.86, -0.08, o);
    mesh(cyl(0.015, 0.015, 0.2, 6), brass(), 0, 0.94, -0.3, o);
    mesh(cyl(0.012, 0.012, 0.1, 6), brass(), 0, 1.03, -0.25, o).rotation.x = Math.PI / 2;
    mesh(rbox(0.46, 0.6, 0.03, 0.03), mat(0xcfe8f2, 0.05, { metalness: 0.5 }), 0, 1.4, -0.36, o);
    mesh(rbox(0.52, 0.66, 0.025, 0.03), mat(C.oak), 0, 1.4, -0.38, o);
  },
  duck: ({ o }) => {
    const y = mat(0xffd84a, 0.4);
    const b = mesh(sph(0.07, 14), y, 0, 0.06, 0, o);
    b.scale.set(1.2, 0.85, 1);
    mesh(sph(0.045, 12), y, 0.05, 0.13, 0, o);
    mesh(cone(0.02, 0.04, 8), mat(C.carrot, 0.5), 0.1, 0.12, 0, o).rotation.z = -Math.PI / 2;
    for (const sz of [-1, 1]) mesh(sph(0.009, 6), mat(0x222222, 0.3), 0.075, 0.145, sz * 0.025, o);
  },
  // ---------------------------------------------------------------- kitchen
  counter: ({ o, w, d }) => {
    mesh(rbox(w * 0.92, 0.82, d * 0.7, 0.03), mat(C.sage, 0.7), 0, 0.42, -0.08, o);
    mesh(rbox(w * 0.96, 0.07, d * 0.78, 0.02), mat(0xd9c9b0, 0.5), 0, 0.86, -0.08, o);
    for (const sx of [-1, 1]) {
      mesh(rbox(w * 0.42, 0.62, 0.03, 0.02), mat(new THREE.Color(C.sage).offsetHSL(0, 0, 0.07).getHex(), 0.7), sx * w * 0.23, 0.42, d * 0.28, o);
      mesh(sph(0.025, 8), brass(), sx * 0.08, 0.6, d * 0.3, o);
    }
    mesh(cyl(0.1, 0.08, 0.14, 14), mat(C.white, 0.4), 0.5, 0.96, -0.1, o);
    for (let i = 0; i < 3; i++) mesh(cone(0.018, 0.14, 6), mat(C.carrot, 0.6), 0.48 + i * 0.02, 1.07, -0.1, o).rotation.z = Math.PI + (i - 1) * 0.2;
  },
  stove: ({ o, glows, out }) => {
    const m = mat(C.iron, 0.45, { metalness: 0.4 });
    mesh(rbox(0.72, 0.72, 0.62, 0.06), m, 0, 0.42, -0.06, o);
    legs(o, 0.64, 0.54, 0.08, m, 0.03);
    for (let i = 0; i < 2; i++) mesh(cyl(0.11, 0.11, 0.02, 14), mat(0x2a2a30, 0.5), -0.16 + i * 0.32, 0.79, -0.06, o);
    mesh(cyl(0.08, 0.08, 0.9, 10), m, 0.2, 1.2, -0.28, o);
    const fire = glowMat(0xff8a3a, 0xff6a1a, 0);
    glows.push(fire);
    mesh(rbox(0.36, 0.2, 0.02, 0.02), fire, 0, 0.36, 0.26, o).castShadow = false;
    mesh(rbox(0.42, 0.26, 0.03, 0.03), brass(), 0, 0.36, 0.25, o).scale.z = 0.5;
    mesh(cyl(0.1, 0.08, 0.12, 14), mat(C.red, 0.4), -0.16, 0.86, -0.06, o);
    out.lightPos = new THREE.Vector3(0, 0.4, 0.4);
  },
  cupboard: ({ o, w, d }) => {
    mesh(rbox(w * 0.84, 1.15, d * 0.56, 0.04), mat(0xe6d2b0, 0.8), 0, 0.6, -0.18, o);
    mesh(rbox(w * 0.88, 0.07, d * 0.6, 0.03), mat(C.oak), 0, 1.2, -0.18, o);
    for (const sx of [-1, 1]) {
      mesh(rbox(w * 0.38, 0.5, 0.03, 0.02), mat(C.sky, 0.6), sx * w * 0.2, 0.92, 0.1, o);
      mesh(rbox(w * 0.38, 0.4, 0.03, 0.02), mat(C.sky, 0.6), sx * w * 0.2, 0.3, 0.1, o);
    }
    for (let i = 0; i < 3; i++) mesh(cyl(0.05, 0.05, 0.12, 10), mat([C.mustard, C.red, C.cream][i], 0.6), -0.25 + i * 0.25, 1.3, -0.18, o);
  },
  mug: ({ o }) => {
    mesh(cyl(0.05, 0.045, 0.1, 14), mat(C.carrot, 0.45), 0, 0.05, 0, o);
    mesh(tor(0.03, 0.01), mat(C.carrot, 0.45), 0.055, 0.05, 0, o);
    mesh(cyl(0.044, 0.044, 0.005, 14), mat(0x7a4a2a, 0.3), 0, 0.095, 0, o);
    for (let i = 0; i < 3; i++) mesh(cone(0.01, 0.03, 5), mat(C.leaf, 0.6), (i - 1) * 0.012, 0.115, 0, o);
  },
  teapot: ({ o }) => {
    const m = mat(C.sky, 0.3);
    const b = mesh(sph(0.09, 16), m, 0, 0.08, 0, o);
    b.scale.y = 0.85;
    mesh(dome(0.05, 0.5), m, 0, 0.15, 0, o);
    mesh(sph(0.015, 8), m, 0, 0.2, 0, o);
    const sp = mesh(cyl(0.012, 0.022, 0.1, 8), m, 0.1, 0.1, 0, o);
    sp.rotation.z = -0.8;
    mesh(tor(0.04, 0.01), m, -0.09, 0.09, 0, o);
    for (let i = 0; i < 5; i++) mesh(sph(0.012, 6), mat(C.white, 0.5), Math.cos(i * 1.25) * 0.085, 0.08, Math.sin(i * 1.25) * 0.085, o);
  },
  table_round: ({ o, w }) => {
    const m = mat(C.oak);
    mesh(cyl(w * 0.45, w * 0.45, 0.07, 28), m, 0, 0.72, 0, o);
    mesh(cyl(0.06, 0.1, 0.68, 12), m, 0, 0.35, 0, o);
    mesh(cyl(0.3, 0.34, 0.04, 16), m, 0, 0.02, 0, o);
    mesh(cyl(w * 0.36, w * 0.36, 0.01, 28), patternMat('tablecloth', RUG_DRAW.rug_check), 0, 0.76, 0, o);
  },
  // ---------------------------------------------------------------- cozy
  gramophone: ({ o, out }) => {
    mesh(rbox(0.48, 0.5, 0.42, 0.04), mat(C.walnut), 0, 0.25, 0, o);
    mesh(rbox(0.44, 0.14, 0.38, 0.03), mat(C.oak), 0, 0.57, 0, o);
    const rec = mesh(cyl(0.16, 0.16, 0.01, 24), mat(0x1e1e22, 0.3), 0, 0.645, 0, o);
    mesh(cyl(0.04, 0.04, 0.012, 12), mat(C.red, 0.5), 0, 0.648, 0, o);
    const arm = mesh(cyl(0.012, 0.016, 0.34, 6), brass(), 0.1, 0.78, -0.1, o);
    arm.rotation.set(0.6, 0, 0.3);
    const horn = mesh(g('horn', () => new THREE.CylinderGeometry(0.28, 0.02, 0.5, 20, 1, true)), mat(C.brass, 0.3, { metalness: 0.7, side: THREE.DoubleSide }), 0.05, 1.02, -0.16, o);
    horn.rotation.set(-0.9, 0, 0.25);
    out.animate = (t, on) => (rec.rotation.y = on ? -t * 3.5 : rec.rotation.y);
  },
  lantern_stand: ({ o, glows, out }) => {
    const m = mat(C.iron, 0.5, { metalness: 0.4 });
    mesh(cyl(0.15, 0.18, 0.05, 12), m, 0, 0.025, 0, o);
    mesh(cyl(0.02, 0.025, 1.3, 8), m, 0, 0.66, 0, o);
    const hook = mesh(tor(0.12, 0.012, Math.PI), m, 0.12, 1.3, 0, o);
    void hook;
    const lg = new THREE.Group();
    lg.position.set(0.24, 1.08, 0);
    o.add(lg);
    mesh(cyl(0.09, 0.11, 0.04, 6), m, 0, 0.13, 0, lg);
    mesh(cone(0.11, 0.1, 6), m, 0, 0.2, 0, lg);
    mesh(cyl(0.1, 0.1, 0.03, 6), m, 0, -0.1, 0, lg);
    const gm = glowMat(0xffe3a0, 0xffb84a, 0);
    glows.push(gm);
    mesh(cyl(0.08, 0.08, 0.2, 6), gm, 0, 0.01, 0, lg).castShadow = false;
    out.lightPos = new THREE.Vector3(0.24, 1.1, 0);
  },
  firefly_jar: ({ o, glows, out }) => {
    const glass = new THREE.MeshStandardMaterial({ color: 0xdff2e6, transparent: true, opacity: 0.32, roughness: 0.05 });
    mesh(cyl(0.08, 0.075, 0.2, 16), glass, 0, 0.1, 0, o).castShadow = false;
    mesh(cyl(0.075, 0.075, 0.03, 16), brass(), 0, 0.215, 0, o);
    mesh(tor(0.05, 0.008, Math.PI), mat(C.iron), 0, 0.24, 0, o);
    const flies: THREE.Mesh[] = [];
    const fm = glowMat(0xf8ffb0, 0xe8ff60, 0);
    glows.push(fm);
    for (let i = 0; i < 6; i++) {
      const f = mesh(sph(0.012, 6), fm, 0, 0.1, 0, o);
      f.castShadow = false;
      flies.push(f);
    }
    out.lightPos = new THREE.Vector3(0, 0.12, 0);
    out.animate = (t, on) =>
      flies.forEach((f, i) => {
        f.visible = on;
        f.position.set(Math.sin(t * (1.2 + i * 0.3) + i) * 0.045, 0.1 + Math.sin(t * (0.9 + i * 0.2) + i * 2) * 0.06, Math.cos(t * (1.1 + i * 0.25) + i) * 0.045);
      });
  },
  fireplace: ({ o, w, d, glows, out }) => {
    const st = patternMat('stones', (c, s) => {
      c.fillStyle = '#8a8378'; c.fillRect(0, 0, s, s);
      for (let i = 0; i < 40; i++) {
        c.fillStyle = ['#b0a798', '#a39a8c', '#c2b9aa'][i % 3];
        c.beginPath(); c.ellipse(((i * 37) % 128), ((i * 53) % 128), 11, 8, i, 0, 7); c.fill();
      }
    });
    mesh(rbox(w * 0.94, 1.2, d * 0.6, 0.06), st, 0, 0.6, -0.2, o);
    mesh(rbox(w * 0.6, 1.0, d * 0.4, 0.06), st, 0, 1.65, -0.28, o);
    mesh(rbox(w * 1.0, 0.1, d * 0.72, 0.03), mat(C.walnut), 0, 1.22, -0.16, o);
    mesh(rbox(w * 0.56, 0.6, 0.05, 0.03), mat(0x1e1a18, 1), 0, 0.42, 0.11, o);
    const fire = glowMat(0xffa040, 0xff6a1a, 0);
    glows.push(fire);
    const flames: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const f = mesh(cone(0.09, 0.3, 8), fire, -0.2 + i * 0.13, 0.28, 0.16, o);
      f.castShadow = false;
      flames.push(f);
    }
    for (let i = 0; i < 2; i++) mesh(cyl(0.05, 0.05, 0.6, 8), mat(C.bark), 0, 0.14, 0.16 + i * 0.05, o).rotation.set(0, 0.5 - i, Math.PI / 2);
    for (let i = 0; i < 3; i++) mesh(cyl(0.04, 0.05, 0.14, 10), mat([C.red, C.teal, C.mustard][i], 0.5), -0.5 + i * 0.5, 1.34, -0.16, o);
    out.lightPos = new THREE.Vector3(0, 0.5, 0.5);
    out.animate = (t, on) => flames.forEach((f, i) => { f.visible = on; f.scale.y = 0.8 + Math.sin(t * 9 + i * 1.7) * 0.25; });
  },
  chest: ({ o }) => {
    mesh(rbox(0.8, 0.42, 0.52, 0.05), mat(C.red, 0.7), 0, 0.23, 0, o);
    const lid = mesh(g('chestLid', () => new THREE.CylinderGeometry(0.26, 0.26, 0.8, 16, 1, false, 0, Math.PI)), mat(new THREE.Color(C.red).offsetHSL(0, 0, -0.06).getHex(), 0.7), 0, 0.44, 0, o);
    lid.rotation.set(0, 0, Math.PI / 2);
    lid.rotation.order = 'ZYX';
    lid.scale.set(1, 1, 0.3);
    for (const sx of [-1, 1]) mesh(rbox(0.05, 0.46, 0.54, 0.01), brass(), sx * 0.3, 0.24, 0, o);
    mesh(rbox(0.08, 0.1, 0.03, 0.01), brass(), 0, 0.36, 0.27, o);
  },
  rocking_horse: ({ o }) => {
    const m = mat(C.white, 0.6);
    for (const sz of [-1, 1]) {
      const rk = mesh(tor(0.7, 0.025, Math.PI * 0.36), mat(C.red, 0.6), 0, 0.72, sz * 0.15, o);
      rk.rotation.z = Math.PI + Math.PI * 0.32;
    }
    const body = mesh(sph(0.2, 14), m, 0, 0.48, 0, o);
    body.scale.set(1.6, 0.85, 0.75);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(cyl(0.035, 0.03, 0.3, 8), m, sx * 0.2, 0.28, sz * 0.1, o).rotation.z = sx * 0.25;
    const neck = mesh(cyl(0.07, 0.09, 0.3, 10), m, 0.3, 0.66, 0, o);
    neck.rotation.z = -0.6;
    const head = mesh(sph(0.1, 12), m, 0.4, 0.8, 0, o);
    head.scale.set(1.5, 0.9, 0.8);
    for (let i = 0; i < 5; i++) mesh(sph(0.04, 8), mat(C.carrot, 0.8), 0.25 + i * 0.035, 0.72 + i * 0.03, 0, o);
    mesh(rbox(0.22, 0.04, 0.3, 0.02), mat(C.teal, 0.8), -0.02, 0.62, 0, o);
  },
  plush: ({ o }) => {
    const m = mat(0xf2d7e0, 1);
    const b = mesh(sph(0.08, 14), m, 0, 0.08, 0, o);
    b.scale.set(1, 1.1, 0.9);
    mesh(sph(0.065, 14), m, 0, 0.19, 0, o);
    for (const sx of [-1, 1]) {
      const e = mesh(sph(0.025, 10), m, sx * 0.03, 0.29, -0.01, o);
      e.scale.set(0.8, 2.6, 0.6);
      e.rotation.z = sx * -0.25;
      mesh(sph(0.009, 6), mat(0x332222, 0.3), sx * 0.024, 0.2, 0.055, o);
    }
    mesh(sph(0.012, 6), mat(C.rose, 0.6), 0, 0.185, 0.064, o);
  },
  // ---------------------------------------------------------------- grotto
  moss_cushion: ({ o, out }) => {
    const c = mesh(sph(0.34, 16), mat(C.moss, 1), 0, 0.12, 0, o);
    c.scale.set(1, 0.42, 1);
    for (let i = 0; i < 5; i++) mesh(sph(0.04, 8), mat([C.white, C.rose, C.mustard][i % 3], 0.6), Math.cos(i * 1.3) * 0.22, 0.2, Math.sin(i * 1.3) * 0.22, o);
    out.seat = { y: 0.28, z: 0 };
  },
  lily_planter: ({ o, w }) => {
    mesh(rbox(w * 0.88, 0.36, 0.6, 0.12), mat(C.stone, 0.95), 0, 0.18, 0, o);
    const wm = new THREE.MeshStandardMaterial({ color: 0x5fb0c0, roughness: 0.1, emissive: 0x1a4a50, emissiveIntensity: 0.3 });
    mesh(rbox(w * 0.78, 0.02, 0.5, 0.01), wm, 0, 0.34, 0, o);
    for (let i = 0; i < 4; i++) {
      const p = mesh(cyl(0.1, 0.1, 0.01, 14), mat(C.leaf, 0.6), -0.6 + i * 0.4, 0.36, Math.sin(i) * 0.12, o);
      void p;
      if (i % 2 === 0) mesh(sph(0.05, 8), mat(C.pink, 0.6), -0.6 + i * 0.4, 0.4, Math.sin(i) * 0.12, o);
    }
  },
  rug_moss: ({ o, w, d, glows }) => {
    rug(o, 'rug_moss', w, d, true);
    const gm = new THREE.MeshStandardMaterial({ color: 0x3f8a5e, emissive: 0x4fd090, emissiveIntensity: 0, transparent: true, opacity: 0.35 });
    glows.push(gm);
    const top = mesh(g('rugGlow', () => new THREE.CylinderGeometry(0.5, 0.5, 0.005, 32)), gm, 0, 0.027, 0, o);
    top.scale.set(w * 0.9, 1, d * 0.9);
    top.castShadow = false;
  },
};

// ----------------------------------------------------------------------------
// expansion pack: Seaside, Festive, Nursery, Pottery Studio, Starry Night + extras
// ----------------------------------------------------------------------------
const tor2 = (r: number, t: number) => tor(r, t);
function tube(o: THREE.Group, pts: Array<[number, number, number]>, r: number, m: THREE.Material) {
  const key = 'tube' + pts.flat().map(r2).join(',') + r2(r);
  return mesh(g(key, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 24, r, 8, false)), m, 0, 0, 0, o);
}
function pot2(o: THREE.Group, x: number, z: number, r: number, h: number, color: number) {
  mesh(cyl(r, r * 0.8, h, 14), mat(color, 0.7), x, h / 2, z, o);
  mesh(tor(r * 0.95, 0.015), mat(color, 0.6), x, h, z, o).rotation.x = Math.PI / 2;
}
Object.assign(B, {
  // ---------------------------------------------------------------- seaside
  shell_chair: ({ o, out }: Ctx) => {
    const sh = mat(0xf6d6c8, 0.5);
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.26;
      const rib = mesh(rbox(0.13, 0.62, 0.08, 0.05), sh, Math.sin(a) * 0.3, 0.5 + Math.cos(a) * 0.3, -0.22, o);
      rib.rotation.z = -a;
    }
    mesh(rbox(0.6, 0.12, 0.5, 0.06), mat(C.teal, 0.9), 0, 0.42, 0.02, o);
    mesh(cyl(0.18, 0.22, 0.36, 12), mat(0xe8dcc0, 0.8), 0, 0.18, 0, o);
    out.seat = { y: 0.5, z: 0.02 };
  },
  lighthouse_lamp: ({ o, glows, out }: Ctx) => {
    for (let i = 0; i < 4; i++) mesh(cyl(0.16 - i * 0.02, 0.18 - i * 0.02, 0.3, 14), mat(i % 2 ? C.red : C.white, 0.6), 0, 0.15 + i * 0.3, 0, o);
    const gm = glowMat(0xfff2c4, 0xffd98a, 0);
    glows.push(gm);
    mesh(cyl(0.11, 0.11, 0.18, 12), gm, 0, 1.3, 0, o).castShadow = false;
    mesh(cone(0.15, 0.16, 12), mat(C.red, 0.6), 0, 1.47, 0, o);
    out.lightPos = new THREE.Vector3(0, 1.3, 0);
  },
  boat_bed: (c: Ctx) => {
    const { o, w, d } = c;
    const hull = mesh(g('hull', () => { const geo = new THREE.SphereGeometry(0.5, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); geo.scale(w * 0.95, 0.75, d * 0.95); return geo; }), mat(0x3f7fa8, 0.6, { side: THREE.DoubleSide }), 0, 0.42, 0, o);
    void hull;
    mesh(g('hullRim', () => { const geo = new THREE.TorusGeometry(0.5, 0.04, 8, 32); geo.scale(w * 0.95, d * 0.95, 1); return geo; }), mat(C.white, 0.6), 0, 0.42, 0, o).rotation.x = Math.PI / 2;
    mesh(rbox(w * 0.72, 0.12, d * 0.72, 0.06), mat(C.white, 0.95), 0, 0.36, 0, o);
    mesh(rbox(w * 0.74, 0.06, d * 0.48, 0.03), quiltMat('#4aaec9', '#f6ecd6'), 0, 0.44, d * 0.1, o);
    mesh(sph(0.2, 12), mat(C.cream, 0.95), 0, 0.48, -d * 0.3, o).scale.set(1.3, 0.45, 0.7);
    for (const sx of [-1, 1]) mesh(rbox(0.06, 0.04, 0.7, 0.02), mat(C.oak), sx * w * 0.5, 0.45, d * 0.1, o).rotation.y = sx * 0.3;
    c.out.seat = { y: 0.5, z: 0, lie: true };
  },
  driftwood_table: ({ o, w, d }: Ctx) => {
    const m = mat(0xc9b89a, 0.95);
    mesh(rbox(w * 0.9, 0.08, d * 0.6, 0.04), m, 0, 0.6, 0, o);
    for (const sx of [-1, 1]) {
      tube(o, [[sx * w * 0.35, 0, -0.1], [sx * w * 0.3, 0.3, 0.05], [sx * w * 0.38, 0.58, 0]], 0.05, m);
      tube(o, [[sx * w * 0.36, 0, 0.15], [sx * w * 0.4, 0.3, 0], [sx * w * 0.33, 0.58, -0.05]], 0.04, m);
    }
    mesh(sph(0.05, 8), mat(0xf6d6c8, 0.4), 0.3, 0.66, 0.05, o).scale.y = 0.5;
  },
  rug_wave: ({ o, w, d }: Ctx) => rug(o, 'rug_wave', w, d),
  fish_bowl: ({ o }: Ctx) => {
    const glass = new THREE.MeshStandardMaterial({ color: 0xcfeef6, transparent: true, opacity: 0.35, roughness: 0.05 });
    mesh(sph(0.12, 16), glass, 0, 0.12, 0, o).castShadow = false;
    mesh(sph(0.105, 14), mat(0x6fc0e0, 0.1, { transparent: true, opacity: 0.6 }), 0, 0.1, 0, o).scale.y = 0.8;
    const f = mesh(sph(0.03, 10), mat(C.carrot, 0.4), 0.02, 0.12, 0, o);
    f.scale.set(1.5, 1, 0.7);
    mesh(cone(0.02, 0.03, 6), mat(C.carrot, 0.4), -0.03, 0.12, 0, o).rotation.z = Math.PI / 2;
    for (let i = 0; i < 6; i++) mesh(sph(0.015, 6), mat([0xf2d46a, 0xffffff, 0xe88a96][i % 3], 0.6), Math.cos(i) * 0.06, 0.03, Math.sin(i) * 0.06, o);
  },
  sailboat: ({ o }: Ctx) => {
    const h = mesh(sph(0.12, 14), mat(C.red, 0.5), 0, 0.06, 0, o);
    h.scale.set(1.4, 0.45, 0.6);
    mesh(cyl(0.008, 0.008, 0.3, 6), mat(C.oak), 0, 0.2, 0, o);
    const sail = mesh(g('sail', () => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0, 0.26); sh.lineTo(0.16, 0); return new THREE.ShapeGeometry(sh); }), mat(C.white, 0.8, { side: THREE.DoubleSide }), 0.01, 0.07, 0, o);
    void sail;
    mesh(cyl(0.05, 0.06, 0.04, 12), mat(C.oak), 0, 0.02, 0, o);
  },
  rope_shelf: ({ o, w, d }: Ctx) => {
    const m = mat(0xc9b89a, 0.9);
    for (let i = 0; i < 3; i++) mesh(rbox(w * 0.86, 0.05, d * 0.4, 0.02), m, 0, 0.3 + i * 0.3, -0.25, o);
    for (const sx of [-1, 1]) mesh(cyl(0.02, 0.02, 1.0, 6), mat(0xd9c290, 1), sx * w * 0.42, 0.5, -0.25, o);
    for (let i = 0; i < 4; i++) mesh(sph(0.06, 10), mat([0xf6d6c8, 0xffffff, 0xe8b46a, 0x8cc6e3][i], 0.4), -0.6 + i * 0.4, 0.37 + (i % 2) * 0.3, -0.25, o).scale.y = 0.6;
  },
  umbrella: ({ o }: Ctx) => {
    mesh(cyl(0.02, 0.02, 1.6, 8), mat(C.white, 0.5), 0, 0.8, 0, o);
    for (let i = 0; i < 8; i++) {
      const pnl = mesh(g('umbPanel', () => new THREE.ConeGeometry(0.75, 0.35, 8, 1, true, 0, Math.PI / 4)), mat(i % 2 ? C.red : C.white, 0.7, { side: THREE.DoubleSide }), 0, 1.6, 0, o);
      pnl.rotation.y = (i * Math.PI) / 4;
    }
    mesh(cyl(0.2, 0.24, 0.08, 12), mat(0xe8dcc0, 0.9), 0, 0.04, 0, o);
  },
  // ---------------------------------------------------------------- festive
  fir_tree: ({ o, glows, out, def }: Ctx) => {
    void def;
    pot2(o, 0, 0, 0.18, 0.2, C.red);
    mesh(cyl(0.05, 0.05, 0.2, 8), mat(C.bark), 0, 0.28, 0, o);
    for (let i = 0; i < 4; i++) mesh(cone(0.46 - i * 0.09, 0.45, 12), mat(0x3f7f4a, 0.85), 0, 0.5 + i * 0.3, 0, o);
    const bulbs = glowMat(0xfff2c4, 0xffd27a, 0);
    glows.push(bulbs);
    const cols = [C.red, C.mustard, C.sky, C.white];
    for (let i = 0; i < 18; i++) {
      const y = 0.45 + (i / 18) * 1.0;
      const r = 0.42 * (1 - (y - 0.4) / 1.3);
      const a = i * 2.4;
      mesh(sph(0.03, 8), i % 3 ? mat(cols[i % 4], 0.3) : bulbs, Math.cos(a) * r, y, Math.sin(a) * r, o).castShadow = false;
    }
    const star = glowMat(0xffe27a, 0xffc040, 0);
    glows.push(star);
    mesh(g('starPt', () => new THREE.OctahedronGeometry(0.08, 0)), star, 0, 1.62, 0, o);
    out.lightPos = new THREE.Vector3(0, 1.1, 0);
  },
  presents: ({ o }: Ctx) => {
    const box = (x: number, z: number, s: number, col: number, rib: number, ry: number, y = 0) => {
      const bg = new THREE.Group();
      bg.position.set(x, y, z);
      bg.rotation.y = ry;
      o.add(bg);
      mesh(rbox(s, s * 0.8, s, 0.02), mat(col, 0.7), 0, s * 0.4, 0, bg);
      mesh(rbox(s * 1.02, s * 0.82, 0.04, 0.01), mat(rib, 0.5), 0, s * 0.4, 0, bg);
      mesh(rbox(0.04, s * 0.82, s * 1.02, 0.01), mat(rib, 0.5), 0, s * 0.4, 0, bg);
      mesh(tor(0.04, 0.015), mat(rib, 0.5), 0, s * 0.82, 0, bg);
    };
    box(-0.15, 0.05, 0.34, C.red, C.mustard, 0.2);
    box(0.18, -0.08, 0.26, C.sage, C.white, -0.4);
    box(0.05, 0.22, 0.2, C.sky, C.red, 0.6);
    box(-0.12, 0.02, 0.18, C.lilac, C.white, 0.9, 0.27);
  },
  candy_lamp: ({ o, glows, out }: Ctx) => {
    const pts: Array<[number, number, number]> = [[0, 0, 0], [0, 0.6, 0], [0, 1.15, 0], [0.12, 1.32, 0], [0.25, 1.25, 0], [0.28, 1.12, 0]];
    tube(o, pts, 0.06, patternMat('candy', (c, s) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#d6453a'; c.save(); c.translate(0, (i * s) / 16); c.transform(1, 0.6, 0, 1, 0, 0); c.fillRect(-s, 0, s * 3, s / 16); c.restore(); } }, 0.4));
    mesh(cyl(0.13, 0.15, 0.05, 12), mat(C.red, 0.5), 0, 0.025, 0, o);
    const gm = glowMat(0xfff2c4, 0xffd98a, 0);
    glows.push(gm);
    mesh(sph(0.11, 14), gm, 0.28, 1.0, 0, o).castShadow = false;
    out.lightPos = new THREE.Vector3(0.28, 1.04, 0);
  },
  snow_globe: ({ o }: Ctx) => {
    mesh(cyl(0.08, 0.1, 0.06, 14), mat(C.walnut, 0.6), 0, 0.03, 0, o);
    const glass = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.3, roughness: 0.05 });
    mesh(sph(0.09, 16), glass, 0, 0.14, 0, o).castShadow = false;
    mesh(cone(0.04, 0.09, 8), mat(0x3f7f4a, 0.8), 0, 0.12, 0, o);
    for (let i = 0; i < 10; i++) mesh(sph(0.006, 4), mat(C.white, 0.5), Math.cos(i * 2.1) * 0.05, 0.1 + (i % 4) * 0.025, Math.sin(i * 2.1) * 0.05, o);
  },
  gingerbread: ({ o }: Ctx) => {
    const gb = mat(0xb8743a, 0.8);
    mesh(rbox(0.22, 0.14, 0.18, 0.01), gb, 0, 0.07, 0, o);
    for (const sx of [-1, 1]) { const r = mesh(rbox(0.14, 0.015, 0.2, 0.005), mat(C.white, 0.6), sx * 0.055, 0.19, 0, o); r.rotation.z = -sx * 0.7; }
    mesh(rbox(0.05, 0.07, 0.01, 0.005), mat(C.white, 0.6), 0, 0.045, 0.092, o);
    for (let i = 0; i < 4; i++) mesh(sph(0.012, 6), mat([C.red, C.sage, C.mustard, C.sky][i], 0.4), -0.08 + i * 0.05, 0.12, 0.092, o);
  },
  sled: ({ o, w }: Ctx) => {
    mesh(rbox(w * 0.75, 0.04, 0.42, 0.015), mat(C.oak), 0, 0.22, 0, o);
    for (const sz of [-1, 1]) {
      tube(o, [[-w * 0.4, 0.04, sz * 0.18], [w * 0.3, 0.04, sz * 0.18], [w * 0.42, 0.15, sz * 0.18], [w * 0.36, 0.3, sz * 0.18]], 0.018, mat(C.red, 0.4, { metalness: 0.3 }));
      for (const x of [-0.4, 0.3]) mesh(cyl(0.015, 0.015, 0.18, 6), mat(C.oak), x, 0.13, sz * 0.18, o);
    }
    mesh(rbox(0.4, 0.1, 0.34, 0.05), mat(C.cream, 1), -0.2, 0.29, 0, o);
  },
  rug_snowflake: ({ o, w, d }: Ctx) => rug(o, 'rug_snowflake', w, d),
  nutcracker: ({ o }: Ctx) => {
    mesh(cyl(0.14, 0.16, 0.06, 12), mat(0x3f7f4a, 0.6), 0, 0.03, 0, o);
    for (const sx of [-1, 1]) mesh(cyl(0.035, 0.035, 0.3, 8), mat(C.white, 0.5), sx * 0.05, 0.21, 0, o);
    mesh(cyl(0.1, 0.09, 0.3, 12), mat(C.red, 0.5), 0, 0.5, 0, o);
    mesh(cyl(0.101, 0.101, 0.04, 12), mat(C.brass, 0.3, { metalness: 0.6 }), 0, 0.38, 0, o);
    mesh(sph(0.08, 12), mat(0xf3d9b8, 0.7), 0, 0.72, 0, o);
    mesh(cyl(0.08, 0.08, 0.16, 12), mat(0x222233, 0.6), 0, 0.87, 0, o);
    mesh(sph(0.02, 6), mat(C.mustard, 0.4), 0, 0.96, 0.05, o);
    for (const sx of [-1, 1]) mesh(sph(0.012, 6), mat(0x111111, 0.3), sx * 0.03, 0.74, 0.07, o);
    mesh(rbox(0.08, 0.03, 0.03, 0.01), mat(C.white, 0.8), 0, 0.68, 0.07, o);
  },
  // ---------------------------------------------------------------- nursery
  crib: ({ o, w, out }: Ctx) => {
    const m = mat(C.white, 0.6);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(cyl(0.035, 0.035, 0.9, 8), m, sx * w * 0.44, 0.45, sz * 0.3, o);
    mesh(rbox(w * 0.88, 0.1, 0.6, 0.03), m, 0, 0.3, 0, o);
    mesh(rbox(w * 0.84, 0.08, 0.56, 0.04), mat(0xbfe0f2, 0.95), 0, 0.39, 0, o);
    for (const sz of [-1, 1]) {
      mesh(rbox(w * 0.9, 0.04, 0.04, 0.015), m, 0, 0.82, sz * 0.3, o);
      for (let i = 0; i < 9; i++) mesh(cyl(0.012, 0.012, 0.45, 6), m, -w * 0.4 + i * w * 0.1, 0.6, sz * 0.3, o);
    }
    mesh(sph(0.09, 10), mat(0xf6e7a8, 0.8), w * 0.25, 0.48, 0, o).scale.set(1, 0.6, 1);
    out.seat = { y: 0.45, z: 0, lie: true };
  },
  toy_blocks: ({ o }: Ctx) => {
    const cols = [C.red, C.sky, C.mustard, C.sage, C.pink];
    const spots: Array<[number, number, number, number]> = [[-0.07, 0, 0, 0.2], [0.07, 0, 0.02, -0.3], [0, 0.11, 0.01, 0.6], [0.1, 0, -0.12, 0.1], [-0.11, 0, 0.12, 0.9]];
    spots.forEach(([x, y, z, r], i) => { const b = mesh(rbox(0.1, 0.1, 0.1, 0.012), mat(cols[i], 0.6), x, y + 0.05, z, o); b.rotation.y = r; });
  },
  rug_abc: ({ o, w, d }: Ctx) => rug(o, 'rug_abc', w, d),
  teddy: ({ o }: Ctx) => {
    const m = mat(0xb8834a, 1);
    const b = mesh(sph(0.09, 14), m, 0, 0.09, 0, o);
    b.scale.set(1, 1.1, 0.9);
    mesh(sph(0.07, 14), m, 0, 0.22, 0, o);
    for (const sx of [-1, 1]) {
      mesh(sph(0.03, 10), m, sx * 0.055, 0.28, 0, o);
      mesh(sph(0.035, 10), m, sx * 0.08, 0.04, 0.04, o);
      mesh(sph(0.03, 10), m, sx * 0.09, 0.12, 0.02, o);
      mesh(sph(0.01, 6), mat(0x222222, 0.3), sx * 0.025, 0.235, 0.06, o);
    }
    mesh(sph(0.03, 10), mat(0xe8c89a, 1), 0, 0.205, 0.06, o).scale.z = 0.6;
    mesh(tor(0.06, 0.012), mat(C.sky, 0.7), 0, 0.16, 0, o).rotation.x = Math.PI / 2;
  },
  nightlight: ({ o, glows, out }: Ctx) => {
    mesh(cyl(0.07, 0.08, 0.04, 12), mat(C.white, 0.5), 0, 0.02, 0, o);
    const gm = glowMat(0xfff2a0, 0xffe070, 0);
    glows.push(gm);
    const st = mesh(g('star5', () => { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.05 : 0.11; const a = (i / 10) * Math.PI * 2 + Math.PI / 2; if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }); }), gm, 0, 0.16, -0.02, o);
    st.castShadow = false;
    out.lightPos = new THREE.Vector3(0, 0.16, 0);
  },
  toy_train: ({ o, w }: Ctx) => {
    for (let i = 0; i < 3; i++) {
      const x = -w * 0.3 + i * w * 0.3;
      mesh(rbox(0.32, 0.18, 0.22, 0.03), mat([C.red, C.sky, C.mustard][i], 0.5), x, 0.14, 0, o);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(cyl(0.05, 0.05, 0.03, 12), mat(0x333333, 0.5), x + sx * 0.1, 0.05, sz * 0.12, o).rotation.x = Math.PI / 2;
    }
    mesh(cyl(0.04, 0.05, 0.14, 10), mat(0x333333, 0.5), -w * 0.3 + 0.08, 0.3, 0, o);
    mesh(rbox(0.14, 0.14, 0.2, 0.02), mat(C.red, 0.5), -w * 0.3 - 0.08, 0.3, 0, o);
    mesh(rbox(w * 0.95, 0.015, 0.3, 0.005), mat(C.oak, 0.8), 0, 0.008, 0, o);
  },
  low_shelf: ({ o, w, d }: Ctx) => {
    shelfUnit(o, w * 0.88, 0.62, d * 0.45, C.white, 2);
    for (let i = 0; i < 5; i++) mesh(rbox(0.06, 0.22, 0.18, 0.01), mat([C.red, C.sky, C.mustard, C.sage, C.pink][i], 0.8), -0.5 + i * 0.12, 0.16, 0, o).rotation.z = (i - 2) * 0.05;
  },
  cradle: ({ o, out }: Ctx) => {
    const m = mat(C.oak);
    for (const sx of [-1, 1]) { const rk = mesh(tor(0.5, 0.025, Math.PI * 0.4), m, 0, 0.56, sx * 0.25, o); rk.rotation.z = -Math.PI * 0.7; }
    const basket = new THREE.Group();
    o.add(basket);
    const bm = mesh(g('cradleBasket', () => { const geo = new THREE.SphereGeometry(0.4, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); geo.scale(1, 0.6, 0.7); return geo; }), mat(0xc9a06a, 0.95, { side: THREE.DoubleSide }), 0, 0.45, 0, basket);
    void bm;
    mesh(g('cradleQuilt', () => { const geo = new THREE.CircleGeometry(0.38, 20); geo.scale(1, 0.68, 1); return geo; }), mat(0xf2c2cf, 1), 0, 0.42, 0, basket).rotation.x = -Math.PI / 2;
    mesh(dome(0.32, 0.5), mat(C.white, 0.9, { side: THREE.DoubleSide }), -0.26, 0.42, 0, basket).rotation.z = Math.PI / 2;
    out.animate = (t) => (basket.rotation.x = Math.sin(t * 1.4) * 0.05);
  },
  // ---------------------------------------------------------------- pottery studio
  pottery_wheel: ({ o, out }: Ctx) => {
    mesh(rbox(0.7, 0.4, 0.6, 0.06), mat(0x8a8378, 0.6), 0, 0.2, 0, o);
    mesh(cyl(0.3, 0.32, 0.08, 20), mat(0x5a5a62, 0.4, { metalness: 0.4 }), 0, 0.44, 0, o);
    const head = mesh(cyl(0.18, 0.18, 0.04, 20), mat(0x9a9aa2, 0.3, { metalness: 0.5 }), 0, 0.5, 0, o);
    const clay = mesh(g('clayLump', () => { const pts = [] as THREE.Vector2[]; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.09 + Math.sin(t * Math.PI) * 0.05 - t * 0.03, t * 0.2)); } return new THREE.LatheGeometry(pts, 20); }), mat(0xb8835a, 0.9), 0, 0.52, 0, o);
    mesh(cyl(0.05, 0.05, 0.02, 12), mat(0x333333, 0.5), 0.2, 0.02, 0.3, o);
    out.animate = (t) => { head.rotation.y = t * 6; clay.rotation.y = t * 6; };
  },
  kiln: ({ o, glows, out }: Ctx) => {
    const br = mat(0xa9573a, 0.9);
    mesh(cyl(0.38, 0.42, 0.9, 10), br, 0, 0.45, -0.04, o);
    mesh(dome(0.38, 0.5), br, 0, 0.9, -0.04, o).scale.y = 0.6;
    mesh(cyl(0.07, 0.08, 0.4, 8), br, 0, 1.25, -0.1, o);
    const fire = glowMat(0xff8a3a, 0xff6a1a, 0);
    glows.push(fire);
    mesh(g('kilnDoor', () => new THREE.CircleGeometry(0.17, 18)), fire, 0, 0.42, 0.38, o).castShadow = false;
    mesh(tor(0.18, 0.03), mat(C.iron, 0.4, { metalness: 0.5 }), 0, 0.42, 0.38, o);
    out.lightPos = new THREE.Vector3(0, 0.45, 0.5);
  },
  vase_shelf: ({ o, w, d }: Ctx) => {
    shelfUnit(o, w * 0.9, 0.95, d * 0.45, C.birch, 2);
    o.children.forEach((ch) => (ch.position.z -= 0.25));
    const glazes = [0x4aaec9, 0xd9895b, 0x8fb36e, 0xf6ecd6, 0x7a5aa8, 0xb8613e];
    for (let i = 0; i < 6; i++) {
      const x = -0.65 + (i % 3) * 0.6, y = 0.06 + Math.floor(i / 3) * 0.45;
      mesh(sph(0.09, 12), mat(glazes[i], 0.25), x, y + 0.09, -0.25, o).scale.y = 1.2 - (i % 2) * 0.4;
      mesh(cyl(0.035, 0.05, 0.08, 10), mat(glazes[i], 0.25), x, y + 0.21, -0.25, o);
    }
  },
  clay_vase: ({ o }: Ctx) => {
    mesh(g('vaseLathe', () => { const p = [[0.04, 0], [0.09, 0.05], [0.1, 0.12], [0.06, 0.2], [0.04, 0.24], [0.055, 0.28]].map(([x, y]) => new THREE.Vector2(x, y)); return new THREE.LatheGeometry(p, 24); }), mat(C.teal, 0.2), 0, 0, 0, o);
    mesh(tor(0.085, 0.006), mat(0xf6ecd6, 0.5), 0, 0.12, 0, o).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) mesh(sph(0.025, 8), mat([C.rose, C.mustard, C.white][i], 0.6), Math.cos(i * 2) * 0.03, 0.32 + i * 0.02, Math.sin(i * 2) * 0.03, o);
  },
  bowl_stack: ({ o }: Ctx) => {
    const glazes = [0xd9895b, 0x8fb36e, 0x4aaec9, 0xf6ecd6];
    for (let i = 0; i < 4; i++) {
      const bw = mesh(g('bowl', () => new THREE.SphereGeometry(0.1, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), mat(glazes[i], 0.25, { side: THREE.DoubleSide }), 0, 0.1 + i * 0.035, 0, o);
      bw.scale.set(1 - i * 0.04, 0.6, 1 - i * 0.04);
    }
  },
  glaze_table: ({ o, w, d }: Ctx) => {
    mesh(rbox(w * 0.9, 0.06, d * 0.7, 0.02), mat(0xe8dcc0, 0.8), 0, 0.76, 0, o);
    legs(o, w * 0.84, d * 0.6, 0.74, mat(C.oak), 0.04);
    for (let i = 0; i < 4; i++) {
      mesh(cyl(0.07, 0.07, 0.14, 12), mat(C.white, 0.4), -0.6 + i * 0.25, 0.86, -0.1, o);
      mesh(cyl(0.065, 0.065, 0.01, 12), mat([0x4aaec9, 0xd9895b, 0x8fb36e, 0x7a5aa8][i], 0.2), -0.6 + i * 0.25, 0.93, -0.1, o);
    }
    mesh(cyl(0.008, 0.008, 0.2, 5), mat(C.oak), 0.5, 0.82, 0.1, o).rotation.z = 1.3;
  },
  drying_rack: ({ o }: Ctx) => {
    const m = mat(C.oak);
    for (const sx of [-1, 1]) mesh(rbox(0.05, 1.4, 0.05, 0.015), m, sx * 0.38, 0.7, -0.15, o);
    for (let i = 0; i < 4; i++) {
      mesh(rbox(0.8, 0.03, 0.3, 0.01), m, 0, 0.25 + i * 0.35, -0.15, o);
      for (let k = 0; k < 3; k++) {
        const raw = mat(0xc9a27a, 0.95);
        const sz = 0.06 + ((i + k) % 3) * 0.015;
        mesh(cyl(sz, sz * 0.8, 0.1 + (k % 2) * 0.06, 12), raw, -0.25 + k * 0.25, 0.32 + i * 0.35, -0.15, o);
      }
    }
  },
  big_urn: ({ o }: Ctx) => {
    mesh(g('urnLathe', () => { const p = [[0.12, 0], [0.26, 0.15], [0.3, 0.38], [0.22, 0.62], [0.13, 0.72], [0.17, 0.8]].map(([x, y]) => new THREE.Vector2(x, y)); return new THREE.LatheGeometry(p, 28); }), patternMat('speckle', (c, s) => { c.fillStyle = '#e8d8c0'; c.fillRect(0, 0, s, s); for (let i = 0; i < 300; i++) { c.fillStyle = i % 3 ? 'rgba(90,60,40,.6)' : 'rgba(184,97,62,.6)'; c.fillRect(((i * 37) % 127), ((i * 91) % 127), 2, 2); } c.fillStyle = '#4aaec9'; c.fillRect(0, 0, s, s * 0.22); }, 0.4), 0, 0, 0, o);
  },
  // ---------------------------------------------------------------- starry night
  moon_lamp: ({ o, glows, out }: Ctx) => {
    mesh(cyl(0.13, 0.16, 0.05, 14), mat(0x3a4a8a, 0.5), 0, 0.025, 0, o);
    mesh(cyl(0.015, 0.015, 0.9, 6), brass(), 0, 0.47, 0, o);
    const gm = glowMat(0xfff4d0, 0xffe8a0, 0);
    glows.push(gm);
    const moon = mesh(g('crescent', () => { const sh = new THREE.Shape(); sh.absarc(0, 0, 0.26, 0, Math.PI * 2, false); const hole = new THREE.Path(); hole.absarc(0.13, 0.06, 0.21, 0, Math.PI * 2, true); sh.holes.push(hole); return new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 3, curveSegments: 24 }); }), gm, 0, 1.05, -0.03, o);
    moon.castShadow = false;
    out.lightPos = new THREE.Vector3(0, 1.05, 0.1);
  },
  telescope: ({ o }: Ctx) => {
    const m = mat(C.walnut);
    for (let i = 0; i < 3; i++) { const l = mesh(cyl(0.02, 0.02, 1.0, 6), m, Math.cos(i * 2.1) * 0.18, 0.48, Math.sin(i * 2.1) * 0.18, o); l.rotation.set(Math.sin(i * 2.1) * 0.35, 0, -Math.cos(i * 2.1) * 0.35); }
    const tb = new THREE.Group();
    tb.position.set(0, 0.98, 0);
    tb.rotation.set(-0.55, 0, 0);
    o.add(tb);
    mesh(cyl(0.07, 0.09, 0.9, 16), brass(), 0, 0.2, 0, tb);
    mesh(cyl(0.1, 0.1, 0.06, 16), mat(0x2a2a40, 0.4), 0, 0.66, 0, tb);
    mesh(cyl(0.03, 0.03, 0.12, 8), brass(), 0, -0.3, 0, tb);
  },
  rug_star: ({ o, w, d }: Ctx) => rug(o, 'rug_star', w, d, true),
  planet_stand: ({ o, out }: Ctx) => {
    mesh(cyl(0.16, 0.2, 0.05, 14), mat(C.walnut), 0, 0.025, 0, o);
    mesh(cyl(0.015, 0.015, 1.3, 6), brass(), 0, 0.67, 0, o);
    const arm = new THREE.Group();
    arm.position.y = 1.3;
    o.add(arm);
    const planets: Array<[number, number, number]> = [[0.3, 0.07, 0x4aaec9], [-0.25, 0.09, 0xd9895b], [0.05, 0.06, 0xe6b04a], [-0.1, 0.05, 0xb79be8]];
    planets.forEach(([x, r, col], i) => {
      mesh(cyl(0.004, 0.004, 0.3, 4), mat(C.white, 0.5), x, -0.15 - i * 0.05, i % 2 ? 0.15 : -0.12, arm);
      mesh(sph(r, 14), mat(col, 0.5), x, -0.32 - i * 0.05, i % 2 ? 0.15 : -0.12, arm);
    });
    mesh(cyl(0.008, 0.008, 0.6, 4), brass(), 0, 0, 0, arm).rotation.z = Math.PI / 2;
    mesh(tor(0.11, 0.012), mat(0xe6c27a, 0.4), -0.25, -0.37, -0.12, arm).rotation.x = 1.2;
    out.animate = (t) => (arm.rotation.y = t * 0.4);
  },
  folding_screen: ({ o, w }: Ctx) => {
    const panel = patternMat('starpanel', (c, s) => { const gr = c.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, '#1e2758'); gr.addColorStop(1, '#3a4a8a'); c.fillStyle = gr; c.fillRect(0, 0, s, s); c.fillStyle = '#f6e7a8'; for (let i = 0; i < 30; i++) { c.beginPath(); c.arc(((i * 37) % 127), ((i * 71) % 127), 1 + (i % 3), 0, 7); c.fill(); } c.beginPath(); c.arc(s * 0.7, s * 0.25, 10, 0, 7); c.fill(); });
    for (let i = 0; i < 3; i++) {
      const p = mesh(rbox(w * 0.3, 1.5, 0.04, 0.015), panel, -w * 0.3 + i * w * 0.3, 0.8, -0.2 + (i % 2) * 0.12, o);
      p.rotation.y = (i % 2 ? -1 : 1) * 0.35;
      mesh(rbox(w * 0.31, 0.06, 0.05, 0.015), mat(C.brass, 0.4, { metalness: 0.5 }), p.position.x, 1.56, p.position.z, o).rotation.y = p.rotation.y;
    }
  },
  comet_chair: ({ o, out }: Ctx) => {
    const shell = mesh(g('eggShell', () => { const geo = new THREE.SphereGeometry(0.42, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.72); geo.scale(1, 1.25, 1); return geo; }), mat(C.white, 0.35, { side: THREE.DoubleSide }), 0, 0.62, -0.04, o);
    shell.rotation.x = -Math.PI / 2 + 0.4;
    shell.rotation.order = 'YXZ';
    mesh(rbox(0.48, 0.1, 0.42, 0.05), mat(0x3a4a8a, 0.9), 0, 0.46, 0.06, o);
    mesh(cyl(0.04, 0.04, 0.3, 8), mat(C.iron, 0.4, { metalness: 0.5 }), 0, 0.2, 0, o);
    mesh(cyl(0.22, 0.24, 0.04, 16), mat(C.iron, 0.4, { metalness: 0.5 }), 0, 0.02, 0, o);
    out.seat = { y: 0.55, z: 0.06 };
  },
  star_jar: ({ o, glows, out }: Ctx) => {
    const glass = new THREE.MeshStandardMaterial({ color: 0xe8ecff, transparent: true, opacity: 0.3, roughness: 0.05 });
    mesh(cyl(0.07, 0.065, 0.18, 14), glass, 0, 0.09, 0, o).castShadow = false;
    mesh(cyl(0.06, 0.06, 0.03, 14), mat(0x3a4a8a, 0.6), 0, 0.195, 0, o);
    const gm = glowMat(0xfff2a0, 0xffe070, 0);
    glows.push(gm);
    for (let i = 0; i < 7; i++) mesh(g('crystalPt', () => new THREE.OctahedronGeometry(0.2, 0)), gm, Math.cos(i * 2.3) * 0.035, 0.04 + (i % 4) * 0.035, Math.sin(i * 2.3) * 0.035, o).scale.setScalar(0.22);
    out.lightPos = new THREE.Vector3(0, 0.1, 0);
  },
  // ---------------------------------------------------------------- extras for the original sets
  birdbath: ({ o }: Ctx) => {
    mesh(cyl(0.18, 0.22, 0.06, 14), mat(C.stone, 0.9), 0, 0.03, 0, o);
    mesh(cyl(0.07, 0.1, 0.65, 12), mat(C.stone, 0.9), 0, 0.38, 0, o);
    mesh(cyl(0.34, 0.24, 0.12, 20), mat(C.stone, 0.9), 0, 0.76, 0, o);
    mesh(cyl(0.3, 0.3, 0.01, 20), mat(0x7fc4d8, 0.1), 0, 0.82, 0, o);
    const bird = mesh(sph(0.05, 10), mat(C.sky, 0.6), 0.25, 0.88, 0, o);
    bird.scale.set(1.4, 1, 1);
    mesh(cone(0.012, 0.03, 6), mat(C.mustard, 0.5), 0.33, 0.9, 0, o).rotation.z = -Math.PI / 2;
  },
  wheelbarrow: ({ o, w }: Ctx) => {
    mesh(g('barrow', () => { const geo = new THREE.BoxGeometry(0.9, 0.3, 0.55, 1, 1, 1); return geo; }), mat(C.red, 0.6), -0.05, 0.42, 0, o);
    mesh(rbox(0.86, 0.06, 0.5, 0.02), mat(0x5a3a24, 1), -0.05, 0.56, 0, o);
    for (let i = 0; i < 7; i++) mesh(sph(0.08, 8), mat([C.rose, C.mustard, C.white, C.lilac][i % 4], 0.6), -0.4 + i * 0.12, 0.64, Math.sin(i * 2) * 0.12, o);
    mesh(cyl(0.16, 0.16, 0.06, 16), mat(0x333333, 0.6), 0.5, 0.16, 0, o).rotation.x = Math.PI / 2;
    mesh(cyl(0.02, 0.02, 0.5, 6), mat(C.iron, 0.5), 0.5, 0.16, 0, o).rotation.x = Math.PI / 2;
    for (const sz of [-1, 1]) {
      mesh(cyl(0.02, 0.02, 0.6, 6), mat(C.oak), -w * 0.4, 0.4, sz * 0.2, o).rotation.z = 1.2;
      mesh(cyl(0.02, 0.02, 0.28, 6), mat(C.oak), -0.3, 0.14, sz * 0.2, o);
    }
  },
  cactus: ({ o }: Ctx) => {
    pot2(o, 0, 0, 0.07, 0.08, 0xc8693e);
    mesh(cyl(0.04, 0.045, 0.18, 10), mat(0x5f9b45, 0.7), 0, 0.17, 0, o);
    mesh(sph(0.04, 10), mat(0x5f9b45, 0.7), 0, 0.26, 0, o);
    for (const sx of [-1, 1]) { const a = mesh(cyl(0.022, 0.022, 0.08, 8), mat(0x5f9b45, 0.7), sx * 0.05, 0.19, 0, o); a.rotation.z = sx * -0.8; }
    mesh(sph(0.018, 8), mat(C.pink, 0.5), 0, 0.3, 0, o);
  },
  bonsai: ({ o }: Ctx) => {
    mesh(rbox(0.26, 0.06, 0.16, 0.02), mat(0x3a4a8a, 0.4), 0, 0.03, 0, o);
    tube(o, [[0, 0.05, 0], [0.04, 0.12, 0], [-0.03, 0.2, 0.01], [0.02, 0.27, 0]], 0.018, mat(C.bark, 0.9));
    for (const [x, y, z, r] of [[0.06, 0.27, 0, 0.06], [-0.06, 0.24, 0.02, 0.05], [0.0, 0.32, -0.02, 0.055]] as Array<[number, number, number, number]>) mesh(sph(r, 10), mat(0x4f8f3a, 0.8), x, y, z, o).scale.y = 0.6;
  },
  birdhouse: ({ o }: Ctx) => {
    mesh(cyl(0.035, 0.04, 1.2, 8), mat(C.bark), 0, 0.6, 0, o);
    mesh(rbox(0.26, 0.28, 0.26, 0.02), mat(C.sky, 0.7), 0, 1.32, 0, o);
    for (const sx of [-1, 1]) { const r = mesh(rbox(0.2, 0.025, 0.32, 0.01), mat(C.red, 0.6), sx * 0.08, 1.52, 0, o); r.rotation.z = -sx * 0.7; }
    mesh(cyl(0.045, 0.045, 0.02, 12), mat(0x2a1a10, 1), 0, 1.34, 0.135, o).rotation.x = Math.PI / 2;
    mesh(cyl(0.008, 0.008, 0.06, 4), mat(C.oak), 0, 1.27, 0.16, o).rotation.x = Math.PI / 2;
  },
  fox: ({ o }: Ctx) => {
    const m = mat(C.carrot, 0.6);
    const b = mesh(sph(0.08, 12), m, 0, 0.08, 0, o);
    b.scale.set(1, 1.1, 1.3);
    mesh(sph(0.06, 12), m, 0, 0.18, 0.06, o);
    mesh(cone(0.03, 0.07, 8), mat(C.white, 0.6), 0, 0.17, 0.13, o).rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) mesh(cone(0.025, 0.06, 6), m, sx * 0.035, 0.25, 0.05, o);
    const tail = mesh(sph(0.05, 10), m, 0, 0.07, -0.12, o);
    tail.scale.set(0.8, 0.8, 1.8);
    mesh(sph(0.025, 8), mat(C.white, 0.6), 0, 0.08, -0.2, o);
  },
  cookie_jar: ({ o }: Ctx) => {
    const glass = new THREE.MeshStandardMaterial({ color: 0xf4fbff, transparent: true, opacity: 0.35, roughness: 0.05 });
    mesh(cyl(0.075, 0.075, 0.16, 16), glass, 0, 0.08, 0, o).castShadow = false;
    mesh(cyl(0.08, 0.08, 0.025, 16), mat(C.red, 0.5), 0, 0.17, 0, o);
    mesh(sph(0.02, 8), mat(C.red, 0.5), 0, 0.195, 0, o);
    for (let i = 0; i < 5; i++) mesh(cyl(0.04, 0.04, 0.012, 12), mat(0xd99a4e, 0.7), 0, 0.015 + i * 0.026, 0, o).rotation.x = (i % 2) * 0.3;
  },
  cupcake_tower: ({ o }: Ctx) => {
    for (let i = 0; i < 3; i++) {
      const r = 0.15 - i * 0.04;
      mesh(cyl(r, r, 0.01, 18), mat(C.white, 0.4), 0, 0.06 + i * 0.1, 0, o);
      const n = 6 - i * 2;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const rr = i === 2 ? 0 : r * 0.7;
        mesh(cyl(0.022, 0.018, 0.03, 8), mat(0xd99a4e, 0.7), Math.cos(a) * rr, 0.08 + i * 0.1, Math.sin(a) * rr, o);
        mesh(sph(0.024, 8), mat([C.pink, C.cream, C.sky][k % 3], 0.6), Math.cos(a) * rr, 0.105 + i * 0.1, Math.sin(a) * rr, o);
      }
    }
    mesh(cyl(0.008, 0.008, 0.25, 5), mat(C.white, 0.4), 0, 0.14, 0, o);
  },
  kettle: ({ o }: Ctx) => {
    const cu = mat(0xc87a4a, 0.3, { metalness: 0.7 });
    const b = mesh(sph(0.09, 16), cu, 0, 0.08, 0, o);
    b.scale.y = 0.8;
    mesh(cyl(0.04, 0.05, 0.03, 12), cu, 0, 0.15, 0, o);
    mesh(sph(0.015, 8), mat(0x222222, 0.4), 0, 0.17, 0, o);
    mesh(cyl(0.012, 0.02, 0.1, 8), cu, 0.1, 0.1, 0, o).rotation.z = -0.9;
    mesh(tor(0.06, 0.008, Math.PI), mat(0x222222, 0.4), 0, 0.15, 0, o);
  },
  jar_set: ({ o }: Ctx) => {
    const fills = [C.carrot, 0xe8dcc0, 0x7a4a2a];
    for (let i = 0; i < 3; i++) {
      const x = -0.1 + i * 0.1, h = 0.18 - i * 0.03;
      mesh(cyl(0.045, 0.045, h, 12), new THREE.MeshStandardMaterial({ color: 0xf4fbff, transparent: true, opacity: 0.35, roughness: 0.05 }), x, h / 2, 0, o).castShadow = false;
      mesh(cyl(0.04, 0.04, h * 0.7, 12), mat(fills[i], 0.8), x, h * 0.35, 0, o);
      mesh(cyl(0.048, 0.048, 0.02, 12), mat(C.oak), x, h + 0.01, 0, o);
    }
  },
  icebox: ({ o }: Ctx) => {
    mesh(rbox(0.66, 1.3, 0.56, 0.12), mat(0xe8f0f0, 0.4), 0, 0.68, -0.1, o);
    legs(o, 0.56, 0.46, 0.06, mat(C.iron, 0.4), 0.03);
    mesh(rbox(0.6, 0.02, 0.02, 0.005), mat(0x9aa0a8, 0.4), 0, 0.92, 0.19, o);
    for (const y of [1.1, 0.6]) mesh(rbox(0.04, 0.18, 0.04, 0.015), mat(C.brass, 0.3, { metalness: 0.6 }), 0.24, y, 0.2, o);
    mesh(sph(0.05, 10), mat(C.carrot, 0.5), -0.12, 1.15, 0.2, o).scale.z = 0.3;
  },
  ladder: ({ o }: Ctx) => {
    const m = mat(C.walnut);
    for (const sx of [-1, 1]) { const r = mesh(rbox(0.05, 1.9, 0.05, 0.015), m, sx * 0.2, 0.92, -0.2, o); r.rotation.x = 0.2; }
    for (let i = 0; i < 7; i++) mesh(rbox(0.42, 0.035, 0.05, 0.01), m, 0, 0.2 + i * 0.25, -0.2 - (0.2 + i * 0.25 - 0.92) * 0.2, o);
    for (const sx of [-1, 1]) mesh(cyl(0.04, 0.04, 0.03, 10), brass(), sx * 0.2, 0.02, 0.0, o).rotation.x = Math.PI / 2;
  },
  chess_table: ({ o }: Ctx) => {
    mesh(cyl(0.06, 0.1, 0.62, 10), mat(C.walnut), 0, 0.31, 0, o);
    mesh(cyl(0.25, 0.28, 0.04, 14), mat(C.walnut), 0, 0.02, 0, o);
    mesh(rbox(0.6, 0.05, 0.6, 0.02), mat(C.walnut), 0, 0.65, 0, o);
    mesh(rbox(0.44, 0.01, 0.44, 0.004), patternMat('chess', (c, s) => { const n = 8; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = (i + j) % 2 ? '#3a2a1e' : '#f1e4cf'; c.fillRect((i * s) / n, (j * s) / n, s / n, s / n); } }, 0.5), 0, 0.68, 0, o);
    for (let i = 0; i < 6; i++) mesh(cyl(0.012, 0.018, 0.05, 8), mat(i % 2 ? C.cream : 0x2a1a12, 0.4), -0.15 + (i % 3) * 0.15, 0.71, (i < 3 ? -1 : 1) * 0.16, o);
  },
  loom: ({ o, w }: Ctx) => {
    const m = mat(C.oak);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(rbox(0.06, 1.3, 0.06, 0.015), m, sx * w * 0.42, 0.65, sz * 0.25, o);
    for (const y of [0.4, 1.25]) mesh(cyl(0.035, 0.035, w * 0.86, 8), m, 0, y, 0.2, o).rotation.z = Math.PI / 2;
    mesh(rbox(w * 0.7, 0.75, 0.01, 0.003), patternMat('weave', (c, s) => { const cols = ['#e88a96', '#f6ecd6', '#8cc6e3', '#e6b04a']; for (let y = 0; y < s; y += 8) { c.fillStyle = cols[(y / 8) % 4]; c.fillRect(0, y, s, 8); } c.strokeStyle = 'rgba(255,255,255,.4)'; for (let x = 0; x < s; x += 4) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, s); c.stroke(); } }), 0, 0.82, 0.2, o);
    mesh(rbox(w * 0.84, 0.05, 0.5, 0.015), m, 0, 0.7, 0, o);
  },
  piano: ({ o, w, out }: Ctx) => {
    mesh(rbox(w * 0.92, 1.2, 0.5, 0.04), mat(0x3a2418, 0.35), 0, 0.62, -0.2, o);
    mesh(rbox(w * 0.9, 0.08, 0.3, 0.02), mat(0x3a2418, 0.35), 0, 0.72, 0.1, o);
    mesh(rbox(w * 0.84, 0.03, 0.16, 0.005), patternMat('keys', (c, s) => { c.fillStyle = '#fbf7ee'; c.fillRect(0, 0, s, s); for (let i = 0; i < 26; i++) { c.fillStyle = '#c9b89a'; c.fillRect((i * s) / 26, 0, 1, s); if ([0, 1, 3, 4, 5].includes(i % 7)) { c.fillStyle = '#1a1210'; c.fillRect((i * s) / 26 + s / 40, 0, s / 45, s * 0.6); } } }, 0.3), 0, 0.775, 0.12, o);
    for (const sx of [-1, 1]) mesh(rbox(0.06, 0.7, 0.1, 0.02), mat(0x3a2418, 0.35), sx * w * 0.43, 0.35, 0.18, o);
    for (let i = 0; i < 2; i++) candle(o, -0.6 + i * 1.2, 1.22, -0.25, 0.12, []);
    mesh(rbox(0.6, 0.05, 0.34, 0.02), mat(0x3a2418, 0.35), 0, 0.42, 0.55, o);
    legs(o, 0.56, 0.3, 0.4, mat(0x3a2418, 0.35), 0.025);
    void out;
  },
  bean_bag: ({ o, out }: Ctx) => {
    const b = mesh(sph(0.36, 18), mat(C.mustard, 1), 0, 0.26, 0, o);
    b.scale.set(1, 0.72, 1);
    const back = mesh(sph(0.28, 14), mat(C.mustard, 1), 0, 0.46, -0.16, o);
    back.scale.set(1.1, 0.9, 0.6);
    out.seat = { y: 0.4, z: 0.04 };
  },
  floor_cushions: ({ o, w, out }: Ctx) => {
    const cols = [C.rose, C.teal, C.mustard];
    for (let i = 0; i < 3; i++) {
      const c = mesh(rbox(0.55, 0.16, 0.55, 0.08), mat(cols[i], 1), -w * 0.28 + i * w * 0.28, 0.08 + (i === 1 ? 0.15 : 0), i === 1 ? 0.02 : 0, o);
      c.rotation.y = (i - 1) * 0.3;
      mesh(sph(0.03, 8), mat(C.cream, 0.8), c.position.x, c.position.y + 0.085, c.position.z, o);
    }
    out.seat = { y: 0.25, z: 0 };
  },
  aquarium: ({ o, w, glows, out }: Ctx) => {
    mesh(rbox(w * 0.9, 0.5, 0.5, 0.03), mat(C.walnut), 0, 0.25, -0.12, o);
    const glass = new THREE.MeshStandardMaterial({ color: 0xdff4f8, transparent: true, opacity: 0.25, roughness: 0.05 });
    mesh(rbox(w * 0.86, 0.55, 0.42, 0.01), glass, 0, 0.78, -0.12, o).castShadow = false;
    const water = glowMat(0x4fb0c8, 0x2a8ab0, 0, 0.5);
    water.transparent = true;
    water.opacity = 0.55;
    glows.push(water);
    mesh(rbox(w * 0.82, 0.46, 0.38, 0.01), water, 0, 0.75, -0.12, o).castShadow = false;
    mesh(rbox(w * 0.82, 0.05, 0.38, 0.01), mat(0xe8d8a8, 1), 0, 0.53, -0.12, o);
    const fish: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const f = mesh(sph(0.035, 10), mat([C.carrot, C.mustard, C.sky, C.pink][i], 0.4), 0, 0.7 + i * 0.05, -0.12, o);
      f.scale.set(1.6, 1, 0.6);
      fish.push(f);
    }
    for (let i = 0; i < 5; i++) mesh(cyl(0.01, 0.012, 0.2 + (i % 3) * 0.08, 5), mat(0x4f8f3a, 0.7), -0.7 + i * 0.35, 0.65, -0.18, o).rotation.z = Math.sin(i) * 0.2;
    mesh(rbox(w * 0.9, 0.06, 0.48, 0.02), mat(C.walnut), 0, 1.07, -0.12, o);
    out.lightPos = new THREE.Vector3(0, 0.8, 0.1);
    out.animate = (t) => fish.forEach((f, i) => { f.position.x = Math.sin(t * (0.4 + i * 0.13) + i * 2) * w * 0.33; f.rotation.y = Math.cos(t * (0.4 + i * 0.13) + i * 2) > 0 ? 0 : Math.PI; });
  },
  laundry: ({ o }: Ctx) => {
    mesh(cyl(0.22, 0.18, 0.36, 16), mat(0xc9a06a, 0.95), 0, 0.18, 0, o);
    mesh(tor(0.22, 0.025), mat(0xb08a58, 0.95), 0, 0.36, 0, o).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) mesh(sph(0.13, 10), mat([C.sky, C.pink, C.white][i], 1), Math.cos(i * 2.1) * 0.08, 0.38, Math.sin(i * 2.1) * 0.08, o).scale.y = 0.5;
  },
  frog_fountain: ({ o }: Ctx) => {
    mesh(cyl(0.42, 0.46, 0.22, 20), mat(C.stone, 0.9), 0, 0.11, 0, o);
    mesh(cyl(0.37, 0.37, 0.01, 20), mat(0x5fb0c0, 0.1, { emissive: 0x1a4a50, emissiveIntensity: 0.4 }), 0, 0.2, 0, o);
    const fr = mat(0x6fae4a, 0.5);
    const b = mesh(sph(0.14, 14), fr, 0, 0.32, 0, o);
    b.scale.set(1.2, 0.85, 1);
    for (const sx of [-1, 1]) {
      mesh(sph(0.05, 10), fr, sx * 0.07, 0.43, 0.06, o);
      mesh(sph(0.025, 8), mat(0x111111, 0.3), sx * 0.07, 0.45, 0.1, o);
    }
    const spout = new THREE.MeshStandardMaterial({ color: 0xbfeaf4, transparent: true, opacity: 0.6, roughness: 0.05 });
    tube(o, [[0, 0.36, 0.13], [0, 0.42, 0.25], [0, 0.3, 0.33], [0, 0.2, 0.36]], 0.012, spout);
    mesh(cyl(0.08, 0.08, 0.01, 12), mat(0x4f8f3a, 0.6), -0.2, 0.21, -0.12, o);
  },
  stone_bench: ({ o, w, out }: Ctx) => {
    const st = mat(C.stone, 0.95);
    mesh(rbox(w * 0.85, 0.12, 0.42, 0.05), st, 0, 0.42, 0, o);
    for (const sx of [-1, 1]) mesh(rbox(0.22, 0.38, 0.36, 0.05), st, sx * w * 0.32, 0.19, 0, o);
    for (let i = 0; i < 5; i++) mesh(sph(0.08, 8), mat(C.moss, 1), -0.6 + i * 0.3, 0.48, Math.sin(i) * 0.12, o).scale.y = 0.35;
    out.seat = { y: 0.5, z: 0 };
  },
  trophy_cup: ({ o, def }: Ctx) => {
    const col = def.id.endsWith('gold') ? 0xf1c75a : def.id.endsWith('silver') ? 0xd8dde4 : 0xc88a52;
    const m = mat(col, 0.3, { metalness: 0.65 });
    mesh(rbox(0.3, 0.08, 0.3, 0.03), mat(C.walnut), 0, 0.04, 0, o);
    mesh(cyl(0.04, 0.06, 0.16, 12), m, 0, 0.16, 0, o);
    mesh(cyl(0.16, 0.06, 0.22, 20), m, 0, 0.35, 0, o);
    for (const sx of [-1, 1]) mesh(tor(0.06, 0.015), m, sx * 0.17, 0.36, 0, o).rotation.y = Math.PI / 2;
  },
  fish_trophy: ({ o, def }: Ctx) => {
    const f = FISH_BY_ID[def.id.replace(/^trophy_/, '')];
    const toNum = (c: string | undefined, fb: number) => { try { return c && c.startsWith('#') ? new THREE.Color(c).getHex() : fb; } catch { return fb; } };
    mesh(rbox(0.12, 0.3, 0.12, 0.03), mat(C.walnut), 0, 0.15, -0.05, o);
    mesh(rbox(0.5, 0.34, 0.05, 0.04), mat(C.walnut), 0, 0.46, -0.08, o);
    const body = mesh(sph(0.12, 14), mat(toNum(f?.colors.body, 0x8fb1c0), 0.5), 0, 0.46, -0.02, o);
    body.scale.set(1.6, 0.8, 0.5);
    const tail = mesh(g('fishTail', () => new THREE.ConeGeometry(0.08, 0.14, 3)), mat(toNum(f?.colors.fin, 0x6a90a8), 0.5), -0.24, 0.46, -0.02, o);
    tail.rotation.z = Math.PI / 2;
    mesh(sph(0.018, 8), mat(0x2a2230, 0.3), 0.13, 0.49, 0.03, o);
    mesh(rbox(0.22, 0.05, 0.02, 0.01), brass(), 0, 0.33, -0.05, o);
  },
  crystal_shelf: ({ o, w, d }: Ctx) => {
    const m = mat(0x9a7bd8, 0.2, { metalness: 0.2, emissive: 0x24104a });
    for (let i = 0; i < 3; i++) mesh(rbox(w * 0.86, 0.05, d * 0.42, 0.02), m, 0, 0.3 + i * 0.3, -0.25, o);
    for (const sx of [-1, 1]) mesh(g('crystalPt', () => new THREE.OctahedronGeometry(0.2, 0)), m, sx * w * 0.44, 0.5, -0.25, o).scale.set(0.35, 2.8, 0.35);
    for (let i = 0; i < 4; i++) mesh(g('crystalPt', () => new THREE.OctahedronGeometry(0.2, 0)), mat([0xb79be8, 0x8fd0ff, 0xff9ad8, 0xb79be8][i], 0.15, { emissive: 0x2a1450 }), -0.5 + i * 0.33, 0.42 + (i % 2) * 0.3, -0.25, o).scale.set(0.3, 0.6, 0.3);
  },
} as Record<string, Builder>);
void tor2;

// ----------------------------------------------------------------------------
// public API
// ----------------------------------------------------------------------------
const LIGHT_COLOR: Record<string, number> = {
  lamp_mushroom: 0xffa27a,
  mini_mushroom: 0x7ff0c0,
  lamp_crystal: 0xb48cff,
  orb: 0xa8c4ff,
  firefly_jar: 0xe8ff80,
  oven: 0xff8a3a,
  stove: 0xff8a3a,
  fireplace: 0xff8a3a,
  table_geode: 0xb48cff,
  rug_moss: 0x60e0a0,
};

export function buildFurniture(itemId: string): FurnitureModel {
  const def = FURNITURE_BY_ID[itemId];
  const o = new THREE.Group();
  o.name = itemId;
  const glows: THREE.MeshStandardMaterial[] = [];
  const out: Partial<FurnitureModel> = {};
  const build = def ? B[def.model] : undefined;
  const saved: Record<string, number> = {};
  if (def?.tint) for (const [k, v] of Object.entries(def.tint)) { saved[k] = C[k]; C[k] = v; }
  try {
    if (build) build({ o, w: def.w, d: def.d, def, glows, out });
  } finally {
    Object.assign(C, saved);
  }
  if (!build) mesh(rbox(0.6, 0.6, 0.6, 0.08), mat(C.oak), 0, 0.3, 0, o);
  const model: FurnitureModel = {
    group: o,
    glowMats: glows,
    glowColor: LIGHT_COLOR[def?.model ?? ''] ?? 0xffc46a,
    lightPos: out.lightPos,
    seat: out.seat,
    animate: out.animate,
  };
  setFurnitureLit(model, false);
  return model;
}

/** Turn a lamp's glow parts on/off (does not add a scene light). */
export function setFurnitureLit(m: FurnitureModel, on: boolean) {
  for (const gm of m.glowMats) {
    if (gm.transparent && gm.opacity < 1 && gm.color.getHex() === 0xffffff) continue; // bubbles handled by animate
    gm.emissiveIntensity = on ? (gm.userData.on ?? 1.7) : 0.12;
  }
}

/** Placement transform: footprint min-corner (x, z) in cells, rotation 0..3. */
export function placementTransform(def: FurnitureDef, x: number, z: number, rot: number) {
  const fp = footprint(def, rot);
  return { cx: x + fp.w / 2, cz: z + fp.d / 2, yaw: -rot * (Math.PI / 2) };
}

export function disposeFurniture(m: FurnitureModel) {
  // geometries & most materials are shared through the caches; only glow materials are per-instance
  m.glowMats.forEach((gm) => gm.dispose());
}

// ----------------------------------------------------------------------------
// thumbnails (small offscreen renderer, cached data URLs)
// ----------------------------------------------------------------------------
const thumbCache = new Map<string, string>();
let thumbRenderer: THREE.WebGLRenderer | null = null;
let thumbScene: THREE.Scene | null = null;
let thumbCam: THREE.PerspectiveCamera | null = null;
let thumbIdle: ReturnType<typeof setTimeout> | null = null;
const THUMB = 112;

function ensureThumbRig() {
  if (thumbRenderer) return;
  thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  thumbRenderer.setPixelRatio(1);
  thumbRenderer.setSize(THUMB, THUMB, false);
  thumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
  thumbRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  thumbRenderer.toneMappingExposure = 1.15;
  thumbScene = new THREE.Scene();
  thumbScene.add(new THREE.HemisphereLight(0xfff4e0, 0x9a8a70, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2, 4, 3);
  thumbScene.add(key);
  thumbCam = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
}
function releaseThumbRigSoon() {
  if (thumbIdle) clearTimeout(thumbIdle);
  thumbIdle = setTimeout(() => {
    thumbRenderer?.dispose();
    thumbRenderer?.forceContextLoss();
    thumbRenderer = null;
    thumbScene = null;
    thumbCam = null;
  }, 5000);
}

export function furnitureThumbnail(itemId: string): string {
  const hit = thumbCache.get(itemId);
  if (hit) return hit;
  try {
    ensureThumbRig();
    const m = buildFurniture(itemId);
    if (FURNITURE_BY_ID[itemId]?.light) setFurnitureLit(m, true);
    m.animate?.(1.3, true);
    thumbScene!.add(m.group);
    const box = new THREE.Box3().setFromObject(m.group);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.x, size.y * 1.1, size.z) * 0.62 + 0.04;
    const dist = radius / Math.tan((thumbCam!.fov * Math.PI) / 360);
    const dir = new THREE.Vector3(0.75, 0.62, 1).normalize();
    thumbCam!.position.copy(center).addScaledVector(dir, dist);
    thumbCam!.lookAt(center);
    thumbRenderer!.render(thumbScene!, thumbCam!);
    const url = thumbRenderer!.domElement.toDataURL('image/png');
    thumbScene!.remove(m.group);
    disposeFurniture(m);
    thumbCache.set(itemId, url);
    releaseThumbRigSoon();
    return url;
  } catch {
    return '';
  }
}

/** Swatch image for wallpapers & floors. */
export function finishSwatch(id: string): string {
  const k = 'sw_' + id;
  const hit = thumbCache.get(k);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 96;
  const c = cv.getContext('2d')!;
  drawFinish(c, id, 96);
  const url = cv.toDataURL('image/png');
  thumbCache.set(k, url);
  return url;
}

/** Shared painter for wall & floor textures (also used by the 3D rooms). */
export function drawFinish(c: CanvasRenderingContext2D, id: string, s: number) {
  const fill = (col: string) => { c.fillStyle = col; c.fillRect(0, 0, s, s); };
  const noise = (alpha: number, n = 260) => {
    for (let i = 0; i < n; i++) {
      c.fillStyle = `rgba(${i % 2 ? '255,255,255' : '60,40,20'},${alpha})`;
      c.fillRect(((i * 7919) % 997) / 997 * s, ((i * 104729) % 991) / 991 * s, 2, 2);
    }
  };
  switch (id) {
    case 'wall_dirt': fill('#9a7150'); noise(0.12, 400); for (let i = 0; i < 12; i++) { c.fillStyle = 'rgba(70,45,28,.35)'; c.beginPath(); c.ellipse(((i * 37) % 97) / 97 * s, ((i * 61) % 89) / 89 * s, 5, 3, i, 0, 7); c.fill(); } break;
    case 'floor_dirt': fill('#86603f'); noise(0.14, 500); break;
    case 'wall_cream_stripe': fill('#f6ecd6'); c.fillStyle = '#ecd2b6'; for (let x = 0; x < s; x += s / 8) c.fillRect(x, 0, s / 16, s); break;
    case 'wall_ivy': fill('#e8f0d6'); c.strokeStyle = '#6fa15a'; c.lineWidth = 2; for (let x = 8; x < s; x += s / 4) { c.beginPath(); for (let y = 0; y <= s; y += 4) c.lineTo(x + Math.sin(y / 9) * 6, y); c.stroke(); for (let y = 6; y < s; y += 14) { c.fillStyle = '#5f9b45'; c.beginPath(); c.ellipse(x + Math.sin(y / 9) * 6 + 5, y, 5, 3, 0.6, 0, 7); c.fill(); } } break;
    case 'wall_mushroom_dots': fill('#fbe9dc'); for (let i = 0; i < 16; i++) { const x = (i % 4) * (s / 4) + (Math.floor(i / 4) % 2) * (s / 8) + 10, y = Math.floor(i / 4) * (s / 4) + 14; c.fillStyle = '#d6453a'; c.beginPath(); c.arc(x, y, 7, Math.PI, 0); c.fill(); c.fillStyle = '#f6ecd6'; c.fillRect(x - 2, y, 4, 6); } break;
    case 'wall_wood_panel': fill('#b07a4a'); for (let x = 0; x < s; x += s / 6) { c.fillStyle = 'rgba(80,50,30,.4)'; c.fillRect(x, 0, 2, s); c.fillStyle = 'rgba(255,220,170,.15)'; c.fillRect(x + 3, 0, 3, s); } c.fillStyle = '#80522f'; c.fillRect(0, s * 0.62, s, 5); break;
    case 'wall_bluebell': fill('#eef3fb'); for (let i = 0; i < 18; i++) { c.fillStyle = '#7f95d8'; const x = ((i * 41) % 97) / 97 * s, y = ((i * 67) % 89) / 89 * s; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + k * 3, y + k * 4, 3, 0, 7); c.fill(); } c.strokeStyle = '#6fa15a'; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 2, y + 14); c.stroke(); } break;
    case 'wall_stone': case 'floor_cobble': fill('#8a8378'); for (let i = 0; i < 30; i++) { c.fillStyle = ['#b0a798', '#a39a8c', '#c2b9aa'][i % 3]; c.beginPath(); c.ellipse(((i * 37) % 97) / 97 * s, ((i * 53) % 89) / 89 * s, 10, 7, i, 0, 7); c.fill(); } break;
    case 'wall_starry': fill('#2c3466'); for (let i = 0; i < 40; i++) { c.fillStyle = i % 5 ? '#f6e7a8' : '#ffffff'; c.beginPath(); c.arc(((i * 37) % 97) / 97 * s, ((i * 71) % 89) / 89 * s, 1 + (i % 3), 0, 7); c.fill(); } c.fillStyle = '#f6e7a8'; c.beginPath(); c.arc(s * 0.75, s * 0.25, 8, 0, 7); c.fill(); c.fillStyle = '#2c3466'; c.beginPath(); c.arc(s * 0.78, s * 0.22, 7, 0, 7); c.fill(); break;
    case 'wall_gingham': fill('#fff5ea'); c.fillStyle = 'rgba(230,120,90,.35)'; for (let x = 0; x < s; x += 12) c.fillRect(x, 0, 6, s); for (let y = 0; y < s; y += 12) c.fillRect(0, y, s, 6); break;
    case 'wall_crystal': { const gr = c.createLinearGradient(0, 0, s, s); gr.addColorStop(0, '#e9dcff'); gr.addColorStop(0.5, '#b79be8'); gr.addColorStop(1, '#f4ecff'); c.fillStyle = gr; c.fillRect(0, 0, s, s); c.strokeStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo((i * s) / 8, 0); c.lineTo((i * s) / 8 + 20, s); c.stroke(); } break; }
    case 'wall_gold_damask': fill('#7a2e3a'); c.fillStyle = '#e6c25a'; for (let i = 0; i < 9; i++) { const x = (i % 3) * (s / 3) + s / 6, y = Math.floor(i / 3) * (s / 3) + s / 6; c.beginPath(); c.ellipse(x, y, 7, 12, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(x, y, 12, 4, 0, 0, 7); c.fill(); } break;
    case 'floor_planks': fill('#c99a62'); for (let y = 0; y < s; y += s / 6) { c.fillStyle = 'rgba(90,55,30,.45)'; c.fillRect(0, y, s, 2); const off = ((y / (s / 6)) % 2) * (s / 2); c.fillRect(off + s / 3, y, 2, s / 6); c.fillStyle = 'rgba(255,230,180,.12)'; c.fillRect(0, y + 4, s, 3); } break;
    case 'floor_moss': fill('#6fa15a'); noise(0.18, 700); break;
    case 'floor_checker': { const n = 6; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = (i + j) % 2 ? '#f3ead8' : '#d4836a'; c.fillRect((i * s) / n, (j * s) / n, s / n, s / n); } break; }
    case 'floor_straw': fill('#e2c27a'); c.strokeStyle = 'rgba(150,110,50,.5)'; for (let i = 0; i < s; i += 6) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 12, s); c.stroke(); } break;
    case 'floor_mushroom': fill('#f1dcc6'); for (let i = 0; i < 12; i++) { c.fillStyle = 'rgba(214,69,58,.55)'; c.beginPath(); c.arc(((i * 37) % 97) / 97 * s, ((i * 61) % 89) / 89 * s, 8, 0, 7); c.fill(); } break;
    case 'floor_crystal': { fill('#cdb8f4'); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.5; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(0, (i * s) / 6); c.lineTo(s, (i * s) / 6 + s / 6); c.stroke(); c.beginPath(); c.moveTo((i * s) / 6, 0); c.lineTo((i * s) / 6 - s / 6, s); c.stroke(); } break; }
    case 'floor_gilded': fill('#b8863a'); for (let y = 0; y < s; y += s / 8) for (let x = 0; x < s; x += s / 4) { c.fillStyle = ((x + y) / (s / 8)) % 2 ? '#d9a84a' : '#a8762e'; c.fillRect(x + (((y / (s / 8)) % 2) * s) / 8, y, s / 4 - 2, s / 8 - 2); } break;
    case 'wall_seashell': fill('#f2f7f8'); c.fillStyle = '#bfe0ec'; for (let x = 0; x < s; x += s / 6) c.fillRect(x, 0, s / 12, s); for (let i = 0; i < 6; i++) { const x = ((i * 41) % 97) / 97 * s, y = ((i * 67) % 89) / 89 * s; c.fillStyle = '#f6d6c8'; c.beginPath(); c.arc(x, y, 6, Math.PI, 0); c.fill(); c.strokeStyle = '#e8b4a0'; for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + k * 2.5, y - 6); c.stroke(); } } break;
    case 'wall_candy': fill('#fff6f2'); c.fillStyle = '#d6453a'; for (let x = -s; x < s * 2; x += 16) { c.save(); c.translate(x, 0); c.transform(1, 0, 0.5, 1, 0, 0); c.fillRect(0, 0, 7, s); c.restore(); } break;
    case 'wall_clouds': { const gr = c.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, '#bfe0f2'); gr.addColorStop(1, '#e8f4fb'); c.fillStyle = gr; c.fillRect(0, 0, s, s); c.fillStyle = '#ffffff'; for (let i = 0; i < 6; i++) { const x = ((i * 41) % 97) / 97 * s, y = ((i * 67) % 89) / 89 * s; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + k * 7, y - (k === 1 ? 4 : 0), 7, 0, 7); c.fill(); } } c.fillStyle = '#f6e7a8'; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(((i * 53) % 97) / 97 * s, ((i * 29) % 89) / 89 * s, 1.8, 0, 7); c.fill(); } break; }
    case 'wall_terracotta': fill('#d9876a'); noise(0.1, 300); c.fillStyle = 'rgba(255,240,220,.18)'; for (let y = 0; y < s; y += 10) c.fillRect(0, y, s, 3); break;
    case 'wall_moonphase': fill('#26306a'); c.fillStyle = '#f6e7a8'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = (i + 0.5) * (s / 4), y = (j + 0.5) * (s / 4); c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); c.fillStyle = '#26306a'; c.beginPath(); c.arc(x + ((i + j) % 4) * 3 - 4, y, 7, 0, 7); c.fill(); c.fillStyle = '#f6e7a8'; } break;
    case 'wall_rose_toile': fill('#fbf0ee'); c.strokeStyle = '#d97a8a'; c.lineWidth = 1.5; for (let i = 0; i < 8; i++) { const x = ((i * 41) % 97) / 97 * s, y = ((i * 67) % 89) / 89 * s; for (let r = 3; r < 9; r += 2.5) { c.beginPath(); c.arc(x, y, r, i, i + 5); c.stroke(); } c.strokeStyle = '#8fb36e'; c.beginPath(); c.moveTo(x, y + 8); c.quadraticCurveTo(x + 6, y + 14, x + 12, y + 12); c.stroke(); c.strokeStyle = '#d97a8a'; } break;
    case 'wall_mint_scallop': fill('#e4f5ee'); c.fillStyle = '#bfe6d6'; for (let y = 0; y < s + 8; y += 12) for (let x = ((y / 12) % 2) * 8; x < s + 8; x += 16) { c.beginPath(); c.arc(x, y, 8, 0, Math.PI); c.fill(); } break;
    case 'wall_birch': fill('#f1ece2'); for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(40,35,30,.7)'; c.fillRect(((i * 37) % 127) / 127 * s, ((i * 71) % 125) / 125 * s, 6 + (i % 4) * 3, 2); } c.fillStyle = 'rgba(0,0,0,.06)'; for (let x = 0; x < s; x += s / 4) c.fillRect(x, 0, 2, s); break;
    case 'floor_sand': fill('#e6d2a8'); for (let y = 0; y < s; y += s / 6) { c.fillStyle = 'rgba(150,120,80,.35)'; c.fillRect(0, y, s, 2); } noise(0.12, 300); break;
    case 'floor_plaid': fill('#b8323a'); c.fillStyle = 'rgba(30,70,40,.5)'; for (let x = 0; x < s; x += 24) c.fillRect(x, 0, 10, s); for (let y = 0; y < s; y += 24) c.fillRect(0, y, s, 10); c.fillStyle = 'rgba(255,230,160,.5)'; for (let x = 4; x < s; x += 24) c.fillRect(x + 12, 0, 1, s); break;
    case 'floor_soft': fill('#f3e8f0'); noise(0.08, 500); c.fillStyle = 'rgba(191,224,242,.5)'; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(((i * 41) % 97) / 97 * s, ((i * 67) % 89) / 89 * s, 9, 0, 7); c.fill(); } break;
    case 'floor_terracotta': { const n = 4; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = ['#c46e48', '#b8613e', '#cf7a52'][(i * 3 + j) % 3]; c.fillRect((i * s) / n + 1, (j * s) / n + 1, s / n - 2, s / n - 2); } c.globalCompositeOperation = 'destination-over'; c.fillStyle = '#e8d5bf'; c.fillRect(0, 0, s, s); c.globalCompositeOperation = 'source-over'; break; }
    case 'floor_night': fill('#2c3050'); for (let y = 0; y < s; y += s / 6) { c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, y, s, 2); } c.fillStyle = '#f6e7a8'; for (let i = 0; i < 14; i++) c.fillRect(((i * 37) % 127) / 127 * s, ((i * 71) % 125) / 125 * s, 2, 2); break;
    case 'floor_herringbone': fill('#9a6a40'); for (let y = -8; y < s + 8; y += 8) for (let x = 0; x < s; x += 16) { c.fillStyle = ((x + y) / 8) % 2 ? '#c99a62' : '#b07a4a'; c.save(); c.translate(x, y); c.rotate(((x / 16) % 2 ? 1 : -1) * Math.PI / 4); c.fillRect(0, 0, 14, 6); c.restore(); } break;
    case 'floor_hex': fill('#d8e8ec'); c.strokeStyle = '#9fbac4'; c.lineWidth = 1.5; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const x = i * 16 + (j % 2) * 8, y = j * 14; c.beginPath(); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + Math.PI / 6; c.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); } c.closePath(); c.stroke(); } break;
    case 'floor_flagstone': fill('#6fa15a'); for (let i = 0; i < 14; i++) { c.fillStyle = ['#b0a798', '#a39a8c', '#c2b9aa'][i % 3]; c.beginPath(); c.ellipse(((i * 37) % 97) / 97 * s, ((i * 53) % 89) / 89 * s, 13, 10, i, 0, 7); c.fill(); } break;
    default: fill('#999');
  }
}
