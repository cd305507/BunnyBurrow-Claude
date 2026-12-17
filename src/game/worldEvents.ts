import { warpPoint } from './layoutWarp';
import * as THREE from 'three';
import { ProceduralMaterialSet } from './materials';
import {
  ActiveHideAndSeekState,
  ActiveWorldEventState,
  FUR_PALETTES,
  QuestCost,
  RegionId,
  SCARF_PALETTES,
  WorldEventKind,
} from './types';
import { BABY_BUNNIES, getTerrainHeight, getWalkableHeight } from './worldData';

export interface MerchantTradeOffer {
  id: string;
  title: string;
  subtitle: string;
  cost: QuestCost;
  rewardLabel: string;
  reward: {
    goldenCarrots?: number;
    clovers?: number;
    carrots?: number;
    xp?: number;
    score?: number;
  };
}

export const MERCHANT_TRADES: MerchantTradeOffer[] = [
  {
    id: 'trade_golden_bundle',
    title: 'Alchemist Golden Carrot',
    subtitle: 'Pippin polishes fresh valley carrots & berries into a radiant Golden Carrot!',
    cost: { carrots: 14, berries: 4 },
    rewardLabel: '+1 Golden Carrot & +45 XP',
    reward: { goldenCarrots: 1, xp: 45, score: 120 },
  },
  {
    id: 'trade_lucky_bouquet',
    title: 'Four-Leaf Clover Bouquet',
    subtitle: 'Hand-picked lucky clovers from across the hills.',
    cost: { carrots: 10, mushrooms: 3 },
    rewardLabel: '+3 Lucky Clovers & +40 XP',
    reward: { clovers: 3, xp: 40, score: 110 },
  },
  {
    id: 'trade_festival_crate',
    title: 'Grand Festival Star Crate',
    subtitle: 'A mystery celebration parcel overflowing with XP & valley renown!',
    cost: { carrots: 16, berries: 5, mushrooms: 3 },
    rewardLabel: '+140 XP & +360 Score',
    reward: { xp: 140, score: 360 },
  },
  {
    id: 'trade_carrot_sack',
    title: 'Golden Trade Sack',
    subtitle: 'Swap one spare Golden Carrot for a bursting harvest sack for Brigade upgrades.',
    cost: { goldenCarrots: 1 },
    rewardLabel: '+28 Carrots & +60 XP',
    reward: { carrots: 28, xp: 60, score: 140 },
  },
];

interface HideSpot {
  x: number;
  z: number;
  clue: string;
}

const HIDE_AND_SEEK_REGIONS: Array<{
  region: RegionId;
  regionName: string;
  spots: HideSpot[];
}> = [
  {
    region: 'meadows',
    regionName: 'Buttercup Meadows',
    spots: [
      { x: 56, z: -26, clue: 'Giggling near the sunny hay bales & red barn!' },
      { x: 34, z: -48, clue: 'Peeking out from the golden wildflowers by the windmill path!' },
      { x: 74, z: -18, clue: 'Hiding behind the giant sunflowers in Buttercup Meadows!' },
      { x: 46, z: -62, clue: 'Hiding on the breezy hillside north of the brook!' },
    ],
  },
  {
    region: 'woods',
    regionName: 'Whispering Woods',
    spots: [
      { x: -58, z: -42, clue: 'Giggling beside the glowing mossy runestones!' },
      { x: -34, z: -64, clue: 'Tucked under the toadstool canopy in Whispering Woods!' },
      { x: -78, z: -24, clue: 'Peeking around the mossy boulders deep in the grove!' },
      { x: -46, z: -26, clue: 'Whispering near the pine trail west of Cloverfield!' },
    ],
  },
  {
    region: 'orchard',
    regionName: 'Blossom Orchard',
    spots: [
      { x: 54, z: 44, clue: 'Hiding next to the apple harvest baskets!' },
      { x: 76, z: 32, clue: 'Giggling beneath the pink cherry blossom trees!' },
      { x: 32, z: 62, clue: 'Peeking near the sunlit orchard terrace!' },
      { x: 64, z: 66, clue: 'Tucked among petal drifts on the far orchard hill!' },
    ],
  },
  {
    region: 'ridge',
    regionName: 'Starlight Ridge',
    spots: [
      { x: -54, z: 54, clue: 'Giggling near Barnaby’s Observatory steps!' },
      { x: -36, z: 42, clue: 'Peeking out from the lavender heather hillside!' },
      { x: -64, z: 68, clue: 'Hiding beside the glowing Starlight Crystal Arch!' },
      { x: -24, z: 64, clue: 'Tucked near the glowing quartz pedestals on the ridge!' },
    ],
  },
];

