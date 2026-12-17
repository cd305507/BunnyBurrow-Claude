import * as THREE from 'three';
import { warpPoint } from './layoutWarp';
import { ProceduralMaterialSet } from './materials';
import {
  GARDEN_MAX_PATCHES,
  GARDEN_SEEDS,
  GardenPatchState,
  GardenSaveState,
  GardenSeedId,
  getGardenLevelInfo,
} from './types';
import { getTerrainHeight } from './worldData';

export const GARDEN_CENTER = warpPoint(-10.8, 17.5);
export const SEED_STALL_POS = warpPoint(14.5, 4.5);

// 3 columns x 4 rows of raised garden patches arranged cleanly inside the fenced plot
// Front 6 patches (0..5) start unlocked; row 3 (6..8) and row 4 (9..11) unlock for 150 carrots each.
const PATCH_LOCAL_OFFSETS: Array<{ lx: number; lz: number }> = [
  // Row 0 (front, unlocked)
  { lx: -2.4, lz: -2.25 },
  { lx: 0.0, lz: -2.25 },
  { lx: 2.4, lz: -2.25 },
  // Row 1 (mid-front, unlocked)
  { lx: -2.4, lz: -0.75 },
  { lx: 0.0, lz: -0.75 },
  { lx: 2.4, lz: -0.75 },
  // Row 2 (expansion 1: patches 6..8)
  { lx: -2.4, lz: 0.75 },
  { lx: 0.0, lz: 0.75 },
  { lx: 2.4, lz: 0.75 },
  // Row 3 (expansion 2: patches 9..11)
  { lx: -2.4, lz: 2.25 },
  { lx: 0.0, lz: 2.25 },
  { lx: 2.4, lz: 2.25 },
];

export function getPatchWorldPos(patchId: number): { x: number; z: number } {
  const idx = Math.max(0, Math.min(GARDEN_MAX_PATCHES - 1, patchId));
  const off = PATCH_LOCAL_OFFSETS[idx];
  return {
    x: GARDEN_CENTER.x + off.lx,
    z: GARDEN_CENTER.z + off.lz,
  };
}

export interface PatchGrowthStatus {
  stage: 'empty' | 'sprout' | 'leafy' | 'ready';
  progress: number; // 0..1
  remainingSec: number;
  isReady: boolean;
}

/** Greenhouse perk: crops grow faster (1 = normal). */
let growthSpeed = 1;
export function setGardenGrowthSpeed(v: number) {
  growthSpeed = v > 0 ? v : 1;
}

export function getPatchGrowthStatus(
  patch: GardenPatchState,
  nowMs: number,
): PatchGrowthStatus {
  if (!patch.seed || !patch.plantedAt) {
    return { stage: 'empty', progress: 0, remainingSec: 0, isReady: false };
  }
  const def = GARDEN_SEEDS[patch.seed];
  const durationMs = (def.growDurationSec * 1000) / growthSpeed;
  const elapsedMs = Math.max(0, nowMs - patch.plantedAt);
  const progress = Math.min(1, elapsedMs / durationMs);
  const remainingSec = Math.max(0, Math.ceil((durationMs - elapsedMs) / 1000));

  if (progress >= 1) {
    return { stage: 'ready', progress: 1, remainingSec: 0, isReady: true };
  }
  if (progress >= 0.45) {
    return { stage: 'leafy', progress, remainingSec, isReady: false };
  }
  return { stage: 'sprout', progress, remainingSec, isReady: false };
}

export function formatGardenTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  if (s >= 60) {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem === 0 ? `${m} min` : `${m}m ${rem}s`;
  }
  return `${s}s`;
}

export function isFullSunflowerGarden(garden: GardenSaveState, nowMs: number): boolean {
  const count = Math.max(6, garden.unlockedPatches);
  for (let i = 0; i < count; i++) {
    const p = garden.patches[i];
    if (!p || p.seed !== 'sunflower') return false;
    const status = getPatchGrowthStatus(p, nowMs);
    if (!status.isReady) return false;
  }
  return true;
}

