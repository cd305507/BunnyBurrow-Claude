import * as THREE from 'three';
import { warpPoint } from './layoutWarp';
import {
  CostumeCategory,
  CostumeUnlockEvent,
  EarAccessoryId,
  GlassesStyleId,
  HatStyleId,
  PackStyleId,
  RegionId,
  ScarfColorId,
} from './types';
import {
  HOLLOW_LOG,
  POND_CENTER,
  ROOFTOP_PADS,
  WATERFALLS,
  getTerrainHeight,
  getWalkableHeight,
} from './worldData';

export interface CostumeBubbleDef {
  id: string; // e.g. 'hat:wizard' — also stored in SaveData.unlockedCostumes
  category: CostumeCategory;
  categoryLabel: string;
  itemId: string;
  itemName: string;
  region: RegionId;
  regionName: string;
  spotHint: string;
  x: number;
  z: number;
  yOffset: number; // Offset above getWalkableHeight(x, z) or terrain
  useTerrainBase?: boolean; // True when inside a cave/log/water alcove where walkable height should be base terrain
  bubbleColor: string;
  ribbonColor: string;
}

const REGION_NAMES: Record<RegionId, string> = {
  village: 'Cloverfield Village',
  meadows: 'Buttercup Meadows',
  woods: 'Whispering Woods',
  orchard: 'Blossom Orchard',
  ridge: 'Starlight Ridge',
};

const CATEGORY_LABELS: Record<CostumeCategory, string> = {
  hat: 'hat',
  ear: 'ear accessory',
  scarf: 'scarf',
  pack: 'satchel',
  glasses: 'glasses',
};

export function makeCostumeKey(category: CostumeCategory, itemId: string): string {
  return `${category}:${itemId}`;
}

function padPos(id: string) {
  const pad = ROOFTOP_PADS.find((p) => p.id === id);
  return pad ? { x: pad.x, z: pad.z } : { x: 0, z: 0 };
}

const burrowRoof = padPos('roof_burrow');
const hazelRoof = padPos('roof_hazel');
const poppyRoof = padPos('roof_poppy');
const millRoof = padPos('roof_millhouse');
const obsRoof = padPos('roof_observatory');

const brookWaterfall = WATERFALLS[0];
const ridgeWaterfall = WATERFALLS[1];

