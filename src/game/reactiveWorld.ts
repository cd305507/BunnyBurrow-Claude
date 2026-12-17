import * as THREE from 'three';
import { riverAt } from './river';
import {
  BREAKABLE_CRATES,
  BreakablePropDef,
  POND_CENTER,
  POND_RADIUS,
  getPathFactor,
  getStreamCenterX,
  getStreamDepth,
  getTerrainHeight,
} from './worldData';

interface CrateActor {
  def: BreakablePropDef;
  group: THREE.Group;
  baseY: number;
  broken: boolean;
  respawnTimer: number;
}

interface PoppedCarrot {
  mesh: THREE.Group;
  vel: THREE.Vector3;
  active: boolean;
  age: number;
  magnetizing: boolean;
}

interface PebbleState {
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  rotY: number;
  rotX: number;
  moving: boolean;
}

interface WaterRipple {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface PhysicsParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  baseScale: number;
  fadeOut: boolean;
  expand?: boolean;
}

export interface ReactiveWorldSystem {
  group: THREE.Group;
  resolveCrateCollisions: (pos: THREE.Vector3, radius: number) => void;
  checkCrateStomp: (
    px: number,
    py: number,
    pz: number,
    vy: number,
    isGrounded: boolean,
    onSmash: (def: BreakablePropDef) => void,
  ) => boolean;
  triggerPebbleSkitter: (px: number, pz: number, strength: number) => void;
  spawnWaterRipple: (x: number, waterY: number, z: number, strength?: number) => void;
  spawnLeafBurst: (x: number, y: number, z: number, count?: number) => void;
  spawnDustPuff: (x: number, y: number, z: number, strength?: number) => void;
  resetCrates: () => void;
  update: (
    time: number,
    dt: number,
    playerPos: THREE.Vector3,
    onCollectPoppedCarrot: () => void,
  ) => void;
  dispose: () => void;
}

