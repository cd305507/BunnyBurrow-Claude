// The Bramble River: one smooth closed loop shared by the water surface, the
// carved banks, the current, boats, swimming and the map.
//
// Downstream order: Bramble Falls pool (NW hills) → Whispering Woods (mossy log
// bridges, narrow rapids) → north of the village → the old Babbling Brook
// course past both village bridges, the waterwheel and the market dock → the
// little Brook Falls drop → a side channel into Dragonfly Pond → wide meadow
// bends with sandbars → southern rapids → the Glowcap Tunnel → the calm western
// backwater, which climbs back up to the top of Bramble Falls.

import { warpPoint } from './layoutWarp';

export type RiverFeature = 'calm' | 'fast' | 'rapids' | 'tunnel';

interface ControlPoint {
  x: number;
  z: number;
  hw: number; // half width of open water (m)
  current: number; // downstream push (m/s); 0 = still water
  lvl: number; // water surface height (authored so the river runs downhill)
  feature?: RiverFeature;
}

// Old brook course through the village, so both existing bridges stay put.
const oldBrookX = (z: number) => 26 + Math.sin(z * 0.045) * 9 + Math.cos(z * 0.02) * 4;

const CONTROL: ControlPoint[] = [
  { x: -101, z: -83, hw: 7.0, current: 1.6, feature: 'calm', lvl: 0.9 }, // Bramble Falls plunge pool
  { x: -86, z: -72, hw: 6.0, current: 2.6, lvl: 0.8 },
  { x: -70, z: -79, hw: 5.2, current: 3.2, lvl: 0.7 }, // mossy log bridge
  { x: -54, z: -74, hw: 4.4, current: 4.6, feature: 'fast', lvl: 0.6 },
  { x: -38, z: -66, hw: 4.3, current: 5.4, feature: 'rapids', lvl: 0.5 },
  { x: -22, z: -66, hw: 4.6, current: 4.6, feature: 'rapids', lvl: 0.4 }, // second log bridge
  { x: -6, z: -72, hw: 5.6, current: 3.2, lvl: 0.3 },
  { x: 10, z: -72, hw: 5.6, current: 2.6, lvl: 0.2 },
  { x: 20, z: -62, hw: 5.0, current: 2.4, lvl: 0.15 },
  { x: oldBrookX(-50), z: -50, hw: 4.5, current: 2.2, lvl: 0.1 }, // North Orchard footbridge
  { x: oldBrookX(-38), z: -38, hw: 4.8, current: 2.0, lvl: 0.05 },
  { x: oldBrookX(-26) + 3.5, z: -26, hw: 4.6, current: 1.8, lvl: 0.0 }, // stone bridge + waterwheel
  { x: oldBrookX(-14) + 3.5, z: -14, hw: 4.4, current: 1.8, lvl: -0.05 },
  { x: oldBrookX(-4), z: -4, hw: 4.5, current: 1.8, lvl: -0.1 }, // main village footbridge
  { x: oldBrookX(8), z: 8, hw: 5.2, current: 1.8, lvl: -0.15 }, // riverside market dock
  { x: oldBrookX(20), z: 20, hw: 5.2, current: 2.0, lvl: -0.25 }, // pond-path footbridge
  { x: oldBrookX(30), z: 30, hw: 5.0, current: 2.6, lvl: -0.35 },
  { x: 40, z: 40, hw: 5.6, current: 3.0, lvl: -1.6 }, // Brook Falls drop
  { x: 48, z: 54, hw: 7.0, current: 1.4, feature: 'calm', lvl: -1.5 },
  { x: 50, z: 72, hw: 7.0, current: 1.2, feature: 'calm', lvl: -1.8 }, // sandbars
  { x: 40, z: 90, hw: 6.4, current: 1.6, feature: 'calm', lvl: -2.0 },
  { x: 24, z: 102, hw: 4.6, current: 4.4, feature: 'fast', lvl: -2.1 },
  { x: 6, z: 110, hw: 4.4, current: 5.2, feature: 'rapids', lvl: -2.2 },
  { x: -14, z: 114, hw: 4.8, current: 4.2, feature: 'rapids', lvl: -2.3 },
  { x: -34, z: 116, hw: 5.0, current: 2.6, feature: 'tunnel', lvl: -2.35 }, // Glowcap Tunnel
  { x: -54, z: 112, hw: 5.0, current: 2.4, feature: 'tunnel', lvl: -2.4 },
  { x: -74, z: 104, hw: 6.4, current: 1.6, lvl: -2.4 },
  { x: -94, z: 90, hw: 7.0, current: 1.0, feature: 'calm', lvl: -2.1 },
  { x: -110, z: 66, hw: 7.0, current: 0.25, feature: 'calm', lvl: -1.6 },
  { x: -120, z: 36, hw: 7.0, current: 0.2, feature: 'calm', lvl: -1.0 },
  { x: -123, z: 4, hw: 6.6, current: 0.2, feature: 'calm', lvl: -0.3 },
  { x: -121, z: -28, hw: 6.2, current: 0.3, feature: 'calm', lvl: 0.6 },
  { x: -116, z: -54, hw: 5.6, current: 1.4, lvl: 1.8 },
  { x: -110, z: -70, hw: 5.0, current: 2.6, lvl: 3.3 }, // lip of Bramble Falls
];

