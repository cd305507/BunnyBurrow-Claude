import * as THREE from 'three';
import { warpPoint } from './layoutWarp';
import {
  BabyBunnyDef,
  BabyMapState,
  FUR_PALETTES,
  FurColorId,
  SCARF_PALETTES,
  ScarfColorId,
} from './types';
import {
  BABY_BUNNIES,
  LANDMARKS,
  getTerrainHeight,
  getWalkableHeight,
} from './worldData';

type BabyMode = 'lost' | 'reunion' | 'following' | 'village';
type VillageActivity = 'well_play' | 'wander' | 'nap' | 'gather';

interface RuntimeBaby {
  def: BabyBunnyDef;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftEar: THREE.Group;
  rightEar: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  tail: THREE.Mesh;
  bubbleSprite: THREE.Sprite;
  bubbleMat: THREE.SpriteMaterial;
  contactShadow: THREE.Mesh;
  mode: BabyMode;
  x: number;
  y: number;
  z: number;
  yaw: number;
  reunionTimer: number;
  followTimer: number;
  followTrailTimer: number;
  hopPhase: number;
  // Village resident AI state
  villageRole: 'well' | 'wander' | 'nap';
  activity: VillageActivity;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  pauseTimer: number;
  celebrateTimer: number;
  phaseOffset: number;
}

interface FloatingParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
  active: boolean;
}

export interface BabyKeepOutZone {
  x: number;
  z: number;
  radius: number;
}

export interface BabyBunnySystem {
  group: THREE.Group;
  syncRescued: (rescuedIds: string[]) => void;
  rescueBaby: (id: string, playerPos: THREE.Vector3) => BabyBunnyDef | null;
  triggerVillageCelebrate: (id: string) => void;
  findNearbyLostBaby: (
    playerPos: THREE.Vector3,
    maxDist?: number,
  ) => { def: BabyBunnyDef; x: number; y: number; z: number } | null;
  findNearbyVillageBaby: (
    playerPos: THREE.Vector3,
    maxDist?: number,
    facingYaw?: number,
  ) => { def: BabyBunnyDef; x: number; y: number; z: number } | null;
  getBabyPosition: (id: string) => { x: number; z: number } | null;
  getMapStates: (
    exploredCells: string[],
    discoveredLandmarks: string[],
  ) => BabyMapState[];
  settleFollowingToVillage: () => void;
  update: (
    time: number,
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    isInInterior: boolean,
    keepOutZones?: BabyKeepOutZone[],
  ) => void;
  dispose: () => void;
}

