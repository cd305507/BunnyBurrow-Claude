// Bramble River boats: five hand-built boat types with their own handling,
// simple stable physics (buoyancy bob, current, soft bank collisions, jumps
// off drops), parked boats at docks and respawning.
import * as THREE from 'three';
import {
  RIVER,
  RIVER_DOCKS,
  RiverDock,
  nearestDock,
  nearestRiverIndex,
  riverAt,
} from './river';

export type BoatKind = 'leaf' | 'walnut' | 'lily' | 'canoe' | 'speedboat';

export interface BoatType {
  name: string;
  maxSpeed: number; // m/s through still water
  accel: number;
  turn: number; // rad/s at speed
  boost: number; // speed multiplier while boosting
  wobble: number; // silly spin & bounce (walnut)
  steady: number; // 0..1 resists rocking (lily raft)
  hullRadius: number;
  seatY: number;
  passengers: number;
  blurb: string;
}

export const BOAT_TYPES: Record<BoatKind, BoatType> = {
  leaf: { name: 'Leaf Boat', maxSpeed: 12, accel: 14, turn: 3.4, boost: 1.35, wobble: 0.15, steady: 0.2, hullRadius: 1.0, seatY: 0.12, passengers: 0, blurb: 'Tiny and nimble' },
  walnut: { name: 'Walnut Shell Tub', maxSpeed: 13, accel: 12, turn: 2.6, boost: 1.4, wobble: 1, steady: 0, hullRadius: 1.05, seatY: 0.06, passengers: 0, blurb: 'Bouncy and silly' },
  lily: { name: 'Lily Pad Raft', maxSpeed: 10.5, accel: 8, turn: 1.9, boost: 1.3, wobble: 0, steady: 1, hullRadius: 1.55, seatY: 0.18, passengers: 3, blurb: 'Wide and steady, seats 3 babies' },
  canoe: { name: 'Wooden Canoe', maxSpeed: 18, accel: 8.5, turn: 1.8, boost: 1.35, wobble: 0.1, steady: 0.5, hullRadius: 1.2, seatY: 0.06, passengers: 0, blurb: 'Fast on the straights' },
  speedboat: { name: 'Carrot Speedboat', maxSpeed: 22, accel: 15, turn: 2.4, boost: 1.75, wobble: 0.15, steady: 0.6, hullRadius: 1.3, seatY: 0.62, passengers: 0, blurb: 'The fastest, with a boost' },
};

export const SPEEDBOAT_LEVEL = 6;
export const SPEEDBOAT_CARROTS = 500;

/** Which boat waits at each dock to begin with. */
const DOCK_BOATS: Record<string, BoatKind[]> = {
  falls_pool: ['walnut'],
  woods_landing: ['leaf'],
  orchard_north: ['canoe'],
  market: ['speedboat', 'leaf'],
  brook_falls: ['lily'],
  sandbar: ['canoe'],
  rapids_run: ['walnut'],
  glowcap: ['leaf'],
  backwater: ['lily'],
  falls_lip: ['leaf'],
};

export interface Boat {
  id: number;
  kind: BoatKind;
  mesh: THREE.Group;
  hull: THREE.Group;
  motorFlame?: THREE.Mesh;
  paddle?: THREE.Group;
  passengerSeats: THREE.Object3D[];
  x: number;
  z: number;
  y: number;
  yaw: number;
  vrx: number; // velocity relative to the water
  vrz: number;
  vy: number;
  airborne: boolean;
  airTime: number;
  dropHeight: number;
  homeDock: string | null;
  lastUsed: number;
}

export interface WaterInfo {
  y: number;
  kind: 'river' | 'pond';
  /** push-back direction & depth when too close to a bank (0 when fine) */
  edge: number;
  nx: number;
  nz: number;
  current: { x: number; z: number };
  rough: number;
}

export interface BoatDeps {
  pond: { x: number; z: number; r: number; island: number; y: number };
  ground: (x: number, z: number) => number;
  splash: (x: number, y: number, z: number, size: number) => void;
  playSplash: () => void;
}

const dampAngle = (a: number, b: number, lambda: number, dt: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-lambda * dt));
};