const DROP_SAMPLE_Z = 36; // the little Brook Falls jump in the meadows
const STEP = 1.0; // metres between river samples

export interface RiverSample {
  x: number;
  z: number;
  tx: number; // unit tangent (downstream)
  tz: number;
  s: number; // distance downstream from the plunge pool
  hw: number;
  current: number;
  feature: RiverFeature;
  y: number; // water surface height
}

export const RIVER: RiverSample[] = [];
export let RIVER_LENGTH = 0;
export let FALLS_INDEX = 0; // last sample (top of Bramble Falls)
export let DROP_INDEX = 0; // first sample below the Brook Falls drop

// Side channel from the river into Dragonfly Pond (its own short polyline).
export const POND_CHANNEL: RiverSample[] = [];

// ---------- spline sampling ----------
function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function sampleLoop(): void {
  // the river follows the downtown spread like everything else
  for (const c of CONTROL) { const w = warpPoint(c.x, c.z); c.x = w.x; c.z = w.z; }
  const n = CONTROL.length;
  const dense: Array<{ x: number; z: number; hw: number; current: number; lvl: number; feature: RiverFeature }> = [];
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i], p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    const steps = 40;
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      dense.push({
        x: catmull(p0.x, p1.x, p2.x, p3.x, t),
        z: catmull(p0.z, p1.z, p2.z, p3.z, t),
        hw: p1.hw + (p2.hw - p1.hw) * t,
        current: p1.current + (p2.current - p1.current) * t,
        // Bramble Falls: the last stretch holds the lip's height, then pours into the pool halfway
        lvl: i === n - 1 ? (t < 0.5 ? p1.lvl : p2.lvl) : p1.lvl + (p2.lvl - p1.lvl) * t,
        feature: (t < 0.5 ? p1.feature : p2.feature) ?? (p1.feature === p2.feature ? p1.feature ?? 'calm' : 'calm'),
      });
    }
  }
  // Even spacing by arc length; the loop is cut open at the falls (last → first).
  let acc = 0, s = 0;
  RIVER.push({ ...dense[0], tx: 0, tz: 0, s: 0, y: dense[0].lvl });
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1], b = dense[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    acc += seg;
    s += seg;
    while (acc >= STEP) {
      acc -= STEP;
      const u = 1 - acc / seg;
      RIVER.push({
        x: a.x + (b.x - a.x) * u,
        z: a.z + (b.z - a.z) * u,
        hw: a.hw + (b.hw - a.hw) * u,
        current: a.current + (b.current - a.current) * u,
        feature: b.feature,
        tx: 0, tz: 0, s: s - acc, y: a.lvl + (b.lvl - a.lvl) * u,
      });
    }
  }
  RIVER_LENGTH = RIVER[RIVER.length - 1].s;
  FALLS_INDEX = RIVER.length - 2;
  for (let i = RIVER.length - 2; i > RIVER.length - 40; i--) {
    if (RIVER[i].y - RIVER[i + 1].y > 1.0) { FALLS_INDEX = i; break; }
  }
  for (let i = 0; i < RIVER.length; i++) {
    const a = RIVER[Math.max(0, i - 1)], b = RIVER[Math.min(RIVER.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    RIVER[i].tx = (b.x - a.x) / l;
    RIVER[i].tz = (b.z - a.z) / l;
  }
  let best = 1e9;
  for (let i = 0; i < RIVER.length; i++) {
    const r = RIVER[i];
    if (r.x < 30) continue;
    const d = Math.abs(r.z - DROP_SAMPLE_Z);
    if (d < best) { best = d; DROP_INDEX = i; }
  }
}

// ---------- water levels ----------
// Authored per bend (see CONTROL.lvl): downhill all the way from the falls pool
// to the Glowcap Tunnel, a sharp step at the Brook Falls drop, then the calm
// western backwater rises gently to the lip of Bramble Falls.
function computeLevels(): void {
  const n = RIVER.length;
  const raw = Float32Array.from(RIVER, (r) => r.y);
  // the drop is a clean step: upstream holds its level, downstream starts lower
  const up = raw[Math.max(0, DROP_INDEX - 7)], down = raw[Math.min(n - 1, DROP_INDEX + 4)];
  for (let i = DROP_INDEX - 7; i < DROP_INDEX; i++) if (i >= 0) raw[i] = up;
  for (let i = DROP_INDEX; i <= DROP_INDEX + 4 && i < n; i++) raw[i] = down;
  const segs: Array<[number, number]> = [[0, DROP_INDEX - 1], [DROP_INDEX, FALLS_INDEX], [FALLS_INDEX + 1, n - 1]];
  for (const [a, b] of segs) {
    for (let i = a; i <= b; i++) {
      let sum = 0, c = 0;
      for (let k = Math.max(a, i - 6); k <= Math.min(b, i + 6); k++) { sum += raw[k]; c++; }
      RIVER[i].y = sum / c;
    }
  }
}

function buildPondChannel(pondCenter: { x: number; z: number }, pondRadius: number, pondY: number): void {
  // Leave the river just above the Brook Falls drop and curve west into the pond.
  const start = RIVER[Math.max(0, DROP_INDEX - 12)];
  const end = { x: pondCenter.x + pondRadius - 1.5, z: pondCenter.z - 1.0 };
  const mid = { x: (start.x + end.x) / 2 + 1.5, z: (start.z + end.z) / 2 + 3.5 };
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = (1 - t) * (1 - t) * start.x + 2 * (1 - t) * t * mid.x + t * t * end.x;
    const z = (1 - t) * (1 - t) * start.z + 2 * (1 - t) * t * mid.z + t * t * end.z;
    POND_CHANNEL.push({ x, z, tx: 0, tz: 0, s: t, hw: 3.4, current: 0, feature: 'calm', y: start.y + (pondY - start.y) * t });
  }
  for (let i = 0; i <= n; i++) {
    const a = POND_CHANNEL[Math.max(0, i - 1)], b = POND_CHANNEL[Math.min(n, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    POND_CHANNEL[i].tx = (b.x - a.x) / l;
    POND_CHANNEL[i].tz = (b.z - a.z) / l;
  }
}

// ---------- lookup grid: nearest river sample + lateral offset for every 0.5 m cell ----------
const CELL = 0.5;
const REACH = 22; // metres from the centreline that the grid records
let gridHalf = 0;
let gridN = 0;
let gIdx: Int32Array; // sample index (channel samples are offset by CHANNEL_BASE), -1 = far
let gOff: Float32Array; // signed lateral offset (+ = left bank looking downstream)
const CHANNEL_BASE = 100000;

function rasterize(samples: RiverSample[], base: number): void {
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i], b = samples[i + 1];
    const reach = Math.min(REACH, Math.max(a.hw, b.hw) + 12);
    const minX = Math.floor((Math.min(a.x, b.x) - reach + gridHalf) / CELL);
    const maxX = Math.ceil((Math.max(a.x, b.x) + reach + gridHalf) / CELL);
    const minZ = Math.floor((Math.min(a.z, b.z) - reach + gridHalf) / CELL);
    const maxZ = Math.ceil((Math.max(a.z, b.z) + reach + gridHalf) / CELL);
    const dx = b.x - a.x, dz = b.z - a.z;
    const len2 = dx * dx + dz * dz || 1;
    for (let gz = Math.max(0, minZ); gz <= Math.min(gridN - 1, maxZ); gz++) {
      const pz = gz * CELL - gridHalf;
      for (let gx = Math.max(0, minX); gx <= Math.min(gridN - 1, maxX); gx++) {
        const px = gx * CELL - gridHalf;
        const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / len2));
        const cx = a.x + dx * t, cz = a.z + dz * t;
        const ox = px - cx, oz = pz - cz;
        const d = Math.hypot(ox, oz);
        if (d > reach) continue;
        const cell = gz * gridN + gx;
        if (gIdx[cell] >= 0 && Math.abs(gOff[cell]) <= d) continue;
        gIdx[cell] = base + i + (t > 0.5 ? 1 : 0);
        // side: cross product of tangent and offset
        gOff[cell] = (dx * oz - dz * ox) >= 0 ? d : -d;
      }
    }
  }
}