function normalizeAngle(a: number): number {
  let diff = a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function createExclamationBubbleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  // Soft outer halo
  const halo = ctx.createRadialGradient(64, 58, 16, 64, 58, 56);
  halo.addColorStop(0, 'rgba(255, 240, 196, 0.72)');
  halo.addColorStop(1, 'rgba(255, 240, 196, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(64, 58, 56, 0, Math.PI * 2);
  ctx.fill();

  // Speech bubble body
  ctx.fillStyle = '#fffdf7';
  ctx.strokeStyle = '#ec5b78';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(64, 54, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Bubble pointer tail
  ctx.fillStyle = '#fffdf7';
  ctx.beginPath();
  ctx.moveTo(52, 83);
  ctx.lineTo(64, 104);
  ctx.lineTo(76, 83);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(53, 84);
  ctx.lineTo(64, 103);
  ctx.lineTo(75, 84);
  ctx.stroke();

  // Crisp "!" mark
  ctx.fillStyle = '#e03e62';
  ctx.font = '900 48px "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 64, 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createHeartGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.08);
  shape.bezierCurveTo(0, 0.22, -0.22, 0.24, -0.22, 0.06);
  shape.bezierCurveTo(-0.22, -0.08, -0.05, -0.18, 0, -0.26);
  shape.bezierCurveTo(0.05, -0.18, 0.22, -0.08, 0.22, 0.06);
  shape.bezierCurveTo(0.22, 0.24, 0, 0.22, 0, 0.08);
  return new THREE.ShapeGeometry(shape, 8);
}

// Compute a pleasant, collision-free Cloverfield Village home spot for each of the 24 babies
function getVillageSlot(index: number): {
  x: number;
  z: number;
  role: 'well' | 'wander' | 'nap';
} {
  // 8 play near Stone Well (0, -7) with generous breathing room
  if (index < 8) {
    const angle = (index / 8) * Math.PI * 2 + 0.35;
    const rad = 3.1 + (index % 2) * 0.95;
    return {
      x: 0.0 + Math.cos(angle) * rad,
      z: -7.0 + Math.sin(angle) * rad,
      role: 'well',
    };
  }
  // 8 wander around sunny Cloverfield Square & burrow lane
  if (index < 16) {
    const spots: Array<[number, number]> = [
      [4.2, -1.8],
      [-6.8, 1.4],
      [5.4, 3.8],
      [-7.8, -6.5],
      [3.8, -12.6],
      [-4.6, -13.8],
      [7.6, -1.4],
      [-2.4, 5.2],
    ];
    const w = warpPoint(...spots[index - 8]);
    return { x: w.x, z: w.z, role: 'wander' };
  }
  // 8 cozy sun-nappers on sunny clover patches near square edges
  const napSpots: Array<[number, number]> = [
    [-9.5, 8.8],
    [7.8, 7.6],
    [-11.8, -16.2],
    [13.8, -7.8],
    [2.6, 8.6],
    [-5.8, 9.2],
    [14.2, -2.5],
    [-13.4, -7.8],
  ];
  const { x, z } = warpPoint(...napSpots[index - 16]);
  return { x, z, role: 'nap' };
}

export function createBabyBunnySystem(
  contactShadowMat: THREE.MeshBasicMaterial,
  furTex?: THREE.Texture,
): BabyBunnySystem {
  const group = new THREE.Group();
  const entries: RuntimeBaby[] = [];

  // Shared lightweight geometries across all 24 babies (phone-friendly!)
  const shadowGeo = new THREE.PlaneGeometry(0.68, 0.68);
  const torsoGeo = new THREE.SphereGeometry(0.245, 16, 12);
  torsoGeo.scale(1.04, 0.96, 1.06);
  const bellyGeo = new THREE.SphereGeometry(0.18, 12, 10);
  bellyGeo.scale(0.88, 0.92, 0.62);
  const headGeo = new THREE.SphereGeometry(0.235, 16, 12);
  headGeo.scale(1.08, 0.95, 1.02);
  const snoutGeo = new THREE.SphereGeometry(0.08, 10, 8);
  snoutGeo.scale(1.12, 0.82, 0.85);
  const noseGeo = new THREE.SphereGeometry(0.036, 10, 8);
  const eyeGeo = new THREE.SphereGeometry(0.044, 10, 8);
  const glintGeo = new THREE.SphereGeometry(0.015, 6, 6);
  const blushGeo = new THREE.SphereGeometry(0.056, 8, 8);
  blushGeo.scale(1.15, 0.72, 0.42);
  const earOuterGeo = new THREE.CapsuleGeometry(0.052, 0.21, 6, 10);
  earOuterGeo.scale(1.02, 1.0, 0.56);
  const earInnerGeo = new THREE.CapsuleGeometry(0.03, 0.145, 6, 8);
  earInnerGeo.scale(1.0, 1.0, 0.45);
  const armGeo = new THREE.SphereGeometry(0.068, 8, 8);
  armGeo.scale(0.88, 1.15, 0.9);
  const footGeo = new THREE.SphereGeometry(0.088, 10, 8);
  footGeo.scale(0.85, 0.65, 1.32);
  const tailGeo = new THREE.SphereGeometry(0.095, 10, 8);
  const scarfRingGeo = new THREE.TorusGeometry(0.18, 0.046, 8, 18);
  const scarfTailGeo = new THREE.CapsuleGeometry(0.036, 0.12, 6, 8);
  scarfTailGeo.scale(1.05, 1.0, 0.55);

  // Shared materials cached by fur/scarf ID so GPU uses very few material instances
  const furMatCache = new Map<FurColorId, THREE.MeshStandardMaterial>();
  const bellyMatCache = new Map<FurColorId, THREE.MeshStandardMaterial>();
  const innerEarMatCache = new Map<FurColorId, THREE.MeshStandardMaterial>();
  const scarfMatCache = new Map<ScarfColorId, THREE.MeshStandardMaterial>();

  const getFurMats = (furColor: FurColorId) => {
    const pal = FUR_PALETTES[furColor] ?? FUR_PALETTES.cream;
    if (!furMatCache.has(furColor)) {
      furMatCache.set(
        furColor,
        new THREE.MeshStandardMaterial({
          color: pal.primary,
          map: furTex ?? null,
          roughness: 0.88,
          metalness: 0,
        }),
      );
      bellyMatCache.set(
        furColor,
        new THREE.MeshStandardMaterial({
          color: pal.belly,
          roughness: 0.9,
          metalness: 0,
        }),
      );
      innerEarMatCache.set(
        furColor,
        new THREE.MeshStandardMaterial({
          color: pal.innerEar,
          roughness: 0.72,
          metalness: 0,
        }),
      );
    }
    return {
      furMat: furMatCache.get(furColor)!,
      bellyMat: bellyMatCache.get(furColor)!,
      innerEarMat: innerEarMatCache.get(furColor)!,
    };
  };

  const getScarfMat = (scarfColor: ScarfColorId) => {
    if (!scarfMatCache.has(scarfColor)) {
      const pal = SCARF_PALETTES[scarfColor] ?? SCARF_PALETTES.clover;
      scarfMatCache.set(
        scarfColor,
        new THREE.MeshStandardMaterial({
          color: pal.hex,
          roughness: 0.82,
          metalness: 0,
        }),
      );
    }
    return scarfMatCache.get(scarfColor)!;
  };

  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x221712,
    roughness: 0.12,
    metalness: 0.08,
  });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0xf48a98, roughness: 0.35 });
  const blushMat = new THREE.MeshStandardMaterial({
    color: 0xf69aa8,
    roughness: 0.85,
    transparent: true,
    opacity: 0.6,
  });

  const bubbleTex = createExclamationBubbleTexture();

  // Pooled 3D Hearts (for happy reunion) & Hop Trail Puffs (for following home)
  const heartGeo = createHeartGeometry();
  const heartMatPink = new THREE.MeshBasicMaterial({
    color: 0xff5a87,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
  });
  const heartMatCoral = new THREE.MeshBasicMaterial({
    color: 0xff8ea6,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
  });
  const puffGeo = new THREE.SphereGeometry(0.11, 8, 6);
  const puffMat = new THREE.MeshBasicMaterial({
    color: 0xfff8dc,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  const hearts: FloatingParticle[] = [];
  for (let i = 0; i < 28; i++) {
    const mesh = new THREE.Mesh(heartGeo, i % 2 === 0 ? heartMatPink : heartMatCoral);
    mesh.visible = false;
    group.add(mesh);
    hearts.push({
      mesh,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 1,
      baseScale: 1,
      active: false,
    });
  }

  const trailPuffs: FloatingParticle[] = [];
  for (let i = 0; i < 36; i++) {
    const mesh = new THREE.Mesh(puffGeo, puffMat);
    mesh.visible = false;
    group.add(mesh);
    trailPuffs.push({
      mesh,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 1,
      baseScale: 1,
      active: false,
    });
  }

  const spawnHeartsBurst = (x: number, y: number, z: number, count = 10) => {
    let spawned = 0;
    for (const p of hearts) {
      if (p.active) continue;
      const angle = (spawned / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
      const speed = 0.6 + Math.random() * 0.9;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.95 + Math.random() * 0.55;
      p.vx = Math.cos(angle) * speed;
      p.vy = 1.6 + Math.random() * 1.1;
      p.vz = Math.sin(angle) * speed;
      p.baseScale = 0.72 + Math.random() * 0.45;
      p.mesh.position.set(x, y + 0.65, z);
      p.mesh.scale.setScalar(p.baseScale);
      p.mesh.visible = true;
      spawned += 1;
      if (spawned >= count) break;
    }
  };

  const spawnTrailPuff = (x: number, y: number, z: number) => {
    for (const p of trailPuffs) {
      if (p.active) continue;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.55 + Math.random() * 0.2;
      p.vx = (Math.random() - 0.5) * 0.3;
      p.vy = 0.35 + Math.random() * 0.25;
      p.vz = (Math.random() - 0.5) * 0.3;
      p.baseScale = 0.75 + Math.random() * 0.4;
      p.mesh.position.set(x, y + 0.14, z);
      p.mesh.scale.setScalar(p.baseScale);
      p.mesh.visible = true;
      break;
    }
  };

  const getLostY = (def: BabyBunnyDef) => {
    if (def.yOffset !== undefined && def.yOffset > 0) {
      return getTerrainHeight(def.x, def.z) + def.yOffset;
    }
    return getTerrainHeight(def.x, def.z);
  };

  BABY_BUNNIES.forEach((def, idx) => {
    const { furMat, bellyMat, innerEarMat } = getFurMats(def.furColor);
    const scarfMat = getScarfMat(def.scarfColor);

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const contactShadow = new THREE.Mesh(shadowGeo, contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.02;
    root.add(contactShadow);

    // Round chubby baby torso
    const torso = new THREE.Mesh(torsoGeo, furMat);
    torso.position.set(0, 0.28, 0);
    torso.castShadow = true;
    bodyPivot.add(torso);

    const belly = new THREE.Mesh(bellyGeo, bellyMat);
    belly.position.set(0, 0.27, 0.14);
    bodyPivot.add(belly);

    // Tiny cozy scarf around the neck
    const scarfGroup = new THREE.Group();
    scarfGroup.position.set(0, 0.455, 0.02);
    const scarfRing = new THREE.Mesh(scarfRingGeo, scarfMat);
    scarfRing.rotation.x = Math.PI / 2 + 0.1;
    const scarfTail = new THREE.Mesh(scarfTailGeo, scarfMat);
    scarfTail.position.set(0.11, -0.08, 0.13);
    scarfTail.rotation.set(-0.22, 0, -0.24);
    scarfGroup.add(scarfRing, scarfTail);
    bodyPivot.add(scarfGroup);

    // Big cute round baby head
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.61, 0.04);
    bodyPivot.add(headGroup);

    const headMesh = new THREE.Mesh(headGeo, furMat);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    const snout = new THREE.Mesh(snoutGeo, bellyMat);
    snout.position.set(0, -0.04, 0.2);
    const nose = new THREE.Mesh(noseGeo, noseMat);
    nose.position.set(0, -0.008, 0.255);
    headGroup.add(snout, nose);

    [-1, 1].forEach((side) => {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(side * 0.105, 0.042, 0.19);
      const glint = new THREE.Mesh(glintGeo, glintMat);
      glint.position.set(side * 0.105 + 0.013, 0.058, 0.224);
      const blush = new THREE.Mesh(blushGeo, blushMat);
      blush.position.set(side * 0.15, -0.032, 0.175);
      blush.rotation.y = side * 0.45;
      headGroup.add(eye, glint, blush);
    });

    const buildBabyEar = (side: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.095, 0.17, -0.01);
      const outer = new THREE.Mesh(earOuterGeo, furMat);
      outer.position.y = 0.135;
      outer.castShadow = true;
      const inner = new THREE.Mesh(earInnerGeo, innerEarMat);
      inner.position.set(0, 0.13, 0.02);
      pivot.add(outer, inner);
      return pivot;
    };
    const leftEar = buildBabyEar(-1);
    const rightEar = buildBabyEar(1);
    headGroup.add(leftEar, rightEar);

    // Stubby paws, hind feet & puff tail
    const leftArm = new THREE.Mesh(armGeo, bellyMat);
    leftArm.position.set(-0.18, 0.33, 0.13);
    const rightArm = new THREE.Mesh(armGeo, bellyMat);
    rightArm.position.set(0.18, 0.33, 0.13);

    const leftFoot = new THREE.Mesh(footGeo, bellyMat);
    leftFoot.position.set(-0.13, 0.07, 0.11);
    const rightFoot = new THREE.Mesh(footGeo, bellyMat);
    rightFoot.position.set(0.13, 0.07, 0.11);

    const tail = new THREE.Mesh(tailGeo, bellyMat);
    tail.position.set(0, 0.2, -0.25);
    bodyPivot.add(leftArm, rightArm, leftFoot, rightFoot, tail);

    // Floating soft pulsing "!" bubble visible from ~15m away
    const bubbleMat = new THREE.SpriteMaterial({
      map: bubbleTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const bubbleSprite = new THREE.Sprite(bubbleMat);
    bubbleSprite.position.set(0, 1.38, 0);
    bubbleSprite.scale.set(0.68, 0.68, 1);
    bubbleSprite.visible = false;
    root.add(bubbleSprite);

    const startY = getLostY(def);
    root.position.set(def.x, startY, def.z);
    group.add(root);

    const slot = getVillageSlot(idx);
    entries.push({
      def,
      root,
      bodyPivot,
      headGroup,
      leftEar,
      rightEar,
      leftArm,
      rightArm,
      tail,
      bubbleSprite,
      bubbleMat,
      contactShadow,
      mode: 'lost',
      x: def.x,
      y: startY,
      z: def.z,
      yaw: (idx * 1.1) % (Math.PI * 2),
      reunionTimer: 0,
      followTimer: 0,
      followTrailTimer: 0,
      hopPhase: idx * 0.7,
      villageRole: slot.role,
      activity: slot.role === 'well' ? 'well_play' : slot.role === 'nap' ? 'nap' : 'wander',
      homeX: slot.x,
      homeZ: slot.z,
      targetX: slot.x,
      targetZ: slot.z,
      pauseTimer: (idx % 5) * 0.8,
      celebrateTimer: 0,
      phaseOffset: idx * 0.93,
    });
  });

  const placeInVillage = (b: RuntimeBaby) => {
    b.mode = 'village';
    b.x = b.homeX;
    b.z = b.homeZ;
    b.y = getWalkableHeight(b.x, b.z);
    b.bubbleSprite.visible = false;
    b.bubbleMat.opacity = 0;
    b.root.position.set(b.x, b.y, b.z);
    b.bodyPivot.position.set(0, 0, 0);
    b.bodyPivot.rotation.set(0, 0, 0);
    b.bodyPivot.scale.set(1, 1, 1);
  };

  const syncRescued = (rescuedIds: string[]) => {
    const rescuedSet = new Set(rescuedIds);
    for (const b of entries) {
      if (rescuedSet.has(b.def.id)) {
        if (b.mode === 'lost') {
          placeInVillage(b);
        }
      } else {
        b.mode = 'lost';
        b.x = b.def.x;
        b.z = b.def.z;
        b.y = getLostY(b.def);
        b.reunionTimer = 0;
        b.followTimer = 0;
        b.root.position.set(b.x, b.y, b.z);
        b.bodyPivot.position.set(0, 0, 0);
        b.bodyPivot.rotation.set(0, 0, 0);
        b.bodyPivot.scale.set(1, 1, 1);
      }
    }
  };

  const rescueBaby = (id: string, playerPos: THREE.Vector3): BabyBunnyDef | null => {
    const entry = entries.find((b) => b.def.id === id && b.mode === 'lost');
    if (!entry) return null;
    entry.mode = 'reunion';
    entry.reunionTimer = 1.65;
    entry.followTimer = 15.0;
    entry.followTrailTimer = 0;
    entry.bubbleSprite.visible = false;
    entry.bubbleMat.opacity = 0;
    entry.yaw = Math.atan2(playerPos.x - entry.x, playerPos.z - entry.z);
    spawnHeartsBurst(entry.x, entry.y, entry.z, 12);
    return entry.def;
  };

  const triggerVillageCelebrate = (id: string) => {
    const entry = entries.find((b) => b.def.id === id && b.mode === 'village');
    if (!entry) return;
    entry.celebrateTimer = 1.4;
    spawnHeartsBurst(entry.x, entry.y, entry.z, 6);
  };

  const settleFollowingToVillage = () => {
    for (const b of entries) {
      if (b.mode === 'reunion' || b.mode === 'following') {
        placeInVillage(b);
      }
    }
  };

  const findNearbyLostBaby: BabyBunnySystem['findNearbyLostBaby'] = (
    playerPos,
    maxDist = 3.25,
  ) => {
    let best: { def: BabyBunnyDef; x: number; y: number; z: number } | null = null;
    let bestDist = maxDist;
    for (const b of entries) {
      if (b.mode !== 'lost') continue;
      const horiz = Math.hypot(playerPos.x - b.x, playerPos.z - b.z);
      const vert = Math.abs(playerPos.y - b.y);
      if (horiz < bestDist && vert < 2.2) {
        bestDist = horiz;
        best = { def: b.def, x: b.x, y: b.y, z: b.z };
      }
    }
    return best;
  };

  const findNearbyVillageBaby: BabyBunnySystem['findNearbyVillageBaby'] = (
    playerPos,
    maxDist = 2.65,
    facingYaw,
  ) => {
    let best: { def: BabyBunnyDef; x: number; y: number; z: number } | null = null;
    let bestScore = Infinity;
    const fx = facingYaw !== undefined ? Math.sin(facingYaw) : 0;
    const fz = facingYaw !== undefined ? Math.cos(facingYaw) : 0;

    for (const b of entries) {
      if (b.mode !== 'village') continue;
      const dx = b.x - playerPos.x;
      const dz = b.z - playerPos.z;
      const horiz = Math.hypot(dx, dz);
      if (horiz >= maxDist) continue;

      let score = horiz;
      if (facingYaw !== undefined && horiz > 0.05) {
        const dot = (dx * fx + dz * fz) / horiz;
        score -= Math.max(0, dot) * 0.85;
      }
      if (score < bestScore) {
        bestScore = score;
        best = { def: b.def, x: b.x, y: b.y, z: b.z };
      }
    }
    return best;
  };

  const getBabyPosition = (id: string): { x: number; z: number } | null => {
    const entry = entries.find((b) => b.def.id === id);
    return entry ? { x: entry.x, z: entry.z } : null;
  };

  const getMapStates = (
    exploredCells: string[],
    discoveredLandmarks: string[],
  ): BabyMapState[] => {
    const parsedCells = exploredCells.map((cell) => {
      const [cx, cz] = cell.split(',').map(Number);
      return { x: cx * 10, z: cz * 10 };
    });
    const activeLandmarks = LANDMARKS.filter((lm) => discoveredLandmarks.includes(lm.id));

    return entries.map((b) => {
      const rescued = b.mode !== 'lost';
      let discoveredNear = rescued;
      if (!rescued) {
        for (const c of parsedCells) {
          if (Math.hypot(b.def.x - c.x, b.def.z - c.z) <= 23) {
            discoveredNear = true;
            break;
          }
        }
        if (!discoveredNear) {
          for (const lm of activeLandmarks) {
            if (Math.hypot(b.def.x - lm.x, b.def.z - lm.z) <= 25) {
              discoveredNear = true;
              break;
            }
          }
        }
      }

      return {
        id: b.def.id,
        name: b.def.name,
        region: b.def.region,
        x: rescued ? b.homeX : b.def.x,
        z: rescued ? b.homeZ : b.def.z,
        rescued,
        discoveredNear,
        furColor: b.def.furColor,
        scarfColor: b.def.scarfColor,
      };
    });
  };

  const gatherCandidates: Array<{ entry: RuntimeBaby; dist: number }> = [];

  const update = (
    time: number,
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    isInInterior: boolean,
    keepOutZones?: BabyKeepOutZone[],
  ) => {
    // Update floating heart & trail particles
    for (const p of hearts) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy *= 1 - dt * 1.4;
      p.mesh.rotation.y += dt * 2.8;
      const life = 1 - p.age / p.maxAge;
      p.mesh.scale.setScalar(p.baseScale * Math.sin(Math.min(1, p.age * 5) * Math.PI * 0.5) * life);
    }

    for (const p of trailPuffs) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const life = 1 - p.age / p.maxAge;
      p.mesh.scale.setScalar(p.baseScale * (0.4 + life * 0.8));
    }

    group.visible = !isInInterior;
    if (isInInterior) return;

    let followingRank = 0;

    // Check if the player is standing near an NPC, Order Board, or doorway so babies give polite space
    let playerInBusyZone = false;
    if (keepOutZones) {
      for (const z of keepOutZones) {
        if (Math.hypot(playerPos.x - z.x, playerPos.z - z.z) < z.radius + 1.1) {
          playerInBusyZone = true;
          break;
        }
      }
    }

    // Cap village babies greeting the player simultaneously to at most 3 closest awake babies
    gatherCandidates.length = 0;
    if (!playerInBusyZone) {
      for (const b of entries) {
        if (b.mode !== 'village' || b.villageRole === 'nap') continue;
        const d = Math.hypot(playerPos.x - b.x, playerPos.z - b.z);
        if (d < 7.5) {
          gatherCandidates.push({ entry: b, dist: d });
        }
      }
      if (gatherCandidates.length > 3) {
        gatherCandidates.sort((a, c) => a.dist - c.dist);
        gatherCandidates.length = 3;
      }
    }

    for (const b of entries) {
      const dxP = playerPos.x - b.x;
      const dzP = playerPos.z - b.z;
      const distToPlayer = Math.hypot(dxP, dzP);
      // far-away babies aren't drawn (they keep their place and state)
      b.root.visible = distToPlayer < 95;

      // LOST STATE: sit, shiver gently, look around, soft pulsing "!" bubble from ~15m away
      if (b.mode === 'lost') {
        // Phone-friendly LOD: skip per-frame animations when > 32m away
        if (distToPlayer > 32) {
          if (b.bubbleSprite.visible) {
            b.bubbleSprite.visible = false;
            b.bubbleMat.opacity = 0;
          }
          continue;
        }

        const shiver = Math.sin(time * 24 + b.phaseOffset) * 0.014;
        const lookAround = Math.sin(time * 1.35 + b.phaseOffset) * 0.52;
        b.bodyPivot.position.set(shiver, Math.abs(Math.sin(time * 3 + b.phaseOffset)) * 0.012, 0);
        b.bodyPivot.scale.set(1, 1, 1);
        b.bodyPivot.rotation.set(0.04, 0, shiver * 1.2);
        b.headGroup.rotation.set(0.08, lookAround, Math.sin(time * 2 + b.phaseOffset) * 0.06);
        b.leftEar.rotation.set(0.18, 0, 0.55 + Math.sin(time * 8 + b.phaseOffset) * 0.08);
        b.rightEar.rotation.set(0.18, 0, -0.55 - Math.sin(time * 8 + b.phaseOffset) * 0.08);
        b.leftArm.position.y = 0.28;
        b.rightArm.position.y = 0.28;

        // Visible from ~15m away (fades smoothly 15m -> 17.5m)
        if (distToPlayer <= 17.5) {
          b.bubbleSprite.visible = true;
          const fade = THREE.MathUtils.clamp((17.5 - distToPlayer) / 2.5, 0, 1);
          const pulse = 0.92 + Math.sin(time * 4.2 + b.phaseOffset) * 0.11;
          b.bubbleMat.opacity = fade * (0.85 + Math.sin(time * 3.8 + b.phaseOffset) * 0.12);
          b.bubbleSprite.position.y = 1.34 + Math.sin(time * 3.4 + b.phaseOffset) * 0.08;
          b.bubbleSprite.scale.set(0.66 * pulse, 0.66 * pulse, 1);
        } else {
          b.bubbleSprite.visible = false;
          b.bubbleMat.opacity = 0;
        }
        continue;
      }

      // REUNION STATE: joyful hops & ear wiggles before hopping home behind player
      if (b.mode === 'reunion') {
        b.reunionTimer -= dt;
        const p = 1 - Math.max(0, b.reunionTimer) / 1.65;
        const hop = Math.abs(Math.sin(p * Math.PI * 3.5)) * 0.48;
        const faceYaw = Math.atan2(dxP, dzP);
        b.yaw = dampAngle(b.yaw, faceYaw, 10, dt);
        b.root.rotation.y = b.yaw;
        b.bodyPivot.position.set(0, hop, 0);
        b.bodyPivot.scale.set(1 - hop * 0.14, 1 + hop * 0.24, 1 - hop * 0.14);
        b.bodyPivot.rotation.set(0, Math.sin(p * Math.PI * 2) * 0.35, 0);
        b.headGroup.rotation.set(-0.15, 0, Math.sin(time * 12) * 0.12);
        b.leftEar.rotation.set(-0.22, 0, 0.24 + Math.sin(time * 18) * 0.18);
        b.rightEar.rotation.set(-0.22, 0, -0.24 - Math.sin(time * 18) * 0.18);
        b.leftArm.position.y = 0.38 + hop * 0.16;
        b.rightArm.position.y = 0.38 + hop * 0.16;

        if (b.reunionTimer <= 0) {
          b.mode = 'following';
        }
        continue;
      }

      // FOLLOWING STATE: hops joyfully behind player with a pastel hop trail, then settles in village
      if (b.mode === 'following') {
        followingRank += 1;
        b.followTimer -= dt;
        b.followTrailTimer -= dt;

        const backDist = 1.9 + followingRank * 1.15;
        const sideOffset = (followingRank % 2 === 0 ? 1 : -1) * 0.65;
        const targetX =
          playerPos.x - Math.sin(playerYaw) * backDist + Math.cos(playerYaw) * sideOffset;
        const targetZ =
          playerPos.z - Math.cos(playerYaw) * backDist - Math.sin(playerYaw) * sideOffset;
        const dxT = targetX - b.x;
        const dzT = targetZ - b.z;
        const distT = Math.hypot(dxT, dzT);

        let speed = 0;
        if (distT > 0.45) {
          const moveSpeed = Math.min(9.5, 4.4 + distT * 0.85);
          const step = Math.min(distT, moveSpeed * dt);
          b.x += (dxT / distT) * step;
          b.z += (dzT / distT) * step;
          b.yaw = dampAngle(b.yaw, Math.atan2(dxT, dzT), 10, dt);
          speed = moveSpeed;
        } else {
          b.yaw = dampAngle(b.yaw, Math.atan2(dxP, dzP), 7, dt);
        }

        b.y = getWalkableHeight(b.x, b.z);
        b.root.position.set(b.x, b.y, b.z);
        b.root.rotation.y = b.yaw;

        if (speed > 0.3) {
          b.hopPhase += dt * 13;
          if (b.followTrailTimer <= 0) {
            b.followTrailTimer = 0.22;
            spawnTrailPuff(b.x, b.y, b.z);
          }
        }
        const hop = speed > 0.3 ? Math.abs(Math.sin(b.hopPhase)) * 0.28 : Math.abs(Math.sin(time * 4)) * 0.04;
        b.bodyPivot.position.set(0, hop, 0);
        b.bodyPivot.scale.set(1, 1 + hop * 0.25, 1);
        b.bodyPivot.rotation.set(speed > 0.3 ? Math.cos(b.hopPhase) * 0.14 : 0, 0, 0);
        b.headGroup.rotation.set(0, 0, 0);
        b.leftEar.rotation.set(-0.12 + Math.sin(b.hopPhase) * 0.15, 0, 0.2);
        b.rightEar.rotation.set(-0.12 + Math.sin(b.hopPhase) * 0.15, 0, -0.2);

        const distVillage = Math.hypot(b.x - 0, b.z - -6);
        if (b.followTimer <= 0 || (distVillage < 14.5 && b.followTimer < 12.5)) {
          placeInVillage(b);
          spawnHeartsBurst(b.x, b.y, b.z, 5);
        }
        continue;
      }

      // VILLAGE RESIDENT STATE: play near well, wander, nap in the sun, gather around player when close
      if (distToPlayer > 34) {
        continue;
      }

      if (b.celebrateTimer > 0) {
        b.celebrateTimer = Math.max(0, b.celebrateTimer - dt);
      }

      let moveSpeed = 0;
      const gatherRank = gatherCandidates.findIndex((c) => c.entry === b);
      const wantsGather = gatherRank !== -1;

      if (b.celebrateTimer > 0) {
        b.yaw = dampAngle(b.yaw, Math.atan2(dxP, dzP), 10, dt);
        const hop = Math.abs(Math.sin(time * 12 + b.phaseOffset)) * 0.34;
        b.bodyPivot.position.set(0, hop, 0);
        b.bodyPivot.scale.set(1, 1 + hop * 0.2, 1);
        b.bodyPivot.rotation.set(0, 0, 0);
        b.headGroup.rotation.set(-0.12, 0, Math.sin(time * 10) * 0.1);
        b.leftEar.rotation.set(-0.18, 0, 0.22);
        b.rightEar.rotation.set(-0.18, 0, -0.22);
        b.root.rotation.y = b.yaw;
        continue;
      }

      if (wantsGather && distToPlayer > 3.1) {
        // Polite 3-baby greeting halo (~3.1m radius) behind/beside the player
        const spreadAngle = playerYaw + Math.PI + (gatherRank - 1) * 0.72;
        const gx = playerPos.x + Math.sin(spreadAngle) * 3.05;
        const gz = playerPos.z + Math.cos(spreadAngle) * 3.05;
        // Stay within Cloverfield Village bounds so they don't leave town
        if (Math.hypot(gx, gz + 5) < 15.5) {
          const dxG = gx - b.x;
          const dzG = gz - b.z;
          const dG = Math.hypot(dxG, dzG);
          if (dG > 0.35) {
            moveSpeed = 2.45;
            const step = Math.min(dG, moveSpeed * dt);
            b.x += (dxG / dG) * step;
            b.z += (dzG / dG) * step;
            b.yaw = dampAngle(b.yaw, Math.atan2(dxG, dzG), 8.5, dt);
          }
        }
      } else if (wantsGather && distToPlayer < 2.2) {
        // Gently back up a tiny step if player walks right into a greeting baby
        const awayX = b.x - playerPos.x;
        const awayZ = b.z - playerPos.z;
        const awayD = Math.hypot(awayX, awayZ) || 1;
        moveSpeed = 1.65;
        b.x += (awayX / awayD) * moveSpeed * dt;
        b.z += (awayZ / awayD) * moveSpeed * dt;
        b.yaw = dampAngle(b.yaw, Math.atan2(dxP, dzP), 8, dt);
      } else if (wantsGather) {
        b.yaw = dampAngle(b.yaw, Math.atan2(dxP, dzP), 8, dt);
      } else if (b.villageRole === 'well') {
        // Cheerfully orbit and play around the Stone Well (0, -7)
        const orbitAngle = time * 0.42 + b.phaseOffset;
        const rad = 2.85 + (b.phaseOffset % 1.0) * 0.95;
        const tx = 0.0 + Math.cos(orbitAngle) * rad;
        const tz = -7.0 + Math.sin(orbitAngle) * rad;
        const dx = tx - b.x;
        const dz = tz - b.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.08) {
          moveSpeed = Math.min(1.9, d * 2.5);
          b.x += (dx / d) * moveSpeed * dt;
          b.z += (dz / d) * moveSpeed * dt;
          b.yaw = dampAngle(b.yaw, Math.atan2(dx, dz), 7, dt);
        }
      } else if (b.villageRole === 'wander') {
        if (b.pauseTimer > 0) {
          b.pauseTimer -= dt;
        } else {
          const dx = b.targetX - b.x;
          const dz = b.targetZ - b.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.35) {
            b.pauseTimer = 1.6 + ((b.phaseOffset * 1.7) % 2.4);
            const a = time * 1.7 + b.phaseOffset * 3.1;
            const r = 1.6 + ((b.phaseOffset * 2.3) % 2.1);
            b.targetX = b.homeX + Math.cos(a) * r;
            b.targetZ = b.homeZ + Math.sin(a) * r;
          } else {
            moveSpeed = 1.75;
            const step = Math.min(d, moveSpeed * dt);
            b.x += (dx / d) * step;
            b.z += (dz / d) * step;
            b.yaw = dampAngle(b.yaw, Math.atan2(dx, dz), 7, dt);
          }
        }
      }

      // Politely step clear of villagers (like Hazel), the Order Board, and cottage doorways
      if (keepOutZones) {
        for (const z of keepOutZones) {
          const kdx = b.x - z.x;
          const kdz = b.z - z.z;
          const kd = Math.hypot(kdx, kdz);
          if (kd < z.radius) {
            const nx = kd > 0.001 ? kdx / kd : Math.cos(b.phaseOffset);
            const nz = kd > 0.001 ? kdz / kd : Math.sin(b.phaseOffset);
            const push = Math.min(z.radius - kd, 3.2 * dt);
            b.x += nx * push;
            b.z += nz * push;
            moveSpeed = Math.max(moveSpeed, 1.5);
          }
        }
      }

      b.y = getWalkableHeight(b.x, b.z);
      b.root.position.set(b.x, b.y, b.z);
      b.root.rotation.y = b.yaw;

      if (b.villageRole === 'nap' && distToPlayer > 3.2) {
        // Cozy upright sun-doze pose with gentle breathing (natural proportions, no squishing)
        const breath = Math.sin(time * 1.8 + b.phaseOffset) * 0.018;
        b.bodyPivot.position.set(0, 0, 0);
        b.bodyPivot.scale.set(1 + breath * 0.6, 1 - breath * 0.4, 1 + breath * 0.6);
        b.bodyPivot.rotation.set(0.04, 0, Math.sin(time * 0.9 + b.phaseOffset) * 0.03);
        b.headGroup.rotation.set(0.24 + Math.sin(time * 1.4 + b.phaseOffset) * 0.05, 0.14, 0.08);
        b.leftEar.rotation.set(0.22, 0, 0.48);
        b.rightEar.rotation.set(0.22, 0, -0.48);
      } else {
        if (moveSpeed > 0.2) {
          b.hopPhase += dt * 11;
        }
        const hop =
          moveSpeed > 0.2
            ? Math.abs(Math.sin(b.hopPhase)) * 0.18
            : Math.sin(time * 2.5 + b.phaseOffset) * 0.015;
        b.bodyPivot.position.set(0, Math.max(0, hop), 0);
        b.bodyPivot.scale.set(1, 1 + Math.max(0, hop) * 0.22, 1);
        b.bodyPivot.rotation.set(moveSpeed > 0.2 ? Math.cos(b.hopPhase) * 0.1 : 0, 0, 0);
        b.headGroup.rotation.set(
          wantsGather ? -0.08 : 0,
          Math.sin(time * 1.8 + b.phaseOffset) * 0.15,
          0,
        );
        b.leftEar.rotation.set(-0.08 + Math.sin(b.hopPhase) * 0.12, 0, 0.2);
        b.rightEar.rotation.set(-0.08 + Math.sin(b.hopPhase) * 0.12, 0, -0.2);
      }
    }
  };

  return {
    group,
    syncRescued,
    rescueBaby,
    triggerVillageCelebrate,
    findNearbyLostBaby,
    findNearbyVillageBaby,
    getBabyPosition,
    getMapStates,
    settleFollowingToVillage,
    update,
    dispose: () => {
      [
        shadowGeo,
        torsoGeo,
        bellyGeo,
        headGeo,
        snoutGeo,
        noseGeo,
        eyeGeo,
        glintGeo,
        blushGeo,
        earOuterGeo,
        earInnerGeo,
        armGeo,
        footGeo,
        tailGeo,
        scarfRingGeo,
        scarfTailGeo,
        heartGeo,
        puffGeo,
      ].forEach((g) => g.dispose());
      furMatCache.forEach((m) => m.dispose());
      bellyMatCache.forEach((m) => m.dispose());
      innerEarMatCache.forEach((m) => m.dispose());
      scarfMatCache.forEach((m) => m.dispose());
      [eyeMat, glintMat, noseMat, blushMat, heartMatPink, heartMatCoral, puffMat].forEach((m) =>
        m.dispose(),
      );
      entries.forEach((b) => b.bubbleMat.dispose());
      bubbleTex.dispose();
    },
  };
}
