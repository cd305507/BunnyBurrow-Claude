import { BRIGADE_BOSS_ITEMS, FURNITURE_BY_ID, dayNumber as burrowDay, normalizeBurrow, sendMail as sendBurrowMail, type BurrowSave } from './burrow/burrowData';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { bunnyAudio } from './audio';
import { BOAT_TYPES, SPEEDBOAT_CARROTS, SPEEDBOAT_LEVEL, createBoatSystem } from './boats';
import { DROP_INDEX, FALLS_INDEX, RIVER, riverAt, riverCurrent } from './river';
import { TREE_APPLES, TREE_REGROW_MS, createOrchard, isRipe, nearestAppleSpot } from './orchard';
import { BabyKeepOutZone, createBabyBunnySystem } from './babyBunnies';
import { createBunnyRig } from './bunnyModel';
import { createCollectiblesSystem } from './collectibles';
import {
  COSTUME_BUBBLES,
  CostumeBubbleDef,
  createCostumeBubbleSystem,
  getCostumeBubbleByKey,
  getCostumeUnlockEvent,
} from './costumes';
import { buildWorldEnvironment } from './environment';
import {
  GARDEN_CENTER,
  SEED_STALL_POS,
  countReadyGardenPatches,
  createBurrowGardenSystem,
  formatGardenTimer,
  getPatchGrowthStatus,
  getPatchWorldPos,
  isFullSunflowerGarden,
  setGardenGrowthSpeed,
} from './garden';
import {
  INTERIOR_ACTIVITIES,
  InteriorActivityDef,
  buildHouseInteriors,
} from './interiors';
import { createProceduralMaterials } from './materials';
import { createNpcSystem } from './npcs';
import { createReactiveWorldSystem } from './reactiveWorld';
import {
  clearSaveData,
  createOrderBoardChoices,
  createOrderForIndex,
  normalizeSaveData,
  saveGameData,
} from './storage';
import {
  ActiveNpcChat,
  ActiveTrialState,
  BabyBunnyDef,
  BrigadeUpgrades,
  BunnyAppearance,
  CollectibleDef,
  CollectibleType,
  CostumeUnlockEvent,
  CountrysideOrder,
  CountrysideQuestDef,
  GARDEN_MAX_PATCHES,
  GARDEN_PATCH_UNLOCK_COST,
  GARDEN_SEEDS,
  GameSettings,
  GardenSeedId,
  HudSnapshot,
  HudToast,
  NpcDef,
  QuestCost,
  SaveData,
  TrackedGoalInfo,
  TrialCourseDef,
  VillageProjectId,
  WorldEventKind,
  getGardenLevelInfo,
  getLevelInfo,
} from './types';
import {
  PROJECTS_STAND_POS,
  VILLAGE_PROJECTS,
  createVillageProjectsSystem,
} from './villageProjects';
import {
  BABY_BUNNIES,
  BRIDGE_X,
  BRIDGE_Z,
  BRIGADE_POST_POS,
  FURNITURE_SHOP_FRONT,
  FURNITURE_SHOP_POS,
  BUILDINGS,
  HOP_ROCKS,
  HOUSE_DOORS,
  HouseDoorDef,
  LANDMARKS,
  NORTH_BRIDGE_X,
  POND_CENTER,
  POND_ISLAND_RADIUS,
  POND_RADIUS,
  NORTH_BRIDGE_Z,
  NPCS,
  ORDER_BOARD_POS,
  QUESTS,
  REGROW_BELL_POS,
  RIDGE_CRYSTAL_ARCH_POS,
  ROCK_PILLAR,
  ROOFTOP_PADS,
  TRIAL_COURSES,
  WORLD_LAYOUT,
  WORLD_PLAYABLE_RADIUS,
  formatQuestCost,
  getPathFactor,
  getPondOffset,
  getPondWaterY,
  getRegionAt,
  getRockPillarTopY,
  getStreamDepth,
  getTerrainHeight,
  getWalkableHeight,
} from './worldData';
import { createFishingWorld, nearestFishingPlace } from './fishing/fishingWorld';
import { FishingChange, FishingSave, aquariumBonus, canCarryBait, gameHour, normalizeFishing, phaseAt } from './fishing/fishingData';
import { MerchantTradeOffer, createWorldEventsSystem } from './worldEvents';
import { BRIGADE_UPGRADE_COSTS } from '../components/BunnyBrigadeModal';

export type EngineShortcutAction =
  | 'pause'
  | 'map'
  | 'customize'
  | 'backpack'
  | 'board'
  | 'journal'
  | 'brigade'
  | 'orders'
  | 'projects'
  | 'merchant'
  | 'garden'
  | 'seed_shop'
  | 'burrow'
  | 'furniture_shop';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onToast: (toast: HudToast) => void;
  onShortcut: (action: EngineShortcutAction) => void;
  onContextLost: (lost: boolean) => void;
  onDoorTransition?: (fadingOut: boolean) => void;
  onNpcChat?: (chat: ActiveNpcChat | null) => void;
  onCostumeUnlock?: (event: CostumeUnlockEvent) => void;
  onOpenGardenPatch?: (patchId: number) => void;
  onSaveChange?: (save: SaveData, regionName: string, immediate: boolean) => void;
  /** Open fishing at a spot id ('pond' | 'brook' | 'falls'), or 'dig:<mapId>' to dig up a treasure map chest. */
  onOpenFishing?: (target: string) => void;
}

export interface BunnyburrowEngine {
  setPaused: (paused: boolean) => void;
  setAppearance: (appearance: BunnyAppearance) => void;
  setSettings: (settings: GameSettings) => void;
  setVirtualMove: (x: number, y: number, sprint?: boolean) => void;
  setTrackedGoal: (goalId: string | null) => void;
  triggerJump: () => void;
  triggerInteract: () => void;
  talkToNpc: (npcId: string) => void;
  deliverOrder: (order: CountrysideOrder) => boolean;
  deliverAllReadyOrders: () => { count: number; xp: number; score: number };
  selectActiveOrder: (order: CountrysideOrder) => void;
  recordBrigadeResult: (scoreEarned: number, xpEarned: number, bonusCarrots?: number, bossesBeaten?: number) => void;
  buyBrigadeUpgrade: (key: keyof BrigadeUpgrades) => boolean;
  buildVillageProject: (projectId: VillageProjectId) => boolean;
  plantGardenSeed: (patchId: number, seedId: GardenSeedId) => boolean;
  waterGardenPatch: (patchId: number) => boolean;
  harvestGardenPatch: (patchId: number) => boolean;
  buyGardenSeed: (seedId: GardenSeedId, qty?: number) => boolean;
  unlockGardenPatches: () => boolean;
  startHideAndSeek: () => boolean;
  cancelHideAndSeek: () => void;
  triggerWorldEvent: (kind?: WorldEventKind) => void;
  executeMerchantTrade: (offer: MerchantTradeOffer) => boolean;
  /** Apply a burrow change, paying carrots/golden carrots (negative = receive). False if unaffordable. */
  commitBurrow: (next: BurrowSave, cost?: { carrots?: number; golden?: number; xp?: number }) => boolean;
  /** Apply a fishing change (resource deltas: negative = spend). False if unaffordable. */
  commitFishing: (next: FishingSave, change?: FishingChange) => boolean;
  regrowCountryside: () => number;
  getSaveData: () => SaveData;
  loadSave: (nextSave: SaveData) => void;
  saveNow: () => number;
  resetProgress: () => SaveData;
  requestPointerLock: () => void;
  triggerSqueak: () => void;
  dispose: () => void;
}

// Reusable scratch math objects (zero GC in render loop)
const _camTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();