export function initRiver(
  _base: (x: number, z: number) => number,
  worldMeshSize: number,
  pond: { x: number; z: number; r: number; y: number },
): void {
  if (RIVER.length) return;
  sampleLoop();
  computeLevels();
  buildPondChannel({ x: pond.x, z: pond.z }, pond.r, pond.y);
  gridHalf = worldMeshSize / 2;
  gridN = Math.ceil(worldMeshSize / CELL) + 1;
  gIdx = new Int32Array(gridN * gridN).fill(-1);
  gOff = new Float32Array(gridN * gridN);
  rasterize(RIVER, 0);
  rasterize(POND_CHANNEL, CHANNEL_BASE);
  setupCrossings();
}

export interface RiverHit {
  sample: RiverSample;
  index: number; // index into RIVER, or -1 for the pond channel
  offset: number; // signed lateral distance from the centreline
  dist: number; // |offset|
}

export function riverAt(x: number, z: number): RiverHit | null {
  if (!gIdx) return null;
  const gx = Math.round((x + gridHalf) / CELL), gz = Math.round((z + gridHalf) / CELL);
  if (gx < 0 || gz < 0 || gx >= gridN || gz >= gridN) return null;
  const id = gIdx[gz * gridN + gx];
  if (id < 0) return null;
  const off = gOff[gz * gridN + gx];
  if (id >= CHANNEL_BASE) {
    const i = id - CHANNEL_BASE;
    return { sample: POND_CHANNEL[i], index: -1, offset: off, dist: Math.abs(off) };
  }
  return { sample: RIVER[id], index: id, offset: off, dist: Math.abs(off) };
}