const EVENT_ZONES: Array<{
  region: RegionId;
  regionName: string;
  x: number;
  z: number;
  wagonX: number;
  wagonZ: number;
}> = [
  { region: 'meadows', regionName: 'Buttercup Meadows', x: 56, z: -34, wagonX: 54, wagonZ: -20 },
  { region: 'woods', regionName: 'Whispering Woods', x: -52, z: -44, wagonX: -48, wagonZ: -32 },
  { region: 'orchard', regionName: 'Blossom Orchard', x: 52, z: 46, wagonX: 44, wagonZ: 42 },
  { region: 'ridge', regionName: 'Starlight Ridge', x: -46, z: 52, wagonX: -46, wagonZ: 56 },
];
// placed through the downtown spread like the rest of the map
for (const r of HIDE_AND_SEEK_REGIONS) r.spots.forEach((sp) => Object.assign(sp, warpPoint(sp.x, sp.z)));
for (const ez of EVENT_ZONES) { Object.assign(ez, warpPoint(ez.x, ez.z)); const w = warpPoint(ez.wagonX, ez.wagonZ); ez.wagonX = w.x; ez.wagonZ = w.z; }

interface ActiveHiderNode {
  babyId: string;
  babyName: string;
  clue: string;
  x: number;
  y: number;
  z: number;
  found: boolean;
  group: THREE.Group;
  bubble: THREE.Sprite;
}

interface ActiveEventPickup {
  x: number;
  y: number;
  z: number;
  baseY: number;
  phase: number;
  collected: boolean;
  mesh: THREE.Group;
}

export interface WorldEventsCallbacks {
  onFoundHider: (babyName: string, foundCount: number, total: number, completedAll: boolean) => void;
  onHideAndSeekTimeout: (foundCount: number, total: number) => void;
  onEventStarted: (event: ActiveWorldEventState) => void;
  onEventItemCollected: (
    kind: WorldEventKind,
    progress: number,
    target: number,
    completedAll: boolean,
    worldPos: THREE.Vector3,
  ) => void;
  onEventEnded: (event: ActiveWorldEventState, completed: boolean) => void;
}

export interface WorldEventsSystem {
  group: THREE.Group;
  startHideAndSeek: (rescuedBabyIds: string[]) => ActiveHideAndSeekState | null;
  cancelHideAndSeek: () => void;
  triggerNextWorldEvent: (preferredKind?: WorldEventKind) => ActiveWorldEventState;
  getHideAndSeekState: () => ActiveHideAndSeekState | null;
  getNearestUnfoundHider: (playerPos: THREE.Vector3) => {
    babyId: string;
    babyName: string;
    x: number;
    z: number;
    dist: number;
  } | null;
  getActiveWorldEvent: () => ActiveWorldEventState | null;
  getNextEventInSec: () => number;
  isNearMerchantWagon: (playerPos: THREE.Vector3, maxDist?: number) => boolean;
  update: (
    time: number,
    dt: number,
    playerPos: THREE.Vector3,
    isInInterior: boolean,
  ) => void;
  dispose: () => void;
}

function createPeekBubbleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff9e6';
  ctx.strokeStyle = '#ff6b9d';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(64, 56, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e03e74';
  ctx.font = '900 44px "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 64, 58);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWorldEventsSystem(
  materials: ProceduralMaterialSet,
  callbacks: WorldEventsCallbacks,
): WorldEventsSystem {
  const group = new THREE.Group();
  const hidersGroup = new THREE.Group();
  const eventGroup = new THREE.Group();
  group.add(hidersGroup, eventGroup);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Shared geometries & materials for hide-and-seek hiders & event pickups
  const bodyGeo = trackGeo(new THREE.SphereGeometry(0.25, 14, 10));
  const headGeo = trackGeo(new THREE.SphereGeometry(0.23, 14, 10));
  const earGeo = trackGeo(new THREE.CapsuleGeometry(0.05, 0.2, 6, 8));
  const scarfGeo = trackGeo(new THREE.TorusGeometry(0.18, 0.045, 8, 16));
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.04, 8, 6));
  const eyeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x221712 }));

  const peekTex = createPeekBubbleTexture();
  const peekMat = trackMat(
    new THREE.SpriteMaterial({ map: peekTex, transparent: true, depthWrite: false }),
  );

  // Golden shower pickup geos
  const showerCarrotGeo = trackGeo(new THREE.ConeGeometry(0.22, 0.8, 10));
  showerCarrotGeo.rotateX(Math.PI);
  const showerBeamGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.42, 4.2, 10, 1, true));
  const goldenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd54a,
      emissive: 0xc27b00,
      emissiveIntensity: 0.65,
      roughness: 0.16,
      metalness: 0.85,
    }),
  );
  const goldenBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffe97d,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  // Firefly pickup geos
  const fireflyCoreGeo = trackGeo(new THREE.SphereGeometry(0.22, 10, 8));
  const fireflyHaloGeo = trackGeo(new THREE.SphereGeometry(0.42, 10, 8));
  const fireflyCoreMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xf9ff8f }),
  );
  const fireflyHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x9eff7a,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );

  // Pippin's Traveling Merchant Wagon (reusable 3D painted bunny cart)
  const wagonGroup = new THREE.Group();
  {
    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.6, 1.5, 3.8)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x5c8ad6, roughness: 0.62 })),
    );
    body.position.y = 1.45;
    body.castShadow = true;
    wagonGroup.add(body);

    const trim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.74, 0.22, 3.92)),
      goldenMat,
    );
    trim.position.y = 2.15;
    wagonGroup.add(trim);

    // Striped vaulted canopy roof
    const canopy = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.42, 1.42, 4.05, 16, 1, false, 0, Math.PI)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xeb647d, roughness: 0.65 })),
    );
    canopy.rotation.z = Math.PI / 2;
    canopy.rotation.y = Math.PI / 2;
    canopy.position.y = 2.2;
    canopy.castShadow = true;
    wagonGroup.add(canopy);

    // 4 Spoked wooden wheels
    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 0.18, 16));
    wheelGeo.rotateZ(Math.PI / 2);
    [
      [-1.4, 0.62, -1.25],
      [1.4, 0.62, -1.25],
      [-1.4, 0.62, 1.25],
      [1.4, 0.62, 1.25],
    ].forEach(([wx, wy, wz]) => {
      const wheel = new THREE.Mesh(wheelGeo, materials.woodTimber);
      wheel.position.set(wx, wy, wz);
      wheel.castShadow = true;
      wagonGroup.add(wheel);
    });

    // Warm glowing lantern & golden sparkle beacon over the wagon so it's easy to spot
    const lantern = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.26, 10, 10)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff0a6,
          emissive: 0xffa726,
          emissiveIntensity: 0.95,
        }),
      ),
    );
    lantern.position.set(0, 3.65, 1.9);
    const beacon = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.3, 0.75, 12, 12, 1, true)),
      goldenBeamMat,
    );
    beacon.position.y = 6.2;
    wagonGroup.add(lantern, beacon);

    // Little Pippin the Merchant bunny standing proudly beside the cart!
    const pippin = new THREE.Group();
    pippin.position.set(1.9, 0, 1.3);
    const pFur = trackMat(new THREE.MeshStandardMaterial({ color: 0xe5b96f, roughness: 0.85 }));
    const pScarf = trackMat(new THREE.MeshStandardMaterial({ color: 0x8b6bc4, roughness: 0.75 }));
    const pBody = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.36, 14, 10)), pFur);
    pBody.position.y = 0.45;
    const pHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 14, 10)), pFur);
    pHead.position.y = 0.96;
    const pScarfMesh = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.06, 8, 16)), pScarf);
    pScarfMesh.rotation.x = Math.PI / 2;
    pScarfMesh.position.y = 0.74;
    [-0.12, 0.12].forEach((ex) => {
      const ear = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.06, 0.28, 6, 8)), pFur);
      ear.position.set(ex, 1.38, 0);
      pippin.add(ear);
    });
    wagonGroup.add(pippin);
    pippin.add(pBody, pHead, pScarfMesh);

    wagonGroup.visible = false;
    eventGroup.add(wagonGroup);
  }

  // Runtime state
  let hideState: ActiveHideAndSeekState | null = null;
  let activeHiders: ActiveHiderNode[] = [];
  let hideRoundCounter = 0;

  let activeEvent: ActiveWorldEventState | null = null;
  let eventPickups: ActiveEventPickup[] = [];
  let eventRotationIdx = 0;
  // First world event arrives 90s into session, then every 3.5 minutes (210s)
  let nextEventCountdown = 90;

  const clearHiders = () => {
    for (const h of activeHiders) {
      hidersGroup.remove(h.group);
    }
    activeHiders = [];
  };

  const clearEventPickups = () => {
    for (const p of eventPickups) {
      eventGroup.remove(p.mesh);
    }
    eventPickups = [];
    wagonGroup.visible = false;
  };

  const buildHiderMesh = (furHex: string, scarfHex: string): { root: THREE.Group; bubble: THREE.Sprite } => {
    const root = new THREE.Group();
    const furMat = new THREE.MeshStandardMaterial({ color: furHex, roughness: 0.85 });
    const scarfMat = new THREE.MeshStandardMaterial({ color: scarfHex, roughness: 0.78 });
    disposableMats.push(furMat, scarfMat);

    const torso = new THREE.Mesh(bodyGeo, furMat);
    torso.position.y = 0.28;
    torso.castShadow = true;
    const head = new THREE.Mesh(headGeo, furMat);
    head.position.set(0, 0.6, 0.04);
    head.castShadow = true;
    const scarf = new THREE.Mesh(scarfGeo, scarfMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.45;
    [-0.09, 0.09].forEach((ex) => {
      const ear = new THREE.Mesh(earGeo, furMat);
      ear.position.set(ex, 0.9, 0.02);
      root.add(ear);
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(ex * 1.1, 0.63, 0.23);
      root.add(eye);
    });
    const bubble = new THREE.Sprite(peekMat);
    bubble.position.set(0, 1.48, 0);
    bubble.scale.set(0.74, 0.74, 1);

    root.add(torso, head, scarf, bubble);
    return { root, bubble };
  };

  const startHideAndSeek = (rescuedBabyIds: string[]): ActiveHideAndSeekState | null => {
    if (rescuedBabyIds.length < 3) return null;
    clearHiders();

    const regionBucket = HIDE_AND_SEEK_REGIONS[hideRoundCounter % HIDE_AND_SEEK_REGIONS.length];
    hideRoundCounter += 1;

    // Pick 3 rescued babies and 3 hiding spots in that region
    const shuffledBabies = [...rescuedBabyIds].sort(() => Math.random() - 0.5).slice(0, 3);
    const shuffledSpots = [...regionBucket.spots].sort(() => Math.random() - 0.5).slice(0, 3);

    const hiderNames: string[] = [];
    shuffledBabies.forEach((babyId, i) => {
      const def = BABY_BUNNIES.find((b) => b.id === babyId);
      const spot = shuffledSpots[i];
      if (!def || !spot) return;
      hiderNames.push(def.name);
      const fur = FUR_PALETTES[def.furColor]?.primary ?? '#f4ead8';
      const scarf = SCARF_PALETTES[def.scarfColor]?.hex ?? '#3d9956';
      const { root, bubble } = buildHiderMesh(fur, scarf);
      const y = getWalkableHeight(spot.x, spot.z);
      root.position.set(spot.x, y, spot.z);
      hidersGroup.add(root);

      activeHiders.push({
        babyId: def.id,
        babyName: def.name,
        clue: spot.clue,
        x: spot.x,
        y,
        z: spot.z,
        found: false,
        group: root,
        bubble,
      });
    });

    hideState = {
      region: regionBucket.region,
      regionName: regionBucket.regionName,
      foundIds: [],
      totalCount: activeHiders.length,
      timeLeft: 180,
      hiderNames,
      clue: activeHiders[0]?.clue ?? `Search ${regionBucket.regionName}!`,
    };
    return { ...hideState };
  };

  const cancelHideAndSeek = () => {
    clearHiders();
    hideState = null;
  };

  const triggerNextWorldEvent = (preferredKind?: WorldEventKind): ActiveWorldEventState => {
    clearEventPickups();
    const kinds: WorldEventKind[] = ['golden_shower', 'firefly_catch', 'merchant_wagon'];
    const kind = preferredKind ?? kinds[eventRotationIdx % kinds.length];
    const zone = EVENT_ZONES[eventRotationIdx % EVENT_ZONES.length];
    eventRotationIdx += 1;

    if (kind === 'golden_shower') {
      const count = 7;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + 0.4;
        const rad = 6 + (i % 3) * 6.5;
        const px = zone.x + Math.cos(a) * rad;
        const pz = zone.z + Math.sin(a) * rad;
        const py = getWalkableHeight(px, pz);

        const node = new THREE.Group();
        node.position.set(px, py, pz);
        const carrot = new THREE.Mesh(showerCarrotGeo, goldenMat);
        carrot.position.y = 0.85;
        const beam = new THREE.Mesh(showerBeamGeo, goldenBeamMat);
        beam.position.y = 2.1;
        node.add(carrot, beam);
        eventGroup.add(node);

        eventPickups.push({
          x: px,
          y: py,
          z: pz,
          baseY: py,
          phase: i * 0.9,
          collected: false,
          mesh: node,
        });
      }
      activeEvent = {
        id: `evt_shower_${Date.now()}`,
        kind: 'golden_shower',
        title: 'Golden Carrot Shower!',
        subtitle: `7 radiant carrots landed in ${zone.regionName}!`,
        region: zone.region,
        regionName: zone.regionName,
        x: zone.x,
        z: zone.z,
        timeLeft: 95,
        progress: 0,
        target: count,
      };
    } else if (kind === 'firefly_catch') {
      const count = 9;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const rad = 5 + (i % 3) * 5.8;
        const px = zone.x + Math.cos(a) * rad;
        const pz = zone.z + Math.sin(a) * rad;
        const py = getWalkableHeight(px, pz) + 0.9;

        const node = new THREE.Group();
        node.position.set(px, py, pz);
        const core = new THREE.Mesh(fireflyCoreGeo, fireflyCoreMat);
        const halo = new THREE.Mesh(fireflyHaloGeo, fireflyHaloMat);
        node.add(core, halo);
        eventGroup.add(node);

        eventPickups.push({
          x: px,
          y: py,
          z: pz,
          baseY: py,
          phase: i * 1.1,
          collected: false,
          mesh: node,
        });
      }
      activeEvent = {
        id: `evt_firefly_${Date.now()}`,
        kind: 'firefly_catch',
        title: 'Glowing Firefly Swarm!',
        subtitle: `Catch 9 drifting fireflies in ${zone.regionName}!`,
        region: zone.region,
        regionName: zone.regionName,
        x: zone.x,
        z: zone.z,
        timeLeft: 95,
        progress: 0,
        target: count,
      };
    } else {
      const wy = getTerrainHeight(zone.wagonX, zone.wagonZ);
      wagonGroup.position.set(zone.wagonX, wy, zone.wagonZ);
      wagonGroup.rotation.y = Math.atan2(-zone.wagonX, -zone.wagonZ);
      wagonGroup.visible = true;

      activeEvent = {
        id: `evt_wagon_${Date.now()}`,
        kind: 'merchant_wagon',
        title: "Pippin's Traveling Cart!",
        subtitle: `Rare trades open in ${zone.regionName}!`,
        region: zone.region,
        regionName: zone.regionName,
        x: zone.wagonX,
        z: zone.wagonZ,
        timeLeft: 120,
        progress: 0,
        target: 1,
      };
    }

    nextEventCountdown = 210;
    callbacks.onEventStarted({ ...activeEvent });
    return { ...activeEvent };
  };

  const getNearestUnfoundHider: WorldEventsSystem['getNearestUnfoundHider'] = (playerPos) => {
    let best: { babyId: string; babyName: string; x: number; z: number; dist: number } | null = null;
    for (const h of activeHiders) {
      if (h.found) continue;
      const dist = Math.hypot(playerPos.x - h.x, playerPos.z - h.z);
      if (!best || dist < best.dist) {
        best = { babyId: h.babyId, babyName: h.babyName, x: h.x, z: h.z, dist };
      }
    }
    return best;
  };

  const isNearMerchantWagon = (playerPos: THREE.Vector3, maxDist = 5.2): boolean => {
    if (!activeEvent || activeEvent.kind !== 'merchant_wagon' || !wagonGroup.visible) return false;
    return Math.hypot(playerPos.x - activeEvent.x, playerPos.z - activeEvent.z) <= maxDist;
  };

  const update = (
    time: number,
    dt: number,
    playerPos: THREE.Vector3,
    isInInterior: boolean,
  ) => {
    group.visible = !isInInterior;

    // 1. Update Hide-and-Seek
    if (hideState) {
      hideState.timeLeft = Math.max(0, hideState.timeLeft - dt);
      if (hideState.timeLeft <= 0) {
        const found = hideState.foundIds.length;
        const total = hideState.totalCount;
        clearHiders();
        hideState = null;
        callbacks.onHideAndSeekTimeout(found, total);
      } else if (!isInInterior) {
        for (const h of activeHiders) {
          if (h.found) continue;
          const dist = Math.hypot(playerPos.x - h.x, playerPos.z - h.z);
          // Playful peek bounce & giggle bubble from 18m
          h.group.position.y = h.y + Math.abs(Math.sin(time * 4.5 + h.x)) * 0.14;
          h.group.rotation.y = Math.atan2(playerPos.x - h.x, playerPos.z - h.z);
          h.bubble.visible = dist < 18;
          if (dist < 18) {
            h.bubble.position.y = 1.48 + Math.sin(time * 5) * 0.1;
          }

          if (dist < 3.1 && Math.abs(playerPos.y - h.y) < 2.5) {
            h.found = true;
            h.group.visible = false;
            hideState.foundIds.push(h.babyId);
            const nextUnfound = activeHiders.find((n) => !n.found);
            if (nextUnfound) {
              hideState.clue = nextUnfound.clue;
            }
            const completedAll = hideState.foundIds.length >= hideState.totalCount;
            callbacks.onFoundHider(
              h.babyName,
              hideState.foundIds.length,
              hideState.totalCount,
              completedAll,
            );
            if (completedAll) {
              clearHiders();
              hideState = null;
              break;
            }
          }
        }
      }
    }

    // 2. Update Rotating Live World Events
    if (!activeEvent) {
      nextEventCountdown -= dt;
      if (nextEventCountdown <= 0) {
        triggerNextWorldEvent();
      }
    } else {
      activeEvent.timeLeft = Math.max(0, activeEvent.timeLeft - dt);
      if (activeEvent.timeLeft <= 0) {
        const finished = { ...activeEvent };
        clearEventPickups();
        activeEvent = null;
        callbacks.onEventEnded(finished, false);
      } else if (!isInInterior && activeEvent.kind !== 'merchant_wagon') {
        for (const p of eventPickups) {
          if (p.collected) continue;
          if (activeEvent.kind === 'golden_shower') {
            p.mesh.rotation.y = time * 2.4 + p.phase;
            p.mesh.position.y = p.baseY + Math.sin(time * 3 + p.phase) * 0.18;
          } else {
            // Drifting fireflies bob smoothly in figure-8 patterns
            const fx = p.x + Math.cos(time * 1.4 + p.phase) * 1.6;
            const fz = p.z + Math.sin(time * 1.9 + p.phase) * 1.6;
            const fy = p.baseY + Math.sin(time * 3.1 + p.phase) * 0.4;
            p.mesh.position.set(fx, fy, fz);
          }

          const dx = playerPos.x - p.mesh.position.x;
          const dz = playerPos.z - p.mesh.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 2.2 && Math.abs(playerPos.y - p.mesh.position.y) < 2.8) {
            p.collected = true;
            p.mesh.visible = false;
            activeEvent.progress += 1;
            const completedAll = activeEvent.progress >= activeEvent.target;
            callbacks.onEventItemCollected(
              activeEvent.kind,
              activeEvent.progress,
              activeEvent.target,
              completedAll,
              p.mesh.position.clone(),
            );
            if (completedAll) {
              const finished = { ...activeEvent };
              clearEventPickups();
              activeEvent = null;
              callbacks.onEventEnded(finished, true);
              break;
            }
          }
        }
      }
    }
  };

  return {
    group,
    startHideAndSeek,
    cancelHideAndSeek,
    triggerNextWorldEvent,
    getHideAndSeekState: () => (hideState ? { ...hideState, foundIds: [...hideState.foundIds] } : null),
    getNearestUnfoundHider,
    getActiveWorldEvent: () => (activeEvent ? { ...activeEvent } : null),
    getNextEventInSec: () => Math.max(0, Math.ceil(nextEventCountdown)),
    isNearMerchantWagon,
    update,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      peekTex.dispose();
    },
  };
}