export const COSTUME_BUBBLES: CostumeBubbleDef[] = [
  // --- CLOVERFIELD VILLAGE (3) ---
  {
    id: 'hat:straw',
    category: 'hat',
    categoryLabel: CATEGORY_LABELS.hat,
    itemId: 'straw' satisfies HatStyleId,
    itemName: 'Sunburst Straw Hat',
    region: 'village',
    regionName: REGION_NAMES.village,
    spotHint: "Atop Hazel's Bakery rooftop (bounce up!)",
    x: hazelRoof.x,
    z: hazelRoof.z,
    yOffset: 0.95,
    bubbleColor: '#ffe484',
    ribbonColor: '#e25b6e',
  },
  {
    id: 'ear:ribbon_bows',
    category: 'ear',
    categoryLabel: CATEGORY_LABELS.ear,
    itemId: 'ribbon_bows' satisfies EarAccessoryId,
    itemName: 'Berry Ribbon Bows',
    region: 'village',
    regionName: REGION_NAMES.village,
    spotHint: 'Atop your Home Burrow mossy roof',
    x: burrowRoof.x,
    z: burrowRoof.z,
    yOffset: 0.95,
    bubbleColor: '#ffb5cc',
    ribbonColor: '#d9486b',
  },
  {
    id: 'glasses:round_specs',
    category: 'glasses',
    categoryLabel: CATEGORY_LABELS.glasses,
    itemId: 'round_specs' satisfies GlassesStyleId,
    itemName: 'Cozy Round Specs',
    region: 'village',
    regionName: REGION_NAMES.village,
    spotHint: "Atop Poppy's Garden Cottage roof",
    x: poppyRoof.x,
    z: poppyRoof.z,
    yOffset: 0.95,
    bubbleColor: '#b8e8ff',
    ribbonColor: '#e8a230',
  },

  // --- BUTTERCUP MEADOWS (3) ---
  {
    id: 'hat:flower_crown',
    category: 'hat',
    categoryLabel: CATEGORY_LABELS.hat,
    itemId: 'flower_crown' satisfies HatStyleId,
    itemName: 'Meadow Flower Crown',
    region: 'meadows',
    regionName: REGION_NAMES.meadows,
    spotHint: 'High above the giant meadow toadstool',
    ...warpPoint(52, 20),
    yOffset: 3.15,
    bubbleColor: '#ffd4e5',
    ribbonColor: '#48b864',
  },
  {
    id: 'ear:ear_daisy',
    category: 'ear',
    categoryLabel: CATEGORY_LABELS.ear,
    itemId: 'ear_daisy' satisfies EarAccessoryId,
    itemName: 'Meadow Daisy Clip',
    region: 'meadows',
    regionName: REGION_NAMES.meadows,
    spotHint: 'Hidden behind the Brook Waterfall curtain',
    x: brookWaterfall.alcoveX,
    z: brookWaterfall.alcoveZ,
    yOffset: 1.05,
    useTerrainBase: true,
    bubbleColor: '#fff4a8',
    ribbonColor: '#4db86a',
  },
  {
    id: 'pack:picnic_basket',
    category: 'pack',
    categoryLabel: CATEGORY_LABELS.pack,
    itemId: 'picnic_basket' satisfies PackStyleId,
    itemName: 'Woven Picnic Basket',
    region: 'meadows',
    regionName: REGION_NAMES.meadows,
    spotHint: 'Across the stepping stones on Pond Island',
    x: POND_CENTER.x + 1.8,
    z: POND_CENTER.z + 1.5,
    yOffset: 1.0,
    bubbleColor: '#ffcf96',
    ribbonColor: '#d94d57',
  },

  // --- WHISPERING WOODS (3) ---
  {
    id: 'hat:mushroom_cap',
    category: 'hat',
    categoryLabel: CATEGORY_LABELS.hat,
    itemId: 'mushroom_cap' satisfies HatStyleId,
    itemName: 'Spotted Toadstool Hat',
    region: 'woods',
    regionName: REGION_NAMES.woods,
    spotHint: 'Floating above the tall Woods trail mushroom',
    ...warpPoint(-11, -24),
    yOffset: 3.05,
    bubbleColor: '#ffa8a8',
    ribbonColor: '#ffffff',
  },
  {
    id: 'scarf:polka_dot',
    category: 'scarf',
    categoryLabel: CATEGORY_LABELS.scarf,
    itemId: 'polka_dot' satisfies ScarfColorId,
    itemName: 'Berry Polka Dot Scarf',
    region: 'woods',
    regionName: REGION_NAMES.woods,
    spotHint: 'Hidden inside the Giant Hollow Mossy Log',
    x: HOLLOW_LOG.x,
    z: HOLLOW_LOG.z,
    yOffset: 1.05,
    useTerrainBase: true,
    bubbleColor: '#ffc2dc',
    ribbonColor: '#b8356b',
  },
  {
    id: 'pack:leaf_backpack',
    category: 'pack',
    categoryLabel: CATEGORY_LABELS.pack,
    itemId: 'leaf_backpack' satisfies PackStyleId,
    itemName: 'Clover Leaf Pack',
    region: 'woods',
    regionName: REGION_NAMES.woods,
    spotHint: 'Above a giant toadstool in the Mushroom Grove',
    x: -56,
    z: -54,
    yOffset: 3.2,
    bubbleColor: '#aef0b2',
    ribbonColor: '#2d8a4b',
  },

  // --- BLOSSOM ORCHARD (3) ---
  {
    id: 'hat:beret',
    category: 'hat',
    categoryLabel: CATEGORY_LABELS.hat,
    itemId: 'beret' satisfies HatStyleId,
    itemName: 'Berry Artist Beret',
    region: 'orchard',
    regionName: REGION_NAMES.orchard,
    spotHint: 'Atop the Windmill Millhouse roof',
    x: millRoof.x,
    z: millRoof.z,
    yOffset: 0.95,
    bubbleColor: '#ffbfd2',
    ribbonColor: '#c93a5a',
  },
  {
    id: 'scarf:knit_stripe',
    category: 'scarf',
    categoryLabel: CATEGORY_LABELS.scarf,
    itemId: 'knit_stripe' satisfies ScarfColorId,
    itemName: 'Rainbow Knit Stripe',
    region: 'orchard',
    regionName: REGION_NAMES.orchard,
    spotHint: 'High above the Blossom Orchard toadstool',
    x: 64,
    z: -38,
    yOffset: 3.15,
    bubbleColor: '#ffe0a3',
    ribbonColor: '#3a9ad9',
  },
  {
    id: 'glasses:heart_glasses',
    category: 'glasses',
    categoryLabel: CATEGORY_LABELS.glasses,
    itemId: 'heart_glasses' satisfies GlassesStyleId,
    itemName: 'Blossom Heart Specs',
    region: 'orchard',
    regionName: REGION_NAMES.orchard,
    spotHint: 'High on the Windmill Hill blossom overlook',
    x: 91.5,
    z: -58.5,
    yOffset: 1.15,
    bubbleColor: '#ffbcd9',
    ribbonColor: '#e8437f',
  },

  // --- STARLIGHT RIDGE (3) ---
  {
    id: 'hat:wizard',
    category: 'hat',
    categoryLabel: CATEGORY_LABELS.hat,
    itemId: 'wizard' satisfies HatStyleId,
    itemName: 'Starlight Wizard Hat',
    region: 'ridge',
    regionName: REGION_NAMES.ridge,
    spotHint: "Atop Barnaby's Observatory rooftop",
    x: obsRoof.x,
    z: obsRoof.z,
    yOffset: 0.95,
    bubbleColor: '#c6c2ff',
    ribbonColor: '#f5c842',
  },
  {
    id: 'ear:earmuffs',
    category: 'ear',
    categoryLabel: CATEGORY_LABELS.ear,
    itemId: 'earmuffs' satisfies EarAccessoryId,
    itemName: 'Cozy Cloud Earmuffs',
    region: 'ridge',
    regionName: REGION_NAMES.ridge,
    spotHint: 'Hidden behind the Starlight Waterfall',
    x: ridgeWaterfall.alcoveX,
    z: ridgeWaterfall.alcoveZ,
    yOffset: 1.05,
    useTerrainBase: true,
    bubbleColor: '#d9f0ff',
    ribbonColor: '#7a8ce8',
  },
  {
    id: 'glasses:star_shades',
    category: 'glasses',
    categoryLabel: CATEGORY_LABELS.glasses,
    itemId: 'star_shades' satisfies GlassesStyleId,
    itemName: 'Starlight Sunglasses',
    region: 'ridge',
    regionName: REGION_NAMES.ridge,
    spotHint: 'High above the Starlight Trail toadstool',
    ...warpPoint(-34, 42),
    yOffset: 3.15,
    bubbleColor: '#ffe794',
    ribbonColor: '#7852d6',
  },
];