export function createReactiveWorldSystem(): ReactiveWorldSystem {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // ============================================================================
  // 1. Breakable Crates & Barrels (Hop on them to burst into carrots!)
  // ============================================================================
  const crateWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb97c43, roughness: 0.84 }));
  const crateTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x845228, roughness: 0.86 }));
  const barrelHoopMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x454952, roughness: 0.5, metalness: 0.55 }),
  );
  const crateBodyGeo = trackGeo(new THREE.BoxGeometry(0.92, 0.88, 0.92));
  const crateBraceGeo = trackGeo(new THREE.BoxGeometry(0.98, 0.14, 0.98));
  const crateDiagGeo = trackGeo(new THREE.BoxGeometry(0.96, 0.12, 0.96));
  const barrelBodyGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.4, 0.96, 16));
  const barrelRimGeo = trackGeo(new THREE.TorusGeometry(0.43, 0.036, 8, 18));

  const crateActors: CrateActor[] = [];
  for (const def of BREAKABLE_CRATES) {
    const g = new THREE.Group();
    if (def.kind === 'crate') {
      const body = new THREE.Mesh(crateBodyGeo, crateWoodMat);
      body.position.y = 0.44;
      body.castShadow = true;
      body.receiveShadow = true;
      const topBrace = new THREE.Mesh(crateBraceGeo, crateTrimMat);
      topBrace.position.y = 0.82;
      const botBrace = new THREE.Mesh(crateBraceGeo, crateTrimMat);
      botBrace.position.y = 0.08;
      const midBrace = new THREE.Mesh(crateDiagGeo, crateTrimMat);
      midBrace.position.y = 0.45;
      g.add(body, topBrace, botBrace, midBrace);
    } else {
      const body = new THREE.Mesh(barrelBodyGeo, crateWoodMat);
      body.position.y = 0.48;
      body.castShadow = true;
      body.receiveShadow = true;
      const hoop1 = new THREE.Mesh(barrelRimGeo, barrelHoopMat);
      hoop1.rotation.x = Math.PI / 2;
      hoop1.position.y = 0.24;
      const hoop2 = new THREE.Mesh(barrelRimGeo, barrelHoopMat);
      hoop2.rotation.x = Math.PI / 2;
      hoop2.position.y = 0.74;
      g.add(body, hoop1, hoop2);
    }
    const baseY = getTerrainHeight(def.x, def.z);
    // Align prop gently with hillside slope normal so corners never dangle in mid-air
    const hL = getTerrainHeight(def.x - 0.45, def.z);
    const hR = getTerrainHeight(def.x + 0.45, def.z);
    const hB = getTerrainHeight(def.x, def.z - 0.45);
    const hF = getTerrainHeight(def.x, def.z + 0.45);
    const slopeNormal = new THREE.Vector3(hL - hR, 0.9, hB - hF).normalize();
    const slopeQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      slopeNormal,
    );
    const yawQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      def.rotY,
    );
    g.quaternion.multiplyQuaternions(slopeQuat, yawQuat);
    g.position.set(def.x, baseY - 0.06, def.z);
    group.add(g);
    crateActors.push({
      def,
      group: g,
      baseY,
      broken: false,
      respawnTimer: 0,
    });
  }

  // Popped Carrot Pool (physical arcing carrots burst from smashed crates/barrels)
  const carrotOrangeMat = trackMat(
    new THREE.MeshPhysicalMaterial({ color: 0xff7b24, roughness: 0.38, clearcoat: 0.25 }),
  );
  const carrotLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3ea64e, roughness: 0.65 }));
  const carrotConeGeo = trackGeo(new THREE.ConeGeometry(0.14, 0.48, 12));
  const carrotTopGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.24, 8));

  const poppedCarrots: PoppedCarrot[] = [];
  for (let i = 0; i < 18; i++) {
    const cg = new THREE.Group();
    const root = new THREE.Mesh(carrotConeGeo, carrotOrangeMat);
    root.rotation.x = Math.PI;
    root.position.y = 0.24;
    const leaf = new THREE.Mesh(carrotTopGeo, carrotLeafMat);
    leaf.position.y = 0.56;
    cg.add(root, leaf);
    cg.visible = false;
    group.add(cg);
    poppedCarrots.push({
      mesh: cg,
      vel: new THREE.Vector3(),
      active: false,
      age: 0,
      magnetizing: false,
    });
  }
  let carrotCursor = 0;
  const spawnPoppedCarrots = (x: number, y: number, z: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const pc = poppedCarrots[carrotCursor];
      carrotCursor = (carrotCursor + 1) % poppedCarrots.length;
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const spd = 2.6 + Math.random() * 1.4;
      pc.mesh.position.set(x, y + 0.55, z);
      pc.mesh.rotation.set(0.3, a, 0.2);
      pc.mesh.visible = true;
      pc.vel.set(Math.cos(a) * spd, 4.8 + Math.random() * 1.8, Math.sin(a) * spd);
      pc.active = true;
      pc.age = 0;
      pc.magnetizing = false;
    }
  };

  // ============================================================================
  // 2. Skittering Pebbles (Single InstancedMesh, zero cost when idle)
  // ============================================================================
  const pebbleGeo = trackGeo(new THREE.DodecahedronGeometry(0.12, 1));
  pebbleGeo.scale(1.25, 0.62, 1.0);
  const pebbleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa5a095, roughness: 0.9 }));
  const pebbles: PebbleState[] = [];
  const dummy = new THREE.Object3D();

  // Seed smooth pebbles along paths, brook edges, and pond rim
  for (let i = 0; i < 420 && pebbles.length < 130; i++) {
    const px = Math.sin(i * 31.7 + 1.2) * 92;
    const pz = Math.cos(i * 57.3 + 0.4) * 92;
    const nearPath = getPathFactor(px, pz) > 0.14;
    const riverHit = riverAt(px, pz);
    const nearBrook = !!riverHit && riverHit.dist < riverHit.sample.hw + 5 && getStreamDepth(px, pz) < 0.08;
    const dPond = Math.hypot(px - POND_CENTER.x, pz - POND_CENTER.z);
    const nearPond = dPond > POND_RADIUS - 0.5 && dPond < POND_RADIUS + 2.8;
    if (!nearPath && !nearBrook && !nearPond) continue;
    if (getStreamDepth(px, pz) > 0.1) continue;
    const py = getTerrainHeight(px, pz) + 0.04;
    pebbles.push({
      homeX: px,
      homeZ: pz,
      x: px,
      y: py,
      z: pz,
      vx: 0,
      vy: 0,
      vz: 0,
      scale: 0.68 + (i % 5) * 0.16,
      rotY: (i * 1.37) % (Math.PI * 2),
      rotX: 0,
      moving: false,
    });
  }

  const pebblesInst = new THREE.InstancedMesh(pebbleGeo, pebbleMat, Math.max(1, pebbles.length));
  pebblesInst.receiveShadow = true;
  pebbles.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(p.rotX, p.rotY, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    pebblesInst.setMatrixAt(idx, dummy.matrix);
  });
  pebblesInst.count = pebbles.length;
  pebblesInst.instanceMatrix.needsUpdate = true;
  pebblesInst.computeBoundingSphere();
  group.add(pebblesInst);

  let activeMovingPebbles = 0;

  const triggerPebbleSkitter = (px: number, pz: number, strength: number) => {
    const radius = 4.0 + strength * 1.4;
    const rSq = radius * radius;
    for (let i = 0; i < pebbles.length; i++) {
      const p = pebbles[i];
      const dx = p.x - px;
      const dz = p.z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq || dSq < 0.0001) continue;
      const d = Math.sqrt(dSq);
      const push = (1 - d / radius) * (2.6 + strength * 2.2);
      p.vx = (dx / d) * push + (Math.random() - 0.5) * 0.8;
      p.vz = (dz / d) * push + (Math.random() - 0.5) * 0.8;
      p.vy = 1.6 + (1 - d / radius) * (1.8 + strength * 1.3);
      if (!p.moving) {
        p.moving = true;
        activeMovingPebbles++;
      }
    }
  };

  // ============================================================================
  // 3. Expanding Water Ripple Rings & Splash Droplets
  // ============================================================================
  const rippleGeo = trackGeo(new THREE.RingGeometry(0.24, 0.36, 24));
  const ripples: WaterRipple[] = [];
  for (let i = 0; i < 18; i++) {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe6fbff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    group.add(mesh);
    ripples.push({ mesh, mat, life: 0, maxLife: 0.75, startScale: 0.7, endScale: 3.4 });
  }
  let rippleCursor = 0;

  // ============================================================================
  // 4. Shared Particle Pools (Splinters, Leaves, Water Droplets, Landing Dust)
  // ============================================================================
  const particles: PhysicsParticle[] = [];

  const splinterGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.08, 0.08));
  const leafGeo = trackGeo(new THREE.SphereGeometry(0.11, 8, 6));
  leafGeo.scale(1.5, 0.28, 0.85);
  const dropletGeo = trackGeo(new THREE.SphereGeometry(0.065, 8, 6));
  const dustGeo = trackGeo(new THREE.SphereGeometry(0.2, 10, 8));

  const leafMat1 = trackMat(new THREE.MeshStandardMaterial({ color: 0x4db856, roughness: 0.7 }));
  const leafMat2 = trackMat(new THREE.MeshStandardMaterial({ color: 0x76cf62, roughness: 0.7 }));
  const dropletMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdcf7ff,
      roughness: 0.1,
      transparent: true,
      opacity: 0.85,
    }),
  );
  const dustMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf4ebd9,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
  );

  // Splinter pool (indices 0..23)
  const splinterStart = particles.length;
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(splinterGeo, i % 2 === 0 ? crateWoodMat : crateTrimMat);
    m.visible = false;
    group.add(m);
    particles.push({
      mesh: m,
      vel: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.75,
      gravity: 13.5,
      baseScale: 1,
      fadeOut: true,
    });
  }
  let splinterCursor = 0;

  // Leaf pool (indices 24..59)
  const leafStart = particles.length;
  for (let i = 0; i < 36; i++) {
    const m = new THREE.Mesh(leafGeo, i % 2 === 0 ? leafMat1 : leafMat2);
    m.visible = false;
    group.add(m);
    particles.push({
      mesh: m,
      vel: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      life: 0,
      maxLife: 1.0,
      gravity: 3.4,
      baseScale: 1,
      fadeOut: true,
    });
  }
  let leafCursor = 0;

  // Droplet pool (indices 60..83)
  const dropletStart = particles.length;
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(dropletGeo, dropletMat);
    m.visible = false;
    group.add(m);
    particles.push({
      mesh: m,
      vel: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.55,
      gravity: 12.5,
      baseScale: 1,
      fadeOut: true,
    });
  }
  let dropletCursor = 0;

  // Dust puff pool (indices 84..107)
  const dustStart = particles.length;
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(dustGeo, dustMat);
    m.visible = false;
    group.add(m);
    particles.push({
      mesh: m,
      vel: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.55,
      gravity: -0.6,
      baseScale: 0.7,
      fadeOut: true,
      expand: true,
    });
  }
  let dustCursor = 0;

  const spawnSplinters = (x: number, y: number, z: number) => {
    for (let i = 0; i < 12; i++) {
      const p = particles[splinterStart + splinterCursor];
      splinterCursor = (splinterCursor + 1) % 24;
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.4 + Math.random() * 2.8;
      p.mesh.position.set(x, y + 0.5, z);
      p.mesh.visible = true;
      p.vel.set(Math.cos(a) * spd, 3.6 + Math.random() * 2.8, Math.sin(a) * spd);
      p.rotVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      p.maxLife = 0.65 + Math.random() * 0.3;
      p.life = p.maxLife;
      p.baseScale = 0.8 + Math.random() * 0.6;
    }
  };

  const spawnWaterRipple = (x: number, waterY: number, z: number, strength = 1) => {
    const r = ripples[rippleCursor];
    rippleCursor = (rippleCursor + 1) % ripples.length;
    r.mesh.position.set(x, waterY + 0.04, z);
    r.mesh.scale.setScalar(0.6);
    r.mesh.visible = true;
    r.startScale = 0.55;
    r.endScale = 2.6 + strength * 1.4;
    r.maxLife = 0.65 + strength * 0.25;
    r.life = r.maxLife;
    r.mat.opacity = 0.68;

    const dropCount = strength > 1.1 ? 7 : 4;
    for (let i = 0; i < dropCount; i++) {
      const p = particles[dropletStart + dropletCursor];
      dropletCursor = (dropletCursor + 1) % 24;
      const a = (i / dropCount) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 1.1 + Math.random() * (1.2 + strength * 0.9);
      p.mesh.position.set(x, waterY + 0.14, z);
      p.mesh.visible = true;
      p.vel.set(Math.cos(a) * spd, 2.2 + Math.random() * (1.8 + strength), Math.sin(a) * spd);
      p.rotVel.set(0, 0, 0);
      p.maxLife = 0.42 + Math.random() * 0.22;
      p.life = p.maxLife;
      p.baseScale = 0.8 + Math.random() * 0.55;
    }
  };

  const spawnLeafBurst = (x: number, y: number, z: number, count = 6) => {
    for (let i = 0; i < count; i++) {
      const p = particles[leafStart + leafCursor];
      leafCursor = (leafCursor + 1) % 36;
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const spd = 1.2 + Math.random() * 1.7;
      p.mesh.position.set(x + Math.cos(a) * 0.35, y + 0.55 + Math.random() * 0.3, z + Math.sin(a) * 0.35);
      p.mesh.visible = true;
      p.vel.set(Math.cos(a) * spd, 1.9 + Math.random() * 1.8, Math.sin(a) * spd);
      p.rotVel.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
      p.maxLife = 0.85 + Math.random() * 0.45;
      p.life = p.maxLife;
      p.baseScale = 0.75 + Math.random() * 0.55;
    }
  };

  const spawnDustPuff = (x: number, y: number, z: number, strength = 1) => {
    const count = strength > 1.2 ? 12 : 8;
    for (let i = 0; i < count; i++) {
      const p = particles[dustStart + dustCursor];
      dustCursor = (dustCursor + 1) % 24;
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.28;
      const spd = 1.6 + Math.random() * (1.2 + strength * 0.8);
      p.mesh.position.set(x + Math.cos(a) * 0.25, y + 0.14, z + Math.sin(a) * 0.25);
      p.mesh.visible = true;
      p.vel.set(Math.cos(a) * spd, 0.55 + Math.random() * 0.65, Math.sin(a) * spd);
      p.rotVel.set(0, 0, 0);
      p.maxLife = 0.46 + Math.random() * 0.22;
      p.life = p.maxLife;
      p.baseScale = 0.65 + strength * 0.35;
    }
  };

  // ============================================================================
  // Crate Collision & Hop-Burst Checks
  // ============================================================================
  const resolveCrateCollisions = (pos: THREE.Vector3, radius: number) => {
    for (const c of crateActors) {
      if (c.broken) continue;
      // If bunny is jumping above crate height, let them land on top to smash it!
      if (pos.y > c.baseY + 0.52) continue;
      const dx = pos.x - c.def.x;
      const dz = pos.z - c.def.z;
      const minD = radius + 0.56;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        pos.x = c.def.x + (dx / d) * minD;
        pos.z = c.def.z + (dz / d) * minD;
      }
    }
  };

  const checkCrateStomp = (
    px: number,
    py: number,
    pz: number,
    vy: number,
    isGrounded: boolean,
    onSmash: (def: BreakablePropDef) => void,
  ): boolean => {
    for (const c of crateActors) {
      if (c.broken) continue;
      const dx = px - c.def.x;
      const dz = pz - c.def.z;
      if (dx * dx + dz * dz > 1.15 * 1.15) continue;
      // Trigger burst when hopping onto or dropping onto a crate/barrel!
      const aboveBase = py >= c.baseY + 0.32 && py <= c.baseY + 1.55;
      if (aboveBase && (!isGrounded || vy <= 0.5)) {
        c.broken = true;
        c.group.visible = false;
        c.respawnTimer = 75; // Gently regrows after 75s or immediately on Springtime Bell
        spawnSplinters(c.def.x, c.baseY, c.def.z);
        spawnDustPuff(c.def.x, c.baseY + 0.1, c.def.z, 0.9);
        spawnPoppedCarrots(c.def.x, c.baseY, c.def.z, c.def.carrots);
        onSmash(c.def);
        return true;
      }
    }
    return false;
  };

  const resetCrates = () => {
    for (const c of crateActors) {
      c.broken = false;
      c.respawnTimer = 0;
      c.group.visible = true;
    }
  };

  const update = (
    time: number,
    dt: number,
    playerPos: THREE.Vector3,
    onCollectPoppedCarrot: () => void,
  ) => {
    // Respawn broken crates gently after timer expires (when player isn't right on top)
    for (const c of crateActors) {
      if (!c.broken) continue;
      c.respawnTimer -= dt;
      if (c.respawnTimer <= 0) {
        const distSq = (playerPos.x - c.def.x) ** 2 + (playerPos.z - c.def.z) ** 2;
        if (distSq > 16 * 16) {
          c.broken = false;
          c.group.visible = true;
        }
      }
    }

    // Update popped bonus carrots
    for (const pc of poppedCarrots) {
      if (!pc.active) continue;
      pc.age += dt;
      const dx = playerPos.x - pc.mesh.position.x;
      const dy = playerPos.y + 0.65 - pc.mesh.position.y;
      const dz = playerPos.z - pc.mesh.position.z;
      const dSq = dx * dx + dy * dy + dz * dz;

      if (pc.age > 0.28 && dSq < 4.5 * 4.5) {
        pc.magnetizing = true;
      }

      if (pc.magnetizing) {
        const d = Math.sqrt(dSq);
        if (d < 0.72 || pc.age > 6) {
          pc.active = false;
          pc.mesh.visible = false;
          onCollectPoppedCarrot();
          continue;
        }
        const pull = 12.5 * dt;
        pc.mesh.position.x += (dx / d) * pull;
        pc.mesh.position.y += (dy / d) * pull;
        pc.mesh.position.z += (dz / d) * pull;
        pc.mesh.rotation.y += dt * 7;
      } else {
        pc.vel.y -= 15.5 * dt;
        pc.mesh.position.addScaledVector(pc.vel, dt);
        pc.mesh.rotation.y += dt * 4.2;
        const gy = getTerrainHeight(pc.mesh.position.x, pc.mesh.position.z) + 0.08;
        if (pc.mesh.position.y <= gy) {
          pc.mesh.position.y = gy;
          if (Math.abs(pc.vel.y) > 1.4) {
            pc.vel.y = -pc.vel.y * 0.42;
            pc.vel.x *= 0.55;
            pc.vel.z *= 0.55;
          } else {
            pc.vel.set(0, 0, 0);
            pc.mesh.position.y = gy + Math.sin(time * 4.5 + pc.age) * 0.06;
          }
        }
        if (pc.age > 18) {
          pc.active = false;
          pc.mesh.visible = false;
        }
      }
    }

    // Update skittering pebbles only when at least one is moving
    if (activeMovingPebbles > 0) {
      let dirty = false;
      for (let i = 0; i < pebbles.length; i++) {
        const p = pebbles[i];
        if (!p.moving) continue;
        dirty = true;
        p.vy -= 14.0 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rotX += (Math.abs(p.vx) + Math.abs(p.vz)) * dt * 2.5;
        p.rotY += dt * 3.0;
        const gy = getTerrainHeight(p.x, p.z) + 0.04;
        if (p.y <= gy) {
          p.y = gy;
          if (Math.abs(p.vy) > 0.75) {
            p.vy = -p.vy * 0.36;
            p.vx *= 0.58;
            p.vz *= 0.58;
          } else {
            p.vx *= 0.75;
            p.vz *= 0.75;
            p.vy = 0;
            if (Math.hypot(p.vx, p.vz) < 0.08) {
              p.moving = false;
              activeMovingPebbles = Math.max(0, activeMovingPebbles - 1);
            }
          }
        }
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rotX, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        pebblesInst.setMatrixAt(i, dummy.matrix);
      }
      if (dirty) {
        pebblesInst.instanceMatrix.needsUpdate = true;
      }
    }

    // Update expanding water ripples
    for (const r of ripples) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      const sc = THREE.MathUtils.lerp(r.startScale, r.endScale, p);
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = (1 - p) * (1 - p) * 0.65;
    }

    // Update shared particles (splinters, leaves, droplets, dust)
    for (const p of particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= p.gravity * dt;
      // Gentle flutter drag for leaves & dust
      if (p.gravity < 5) {
        p.vel.x *= 1 - Math.min(0.4, dt * 1.6);
        p.vel.z *= 1 - Math.min(0.4, dt * 1.6);
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;
      const t = p.life / p.maxLife;
      if (p.expand) {
        const sc = p.baseScale * (0.7 + (1 - t) * 1.35) * Math.min(1, t * 2.2);
        p.mesh.scale.setScalar(Math.max(0.05, sc));
      } else if (p.fadeOut) {
        p.mesh.scale.setScalar(Math.max(0.04, p.baseScale * Math.min(1, t * 1.8)));
      }
    }
  };

  return {
    group,
    resolveCrateCollisions,
    checkCrateStomp,
    triggerPebbleSkitter,
    spawnWaterRipple,
    spawnLeafBurst,
    spawnDustPuff,
    resetCrates,
    update,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