// ------------------------------------------------------------------ meshes
function std(color: number | string, rough = 0.6, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
}

/** A cupped, pointed leaf surface (z = length axis), edges curling up. */
function leafGeometry(len: number, width: number, cup: number): THREE.BufferGeometry {
  const nz = 28, nx = 12;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const light = new THREE.Color('#8fd45e'), dark = new THREE.Color('#3f8f2c'), vein = new THREE.Color('#c9ef8a');
  const c = new THREE.Color();
  for (let i = 0; i <= nz; i++) {
    const t = i / nz; // 0 stem .. 1 tip
    const z = (t - 0.5) * len;
    const w = width * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)), 0.8) * (t < 0.12 ? 0.6 + t * 3.3 : 1);
    for (let j = 0; j <= nx; j++) {
      const u = (j / nx) * 2 - 1;
      const x = u * w;
      const y = cup * u * u + 0.35 * Math.pow(Math.max(0, t - 0.82) / 0.18, 2) + 0.08 * Math.pow(Math.max(0, 0.1 - t) / 0.1, 2);
      pos.push(x, y, z);
      c.copy(dark).lerp(light, 0.35 + 0.65 * (1 - Math.abs(u)));
      if (Math.abs(u) < 0.06) c.copy(vein);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) {
    const a = i * (nx + 1) + j, b = a + nx + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Lofted canoe hull with pointed, upswept ends. */
function canoeGeometry(halfLen: number, halfWidth: number, depth: number): THREE.BufferGeometry {
  const nz = 30, na = 14;
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= nz; i++) {
    const t = (i / nz) * 2 - 1;
    const z = t * halfLen;
    const w = halfWidth * Math.pow(Math.max(0, 1 - t * t), 0.55);
    const d = depth * Math.pow(Math.max(0, 1 - t * t), 0.3);
    const rim = 0.1 + 0.32 * Math.pow(Math.abs(t), 4);
    for (let j = 0; j <= na; j++) {
      const a = (j / na) * Math.PI;
      pos.push(-Math.cos(a) * w, rim - Math.sin(a) * d, z);
    }
  }
  for (let i = 0; i < nz; i++) for (let j = 0; j < na; j++) {
    const a = i * (na + 1) + j, b = a + na + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Wrinkly half walnut shell (open bowl, rim at y = 0). */
function walnutGeometry(rx: number, ry: number, rz: number, wrinkle: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + wrinkle * (Math.sin(a * 9 + y * 6) * 0.6 + Math.sin(a * 23 - y * 11) * 0.4) * Math.min(1, -y * 3);
    p.setXYZ(i, x * rx * k, y * ry, z * rz * k);
  }
  g.computeVertexNormals();
  return g;
}

function buildBoatMesh(kind: BoatKind): { group: THREE.Group; hull: THREE.Group; flame?: THREE.Mesh; paddle?: THREE.Group; seats: THREE.Object3D[] } {
  const group = new THREE.Group();
  const hull = new THREE.Group();
  group.add(hull);
  const seats: THREE.Object3D[] = [];
  let flame: THREE.Mesh | undefined;
  let paddle: THREE.Group | undefined;
  const add = (m: THREE.Mesh, x = 0, y = 0, z = 0) => {
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    hull.add(m);
    return m;
  };
  if (kind === 'leaf') {
    // a big cupped green leaf with a centre rib, side veins and a curly stem
    hull.position.y = 0.08;
    add(new THREE.Mesh(leafGeometry(3.6, 1.05, 0.42), std(0xffffff, 0.55, { vertexColors: true, side: THREE.DoubleSide })));
    const veinMat = std(0xb8e27a, 0.6);
    for (let k = 0; k < 5; k++) {
      for (const side of [1, -1]) {
        const v = add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.85, 4), veinMat), side * 0.33, 0.07, -1.0 + k * 0.5);
        v.rotation.set(Math.PI / 2, 0, 0);
        v.rotation.y = side * 0.75;
      }
    }
    const stem = add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 6, 12, Math.PI * 1.3), std(0x4e8a2e, 0.7)), 0, 0.3, -1.95);
    stem.rotation.y = Math.PI / 2;
  } else if (kind === 'walnut') {
    // brown wrinkly shell outside, pale nut-meat inside, with a cream floor
    hull.position.y = 0.36;
    add(new THREE.Mesh(walnutGeometry(1.05, 0.62, 1.2, 0.06), std(0x8b5a2b, 0.9)));
    const inner = add(new THREE.Mesh(walnutGeometry(0.96, 0.55, 1.11, 0.0), std(0xe3c48e, 0.85, { side: THREE.BackSide })));
    inner.position.y = 0.0;
    const floor = add(new THREE.Mesh(new THREE.CircleGeometry(1, 28), std(0xe8cf9e, 0.85)), 0, -0.32, 0);
    floor.rotation.x = -Math.PI / 2;
    floor.scale.set(0.84, 0.98, 1);
    const rim = add(new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.07, 8, 32), std(0x6f4520, 0.85)));
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.02, 1.17, 1);
    const seam = add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.04, 6, 24, Math.PI), std(0x6f4520, 0.9)), 0, 0, 0);
    seam.rotation.set(0, Math.PI / 2, Math.PI);
    seam.scale.set(1.2, 0.62, 1);
  } else if (kind === 'lily') {
    const padMat = std(0x46a65a, 0.7);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.5, 0.2, 32, 1, false, 0.35, Math.PI * 2 - 0.7), padMat);
    add(pad, 0, 0.06, 0);
    const vein = std(0x6cc477);
    for (let k = 0; k < 7; k++) {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 1.45), vein);
      const a = 0.35 + (k / 6) * (Math.PI * 2 - 0.7);
      v.position.set(Math.sin(a) * 0.72, 0.17, Math.cos(a) * 0.72);
      v.rotation.y = a;
      hull.add(v);
    }
    const flower = new THREE.Group();
    const petalMat = std(0xffb7d0, 0.45);
    for (let k = 0; k < 6; k++) {
      const pm = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), petalMat);
      pm.scale.set(0.6, 0.35, 1.2);
      const a = (k / 6) * Math.PI * 2;
      pm.position.set(Math.sin(a) * 0.16, 0.12, Math.cos(a) * 0.16);
      pm.rotation.y = a;
      flower.add(pm);
    }
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), std(0xffe066));
    center.position.set(0, 0.18, 0);
    flower.add(center);
    flower.position.set(-0.9, 0.14, -0.7);
    hull.add(flower);
    const cushion = std(0xfff2d6, 0.8);
    [[0.75, -0.55], [-0.75, -0.55], [0, -1.05]].forEach(([sx, sz]) => {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.1, 14), cushion), sx, 0.2, sz);
      const seat = new THREE.Object3D();
      seat.position.set(sx, 0.25, sz);
      hull.add(seat);
      seats.push(seat);
    });
  } else if (kind === 'canoe') {
    // red-painted outside, honey wood inside, pointed upswept ends, ribs and seats
    hull.position.y = 0.3;
    add(new THREE.Mesh(canoeGeometry(2.4, 0.7, 0.5), std(0xc0392b, 0.55)));
    const inside = add(new THREE.Mesh(canoeGeometry(2.32, 0.64, 0.45), std(0xd9a066, 0.7, { side: THREE.BackSide })), 0, 0.02, 0);
    void inside;
    const floorShape = new THREE.Shape();
    floorShape.moveTo(0, -2.0);
    floorShape.quadraticCurveTo(0.6, 0, 0, 2.0);
    floorShape.quadraticCurveTo(-0.6, 0, 0, -2.0);
    const floor = add(new THREE.Mesh(new THREE.ShapeGeometry(floorShape, 12), std(0xc98f55, 0.75)), 0, -0.26, 0);
    floor.rotation.x = -Math.PI / 2;
    const ribMat = std(0x8a5a2e, 0.75);
    for (let k = -3; k <= 3; k++) {
      const t = k / 3.6;
      const w = 0.66 * Math.pow(1 - t * t, 0.55);
      const rib = add(new THREE.Mesh(new THREE.TorusGeometry(w, 0.025, 4, 12, Math.PI), ribMat), 0, 0.1, t * 2.3);
      rib.rotation.z = Math.PI;
      rib.scale.y = 0.75;
    }
    for (const z of [-0.9, 0.9]) add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.07, 0.22), std(0x8a5a2e, 0.75)), 0, 0.02, z);
    const stripe = add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 40), std(0xf5e6c8, 0.6)), 0, 0.08, 0);
    stripe.rotation.x = Math.PI / 2;
    stripe.scale.set(0.69, 2.38, 1);
    paddle = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), std(0xd8b07a));
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.42, 0.04), std(0xd8b07a));
    blade.position.y = -0.85;
    paddle.add(shaft, blade);
    paddle.position.set(0.45, 0.85, 0.15);
    paddle.rotation.z = 0.5;
    group.add(paddle);
  } else {
    // a chunky orange carrot riding high in the water, leafy tuft at the back, outboard motor
    const carrot = std(0xf2792b, 0.45);
    const body = new THREE.ConeGeometry(0.95, 3.4, 24, 1, false);
    body.rotateX(Math.PI / 2);
    const nose = add(new THREE.Mesh(body, carrot), 0, 0.12, 0.35);
    nose.scale.set(1, 0.62, 1);
    const lineMat = std(0xc4561a, 0.6);
    for (const z of [-0.6, 0.1, 0.8, 1.4]) {
      const r = 0.95 * (1 - (z - 0.35 + 1.7) / 3.4);
      const ring = add(new THREE.Mesh(new THREE.TorusGeometry(Math.max(0.15, r * 0.98), 0.03, 6, 22), lineMat), 0, 0.12, z);
      ring.scale.set(1, 0.62, 1);
    }
    const leafMat = std(0x4caf50, 0.6);
    for (let k = 0; k < 7; k++) {
      const leaf = add(new THREE.Mesh(new THREE.ConeGeometry(0.13, 1.0, 6), leafMat), (k - 3) * 0.13, 0.62, -1.4);
      leaf.rotation.set(-0.55, 0, (k - 3) * 0.24);
    }
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.14, 16), std(0x4caf50, 0.6)), 0, 0.56, -0.25);
    const motor = add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.42), std(0x5b6670, 0.4, { metalness: 0.5 })), 0, 0.3, -1.62);
    void motor;
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 6), std(0x39424a, 0.4)), 0, -0.1, -1.7);
    flame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.8, 10), new THREE.MeshBasicMaterial({ color: 0xffd060, transparent: true, opacity: 0.85 }));
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(0, 0.32, -2.2);
    flame.visible = false;
    hull.add(flame);
  }
  return { group, hull, flame, paddle, seats };
}