const BUBBLE_BY_ID = new Map<string, CostumeBubbleDef>(
  COSTUME_BUBBLES.map((b) => [b.id, b]),
);

export function getCostumeBubbleByKey(key: string): CostumeBubbleDef | undefined {
  return BUBBLE_BY_ID.get(key);
}

export function isCostumeItemBubbleLocked(
  category: CostumeCategory,
  itemId: string,
  unlockedCostumes: string[],
): boolean {
  const key = makeCostumeKey(category, itemId);
  if (!BUBBLE_BY_ID.has(key)) return false;
  return !unlockedCostumes.includes(key);
}

export function getCostumeRegionHint(category: CostumeCategory, itemId: string): string | null {
  const def = BUBBLE_BY_ID.get(makeCostumeKey(category, itemId));
  if (!def) return null;
  return `Hidden in ${def.regionName}`;
}

export function getCostumeUnlockEvent(def: CostumeBubbleDef, totalUnlocked: number): CostumeUnlockEvent {
  return {
    id: def.id,
    category: def.category,
    categoryLabel: def.categoryLabel,
    itemId: def.itemId,
    itemName: def.itemName,
    regionName: def.regionName,
    totalUnlocked,
    totalBubbles: COSTUME_BUBBLES.length,
    createdAt: Date.now(),
  };
}

// ============================================================================
// 3D Shimmering Gift-Wrapped Prize Bubble System (Phone-Friendly, Zero-GC Loop)
// ============================================================================

interface BubbleNode {
  def: CostumeBubbleDef;
  group: THREE.Group;
  giftPivot: THREE.Group;
  sparkleOrbit: THREE.Group;
  haloMesh: THREE.Mesh;
  baseY: number;
  phase: number;
  collected: boolean;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
  maxLife: number;
}

export interface CostumeBubbleSystem {
  group: THREE.Group;
  syncUnlocked: (unlockedIds: Set<string>) => void;
  getNearestUncollected: (
    px: number,
    py: number,
    pz: number,
    maxDist: number,
  ) => CostumeBubbleDef | null;
  checkTouchPop: (
    px: number,
    py: number,
    pz: number,
    onPop: (def: CostumeBubbleDef) => void,
  ) => void;
  popBubbleById: (id: string) => CostumeBubbleDef | null;
  update: (time: number, dt: number, px: number, pz: number) => void;
  dispose: () => void;
}

