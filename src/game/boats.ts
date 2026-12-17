// Bramble River boats: five hand-built boat types with their own handling,
// simple stable physics (buoyancy bob, current, soft bank collisions, jumps
// off drops), parked boats at docks and respawning.
import * as THREE from 'three';
import {
  RIVER,
  RIVER_DOCKS,
  RiverDock,
  nearestDock,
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
  leaf: { name: 'Leaf Boat', maxSpeed: 12, accel: 14, turn: 3.4, boost: 1.35, wobble: 0.15, steady: 0.2, hullRadius: 1.0, seatY: 0.14, passengers: 0, blurb: 'Tiny and nimble' },
  walnut: { name: 'Walnut Shell Tub', maxSpeed: 13, accel: 12, turn: 2.6, boost: 1.4, wobble: 1, steady: 0, hullRadius: 1.05, seatY: 0.22, passengers: 0, blurb: 'Bouncy and silly' },
  lily: { name: 'Lily Pad Raft', maxSpeed: 10.5, accel: 8, turn: 1.9, boost: 1.3, wobble: 0, steady: 1, hullRadius: 1.55, seatY: 0.1, passengers: 3, blurb: 'Wide and steady, seats 3 babies' },
  canoe: { name: 'Wooden Canoe', maxSpeed: 18, accel: 8.5, turn: 1.8, boost: 1.35, wobble: 0.1, steady: 0.5, hullRadius: 1.2, seatY: 0.16, passengers: 0, blurb: 'Fast on the straights' },
  speedboat: { name: 'Carrot Speedboat', maxSpeed: 22, accel: 15, turn: 2.4, boost: 1.75, wobble: 0.15, steady: 0.6, hullRadius: 1.3, seatY: 0.3, passengers: 0, blurb: 'The fastest, with a boost' },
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

function hullHalf(rx: number, ry: number, rz: number, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  g.scale(rx, ry, rz);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

function buildBoatMesh(kind: BoatKind): { group: THREE.Group; hull: THREE.Group; flame?: THREE.Mesh; paddle?: THREE.Group; seats: THREE.Object3D[] } {
  const group = new THREE.Group();
  const hull = new THREE.Group();
  group.add(hull);
  const seats: THREE.Object3D[] = [];
  let flame: THREE.Mesh | undefined;
  let paddle: THREE.Group | undefined;
  if (kind === 'leaf') {
    const leafMat = std(0x6dbb45, 0.55, { side: THREE.DoubleSide });
    const h = hullHalf(0.85, 0.32, 1.55, leafMat);
    hull.add(h);
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.0, 6), std(0xa7d86a));
    rib.rotation.x = Math.PI / 2;
    rib.position.y = 0.02;
    hull.add(rib);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.8, 6), std(0x4e8a2e));
    stem.position.set(0, 0.25, -1.65);
    stem.rotation.x = -0.9;
    hull.add(stem);
    // curled leaf tip
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.5, 8), leafMat);
    tip.position.set(0, 0.1, 1.55);
    tip.rotation.x = Math.PI / 2 + 0.4;
    hull.add(tip);
  } else if (kind === 'walnut') {
    const shellMat = std(0x9a6a3c, 0.85);
    const h = hullHalf(1.0, 0.62, 1.15, shellMat);
    hull.add(h);
    const ridgeMat = std(0x7b5230, 0.9);
    for (let k = -2; k <= 2; k++) {
      const ridge = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.05, 6, 22, Math.PI), ridgeMat);
      ridge.rotation.set(Math.PI / 2, 0, 0);
      ridge.scale.set(1, 1.12, 0.62);
      ridge.position.x = k * 0.02;
      ridge.rotation.z = k * 0.32;
      ridge.rotation.y = Math.PI / 2;
      hull.add(ridge);
    }
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.07, 8, 28), std(0xb88452, 0.8));
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1, 1.15, 1);
    hull.add(rim);
  } else if (kind === 'lily') {
    const padMat = std(0x46a65a, 0.7);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.5, 0.16, 32, 1, false, 0.35, Math.PI * 2 - 0.7), padMat);
    pad.castShadow = true;
    pad.receiveShadow = true;
    hull.add(pad);
    const vein = std(0x6cc477);
    for (let k = 0; k < 7; k++) {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 1.45), vein);
      const a = 0.35 + (k / 6) * (Math.PI * 2 - 0.7);
      v.position.set(Math.sin(a) * 0.72, 0.09, Math.cos(a) * 0.72);
      v.rotation.y = a;
      hull.add(v);
    }
    const flower = new THREE.Group();
    const petalMat = std(0xffb7d0, 0.45);
    for (let k = 0; k < 6; k++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), petalMat);
      p.scale.set(0.6, 0.35, 1.2);
      const a = (k / 6) * Math.PI * 2;
      p.position.set(Math.sin(a) * 0.16, 0.12, Math.cos(a) * 0.16);
      p.rotation.y = a;
      flower.add(p);
    }
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), std(0xffe066));
    center.position.set(0, 0.18, 0);
    flower.add(center);
    flower.position.set(-0.9, 0.06, -0.7);
    hull.add(flower);
    // three little passenger cushions behind the driver
    const cushion = std(0xfff2d6, 0.8);
    [[0.75, -0.55], [-0.75, -0.55], [0, -1.05]].forEach(([sx, sz]) => {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.1, 14), cushion);
      c.position.set(sx, 0.12, sz);
      hull.add(c);
      const seat = new THREE.Object3D();
      seat.position.set(sx, 0.17, sz);
      hull.add(seat);
      seats.push(seat);
    });
  } else if (kind === 'canoe') {
    const wood = std(0xb5743f, 0.7);
    const h = hullHalf(0.62, 0.48, 2.3, wood);
    hull.add(h);
    const gun = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 30), std(0x7a4a26, 0.8));
    gun.rotation.x = Math.PI / 2;
    gun.scale.set(0.62, 2.3, 1);
    hull.add(gun);
    for (const z of [-0.9, 0.9]) {
      const thwart = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.16), std(0x7a4a26, 0.8));
      thwart.position.set(0, -0.02, z);
      hull.add(thwart);
    }
    paddle = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), std(0xd8b07a));
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.42, 0.04), std(0xd8b07a));
    blade.position.y = -0.85;
    paddle.add(shaft, blade);
    paddle.position.set(0.45, 0.6, 0.15);
    paddle.rotation.z = 0.5;
    group.add(paddle);
  } else {
    const carrot = std(0xf2792b, 0.5);
    const g = new THREE.ConeGeometry(0.95, 3.2, 20, 1, true);
    g.rotateX(Math.PI / 2);
    const nose = new THREE.Mesh(g, carrot);
    nose.scale.set(1, 0.55, 1);
    nose.position.z = 0.35;
    nose.castShadow = true;
    hull.add(nose);
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.95, 20), carrot);
    back.scale.set(1, 0.55, 1);
    back.position.z = -1.25;
    back.rotation.y = Math.PI;
    hull.add(back);
    const lineMat = std(0xd8641f, 0.6);
    for (const z of [-0.4, 0.4, 1.1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62 - z * 0.12, 0.025, 6, 20), lineMat);
      ring.scale.set(1, 0.55, 1);
      ring.position.z = z;
      hull.add(ring);
    }
    const leafMat = std(0x4caf50, 0.6);
    for (let k = 0; k < 5; k++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.9, 6), leafMat);
      leaf.position.set((k - 2) * 0.14, 0.55, -1.25);
      leaf.rotation.set(-0.5, 0, (k - 2) * 0.28);
      hull.add(leaf);
    }
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), std(0x5b6670, 0.4, { metalness: 0.5 }));
    motor.position.set(0, 0.12, -1.48);
    hull.add(motor);
    const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), std(0x39424a, 0.4));
    prop.position.set(0, -0.25, -1.55);
    hull.add(prop);
    flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 10), new THREE.MeshBasicMaterial({ color: 0xffd060, transparent: true, opacity: 0.85 }));
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(0, 0.12, -2.0);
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

  const spawnBoat = (kind: BoatKind, dock: RiverDock, slot = 0): Boat => {
    const built = buildBoatMesh(kind);
    const r = RIVER[dock.index];
    const along = slot * 3.4;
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

  return {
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
        const wy = w ? w.y : b.y - 10;
        if (w && b.y <= wy) {
          b.y = wy;
          b.airborne = false;
          b.vy = 0;
          res.landed = true;
          deps.splash(b.x, wy, b.z, Math.min(2.4, 1 + b.dropHeight * 0.35));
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
        // ran aground: stop and nudge back
        b.vrx *= -0.25;
        b.vrz *= -0.25;
        res.bumped = speedNow > 2.5;
      } else if (next.y > b.y + 0.45) {
        // can't paddle up a waterfall
        b.vrx *= -0.3;
        b.vrz *= -0.3;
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
    },
    /** Parked boats bob gently near the player; a boat respawns at a dock nobody can find a boat near. */
    update(dt: number, time: number, px: number, pz: number) {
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
    },
    respawnSecondsLeft() { return Math.max(0, 60 - respawnTimer); },
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      scene.remove(root);
    },
  };
}

export type BoatSystem = ReturnType<typeof createBoatSystem>;