// ------------------------------------------------------------------ system
export interface RideInput {
  dirX: number;
  dirZ: number;
  mag: number;
  boost: boolean;
}

export interface RideResult {
  speed: number;
  airborne: boolean;
  bigAir: number; // > 0 on the frame a big jump launches (drop height in m)
  landed: boolean;
  bumped: boolean;
  boosting: boolean;
  rough: number; // 0..1 on rapids
}

export function createBoatSystem(scene: THREE.Scene, deps: BoatDeps) {
  const root = new THREE.Group();
  scene.add(root);
  const boats: Boat[] = [];
  let nextId = 1;
  let riding: Boat | null = null;
  let boostLeft = 0;
  let rippleCd = 0;
  let respawnTimer = 0;

  const waterAt = (x: number, z: number, margin: number): WaterInfo | null => {
    const p = deps.pond;
    const dp = Math.hypot(x - p.x, z - p.z);
    const hit = riverAt(x, z);
    const inRiver = !!hit && hit.dist <= hit.sample.hw + 0.4;
    if (!inRiver && dp < p.r - 0.6) {
      // Dragonfly Pond: keep off the island and away from the rim
      const nx = (x - p.x) / (dp || 1), nz = (z - p.z) / (dp || 1);
      let edge = 0, ex = 0, ez = 0;
      if (dp > p.r - 1.4 - margin) { edge = dp - (p.r - 1.4 - margin); ex = -nx; ez = -nz; }
      if (dp < p.island + 0.8 + margin) { edge = p.island + 0.8 + margin - dp; ex = nx; ez = nz; }
      return { y: p.y, kind: 'pond', edge, nx: ex, nz: ez, current: { x: 0, z: 0 }, rough: 0 };
    }
    if (!hit || !inRiver) return null;
    const r = hit.sample;
    const lim = r.hw - 0.55 - margin;
    let edge = 0, nx = 0, nz = 0;
    if (hit.dist > lim) {
      edge = hit.dist - lim;
      const side = hit.offset >= 0 ? 1 : -1;
      nx = r.tz * side; // toward the centreline
      nz = -r.tx * side;
    }
    const k = hit.index >= 0 ? r.current * (1 - (hit.dist / r.hw) ** 2 * 0.6) : 0;
    const rough = r.feature === 'rapids' ? 1 : r.feature === 'fast' ? 0.4 : 0;
    return { y: r.y, kind: 'river', edge, nx, nz, current: { x: r.tx * k, z: r.tz * k }, rough };
  };

  /** Move a boat back onto open water: inward from the nearest bank, or to the nearest river point. */
  const rescueToWater = (b: Boat) => {
    const hit = riverAt(b.x, b.z);
    let r = hit?.sample;
    let lat = 0;
    if (hit && hit.index >= 0) {
      lat = Math.max(-1, Math.min(1, hit.offset / hit.sample.hw)) * (hit.sample.hw - 1.6);
    } else {
      r = RIVER[nearestRiverIndex(b.x, b.z)];
    }
    if (!r) return;
    b.x = r.x - r.tz * lat;
    b.z = r.z + r.tx * lat;
    b.y = r.y;
    b.vy = 0;
    b.airborne = false;
    // keep only the along-river part of the speed
    const along = b.vrx * r.tx + b.vrz * r.tz;
    b.vrx = r.tx * along * 0.5;
    b.vrz = r.tz * along * 0.5;
  };

  const spawnBoat = (kind: BoatKind, dock: RiverDock, slot = 0): Boat => {
    const built = buildBoatMesh(kind);
    const r = RIVER[dock.index];
    const along = slot * 5.2;
    const b: Boat = {
      id: nextId++,
      kind,
      mesh: built.group,
      hull: built.hull,
      motorFlame: built.flame,
      paddle: built.paddle,
      passengerSeats: built.seats,
      x: dock.boatX + r.tx * along,
      z: dock.boatZ + r.tz * along,
      y: dock.waterY,
      yaw: dock.boatRot,
      vrx: 0, vrz: 0, vy: 0,
      airborne: false, airTime: 0, dropHeight: 0,
      homeDock: dock.id,
      lastUsed: 0,
    };
    b.mesh.position.set(b.x, b.y, b.z);
    b.mesh.rotation.y = b.yaw;
    root.add(b.mesh);
    boats.push(b);
    return b;
  };

  for (const dock of RIVER_DOCKS) {
    (DOCK_BOATS[dock.id] ?? ['leaf']).forEach((k, slot) => spawnBoat(k, dock, slot));
  }

  /** Put the player's favourite boat at the home dock too (if it isn't already the default there). */
  const placeFavorite = (kind: BoatKind) => {
    const home = RIVER_DOCKS.find((d) => d.home);
    if (!home) return;
    const already = boats.some((b) => b.homeDock === home.id && b.kind === kind);
    if (!already) spawnBoat(kind, home, (DOCK_BOATS[home.id] ?? []).length);
  };

  const nearestParked = (x: number, z: number, maxD: number): Boat | null => {
    let best: Boat | null = null, bd = maxD;
    for (const b of boats) {
      if (b === riding) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };

  /** Where the bunny lands when hopping out, or null if no bank/dock is close. */
  const hopOutSpot = (b: Boat): { x: number; z: number } | null => {
    // docks first
    for (const d of RIVER_DOCKS) {
      if (Math.hypot(d.x - b.x, d.z - b.z) < 4.2) return { x: (d.x + d.rootX) / 2, z: (d.z + d.rootZ) / 2 };
    }
    const p = deps.pond;
    const dp = Math.hypot(b.x - p.x, b.z - p.z);
    if (dp < p.r && dp > p.r - 3.2) {
      const k = (p.r + 1.4) / dp;
      return { x: p.x + (b.x - p.x) * k, z: p.z + (b.z - p.z) * k };
    }
    const hit = riverAt(b.x, b.z);
    if (!hit) return null;
    const r = hit.sample;
    if (hit.dist < r.hw - 2.6) return null;
    const side = hit.offset >= 0 ? 1 : -1;
    const d = (r.hw + 1.3) * side;
    return { x: r.x - r.tz * d, z: r.z + r.tx * d };
  };

  const setBoatPose = (b: Boat, time: number, speed: number, rough: number) => {
    const t = BOAT_TYPES[b.kind];
    const rock = (1 - t.steady) * (0.035 + rough * 0.09) + t.wobble * rough * 0.08;
    b.mesh.position.set(b.x, b.y + Math.sin(time * 2.1 + b.id) * (0.04 + rough * 0.07), b.z);
    b.mesh.rotation.y = b.yaw;
    b.hull.rotation.x = Math.sin(time * 1.7 + b.id * 1.3) * rock - Math.min(0.12, speed * 0.006);
    b.hull.rotation.z = Math.sin(time * 1.3 + b.id) * rock;
  };

  let lastYaw = 0;

  const api = {
    boats,
    get riding() { return riding; },
    placeFavorite,
    nearestParked,
    hopOutSpot,
    board(b: Boat) {
      riding = b;
      b.vrx = b.vrz = 0;
      b.homeDock = null;
      lastYaw = b.yaw;
      deps.playSplash();
    },
    leave() {
      if (!riding) return;
      riding.vrx = riding.vrz = 0;
      riding.lastUsed = performance.now();
      if (riding.motorFlame) riding.motorFlame.visible = false;
      riding = null;
    },
    /** Tap-to-boost from touch (the Hop button becomes Boost). */
    pulseBoost() { boostLeft = 1.2; },
    /** Seat position for the rider (feet). */
    seat(out: THREE.Vector3) {
      if (!riding) return out;
      const t = BOAT_TYPES[riding.kind];
      const fwd = riding.kind === 'canoe' ? 0.35 : riding.kind === 'lily' ? 0.3 : riding.kind === 'speedboat' ? -0.2 : 0;
      return out.set(
        riding.mesh.position.x + Math.sin(riding.yaw) * fwd,
        riding.mesh.position.y + t.seatY,
        riding.mesh.position.z + Math.cos(riding.yaw) * fwd,
      );
    },
    step(dt: number, time: number, input: RideInput): RideResult {
      const res: RideResult = { speed: 0, airborne: false, bigAir: 0, landed: false, bumped: false, boosting: false, rough: 0 };
      const b = riding;
      if (!b) return res;
      // small physics steps so low frame rates never tunnel through a bank
      const n = Math.min(6, Math.max(1, Math.ceil(dt / (1 / 60))));
      for (let k = 0; k < n; k++) {
        const r = stepOnce(b, dt / n, time, input);
        res.speed = r.speed; res.airborne = r.airborne; res.boosting = r.boosting; res.rough = r.rough;
        res.bigAir = Math.max(res.bigAir, r.bigAir);
        res.landed = res.landed || r.landed;
        res.bumped = res.bumped || r.bumped;
      }
      // final sanity: never leave the rider somewhere strange
      if (!Number.isFinite(b.x + b.y + b.z) || (!b.airborne && !waterAt(b.x, b.z, -0.5))) rescueToWater(b);
      return res;
    },
    update(dt: number, time: number, px: number, pz: number) { updateParked(dt, time, px, pz); },
    respawnSecondsLeft() { return Math.max(0, 60 - respawnTimer); },
    dispose() { disposeAll(); },
  };

  function stepOnce(b: Boat, dt: number, time: number, input: RideInput): RideResult {
      const res: RideResult = { speed: 0, airborne: false, bigAir: 0, landed: false, bumped: false, boosting: false, rough: 0 };
      const t = BOAT_TYPES[b.kind];
      boostLeft = Math.max(0, boostLeft - dt);
      const boosting = (input.boost || boostLeft > 0) && input.mag > 0.1;
      res.boosting = boosting;
      // slow-motion moment right after a big launch
      const pdt = b.airborne && b.dropHeight > 1.2 && b.airTime < 0.55 ? dt * 0.45 : dt;

      if (b.airborne) {
        b.airTime += pdt;
        b.vy -= 19 * pdt;
        b.y += b.vy * pdt;
        b.x += b.vrx * pdt;
        b.z += b.vrz * pdt;
        const w = waterAt(b.x, b.z, 0);
        const floorY = w ? w.y : deps.ground(b.x, b.z);
        if (b.y <= floorY || b.airTime > 2.5) {
          if (!w) rescueToWater(b); // came down on the bank: slide back into the river
          b.y = w ? w.y : b.y;
          b.airborne = false;
          b.vy = 0;
          res.landed = true;
          deps.splash(b.x, b.y, b.z, Math.min(2.4, 1 + b.dropHeight * 0.35));
          deps.playSplash();
        }
        res.airborne = b.airborne;
        res.speed = Math.hypot(b.vrx, b.vrz);
        setBoatPose(b, time, res.speed, 0);
        b.hull.rotation.x = THREE.MathUtils.clamp(-b.vy * 0.04, -0.5, 0.5);
        return res;
      }

      // steering toward the stick direction, faster turns once moving
      const speedNow = Math.hypot(b.vrx, b.vrz);
      if (input.mag > 0.1) {
        const targetYaw = Math.atan2(input.dirX, input.dirZ);
        const grip = Math.min(1, 0.45 + speedNow / 6);
        b.yaw = dampAngle(b.yaw, targetYaw, t.turn * 1.25 * grip, dt);
      }
      // walnut: a little silly spin
      if (t.wobble > 0.5) b.yaw += Math.sin(time * 1.9) * 0.25 * dt * (0.4 + speedNow / t.maxSpeed);

      const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
      let fwd = b.vrx * fx + b.vrz * fz;
      let lat = b.vrx * fz - b.vrz * fx;
      const target = t.maxSpeed * Math.min(1, input.mag) * (boosting ? t.boost : 1);
      const rate = fwd < target ? t.accel * (boosting ? 1.4 : 1) : 6;
      fwd += THREE.MathUtils.clamp(target - fwd, -rate * dt, rate * dt);
      lat *= Math.exp(-5 * dt); // keel keeps it tracking
      if (input.mag < 0.1) fwd *= Math.exp(-0.9 * dt);
      b.vrx = fx * fwd + fz * lat;
      b.vrz = fz * fwd - fx * lat;

      const here = waterAt(b.x, b.z, 0);
      const cur = here ? here.current : { x: 0, z: 0 };
      const rough = here ? here.rough : 0;
      res.rough = rough;
      const nx = b.x + (b.vrx + cur.x) * dt;
      const nz = b.z + (b.vrz + cur.z) * dt;
      const next = waterAt(nx, nz, t.hullRadius - 1);
      if (!next) {
        // nosed into the bank: stay put, lose the speed heading out of the water
        const hit = riverAt(b.x, b.z);
        if (hit && hit.index >= 0) {
          const side = hit.offset >= 0 ? 1 : -1;
          const inx = hit.sample.tz * side, inz = -hit.sample.tx * side; // toward the centreline
          const out = -(b.vrx * inx + b.vrz * inz);
          if (out > 0) { b.vrx += inx * out * 1.2; b.vrz += inz * out * 1.2; }
          b.x += inx * 0.05;
          b.z += inz * 0.05;
        } else {
          b.vrx *= 0.5;
          b.vrz *= 0.5;
        }
        res.bumped = speedNow > 2.5;
      } else if (next.y > b.y + 0.45) {
        // can't paddle up a waterfall: stop at the foot and drift back
        b.vrx = 0;
        b.vrz = 0;
        res.bumped = speedNow > 2.5;
      } else {
        b.x = nx;
        b.z = nz;
        if (next.edge > 0) {
          b.x += next.nx * next.edge;
          b.z += next.nz * next.edge;
          const into = -(b.vrx * next.nx + b.vrz * next.nz);
          if (into > 0) {
            b.vrx += next.nx * into * 1.35;
            b.vrz += next.nz * into * 1.35;
            if (into > 2.2) res.bumped = true;
          }
        }
        if (next.y < b.y - 0.55) {
          // launched off a drop
          b.airborne = true;
          b.airTime = 0;
          b.dropHeight = b.y - next.y;
          b.vy = 2.6 + Math.min(4, speedNow * 0.22);
          b.vrx += cur.x;
          b.vrz += cur.z;
          if (b.dropHeight > 1.0) res.bigAir = b.dropHeight;
        } else {
          b.y = THREE.MathUtils.damp(b.y, next.y, 14, dt);
        }
      }
      if (res.bumped) {
        deps.splash(b.x + Math.sin(b.yaw) * 1.2, b.y, b.z + Math.cos(b.yaw) * 1.2, 1.3);
        deps.playSplash();
      }
      const speed = Math.hypot(b.vrx + cur.x, b.vrz + cur.z);
      res.speed = speed;
      res.airborne = b.airborne;

      // wake & spray
      rippleCd -= dt;
      if (rippleCd <= 0 && speed > 2.5) {
        deps.splash(b.x - Math.sin(b.yaw) * 1.4, b.y, b.z - Math.cos(b.yaw) * 1.4, 0.6 + Math.min(1, speed / 18) * 0.7);
        rippleCd = boosting ? 0.07 : 0.13;
      }
      setBoatPose(b, time, speed, rough);
      // lean into turns
      const yawRate = (b.yaw - lastYaw) / Math.max(dt, 1e-4);
      lastYaw = b.yaw;
      b.hull.rotation.z += THREE.MathUtils.clamp(-yawRate * 0.06 * Math.min(1, speed / 8), -0.22, 0.22) * (1 - t.steady * 0.6);
      if (b.motorFlame) {
        b.motorFlame.visible = boosting;
        b.motorFlame.scale.setScalar(0.8 + Math.random() * 0.5);
      }
      if (b.paddle) {
        const s = Math.min(1, speed / 6);
        b.paddle.rotation.x = Math.sin(time * 6) * 0.9 * s;
        b.paddle.position.x = Math.sin(time * 3) > 0 ? 0.45 : -0.45;
        b.paddle.rotation.z = b.paddle.position.x > 0 ? 0.5 : -0.5;
      }
      return res;
  }

  /** Parked boats bob gently near the player; a boat respawns at a dock nobody can find a boat near. */
  function updateParked(dt: number, time: number, px: number, pz: number) {
      for (const b of boats) {
        if (b === riding) continue;
        if (Math.abs(b.x - px) > 70 || Math.abs(b.z - pz) > 70) continue;
        const w = waterAt(b.x, b.z, 0);
        if (w) {
          // parked boats drift slowly with the current into a quiet spot
          b.y = THREE.MathUtils.damp(b.y, w.y, 6, dt);
        }
        setBoatPose(b, time, 0, w ? w.rough * 0.5 : 0);
      }
      if (riding) { respawnTimer = 0; return; }
      const dock = nearestDock(px, pz);
      const nearDock = Math.hypot(dock.x - px, dock.z - pz) < 14;
      const boatNear = boats.some((b) => Math.hypot(b.x - dock.boatX, b.z - dock.boatZ) < 22);
      if (nearDock && !boatNear) {
        respawnTimer += dt;
        if (respawnTimer >= 60) {
          respawnTimer = 0;
          spawnBoat((DOCK_BOATS[dock.id] ?? ['leaf'])[0] === 'speedboat' ? 'leaf' : (DOCK_BOATS[dock.id] ?? ['leaf'])[0], dock);
        }
      } else {
        respawnTimer = Math.max(0, respawnTimer - dt);
      }
  }

  function disposeAll() {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      scene.remove(root);
  }

  return api;
}

export type BoatSystem = ReturnType<typeof createBoatSystem>;