/** Bed depth profile below the water line at lateral distance d (0 at the bank). */
function bedDepth(d: number, hw: number, sample: RiverSample, index: number): number {
  const u = Math.min(1, d / hw);
  let depth = 1.55 * (1 - u * u);
  // shallow sandbars on the calm meadow bends
  if (index >= 0 && sample.feature === 'calm' && sample.x > 30) {
    const bar = Math.max(0, Math.sin(sample.s * 0.21) * 1.0 - 0.55) * (1 - Math.abs(u - 0.45) * 1.8);
    depth -= Math.max(0, bar) * 2.4;
  }
  return Math.max(0.18, depth);
}

const BANK_WIDTH = 5.0;

/**
 * Shape natural ground h around the river. Inside the channel the bed is carved
 * below the water; along the banks the ground blends from just above the water
 * line back to its natural height (raising low ground into levees).
 */
export function shapeRiverTerrain(x: number, z: number, h: number): number {
  const hit = riverAt(x, z);
  if (!hit) return h;
  const { sample, dist, index } = hit;
  const hw = sample.hw;
  const bankTop = sample.y + 0.22;
  if (dist < hw) {
    const bed = sample.y - bedDepth(dist, hw, sample, index);
    return bed + (dist / hw) ** 6 * (bankTop - bed);
  }
  if (dist < hw + BANK_WIDTH) {
    const t = (dist - hw) / BANK_WIDTH;
    const s = t * t * (3 - 2 * t);
    return bankTop + (h - bankTop) * s;
  }
  return h;
}