export function createCostumeBubbleSystem(
  initialUnlocked: Set<string>,
): CostumeBubbleSystem {
  const group = new THREE.Group();
  const nodes: BubbleNode[] = [];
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

  // Shared smooth geometries (animated-film look)
  const orbShellGeo = trackGeo(new THREE.SphereGeometry(0.68, 24, 18));
  const giftBoxGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.44, 0.46));
  const giftLidGeo = trackGeo(new THREE.BoxGeometry(0.51, 0.11, 0.51));
  const ribbonBandXGeo = trackGeo(new THREE.BoxGeometry(0.52, 0.48, 0.1));
  const ribbonBandZGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.48, 0.52));
  const bowLoopGeo = trackGeo(new THREE.TorusGeometry(0.1, 0.035, 8, 16));
  const sparkleGeo = trackGeo(new THREE.OctahedronGeometry(0.085, 0));
  const haloGeo = trackGeo(new THREE.RingGeometry(0.74, 0.94, 24));
  const groundGlowGeo = trackGeo(new THREE.CircleGeometry(0.62, 18));

  const shellMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.55,
      transparent: true,
      opacity: 0.46,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      iridescence: 0.9,
      iridescenceIOR: 1.35,
      depthWrite: false,
    }),
  );

  const sparkleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff7b8,
      transparent: true,
      opacity: 0.92,
    }),
  );

  const haloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff1a8,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  const groundGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffe88c,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );

  COSTUME_BUBBLES.forEach((def, idx) => {
    const baseGround = def.useTerrainBase
      ? getTerrainHeight(def.x, def.z)
      : getWalkableHeight(def.x, def.z);
    const baseY = baseGround + def.yOffset;

    const bubbleGroup = new THREE.Group();
    bubbleGroup.position.set(def.x, baseY, def.z);

    // Translucent iridescent bubble orb
    const shell = new THREE.Mesh(orbShellGeo, shellMat);
    bubbleGroup.add(shell);

    // Gift-wrapped core inside the orb
    const giftPivot = new THREE.Group();
    const boxMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: def.bubbleColor,
        roughness: 0.34,
        metalness: 0.06,
        clearcoat: 0.4,
        emissive: new THREE.Color(def.bubbleColor),
        emissiveIntensity: 0.16,
      }),
    );
    const ribMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: def.ribbonColor,
        roughness: 0.32,
        metalness: 0.1,
        clearcoat: 0.5,
        emissive: new THREE.Color(def.ribbonColor),
        emissiveIntensity: 0.12,
      }),
    );

    const box = new THREE.Mesh(giftBoxGeo, boxMat);
    box.position.y = -0.04;
    const lid = new THREE.Mesh(giftLidGeo, boxMat);
    lid.position.y = 0.19;
    const bandX = new THREE.Mesh(ribbonBandXGeo, ribMat);
    bandX.position.y = -0.02;
    const bandZ = new THREE.Mesh(ribbonBandZGeo, ribMat);
    bandZ.position.y = -0.02;

    const bowL = new THREE.Mesh(bowLoopGeo, ribMat);
    bowL.position.set(-0.08, 0.31, 0);
    bowL.rotation.set(0.3, 0.3, 0.55);
    const bowR = new THREE.Mesh(bowLoopGeo, ribMat);
    bowR.position.set(0.08, 0.31, 0);
    bowR.rotation.set(0.3, -0.3, -0.55);

    giftPivot.add(box, lid, bandX, bandZ, bowL, bowR);
    bubbleGroup.add(giftPivot);

    // Orbiting sparkle stars around the bubble
    const sparkleOrbit = new THREE.Group();
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2;
      const star = new THREE.Mesh(sparkleGeo, sparkleMat);
      star.position.set(Math.cos(a) * 0.86, Math.sin(a * 2) * 0.28, Math.sin(a) * 0.86);
      sparkleOrbit.add(star);
    }
    bubbleGroup.add(sparkleOrbit);

    // Soft rotating aura ring
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.rotation.x = Math.PI / 2;
    bubbleGroup.add(haloMesh);

    // Subtle ground glow disc if close to ground
    if (def.yOffset < 1.6) {
      const glow = new THREE.Mesh(groundGlowGeo, groundGlowMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = -def.yOffset + 0.05;
      bubbleGroup.add(glow);
    }

    const collected = initialUnlocked.has(def.id);
    bubbleGroup.visible = !collected;
    group.add(bubbleGroup);

    nodes.push({
      def,
      group: bubbleGroup,
      giftPivot,
      sparkleOrbit,
      haloMesh,
      baseY,
      phase: idx * 0.85,
      collected,
    });
  });

  // Reusable sparkle/confetti burst pool (zero GC during gameplay)
  const burstParticles: BurstParticle[] = [];
  const confettiColors = [0xff6b9d, 0xffd94a, 0x56d882, 0x62c3ff, 0xc38cff, 0xffffff];
  const confettiGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));
  const confettiMats = confettiColors.map((hex) =>
    trackMat(
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 1,
      }),
    ),
  );

  for (let i = 0; i < 36; i++) {
    const mesh = new THREE.Mesh(confettiGeo, confettiMats[i % confettiMats.length]);
    mesh.visible = false;
    group.add(mesh);
    burstParticles.push({
      mesh,
      vel: new THREE.Vector3(),
      rotSpeed: new THREE.Vector3(),
      life: 0,
      maxLife: 1,
    });
  }

  let burstCursor = 0;
  const spawnBurst = (x: number, y: number, z: number) => {
    for (let i = 0; i < 24; i++) {
      const p = burstParticles[burstCursor];
      burstCursor = (burstCursor + 1) % burstParticles.length;
      const a = (i / 24) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 2.4 + Math.random() * 3.8;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(0.8 + Math.random() * 0.7);
      p.mesh.visible = true;
      p.vel.set(Math.cos(a) * spd, 2.8 + Math.random() * 4.2, Math.sin(a) * spd);
      p.rotSpeed.set(
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
      );
      p.maxLife = 0.85 + Math.random() * 0.5;
      p.life = p.maxLife;
    }
  };

  const syncUnlocked = (unlockedIds: Set<string>) => {
    for (const node of nodes) {
      node.collected = unlockedIds.has(node.def.id);
      node.group.visible = !node.collected;
    }
  };

  const popNode = (node: BubbleNode): CostumeBubbleDef => {
    node.collected = true;
    node.group.visible = false;
    spawnBurst(node.group.position.x, node.group.position.y, node.group.position.z);
    return node.def;
  };

  const popBubbleById = (id: string): CostumeBubbleDef | null => {
    const node = nodes.find((n) => n.def.id === id && !n.collected);
    if (!node) return null;
    return popNode(node);
  };

  const getNearestUncollected = (
    px: number,
    py: number,
    pz: number,
    maxDist: number,
  ): CostumeBubbleDef | null => {
    let best: CostumeBubbleDef | null = null;
    let bestDistSq = maxDist * maxDist;
    for (const node of nodes) {
      if (node.collected) continue;
      const dx = node.group.position.x - px;
      const dy = node.group.position.y - (py + 0.75);
      const dz = node.group.position.z - pz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = node.def;
      }
    }
    return best;
  };

  const checkTouchPop = (
    px: number,
    py: number,
    pz: number,
    onPop: (def: CostumeBubbleDef) => void,
  ) => {
    const touchRadiusSq = 1.65 * 1.65;
    for (const node of nodes) {
      if (node.collected) continue;
      const dx = node.group.position.x - px;
      const dy = node.group.position.y - (py + 0.85);
      const dz = node.group.position.z - pz;
      if (dx * dx + dy * dy + dz * dz <= touchRadiusSq) {
        onPop(popNode(node));
      }
    }
  };

  const update = (time: number, dt: number, px: number, pz: number) => {
    // Animate only bubbles reasonably near player for phone-friendly performance
    for (const node of nodes) {
      if (node.collected) continue;
      const dx = node.def.x - px;
      const dz = node.def.z - pz;
      if (dx * dx + dz * dz > 58 * 58) continue;

      const bob = Math.sin(time * 2.4 + node.phase) * 0.22;
      node.group.position.y = node.baseY + bob;
      node.giftPivot.rotation.y = time * 1.25 + node.phase;
      node.giftPivot.rotation.z = Math.sin(time * 1.8 + node.phase) * 0.14;
      node.sparkleOrbit.rotation.y = -time * 1.9 + node.phase;
      node.sparkleOrbit.rotation.x = Math.sin(time * 1.1 + node.phase) * 0.22;
      const pulse = 1 + Math.sin(time * 3.6 + node.phase) * 0.08;
      node.haloMesh.scale.setScalar(pulse);
      node.haloMesh.rotation.z = time * 0.9;
    }

    // Update active pop burst particles
    for (const p of burstParticles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 9.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotSpeed.x * dt;
      p.mesh.rotation.y += p.rotSpeed.y * dt;
      p.mesh.rotation.z += p.rotSpeed.z * dt;
      const t = p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.05, t * 1.1));
    }
  };

  return {
    group,
    syncUnlocked,
    getNearestUncollected,
    checkTouchPop,
    popBubbleById,
    update,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