export function countReadyGardenPatches(garden: GardenSaveState, nowMs: number): number {
  let ready = 0;
  for (let i = 0; i < garden.unlockedPatches; i++) {
    const p = garden.patches[i];
    if (p && p.seed && getPatchGrowthStatus(p, nowMs).isReady) {
      ready += 1;
    }
  }
  return ready;
}

interface PatchVisualNode {
  id: number;
  root: THREE.Group;
  soilMesh: THREE.Mesh;
  lockedOverlay: THREE.Group;
  cropHolder: THREE.Group;
  sparkleGroup: THREE.Group;
  highlightRing: THREE.Mesh;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelTex: THREE.CanvasTexture;
  lastLabelKey: string;
  renderedCropKey: string;
}

export interface BurrowGardenSystem {
  group: THREE.Group;
  syncState: (garden: GardenSaveState, nowMs: number) => void;
  getNearestPatch: (
    px: number,
    pz: number,
    maxDist?: number,
  ) => { patchId: number; dist: number; x: number; z: number } | null;
  update: (
    time: number,
    playerPos: THREE.Vector3,
    garden: GardenSaveState,
    nowMs: number,
    highlightedPatchId: number | null,
  ) => void;
  dispose: () => void;
}

export function createBurrowGardenSystem(
  materials: ProceduralMaterialSet,
): BurrowGardenSystem {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    texs.push(t);
    return t;
  };

  const baseY = getTerrainHeight(GARDEN_CENTER.x, GARDEN_CENTER.z);
  const gardenRoot = new THREE.Group();
  gardenRoot.position.set(GARDEN_CENTER.x, baseY, GARDEN_CENTER.z);
  group.add(gardenRoot);

  // Materials (smooth, cozy animated-film palette)
  const drySoilMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7c5334, roughness: 0.94 }),
  );
  const wetSoilMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4d311d, roughness: 0.72 }),
  );
  const lockedSoilMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8f836d, roughness: 0.96 }),
  );
  const fenceWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdcb47c, roughness: 0.78 }),
  );
  const bedFrameMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9b6b41, roughness: 0.82 }),
  );
  const ropeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd9be8a, roughness: 0.9 }),
  );
  const sproutLeafMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x62d95b, roughness: 0.52 }),
  );
  const lushLeafMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x38a84b, roughness: 0.58 }),
  );
  const carrotMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff7f26,
      roughness: 0.34,
      emissive: 0x662200,
      emissiveIntensity: 0.2,
    }),
  );
  const goldenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffda47,
      roughness: 0.16,
      metalness: 0.82,
      emissive: 0xb87300,
      emissiveIntensity: 0.5,
    }),
  );
  const berryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe12464,
      roughness: 0.24,
      emissive: 0x5c0826,
      emissiveIntensity: 0.25,
    }),
  );
  const cloverGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x34eb6e,
      roughness: 0.28,
      emissive: 0x158a38,
      emissiveIntensity: 0.45,
    }),
  );
  const sunflowerPetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffcf2e,
      roughness: 0.42,
      emissive: 0x9c5e00,
      emissiveIntensity: 0.22,
    }),
  );
  const sunflowerCenterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x543218, roughness: 0.85 }),
  );
  const sparkleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff399,
      transparent: true,
      opacity: 0.9,
    }),
  );
  const highlightRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff28a,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    }),
  );

  // Soft warm garden turf pad beneath the fence
  const padGeo = trackGeo(new THREE.BoxGeometry(9.2, 0.08, 7.6));
  const padMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x6ec263, roughness: 0.95 }),
  );
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.y = 0.01;
  padMesh.receiveShadow = true;
  gardenRoot.add(padMesh);

  // Charming wooden picket fence around the perimeter (open archway on East +X toward Home Burrow)
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.095, 1.05, 8));
  const postCapGeo = trackGeo(new THREE.SphereGeometry(0.11, 8, 8));
  const railGeoX = trackGeo(new THREE.BoxGeometry(1.58, 0.09, 0.08));
  const railGeoZ = trackGeo(new THREE.BoxGeometry(0.08, 0.09, 1.48));

  const addFencePost = (fx: number, fz: number) => {
    const post = new THREE.Mesh(postGeo, fenceWoodMat);
    post.position.set(fx, 0.48, fz);
    post.castShadow = true;
    const cap = new THREE.Mesh(postCapGeo, fenceWoodMat);
    cap.position.set(fx, 1.02, fz);
    gardenRoot.add(post, cap);
  };

  const fenceX = 4.45;
  const fenceZ = 3.65;
  // North (-Z) and South (+Z) fence lines
  for (const fz of [-fenceZ, fenceZ]) {
    for (let i = 0; i <= 6; i++) {
      const fx = -fenceX + (i / 6) * (fenceX * 2);
      addFencePost(fx, fz);
      if (i < 6) {
        const midX = fx + (fenceX * 2) / 12;
        [0.36, 0.72].forEach((ry) => {
          const rail = new THREE.Mesh(railGeoX, fenceWoodMat);
          rail.position.set(midX, ry, fz);
          rail.castShadow = true;
          gardenRoot.add(rail);
        });
      }
    }
  }
  // West (-X) fence line
  for (let i = 1; i < 5; i++) {
    const fz = -fenceZ + (i / 5) * (fenceZ * 2);
    addFencePost(-fenceX, fz);
  }
  for (let i = 0; i < 5; i++) {
    const midZ = -fenceZ + ((i + 0.5) / 5) * (fenceZ * 2);
    [0.36, 0.72].forEach((ry) => {
      const rail = new THREE.Mesh(railGeoZ, fenceWoodMat);
      rail.position.set(-fenceX, ry, midZ);
      rail.castShadow = true;
      gardenRoot.add(rail);
    });
  }
  // East (+X) fence line with a welcoming 2.9m open gateway in the middle facing Home Burrow!
  for (const fz of [-2.18, 2.18]) {
    addFencePost(fenceX, fz);
  }
  for (const midZ of [-2.91, 2.91]) {
    [0.36, 0.72].forEach((ry) => {
      const rail = new THREE.Mesh(railGeoZ, fenceWoodMat);
      rail.position.set(fenceX, ry, midZ);
      rail.castShadow = true;
      gardenRoot.add(rail);
    });
  }

  // Cute Garden Archway Sign right over the East gate
  const archPostGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.12, 2.5, 10));
  [-1.65, 1.65].forEach((az) => {
    const ap = new THREE.Mesh(archPostGeo, materials.woodTimber);
    ap.position.set(fenceX, 1.22, az);
    ap.castShadow = true;
    gardenRoot.add(ap);
  });
  const archTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.2, 0.24, 3.65)),
    materials.woodTimber,
  );
  archTop.position.set(fenceX, 2.48, 0);
  archTop.castShadow = true;
  gardenRoot.add(archTop);

  // Painted "Burrow Garden" sign hanging from arch
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 256;
  signCanvas.height = 80;
  const sctx = signCanvas.getContext('2d');
  if (sctx) {
    sctx.fillStyle = '#fff5dc';
    sctx.fillRect(0, 0, 256, 80);
    sctx.strokeStyle = '#7c4d2b';
    sctx.lineWidth = 8;
    sctx.strokeRect(4, 4, 248, 72);
    sctx.fillStyle = '#2d5a34';
    sctx.font = 'bold 28px sans-serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText('Burrow Garden', 128, 42);
  }
  const signTex = trackTex(new THREE.CanvasTexture(signCanvas));
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.12, 0.44, 1.65)),
    trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.65 })),
  );
  signMesh.position.set(fenceX + 0.04, 2.15, 0);
  gardenRoot.add(signMesh);

  // Decorative watering can & wooden seed crate resting by the gate
  const canMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5aa9e6, roughness: 0.35, metalness: 0.3 }),
  );
  const canBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.22, 0.25, 0.38, 12)),
    canMat,
  );
  canBody.position.set(3.85, 0.24, -2.85);
  canBody.castShadow = true;
  const canSpout = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.04, 0.07, 0.36, 8)),
    canMat,
  );
  canSpout.position.set(3.6, 0.32, -2.85);
  canSpout.rotation.z = 0.85;
  gardenRoot.add(canBody, canSpout);

  // ---------------------------------------------------------------------------
  // Garden Level 5 Unlockable Decoration: Cozy Bunny Scarecrow!
  // ---------------------------------------------------------------------------
  const scarecrowGroup = new THREE.Group();
  scarecrowGroup.position.set(-3.7, 0.05, 0.0);
  scarecrowGroup.rotation.y = Math.PI * 0.5;
  {
    const scPost = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 10)),
      materials.woodTimber,
    );
    scPost.position.y = 1.05;
    scPost.castShadow = true;
    const scArms = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 1.65, 10)),
      materials.woodTimber,
    );
    scArms.rotation.z = Math.PI / 2;
    scArms.position.y = 1.48;
    const tunicMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x52b788, roughness: 0.85 }),
    );
    const burlapMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe6cda5, roughness: 0.92 }),
    );
    const strawMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf4c95d, roughness: 0.88 }),
    );
    const scBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.42, 0.88, 12)),
      tunicMat,
    );
    scBody.position.y = 1.22;
    scBody.castShadow = true;
    const scHead = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.28, 14, 12)),
      burlapMat,
    );
    scHead.position.y = 1.88;
    scHead.castShadow = true;
    // Cute burlap bunny ears poking from the straw hat!
    const earGeo = trackGeo(new THREE.CapsuleGeometry(0.065, 0.24, 6, 10));
    [-0.12, 0.12].forEach((ex, i) => {
      const ear = new THREE.Mesh(earGeo, burlapMat);
      ear.position.set(ex, 2.32, 0);
      ear.rotation.z = i === 0 ? 0.16 : -0.16;
      scarecrowGroup.add(ear);
    });
    const hatBrim = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.46, 0.48, 0.06, 16)),
      strawMat,
    );
    hatBrim.position.y = 2.08;
    const hatCrown = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.3, 0.26, 14)),
      strawMat,
    );
    hatCrown.position.y = 2.2;
    const ribbonMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf06595, roughness: 0.65 }),
    );
    const hatBand = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.295, 0.305, 0.08, 14)),
      ribbonMat,
    );
    hatBand.position.y = 2.13;
    const eyeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x261c15, roughness: 0.5 }));
    [-0.1, 0.1].forEach((ex) => {
      const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.036, 8, 8)), eyeMat);
      eye.position.set(ex, 1.9, 0.25);
      scarecrowGroup.add(eye);
    });
    scarecrowGroup.add(scPost, scArms, scBody, scHead, hatBrim, hatCrown, hatBand);
  }
  scarecrowGroup.visible = false;
  gardenRoot.add(scarecrowGroup);

  // Shared crop geometries (smooth & cozy)
  const bedFrameGeo = trackGeo(new THREE.BoxGeometry(1.78, 0.22, 1.18));
  const soilBedGeo = trackGeo(new THREE.BoxGeometry(1.56, 0.24, 0.96));
  const stakeGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 0.56, 8));
  const ropeBarGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 1.5, 6));
  ropeBarGeo.rotateZ(Math.PI / 2);
  const sproutLeafGeo = trackGeo(new THREE.SphereGeometry(0.14, 10, 8));
  sproutLeafGeo.scale(1.3, 0.45, 0.75);
  const stemGeo = trackGeo(new THREE.CylinderGeometry(0.038, 0.052, 0.36, 8));
  const carrotRootGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.34, 10));
  carrotRootGeo.rotateX(Math.PI);
  const berryBushGeo = trackGeo(new THREE.IcosahedronGeometry(0.32, 2));
  const berryDotGeo = trackGeo(new THREE.SphereGeometry(0.075, 10, 8));
  const cloverLeafGeo = trackGeo(new THREE.SphereGeometry(0.16, 10, 8));
  cloverLeafGeo.scale(1.15, 0.32, 1.2);
  const sunStalkGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.08, 1.15, 10));
  const sunCenterGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14));
  sunCenterGeo.rotateX(Math.PI / 2);
  const sunPetalGeo = trackGeo(new THREE.SphereGeometry(0.12, 8, 6));
  sunPetalGeo.scale(0.65, 1.45, 0.35);
  const sparkleGeo = trackGeo(new THREE.OctahedronGeometry(0.075, 0));
  const ringGeo = trackGeo(new THREE.RingGeometry(0.76, 0.92, 28));

  const buildCropVisual = (
    holder: THREE.Group,
    seed: GardenSeedId,
    stage: 'sprout' | 'leafy' | 'ready',
  ) => {
    while (holder.children.length > 0) {
      holder.remove(holder.children[0]);
    }

    if (stage === 'sprout') {
      // Twin cute green cotyledon sprouts across the soil bed
      [-0.36, 0, 0.36].forEach((ox, i) => {
        const sg = new THREE.Group();
        sg.position.set(ox, 0.22, (i % 2 === 0 ? -0.1 : 0.1));
        const st = new THREE.Mesh(stemGeo, sproutLeafMat);
        st.scale.set(0.65, 0.45, 0.65);
        st.position.y = 0.08;
        const l1 = new THREE.Mesh(sproutLeafGeo, sproutLeafMat);
        l1.position.set(-0.1, 0.17, 0);
        l1.rotation.z = 0.45;
        const l2 = new THREE.Mesh(sproutLeafGeo, sproutLeafMat);
        l2.position.set(0.1, 0.17, 0);
        l2.rotation.z = -0.45;
        sg.add(st, l1, l2);
        holder.add(sg);
      });
      return;
    }

    if (stage === 'leafy') {
      if (seed === 'sunflower') {
        [-0.3, 0.3].forEach((ox) => {
          const stalk = new THREE.Mesh(sunStalkGeo, lushLeafMat);
          stalk.scale.set(0.85, 0.6, 0.85);
          stalk.position.set(ox, 0.5, 0);
          const bud = new THREE.Mesh(berryBushGeo, lushLeafMat);
          bud.scale.setScalar(0.55);
          bud.position.set(ox, 0.88, 0);
          holder.add(stalk, bud);
        });
      } else {
        [-0.4, 0, 0.4].forEach((ox, i) => {
          const tuft = new THREE.Mesh(berryBushGeo, i === 1 ? sproutLeafMat : lushLeafMat);
          tuft.scale.set(0.95, 0.72, 0.95);
          tuft.position.set(ox, 0.36, (i % 2 === 0 ? -0.08 : 0.08));
          tuft.castShadow = true;
          holder.add(tuft);
        });
      }
      return;
    }

    // Stage === 'ready' — plump, joyful harvestable crops!
    if (seed === 'carrot' || seed === 'golden_carrot') {
      const mat = seed === 'golden_carrot' ? goldenMat : carrotMat;
      const offsets: Array<[number, number]> = [
        [-0.44, -0.14],
        [0.0, 0.06],
        [0.44, -0.12],
        [-0.22, 0.22],
        [0.24, 0.2],
      ];
      offsets.forEach(([ox, oz]) => {
        const cg = new THREE.Group();
        cg.position.set(ox, 0.24, oz);
        const root = new THREE.Mesh(carrotRootGeo, mat);
        root.position.y = 0.08;
        root.castShadow = true;
        cg.add(root);
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          const lf = new THREE.Mesh(sproutLeafGeo, seed === 'golden_carrot' ? goldenMat : sproutLeafMat);
          lf.position.set(Math.cos(a) * 0.08, 0.3, Math.sin(a) * 0.08);
          lf.rotation.set(Math.sin(a) * 0.5, a, -Math.cos(a) * 0.5);
          cg.add(lf);
        }
        holder.add(cg);
      });
    } else if (seed === 'berry') {
      [-0.38, 0.0, 0.38].forEach((ox, i) => {
        const bg = new THREE.Group();
        bg.position.set(ox, 0.42, (i % 2 === 0 ? -0.08 : 0.08));
        const bush = new THREE.Mesh(berryBushGeo, lushLeafMat);
        bush.scale.set(1.08, 0.9, 1.02);
        bush.castShadow = true;
        bg.add(bush);
        [
          [-0.14, 0.16, 0.22],
          [0.14, 0.12, 0.2],
          [0.0, 0.25, 0.1],
          [-0.18, 0.05, -0.18],
          [0.16, 0.15, -0.16],
        ].forEach(([bx, by, bz]) => {
          const dot = new THREE.Mesh(berryDotGeo, berryMat);
          dot.position.set(bx, by, bz);
          bg.add(dot);
        });
        holder.add(bg);
      });
    } else if (seed === 'clover') {
      [-0.36, 0.02, 0.38].forEach((ox, i) => {
        const cl = new THREE.Group();
        cl.position.set(ox, 0.24, (i % 2 === 0 ? -0.1 : 0.12));
        const st = new THREE.Mesh(stemGeo, cloverGlowMat);
        st.position.y = 0.18;
        cl.add(st);
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + Math.PI / 4;
          const lf = new THREE.Mesh(cloverLeafGeo, cloverGlowMat);
          lf.position.set(Math.cos(a) * 0.14, 0.38, Math.sin(a) * 0.14);
          lf.rotation.y = -a;
          cl.add(lf);
        }
        const gem = new THREE.Mesh(berryDotGeo, goldenMat);
        gem.scale.setScalar(0.65);
        gem.position.y = 0.42;
        cl.add(gem);
        holder.add(cl);
      });
    } else if (seed === 'sunflower') {
      [-0.32, 0.32].forEach((ox, idx) => {
        const sf = new THREE.Group();
        sf.position.set(ox, 0.22, idx === 0 ? -0.06 : 0.08);
        const stalk = new THREE.Mesh(sunStalkGeo, lushLeafMat);
        stalk.position.y = 0.56;
        stalk.castShadow = true;
        sf.add(stalk);

        const head = new THREE.Group();
        head.position.set(0, 1.18, 0.04);
        head.rotation.y = Math.PI * 0.5 + (idx === 0 ? -0.15 : 0.15);
        const center = new THREE.Mesh(sunCenterGeo, sunflowerCenterMat);
        head.add(center);
        for (let p = 0; p < 10; p++) {
          const a = (p / 10) * Math.PI * 2;
          const pet = new THREE.Mesh(sunPetalGeo, sunflowerPetalMat);
          pet.position.set(Math.cos(a) * 0.29, Math.sin(a) * 0.29, -0.02);
          pet.rotation.z = a - Math.PI / 2;
          head.add(pet);
        }
        sf.add(head);
        holder.add(sf);
      });
    }
  };

  const drawPatchLabel = (
    canvas: HTMLCanvasElement,
    text: string,
    mode: 'growing' | 'thirsty' | 'ready' | 'locked',
  ) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const w = canvas.width;
    const h = canvas.height;
    const bg =
      mode === 'ready'
        ? '#fff5cc'
        : mode === 'locked'
          ? '#f3efe6'
          : '#ffffff';
    const border =
      mode === 'ready'
        ? '#f59e0b'
        : mode === 'thirsty'
          ? '#38bdf8'
          : mode === 'locked'
            ? '#b8a890'
            : '#4ade80';

    // Rounded pill
    const r = 24;
    ctx.beginPath();
    ctx.roundRect(8, 12, w - 16, h - 24, r);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = border;
    ctx.stroke();

    // Draw cute sky-blue water droplet icon when thirsty!
    let textX = w / 2;
    if (mode === 'thirsty') {
      const dx = 42;
      const dy = h / 2 + 2;
      ctx.beginPath();
      ctx.moveTo(dx, dy - 18);
      ctx.bezierCurveTo(dx + 15, dy - 2, dx + 14, dy + 16, dx, dy + 16);
      ctx.bezierCurveTo(dx - 14, dy + 16, dx - 15, dy - 2, dx, dy - 18);
      ctx.fillStyle = '#0ea5e9';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(dx - 4, dy + 4, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fill();
      textX = w / 2 + 16;
    }

    ctx.fillStyle =
      mode === 'ready'
        ? '#b45309'
        : mode === 'locked'
          ? '#6b5e4c'
          : '#163522';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, textX, h / 2 + 1);
  };

  const patchNodes: PatchVisualNode[] = [];

  for (let i = 0; i < GARDEN_MAX_PATCHES; i++) {
    const off = PATCH_LOCAL_OFFSETS[i];
    const root = new THREE.Group();
    root.position.set(off.lx, 0, off.lz);

    const frame = new THREE.Mesh(bedFrameGeo, bedFrameMat);
    frame.position.y = 0.11;
    frame.castShadow = true;
    frame.receiveShadow = true;

    const soilMesh = new THREE.Mesh(soilBedGeo, drySoilMat);
    soilMesh.position.y = 0.12;
    soilMesh.receiveShadow = true;

    // Locked stake + rope barrier overlay
    const lockedOverlay = new THREE.Group();
    [
      [-0.78, -0.48],
      [0.78, -0.48],
      [-0.78, 0.48],
      [0.78, 0.48],
    ].forEach(([sx, sz]) => {
      const st = new THREE.Mesh(stakeGeo, fenceWoodMat);
      st.position.set(sx, 0.34, sz);
      lockedOverlay.add(st);
    });
    const rope1 = new THREE.Mesh(ropeBarGeo, ropeMat);
    rope1.position.set(0, 0.44, -0.48);
    const rope2 = new THREE.Mesh(ropeBarGeo, ropeMat);
    rope2.position.set(0, 0.44, 0.48);
    lockedOverlay.add(rope1, rope2);
    lockedOverlay.visible = i >= 6;

    const cropHolder = new THREE.Group();

    // Rotating ready sparkles
    const sparkleGroup = new THREE.Group();
    sparkleGroup.position.y = 0.85;
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2;
      const sp = new THREE.Mesh(sparkleGeo, sparkleMat);
      sp.position.set(Math.cos(a) * 0.56, (s % 2) * 0.22, Math.sin(a) * 0.42);
      sparkleGroup.add(sp);
    }
    sparkleGroup.visible = false;

    const highlightRing = new THREE.Mesh(ringGeo, highlightRingMat);
    highlightRing.rotation.x = -Math.PI / 2;
    highlightRing.position.y = 0.25;
    highlightRing.visible = false;

    // Floating compact timer / droplet label sprite
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 224;
    labelCanvas.height = 76;
    const labelTex = trackTex(new THREE.CanvasTexture(labelCanvas));
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const labelMat = trackMat(
      new THREE.SpriteMaterial({
        map: labelTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.position.set(0, 1.55, 0);
    labelSprite.scale.set(1.45, 0.5, 1);
    labelSprite.visible = false;

    root.add(
      frame,
      soilMesh,
      lockedOverlay,
      cropHolder,
      sparkleGroup,
      highlightRing,
      labelSprite,
    );
    gardenRoot.add(root);

    patchNodes.push({
      id: i,
      root,
      soilMesh,
      lockedOverlay,
      cropHolder,
      sparkleGroup,
      highlightRing,
      labelSprite,
      labelCanvas,
      labelTex,
      lastLabelKey: '',
      renderedCropKey: '',
    });
  }

  const syncState = (garden: GardenSaveState, nowMs: number) => {
    const gLevel = getGardenLevelInfo(garden.totalHarvests).level;
    scarecrowGroup.visible = gLevel >= 5;

    for (let i = 0; i < patchNodes.length; i++) {
      const node = patchNodes[i];
      const unlocked = i < garden.unlockedPatches;
      const patch = garden.patches[i];
      node.lockedOverlay.visible = !unlocked;

      if (!unlocked) {
        node.soilMesh.material = lockedSoilMat;
        if (node.renderedCropKey !== 'locked') {
          while (node.cropHolder.children.length > 0) {
            node.cropHolder.remove(node.cropHolder.children[0]);
          }
          node.renderedCropKey = 'locked';
        }
        node.sparkleGroup.visible = false;
        // Show one neat lock badge on the center patch of the next unlockable row
        const isNextUnlockBadge = i === garden.unlockedPatches + 1;
        if (isNextUnlockBadge) {
          const key = 'locked_150';
          if (node.lastLabelKey !== key) {
            drawPatchLabel(node.labelCanvas, '150 Carrots', 'locked');
            node.labelTex.needsUpdate = true;
            node.lastLabelKey = key;
          }
          node.labelSprite.position.y = 1.05;
          node.labelSprite.visible = true;
        } else {
          node.labelSprite.visible = false;
        }
        continue;
      }

      if (!patch || !patch.seed) {
        node.soilMesh.material = drySoilMat;
        if (node.renderedCropKey !== 'empty') {
          while (node.cropHolder.children.length > 0) {
            node.cropHolder.remove(node.cropHolder.children[0]);
          }
          node.renderedCropKey = 'empty';
        }
        node.sparkleGroup.visible = false;
        node.labelSprite.visible = false;
        continue;
      }

      node.soilMesh.material = patch.watered ? wetSoilMat : drySoilMat;
      const status = getPatchGrowthStatus(patch, nowMs);
      const cropKey = `${patch.seed}:${status.stage}`;
      if (node.renderedCropKey !== cropKey && status.stage !== 'empty') {
        buildCropVisual(node.cropHolder, patch.seed, status.stage);
        node.renderedCropKey = cropKey;
      }

      node.sparkleGroup.visible = status.isReady;
      node.labelSprite.position.y =
        patch.seed === 'sunflower' && status.isReady ? 1.95 : 1.38;

      if (status.isReady) {
        const key = 'ready';
        if (node.lastLabelKey !== key) {
          drawPatchLabel(node.labelCanvas, 'Ready!', 'ready');
          node.labelTex.needsUpdate = true;
          node.lastLabelKey = key;
        }
        node.labelSprite.visible = true;
      } else {
        const timerTxt = formatGardenTimer(status.remainingSec);
        const mode = patch.watered ? 'growing' : 'thirsty';
        const key = `${mode}:${timerTxt}`;
        if (node.lastLabelKey !== key) {
          drawPatchLabel(node.labelCanvas, timerTxt, mode);
          node.labelTex.needsUpdate = true;
          node.lastLabelKey = key;
        }
        node.labelSprite.visible = true;
      }
    }
  };

  let lastSyncSec = -1;

  const getNearestPatch: BurrowGardenSystem['getNearestPatch'] = (
    px,
    pz,
    maxDist = 1.65,
  ) => {
    let best: { patchId: number; dist: number; x: number; z: number } | null = null;
    for (let i = 0; i < GARDEN_MAX_PATCHES; i++) {
      const pos = getPatchWorldPos(i);
      const d = Math.hypot(px - pos.x, pz - pos.z);
      if (d <= maxDist && (!best || d < best.dist)) {
        best = { patchId: i, dist: d, x: pos.x, z: pos.z };
      }
    }
    return best;
  };

  const update: BurrowGardenSystem['update'] = (
    time,
    playerPos,
    garden,
    nowMs,
    highlightedPatchId,
  ) => {
    const distToGarden = Math.hypot(
      playerPos.x - GARDEN_CENTER.x,
      playerPos.z - GARDEN_CENTER.z,
    );
    const showLabels = distToGarden < 26;

    // Refresh visual stage & 1-second timer labels when near the garden
    const secBucket = Math.floor(nowMs / 1000);
    if (secBucket !== lastSyncSec && distToGarden < 40) {
      lastSyncSec = secBucket;
      syncState(garden, nowMs);
    }

    if (scarecrowGroup.visible && distToGarden < 40) {
      scarecrowGroup.rotation.z = Math.sin(time * 1.4) * 0.04;
    }

    if (distToGarden > 34) {
      for (const n of patchNodes) {
        n.labelSprite.visible = false;
        n.highlightRing.visible = false;
      }
      return;
    }

    for (let i = 0; i < patchNodes.length; i++) {
      const node = patchNodes[i];
      node.highlightRing.visible = highlightedPatchId === i;
      if (highlightedPatchId === i) {
        const pulse = 1 + Math.sin(time * 5.2) * 0.06;
        node.highlightRing.scale.setScalar(pulse);
      }

      if (!showLabels) {
        node.labelSprite.visible = false;
      }

      if (node.sparkleGroup.visible) {
        // Gentle happy ready bounce + rotating golden sparkles
        node.cropHolder.position.y = Math.abs(Math.sin(time * 3.1 + i)) * 0.09;
        node.cropHolder.scale.setScalar(1 + Math.sin(time * 3.1 + i) * 0.04);
        node.sparkleGroup.rotation.y = time * 1.8 + i;
      } else {
        node.cropHolder.position.y = 0;
        node.cropHolder.scale.setScalar(1);
      }
    }
  };

  return {
    group,
    syncState,
    getNearestPatch,
    update,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