/** 0 outside the river; grows toward 1+ across banks and open water (used to keep props out). */
export function riverInfluence(x: number, z: number): number {
  const hit = riverAt(x, z);
  if (!hit) return 0;
  const edge = hit.sample.hw + 2.2;
  if (hit.dist >= edge) return 0;
  return 1.3 * (1 - hit.dist / edge);
}

/** Water surface height at (x, z), or null when not over river/channel water. */
export function riverWaterY(x: number, z: number): number | null {
  const hit = riverAt(x, z);
  if (!hit || hit.dist > hit.sample.hw + 0.2) return null;
  return hit.sample.y;
}

/** Downstream current vector at (x, z) in m/s (strongest mid-channel). */
export function riverCurrent(x: number, z: number): { x: number; z: number } {
  const hit = riverAt(x, z);
  if (!hit || hit.index < 0 || hit.dist > hit.sample.hw) return { x: 0, z: 0 };
  const k = hit.sample.current * (1 - (hit.dist / hit.sample.hw) ** 2 * 0.6);
  return { x: hit.sample.tx * k, z: hit.sample.tz * k };
}

/** Nearest sample index to a point anywhere on the map (slow; for setup only). */
export function nearestRiverIndex(x: number, z: number): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < RIVER.length; i++) {
    const d = (RIVER[i].x - x) ** 2 + (RIVER[i].z - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** A point on the bank: `side` +1 left / -1 right of the flow, `out` metres past the water's edge. */
export function bankPoint(index: number, side: number, out: number): { x: number; z: number; rot: number } {
  const r = RIVER[Math.max(0, Math.min(RIVER.length - 1, index))];
  const d = (r.hw + out) * side;
  return { x: r.x - r.tz * d, z: r.z + r.tx * d, rot: Math.atan2(r.tx, r.tz) };
}

// ---------- Footbridges & docks (shared by walking, scenery, boats and the map) ----------
export type RiverBridgeKind = 'log' | 'stone' | 'wood';
export interface RiverBridge {
  id: string;
  kind: RiverBridgeKind;
  index: number;
  x: number;
  z: number;
  /** unit vector across the river (the direction you walk) */
  ax: number;
  az: number;
  halfSpan: number;
  halfWidth: number;
  waterY: number;
  deckRise: number; // peak height of the deck above the water
}

export interface RiverDock {
  id: string;
  name: string;
  index: number;
  side: 1 | -1;
  /** walkable pier end (where you hop in) */
  x: number;
  z: number;
  /** pier root on the bank */
  rootX: number;
  rootZ: number;
  /** parked boat spot on the water beside the pier */
  boatX: number;
  boatZ: number;
  boatRot: number;
  waterY: number;
  home?: boolean;
}

export const RIVER_BRIDGES: RiverBridge[] = [];
/** Solid river scenery (tunnel walls, waterwheel mill, rocks at the falls lip): you can't walk through these. */
export const RIVER_COLLIDERS: Array<{ x: number; z: number; radius: number }> = [];
/** Boulders around the lip of Bramble Falls (shared by the scenery and the colliders). */
export const FALLS_ROCKS: Array<{ x: number; z: number; scale: number; sink: number; rx: number; ry: number; stretch: number }> = [];
/** The village waterwheel and its little mill house. */
export const WATERWHEEL = { x: 0, z: 0, y: 0, rot: 0, millX: 0, millZ: 0 };
export const RIVER_DOCKS: RiverDock[] = [];

const BRIDGE_SPOTS: Array<{ id: string; kind: RiverBridgeKind; x: number; z: number }> = [
  { id: 'woods_log_west', kind: 'log', x: -70, z: -79 },
  { id: 'woods_log_east', kind: 'log', x: -22, z: -66 },
  { id: 'village_stone', kind: 'stone', x: 30.5, z: -27 },
  { id: 'pond_path', kind: 'wood', x: 37.5, z: 20 },
  { id: 'meadow_bend', kind: 'wood', x: 49.5, z: 63 },
  { id: 'backwater', kind: 'wood', x: -122.5, z: -12 },
];

const DOCK_SPOTS: Array<{ id: string; name: string; x: number; z: number; side: 1 | -1; home?: boolean }> = [
  { id: 'falls_pool', name: 'Bramble Falls Pool', x: -92, z: -76, side: 1 },
  { id: 'woods_landing', name: 'Whispering Woods Landing', x: -46, z: -70, side: 1 },
  { id: 'orchard_north', name: 'North Orchard Dock', x: 10, z: -72, side: 1 },
  { id: 'market', name: 'Riverside Market Dock', x: 33, z: 9, side: 1, home: true },
  { id: 'brook_falls', name: 'Brook Falls Landing', x: 38, z: 31, side: 1 },
  { id: 'sandbar', name: 'Sandbar Beach', x: 50, z: 76, side: -1 },
  { id: 'rapids_run', name: 'Rapids Run', x: 38, z: 92, side: 1 },
  { id: 'glowcap', name: 'Glowcap Landing', x: -76, z: 103, side: 1 },
  { id: 'backwater', name: 'Willow Backwater', x: -120, z: 40, side: -1 },
  { id: 'falls_lip', name: 'Top of Bramble Falls', x: -117, z: -50, side: -1 },
];

function setupCrossings(): void {
  for (const sp of [...BRIDGE_SPOTS, ...DOCK_SPOTS]) { const w = warpPoint(sp.x, sp.z); sp.x = w.x; sp.z = w.z; }
  for (const b of BRIDGE_SPOTS) {
    const i = nearestRiverIndex(b.x, b.z);
    const r = RIVER[i];
    const halfSpan = r.hw + 3.2;
    RIVER_BRIDGES.push({
      id: b.id,
      kind: b.kind,
      index: i,
      x: r.x,
      z: r.z,
      ax: -r.tz,
      az: r.tx,
      halfSpan,
      halfWidth: b.kind === 'log' ? 1.05 : b.kind === 'stone' ? 1.6 : 1.35,
      waterY: r.y,
      deckRise: b.kind === 'stone' ? 2.0 : 1.75,
    });
  }
  // Glowcap Tunnel walls along both banks
  for (let i = 0; i < RIVER.length; i += 2) {
    const r = RIVER[i];
    if (r.feature !== 'tunnel') continue;
    for (const side of [1, -1]) {
      const d = (r.hw + 1.4) * side;
      RIVER_COLLIDERS.push({ x: r.x - r.tz * d, z: r.z + r.tx * d, radius: 1.25 });
    }
  }
  // Bramble Falls lip boulders (deterministic)
  {
    const lip = RIVER[FALLS_INDEX];
    let seed = 71;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 0; k < 16; k++) {
      const side = k % 2 === 0 ? 1 : -1;
      const out = lip.hw + 0.8 + rand() * 3.5;
      const back = -rand() * 10;
      const x = lip.x - lip.tz * out * side + lip.tx * back;
      const z = lip.z + lip.tx * out * side + lip.tz * back;
      const scale = 1.1 + rand() * 1.8;
      FALLS_ROCKS.push({ x, z, scale, sink: 0.2 + rand() * 2, rx: rand() * 3, ry: rand() * 3, stretch: 0.9 + rand() });
      RIVER_COLLIDERS.push({ x, z, radius: scale * 0.95 });
    }
  }
  // Waterwheel on the east bank just downstream of the stone bridge
  {
    const stone = RIVER_BRIDGES.find((b) => b.id === 'village_stone');
    if (stone) {
      const r = RIVER[Math.min(RIVER.length - 1, stone.index + 9)];
      const d = -(r.hw + 0.3);
      WATERWHEEL.x = r.x - r.tz * d;
      WATERWHEEL.z = r.z + r.tx * d;
      WATERWHEEL.y = r.y + 1.0;
      WATERWHEEL.rot = Math.atan2(r.tx, r.tz);
      WATERWHEEL.millX = WATERWHEEL.x + Math.cos(WATERWHEEL.rot) * 2.4;
      WATERWHEEL.millZ = WATERWHEEL.z - Math.sin(WATERWHEEL.rot) * 2.4;
      RIVER_COLLIDERS.push({ x: WATERWHEEL.millX, z: WATERWHEEL.millZ, radius: 1.9 });
    }
  }
  for (const d of DOCK_SPOTS) {
    const i = nearestRiverIndex(d.x, d.z);
    const r = RIVER[i];
    const nx = -r.tz * d.side, nz = r.tx * d.side; // toward the dock's bank
    const root = r.hw + 1.6;
    const tip = r.hw - 2.6;
    RIVER_DOCKS.push({
      id: d.id,
      name: d.name,
      index: i,
      side: d.side,
      x: r.x + nx * tip,
      z: r.z + nz * tip,
      rootX: r.x + nx * root,
      rootZ: r.z + nz * root,
      boatX: r.x + nx * tip + r.tx * 2.6 - nx * 1.2,
      boatZ: r.z + nz * tip + r.tz * 2.6 - nz * 1.2,
      boatRot: Math.atan2(r.tx, r.tz),
      waterY: r.y,
      home: d.home,
    });
  }
}

/** Deck height of a river footbridge or dock at (x, z), or null when not on one. */
export function crossingDeckY(x: number, z: number, groundY: (x: number, z: number) => number): number | null {
  let best: number | null = null;
  for (const b of RIVER_BRIDGES) {
    const dx = x - b.x, dz = z - b.z;
    const along = dx * b.ax + dz * b.az;
    const side = dx * b.az - dz * b.ax;
    if (Math.abs(along) > b.halfSpan || Math.abs(side) > b.halfWidth) continue;
    const t = Math.abs(along) / b.halfSpan;
    const endY = groundY(b.x + b.ax * b.halfSpan * Math.sign(along || 1), b.z + b.az * b.halfSpan * Math.sign(along || 1));
    const peak = b.waterY + b.deckRise;
    const y = endY + (peak - endY) * Math.cos(t * Math.PI * 0.5) ** 0.7;
    best = best === null ? y : Math.max(best, y);
  }
  for (const d of RIVER_DOCKS) {
    const lx = d.x - d.rootX, lz = d.z - d.rootZ;
    const len = Math.hypot(lx, lz) || 1;
    const ux = lx / len, uz = lz / len;
    const px = x - d.rootX, pz = z - d.rootZ;
    const along = px * ux + pz * uz;
    const side = px * uz - pz * ux;
    if (along < -0.6 || along > len + 0.6 || Math.abs(side) > 1.15) continue;
    const y = d.waterY + 0.55;
    best = best === null ? y : Math.max(best, y);
  }
  return best;
}

/** The dock nearest to a point. */
export function nearestDock(x: number, z: number): RiverDock {
  let best = RIVER_DOCKS[0], bd = Infinity;
  for (const d of RIVER_DOCKS) {
    const dd = (d.x - x) ** 2 + (d.z - z) ** 2;
    if (dd < bd) { bd = dd; best = d; }
  }
  return best;
}