function normalizeAngle(angle: number): number {
  let diff = angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function mountBunnyburrowEngine(
  container: HTMLElement,
  initialSave: SaveData,
  callbacks: EngineCallbacks,
): BunnyburrowEngine {
  const isSoftwareGl = detectSoftwareWebGL();
  // Phones & tablets: lighter render settings so movement stays smooth
  const isLowPower =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600);
  let saveState: SaveData = normalizeSaveData(structuredClone(initialSave));
  bunnyAudio.updateSettings(saveState.settings);

  // ---------------------------------------------------------------------------
  // 1. Renderer, Scene, Sky & Studio Reflections
  // ---------------------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isLowPower ? 1.25 : 1.6));
  renderer.setSize(
    container.clientWidth || window.innerWidth,
    container.clientHeight || window.innerHeight,
  );
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = isLowPower ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  // Shader error checks force a GPU sync on every compile; only useful while developing
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const skyColor = new THREE.Color('#d6e6ea');
  const indoorBgColor = new THREE.Color('#281e16');
  const outdoorFog = new THREE.FogExp2('#d6e6ea', 0.0026);
  const indoorFog = new THREE.FogExp2('#281e16', 0.01);
  scene.background = skyColor;
  scene.fog = outdoorFog;

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.32;
  pmremGenerator.dispose();

  // ---------------------------------------------------------------------------
  // 2. Crisp Three-Point Countryside Daylight Rig
  // ---------------------------------------------------------------------------
  // Sunny storybook light: sky-blue fill from above, warm grassy bounce from below
  const hemiLight = new THREE.HemisphereLight(0xbcdcff, 0x7d9c45, 0.95);
  hemiLight.position.set(0, 60, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
  sunLight.position.set(35, 52, 28);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.width = isLowPower ? 1024 : 2048;
  sunLight.shadow.mapSize.height = isLowPower ? 1024 : 2048;
  sunLight.shadow.radius = 3;
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 140;
  const shadowSpan = 30;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);
  scene.add(sunLight.target);
  // indoors the outdoor sun & sky would wash the rooms out, so they dim while you're inside
  const applyInteriorLighting = () => {
    sunLight.intensity = currentInterior ? 0.8 : 2.35;
    hemiLight.intensity = currentInterior ? 0.5 : 0.95;
  };

  const rimLight = new THREE.DirectionalLight(0xbbe3ff, 0.22);
  rimLight.position.set(-40, 24, -36);
  scene.add(rimLight);
  const fishingWorld = createFishingWorld(scene, { lowPower: isLowPower || isSoftwareGl });

  // ---------------------------------------------------------------------------
  // 3. Camera
  // ---------------------------------------------------------------------------
  const initW = container.clientWidth || window.innerWidth;
  const initH = Math.max(1, container.clientHeight || window.innerHeight);
  const aspect = initW / initH;
  const camera = new THREE.PerspectiveCamera(54, aspect, 0.15, 340);

  // Post-processing: a subtle bloom so sun glints, lanterns and pollen softly glow.
  // Skipped on software WebGL and phones, where it costs too much for a very subtle effect.
  const composer = isSoftwareGl || isLowPower ? null : new EffectComposer(renderer);
  let bloomPass: UnrealBloomPass | null = null;
  if (composer) {
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(initW, initH);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.12, 0.45, 1.2);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }
  const glowOn = () => saveState.settings.glowEnabled !== false;
  // read-only peek used by automated performance checks
  (window as unknown as { __bbRenderInfo?: () => Promise<unknown> }).__bbRenderInfo = () =>
    new Promise((resolve) => {
      renderer.info.autoReset = false;
      renderer.info.reset();
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const r = { ...renderer.info.render };
          renderer.info.autoReset = true;
          resolve(r);
        }),
      );
    });
  const renderFrame = () => {
    if (composer && glowOn()) composer.render();
    else renderer.render(scene, camera);
  };

  // ---------------------------------------------------------------------------
  // 4. World, Materials, Interiors, Bunny Rig & Collectibles
  // ---------------------------------------------------------------------------
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const materials = createProceduralMaterials(maxAniso, isSoftwareGl);
  const worldEnv = buildWorldEnvironment(materials, { lowPower: isLowPower });
  worldEnv.setCompletedQuests(saveState.completedQuests);
  worldEnv.setGrassSway(saveState.settings.swayingGrassEnabled !== false);
  worldEnv.setBurrowPlaque?.(!!saveState.burrow?.rewardsClaimed.includes('rate_A'));
  scene.add(worldEnv.group);

  const interiors = buildHouseInteriors(materials);
  scene.add(interiors.group);

  const bunny = createBunnyRig(saveState.appearance, materials.contactShadow, materials.furTex);
  scene.add(bunny.root);

  const collectibles = createCollectiblesSystem(
    WORLD_LAYOUT.collectibles,
    saveState.collectedIds,
    materials,
  );
  scene.add(collectibles.group);

  const npcs = createNpcSystem(materials.contactShadow, materials.furTex);
  scene.add(npcs.group);

  const babyBunnies = createBabyBunnySystem(materials.contactShadow, materials.furTex);
  babyBunnies.syncRescued(saveState.rescuedBabies);
  scene.add(babyBunnies.group);

  const costumeBubbles = createCostumeBubbleSystem(new Set(saveState.unlockedCostumes));
  scene.add(costumeBubbles.group);

  const reactiveWorld = createReactiveWorldSystem();
  scene.add(reactiveWorld.group);

  // Bramble River boats
  const boats = createBoatSystem(scene, {
    pond: { x: POND_CENTER.x, z: POND_CENTER.z, r: POND_RADIUS, island: POND_ISLAND_RADIUS, y: getPondWaterY() },
    splash: (x, y, z, size) => reactiveWorld.spawnWaterRipple(x, y + 0.02, z, size),
    playSplash: () => bunnyAudio.playSplash(),
    ground: (x, z) => getTerrainHeight(x, z),
  });
  if (saveState.boating?.favorite) boats.placeFavorite(saveState.boating.favorite);
  // hidden test hook (only with ?bbtest in the address)
  if (typeof location !== 'undefined' && location.search.includes('bbtest')) {
    (window as unknown as { __bbBoats: unknown }).__bbBoats = {
      place: (x: number, z: number, yaw: number) => {
        const b = boats.riding;
        if (!b) return false;
        b.x = x; b.z = z; b.yaw = yaw; b.vrx = Math.sin(yaw) * 8; b.vrz = Math.cos(yaw) * 8;
        b.y = riverAt(x, z)?.sample.y ?? b.y;
        return true;
      },
      calls: () => {
        const out: Record<string, number> = {};
        scene.children.forEach((top, ti) => {
          let n = 0;
          top.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) n++; });
          out[`${ti}:${top.name || top.type}:${top.children.length}`] = n;
        });
        return Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 14);
      },
      tris: () => {
        const out: Record<string, number> = {};
        scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || !m.visible) return;
          const g = m.geometry;
          const per = (g.index ? g.index.count : g.attributes.position.count) / 3;
          const n = (m as unknown as THREE.InstancedMesh).isInstancedMesh ? (m as unknown as THREE.InstancedMesh).count : 1;
          let p: THREE.Object3D | null = m;
          const path: string[] = [];
          while (p && p !== scene) { path.push(p.name || p.type); p = p.parent; }
          const key = `${(m as unknown as THREE.InstancedMesh).isInstancedMesh ? 'INST ' : ''}${path.slice(-2).join('/')}:${per}`;
          out[key] = (out[key] ?? 0) + per * n;
        });
        return Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 25);
      },
      cam: (pitch: number, dist: number) => { cameraPitch = pitch; cameraDistance = dist; testCamLock = true; },
      state: () => {
        const b = boats.riding;
        return b ? { x: b.x, y: b.y, z: b.z, air: b.airborne, kind: b.kind, swim: isSwimming } : { swim: isSwimming, p: [playerPos.x, playerPos.y, playerPos.z] };
      },
    };
  }
  let ridingBoat = false;
  let lastPromptKind: string | null = null;
  let testCamLock = false;
  let boatBumpedThisRun = false;
  let boatCamExtra = 0;
  let isSwimming = false;
  let tunnelBlend = 0;
  let swimBlend = 0;
  let swimRippleTimer = 0;
  const _seat = new THREE.Vector3();

  // Apple Orchard
  const orchard = createOrchard(scene, getTerrainHeight, materials.woodBark);
  const syncOrchard = () => orchard.sync(saveState.appleHarvests ?? {}, saveState.appleHarvests ?? {});
  syncOrchard();
  let orchardSyncTimer = 0;
  const nearbyApples = () => {
    if (currentInterior) return null;
    const near = nearestAppleSpot(playerPos.x, playerPos.z, 2.4);
    if (!near) return null;
    const ripe = isRipe(saveState.appleHarvests?.[near.spot.id], TREE_REGROW_MS);
    return { ...near, ripe };
  };
  /** Shake an apple tree: apples tumble down to be picked up. */
  const harvestApples = () => {
    const near = nearbyApples();
    if (!near) return false;
    if (!near.ripe) {
      emitToast({ kind: 'info', title: 'No ripe apples yet', subtitle: 'This tree regrows its apples in a few minutes.' });
      return true;
    }
    (saveState.appleHarvests ??= {})[near.spot.id] = Date.now();
    orchard.shake(near.spot.id);
    syncOrchard();
    bunnyAudio.playInteract();
    emitToast({ kind: 'info', title: 'Apples tumbled down!', subtitle: 'Hop over them to pick them up.' });
    return true;
  };
  let applePickupTotal = 0;
  let applePickupToastTimer = 0;
  const pickUpApples = (dt: number) => {
    applePickupToastTimer = Math.max(0, applePickupToastTimer - dt);
    if (currentInterior || ridingBoat) return;
    const got = orchard.collectNear(playerPos.x, playerPos.z, saveState.appleHarvests ?? {});
    if (got.apples > 0) {
      saveState.apples = (saveState.apples ?? 0) + got.apples;
      const now = Date.now();
      for (const id of got.ids) (saveState.appleHarvests ??= {})[id] = now;
      syncOrchard();
      awardXp(got.basket ? 10 : 2 * got.apples);
      bunnyAudio.playCloverCollect();
      collectibles.spawnEffectBurst(playerPos.x, playerPos.y + 0.6, playerPos.z, 'petal', 6);
      applePickupTotal += got.apples;
      persistProgress(false);
    }
    if (applePickupTotal > 0 && applePickupToastTimer <= 0) {
      emitToast({ kind: 'carrot', title: `+${applePickupTotal} Apple${applePickupTotal > 1 ? 's' : ''}`, subtitle: 'Fresh from the Apple Orchard!' });
      applePickupTotal = 0;
      applePickupToastTimer = 1.5;
    }
  };

  // Tiny life vest the bunny wears while boating
  const lifeVest = new THREE.Group();
  {
    const vestMat = new THREE.MeshStandardMaterial({ color: 0xff7a3d, roughness: 0.6 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, roughness: 0.7 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.11, 10, 24), vestMat);
    ring.rotation.x = Math.PI / 2;
    ring.scale.set(1, 1.15, 1.25);
    lifeVest.add(ring);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.03, 6, 24), strapMat);
    strap.rotation.x = Math.PI / 2;
    strap.scale.set(1.05, 1.2, 1);
    strap.position.y = 0.05;
    lifeVest.add(strap);
    lifeVest.position.set(0, 0.62, 0.02);
    lifeVest.visible = false;
    bunny.root.add(lifeVest);
  }

  const villageProjects = createVillageProjectsSystem(materials);
  villageProjects.syncBuilt(saveState.builtProjects);
  setGardenGrowthSpeed(saveState.builtProjects.includes('greenhouse') ? 1 / 0.7 : 1);
  scene.add(villageProjects.outdoorGroup);
  const burrowDoorDef = HOUSE_DOORS[0];
  villageProjects.burrowInteriorGroup.position.set(
    burrowDoorDef.interiorCenterX,
    0,
    burrowDoorDef.interiorCenterZ,
  );
  scene.add(villageProjects.burrowInteriorGroup);

  const burrowGarden = createBurrowGardenSystem(materials);
  burrowGarden.syncState(saveState.garden, Date.now());
  scene.add(burrowGarden.group);

  let wishingWellCooldown = 0;

  const worldEvents = createWorldEventsSystem(materials, {
    onFoundHider: (babyName, foundCount, total, completedAll) => {
      bunnyAudio.playRescueChime();
      collectibles.spawnEffectBurst(playerPos.x, playerPos.y + 0.6, playerPos.z, 'golden_carrot', 14);
      if (completedAll) {
        saveState.hideAndSeekWins += 1;
        saveState.goldenCarrots += 2;
        saveState.carrots += 12;
        if (saveState.builtProjects.includes('butterfly_garden')) {
          saveState.clovers += 1;
        }
        awardScore(300);
        awardXp(120, true);
        if (saveState.trackedGoalId === 'active_hide_seek') {
          saveState.trackedGoalId = null;
        }
        emitToast({
          kind: 'rescue',
          title: `Hide & Seek Champion! Found ${babyName}!`,
          subtitle: '+120 XP · +2 Golden Carrots · +12 Carrots!',
        });
        persistProgress(true);
      } else {
        awardScore(45);
        awardXp(25, true);
        emitToast({
          kind: 'rescue',
          title: `Found ${babyName}! (${foundCount}/${total})`,
          subtitle: 'Giggle! Follow the next clue to find the rest!',
        });
      }
      pushHudSnapshot(false);
    },
    onHideAndSeekTimeout: (foundCount, total) => {
      if (saveState.trackedGoalId === 'active_hide_seek') {
        saveState.trackedGoalId = null;
      }
      emitToast({
        kind: 'info',
        title: `Hide & Seek Round Over (${foundCount}/${total})`,
        subtitle: 'The babies hopped back to Cloverfield Village—play again anytime!',
      });
      pushHudSnapshot(false);
    },
    onEventStarted: (evt) => {
      bunnyAudio.playBell();
      emitToast({
        kind: 'discovery',
        title: `Valley Event: ${evt.title}`,
        subtitle: evt.subtitle,
      });
      pushHudSnapshot(false);
    },
    onEventItemCollected: (kind, progress, target, completedAll, worldPos) => {
      if (kind === 'golden_shower') {
        saveState.goldenCarrots += 1;
        saveState.carrots += 3;
        awardScore(60);
        awardXp(25, true);
        bunnyAudio.playGoldenCollect();
        collectibles.spawnEffectBurst(worldPos.x, worldPos.y, worldPos.z, 'golden_carrot', 12);
        if (!completedAll) {
          emitToast({
            kind: 'golden',
            title: `Shower Golden Carrot! (${progress}/${target})`,
            subtitle: '+1 Golden Carrot · +25 XP',
          });
        }
      } else {
        saveState.carrots += 2;
        saveState.berries += 1;
        awardScore(35);
        awardXp(15, true);
        bunnyAudio.playPickup('clover');
        collectibles.spawnEffectBurst(worldPos.x, worldPos.y, worldPos.z, 'clover', 10);
        if (!completedAll) {
          emitToast({
            kind: 'clover',
            title: `Caught Firefly! (${progress}/${target})`,
            subtitle: '+2 Carrots · +1 Berry · +15 XP',
          });
        }
      }
      persistProgress(completedAll);
      pushHudSnapshot(false);
    },
    onEventEnded: (evt, completed) => {
      if (saveState.trackedGoalId === 'active_world_event') {
        saveState.trackedGoalId = null;
      }
      if (completed) {
        saveState.eventsCompleted += 1;
        if (saveState.builtProjects.includes('butterfly_garden')) {
          saveState.berries += 1;
        }
        awardScore(250);
        awardXp(100, true);
        bunnyAudio.playRescueChime();
        emitToast({
          kind: 'quest',
          title: `${evt.title} Complete!`,
          subtitle: 'Valley Event Bonus: +100 XP · +250 pts!',
        });
        persistProgress(true);
      }
      pushHudSnapshot(false);
    },
  });
  scene.add(worldEvents.group);

  // ---------------------------------------------------------------------------
  // 5. Player Physics, Quest Helpers, Trials & Control State
  // ---------------------------------------------------------------------------
  let currentInterior: HouseDoorDef | null =
    HOUSE_DOORS.find(
      (d) =>
        Math.hypot(
          saveState.playerPos.x - d.interiorCenterX,
          saveState.playerPos.z - d.interiorCenterZ,
        ) < 12,
    ) ?? null;

  /** Water surface and depth at (x, z) (river, pond channel or Dragonfly Pond), or null on dry land. */
  const waterHere = (x: number, z: number): { y: number; depth: number } | null => {
    const hit = riverAt(x, z);
    let wy: number | null = hit && hit.dist <= hit.sample.hw + 0.3 ? hit.sample.y : null;
    if (wy === null && getPondOffset(x, z) < -0.05) wy = getPondWaterY();
    if (wy === null) return null;
    const depth = wy - getTerrainHeight(x, z);
    return depth > 0.05 ? { y: wy, depth } : null;
  };
  const SWIM_DEPTH = 0.8;
  const getGroundY = (x: number, z: number, actorY?: number) => {
    if (currentInterior) return 0;
    const walk = getWalkableHeight(x, z, actorY);
    const w = waterHere(x, z);
    // deep water: the bunny floats and swims at the surface
    if (w && w.depth > SWIM_DEPTH) return Math.max(walk, w.y - 0.62);
    return walk;
  };

  const getSurfaceAt = (x: number, y: number, z: number): 'grass' | 'wood' | 'water' | 'leaves' => {
    if (currentInterior) return 'wood';
    // Bridges
    if (
      (Math.abs(z - BRIDGE_Z) < 2.25 && Math.abs(x - BRIDGE_X) < 5.7) ||
      (Math.abs(z - NORTH_BRIDGE_Z) < 2.25 && Math.abs(x - NORTH_BRIDGE_X) < 5.7)
    ) {
      return 'wood';
    }
    // Cottage porches & wooden mats
    for (const door of HOUSE_DOORS) {
      if (Math.hypot(x - door.outsideX, z - door.outsideZ) < 1.95 && y < getTerrainHeight(x, z) + 1.2) {
        return 'wood';
      }
    }
    // Stream or pond water
    const inStream = getStreamDepth(x, z) > 0.22 && y <= getTerrainHeight(x, z) + 0.3;
    const inPond = getPondOffset(x, z) < -0.32 && y <= getPondWaterY() + 0.22;
    if (inStream || inPond) return 'water';
    return 'grass';
  };

  let waterRippleCooldown = 0;
  let speedBuffTimer = 0;
  let crystalArchCooldown = 0;
  const activityCooldowns = new Map<string, number>();
  let stargazeIdx = 0;
  const STARGAZE_LINES = [
    'Spotted the Great Golden Carrot constellation twinkling overhead!',
    'A bright shooting star streaked right across Starlight Ridge!',
    'Barnaby’s lens reveals the Seven Hopping Bunnies star cluster!',
    'A silver crescent moon glows softly above Blossom Orchard!',
    'You charted a shimmering trail of stardust toward Whispering Woods!',
  ];

  if (currentInterior) {
    scene.background = indoorBgColor;
    scene.fog = indoorFog;
  }
  applyInteriorLighting();

  const playerPos = new THREE.Vector3(
    saveState.playerPos.x,
    getGroundY(saveState.playerPos.x, saveState.playerPos.z),
    saveState.playerPos.z,
  );
  let playerYaw = saveState.playerYaw;
  let targetCameraYaw = saveState.cameraYaw;
  let cameraYaw = saveState.cameraYaw;
  let chaseStrength = 0;
  let autoCamVel = 0;
  let backWalkTimer = 0;
  let cameraPitch = currentInterior ? 0.32 : 0.24;
  let cameraDistance = 7.4;
  let currentSpringDist = 7.4;

  // Solid building/mound/rock cylinders for camera sightline spring-arm
  const cameraOccluders: Array<{ x: number; z: number; radius: number; topY: number }> = [];
  for (const b of BUILDINGS) {
    const s = b.scale ?? 1;
    const baseY = getTerrainHeight(b.x, b.z);
    if (b.kind === 'burrow') {
      cameraOccluders.push({ x: b.x, z: b.z + 0.6, radius: 4.45 * s, topY: baseY + 3.6 * s });
    } else if (b.kind === 'cottage') {
      cameraOccluders.push({ x: b.x, z: b.z, radius: 3.15 * s, topY: baseY + 5.0 * s });
    } else if (b.kind === 'windmill') {
      cameraOccluders.push({ x: b.x, z: b.z, radius: 2.9 * s, topY: baseY + 7.5 * s });
    } else if (b.kind === 'stall') {
      cameraOccluders.push({ x: b.x, z: b.z, radius: 1.9 * s, topY: baseY + 2.8 * s });
    } else if (b.kind === 'well') {
      cameraOccluders.push({ x: b.x, z: b.z, radius: 1.55 * s, topY: baseY + 2.8 * s });
    } else if (b.kind === 'furniture_shop') {
      cameraOccluders.push({ x: b.x, z: b.z, radius: 2.4 * s, topY: baseY + 5.6 * s });
    }
  }
  for (const r of WORLD_LAYOUT.rocks) {
    if (r.scale > 0.9) {
      cameraOccluders.push({
        x: r.x,
        z: r.z,
        radius: 0.95 * r.scale,
        topY: getTerrainHeight(r.x, r.z) + 1.65 * r.scale,
      });
    }
  }

  let verticalVel = 0;
  let isGrounded = true;
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let squeakTimer = 0;
  let hopSoundCooldown = 0;
  let manualLookCooldown = 0;
  let doorCooldown = 1.0;
  let doorDwellTimer = 0;
  let pendingDoorAction: { type: 'enter'; door: HouseDoorDef } | { type: 'exit' } | null = null;
  let doorFadeTimer = 0;
  let petalCooldown = 0;
  let wasInWater = false;
  let paused = false;
  let disposed = false;

  let activeTrialRuntime: {
    course: TrialCourseDef;
    timeLeft: number;
    elapsed: number;
    collectedMask: number;
    ringsCollected: number;
  } | null = null;

  const keys = new Set<string>();
  let virtualMoveX = 0;
  let virtualMoveY = 0;
  let smoothJoyX = 0; // joystick input lightly smoothed so thumb wobble never jerks the view
  let smoothJoyY = 0;
  let virtualSprint = false;
  let isDragging = false;
  let mouseDownOnCanvas = false;
  let downClientX = 0;
  let downClientY = 0;
  let downTimestamp = 0;
  let dragMovedDist = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let lastHoverCheckMs = 0;
  let lookTouchId: number | null = null;
  let lastPinchDist = 0;
  let toastSeq = 0;
  let activeChatNpcId: string | null = null;
  const npcChatIndex: Record<string, number> = {};

  // Pre-allocated zero-GC helpers for direct 3D mouse clicking & hover feedback
  const clickRaycaster = new THREE.Raycaster();
  const clickNdc = new THREE.Vector2();
  const clickTargetPos = new THREE.Vector3();
  const clickClosestPt = new THREE.Vector3();

  const emitToast = (toast: Omit<HudToast, 'id' | 'createdAt'>) => {
    toastSeq++;
    callbacks.onToast({
      ...toast,
      id: `toast_${toastSeq}_${Date.now()}`,
      createdAt: Date.now(),
    });
  };

  const awardScore = (pts: number) => {
    saveState.score = Math.max(0, Math.round(saveState.score + pts));
  };

  const awardXp = (amount: number, suppressLevelToast = false): boolean => {
    const mult = (saveState.builtProjects.includes('bunny_playground') ? 1.15 : 1.0) + (saveState.builtProjects.includes('bandstand') ? 0.1 : 0);
    const finalAmount = Math.max(1, Math.round(amount * mult));
    const prevLevel = getLevelInfo(saveState.xp, saveState.rescuedBabies.length).level;
    saveState.xp += finalAmount;
    const nextInfo = getLevelInfo(saveState.xp, saveState.rescuedBabies.length);
    saveState.level = nextInfo.level;
    if (nextInfo.level > prevLevel) {
      bunnyAudio.playLevelUp();
      if (!suppressLevelToast) {
        emitToast({
          kind: 'level',
          title: `Level ${nextInfo.level}!`,
          subtitle: nextInfo.title,
        });
      }
      return true;
    }
    return false;
  };

  const canAffordCost = (c: QuestCost): boolean => {
    return (
      saveState.carrots >= (c.carrots ?? 0) &&
      saveState.goldenCarrots >= (c.goldenCarrots ?? 0) &&
      saveState.berries >= (c.berries ?? 0) &&
      saveState.clovers >= (c.clovers ?? 0) &&
      saveState.mushrooms >= (c.mushrooms ?? 0)
    );
  };

  const getMissingCostText = (c: QuestCost): string => {
    const missing: string[] = [];
    if ((c.carrots ?? 0) > saveState.carrots) {
      missing.push(`${(c.carrots ?? 0) - saveState.carrots} Carrots`);
    }
    if ((c.goldenCarrots ?? 0) > saveState.goldenCarrots) {
      missing.push(`${(c.goldenCarrots ?? 0) - saveState.goldenCarrots} Golden Carrot`);
    }
    if ((c.berries ?? 0) > saveState.berries) {
      missing.push(`${(c.berries ?? 0) - saveState.berries} Berries`);
    }
    if ((c.clovers ?? 0) > saveState.clovers) {
      missing.push(`${(c.clovers ?? 0) - saveState.clovers} Clovers`);
    }
    if ((c.mushrooms ?? 0) > saveState.mushrooms) {
      missing.push(`${(c.mushrooms ?? 0) - saveState.mushrooms} Mushrooms`);
    }
    return `Need ${missing.join(', ')}`;
  };

  const spendCost = (c: QuestCost) => {
    saveState.carrots -= c.carrots ?? 0;
    saveState.goldenCarrots -= c.goldenCarrots ?? 0;
    saveState.berries -= c.berries ?? 0;
    saveState.clovers -= c.clovers ?? 0;
    saveState.mushrooms -= c.mushrooms ?? 0;
  };

  const grantCostReward = (c: QuestCost) => {
    saveState.carrots += c.carrots ?? 0;
    saveState.goldenCarrots += c.goldenCarrots ?? 0;
    saveState.berries += c.berries ?? 0;
    saveState.clovers += c.clovers ?? 0;
    saveState.mushrooms += c.mushrooms ?? 0;
  };

  const resolveTrackedGoal = (): TrackedGoalInfo | null => {
    const computeNav = (
      id: string,
      title: string,
      subtitle: string,
      gx: number,
      gz: number,
      readyToComplete: boolean,
    ): TrackedGoalInfo => {
      const refX = playerPos.x;
      const refZ = playerPos.z;
      const dx = gx - refX;
      const dz = gz - refZ;
      const distance = Math.round(Math.hypot(dx, dz));
      const fx = -Math.sin(cameraYaw);
      const fz = -Math.cos(cameraYaw);
      const rx = Math.cos(cameraYaw);
      const rz = -Math.sin(cameraYaw);
      const angleDiffRad = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
      return { id, title, subtitle, x: gx, z: gz, distance, angleDiffRad, readyToComplete };
    };

    if (activeTrialRuntime) {
      const { course, collectedMask } = activeTrialRuntime;
      let nextIdx = -1;
      for (let i = 0; i < course.rings.length; i++) {
        if ((collectedMask & (1 << i)) === 0) {
          nextIdx = i;
          break;
        }
      }
      if (nextIdx >= 0) {
        const ring = course.rings[nextIdx];
        return computeNav(
          course.id,
          course.name,
          `Hop through Ring ${activeTrialRuntime.ringsCollected + 1}/${course.rings.length}!`,
          ring.x,
          ring.z,
          true,
        );
      }
    }

    const resolveQuestGoal = (q: CountrysideQuestDef): TrackedGoalInfo => {
      const ready = canAffordCost(q.cost);
      if (q.interiorId) {
        const door = HOUSE_DOORS.find((d) => d.id === q.interiorId);
        if (currentInterior?.id === q.interiorId) {
          const sx = q.stationX ?? currentInterior.interiorCenterX;
          const sz = q.stationZ ?? currentInterior.interiorCenterZ - 3.5;
          const atStation = Math.hypot(playerPos.x - sx, playerPos.z - sz) <= 4.6;
          return computeNav(
            q.id,
            q.title,
            atStation
              ? ready
                ? `You're here! Tap "${q.actionLabel}"`
                : getMissingCostText(q.cost)
              : ready
                ? `Walk to glowing ring & tap ${q.actionLabel}`
                : formatQuestCost(q.cost),
            sx,
            sz,
            ready,
          );
        }
        if (currentInterior) {
          return computeNav(
            q.id,
            q.title,
            `Step outside to visit ${door?.name ?? q.stationName}`,
            currentInterior.exitDoorX,
            currentInterior.exitDoorZ,
            ready,
          );
        }
        return computeNav(
          q.id,
          q.title,
          ready
            ? `Walk into ${door?.name ?? q.stationName} door`
            : formatQuestCost(q.cost),
          q.targetX,
          q.targetZ,
          ready,
        );
      }

      if (currentInterior) {
        return computeNav(
          q.id,
          q.title,
          `Step outside & head to ${q.stationName}`,
          currentInterior.exitDoorX,
          currentInterior.exitDoorZ,
          ready,
        );
      }
      const atOutdoorStation = Math.hypot(playerPos.x - q.targetX, playerPos.z - q.targetZ) <= 6.8;
      return computeNav(
        q.id,
        q.title,
        atOutdoorStation
          ? ready
            ? `You're here! Tap "${q.actionLabel}"`
            : getMissingCostText(q.cost)
          : ready
            ? `Go to ${q.stationName} & tap ${q.actionLabel}`
            : formatQuestCost(q.cost),
        q.targetX,
        q.targetZ,
        ready,
      );
    };

    if (saveState.trackedGoalId) {
      if (saveState.trackedGoalId === 'active_hide_seek') {
        const nearestHider = worldEvents.getNearestUnfoundHider(playerPos);
        const hs = worldEvents.getHideAndSeekState();
        if (nearestHider && hs) {
          return computeNav(
            'active_hide_seek',
            `Hide & Seek (${hs.foundIds.length}/${hs.totalCount})`,
            hs.clue,
            currentInterior ? currentInterior.exitDoorX : nearestHider.x,
            currentInterior ? currentInterior.exitDoorZ : nearestHider.z,
            true,
          );
        }
      }

      if (saveState.trackedGoalId === 'active_world_event') {
        const evt = worldEvents.getActiveWorldEvent();
        if (evt) {
          return computeNav(
            'active_world_event',
            evt.title,
            evt.subtitle,
            currentInterior ? currentInterior.exitDoorX : evt.x,
            currentInterior ? currentInterior.exitDoorZ : evt.z,
            true,
          );
        }
      }

      if (saveState.trackedGoalId === 'active_order' && saveState.activeOrder) {
        const ord = saveState.activeOrder;
        const ready = canAffordCost(ord.cost);
        return computeNav(
          'active_order',
          ord.title,
          ready ? 'Ready! Deliver at Cloverfield Order Board' : getMissingCostText(ord.cost),
          currentInterior ? currentInterior.exitDoorX : ORDER_BOARD_POS.x,
          currentInterior ? currentInterior.exitDoorZ : ORDER_BOARD_POS.z,
          ready,
        );
      }

      const pinnedQuest = QUESTS.find(
        (q) =>
          q.id === saveState.trackedGoalId &&
          !saveState.completedQuests.includes(q.id) &&
          (!q.minRescuedBabies || saveState.rescuedBabies.length >= q.minRescuedBabies),
      );
      if (pinnedQuest) {
        if (pinnedQuest.id === 'garden_first_carrot') {
          return computeNav(
            pinnedQuest.id,
            pinnedQuest.title,
            'Walk to Your Burrow Garden & plant a Carrot Seed!',
            currentInterior ? currentInterior.exitDoorX : GARDEN_CENTER.x,
            currentInterior ? currentInterior.exitDoorZ : GARDEN_CENTER.z,
            true,
          );
        }
        if (pinnedQuest.id === 'garden_harvest_10') {
          return computeNav(
            pinnedQuest.id,
            pinnedQuest.title,
            `Harvest grown crops (${Math.min(10, saveState.garden.totalHarvests)}/10)`,
            currentInterior ? currentInterior.exitDoorX : GARDEN_CENTER.x,
            currentInterior ? currentInterior.exitDoorZ : GARDEN_CENTER.z,
            countReadyGardenPatches(saveState.garden, Date.now()) > 0,
          );
        }
        if (pinnedQuest.id === 'garden_giant_crop') {
          return computeNav(
            pinnedQuest.id,
            pinnedQuest.title,
            'Keep harvesting for a lucky Giant (2×) crop!',
            currentInterior ? currentInterior.exitDoorX : GARDEN_CENTER.x,
            currentInterior ? currentInterior.exitDoorZ : GARDEN_CENTER.z,
            countReadyGardenPatches(saveState.garden, Date.now()) > 0,
          );
        }
        if (pinnedQuest.autoCompleteOnBabies) {
          const remaining = Math.max(
            0,
            pinnedQuest.autoCompleteOnBabies - saveState.rescuedBabies.length,
          );
          const nextLost = BABY_BUNNIES.filter(
            (b) => !saveState.rescuedBabies.includes(b.id),
          ).sort(
            (a, b) =>
              Math.hypot(a.x - playerPos.x, a.z - playerPos.z) -
              Math.hypot(b.x - playerPos.x, b.z - playerPos.z),
          )[0];
          if (nextLost) {
            return computeNav(
              pinnedQuest.id,
              pinnedQuest.title,
              `Rescue ${remaining} more baby ${remaining === 1 ? 'bunny' : 'bunnies'} (${saveState.rescuedBabies.length}/${pinnedQuest.autoCompleteOnBabies})`,
              currentInterior ? currentInterior.exitDoorX : nextLost.x,
              currentInterior ? currentInterior.exitDoorZ : nextLost.z,
              false,
            );
          }
        }
        if (pinnedQuest.autoCompleteOnCostumes) {
          const remaining = Math.max(
            0,
            pinnedQuest.autoCompleteOnCostumes - saveState.unlockedCostumes.length,
          );
          const nextBubble = COSTUME_BUBBLES.filter(
            (b) => !saveState.unlockedCostumes.includes(b.id),
          ).sort(
            (a, b) =>
              Math.hypot(a.x - playerPos.x, a.z - playerPos.z) -
              Math.hypot(b.x - playerPos.x, b.z - playerPos.z),
          )[0];
          if (nextBubble) {
            return computeNav(
              pinnedQuest.id,
              pinnedQuest.title,
              `Pop ${remaining} more costume ${remaining === 1 ? 'bubble' : 'bubbles'} (${saveState.unlockedCostumes.length}/${pinnedQuest.autoCompleteOnCostumes})`,
              currentInterior ? currentInterior.exitDoorX : nextBubble.x,
              currentInterior ? currentInterior.exitDoorZ : nextBubble.z,
              false,
            );
          }
        }
        return resolveQuestGoal(pinnedQuest);
      }

      const pinnedLm = LANDMARKS.find((l) => l.id === saveState.trackedGoalId);
      if (pinnedLm) {
        const discovered = saveState.discoveredLandmarks.includes(pinnedLm.id);
        return computeNav(
          pinnedLm.id,
          discovered ? pinnedLm.name : `Discover ${pinnedLm.name}`,
          discovered ? 'Pinned landmark waypoint' : `Explore toward ${pinnedLm.name}`,
          currentInterior ? currentInterior.exitDoorX : pinnedLm.x,
          currentInterior ? currentInterior.exitDoorZ : pinnedLm.z,
          discovered,
        );
      }

      const pinnedDoor = HOUSE_DOORS.find((d) => d.id === saveState.trackedGoalId);
      if (pinnedDoor) {
        return computeNav(
          pinnedDoor.id,
          pinnedDoor.name,
          currentInterior?.id === pinnedDoor.id
            ? 'You are inside!'
            : 'Pinned house waypoint',
          currentInterior ? currentInterior.exitDoorX : pinnedDoor.outsideX,
          currentInterior ? currentInterior.exitDoorZ : pinnedDoor.outsideZ,
          true,
        );
      }

      const pinnedTrial = TRIAL_COURSES.find((t) => t.id === saveState.trackedGoalId);
      if (pinnedTrial) {
        return computeNav(
          pinnedTrial.id,
          pinnedTrial.name,
          `Start timed ring dash (+${pinnedTrial.scoreReward} pts)`,
          currentInterior ? currentInterior.exitDoorX : pinnedTrial.startX,
          currentInterior ? currentInterior.exitDoorZ : pinnedTrial.startZ,
          true,
        );
      }

      if (saveState.trackedGoalId.startsWith('npc_')) {
        const npcId = saveState.trackedGoalId.slice(4);
        const npcDef = NPCS.find((n) => n.id === npcId);
        const pos = npcDef ? npcs.getNpcPosition(npcId) : null;
        if (npcDef && pos) {
          return computeNav(
            saveState.trackedGoalId,
            `${npcDef.name} · ${npcDef.role}`,
            saveState.befriendedNpcs.includes(npcDef.id)
              ? 'Walk up & say hi!'
              : `Say hello for ${npcDef.giftLabel}!`,
            currentInterior ? currentInterior.exitDoorX : pos.x,
            currentInterior ? currentInterior.exitDoorZ : pos.z,
            true,
          );
        }
      }

      saveState.trackedGoalId = null;
    }

    const eligibleQuests = QUESTS.filter(
      (q) =>
        !saveState.completedQuests.includes(q.id) &&
        !q.autoCompleteOnBabies &&
        !q.autoCompleteOnCostumes &&
        !GARDEN_QUEST_IDS.has(q.id) &&
        (!q.minRescuedBabies || saveState.rescuedBabies.length >= q.minRescuedBabies),
    );
    const readyQuests = eligibleQuests.filter((q) => canAffordCost(q.cost));
    if (readyQuests.length > 0) {
      return resolveQuestGoal(readyQuests[0]);
    }

    const unseen = LANDMARKS.filter((l) => !saveState.discoveredLandmarks.includes(l.id));
    if (unseen.length > 0) {
      unseen.sort(
        (a, b) =>
          Math.hypot(a.x - playerPos.x, a.z - playerPos.z) -
          Math.hypot(b.x - playerPos.x, b.z - playerPos.z),
      );
      const lm = unseen[0];
      return computeNav(
        lm.id,
        `Explore ${lm.name}`,
        `Head toward ${lm.name} (+${lm.xpReward} XP)`,
        currentInterior ? currentInterior.exitDoorX : lm.x,
        currentInterior ? currentInterior.exitDoorZ : lm.z,
        false,
      );
    }

    if (eligibleQuests.length > 0) {
      return resolveQuestGoal(eligibleQuests[0]);
    }

    // All story quests & landmarks complete -> guide toward active Harvest Order!
    if (saveState.activeOrder) {
      const ord = saveState.activeOrder;
      const ready = canAffordCost(ord.cost);
      return computeNav(
        'active_order',
        ord.title,
        ready ? 'Deliver at Village Order Board!' : getMissingCostText(ord.cost),
        currentInterior ? currentInterior.exitDoorX : ORDER_BOARD_POS.x,
        currentInterior ? currentInterior.exitDoorZ : ORDER_BOARD_POS.z,
        ready,
      );
    }

    return null;
  };

  const persistProgress = (immediate = false): number => {
    saveState.playerPos = {
      x: Number(playerPos.x.toFixed(2)),
      y: Number(playerPos.y.toFixed(2)),
      z: Number(playerPos.z.toFixed(2)),
    };
    saveState.playerYaw = Number(playerYaw.toFixed(3));
    saveState.cameraYaw = Number(cameraYaw.toFixed(3));
    saveState.lastSavedAt = saveGameData(saveState);
    const regName = currentInterior
      ? currentInterior.name
      : getRegionAt(playerPos.x, playerPos.z).name;
    callbacks.onSaveChange?.(structuredClone(saveState), regName, immediate);
    return saveState.lastSavedAt;
  };

  const handleCollectItem = (def: CollectibleDef) => {
    if (!saveState.collectedIds.includes(def.id)) {
      saveState.collectedIds.push(def.id);
    }

    if (def.type === 'carrot') {
      saveState.carrots += 1;
      awardScore(10);
      bunnyAudio.playCarrotCollect();
      awardXp(5);
      emitToast({ kind: 'carrot', title: '+1 Carrot', subtitle: '+5 XP · +10 pts' });
    } else if (def.type === 'golden_carrot') {
      saveState.goldenCarrots += 1;
      saveState.carrots += 5;
      awardScore(50);
      bunnyAudio.playGoldenCollect();
      awardXp(35);
      emitToast({
        kind: 'golden',
        title: 'Golden Carrot Found!',
        subtitle: '+5 Carrots · +35 XP · +50 pts',
      });
    } else if (def.type === 'berry') {
      saveState.berries += 1;
      awardScore(20);
      bunnyAudio.playBerryCollect();
      awardXp(10);
      emitToast({ kind: 'berry', title: '+1 Wild Berry', subtitle: '+10 XP · +20 pts' });
    } else if (def.type === 'mushroom') {
      saveState.mushrooms += 1;
      awardScore(35);
      bunnyAudio.playMushroomCollect();
      awardXp(20);
      emitToast({ kind: 'mushroom', title: '+1 Forest Mushroom', subtitle: '+20 XP · +35 pts' });
    } else {
      saveState.clovers += 1;
      awardScore(30);
      bunnyAudio.playCloverCollect();
      awardXp(15);
      emitToast({ kind: 'clover', title: 'Lucky Clover!', subtitle: '+15 XP · +30 pts' });
    }
    persistProgress(false);
  };

  const triggerSqueak = () => {
    if (squeakTimer <= 0.05) {
      squeakTimer = 0.55;
      bunnyAudio.playSqueak();
      if (!currentInterior) {
        worldEnv.triggerSqueakReaction(playerPos);
      }
    }
  };

  const computeDesiredCamPos = (
    outTarget: THREE.Vector3,
    outPos: THREE.Vector3,
    dt = 0.016,
    snapSpring = false,
  ) => {
    // inside the Glowcap Tunnel the camera tucks in low and close so you can see down it
    const tunnelDist = 4.6 + boatCamExtra * 0.4;
    const baseDist = currentInterior
      ? Math.min(cameraDistance, 6.2)
      : THREE.MathUtils.lerp(cameraDistance + boatCamExtra, Math.min(cameraDistance + boatCamExtra, tunnelDist), tunnelBlend);
    outTarget.set(playerPos.x, playerPos.y + 1.15, playerPos.z);

    let targetSpringDist = baseDist;
    const pitch = currentInterior ? cameraPitch : THREE.MathUtils.lerp(cameraPitch, 0.07, tunnelBlend);
    const cosP = Math.max(0.2, Math.cos(pitch));
    const sinP = Math.sin(pitch);
    const hx = Math.sin(cameraYaw);
    const hz = Math.cos(cameraYaw);

    if (!currentInterior) {
      const maxHoriz = baseDist * cosP;
      for (const occ of cameraOccluders) {
        const vx = occ.x - outTarget.x;
        const vz = occ.z - outTarget.z;
        const proj = vx * hx + vz * hz;
        if (proj < -occ.radius || proj > maxHoriz + occ.radius) continue;
        const perpSq = vx * vx + vz * vz - proj * proj;
        if (perpSq >= occ.radius * occ.radius) continue;

        const halfChord = Math.sqrt(occ.radius * occ.radius - perpSq);
        const hEnter = proj - halfChord;
        const hExit = proj + halfChord;
        if (hExit <= 0.15 || hEnter >= maxHoriz) continue;

        const sampleH = Math.max(0, Math.min(maxHoriz, hEnter > 0 ? hEnter : hExit * 0.5));
        const rayYAtHit = outTarget.y + (sampleH / cosP) * sinP;
        if (rayYAtHit > occ.topY + 0.35) continue;

        const safeDist = Math.max(1.85, (Math.max(0, hEnter) - 0.35) / cosP);
        if (safeDist < targetSpringDist) {
          targetSpringDist = safeDist;
        }
      }
    }

    if (snapSpring) {
      currentSpringDist = targetSpringDist;
    } else {
      const springLambda = targetSpringDist < currentSpringDist ? 18 : 6.5;
      currentSpringDist = THREE.MathUtils.damp(currentSpringDist, targetSpringDist, springLambda, dt);
    }

    const horizDist = cosP * currentSpringDist;
    const vertDist = sinP * currentSpringDist;
    outPos.set(
      outTarget.x + hx * horizDist,
      outTarget.y + vertDist,
      outTarget.z + hz * horizDist,
    );

    if (currentInterior) {
      // Because interior walls use THREE.FrontSide facing IN, placing the camera smoothly
      // just outside a wall cleanly culls that wall and keeps the exact comfortable outdoor POV!
      const roomHalf = interiors.getRoomHalfSize() + 0.65; // 8.5
      outPos.x = THREE.MathUtils.clamp(
        outPos.x,
        currentInterior.interiorCenterX - (roomHalf + 2.4),
        currentInterior.interiorCenterX + (roomHalf + 2.4),
      );
      outPos.z = THREE.MathUtils.clamp(
        outPos.z,
        currentInterior.interiorCenterZ - (roomHalf + 2.0),
        currentInterior.interiorCenterZ + (roomHalf + 4.4),
      );
      outPos.y = THREE.MathUtils.clamp(outPos.y, 1.9, 5.1);
    } else {
      let minCamY = getWalkableHeight(outPos.x, outPos.z) + 0.65;
      for (let step = 1; step <= 4; step++) {
        const f = step / 4;
        const sx = THREE.MathUtils.lerp(outTarget.x, outPos.x, f);
        const sz = THREE.MathUtils.lerp(outTarget.z, outPos.z, f);
        const sy = THREE.MathUtils.lerp(outTarget.y, outPos.y, f);
        const groundAtSample = getWalkableHeight(sx, sz) + 0.55;
        if (groundAtSample > sy) {
          minCamY = Math.max(minCamY, outTarget.y + (groundAtSample - outTarget.y) / f);
        }
      }
      if (outPos.y < minCamY) {
        outPos.y = minCamY;
      }
    }
  };

  const performEnterHouse = (door: HouseDoorDef) => {
    currentInterior = door;
    activeChatNpcId = null;
    babyBunnies.settleFollowingToVillage();
    callbacks.onNpcChat?.(null);
    doorCooldown = 2.0;
    doorDwellTimer = 0;
    manualLookCooldown = 0.5;
    scene.background = indoorBgColor;
    scene.fog = indoorFog;
    applyInteriorLighting();
    playerPos.set(door.spawnX, 0, door.spawnZ);
    playerYaw = Math.PI;
    targetCameraYaw = 0;
    cameraYaw = 0;
    chaseStrength = 0;
    autoCamVel = 0;
    backWalkTimer = 0;
    cameraPitch = 0.32;
    verticalVel = 0;
    isGrounded = true;
    computeDesiredCamPos(_camTarget, _desiredCamPos, 0.016, true);
    camera.position.copy(_desiredCamPos);
    camera.lookAt(_camTarget);
    persistProgress(false);
  };

  const performExitHouse = () => {
    if (!currentInterior) return;
    const door = currentInterior;
    currentInterior = null;
    doorCooldown = 2.0;
    doorDwellTimer = 0;
    manualLookCooldown = 0.5;
    scene.background = skyColor;
    scene.fog = outdoorFog;
    applyInteriorLighting();
    const outX = door.outsideX + Math.sin(door.outsideYaw) * 2.55;
    const outZ = door.outsideZ + Math.cos(door.outsideYaw) * 2.55;
    playerPos.set(outX, getWalkableHeight(outX, outZ), outZ);
    playerYaw = door.outsideYaw;
    targetCameraYaw = door.outsideYaw + Math.PI;
    cameraYaw = door.outsideYaw + Math.PI;
    chaseStrength = 0;
    autoCamVel = 0;
    backWalkTimer = 0;
    cameraPitch = 0.24;
    verticalVel = 0;
    isGrounded = true;
    computeDesiredCamPos(_camTarget, _desiredCamPos, 0.016, true);
    camera.position.copy(_desiredCamPos);
    camera.lookAt(_camTarget);
    persistProgress(false);
  };

  const startEnterHouse = (door: HouseDoorDef) => {
    if (pendingDoorAction || doorCooldown > 0) return;
    // Your Underground Burrow opens as its own full-screen home instead of the old single room
    if (door.id === 'player_burrow') {
      bunnyAudio.playDoorTransition(true);
      if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
      doorCooldown = 1.2;
      callbacks.onShortcut('burrow');
      return;
    }
    doorDwellTimer = 0;
    pendingDoorAction = { type: 'enter', door };
    doorFadeTimer = 0.34;
    bunnyAudio.playDoorTransition(true);
    callbacks.onDoorTransition?.(true);
  };

  const startExitHouse = () => {
    if (!currentInterior || pendingDoorAction || doorCooldown > 0) return;
    doorDwellTimer = 0;
    pendingDoorAction = { type: 'exit' };
    doorFadeTimer = 0.34;
    bunnyAudio.playDoorTransition(false);
    callbacks.onDoorTransition?.(true);
  };

  const GARDEN_QUEST_IDS = new Set([
    'garden_first_carrot',
    'garden_harvest_10',
    'garden_giant_crop',
  ]);

  const CROP_RARITY_RANK: Record<GardenSeedId, number> = {
    clover: 1,
    carrot: 2,
    berry: 3,
    sunflower: 4,
    golden_carrot: 5,
  };

  const getBestCropRank = (label: string | null): number => {
    if (!label) return 0;
    const isGiant = label.startsWith('Giant ');
    let base = 1;
    if (label.includes('Golden Carrot')) base = 5;
    else if (label.includes('Sunflower')) base = 4;
    else if (label.includes('Wild Berry')) base = 3;
    else if (label.includes('Carrot')) base = 2;
    else if (label.includes('Clover')) base = 1;
    return base + (isGiant ? 10 : 0);
  };

  const completeGardenQuest = (
    questId: 'garden_first_carrot' | 'garden_harvest_10' | 'garden_giant_crop',
    bonusGoldenSeeds: number,
  ): boolean => {
    if (saveState.completedQuests.includes(questId)) return false;
    const q = QUESTS.find((item) => item.id === questId);
    if (!q) return false;
    saveState.completedQuests.push(questId);
    if (saveState.trackedGoalId === questId) {
      saveState.trackedGoalId = null;
    }
    saveState.garden.seeds.golden_carrot =
      (saveState.garden.seeds.golden_carrot ?? 0) + bonusGoldenSeeds;
    awardScore(q.scoreReward);
    const leveledUp = awardXp(q.xpReward, true);
    bunnyAudio.playQuestComplete();
    emitToast({
      kind: 'quest',
      title: leveledUp ? `${q.title} · Level ${saveState.level}!` : `Quest Complete: ${q.title}`,
      subtitle: `${q.completionMessage} (+${q.xpReward} XP)`,
    });
    return true;
  };

  const plantGardenSeed = (patchId: number, seedId: GardenSeedId): boolean => {
    if (patchId < 0 || patchId >= saveState.garden.unlockedPatches) return false;
    const patch = saveState.garden.patches[patchId];
    if (!patch || patch.seed !== null) return false;
    const owned = saveState.garden.seeds[seedId] ?? 0;
    if (owned < 1) return false;

    const def = GARDEN_SEEDS[seedId];
    const nowMs = Date.now();
    saveState.garden.seeds[seedId] = owned - 1;
    if (seedId === 'carrot') {
      saveState.garden.plantedFirstCarrot = true;
    }
    saveState.garden.patches[patchId] = {
      id: patchId,
      seed: seedId,
      plantedAt: nowMs,
      watered: false,
    };
    burrowGarden.syncState(saveState.garden, nowMs);
    bunny.triggerActionAnim('garden');
    bunnyAudio.playCozyChime();
    const pPos = getPatchWorldPos(patchId);
    collectibles.spawnEffectBurst(
      pPos.x,
      getTerrainHeight(pPos.x, pPos.z) + 0.45,
      pPos.z,
      'clover',
      10,
    );

    const triggeredQuest =
      seedId === 'carrot' ? completeGardenQuest('garden_first_carrot', 1) : false;
    if (!triggeredQuest) {
      emitToast({
        kind: 'clover',
        title: `Planted ${def.shortName}!`,
        subtitle: `Ready in ${formatGardenTimer(def.growDurationSec)} · Water for +25% yield!`,
      });
    }
    persistProgress(true);
    pushHudSnapshot(false);
    return true;
  };

  const waterGardenPatch = (patchId: number): boolean => {
    if (patchId < 0 || patchId >= saveState.garden.unlockedPatches) return false;
    const patch = saveState.garden.patches[patchId];
    if (!patch || !patch.seed || patch.watered) return false;
    const nowMs = Date.now();
    const status = getPatchGrowthStatus(patch, nowMs);
    if (status.isReady) return false;

    patch.watered = true;
    burrowGarden.syncState(saveState.garden, nowMs);
    bunny.triggerActionAnim('garden');
    bunnyAudio.playSplash();
    const pPos = getPatchWorldPos(patchId);
    const py = getTerrainHeight(pPos.x, pPos.z);
    reactiveWorld.spawnWaterRipple(pPos.x, py + 0.24, pPos.z, 1.05);
    collectibles.spawnEffectBurst(pPos.x, py + 0.55, pPos.z, 'clover', 10);

    const def = GARDEN_SEEDS[patch.seed];
    emitToast({
      kind: 'info',
      title: `Watered ${def.shortName}!`,
      subtitle: `+25% harvest bonus · ${formatGardenTimer(status.remainingSec)} left`,
    });
    persistProgress(true);
    pushHudSnapshot(false);
    return true;
  };

  const harvestGardenPatch = (patchId: number): boolean => {
    if (patchId < 0 || patchId >= saveState.garden.unlockedPatches) return false;
    const patch = saveState.garden.patches[patchId];
    if (!patch || !patch.seed) return false;
    const nowMs = Date.now();
    const status = getPatchGrowthStatus(patch, nowMs);
    if (!status.isReady) return false;

    const seedId = patch.seed;
    const def = GARDEN_SEEDS[seedId];
    const yieldRange: Record<GardenSeedId, [number, number]> = {
      carrot: [3, 5],
      berry: [3, 3],
      clover: [1, 1],
      sunflower: [1, 1],
      golden_carrot: [1, 1],
    };
    const [minYield, maxYield] = yieldRange[seedId];
    const baseYield =
      minYield === maxYield
        ? minYield
        : minYield + Math.floor(Math.random() * (maxYield - minYield + 1));

    // Watering once gives +25% yield (for single-yield crops, +25% XP & 25% chance of bonus +1!)
    let qty = baseYield;
    let xpGain = def.xpReward;
    if (patch.watered) {
      if (baseYield >= 2) {
        qty = Math.max(baseYield + 1, Math.round(baseYield * 1.25));
      } else if (Math.random() < 0.25) {
        qty = baseYield + 1;
      }
      xpGain = Math.round(xpGain * 1.25);
    }

    // 10% Giant Harvest luck: 2x yield + 2x XP + big celebration toast!
    const isGiant = Math.random() < 0.1;
    if (isGiant) {
      qty *= 2;
      xpGain *= 2;
    }

    let rewardLabel = '';
    if (seedId === 'carrot') {
      saveState.carrots += qty;
      rewardLabel = `+${qty} Carrots`;
    } else if (seedId === 'berry') {
      saveState.berries += qty;
      rewardLabel = `+${qty} Wild ${qty === 1 ? 'Berry' : 'Berries'}`;
    } else if (seedId === 'clover') {
      saveState.clovers += qty;
      rewardLabel = `+${qty} Lucky ${qty === 1 ? 'Clover' : 'Clovers'}`;
    } else if (seedId === 'golden_carrot') {
      saveState.goldenCarrots += qty;
      rewardLabel = `+${qty} Golden ${qty === 1 ? 'Carrot' : 'Carrots'}`;
    } else {
      rewardLabel = `+${qty} Bright ${qty === 1 ? 'Sunflower' : 'Sunflowers'}`;
    }

    const prevGardenLvl = getGardenLevelInfo(saveState.garden.totalHarvests).level;
    saveState.garden.patches[patchId] = {
      id: patchId,
      seed: null,
      plantedAt: 0,
      watered: false,
    };
    saveState.garden.totalHarvests += 1;
    if (isGiant) {
      saveState.garden.giantHarvests += 1;
    }

    const cropTitle = `${isGiant ? 'Giant ' : ''}${def.shortName}`;
    const candidateRank = CROP_RARITY_RANK[seedId] + (isGiant ? 10 : 0);
    if (candidateRank > getBestCropRank(saveState.garden.bestCropLabel)) {
      saveState.garden.bestCropLabel = cropTitle;
    }

    const nextGardenInfo = getGardenLevelInfo(saveState.garden.totalHarvests);
    const gardenLeveledUp = nextGardenInfo.level > prevGardenLvl;

    const scorePts = Math.round(xpGain * 2.5);
    awardScore(scorePts);
    awardXp(xpGain, true);
    burrowGarden.syncState(saveState.garden, nowMs);

    bunny.triggerActionAnim('wish');
    const pPos = getPatchWorldPos(patchId);
    const py = getTerrainHeight(pPos.x, pPos.z);
    collectibles.spawnEffectBurst(
      pPos.x,
      py + 0.55,
      pPos.z,
      isGiant || seedId === 'golden_carrot' ? 'golden_carrot' : 'clover',
      isGiant ? 28 : 16,
    );

    if (isGiant) {
      bunnyAudio.playRescueChime();
    } else if (seedId === 'golden_carrot' || seedId === 'sunflower') {
      bunnyAudio.playGoldenCollect();
    } else {
      bunnyAudio.playCarrotCollect();
    }

    // Check Garden quests first (so rare Golden Carrot Seed rewards shine!)
    let specialToastFired = false;
    if (isGiant) {
      const qDone = completeGardenQuest('garden_giant_crop', 2);
      if (qDone) {
        specialToastFired = true;
      } else {
        emitToast({
          kind: 'rescue',
          title: `GIANT ${def.shortName.toUpperCase()}! ${rewardLabel}!`,
          subtitle: `2× Giant Harvest · +${xpGain} XP · +${scorePts} pts!`,
        });
        specialToastFired = true;
      }
    }
    if (saveState.garden.totalHarvests >= 10) {
      const q10 = completeGardenQuest('garden_harvest_10', 2);
      if (q10) specialToastFired = true;
    }

    if (!specialToastFired && gardenLeveledUp) {
      const unlockNote =
        nextGardenInfo.level === 2
          ? 'Wild Berry Seeds unlocked at Oliver’s Stall!'
          : nextGardenInfo.level === 3
            ? 'Sunflower Seeds unlocked at Oliver’s Stall!'
            : nextGardenInfo.level === 5
              ? 'Cozy Bunny Scarecrow now guards your garden!'
              : `${rewardLabel} · +${xpGain} XP`;
      emitToast({
        kind: 'level',
        title: `Garden Level ${nextGardenInfo.level}! (${nextGardenInfo.title})`,
        subtitle: unlockNote,
      });
      specialToastFired = true;
    }

    if (!specialToastFired) {
      emitToast({
        kind: seedId === 'golden_carrot' ? 'golden' : seedId === 'berry' ? 'berry' : 'carrot',
        title: `${rewardLabel} (+${xpGain} XP)`,
        subtitle: patch.watered ? `Watered +25% bonus · +${scorePts} pts` : `+${scorePts} pts`,
      });
    }

    persistProgress(true);
    pushHudSnapshot(false);
    return true;
  };

  const buyGardenSeed = (seedId: GardenSeedId, qty = 1): boolean => {
    const def = GARDEN_SEEDS[seedId];
    if (!def || def.costCarrots === null) return false;
    const count = Math.max(1, Math.min(20, Math.floor(qty)));
    const gardenLvl = getGardenLevelInfo(saveState.garden.totalHarvests).level;
    if (gardenLvl < def.unlockGardenLevel) return false;
    const totalCost = def.costCarrots * count;
    if (saveState.carrots < totalCost) return false;

    saveState.carrots -= totalCost;
    saveState.garden.seeds[seedId] = (saveState.garden.seeds[seedId] ?? 0) + count;
    bunnyAudio.playUnlock();
    emitToast({
      kind: 'clover',
      title: `Bought ${count}× ${def.name}!`,
      subtitle: `Head to Your Burrow Garden to plant`,
    });
    persistProgress(true);
    pushHudSnapshot(false);
    return true;
  };

  const unlockGardenPatches = (): boolean => {
    if (saveState.garden.unlockedPatches >= GARDEN_MAX_PATCHES) return false;
    if (saveState.carrots < GARDEN_PATCH_UNLOCK_COST) {
      bunnyAudio.playInteract();
      emitToast({
        kind: 'info',
        title: 'Need 150 Carrots',
        subtitle: `Collect ${GARDEN_PATCH_UNLOCK_COST - saveState.carrots} more carrots to unlock +3 patches!`,
      });
      return false;
    }

    saveState.carrots -= GARDEN_PATCH_UNLOCK_COST;
    saveState.garden.unlockedPatches = Math.min(
      GARDEN_MAX_PATCHES,
      saveState.garden.unlockedPatches + 3,
    );
    const nowMs = Date.now();
    burrowGarden.syncState(saveState.garden, nowMs);
    bunny.triggerActionAnim('wish');
    bunnyAudio.playRescueChime();
    collectibles.spawnEffectBurst(
      GARDEN_CENTER.x,
      getTerrainHeight(GARDEN_CENTER.x, GARDEN_CENTER.z) + 1.1,
      GARDEN_CENTER.z,
      'golden_carrot',
      22,
    );
    emitToast({
      kind: 'quest',
      title: `Garden Expanded! (${saveState.garden.unlockedPatches}/${GARDEN_MAX_PATCHES} Patches)`,
      subtitle: '+3 fresh soil beds unlocked beside Your Home Burrow!',
    });
    persistProgress(true);
    pushHudSnapshot(false);
    return true;
  };

  const interactWithGardenPatch = (patchId: number) => {
    if (patchId >= saveState.garden.unlockedPatches) {
      unlockGardenPatches();
      return;
    }
    const patch = saveState.garden.patches[patchId];
    if (!patch || !patch.seed) {
      bunnyAudio.playInteract();
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      if (callbacks.onOpenGardenPatch) {
        callbacks.onOpenGardenPatch(patchId);
      } else {
        callbacks.onShortcut('garden');
      }
      return;
    }
    const status = getPatchGrowthStatus(patch, Date.now());
    if (status.isReady) {
      harvestGardenPatch(patchId);
    } else if (!patch.watered) {
      waterGardenPatch(patchId);
    } else {
      bunnyAudio.playInteract();
      emitToast({
        kind: 'info',
        title: `${GARDEN_SEEDS[patch.seed].name} Growing`,
        subtitle: `Already watered (+25% bonus) · Ready in ${formatGardenTimer(status.remainingSec)}`,
      });
    }
  };

  const findNearbyQuest = (): CountrysideQuestDef | null => {
    if (currentInterior) {
      const q = QUESTS.find(
        (item) =>
          item.interiorId === currentInterior!.id &&
          !saveState.completedQuests.includes(item.id),
      );
      if (q) {
        const sx = q.stationX ?? currentInterior.interiorCenterX;
        const sz = q.stationZ ?? currentInterior.interiorCenterZ - 1.5;
        if (Math.hypot(playerPos.x - sx, playerPos.z - sz) <= 4.6) {
          return q;
        }
      }
      return null;
    }

    for (const q of QUESTS) {
      if (
        q.interiorId ||
        q.autoCompleteOnBabies ||
        q.autoCompleteOnCostumes ||
        GARDEN_QUEST_IDS.has(q.id) ||
        saveState.completedQuests.includes(q.id)
      ) {
        continue;
      }
      if (q.minRescuedBabies && saveState.rescuedBabies.length < q.minRescuedBabies) {
        continue;
      }
      if (Math.hypot(playerPos.x - q.targetX, playerPos.z - q.targetZ) <= 6.8) {
        return q;
      }
    }
    return null;
  };

  const completeQuest = (q: CountrysideQuestDef) => {
    if (!canAffordCost(q.cost)) {
      bunnyAudio.playInteract();
      emitToast({
        kind: 'info',
        title: q.actionLabel,
        subtitle: getMissingCostText(q.cost),
      });
      return;
    }

    spendCost(q.cost);
    saveState.completedQuests.push(q.id);
    if (saveState.trackedGoalId === q.id) {
      saveState.trackedGoalId = null;
    }
    worldEnv.setCompletedQuests(saveState.completedQuests);
    bunny.triggerActionAnim(q.animKind);

    if (q.id === 'hilltop_bell' || q.id === 'ridge_crystals') {
      bunnyAudio.playBell();
    } else {
      bunnyAudio.playQuestComplete();
    }
    collectibles.spawnEffectBurst(playerPos.x, playerPos.y, playerPos.z, 'golden_carrot', 18);
    awardScore(q.scoreReward);
    const leveledUp = awardXp(q.xpReward, true);
    emitToast({
      kind: 'quest',
      title: leveledUp ? `${q.title} · Level ${saveState.level}!` : `${q.title} Complete!`,
      subtitle: `${q.completionMessage} (+${q.xpReward} XP · +${q.scoreReward} pts)`,
    });
    persistProgress(true);
  };

  const buildDeliveryPropList = (cost: QuestCost): CollectibleType[] => {
    const out: CollectibleType[] = [];
    const pushSome = (kind: CollectibleType, count?: number) => {
      const n = Math.min(4, count ?? 0);
      for (let i = 0; i < n; i++) out.push(kind);
    };
    pushSome('golden_carrot', cost.goldenCarrots);
    pushSome('clover', cost.clovers);
    pushSome('berry', cost.berries);
    pushSome('mushroom', cost.mushrooms);
    pushSome('carrot', cost.carrots);
    return out.slice(0, 10);
  };

  const openOrderBoard = () => {
    bunnyAudio.playInteract();
    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock();
    }
    callbacks.onShortcut('orders');
  };

  const completeOrder = (order: CountrysideOrder): boolean => {
    if (!canAffordCost(order.cost)) {
      bunnyAudio.playInteract();
      emitToast({
        kind: 'info',
        title: order.title,
        subtitle: getMissingCostText(order.cost),
      });
      return false;
    }
    spendCost(order.cost);
    saveState.ordersCompleted += 1;
    saveState.activeOrder = createOrderForIndex(saveState.ordersCompleted);
    if (saveState.trackedGoalId === 'active_order') {
      saveState.trackedGoalId = null;
    }
    // Face the Order Board and toss the physical goods into the woven delivery basket!
    playerYaw = Math.atan2(ORDER_BOARD_POS.x - playerPos.x, ORDER_BOARD_POS.z - playerPos.z);
    bunny.triggerActionAnim('restock');
    bunnyAudio.playOrderDelivered();
    worldEnv.playOrderDeliveryExchange(playerPos, buildDeliveryPropList(order.cost));
    npcs.cheerForOrder(order.requester, ORDER_BOARD_POS.x, ORDER_BOARD_POS.z);
    collectibles.spawnEffectBurst(ORDER_BOARD_POS.x, playerPos.y + 0.7, ORDER_BOARD_POS.z, 'golden_carrot', 14);
    const patioMult = saveState.builtProjects.includes('bakery_patio') ? 1.25 : 1.0;
    if (saveState.builtProjects.includes('carrot_windmill')) saveState.carrots += 3;
    const xpEarned = Math.round(order.xpReward * patioMult);
    const scoreEarned = Math.round(order.scoreReward * patioMult);
    if (saveState.builtProjects.includes('butterfly_garden')) {
      if (saveState.ordersCompleted % 2 === 0) saveState.clovers += 1;
      else saveState.berries += 1;
    }
    awardScore(scoreEarned);
    const leveledUp = awardXp(xpEarned, true);
    emitToast({
      kind: 'quest',
      title: leveledUp
        ? `Order Delivered! · Level ${saveState.level}!`
        : `${order.title} Delivered!`,
      subtitle: `+${xpEarned} XP · +${scoreEarned} pts · Fresh slip pinned!`,
    });
    persistProgress(true);
    pushHudSnapshot(false);
    return true;
  };

  const deliverAllReadyOrders = (): { count: number; xp: number; score: number } => {
    const currentChoices = createOrderBoardChoices(saveState.ordersCompleted);
    const patioMult = saveState.builtProjects.includes('bakery_patio') ? 1.25 : 1.0;
    let count = 0;
    let totalXp = 0;
    let totalScore = 0;
    const deliveredProps: CollectibleType[] = [];
    let lastRequester = '';

    for (const order of currentChoices) {
      if (!canAffordCost(order.cost)) continue;
      spendCost(order.cost);
      saveState.ordersCompleted += 1;
      count += 1;
      if (saveState.builtProjects.includes('carrot_windmill')) saveState.carrots += 3;
      totalXp += Math.round(order.xpReward * patioMult);
      totalScore += Math.round(order.scoreReward * patioMult);
      if (saveState.builtProjects.includes('butterfly_garden')) {
        if (saveState.ordersCompleted % 2 === 0) saveState.clovers += 1;
        else saveState.berries += 1;
      }
      lastRequester = order.requester;
      for (const prop of buildDeliveryPropList(order.cost)) {
        if (deliveredProps.length < 14) deliveredProps.push(prop);
      }
    }

    if (count === 0) {
      bunnyAudio.playInteract();
      return { count: 0, xp: 0, score: 0 };
    }

    saveState.activeOrder = createOrderForIndex(saveState.ordersCompleted);
    if (saveState.trackedGoalId === 'active_order') {
      saveState.trackedGoalId = null;
    }

    playerYaw = Math.atan2(ORDER_BOARD_POS.x - playerPos.x, ORDER_BOARD_POS.z - playerPos.z);
    bunny.triggerActionAnim('restock');
    bunnyAudio.playOrderDelivered();
    worldEnv.playOrderDeliveryExchange(playerPos, deliveredProps);
    if (lastRequester) {
      npcs.cheerForOrder(lastRequester, ORDER_BOARD_POS.x, ORDER_BOARD_POS.z);
    }
    collectibles.spawnEffectBurst(
      ORDER_BOARD_POS.x,
      playerPos.y + 0.85,
      ORDER_BOARD_POS.z,
      'golden_carrot',
      22,
    );
    awardScore(totalScore);
    const leveledUp = awardXp(totalXp, true);
    emitToast({
      kind: 'quest',
      title: leveledUp
        ? `Delivered ${count} Orders! · Level ${saveState.level}!`
        : `Delivered ${count} ${count === 1 ? 'Order' : 'Orders'}!`,
      subtitle: `+${totalXp} XP · +${totalScore} pts · Fresh slips pinned!`,
    });
    persistProgress(true);
    pushHudSnapshot(false);
    return { count, xp: totalXp, score: totalScore };
  };

  const selectActiveOrder = (order: CountrysideOrder) => {
    saveState.activeOrder = { ...order, cost: { ...order.cost } };
    saveState.trackedGoalId = 'active_order';
    persistProgress(false);
    pushHudSnapshot(false);
  };

  const regrowCountryside = (): number => {
    const regrownIds = collectibles.regrowOutdoor();
    if (regrownIds.length > 0) {
      const regrownSet = new Set(regrownIds);
      saveState.collectedIds = saveState.collectedIds.filter((id) => !regrownSet.has(id));
    }
    bunny.triggerActionAnim('ring');
    worldEnv.triggerRegrowBellSwing();
    reactiveWorld.resetCrates();
    bunnyAudio.playBell();
    if (!currentInterior) {
      collectibles.spawnEffectBurst(playerPos.x, playerPos.y, playerPos.z, 'clover', 16);
    }
    emitToast({
      kind: 'quest',
      title: 'Springtime Bell Rung!',
      subtitle:
        regrownIds.length > 0
          ? `${regrownIds.length} carrots, berries, clovers & mushrooms regrew across the valley!`
          : 'The countryside is already bursting with fresh harvest!',
    });
    persistProgress(true);
    return regrownIds.length;
  };

  const startTrial = (course: TrialCourseDef) => {
    activeTrialRuntime = {
      course,
      timeLeft: course.timeLimitSec,
      elapsed: 0,
      collectedMask: 0,
      ringsCollected: 0,
    };
    worldEnv.setActiveTrial(course.id, 0);
    bunny.triggerActionAnim('wish');
    bunnyAudio.playInteract();
    emitToast({
      kind: 'trial',
      title: `${course.name} Started!`,
      subtitle: `Hop through all ${course.rings.length} golden rings in ${course.timeLimitSec}s!`,
    });
  };

  // ---- Fishing helpers ----
  const fishingSave = () => (saveState.fishing = normalizeFishing(saveState.fishing));
  const grantFirstRod = () => {
    const f = fishingSave();
    if (f.hasRod) return;
    f.hasRod = true;
    if (!f.rods.includes('twig')) f.rods.push('twig');
    f.rod = 'twig';
    emitToast({ kind: 'quest', title: 'Oliver gave you a Twig Rod!', subtitle: 'New quest: Catch your first fish. Find a dock or fishing sign.' });
    persistProgress(true);
  };
  const openFishing = (target: string) => {
    bunnyAudio.playInteract();
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
    callbacks.onOpenFishing?.(target);
  };
  const nearbyDigMap = () => {
    const f = saveState.fishing;
    if (!f || currentInterior) return null;
    return f.maps.find((m) => Math.hypot(playerPos.x - m.x, playerPos.z - m.z) <= 2.6) ?? null;
  };
  /**
   * Fish in any waterway: from a bank (water within a short cast) or from a boat out on
   * open water. Where you are picks the fishing ground.
   */
  const waterFishingSpot = (): { id: 'pond' | 'brook' | 'falls' | 'grotto'; label: string } | null => {
    if (currentInterior) return null;
    let wx = NaN, wz = NaN;
    if (ridingBoat && boats.riding) {
      wx = boats.riding.x; wz = boats.riding.z;
    } else if (!isSwimming) {
      let best = Infinity;
      for (const r of [1.2, 2.2, 3.2]) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const x = playerPos.x + Math.sin(a) * r, z = playerPos.z + Math.cos(a) * r;
          const w = waterHere(x, z);
          if (w && w.depth > 0.35 && r < best) { best = r; wx = x; wz = z; }
        }
        if (best < Infinity) break;
      }
    }
    if (!Number.isFinite(wx)) return null;
    const hit = riverAt(wx, wz);
    if (getPondOffset(wx, wz) < -0.05 || (hit && hit.index < 0)) return { id: 'pond', label: 'Fish Dragonfly Pond' };
    if (!hit) return null;
    if (hit.sample.feature === 'tunnel') return { id: 'grotto', label: 'Fish the Glowcap Tunnel' };
    const nearFalls = [RIVER[FALLS_INDEX + 1], RIVER[DROP_INDEX]].some((r) => Math.hypot(r.x - wx, r.z - wz) < 28);
    if (nearFalls || hit.sample.feature === 'rapids') return { id: 'falls', label: 'Fish the falls & rapids' };
    return { id: 'brook', label: 'Fish the Bramble River' };
  };

  /** Returns true if the interaction was a fishing one. */
  const tryFishingInteract = (): boolean => {
    if (currentInterior) return false;
    const map = nearbyDigMap();
    if (map) { openFishing(`dig:${map.id}`); return true; }
    const place = nearestFishingPlace(playerPos.x, playerPos.z);
    if (!place) {
      const water = lastPromptKind === 'fishing' ? waterFishingSpot() : null;
      if (!water) return false;
      if (!fishingSave().hasRod) { emitToast({ kind: 'info', title: 'You need a fishing rod', subtitle: "Oliver at the market stall has a free one for you!" }); return true; }
      openFishing(water.id);
      return true;
    }
    if (place.id === 'ice_sign') { emitToast({ kind: 'info', title: 'Ice fishing coming soon', subtitle: 'Pebble Peak is still frozen solid. Check back later!' }); return true; }
    if (!fishingSave().hasRod) { emitToast({ kind: 'info', title: 'You need a fishing rod', subtitle: "Oliver at the market stall has a free one for you!" }); return true; }
    openFishing(place.id);
    return true;
  };
  let grubTimer = 30;

  const talkToNpcDef = (def: NpcDef) => {
    if (saveState.fishing?.letter?.to === def.id) {
      saveState.fishing.letter = null;
      saveState.fishing.lettersDelivered += 1;
      saveState.carrots += 15;
      awardXp(30, true);
      emitToast({ kind: 'quest', title: `Delivered the soggy letter to ${def.name}!`, subtitle: '“Oh my! I thought this was lost forever.” +15 carrots' });
      persistProgress(true);
    }
    const isFirstMeeting = !saveState.befriendedNpcs.includes(def.id);
    activeChatNpcId = def.id;
    npcs.triggerTalk(def.id);
    bunny.triggerActionAnim('wish');
    if (squeakTimer <= 0.05) {
      squeakTimer = 0.45;
    }

    if (saveState.trackedGoalId === `npc_${def.id}`) {
      saveState.trackedGoalId = null;
    }

    if (isFirstMeeting) {
      saveState.befriendedNpcs.push(def.id);
      grantCostReward(def.gift);
      awardScore(75);
      const leveledUp = awardXp(25, true);
      bunnyAudio.playQuestComplete();
      if (!currentInterior) {
        collectibles.spawnEffectBurst(playerPos.x, playerPos.y, playerPos.z, 'clover', 14);
      }
      emitToast({
        kind: 'quest',
        title: leveledUp
          ? `Befriended ${def.name}! · Level ${saveState.level}!`
          : `New Neighbor: ${def.name}!`,
        subtitle: `${def.giftLabel} · +25 XP · +75 pts`,
      });
      callbacks.onNpcChat?.({
        npcId: def.id,
        name: def.name,
        role: def.role,
        appearance: def.appearance,
        message: def.greetings[0] ?? 'Hello neighbor!',
        giftNote: `${def.giftLabel} (+25 XP · +75 pts)`,
        isFirstMeeting: true,
      });
      persistProgress(true);
    } else {
      const idx = npcChatIndex[def.id] ?? 0;
      const line =
        def.friendLines[idx % Math.max(1, def.friendLines.length)] ??
        def.greetings[0] ??
        'Lovely day in Bunnyburrow!';
      npcChatIndex[def.id] = idx + 1;
      bunnyAudio.playInteract();
      callbacks.onNpcChat?.({
        npcId: def.id,
        name: def.name,
        role: def.role,
        appearance: def.appearance,
        message: line,
        isFirstMeeting: false,
      });
    }
    pushHudSnapshot(false);
  };

  const rescueBabyBunny = (def: BabyBunnyDef) => {
    if (saveState.rescuedBabies.includes(def.id)) return;
    const rescued = babyBunnies.rescueBaby(def.id, playerPos);
    if (!rescued) return;

    saveState.rescuedBabies.push(def.id);
    const totalRescued = saveState.rescuedBabies.length;

    bunny.triggerActionAnim('wish');
    bunnyAudio.playBabyRescue();
    collectibles.spawnEffectBurst(playerPos.x, playerPos.y, playerPos.z, 'golden_carrot', 14);
    awardScore(80);
    const leveledUp = awardXp(40, true);

    emitToast({
      kind: 'rescue',
      title: `Rescued ${def.name}! ${totalRescued} / ${BABY_BUNNIES.length}`,
      subtitle: `${def.personality} · +40 XP${leveledUp ? ` · Level ${saveState.level}!` : ''}`,
    });

    // Quest: "Find 3 Lost Baby Bunnies" auto-completes at 3 rescues
    const find3Quest = QUESTS.find((q) => q.id === 'find_3_babies');
    if (
      find3Quest &&
      totalRescued >= (find3Quest.autoCompleteOnBabies ?? 3) &&
      !saveState.completedQuests.includes(find3Quest.id)
    ) {
      saveState.completedQuests.push(find3Quest.id);
      if (saveState.trackedGoalId === find3Quest.id) {
        saveState.trackedGoalId = null;
      }
      awardScore(find3Quest.scoreReward);
      awardXp(find3Quest.xpReward, true);
      emitToast({
        kind: 'quest',
        title: `${find3Quest.title} Complete!`,
        subtitle: `+${find3Quest.xpReward} XP · +${find3Quest.scoreReward} pts`,
      });
    }

    // Milestone Rewards: 6 (Scarf), 12 (Hat), 18 (Hazel's Cake Quest), 24 (Golden Carrot + Burrow Guardian)
    if (totalRescued === 6) {
      emitToast({
        kind: 'level',
        title: 'Milestone Unlocked: Sunbeam Ribbon Scarf!',
        subtitle: '6 / 24 babies rescued · Equip it in Customize Bunny!',
      });
    } else if (totalRescued === 12) {
      emitToast({
        kind: 'level',
        title: 'Milestone Unlocked: Acorn Explorer Cap!',
        subtitle: '12 / 24 babies rescued · Equip your new hat in Customize Bunny!',
      });
    } else if (totalRescued === 18) {
      emitToast({
        kind: 'quest',
        title: "Milestone Quest Unlocked: Hazel's Celebration Cake!",
        subtitle: '18 / 24 rescued · Visit Cloverfield Square with 5 Carrots & 4 Berries!',
      });
    } else if (totalRescued === BABY_BUNNIES.length) {
      saveState.goldenCarrots += 1;
      awardScore(500);
      awardXp(150, true);
      bunnyAudio.playLevelUp();
      emitToast({
        kind: 'level',
        title: 'Title Earned: Burrow Guardian!',
        subtitle: 'All 24 babies rescued! +1 Golden Carrot · +150 XP · +500 pts',
      });
    }

    persistProgress(true);
    pushHudSnapshot(false);
  };

  const talkToVillageBaby = (def: BabyBunnyDef) => {
    activeChatNpcId = `baby_${def.id}`;
    babyBunnies.triggerVillageCelebrate(def.id);
    bunny.triggerActionAnim('wish');
    bunnyAudio.playSqueak();
    callbacks.onNpcChat?.({
      npcId: `baby_${def.id}`,
      name: def.name,
      role: 'Rescued Baby Bunny',
      appearance: {
        furColor: def.furColor,
        earStyle: 'perky',
        scarfColor: def.scarfColor,
        hatStyle: 'none',
        packStyle: 'none',
        eyeColor: 'espresso',
      },
      message: def.thankYouLine,
      isFirstMeeting: false,
      isBaby: true,
      personality: def.personality,
    });
    pushHudSnapshot(false);
  };

  const handlePopCostumeBubble = (def: CostumeBubbleDef) => {
    if (saveState.unlockedCostumes.includes(def.id)) return;
    saveState.unlockedCostumes.push(def.id);
    const totalUnlocked = saveState.unlockedCostumes.length;

    bunny.triggerActionAnim('wish');
    bunnyAudio.playCostumePop();
    awardScore(120);
    awardXp(50, true);

    callbacks.onCostumeUnlock?.(getCostumeUnlockEvent(def, totalUnlocked));

    // Auto-complete "Find 3 Costume Bubbles" quest at 3 bubbles
    const find3Costumes = QUESTS.find((q) => q.id === 'find_3_costumes');
    if (
      find3Costumes &&
      totalUnlocked >= (find3Costumes.autoCompleteOnCostumes ?? 3) &&
      !saveState.completedQuests.includes(find3Costumes.id)
    ) {
      saveState.completedQuests.push(find3Costumes.id);
      if (saveState.trackedGoalId === find3Costumes.id) {
        saveState.trackedGoalId = null;
      }
      awardScore(find3Costumes.scoreReward);
      awardXp(find3Costumes.xpReward, true);
      emitToast({
        kind: 'quest',
        title: `${find3Costumes.title} Complete!`,
        subtitle: `+${find3Costumes.xpReward} XP · +${find3Costumes.scoreReward} pts`,
      });
    }

    persistProgress(true);
    pushHudSnapshot(false);
  };

  const findNearbyInteriorActivity = (): InteriorActivityDef | null => {
    if (!currentInterior) return null;
    let best: InteriorActivityDef | null = null;
    let bestDist = 2.65;
    for (const act of INTERIOR_ACTIVITIES) {
      if (act.interiorId !== currentInterior.id) continue;
      const wx = currentInterior.interiorCenterX + act.localX;
      const wz = currentInterior.interiorCenterZ + act.localZ;
      const d = Math.hypot(playerPos.x - wx, playerPos.z - wz);
      if (d < bestDist) {
        bestDist = d;
        best = act;
      }
    }
    return best;
  };

  const activateInteriorActivity = (act: InteriorActivityDef) => {
    if (!currentInterior) return;
    if (act.kind === 'customize') {
      bunnyAudio.playInteract();
      if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
      callbacks.onShortcut('customize');
      return;
    }
    if (act.kind === 'map') {
      bunnyAudio.playInteract();
      if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
      callbacks.onShortcut('map');
      return;
    }

    const rem = activityCooldowns.get(act.id) ?? 0;
    if (rem > 0) {
      bunnyAudio.playInteract();
      emitToast({
        kind: 'info',
        title: act.label,
        subtitle: `Ready again in ${Math.ceil(rem)}s!`,
      });
      return;
    }
    if (act.cooldownSec > 0) {
      activityCooldowns.set(act.id, act.cooldownSec);
    }

    if (act.kind === 'nap') {
      bunny.triggerActionAnim('wish');
      bunnyAudio.playCozyChime();
      const napSec = saveState.builtProjects.includes('burrow_makeover') ? 36 : 18;
      speedBuffTimer = Math.max(speedBuffTimer, napSec);
      awardScore(35);
      awardXp(15, true);
      emitToast({
        kind: 'quest',
        title: 'Refreshed from a Cozy Nap!',
        subtitle: `Rested Pep speed boost (${napSec}s) · +15 XP · +35 pts`,
      });
    } else if (act.kind === 'tea') {
      bunny.triggerActionAnim('feast');
      bunnyAudio.playCozyChime();
      awardScore(25);
      awardXp(10, true);
      emitToast({
        kind: 'info',
        title: 'Warm Carrot Tea Sipped!',
        subtitle: 'Cozy and toasty! +10 XP · +25 pts',
      });
    } else if (act.kind === 'bake_scone') {
      bunny.triggerActionAnim('bake');
      bunnyAudio.playCozyChime();
      saveState.carrots += 1;
      awardScore(45);
      awardXp(20, true);
      emitToast({
        kind: 'quest',
        title: 'Fresh Carrot Scone Baked!',
        subtitle: '+1 Crisp Carrot · +20 XP · +45 pts',
      });
    } else if (act.kind === 'sample_pastry' || act.kind === 'taste_jam') {
      bunny.triggerActionAnim('feast');
      bunnyAudio.playCozyChime();
      speedBuffTimer = Math.max(speedBuffTimer, 15);
      awardScore(30);
      awardXp(14, true);
      emitToast({
        kind: 'quest',
        title: act.kind === 'sample_pastry' ? 'Sweet Pastry Sugar Pep!' : 'Cinnamon Jam Boost!',
        subtitle: 'Extra hop speed (15s) · +14 XP · +30 pts',
      });
    } else if (act.kind === 'water_sprouts') {
      bunny.triggerActionAnim('garden');
      bunnyAudio.playCloverCollect();
      saveState.clovers += 1;
      awardScore(50);
      awardXp(20, true);
      emitToast({
        kind: 'quest',
        title: 'Sprouts Bloomed!',
        subtitle: '+1 Lucky Clover · +20 XP · +50 pts',
      });
    } else if (act.kind === 'smell_flowers') {
      bunny.triggerActionAnim('garden');
      bunnyAudio.playCozyChime();
      awardScore(25);
      awardXp(12, true);
      emitToast({
        kind: 'info',
        title: 'Sweet Blossom Aroma!',
        subtitle: 'Poppy’s garden flowers smell wonderful · +12 XP',
      });
    } else if (act.kind === 'explorer_chest') {
      bunny.triggerActionAnim('restock');
      bunnyAudio.playBerryCollect();
      saveState.berries += 2;
      saveState.mushrooms += 1;
      awardScore(60);
      awardXp(25, true);
      emitToast({
        kind: 'quest',
        title: 'Trail Supplies Restocked!',
        subtitle: '+2 Wild Berries · +1 Forest Mushroom · +25 XP',
      });
    } else if (act.kind === 'grind_flour') {
      bunny.triggerActionAnim('mill');
      interiors.triggerSpinBoost(currentInterior.id);
      bunnyAudio.playCozyChime();
      awardScore(55);
      awardXp(20, true);
      emitToast({
        kind: 'quest',
        title: 'Golden Flour Ground!',
        subtitle: 'The millstone hums briskly · +20 XP · +55 pts',
      });
    } else if (act.kind === 'stargaze') {
      bunny.triggerActionAnim('stargaze');
      bunnyAudio.playCrystalChime();
      const line = STARGAZE_LINES[stargazeIdx % STARGAZE_LINES.length];
      stargazeIdx += 1;
      awardScore(45);
      awardXp(22, true);
      emitToast({
        kind: 'discovery',
        title: 'Starlight Telescope View',
        subtitle: `${line} (+22 XP)`,
      });
    } else if (act.kind === 'spin_orrery') {
      bunny.triggerActionAnim('stargaze');
      interiors.triggerSpinBoost(currentInterior.id);
      bunnyAudio.playCrystalChime();
      awardScore(35);
      awardXp(15, true);
      emitToast({
        kind: 'quest',
        title: 'Golden Orrery Spun!',
        subtitle: 'Tiny golden planets whirl in harmony · +15 XP',
      });
    }
    persistProgress(false);
    pushHudSnapshot(false);
  };

  const activateCrystalArchChime = () => {
    worldEnv.triggerCrystalArchChime();
    bunny.triggerActionAnim('ring');
    bunnyAudio.playCrystalChime();
    collectibles.spawnEffectBurst(
      RIDGE_CRYSTAL_ARCH_POS.x,
      getTerrainHeight(RIDGE_CRYSTAL_ARCH_POS.x, RIDGE_CRYSTAL_ARCH_POS.z) + 2.4,
      RIDGE_CRYSTAL_ARCH_POS.z,
      'golden_carrot',
      18,
    );
    if (crystalArchCooldown <= 0) {
      crystalArchCooldown = 12;
      speedBuffTimer = Math.max(speedBuffTimer, 16);
      awardScore(40);
      awardXp(15, true);
      emitToast({
        kind: 'discovery',
        title: 'Starlight Crystal Arch Chimed!',
        subtitle: 'Starlight Speed Boost (16s) · +15 XP · +40 pts',
      });
      persistProgress(false);
    } else {
      emitToast({
        kind: 'info',
        title: 'Starlight Crystal Arch',
        subtitle: 'A shimmering harmonic note rings across the ridge!',
      });
    }
    pushHudSnapshot(false);
  };

  const boardBoat = (b: NonNullable<ReturnType<typeof boats.nearestParked>>) => {
    const boating = (saveState.boating ??= { unlocked: ['leaf', 'walnut', 'lily', 'canoe'], favorite: null, rides: 0, bigAirs: 0 });
    if (b.kind === 'speedboat' && !boating.unlocked.includes('speedboat')) {
      if (saveState.level >= SPEEDBOAT_LEVEL) {
        boating.unlocked.push('speedboat');
        emitToast({ kind: 'quest', title: 'Carrot Speedboat unlocked!', subtitle: `You reached level ${SPEEDBOAT_LEVEL}. Hold Shift (or tap Boost) for a burst of speed.` });
      } else if (saveState.carrots >= SPEEDBOAT_CARROTS) {
        saveState.carrots -= SPEEDBOAT_CARROTS;
        boating.unlocked.push('speedboat');
        emitToast({ kind: 'carrot', title: 'Carrot Speedboat unlocked!', subtitle: `-${SPEEDBOAT_CARROTS} carrots. Vroom! Hold Shift (or tap Boost).` });
      } else {
        emitToast({ kind: 'info', title: 'Carrot Speedboat is locked', subtitle: `Reach level ${SPEEDBOAT_LEVEL}, or bring ${SPEEDBOAT_CARROTS} carrots.` });
        return;
      }
    }
    boats.board(b);
    ridingBoat = true;
    boatBumpedThisRun = false;
    jumpBufferTimer = 0;
    verticalVel = 0;
    boating.favorite = b.kind;
    boating.rides += 1;
    if (boating.rides === 1) {
      awardXp(40);
      emitToast({ kind: 'quest', title: 'Your first boat ride!', subtitle: 'Steer with WASD or the joystick · Shift / Boost to go fast · E to hop out · +40 XP' });
    } else {
      emitToast({ kind: 'info', title: `Hopped into the ${BOAT_TYPES[b.kind].name}`, subtitle: 'Steer to a bank or dock, then press E to hop out.' });
    }
    bunnyAudio.playInteract();
    persistProgress(true);
  };

  const hopOutOfBoat = (): boolean => {
    const b = boats.riding;
    if (!b) return false;
    const spot = boats.hopOutSpot(b);
    if (!spot) {
      emitToast({ kind: 'info', title: 'Too far from shore', subtitle: 'Steer next to a bank or dock to hop out.' });
      return false;
    }
    boats.leave();
    ridingBoat = false;
    playerPos.set(spot.x, getWalkableHeight(spot.x, spot.z) + 0.05, spot.z);
    verticalVel = 4;
    isGrounded = false;
    bunnyAudio.playHop(true);
    persistProgress(true);
    return true;
  };

  const handleInteract = () => {
    if (ridingBoat) {
      if (lastPromptKind === 'fishing' && tryFishingInteract()) return;
      hopOutOfBoat();
      return;
    }
    if (!currentInterior && lastPromptKind === 'apples' && harvestApples()) return;
    if (!currentInterior && lastPromptKind === 'boat') {
      const parked = boats.nearestParked(playerPos.x, playerPos.z, 3.4);
      if (parked) {
        boardBoat(parked);
        return;
      }
    }
    if (!currentInterior) {
      const nearbyBubble = costumeBubbles.getNearestUncollected(
        playerPos.x,
        playerPos.y,
        playerPos.z,
        3.1,
      );
      if (nearbyBubble) {
        const popped = costumeBubbles.popBubbleById(nearbyBubble.id);
        if (popped) handlePopCostumeBubble(popped);
        return;
      }

      const nearbyLostBaby = babyBunnies.findNearbyLostBaby(playerPos, 3.25);
      if (nearbyLostBaby) {
        rescueBabyBunny(nearbyLostBaby.def);
        return;
      }
    }

    const quest = findNearbyQuest();
    if (quest) {
      completeQuest(quest);
      return;
    }

    if (currentInterior) {
      const indoorAct = findNearbyInteriorActivity();
      if (indoorAct) {
        activateInteriorActivity(indoorAct);
        return;
      }
      const distExit = Math.hypot(
        playerPos.x - currentInterior.exitDoorX,
        playerPos.z - currentInterior.exitDoorZ,
      );
      if (distExit <= 2.4) {
        startExitHouse();
      }
      return;
    }

    if (worldEvents.isNearMerchantWagon(playerPos, 5.2)) {
      bunnyAudio.playInteract();
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      callbacks.onShortcut('merchant');
      return;
    }

    if (
      Math.hypot(playerPos.x - PROJECTS_STAND_POS.x, playerPos.z - PROJECTS_STAND_POS.z) <= 3.6
    ) {
      bunnyAudio.playInteract();
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      callbacks.onShortcut('projects');
      return;
    }

    if (
      saveState.builtProjects.includes('wishing_fountain') &&
      Math.hypot(playerPos.x - 0, playerPos.z - -7) <= 3.7
    ) {
      bunny.triggerActionAnim('wish');
      if (wishingWellCooldown <= 0) {
        wishingWellCooldown = 35;
        speedBuffTimer = Math.max(speedBuffTimer, 30);
        bunnyAudio.playCrystalChime();
        collectibles.spawnEffectBurst(0, getTerrainHeight(0, -7) + 1.6, -7, 'golden_carrot', 18);
        awardScore(90);
        awardXp(45, true);
        emitToast({
          kind: 'golden',
          title: 'Starlight Wish Granted!',
          subtitle: '+45 XP · +90 pts · 30s Golden Sprint Boost!',
        });
        persistProgress(false);
      } else {
        bunnyAudio.playCozyChime();
        emitToast({
          kind: 'info',
          title: 'Starlight Wishing Well',
          subtitle: `The waters sparkle softly! Next wish ready in ${Math.ceil(wishingWellCooldown)}s.`,
        });
      }
      pushHudSnapshot(false);
      return;
    }

    if (tryFishingInteract()) return;

    if (!currentInterior && Math.hypot(playerPos.x - FURNITURE_SHOP_FRONT.x, playerPos.z - FURNITURE_SHOP_FRONT.z) <= 2.6) {
      bunnyAudio.playInteract();
      if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
      callbacks.onShortcut('furniture_shop');
      return;
    }

    if (
      Math.hypot(playerPos.x - BRIGADE_POST_POS.x, playerPos.z - BRIGADE_POST_POS.z) <= 3.4
    ) {
      bunnyAudio.playInteract();
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      callbacks.onShortcut('brigade');
      return;
    }

    if (Math.hypot(playerPos.x - ORDER_BOARD_POS.x, playerPos.z - ORDER_BOARD_POS.z) <= 3.85) {
      openOrderBoard();
      return;
    }

    const nearbyGardenPatch = burrowGarden.getNearestPatch(playerPos.x, playerPos.z, 1.85);
    if (nearbyGardenPatch) {
      interactWithGardenPatch(nearbyGardenPatch.patchId);
      return;
    }

    if (Math.hypot(playerPos.x - SEED_STALL_POS.x, playerPos.z - SEED_STALL_POS.z) <= 3.6) {
      bunnyAudio.playInteract();
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      grantFirstRod();
      callbacks.onShortcut('seed_shop');
      return;
    }

    if (Math.hypot(playerPos.x - REGROW_BELL_POS.x, playerPos.z - REGROW_BELL_POS.z) <= 3.6) {
      regrowCountryside();
      return;
    }

    if (
      Math.hypot(
        playerPos.x - RIDGE_CRYSTAL_ARCH_POS.x,
        playerPos.z - RIDGE_CRYSTAL_ARCH_POS.z,
      ) <= 4.4
    ) {
      activateCrystalArchChime();
      return;
    }

    for (const course of TRIAL_COURSES) {
      if (Math.hypot(playerPos.x - course.startX, playerPos.z - course.startZ) <= 3.4) {
        startTrial(course);
        return;
      }
    }

    // Prioritize Villager NPCs (like Hazel) & Doors BEFORE Village Babies so babies never hijack talks!
    const nearbyNpc = npcs.findNearbyNpc(playerPos, 3.45, playerYaw);
    if (nearbyNpc) {
      talkToNpcDef(nearbyNpc.def);
      return;
    }

    for (const door of HOUSE_DOORS) {
      if (Math.hypot(playerPos.x - door.outsideX, playerPos.z - door.outsideZ) <= 2.8) {
        startEnterHouse(door);
        return;
      }
    }

    const nearbyVillageBaby = babyBunnies.findNearbyVillageBaby(playerPos, 2.55, playerYaw);
    if (nearbyVillageBaby) {
      talkToVillageBaby(nearbyVillageBaby.def);
      return;
    }
  };

  // ---------------------------------------------------------------------------
  // 6. Input & Resize Listeners
  // ---------------------------------------------------------------------------
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    if (e.code === 'Escape') {
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      callbacks.onShortcut('pause');
      return;
    }
    if (e.code === 'KeyM') {
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      callbacks.onShortcut('map');
      return;
    }
    if (e.code === 'KeyC') {
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      callbacks.onShortcut('customize');
      return;
    }
    if (e.code === 'KeyB' || e.code === 'KeyI') {
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      callbacks.onShortcut('backpack');
      return;
    }
    if (e.code === 'KeyJ') {
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      callbacks.onShortcut('journal');
      return;
    }
    if (e.code === 'KeyL') {
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      callbacks.onShortcut('board');
      return;
    }
    if (paused) return;

    keys.add(e.code);
    if (e.code === 'Space') {
      e.preventDefault();
      if (!ridingBoat) jumpBufferTimer = 0.14;
    } else if (e.code === 'KeyF') {
      triggerSqueak();
    } else if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      handleInteract();
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  interface WorldClickTarget {
    label: string;
    playerDist: number;
    maxClickReach: number;
    rayDist: number;
    priority: number;
    onActivate: () => void;
  }

  const pickWorldInteractableAt = (clientX: number, clientY: number): WorldClickTarget | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    clickNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    clickNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    clickRaycaster.setFromCamera(clickNdc, camera);

    let best: WorldClickTarget | null = null;
    const consider = (
      wx: number,
      wy: number,
      wz: number,
      hitRadius: number,
      maxClickReach: number,
      label: string,
      onActivate: () => void,
      priority = 2,
    ) => {
      clickTargetPos.set(wx, wy, wz);
      const camToPtDist = clickTargetPos.distanceTo(clickRaycaster.ray.origin);
      if (camToPtDist > 34) return;
      clickRaycaster.ray.closestPointToPoint(clickTargetPos, clickClosestPt);
      const dot =
        (clickClosestPt.x - clickRaycaster.ray.origin.x) * clickRaycaster.ray.direction.x +
        (clickClosestPt.y - clickRaycaster.ray.origin.y) * clickRaycaster.ray.direction.y +
        (clickClosestPt.z - clickRaycaster.ray.origin.z) * clickRaycaster.ray.direction.z;
      if (dot <= 0) return;
      if (clickClosestPt.distanceTo(clickTargetPos) > hitRadius) return;
      const pDist = Math.hypot(playerPos.x - wx, playerPos.z - wz);
      if (
        !best ||
        priority > best.priority ||
        (priority === best.priority && camToPtDist < best.rayDist)
      ) {
        best = { label, playerDist: pDist, maxClickReach, rayDist: camToPtDist, priority, onActivate };
      }
    };

    if (currentInterior) {
      for (const q of QUESTS) {
        if (q.interiorId !== currentInterior.id) continue;
        if (saveState.completedQuests.includes(q.id)) continue;
        if ((q.minRescuedBabies ?? 0) > saveState.rescuedBabies.length) continue;
        const sx = q.stationX ?? q.targetX;
        const sz = q.stationZ ?? q.targetZ;
        consider(sx, 1.0, sz, 1.9, 5.6, q.stationName, () => completeQuest(q), 3);
      }
      for (const act of INTERIOR_ACTIVITIES) {
        if (act.interiorId !== currentInterior.id) continue;
        const wx = currentInterior.interiorCenterX + act.localX;
        const wz = currentInterior.interiorCenterZ + act.localZ;
        consider(wx, 1.0, wz, 1.45, 5.2, act.label, () => activateInteriorActivity(act), 2);
      }
      consider(
        currentInterior.exitDoorX,
        1.25,
        currentInterior.exitDoorZ,
        1.95,
        5.2,
        'Exit Door',
        () => startExitHouse(),
        2,
      );
      return best;
    }

    // 0. Glowing Hidden Costume Prize Bubbles
    for (const def of COSTUME_BUBBLES) {
      if (saveState.unlockedCostumes.includes(def.id)) continue;
      const baseH = def.useTerrainBase
        ? getTerrainHeight(def.x, def.z)
        : getWalkableHeight(def.x, def.z);
      consider(
        def.x,
        baseH + def.yOffset,
        def.z,
        1.35,
        5.2,
        'Prize Bubble',
        () => {
          const popped = costumeBubbles.popBubbleById(def.id);
          if (popped) handlePopCostumeBubble(popped);
        },
        3,
      );
    }

    // 1. All 24 Baby Bunnies (Lost babies get top priority; village babies yield to villagers & Order Board)
    for (const def of BABY_BUNNIES) {
      const pos = babyBunnies.getBabyPosition(def.id);
      if (!pos) continue;
      const rescued = saveState.rescuedBabies.includes(def.id);
      const wy =
        getWalkableHeight(pos.x, pos.z) + (rescued ? 0 : (def.yOffset ?? 0)) + 0.55;
      consider(
        pos.x,
        wy,
        pos.z,
        rescued ? 0.92 : 1.25,
        rescued ? 4.8 : 5.6,
        def.name,
        rescued ? () => talkToVillageBaby(def) : () => rescueBabyBunny(def),
        rescued ? 1 : 3,
      );
    }

    // 2. Villager NPCs
    for (const npc of NPCS) {
      const pos = npcs.getNpcPosition(npc.id);
      if (!pos) continue;
      const wy = getWalkableHeight(pos.x, pos.z) + 0.85;
      consider(pos.x, wy, pos.z, 1.45, 5.8, npc.name, () => talkToNpcDef(npc), 2);
    }

    // 3. Outdoor Quest Stations
    for (const q of QUESTS) {
      if (
        q.interiorId ||
        q.autoCompleteOnBabies ||
        q.autoCompleteOnCostumes ||
        GARDEN_QUEST_IDS.has(q.id)
      ) {
        continue;
      }
      if (saveState.completedQuests.includes(q.id)) continue;
      if ((q.minRescuedBabies ?? 0) > saveState.rescuedBabies.length) continue;
      const wy = getWalkableHeight(q.targetX, q.targetZ) + 1.1;
      consider(q.targetX, wy, q.targetZ, 1.95, 5.8, q.stationName, () => completeQuest(q), 2);
    }

    // 3b. Your Burrow Garden soil patches & Oliver's Seed Stall
    for (let pid = 0; pid < GARDEN_MAX_PATCHES; pid++) {
      const pPos = getPatchWorldPos(pid);
      const wy = getTerrainHeight(pPos.x, pPos.z) + 0.45;
      consider(
        pPos.x,
        wy,
        pPos.z,
        1.05,
        5.4,
        pid < saveState.garden.unlockedPatches ? `Garden Patch #${pid + 1}` : 'Unlock +3 Patches',
        () => interactWithGardenPatch(pid),
        3,
      );
    }

    consider(
      SEED_STALL_POS.x,
      getWalkableHeight(SEED_STALL_POS.x, SEED_STALL_POS.z) + 1.35,
      SEED_STALL_POS.z,
      1.95,
      5.8,
      "Oliver's Seed Shop",
      () => {
        bunnyAudio.playInteract();
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock();
        }
        grantFirstRod();
        callbacks.onShortcut('seed_shop');
      },
      2,
    );

    // Burrow & Bough furniture shop (Maple's counter)
    consider(
      FURNITURE_SHOP_FRONT.x,
      getWalkableHeight(FURNITURE_SHOP_FRONT.x, FURNITURE_SHOP_FRONT.z) + 1.25,
      FURNITURE_SHOP_FRONT.z,
      1.9,
      5.4,
      'Burrow & Bough',
      () => {
        bunnyAudio.playInteract();
        if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
        callbacks.onShortcut('furniture_shop');
      },
      2,
    );

    // 4. Bunny Brigade Post, Village Order Board, & Regrowth Bell
    consider(
      BRIGADE_POST_POS.x,
      getWalkableHeight(BRIGADE_POST_POS.x, BRIGADE_POST_POS.z) + 1.25,
      BRIGADE_POST_POS.z,
      1.75,
      5.8,
      'Bunny Brigade Post',
      () => {
        bunnyAudio.playInteract();
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock();
        }
        callbacks.onShortcut('brigade');
      },
      2,
    );

    consider(
      ORDER_BOARD_POS.x,
      getWalkableHeight(ORDER_BOARD_POS.x, ORDER_BOARD_POS.z) + 1.45,
      ORDER_BOARD_POS.z,
      2.15,
      6.0,
      'Village Order Board',
      () => openOrderBoard(),
      2,
    );

    consider(
      REGROW_BELL_POS.x,
      getWalkableHeight(REGROW_BELL_POS.x, REGROW_BELL_POS.z) + 1.2,
      REGROW_BELL_POS.z,
      1.65,
      5.8,
      'Springtime Regrowth Bell',
      () => regrowCountryside(),
      2,
    );

    consider(
      RIDGE_CRYSTAL_ARCH_POS.x,
      getTerrainHeight(RIDGE_CRYSTAL_ARCH_POS.x, RIDGE_CRYSTAL_ARCH_POS.z) + 2.4,
      RIDGE_CRYSTAL_ARCH_POS.z,
      2.4,
      6.4,
      'Starlight Crystal Arch',
      () => activateCrystalArchChime(),
      2,
    );

    // 5. Hop Dash Trial Arches
    for (const course of TRIAL_COURSES) {
      const wy = getWalkableHeight(course.startX, course.startZ) + 1.5;
      consider(
        course.startX,
        wy,
        course.startZ,
        2.2,
        6.2,
        course.name,
        () => startTrial(course),
        2,
      );
    }

    // 6. Cottage, Shop, & Burrow Doors
    for (const door of HOUSE_DOORS) {
      const wy = getWalkableHeight(door.outsideX, door.outsideZ) + 1.25;
      consider(
        door.outsideX,
        wy,
        door.outsideZ,
        1.9,
        5.4,
        door.name,
        () => startEnterHouse(door),
        2,
      );
    }

    return best;
  };

  const onMouseMove = (e: MouseEvent) => {
    if (paused) return;
    const sens = 0.0019 * saveState.settings.mouseSensitivity;
    const ySign = saveState.settings.invertY ? -1 : 1;

    if (document.pointerLockElement === renderer.domElement) {
      targetCameraYaw -= e.movementX * sens;
      cameraPitch = THREE.MathUtils.clamp(cameraPitch + e.movementY * sens * ySign, 0.06, 1.05);
      manualLookCooldown = 0.55;
    } else if (isDragging) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      dragMovedDist += Math.hypot(dx, dy);
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      targetCameraYaw -= dx * sens * 1.0;
      cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * sens * 1.25 * ySign, 0.06, 1.05);
      manualLookCooldown = 0.55;
      if (dragMovedDist >= 6) {
        renderer.domElement.style.cursor = 'grabbing';
      }
    } else if (e.target === renderer.domElement) {
      const now = performance.now();
      if (now - lastHoverCheckMs >= 75) {
        lastHoverCheckMs = now;
        const hovered = pickWorldInteractableAt(e.clientX, e.clientY);
        renderer.domElement.style.cursor =
          hovered && hovered.playerDist <= 16 ? 'pointer' : 'grab';
      }
    }
  };

  const onMouseDown = (e: MouseEvent) => {
    if (paused) return;
    bunnyAudio.unlock();
    isDragging = true;
    mouseDownOnCanvas = e.button === 0;
    downClientX = e.clientX;
    downClientY = e.clientY;
    downTimestamp = performance.now();
    dragMovedDist = 0;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  };

  const onMouseUp = (e: MouseEvent) => {
    const wasCleanClick =
      !paused &&
      mouseDownOnCanvas &&
      e.button === 0 &&
      e.target === renderer.domElement &&
      dragMovedDist < 7 &&
      Math.hypot(e.clientX - downClientX, e.clientY - downClientY) < 7 &&
      performance.now() - downTimestamp < 420;

    isDragging = false;
    mouseDownOnCanvas = false;
    renderer.domElement.style.cursor = 'grab';

    if (wasCleanClick) {
      const hit = pickWorldInteractableAt(e.clientX, e.clientY);
      if (hit) {
        if (hit.playerDist <= hit.maxClickReach) {
          hit.onActivate();
        } else if (hit.playerDist <= 16) {
          emitToast({
            kind: 'info',
            title: `Hop closer to ${hit.label}!`,
            subtitle: `${Math.ceil(hit.playerDist)}m away`,
          });
        }
      }
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (paused) return;
    cameraDistance = THREE.MathUtils.clamp(cameraDistance + e.deltaY * 0.005, 4.2, 13.5);
  };

  const onTouchStart = (e: TouchEvent) => {
    if (paused) return;
    bunnyAudio.unlock();
    e.preventDefault();

    if (e.touches.length === 1 && lookTouchId === null) {
      const t = e.touches[0];
      lookTouchId = t.identifier;
      lastPointerX = t.clientX;
      lastPointerY = t.clientY;
    } else if (e.touches.length === 2) {
      lookTouchId = null;
      lastPinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
    }
  };

  const onTouchMove = (e: TouchEvent) => {
    if (paused) return;
    e.preventDefault();

    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
      if (lastPinchDist > 0) {
        const delta = lastPinchDist - dist;
        cameraDistance = THREE.MathUtils.clamp(cameraDistance + delta * 0.02, 4.2, 13.5);
      }
      lastPinchDist = dist;
      return;
    }

    if (lookTouchId !== null) {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === lookTouchId) {
          const sens = 0.0014 * saveState.settings.mouseSensitivity;
          const ySign = saveState.settings.invertY ? -1 : 1;
          const dx = t.clientX - lastPointerX;
          const dy = t.clientY - lastPointerY;
          lastPointerX = t.clientX;
          lastPointerY = t.clientY;
          targetCameraYaw -= dx * sens;
          cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * sens * ySign, 0.06, 1.05);
          manualLookCooldown = 0.55;
          break;
        }
      }
    }
  };

  const onTouchEnd = (e: TouchEvent) => {
    if (e.touches.length < 2) {
      lastPinchDist = 0;
    }
    if (lookTouchId !== null) {
      let stillActive = false;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === lookTouchId) {
          stillActive = true;
          break;
        }
      }
      if (!stillActive) {
        lookTouchId = null;
        if (e.touches.length === 1) {
          lookTouchId = e.touches[0].identifier;
          lastPointerX = e.touches[0].clientX;
          lastPointerY = e.touches[0].clientY;
        }
      }
    }
  };

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer?.setSize(w, h);
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    callbacks.onContextLost(true);
  };
  const onContextRestored = () => {
    callbacks.onContextLost(false);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('mousedown', onMouseDown);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
  renderer.domElement.addEventListener('touchstart', onTouchStart, { passive: false });
  renderer.domElement.addEventListener('touchmove', onTouchMove, { passive: false });
  renderer.domElement.addEventListener('touchend', onTouchEnd);
  renderer.domElement.addEventListener('touchcancel', onTouchEnd);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }
  computeDesiredCamPos(_camTarget, _desiredCamPos, 0.016, true);
  camera.position.copy(_desiredCamPos);
  camera.lookAt(_camTarget);

  // ---------------------------------------------------------------------------
  // 7. Main Game Loop with Software-WebGL Pacing
  // ---------------------------------------------------------------------------
  const clock = new THREE.Clock();
  let frameId = 0;
  let hudAccumulator = 0;
  let autoSaveAccumulator = 0;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const pushHudSnapshot = (isSprinting: boolean) => {
    const region = currentInterior
      ? { id: currentInterior.region, name: currentInterior.name }
      : getRegionAt(playerPos.x, playerPos.z);

    const boardChoices = createOrderBoardChoices(saveState.ordersCompleted);
    const readyOrderCount = boardChoices.filter((o) => canAffordCost(o.cost)).length;
    worldEnv.setOrderBoardReady(readyOrderCount > 0);

    let nearbyInteractable: HudSnapshot['nearbyInteractable'] = null;

    const nearbyBubble = !currentInterior
      ? costumeBubbles.getNearestUncollected(playerPos.x, playerPos.y, playerPos.z, 3.1)
      : null;

    const nearbyLostBaby = !currentInterior
      ? babyBunnies.findNearbyLostBaby(playerPos, 3.25)
      : null;

    const quest = findNearbyQuest();
    if (nearbyBubble) {
      nearbyInteractable = {
        id: nearbyBubble.id,
        kind: 'costume_bubble',
        label: `Open Mystery Costume Bubble! (+50 XP)`,
        actionShort: 'Pop Prize Bubble',
        description: `Hidden ${nearbyBubble.categoryLabel} prize in ${nearbyBubble.regionName}`,
        canAct: true,
      };
    } else if (nearbyLostBaby) {
      nearbyInteractable = {
        id: nearbyLostBaby.def.id,
        kind: 'baby_rescue',
        label: `Rescue ${nearbyLostBaby.def.name} (+40 XP)`,
        actionShort: `Rescue ${nearbyLostBaby.def.name}`,
        description: nearbyLostBaby.def.personality,
        canAct: true,
      };
    } else if (quest) {
      const ready = canAffordCost(quest.cost);
      nearbyInteractable = {
        id: quest.id,
        kind: 'quest',
        label: ready
          ? `Press E: ${quest.actionLabel} (+${quest.xpReward} XP)`
          : `${quest.stationName} · ${getMissingCostText(quest.cost)}`,
        actionShort: ready ? quest.actionLabel : getMissingCostText(quest.cost),
        description: `${quest.title} (${formatQuestCost(quest.cost)})`,
        canAct: ready,
      };
    } else if (currentInterior) {
      const indoorAct = findNearbyInteriorActivity();
      if (indoorAct) {
        const rem = activityCooldowns.get(indoorAct.id) ?? 0;
        nearbyInteractable = {
          id: indoorAct.id,
          kind: 'quest',
          label: rem > 0 ? `${indoorAct.label} (${Math.ceil(rem)}s)` : indoorAct.label,
          actionShort: indoorAct.label,
          description: `Cozy activity inside ${currentInterior.name}`,
          canAct: rem <= 0,
        };
      } else {
        const distExit = Math.hypot(
          playerPos.x - currentInterior.exitDoorX,
          playerPos.z - currentInterior.exitDoorZ,
        );
        if (distExit <= 2.4) {
          nearbyInteractable = {
            id: `${currentInterior.id}_exit`,
            kind: 'exit_house',
            label: 'Walk onto doorway mat to step outside',
            actionShort: 'Go Outside',
            description: 'Return to Countryside',
            canAct: true,
          };
        }
      }
    } else if (worldEvents.isNearMerchantWagon(playerPos, 5.2)) {
      nearbyInteractable = {
        id: 'merchant_wagon',
        kind: 'merchant_wagon',
        label: "Shop Pippin's Traveling Cart (Rare Swaps!)",
        actionShort: "Pippin's Cart",
        description: 'Trade harvest for Golden Carrots, Clovers & XP Crates',
        canAct: true,
      };
    } else if (
      Math.hypot(playerPos.x - PROJECTS_STAND_POS.x, playerPos.z - PROJECTS_STAND_POS.z) <= 3.6
    ) {
      nearbyInteractable = {
        id: 'projects_stand',
        kind: 'projects_stand',
        label: `Village Builder (${saveState.builtProjects.length}/${VILLAGE_PROJECTS.length} Built)`,
        actionShort: 'Village Builder',
        description: 'Build 3D village upgrades, Hide & Seek & Valley Events',
        canAct: true,
      };
    } else if (
      saveState.builtProjects.includes('wishing_fountain') &&
      Math.hypot(playerPos.x - 0, playerPos.z - -7) <= 3.7
    ) {
      nearbyInteractable = {
        id: 'wishing_well',
        kind: 'wishing_well',
        label:
          wishingWellCooldown <= 0
            ? 'Toss a Wish into Starlight Well (+45 XP & Sprint!)'
            : `Starlight Wishing Well (ready in ${Math.ceil(wishingWellCooldown)}s)`,
        actionShort: 'Make a Wish',
        description: 'Upgraded Starlight Wishing Fountain',
        canAct: wishingWellCooldown <= 0,
      };
    } else if (!currentInterior && (nearbyDigMap() || nearestFishingPlace(playerPos.x, playerPos.z))) {
      const map = nearbyDigMap();
      const place = nearestFishingPlace(playerPos.x, playerPos.z);
      nearbyInteractable = map
        ? { id: 'fishing_dig', kind: 'fishing', label: 'X marks the spot! Dig for treasure', actionShort: 'Dig', description: 'From a message in a bottle', canAct: true }
        : place!.id === 'ice_sign'
          ? { id: 'ice_sign', kind: 'fishing', label: 'Ice fishing coming soon', actionShort: 'Read sign', description: 'Pebble Peak', canAct: true }
          : { id: `fishing_${place!.id}`, kind: 'fishing', label: place!.label, actionShort: 'Cast line', description: saveState.fishing?.hasRod ? 'Fishing spot' : 'Get a free rod from Oliver first', canAct: true };
    } else if (Math.hypot(playerPos.x - FURNITURE_SHOP_FRONT.x, playerPos.z - FURNITURE_SHOP_FRONT.z) <= 2.6) {
      nearbyInteractable = {
        id: 'furniture_shop',
        kind: 'furniture_shop',
        label: 'Shop furniture with Maple',
        actionShort: 'Burrow & Bough',
        description: "Maple's furniture shop: new stock every day",
        canAct: true,
      };
    } else if (
      Math.hypot(playerPos.x - BRIGADE_POST_POS.x, playerPos.z - BRIGADE_POST_POS.z) <= 3.4
    ) {
      const sunBonus = isFullSunflowerGarden(saveState.garden, Date.now()) ? 1 : 0;
      const squadSize =
        2 +
        saveState.rescuedBabies.length +
        (saveState.brigadeUpgrades?.recruits ?? 0) * 2 +
        sunBonus;
      nearbyInteractable = {
        id: 'brigade_post',
        kind: 'brigade_post',
        label: `Play Bunny Brigade (Squad: ${squadSize} bunnies)`,
        actionShort: 'Play Bunny Brigade',
        description: sunBonus
          ? `Lead your herd (+1 Sunflower Garden Bonus!)`
          : `Lead your herd (+${saveState.rescuedBabies.length} rescued + upgrades!)`,
        canAct: true,
      };
    } else if (
      Math.hypot(playerPos.x - ORDER_BOARD_POS.x, playerPos.z - ORDER_BOARD_POS.z) <= 3.85
    ) {
      nearbyInteractable = {
        id: 'order_board',
        kind: 'order_board',
        label:
          readyOrderCount > 0
            ? `Village Order Board (${readyOrderCount} Ready to Deliver!)`
            : 'Village Order Board (3 Pinned Requests)',
        actionShort: readyOrderCount > 0 ? 'Deliver Order' : 'View Order Board',
        description:
          readyOrderCount > 0
            ? 'Open board to exchange harvest goods'
            : 'Check what neighbors need',
        canAct: true,
      };
    } else if (burrowGarden.getNearestPatch(playerPos.x, playerPos.z, 1.85)) {
      const nearest = burrowGarden.getNearestPatch(playerPos.x, playerPos.z, 1.85)!;
      const pid = nearest.patchId;
      if (pid >= saveState.garden.unlockedPatches) {
        const canAfford = saveState.carrots >= GARDEN_PATCH_UNLOCK_COST;
        nearbyInteractable = {
          id: `garden_patch_${pid}`,
          kind: 'garden_patch',
          label: `Unlock +3 Garden Patches (${GARDEN_PATCH_UNLOCK_COST} Carrots)`,
          actionShort: canAfford ? 'Unlock +3' : 'Need 150 🥕',
          description: `${saveState.garden.unlockedPatches}/${GARDEN_MAX_PATCHES} patches currently unlocked`,
          canAct: canAfford,
        };
      } else {
        const patch = saveState.garden.patches[pid];
        if (!patch || !patch.seed) {
          nearbyInteractable = {
            id: `garden_patch_${pid}`,
            kind: 'garden_patch',
            label: `Garden Patch #${pid + 1} · Plant a Seed`,
            actionShort: 'Plant',
            description: 'Choose a seed from your pouch or buy from Oliver',
            canAct: true,
          };
        } else {
          const def = GARDEN_SEEDS[patch.seed];
          const status = getPatchGrowthStatus(patch, Date.now());
          if (status.isReady) {
            nearbyInteractable = {
              id: `garden_patch_${pid}`,
              kind: 'garden_patch',
              label: `Harvest ${def.shortName}!`,
              actionShort: 'Harvest',
              description: patch.watered
                ? 'Ready to pick! (+25% watered bonus)'
                : 'Ready to pick! (10% Giant crop chance)',
              canAct: true,
            };
          } else if (!patch.watered) {
            nearbyInteractable = {
              id: `garden_patch_${pid}`,
              kind: 'garden_patch',
              label: `Water ${def.shortName} (+25% Yield)`,
              actionShort: 'Water',
              description: `Growing · ${formatGardenTimer(status.remainingSec)} left`,
              canAct: true,
            };
          } else {
            nearbyInteractable = {
              id: `garden_patch_${pid}`,
              kind: 'garden_patch',
              label: `${def.shortName} · ${formatGardenTimer(status.remainingSec)} left`,
              actionShort: 'Growing',
              description: 'Watered (+25% yield bonus)',
              canAct: false,
            };
          }
        }
      }
    } else if (
      Math.hypot(playerPos.x - SEED_STALL_POS.x, playerPos.z - SEED_STALL_POS.z) <= 3.6
    ) {
      nearbyInteractable = {
        id: 'oliver_seed_shop',
        kind: 'seed_shop',
        label: "Oliver's Market Stall · Buy Garden Seeds",
        actionShort: 'Seed Shop',
        description: 'Carrot, Clover, Wild Berry & Sunflower seeds',
        canAct: true,
      };
    } else if (
      Math.hypot(playerPos.x - REGROW_BELL_POS.x, playerPos.z - REGROW_BELL_POS.z) <= 3.6
    ) {
      nearbyInteractable = {
        id: 'regrow_bell',
        kind: 'regrow',
        label: 'Ring Springtime Bell to regrow carrots & clovers',
        actionShort: 'Regrow Harvest',
        description: 'Replenish outdoor items across Bunnyburrow',
        canAct: true,
      };
    } else if (
      Math.hypot(
        playerPos.x - RIDGE_CRYSTAL_ARCH_POS.x,
        playerPos.z - RIDGE_CRYSTAL_ARCH_POS.z,
      ) <= 4.4
    ) {
      nearbyInteractable = {
        id: 'ridge_crystal_arch',
        kind: 'quest',
        label: 'Chime the Starlight Crystal Arch (+Speed & XP)',
        actionShort: 'Chime Crystal Arch',
        description: 'Resonate the sculpted Starlight Ridge crystals',
        canAct: true,
      };
    } else {
      for (const course of TRIAL_COURSES) {
        if (Math.hypot(playerPos.x - course.startX, playerPos.z - course.startZ) <= 3.4) {
          nearbyInteractable = {
            id: course.id,
            kind: 'trial',
            label: `${course.name} (${course.timeLimitSec}s)`,
            actionShort: activeTrialRuntime ? 'Restart Dash' : 'Start Dash',
            description: `Hop through ${course.rings.length} golden rings`,
            canAct: true,
          };
          break;
        }
      }
      // Prioritize Villager NPCs (like Hazel) & Doors BEFORE Village Babies
      if (!nearbyInteractable) {
        const nearbyNpc = npcs.findNearbyNpc(playerPos, 3.45, playerYaw);
        if (nearbyNpc) {
          const isNew = !saveState.befriendedNpcs.includes(nearbyNpc.def.id);
          nearbyInteractable = {
            id: `npc_${nearbyNpc.def.id}`,
            kind: 'npc',
            label: isNew
              ? `Meet ${nearbyNpc.def.name} (${nearbyNpc.def.role})`
              : `Chat with ${nearbyNpc.def.name}`,
            actionShort: `Talk to ${nearbyNpc.def.name}`,
            description: nearbyNpc.def.role,
            canAct: true,
          };
        }
      }
      if (!nearbyInteractable) {
        for (const door of HOUSE_DOORS) {
          if (Math.hypot(playerPos.x - door.outsideX, playerPos.z - door.outsideZ) <= 2.8) {
            nearbyInteractable = {
              id: door.id,
              kind: 'enter_house',
              label: `Walk onto mat to enter ${door.name}`,
              actionShort: 'Go Inside',
              description: door.name,
              canAct: true,
            };
            break;
          }
        }
      }
      if (!nearbyInteractable) {
        const nearbyVillageBaby = babyBunnies.findNearbyVillageBaby(playerPos, 2.55, playerYaw);
        if (nearbyVillageBaby) {
          nearbyInteractable = {
            id: `village_${nearbyVillageBaby.def.id}`,
            kind: 'village_baby',
            label: `Say hi to ${nearbyVillageBaby.def.name}`,
            actionShort: `Hug ${nearbyVillageBaby.def.name}`,
            description: nearbyVillageBaby.def.personality,
            canAct: true,
          };
        }
      }
    }

    // Boats: riding always shows Hop out; otherwise a parked boat nearby offers Hop in
    if (!currentInterior && ridingBoat && boats.riding) {
      const spot = boats.hopOutSpot(boats.riding);
      const fishHere = !spot ? waterFishingSpot() : null;
      nearbyInteractable = fishHere
        ? { id: `fishing_boat_${fishHere.id}`, kind: 'fishing', label: `${fishHere.label} from your boat`, actionShort: 'Cast line', description: saveState.fishing?.hasRod ? 'Steer to a bank to hop out' : 'Get a free rod from Oliver first', canAct: true }
        : {
            id: 'boat_hop_out',
            kind: 'boat',
            label: `Hop out of the ${BOAT_TYPES[boats.riding.kind].name}`,
            actionShort: 'Hop out',
            description: 'Shift / Boost to go fast',
            canAct: true,
          };
    } else if (!currentInterior && !nearbyInteractable && nearbyApples()) {
      const ap = nearbyApples()!;
      nearbyInteractable = {
        id: ap.spot.id,
        kind: 'apples',
        label: ap.ripe ? 'Shake the apple tree' : 'Apples are still growing',
        actionShort: 'Shake tree',
        description: `${TREE_APPLES} apples tumble down`,
        canAct: ap.ripe,
      };
    } else if (!currentInterior && !nearbyInteractable) {
      const parked = boats.nearestParked(playerPos.x, playerPos.z, 3.2);
      if (parked) {
        const t = BOAT_TYPES[parked.kind];
        const locked = parked.kind === 'speedboat' && !(saveState.boating?.unlocked ?? []).includes('speedboat') && saveState.level < SPEEDBOAT_LEVEL;
        nearbyInteractable = {
          id: `boat_${parked.id}`,
          kind: 'boat',
          label: locked ? `${t.name}: unlock at level ${SPEEDBOAT_LEVEL} or for ${SPEEDBOAT_CARROTS} carrots` : `Hop in: ${t.name}`,
          actionShort: locked ? (saveState.carrots >= SPEEDBOAT_CARROTS ? `Buy (${SPEEDBOAT_CARROTS} carrots)` : 'Locked') : 'Hop in',
          description: t.blurb,
          canAct: !locked || saveState.carrots >= SPEEDBOAT_CARROTS,
        };
      }
    }
    if (!currentInterior && !ridingBoat && !nearbyInteractable) {
      const fishHere = waterFishingSpot();
      if (fishHere) {
        nearbyInteractable = { id: `fishing_water_${fishHere.id}`, kind: 'fishing', label: fishHere.label, actionShort: 'Cast line', description: saveState.fishing?.hasRod ? 'Cast from any bank, any time' : 'Get a free rod from Oliver first', canAct: true };
      }
    }
    lastPromptKind = nearbyInteractable?.kind ?? null;

    const trackedGoal = resolveTrackedGoal();
    if (currentInterior) {
      worldEnv.setWaypoint(null, null);
    } else if (trackedGoal) {
      worldEnv.setWaypoint(trackedGoal.x, trackedGoal.z, trackedGoal.readyToComplete);
    } else {
      worldEnv.setWaypoint(null, null);
    }

    const activeTrial: ActiveTrialState | null = activeTrialRuntime
      ? {
          courseId: activeTrialRuntime.course.id,
          name: activeTrialRuntime.course.name,
          timeLeft: activeTrialRuntime.timeLeft,
          elapsed: activeTrialRuntime.elapsed,
          ringsCollected: activeTrialRuntime.ringsCollected,
          totalRings: activeTrialRuntime.course.rings.length,
        }
      : null;

    callbacks.onHudUpdate({
      slotId: saveState.slotId,
      slotName: saveState.slotName,
      playerPos: { x: playerPos.x, y: playerPos.y, z: playerPos.z },
      playerYaw,
      cameraYaw,
      region: region.id,
      regionName: region.name,
      currentInteriorId: currentInterior?.id ?? null,
      currentInteriorName: currentInterior?.name ?? null,
      score: saveState.score,
      levelInfo: getLevelInfo(saveState.xp, saveState.rescuedBabies.length),
      totalXp: saveState.xp,
      carrots: saveState.carrots,
      goldenCarrots: saveState.goldenCarrots,
      clovers: saveState.clovers,
      berries: saveState.berries,
      apples: saveState.apples ?? 0,
      mushrooms: saveState.mushrooms,
      ordersCompleted: saveState.ordersCompleted,
      trialsCompleted: saveState.trialsCompleted,
      collectedIds: [...saveState.collectedIds],
      collectedCount: saveState.collectedIds.length,
      totalCollectibles: WORLD_LAYOUT.collectibles.length,
      discoveredLandmarks: [...saveState.discoveredLandmarks],
      completedQuests: [...saveState.completedQuests],
      befriendedNpcs: [...saveState.befriendedNpcs],
      npcPositions: npcs.getPositions(),
      rescuedBabies: [...saveState.rescuedBabies],
      babyMapStates: babyBunnies.getMapStates(
        saveState.exploredCells,
        saveState.discoveredLandmarks,
      ),
      unlockedCostumes: [...saveState.unlockedCostumes],
      brigadeBestScore: saveState.brigadeBestScore,
      brigadeStartingSquad:
        2 +
        saveState.rescuedBabies.length +
        (saveState.brigadeUpgrades?.recruits ?? 0) * 2 +
        (isFullSunflowerGarden(saveState.garden, Date.now()) ? 1 : 0),
      builtProjects: [...saveState.builtProjects],
      brigadeUpgrades: { ...saveState.brigadeUpgrades },
      garden: structuredClone(saveState.garden),
      sunflowerBrigadeBonus: isFullSunflowerGarden(saveState.garden, Date.now()),
      hideAndSeekWins: saveState.hideAndSeekWins,
      eventsCompleted: saveState.eventsCompleted,
      activeHideAndSeek: worldEvents.getHideAndSeekState(),
      activeWorldEvent: worldEvents.getActiveWorldEvent(),
      nextEventInSec: worldEvents.getNextEventInSec(),
      exploredCells: [...saveState.exploredCells],
      trailPoints: [...saveState.trailPoints],
      activeOrder: saveState.activeOrder ? { ...saveState.activeOrder } : null,
      bestTrialTimes: { ...saveState.bestTrialTimes },
      activeTrial,
      trackedGoal,
      nearbyInteractable,
      isSprinting,
      isAirborne: !isGrounded,
      isPointerLocked: document.pointerLockElement === renderer.domElement,
      lastSavedAt: saveState.lastSavedAt,
      boating: ridingBoat && boats.riding ? { kind: boats.riding.kind, name: BOAT_TYPES[boats.riding.kind].name } : null,
      swimming: isSwimming,
    });
  };

  pushHudSnapshot(false);

  // Compile every shader up front so walking into a new area doesn't hitch
  if (!isSoftwareGl) {
    const precompile = (renderer as unknown as { compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<unknown> }).compileAsync;
    if (precompile) void precompile.call(renderer, scene, camera).catch(() => {});
    else renderer.compile(scene, camera);
  }

  let pausedFrames = 0;
  const tick = () => {
    if (disposed) return;
    const rawDt = clock.getDelta();
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    const elapsed = clock.elapsedTime;

    let isSprinting = false;

    if (!paused) {
      if (manualLookCooldown > 0) manualLookCooldown = Math.max(0, manualLookCooldown - dt);
      if (doorCooldown > 0) doorCooldown = Math.max(0, doorCooldown - dt);
      if (petalCooldown > 0) petalCooldown = Math.max(0, petalCooldown - dt);
      if (speedBuffTimer > 0) speedBuffTimer = Math.max(0, speedBuffTimer - dt);
      if (wishingWellCooldown > 0) wishingWellCooldown = Math.max(0, wishingWellCooldown - dt);
      if (crystalArchCooldown > 0) crystalArchCooldown = Math.max(0, crystalArchCooldown - dt);
      for (const [actId, rem] of activityCooldowns.entries()) {
        if (rem <= dt) activityCooldowns.delete(actId);
        else activityCooldowns.set(actId, rem - dt);
      }

      if (pendingDoorAction) {
        doorFadeTimer -= dt;
        if (doorFadeTimer <= 0) {
          const action = pendingDoorAction;
          pendingDoorAction = null;
          if (action.type === 'enter') {
            performEnterHouse(action.door);
          } else {
            performExitHouse();
          }
          callbacks.onDoorTransition?.(false);
          pushHudSnapshot(false);
        }
      }

      const keyForward =
        (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
        (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const keyRight =
        (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
        (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);

      const joyK = 1 - Math.exp(-11 * dt);
      smoothJoyX += (virtualMoveX - smoothJoyX) * joyK;
      smoothJoyY += (virtualMoveY - smoothJoyY) * joyK;
      // softer response to small sideways nudges, full turn when pushed all the way
      const joyX = Math.sign(smoothJoyX) * Math.pow(Math.abs(smoothJoyX), 1.35);
      const moveForward = pendingDoorAction
        ? 0
        : Math.abs(virtualMoveY) > 0.05 || Math.abs(smoothJoyY) > 0.05
          ? smoothJoyY
          : keyForward;
      const moveRight = pendingDoorAction
        ? 0
        : Math.abs(virtualMoveX) > 0.05 || Math.abs(smoothJoyX) > 0.05
          ? joyX
          : keyRight;

      const analogMag = Math.min(1, Math.hypot(moveForward, moveRight));
      if (manualLookCooldown > 0 && analogMag > 0.12 && !isDragging) {
        manualLookCooldown = Math.max(0, manualLookCooldown - dt * 1.4);
      }
      const keySprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const isTurboZoomie = keySprint && keys.has('KeyZ') && analogMag > 0.12;
      isSprinting = (keySprint || virtualSprint || isTurboZoomie) && analogMag > 0.12;

      const isBackOnly = moveForward < -0.25 && Math.abs(moveRight) < 0.2;
      let desiredChaseVel = 0;
      if (manualLookCooldown <= 0 && !isDragging && !pendingDoorAction && analogMag > 0.12) {
        if (isBackOnly) {
          backWalkTimer += dt;
        } else {
          backWalkTimer = 0;
        }
        const allowChase = !isBackOnly || backWalkTimer > 0.4;
        if (allowChase) {
          chaseStrength = THREE.MathUtils.damp(chaseStrength, 1, 7.2, dt);
          const behindYaw = playerYaw + Math.PI;
          const diff = normalizeAngle(behindYaw - targetCameraYaw);
          // Gentle camera follow so left/right turns feel smooth, not whippy
          const chaseScale = isLowPower ? 0.72 : 1;
          const maxAngVel = (isBackOnly ? 1.0 : isTurboZoomie ? 2.6 : isSprinting ? 2.0 : 1.55) * chaseScale;
          desiredChaseVel = THREE.MathUtils.clamp(diff * 1.9 * chaseScale, -maxAngVel, maxAngVel) * chaseStrength;
        } else {
          chaseStrength = THREE.MathUtils.damp(chaseStrength, 0, 7, dt);
        }
      } else {
        chaseStrength = THREE.MathUtils.damp(chaseStrength, 0, 7, dt);
        backWalkTimer = 0;
      }
      autoCamVel = THREE.MathUtils.damp(autoCamVel, desiredChaseVel, 4.2, dt);
      targetCameraYaw += autoCamVel * dt;
      cameraYaw = dampAngle(cameraYaw, targetCameraYaw, isLowPower ? 5.5 : 7, dt);

      _forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
      _right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
      _moveDir.set(0, 0, 0);
      _moveDir.addScaledVector(_forward, moveForward);
      _moveDir.addScaledVector(_right, moveRight);

      let horizSpeed = 0;
      const waterNow = !currentInterior && !ridingBoat ? waterHere(playerPos.x, playerPos.z) : null;
      isSwimming = !!waterNow && waterNow.depth > SWIM_DEPTH && playerPos.y <= waterNow.y - 0.15;
      const isWading = !!waterNow && !isSwimming && waterNow.depth > 0.3 && isGrounded;
      if (isSwimming) {
        // the current carries swimmers gently downstream
        const cur = riverCurrent(playerPos.x, playerPos.z);
        playerPos.x += cur.x * 0.45 * dt;
        playerPos.z += cur.z * 0.45 * dt;
      }
      if (_moveDir.lengthSq() > 0.002 && !ridingBoat) {
        _moveDir.normalize();
        const inVillagePromenade =
          !currentInterior &&
          saveState.builtProjects.includes('lantern_promenade') &&
          getRegionAt(playerPos.x, playerPos.z).id === 'village';
        const buffMult = (speedBuffTimer > 0 ? 1.24 : 1.0) * (inVillagePromenade ? 1.12 : 1.0);
        // Desktop walks a little brisker (still clearly slower than a sprint)
        const walkSpeed = isLowPower ? 10.4 : 12.6;
        const waterMult = isSwimming ? 0.48 : isWading ? 0.78 : 1;
        const maxSpeed = (isTurboZoomie ? 30 : isSprinting ? 16.6 : walkSpeed) * buffMult * waterMult;
        const speedScale =
          Math.abs(virtualMoveX) > 0.05 || Math.abs(virtualMoveY) > 0.05
            ? Math.max(0.38, analogMag)
            : 1;
        const targetSpeed = maxSpeed * speedScale;
        horizSpeed = targetSpeed;

        playerPos.x += _moveDir.x * targetSpeed * dt;
        playerPos.z += _moveDir.z * targetSpeed * dt;

        const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
        playerYaw = dampAngle(playerYaw, targetYaw, isTurboZoomie ? 10 : isLowPower ? 5.5 : 6.8, dt);

        if (isGrounded) {
          hopSoundCooldown -= dt;
          if (hopSoundCooldown <= 0) {
            const surf = getSurfaceAt(playerPos.x, playerPos.y, playerPos.z);
            bunnyAudio.playFootstep(surf);
            hopSoundCooldown = isTurboZoomie ? 0.14 : isSprinting ? 0.24 : 0.34;
          }
          if (
            !currentInterior &&
            (isSprinting || isTurboZoomie) &&
            petalCooldown <= 0 &&
            getStreamDepth(playerPos.x, playerPos.z) < 0.05
          ) {
            if (isTurboZoomie) {
              petalCooldown = 0.14;
              reactiveWorld.spawnDustPuff(playerPos.x, playerPos.y, playerPos.z, 0.72);
            } else if (getPathFactor(playerPos.x, playerPos.z) < 0.25) {
              petalCooldown = 0.45;
              collectibles.spawnEffectBurst(playerPos.x, playerPos.y, playerPos.z, 'petal', 4);
            }
          }
        }
      }

      if (ridingBoat && boats.riding) {
        const hasStick = _moveDir.lengthSq() > 0.002;
        if (hasStick) _moveDir.normalize();
        const res = boats.step(dt, elapsed, {
          dirX: _moveDir.x,
          dirZ: _moveDir.z,
          mag: hasStick ? Math.max(0.35, analogMag) : 0,
          boost: keySprint || virtualSprint || keys.has('Space'),
        });
        if (res.bumped) boatBumpedThisRun = true;
        if (res.bigAir > 0) {
          const boating = saveState.boating;
          if (boating) boating.bigAirs += 1;
          const xp = res.bigAir > 3 ? 40 : 20;
          awardXp(xp);
          awardScore(res.bigAir > 3 ? 60 : 30);
          emitToast({ kind: 'xp', title: 'Big Air!', subtitle: `${res.bigAir.toFixed(1)} m drop · +${xp} XP` });
        }
        const maxS = BOAT_TYPES[boats.riding.kind].maxSpeed;
        boatCamExtra = THREE.MathUtils.damp(boatCamExtra, 1.4 + Math.min(1.6, res.speed / maxS) * 2.2, 3, dt);
      } else {
        boatCamExtra = THREE.MathUtils.damp(boatCamExtra, 0, 3, dt);
      }

      const bunnyRadius = 0.45;
      if (currentInterior) {
        const roomHalf = interiors.getRoomHalfSize();
        playerPos.x = THREE.MathUtils.clamp(
          playerPos.x,
          currentInterior.interiorCenterX - roomHalf,
          currentInterior.interiorCenterX + roomHalf,
        );
        playerPos.z = THREE.MathUtils.clamp(
          playerPos.z,
          currentInterior.interiorCenterZ - roomHalf,
          currentInterior.interiorCenterZ + roomHalf,
        );
        for (const col of interiors.getColliders(currentInterior.id)) {
          const dx = playerPos.x - col.x;
          const dz = playerPos.z - col.z;
          const dist = Math.hypot(dx, dz);
          const minDist = col.radius + bunnyRadius;
          if (dist < minDist && dist > 0.0001) {
            const push = (minDist - dist) / dist;
            playerPos.x += dx * push;
            playerPos.z += dz * push;
          }
        }

        if (doorCooldown <= 0 && !pendingDoorAction) {
          const distExit = Math.hypot(
            playerPos.x - currentInterior.exitDoorX,
            playerPos.z - currentInterior.exitDoorZ,
          );
          if (distExit <= 0.95) {
            doorDwellTimer += dt;
            if (doorDwellTimer >= 0.38) {
              startExitHouse();
            }
          } else {
            doorDwellTimer = 0;
          }
        } else {
          doorDwellTimer = 0;
        }
      } else {
        // Check if player is currently aloft/on a cottage or burrow rooftop so eaves don't block roof landings
        let onOrAboveRoofPad = false;
        for (const pad of ROOFTOP_PADS) {
          if (
            Math.hypot(playerPos.x - pad.x, playerPos.z - pad.z) <= pad.radius + 1.8 &&
            playerPos.y >= getTerrainHeight(pad.x, pad.z) + pad.roofHeight - 1.55
          ) {
            onOrAboveRoofPad = true;
            break;
          }
        }

        for (const col of WORLD_LAYOUT.colliders) {
          if (onOrAboveRoofPad && col.radius >= 1.6) continue;
          const dx = playerPos.x - col.x;
          const dz = playerPos.z - col.z;
          const dist = Math.hypot(dx, dz);
          const minDist = col.radius + bunnyRadius;
          if (dist < minDist && dist > 0.0001) {
            const push = (minDist - dist) / dist;
            playerPos.x += dx * push;
            playerPos.z += dz * push;
          }
        }

        reactiveWorld.resolveCrateCollisions(playerPos, bunnyRadius);

        // 3D Rock Pillar side collision (allows bouncing & landing cleanly on top!)
        const pillarTopY = getRockPillarTopY();
        if (playerPos.y < pillarTopY - 0.55) {
          const pdx = playerPos.x - ROCK_PILLAR.x;
          const pdz = playerPos.z - ROCK_PILLAR.z;
          const pdist = Math.hypot(pdx, pdz);
          const pMin = ROCK_PILLAR.radius + bunnyRadius;
          if (pdist < pMin && pdist > 0.0001) {
            const push = (pMin - pdist) / pdist;
            playerPos.x += pdx * push;
            playerPos.z += pdz * push;
          }
        }

        // 3D Hop Rock side collision (allows hopping cleanly up onto rock tops!)
        for (const hr of HOP_ROCKS) {
          const rockTopY = getTerrainHeight(hr.x, hr.z) + hr.height;
          if (playerPos.y < rockTopY - 0.45) {
            const hdx = playerPos.x - hr.x;
            const hdz = playerPos.z - hr.z;
            const hdist = Math.hypot(hdx, hdz);
            const hMin = hr.radius * 0.72 + bunnyRadius;
            if (hdist < hMin && hdist > 0.0001) {
              const push = (hMin - hdist) / hdist;
              playerPos.x += hdx * push;
              playerPos.z += hdz * push;
            }
          }
        }

        if (!currentInterior) {
          npcs.resolvePlayerSeparation(playerPos);
        }

        const distFromCenter = Math.hypot(playerPos.x, playerPos.z);
        if (distFromCenter > WORLD_PLAYABLE_RADIUS) {
          const scale = WORLD_PLAYABLE_RADIUS / distFromCenter;
          playerPos.x *= scale;
          playerPos.z *= scale;
        }

        const cellKey = `${Math.round(playerPos.x / 10)},${Math.round(playerPos.z / 10)}`;
        if (!saveState.exploredCells.includes(cellKey)) {
          saveState.exploredCells.push(cellKey);
        }
        const lastTrail = saveState.trailPoints[saveState.trailPoints.length - 1];
        if (
          !lastTrail ||
          Math.hypot(playerPos.x - lastTrail.x, playerPos.z - lastTrail.z) >= 5.5
        ) {
          saveState.trailPoints.push({
            x: Number(playerPos.x.toFixed(1)),
            z: Number(playerPos.z.toFixed(1)),
          });
          if (saveState.trailPoints.length > 85) {
            saveState.trailPoints.shift();
          }
        }

        if (doorCooldown <= 0 && !pendingDoorAction) {
          let onMat = false;
          for (const door of HOUSE_DOORS) {
            if (Math.hypot(playerPos.x - door.outsideX, playerPos.z - door.outsideZ) <= 0.92) {
              onMat = true;
              doorDwellTimer += dt;
              if (doorDwellTimer >= 0.42) {
                startEnterHouse(door);
              }
              break;
            }
          }
          if (!onMat) {
            doorDwellTimer = 0;
          }
        } else {
          doorDwellTimer = 0;
        }
      }

      // Vertical hop / gravity + Bouncy Giant Mushrooms + Breakable Crates
      const groundY = getGroundY(playerPos.x, playerPos.z, playerPos.y);
      if (isGrounded) {
        coyoteTimer = 0.12;
      } else {
        coyoteTimer = Math.max(0, coyoteTimer - dt);
      }
      if (jumpBufferTimer > 0) {
        jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);
      }

      if (jumpBufferTimer > 0 && coyoteTimer > 0 && !pendingDoorAction) {
        verticalVel = 10.8;
        isGrounded = false;
        coyoteTimer = 0;
        jumpBufferTimer = 0;
        bunnyAudio.playHop(true);
      }

      if (!isGrounded) {
        verticalVel -= 24.5 * dt;
        playerPos.y += verticalVel * dt;

        // Hopping onto crates/barrels bursts them into carrots!
        if (!currentInterior && verticalVel <= 2.5) {
          reactiveWorld.checkCrateStomp(
            playerPos.x,
            playerPos.y,
            playerPos.z,
            verticalVel,
            isGrounded,
            (def) => {
              bunnyAudio.playCrateSmash();
              bunny.triggerLandSquash(0.24);
              verticalVel = 7.4;
              emitToast({
                kind: 'carrot',
                title: `${def.kind === 'barrel' ? 'Barrel' : 'Crate'} Smashed!`,
                subtitle: `${def.carrots} fresh carrots popped out!`,
              });
            },
          );
        }

        if (!currentInterior && verticalVel <= 4.5) {
          for (let idx = 0; idx < WORLD_LAYOUT.mushrooms.length; idx++) {
            const m = WORLD_LAYOUT.mushrooms[idx];
            const distM = Math.hypot(playerPos.x - m.x, playerPos.z - m.z);
            const capRadius = 1.2 * m.scale;
            const capTop = getTerrainHeight(m.x, m.z) + 1.15 * m.scale;
            if (
              distM < capRadius &&
              playerPos.y <= capTop + 0.65 &&
              playerPos.y >= capTop - 1.35 * m.scale
            ) {
              playerPos.y = capTop + 0.1;
              verticalVel = 18.2;
              isGrounded = false;
              worldEnv.triggerMushroomBounce(idx);
              bunnyAudio.playMushroomBounce();
              collectibles.spawnEffectBurst(m.x, capTop, m.z, 'mushroom', 14);
              if (!saveState.bouncedMushrooms.includes(m.id)) {
                saveState.bouncedMushrooms.push(m.id);
                awardScore(25);
                awardXp(15);
                emitToast({
                  kind: 'xp',
                  title: 'Toadstool Trampoline!',
                  subtitle: 'Sproing! +15 XP · +25 pts',
                });
              }
              break;
            }
          }
        }

        if (playerPos.y <= groundY) {
          const impactVel = verticalVel;
          playerPos.y = groundY;
          if (impactVel < -3.5) {
            const surf = getSurfaceAt(playerPos.x, playerPos.y, playerPos.z);
            const isBigJumpLand = impactVel < -10.5;
            bunnyAudio.playLand(surf, isBigJumpLand);
            bunny.triggerLandSquash(isBigJumpLand ? 0.36 : 0.14);
            if (!currentInterior) {
              reactiveWorld.triggerPebbleSkitter(
                playerPos.x,
                playerPos.z,
                isBigJumpLand ? 1.45 : 0.65,
              );
              if (surf === 'water') {
                const waterY =
                  getPondOffset(playerPos.x, playerPos.z) < -0.3
                    ? getPondWaterY()
                    : getTerrainHeight(playerPos.x, playerPos.z) + 0.22;
                reactiveWorld.spawnWaterRipple(
                  playerPos.x,
                  waterY,
                  playerPos.z,
                  isBigJumpLand ? 1.55 : 1.0,
                );
              } else if (isBigJumpLand) {
                reactiveWorld.spawnDustPuff(playerPos.x, groundY, playerPos.z, 1.35);
              }
            }
          }
          verticalVel = 0;
          isGrounded = true;
        }
      } else {
        playerPos.y = THREE.MathUtils.damp(playerPos.y, groundY, 22, dt);
      }

      // Active Hop Dash Ring Trial loop
      if (activeTrialRuntime && !currentInterior) {
        activeTrialRuntime.timeLeft = Math.max(0, activeTrialRuntime.timeLeft - dt);
        activeTrialRuntime.elapsed += dt;
        const { course } = activeTrialRuntime;

        let collectedAnyRing = false;
        for (let i = 0; i < course.rings.length; i++) {
          if ((activeTrialRuntime.collectedMask & (1 << i)) !== 0) continue;
          const r = course.rings[i];
          const ringY = getTerrainHeight(r.x, r.z) + r.yOffset;
          if (
            Math.hypot(playerPos.x - r.x, playerPos.z - r.z) <= 2.75 &&
            Math.abs(playerPos.y + 0.65 - ringY) <= 2.9
          ) {
            activeTrialRuntime.collectedMask |= 1 << i;
            activeTrialRuntime.ringsCollected += 1;
            collectedAnyRing = true;
            bunnyAudio.playCloverCollect();
            collectibles.spawnEffectBurst(r.x, ringY, r.z, 'golden_carrot', 14);
            worldEnv.setActiveTrial(course.id, activeTrialRuntime.collectedMask);
          }
        }
        if (collectedAnyRing) {
          pushHudSnapshot(isSprinting);
        }

        if (activeTrialRuntime.ringsCollected >= course.rings.length) {
          const finishSec = Number(activeTrialRuntime.elapsed.toFixed(1));
          const prevBest = saveState.bestTrialTimes[course.id];
          const isNewBest = prevBest === undefined || finishSec < prevBest;
          if (isNewBest) {
            saveState.bestTrialTimes[course.id] = finishSec;
          }
          const firstClear = prevBest === undefined;
          saveState.trialsCompleted += 1;
          const scorePts = firstClear ? course.scoreReward : 120;
          const xpPts = firstClear ? course.xpReward : 30;
          awardScore(scorePts);
          awardXp(xpPts, true);
          bunny.triggerActionAnim('wish');
          bunnyAudio.playQuestComplete();
          activeTrialRuntime = null;
          worldEnv.setActiveTrial(null, 0);
          emitToast({
            kind: 'trial',
            title: `${course.name} Cleared in ${finishSec}s!`,
            subtitle: `${isNewBest ? 'New Record! · ' : ''}+${xpPts} XP · +${scorePts} pts`,
          });
          persistProgress(true);
        } else if (activeTrialRuntime.timeLeft <= 0) {
          const name = activeTrialRuntime.course.name;
          activeTrialRuntime = null;
          worldEnv.setActiveTrial(null, 0);
          emitToast({
            kind: 'info',
            title: `${name} Time Up!`,
            subtitle: 'Head back to any orange Dash Gate to try again.',
          });
        }
      }

      if (!currentInterior) {
        if (waterRippleCooldown > 0) waterRippleCooldown = Math.max(0, waterRippleCooldown - dt);
        const riverW = !ridingBoat ? waterHere(playerPos.x, playerPos.z) : null;
        const inStream = !!riverW && getPondOffset(playerPos.x, playerPos.z) >= -0.35 && playerPos.y <= riverW.y + 0.1;
        const inPond =
          getPondOffset(playerPos.x, playerPos.z) < -0.35 &&
          playerPos.y <= getPondWaterY() + 0.14;
        const inWater = inStream || inPond;
        if (inWater) {
          const waterSurfaceY = inPond ? getPondWaterY() : riverW ? riverW.y : getTerrainHeight(playerPos.x, playerPos.z) + 0.2;
          if (!wasInWater) {
            bunnyAudio.playSplash();
            reactiveWorld.spawnWaterRipple(playerPos.x, waterSurfaceY, playerPos.z, 1.35);
            waterRippleCooldown = 0.24;
          } else if (horizSpeed > 0.5 && waterRippleCooldown <= 0) {
            reactiveWorld.spawnWaterRipple(
              playerPos.x,
              waterSurfaceY,
              playerPos.z,
              isSprinting ? 1.15 : 0.85,
            );
            waterRippleCooldown = isSprinting ? 0.2 : 0.3;
          }
        }
        wasInWater = inWater;
      }

      if (squeakTimer > 0) {
        squeakTimer = Math.max(0, squeakTimer - dt);
      }

      if (ridingBoat && boats.riding) {
        boats.seat(playerPos);
        playerYaw = boats.riding.yaw;
        isGrounded = true;
        verticalVel = 0;
        horizSpeed = 0;
      }
      bunny.root.position.copy(playerPos);
      bunny.root.rotation.y = playerYaw;
      bunny.root.rotation.x = 0;
      lifeVest.visible = ridingBoat;
      bunny.contactShadow.position.y = Math.max(0.02, groundY - playerPos.y + 0.02);
      const heightAboveGround = Math.max(0, playerPos.y - groundY);
      bunny.contactShadow.scale.setScalar(Math.max(0.45, 1 - heightAboveGround * 0.18));
      bunny.updateAnimation({
        time: elapsed,
        dt,
        speed: horizSpeed,
        isSprinting,
        isGrounded,
        verticalVelocity: verticalVel,
        squeakTimer,
      });
      // Swimming pose: body stretched out flat, head up, ears back, kicking legs & paddling paws
      swimBlend = THREE.MathUtils.damp(swimBlend, isSwimming ? 1 : 0, 6, dt);
      if (swimBlend > 0.01) {
        const k = swimBlend;
        const moving = Math.min(1, horizSpeed / 4);
        const stroke = elapsed * (5 + moving * 5);
        const kick = Math.sin(stroke) * (0.35 + moving * 0.55);
        const paddle = Math.sin(stroke + Math.PI / 2) * (0.3 + moving * 0.5);
        bunny.bodyPivot.rotation.x = THREE.MathUtils.lerp(bunny.bodyPivot.rotation.x, 1.15, k);
        bunny.bodyPivot.position.y = THREE.MathUtils.lerp(bunny.bodyPivot.position.y, 0.32 + Math.sin(stroke * 0.5) * 0.04, k);
        bunny.bodyPivot.rotation.z = Math.sin(stroke * 0.5) * 0.08 * k;
        bunny.bodyPivot.scale.set(1, 1, 1);
        bunny.headGroup.rotation.x = THREE.MathUtils.lerp(bunny.headGroup.rotation.x, -1.0, k);
        bunny.leftEarPivot.rotation.x += 0.9 * k;
        bunny.rightEarPivot.rotation.x += 0.9 * k;
        bunny.leftBackLeg.rotation.x = THREE.MathUtils.lerp(bunny.leftBackLeg.rotation.x, 0.9 + kick, k);
        bunny.rightBackLeg.rotation.x = THREE.MathUtils.lerp(bunny.rightBackLeg.rotation.x, 0.9 - kick, k);
        bunny.leftFrontArm.rotation.x = THREE.MathUtils.lerp(bunny.leftFrontArm.rotation.x, -1.3 + paddle, k);
        bunny.rightFrontArm.rotation.x = THREE.MathUtils.lerp(bunny.rightFrontArm.rotation.x, -1.3 - paddle, k);
        bunny.contactShadow.visible = !isSwimming;
        // little bow wave while moving, gentle rings while treading water
        swimRippleTimer -= dt;
        const w = waterHere(playerPos.x, playerPos.z);
        if (w && isSwimming && swimRippleTimer <= 0) {
          const fx = Math.sin(playerYaw), fz = Math.cos(playerYaw);
          if (moving > 0.2) {
            reactiveWorld.spawnWaterRipple(playerPos.x + fx * 0.6, w.y + 0.02, playerPos.z + fz * 0.6, 0.7);
            reactiveWorld.spawnWaterRipple(playerPos.x - fx * 0.5, w.y + 0.02, playerPos.z - fz * 0.5, 0.5);
            swimRippleTimer = 0.28;
          } else {
            reactiveWorld.spawnWaterRipple(playerPos.x, w.y + 0.02, playerPos.z, 0.9);
            swimRippleTimer = 1.1;
          }
        }
      } else {
        bunny.contactShadow.visible = true;
      }

      if (!currentInterior) {
        for (const lm of LANDMARKS) {
          if (saveState.discoveredLandmarks.includes(lm.id)) continue;
          if (Math.hypot(playerPos.x - lm.x, playerPos.z - lm.z) <= lm.radius) {
            saveState.discoveredLandmarks.push(lm.id);
            if (saveState.trackedGoalId === lm.id) {
              saveState.trackedGoalId = null;
            }
            const scorePts = lm.xpReward * 2;
            awardScore(scorePts);
            bunnyAudio.playDiscovery();
            awardXp(lm.xpReward);
            emitToast({
              kind: 'discovery',
              title: `Discovered ${lm.name}`,
              subtitle: `+${lm.xpReward} XP · +${scorePts} pts`,
            });
            persistProgress(true);
          }
        }
      }

      collectibles.update(elapsed, dt, playerPos, handleCollectItem, (regrownIds) => {
        if (regrownIds.length > 0) {
          const regrownSet = new Set(regrownIds);
          saveState.collectedIds = saveState.collectedIds.filter((id) => !regrownSet.has(id));
        }
      });
      villageProjects.outdoorGroup.visible = !currentInterior;
      villageProjects.burrowInteriorGroup.visible =
        currentInterior?.id === 'player_burrow' &&
        saveState.builtProjects.includes('burrow_makeover');
      villageProjects.update(elapsed, dt);
      burrowGarden.group.visible = !currentInterior;
      if (!currentInterior) {
        const nearP = burrowGarden.getNearestPatch(playerPos.x, playerPos.z, 1.85);
        burrowGarden.update(elapsed, playerPos, saveState.garden, Date.now(), nearP?.patchId ?? null);
      }
      worldEvents.update(elapsed, dt, playerPos, !!currentInterior);

      npcs.group.visible = !currentInterior;
      costumeBubbles.group.visible = !currentInterior;
      reactiveWorld.group.visible = !currentInterior;
      // only draw the side of the world you're in
      worldEnv.group.visible = !currentInterior;
      interiors.group.visible = !!currentInterior;

      // Build polite keep-out zones around Order Board, Garden, Villagers, & Doors so village babies step clear
      const keepOutZones: BabyKeepOutZone[] = [
        { x: ORDER_BOARD_POS.x, z: ORDER_BOARD_POS.z, radius: 3.35 },
        { x: BRIGADE_POST_POS.x, z: BRIGADE_POST_POS.z, radius: 2.5 },
        { x: FURNITURE_SHOP_POS.x, z: FURNITURE_SHOP_POS.z, radius: 4.2 },
        { x: REGROW_BELL_POS.x, z: REGROW_BELL_POS.z, radius: 2.4 },
        { x: PROJECTS_STAND_POS.x, z: PROJECTS_STAND_POS.z, radius: 2.5 },
        { x: GARDEN_CENTER.x, z: GARDEN_CENTER.z, radius: 5.5 },
        { x: SEED_STALL_POS.x, z: SEED_STALL_POS.z, radius: 2.3 },
      ];
      for (const npc of NPCS) {
        const nPos = npcs.getNpcPosition(npc.id);
        if (nPos) {
          keepOutZones.push({ x: nPos.x, z: nPos.z, radius: 2.55 });
        }
      }
      for (const door of HOUSE_DOORS) {
        keepOutZones.push({ x: door.outsideX, z: door.outsideZ, radius: 2.35 });
      }
      babyBunnies.update(elapsed, dt, playerPos, playerYaw, !!currentInterior, keepOutZones);
      if (!currentInterior) {
        npcs.update(elapsed, dt, playerPos);
        costumeBubbles.checkTouchPop(
          playerPos.x,
          playerPos.y,
          playerPos.z,
          handlePopCostumeBubble,
        );
        costumeBubbles.update(elapsed, dt, playerPos.x, playerPos.z);
        reactiveWorld.update(elapsed, dt, playerPos, () => {
          saveState.carrots += 1;
          awardScore(10);
          awardXp(4);
          bunnyAudio.playCarrotCollect();
        });
        if (activeChatNpcId) {
          const chatPos = activeChatNpcId.startsWith('baby_')
            ? babyBunnies.getBabyPosition(activeChatNpcId.slice(5))
            : npcs.getNpcPosition(activeChatNpcId);
          if (!chatPos || Math.hypot(playerPos.x - chatPos.x, playerPos.z - chatPos.z) > 6.2) {
            activeChatNpcId = null;
            callbacks.onNpcChat?.(null);
          }
        }
      }
      materials.setTime(elapsed);
      worldEnv.update(elapsed, dt, horizSpeed, (bx, by, bz) => {
        if (!currentInterior) {
          reactiveWorld.spawnLeafBurst(bx, by, bz, 6);
        }
      });
      interiors.update(elapsed, saveState.completedQuests);

      const targetFov = isTurboZoomie ? 67 : isSprinting ? 60 : 54;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, dt);
        camera.updateProjectionMatrix();
      }

      sunLight.position.set(playerPos.x + 35, playerPos.y + 52, playerPos.z + 28);
      sunLight.target.position.copy(playerPos);

      if (!currentInterior) boats.update(dt, elapsed, playerPos.x, playerPos.z);
      {
        const th = !currentInterior ? riverAt(playerPos.x, playerPos.z) : null;
        const inTunnel = !!th && th.index >= 0 && th.sample.feature === 'tunnel' && th.dist < th.sample.hw + 2.6;
        tunnelBlend = THREE.MathUtils.damp(tunnelBlend, inTunnel ? 1 : 0, 2.6, dt);
      }
      orchard.update(dt);
      pickUpApples(dt);
      orchardSyncTimer += dt;
      if (orchardSyncTimer > 5) { orchardSyncTimer = 0; syncOrchard(); }
      fishingWorld.update(dt, elapsed, {
        playerX: playerPos.x, playerY: playerPos.y, playerZ: playerPos.z, outdoors: !currentInterior,
        sky: skyColor, fog: outdoorFog, hemi: hemiLight, sun: sunLight, scene,
        ripple: (x, y, z, sc) => reactiveWorld.spawnWaterRipple(x, y, z, sc),
      });
      // Glow Grubs: found while wandering Whispering Woods at night
      grubTimer -= dt;
      if (grubTimer <= 0) {
        grubTimer = 40;
        const f = saveState.fishing;
        if (f?.hasRod && !currentInterior && playerPos.x < -15 && playerPos.z < -20 && phaseAt(gameHour()) === 'night' && canCarryBait(f, 'glow_grub')) {
          f.bait.glow_grub = (f.bait.glow_grub ?? 0) + 1;
          emitToast({ kind: 'info', title: '+1 Glow Grub', subtitle: 'A glowing bait for night fishing.' });
        }
      }

      hudAccumulator += dt;
      if (hudAccumulator >= 0.08) {
        hudAccumulator = 0;
        pushHudSnapshot(isSprinting);
      }
      autoSaveAccumulator += dt;
      if (autoSaveAccumulator >= 12) {
        autoSaveAccumulator = 0;
        persistProgress(false);
      }
    }

    computeDesiredCamPos(_camTarget, _desiredCamPos, dt);
    camera.position.lerp(_desiredCamPos, 1 - Math.exp(-10.5 * dt));
    camera.lookAt(_camTarget);
    worldEnv.updateShaderUniforms(camera.position, _camTarget, elapsed);

    // While a window (map, Brigade, menus) is open the world is frozen: draw a couple of
    // frames for the backdrop, then stop re-rendering so the window gets the whole device.
    pausedFrames = paused ? pausedFrames + 1 : 0;
    if (pausedFrames <= 2) renderFrame();

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  };

  if (isSoftwareGl) {
    renderer.render(scene, camera);
    afterDraw(tick);
  } else {
    frameId = requestAnimationFrame(tick);
  }

  const checkWelcomeBackGarden = () => {
    const readyCount = countReadyGardenPatches(saveState.garden, Date.now());
    if (readyCount > 0) {
      emitToast({
        kind: 'discovery',
        title: 'Your garden is ready!',
        subtitle: `${readyCount} ${readyCount === 1 ? 'crop is' : 'crops are'} ready to harvest beside Your Home Burrow!`,
      });
    }
  };

  const welcomeBackTimer = window.setTimeout(() => {
    if (!disposed) {
      checkWelcomeBackGarden();
    }
  }, 950);

  const applyLoadedSave = (nextRaw: SaveData) => {
    saveState = normalizeSaveData(structuredClone(nextRaw));
    activeTrialRuntime = null;
    activeChatNpcId = null;
    callbacks.onNpcChat?.(null);
    worldEnv.setActiveTrial(null, 0);
    worldEnv.setCompletedQuests(saveState.completedQuests);

    currentInterior =
      HOUSE_DOORS.find(
        (d) =>
          Math.hypot(
            saveState.playerPos.x - d.interiorCenterX,
            saveState.playerPos.z - d.interiorCenterZ,
          ) < 12,
      ) ?? null;

    scene.background = currentInterior ? indoorBgColor : skyColor;
    scene.fog = currentInterior ? indoorFog : outdoorFog;
    applyInteriorLighting();

    playerPos.set(
      saveState.playerPos.x,
      getGroundY(saveState.playerPos.x, saveState.playerPos.z),
      saveState.playerPos.z,
    );
    playerYaw = saveState.playerYaw;
    targetCameraYaw = saveState.cameraYaw;
    cameraYaw = saveState.cameraYaw;
    chaseStrength = 0;
    autoCamVel = 0;
    backWalkTimer = 0;
    pendingDoorAction = null;
    callbacks.onDoorTransition?.(false);
    verticalVel = 0;
    isGrounded = true;

    collectibles.markCollected(saveState.collectedIds);
    babyBunnies.syncRescued(saveState.rescuedBabies);
    costumeBubbles.syncUnlocked(new Set(saveState.unlockedCostumes));
    villageProjects.syncBuilt(saveState.builtProjects);
    setGardenGrowthSpeed(saveState.builtProjects.includes('greenhouse') ? 1 / 0.7 : 1);
    burrowGarden.syncState(saveState.garden, Date.now());
    worldEvents.cancelHideAndSeek();
    reactiveWorld.resetCrates();
    bunny.applyAppearance(saveState.appearance);
    bunnyAudio.updateSettings(saveState.settings);
    saveGameData(saveState);
    computeDesiredCamPos(_camTarget, _desiredCamPos, 0.016, true);
    camera.position.copy(_desiredCamPos);
    camera.lookAt(_camTarget);
    pushHudSnapshot(false);
    checkWelcomeBackGarden();
  };

  return {
    setPaused: (nextPaused) => {
      paused = nextPaused;
      if (nextPaused) {
        keys.clear();
        virtualMoveX = 0;
        virtualMoveY = 0;
        virtualSprint = false;
        isDragging = false;
        lookTouchId = null;
      }
    },
    setAppearance: (appearance) => {
      saveState.appearance = { ...appearance };
      bunny.applyAppearance(appearance);
      persistProgress(true);
    },
    setSettings: (settings) => {
      saveState.settings = { ...settings };
      bunnyAudio.updateSettings(settings);
      worldEnv.setGrassSway(settings.swayingGrassEnabled !== false);
      persistProgress(false);
    },
    setVirtualMove: (x, y, sprint = false) => {
      virtualMoveX = THREE.MathUtils.clamp(x, -1, 1);
      virtualMoveY = THREE.MathUtils.clamp(y, -1, 1);
      virtualSprint = sprint;
    },
    setTrackedGoal: (goalId: string | null) => {
      saveState.trackedGoalId = goalId;
      persistProgress(false);
      pushHudSnapshot(false);
    },
    triggerJump: () => {
      if (paused) return;
      bunnyAudio.unlock();
      if (ridingBoat) boats.pulseBoost();
      else jumpBufferTimer = 0.14;
    },
    triggerInteract: () => {
      if (paused) return;
      bunnyAudio.unlock();
      handleInteract();
    },
    talkToNpc: (npcId: string) => {
      if (paused) return;
      bunnyAudio.unlock();
      const def = NPCS.find((n) => n.id === npcId);
      if (def) {
        talkToNpcDef(def);
      }
    },
    deliverOrder: (order) => completeOrder(order),
    deliverAllReadyOrders: () => deliverAllReadyOrders(),
    selectActiveOrder,
    recordBrigadeResult: (scoreEarned: number, xpEarned: number, bonusCarrots = 0, bossesBeaten = 0) => {
      if (bossesBeaten > 0) {
        // beating a boss earns a piece of furniture, mailed to the burrow
        const b = normalizeBurrow(saveState.burrow);
        const wins = b.rewardsClaimed.filter((k) => k.startsWith('boss_')).length;
        const itemId = BRIGADE_BOSS_ITEMS[wins % BRIGADE_BOSS_ITEMS.length];
        const day = burrowDay();
        b.rewardsClaimed.push(`boss_${Date.now()}`);
        sendBurrowMail(b, { from: 'Bunny Brigade HQ', text: `Boss defeated! The squad found this in the gnome's loot. It's waiting in your mailbox.`, itemId }, day);
        saveState.burrow = b;
        emitToast({ kind: 'quest', title: 'Furniture reward!', subtitle: `${FURNITURE_BY_ID[itemId]?.name ?? 'A gift'} was mailed to your burrow.` });
      }
      const safeScore = Math.max(0, Math.round(scoreEarned));
      const safeXp = Math.max(0, Math.round(xpEarned));
      const safeCarrots = Math.max(0, Math.round(bonusCarrots * (saveState.builtProjects.includes('pond_gazebo') ? 1.25 : 1)));
      const isNewBest = safeScore > saveState.brigadeBestScore;
      if (isNewBest) {
        saveState.brigadeBestScore = safeScore;
      }
      if (safeCarrots > 0) saveState.carrots += safeCarrots;
      if (safeScore > 0) awardScore(safeScore);
      if (safeXp > 0) awardXp(safeXp, true);
      const totalSquad =
        2 +
        saveState.rescuedBabies.length +
        (saveState.brigadeUpgrades?.recruits ?? 0) * 2 +
        (isFullSunflowerGarden(saveState.garden, Date.now()) ? 1 : 0);
      emitToast({
        kind: 'trial',
        title: isNewBest ? `Bunny Brigade Record: ${safeScore}!` : `Bunny Brigade Complete!`,
        subtitle: `+${safeXp} XP · +${safeScore} pts${safeCarrots > 0 ? ` · +${safeCarrots} Carrots` : ''} · Squad: ${totalSquad}`,
      });
      persistProgress(true);
      pushHudSnapshot(false);
    },
    buyBrigadeUpgrade: (key: keyof BrigadeUpgrades) => {
      const curLvl = saveState.brigadeUpgrades[key] ?? 0;
      if (curLvl >= 5) return false;
      const cost = BRIGADE_UPGRADE_COSTS[key][curLvl];
      const isGolden = key === 'recruits';
      if (isGolden) {
        if (saveState.goldenCarrots < cost) return false;
        saveState.goldenCarrots -= cost;
      } else {
        if (saveState.carrots < cost) return false;
        saveState.carrots -= cost;
      }
      saveState.brigadeUpgrades = {
        ...saveState.brigadeUpgrades,
        [key]: curLvl + 1,
      };
      persistProgress(true);
      pushHudSnapshot(false);
      return true;
    },
    buildVillageProject: (projectId: VillageProjectId) => {
      if (saveState.builtProjects.includes(projectId)) return false;
      const def = VILLAGE_PROJECTS.find((p) => p.id === projectId);
      if (!def || !canAffordCost(def.cost)) return false;
      spendCost(def.cost);
      saveState.builtProjects = [...saveState.builtProjects, projectId];
      villageProjects.syncBuilt(saveState.builtProjects);
      setGardenGrowthSpeed(saveState.builtProjects.includes('greenhouse') ? 1 / 0.7 : 1);
      bunnyAudio.playRescueChime();
      if (!currentInterior) {
        collectibles.spawnEffectBurst(
          def.x,
          getTerrainHeight(def.x, def.z) + 1.2,
          def.z,
          'golden_carrot',
          24,
        );
      }
      awardScore(def.scoreReward);
      const leveledUp = awardXp(def.xpReward, true);
      emitToast({
        kind: 'quest',
        title: leveledUp
          ? `Built ${def.name}! · Level ${saveState.level}!`
          : `Built ${def.name}!`,
        subtitle: `${def.perkLabel} (+${def.xpReward} XP · +${def.scoreReward} pts)`,
      });
      persistProgress(true);
      pushHudSnapshot(false);
      return true;
    },
    plantGardenSeed,
    waterGardenPatch,
    harvestGardenPatch,
    buyGardenSeed,
    unlockGardenPatches,
    startHideAndSeek: () => {
      const started = worldEvents.startHideAndSeek(saveState.rescuedBabies);
      if (!started) return false;
      saveState.trackedGoalId = 'active_hide_seek';
      bunnyAudio.playRescueChime();
      emitToast({
        kind: 'rescue',
        title: `Hide & Seek Started in ${started.regionName}!`,
        subtitle: `${started.hiderNames.join(', ')} ran off to hide—follow the compass & clues!`,
      });
      pushHudSnapshot(false);
      return true;
    },
    cancelHideAndSeek: () => {
      worldEvents.cancelHideAndSeek();
      if (saveState.trackedGoalId === 'active_hide_seek') {
        saveState.trackedGoalId = null;
      }
      pushHudSnapshot(false);
    },
    triggerWorldEvent: (kind?: WorldEventKind) => {
      worldEvents.triggerNextWorldEvent(kind);
      saveState.trackedGoalId = 'active_world_event';
      pushHudSnapshot(false);
    },
    commitBurrow: (next, cost = {}) => {
      const c = Math.round(cost.carrots ?? 0);
      const g = Math.round(cost.golden ?? 0);
      if (c > 0 && saveState.carrots < c) return false;
      if (g > 0 && saveState.goldenCarrots < g) return false;
      saveState.carrots = Math.max(0, saveState.carrots - c);
      saveState.goldenCarrots = Math.max(0, saveState.goldenCarrots - g);
      saveState.burrow = JSON.parse(JSON.stringify(next));
      if (cost.xp) awardXp(cost.xp);
      worldEnv.setBurrowPlaque?.(!!saveState.burrow?.rewardsClaimed.includes('rate_A'));
      persistProgress(true);
      pushHudSnapshot(false);
      return true;
    },
    commitFishing: (next, change = {}) => {
      const d = (v?: number) => Math.round(v ?? 0);
      const c = d(change.carrots), g = d(change.golden), b = d(change.berries), cl = d(change.clovers);
      if (saveState.carrots + c < 0 || saveState.goldenCarrots + g < 0 || saveState.berries + b < 0 || saveState.clovers + cl < 0) return false;
      saveState.carrots += c;
      saveState.goldenCarrots += g;
      saveState.berries += b;
      saveState.clovers += cl;
      saveState.fishing = normalizeFishing(JSON.parse(JSON.stringify(next)));
      if (change.xp) awardXp(change.xp, true);
      if (saveState.burrow) {
        const burrow = saveState.burrow;
        for (const id of change.furnitureIds ?? []) if (FURNITURE_BY_ID[id]) {
          burrow.inventory[id] = (burrow.inventory[id] ?? 0) + 1;
          if (!burrow.catalog.includes(id)) burrow.catalog.push(id);
        }
        burrow.aquariumBonus = aquariumBonus(saveState.fishing);
      }
      if (change.costumeKey) {
        const def = getCostumeBubbleByKey(change.costumeKey);
        if (def) handlePopCostumeBubble(def);
      }
      if (change.toast) emitToast({ kind: 'info', ...change.toast });
      persistProgress(true);
      pushHudSnapshot(false);
      return true;
    },
    executeMerchantTrade: (offer: MerchantTradeOffer) => {
      if (!canAffordCost(offer.cost)) return false;
      spendCost(offer.cost);
      if (offer.reward.goldenCarrots) saveState.goldenCarrots += offer.reward.goldenCarrots;
      if (offer.reward.clovers) saveState.clovers += offer.reward.clovers;
      if (offer.reward.carrots) saveState.carrots += offer.reward.carrots;
      if (offer.reward.score) awardScore(offer.reward.score);
      if (offer.reward.xp) awardXp(offer.reward.xp, true);
      saveState.eventsCompleted += 1;
      bunnyAudio.playUnlock();
      collectibles.spawnEffectBurst(playerPos.x, playerPos.y + 0.8, playerPos.z, 'golden_carrot', 16);
      emitToast({
        kind: 'golden',
        title: `Pippin's Swap: ${offer.title}!`,
        subtitle: offer.rewardLabel,
      });
      persistProgress(true);
      pushHudSnapshot(false);
      return true;
    },
    regrowCountryside,
    getSaveData: () => {
      saveState.playerPos = {
        x: Number(playerPos.x.toFixed(2)),
        y: Number(playerPos.y.toFixed(2)),
        z: Number(playerPos.z.toFixed(2)),
      };
      saveState.playerYaw = Number(playerYaw.toFixed(3));
      saveState.cameraYaw = Number(cameraYaw.toFixed(3));
      return structuredClone(saveState);
    },
    loadSave: (nextSave: SaveData) => {
      applyLoadedSave(nextSave);
    },
    saveNow: () => {
      const ts = persistProgress(true);
      pushHudSnapshot(false);
      return ts;
    },
    resetProgress: () => {
      const fresh = clearSaveData(saveState.slotId, saveState.slotName);
      applyLoadedSave(fresh);
      return structuredClone(saveState);
    },
    requestPointerLock: () => {
      bunnyAudio.unlock();
      if (renderer.domElement.requestPointerLock) {
        try {
          renderer.domElement.requestPointerLock();
        } catch {
          // Pointer lock optional
        }
      }
    },
    triggerSqueak,
    dispose: () => {
      disposed = true;
      fishingWorld.dispose();
      boats.dispose();
      orchard.dispose();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      clearTimeout(welcomeBackTimer);
      persistProgress(true);

      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('touchstart', onTouchStart);
      renderer.domElement.removeEventListener('touchmove', onTouchMove);
      renderer.domElement.removeEventListener('touchend', onTouchEnd);
      renderer.domElement.removeEventListener('touchcancel', onTouchEnd);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      composer?.dispose();
      bunny.dispose();
      npcs.dispose();
      babyBunnies.dispose();
      costumeBubbles.dispose();
      reactiveWorld.dispose();
      villageProjects.dispose();
      burrowGarden.dispose();
      worldEvents.dispose();
      collectibles.dispose();
      interiors.dispose();
      worldEnv.dispose();
      materials.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
