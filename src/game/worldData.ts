import {
  BabyBunnyDef,
  CollectibleDef,
  CountrysideQuestDef,
  LandmarkDef,
  NpcDef,
  QuestCost,
  RegionId,
  TrialCourseDef,
} from './types';
import { APPLE_TREES } from './orchard';
import { unwarpPoint, warpInPlace, warpPoint } from './layoutWarp';
import { DROP_INDEX, RIVER, RIVER_COLLIDERS, crossingDeckY, initRiver, riverAt, riverInfluence, shapeRiverTerrain } from './river';

export const WORLD_PLAYABLE_RADIUS = 172;
export const WORLD_MESH_SIZE = 420;

export interface StaticCollider {
  x: number;
  z: number;
  radius: number;
}

export interface BuildingPlacement {
  id: string;
  kind:
    | 'burrow'
    | 'cottage'
    | 'stall'
    | 'well'
    | 'signpost'
    | 'windmill'
    | 'order_board'
    | 'regrow_bell'
    | 'brigade_post'
    | 'furniture_shop';
  x: number;
  z: number;
  rotation: number;
  scale?: number;
  roofColor?: string;
  label?: string;
}

export interface TreePlacement {
  x: number;
  z: number;
  scale: number;
  kind: 'oak' | 'pine' | 'blossom';
  tint: number;
}

export interface RockPlacement {
  x: number;
  z: number;
  scale: number;
  rotY: number;
}

export interface MushroomPlacement {
  id: string;
  x: number;
  z: number;
  scale: number;
  color: 'red' | 'amber' | 'cream';
}

export interface ShrubPlacement {
  x: number;
  z: number;
  scale: number;
  hasBerries: boolean;
  tint: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth stream centerline X as a function of Z
export function getStreamCenterX(z: number): number {
  return 26 + Math.sin(z * 0.045) * 9 + Math.cos(z * 0.02) * 4;
}

// Main bridge at z = -4 and northern orchard bridge at z = -46 (authored coords),
// placed in the world through the downtown spread (layoutWarp.ts)
const OLD_BRIDGE_Z = -4;
const OLD_BRIDGE_X = getStreamCenterX(OLD_BRIDGE_Z);
const OLD_NORTH_BRIDGE_Z = -46;
const OLD_NORTH_BRIDGE_X = getStreamCenterX(OLD_NORTH_BRIDGE_Z);
const _mainBridge = warpPoint(OLD_BRIDGE_X, OLD_BRIDGE_Z);
const _northBridge = warpPoint(OLD_NORTH_BRIDGE_X, OLD_NORTH_BRIDGE_Z);
export const BRIDGE_Z = _mainBridge.z;
export const BRIDGE_X = _mainBridge.x;
export const NORTH_BRIDGE_Z = _northBridge.z;
export const NORTH_BRIDGE_X = _northBridge.x;

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 0.0001) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** Path factor in world coordinates (paths are authored in pre-spread coordinates). */
export function getPathFactor(x: number, z: number): number {
  const o = unwarpPoint(x, z);
  return oldPathFactor(o.x, o.z);
}

// Signed distance factor to main dirt paths (returns 1 on center of path, 0 away)
function oldPathFactor(x: number, z: number): number {
  const dVillage = Math.hypot(x - 0, z - -7);
  const pathToSquare =
    Math.abs(x) < 3.4 && z >= -14 && z <= 15 ? Math.max(0, 1 - Math.abs(x) / 3.4) : 0;

  const meadowSplineZ = -5 + Math.sin(x * 0.08) * 3.5;
  const distToEastWestPath =
    x >= -19 && x <= 84 ? Math.abs(z - meadowSplineZ) : 999;
  const pathEastWest = Math.max(0, 1 - distToEastWestPath / 3.0);

  const dx = -34;
  const dz = -44;
  const lenSq = dx * dx + dz * dz;
  const t = Math.max(0, Math.min(1, ((x - -4) * dx + (z - -10) * dz) / lenSq));
  const px = -4 + dx * t + Math.sin(t * Math.PI * 2) * 2.5;
  const pz = -10 + dz * t;
  const distWoodsPath = Math.hypot(x - px, z - pz);
  const pathWoods = Math.max(0, 1 - distWoodsPath / 2.7);

  // Path 4: Northeast path across North Bridge into Blossom Orchard & Windmill
  const dOrchard1 = distToSegment(x, z, 11, -12, OLD_NORTH_BRIDGE_X, OLD_NORTH_BRIDGE_Z);
  const dOrchard2 = distToSegment(x, z, OLD_NORTH_BRIDGE_X, OLD_NORTH_BRIDGE_Z, 80, -44);
  const pathOrchard = Math.max(0, 1 - Math.min(dOrchard1, dOrchard2) / 2.7);

  // Path 5: Southwest path from village toward Starlight Ridge & Observatory
  const dRidge = distToSegment(x, z, -9, 6, -54, 62);
  const pathRidge = Math.max(0, 1 - dRidge / 2.7);

  // Spacious open Cloverfield Square cobblestone plaza around the Stone Well (0, -7)
  const villagePlaza = Math.max(0, 1 - Math.max(0, dVillage - 9.2) / 3.6);

  return Math.min(
    1,
    Math.max(pathToSquare, pathEastWest, pathWoods, pathOrchard, pathRidge, villagePlaza),
  );
}

export const POND_CENTER = { x: 10, z: 42 };
export const POND_RADIUS = 10.6;
export const POND_ISLAND_RADIUS = 3.75;
export const POND_WATER_DROP = -0.18;
export const POND_STEPPING_STONES: Array<{ x: number; z: number; radius: number }> = [
  { x: 10.0, z: 33.4, radius: 1.25 },
  { x: 10.7, z: 36.0, radius: 1.25 },
];

export const ROCK_PILLAR = {
  x: -46,
  z: -34,
  radius: 2.35,
  extraHeight: 3.25,
};

export const HOP_ROCKS: Array<{ x: number; z: number; radius: number; height: number }> = [
  { x: 59.5, z: 34.5, radius: 1.65, height: 1.15 },
  { x: 66.5, z: -62.0, radius: 1.65, height: 1.15 },
  { x: -70.0, z: 72.0, radius: 1.75, height: 1.25 },
];

export const BABY_HIDING_BUSHES: Array<{ x: number; z: number; scale: number; hasBerries: boolean }> = [
  { x: -6.8, z: 9.2, scale: 1.35, hasBerries: true },
  { x: 38.0, z: 26.0, scale: 1.4, hasBerries: true },
  { x: -31.0, z: -56.0, scale: 1.4, hasBerries: false },
  { x: 57.0, z: -31.5, scale: 1.38, hasBerries: true },
  { x: -39.0, z: 58.0, scale: 1.4, hasBerries: true },
];

// Spread the authored positions above into world positions
warpInPlace(POND_CENTER);
POND_STEPPING_STONES.forEach((p) => warpInPlace(p));
warpInPlace(ROCK_PILLAR);
HOP_ROCKS.forEach((p) => warpInPlace(p));
BABY_HIDING_BUSHES.forEach((p) => warpInPlace(p));

export interface WaterfallDef {
  id: string;
  name: string;
  region: RegionId;
  x: number;
  z: number;
  rotation: number; // Direction the waterfall curtain faces (+Z local)
  alcoveX: number; // Walkable hollow cove right behind the falling water curtain
  alcoveZ: number;
  poolX: number;
  poolZ: number;
}

export const WATERFALLS: WaterfallDef[] = [
  {
    id: 'brook_falls',
    name: 'Brook Falls',
    region: 'meadows',
    x: 40.5,
    z: 36.0,
    rotation: -Math.PI * 0.65,
    alcoveX: 40.5 - Math.sin(-Math.PI * 0.65) * 0.4,
    alcoveZ: 36.0 - Math.cos(-Math.PI * 0.65) * 0.4,
    poolX: 40.5 + Math.sin(-Math.PI * 0.65) * 3.1,
    poolZ: 36.0 + Math.cos(-Math.PI * 0.65) * 3.1,
  },
  {
    id: 'starlight_falls',
    name: 'Starlight Cascade',
    region: 'ridge',
    x: -44.5,
    z: 73.5,
    rotation: Math.PI * 0.78,
    alcoveX: -44.5 - Math.sin(Math.PI * 0.78) * 0.4,
    alcoveZ: 73.5 - Math.cos(Math.PI * 0.78) * 0.4,
    poolX: -44.5 + Math.sin(Math.PI * 0.78) * 3.1,
    poolZ: 73.5 + Math.cos(Math.PI * 0.78) * 3.1,
  },
];

export const HOLLOW_LOG = {
  x: -32.0,
  z: -35.5,
  rotation: 0.42,
  length: 7.4,
  radius: 1.65,
};

warpInPlace(HOLLOW_LOG);

export interface RooftopPadDef {
  id: string;
  buildingId: string;
  x: number;
  z: number;
  radius: number;
  roofHeight: number;
}

export const ROOFTOP_PADS: RooftopPadDef[] = [
  { id: 'roof_burrow', buildingId: 'player_burrow', x: 0, z: 17.6, radius: 3.1, roofHeight: 3.85 },
  { id: 'roof_poppy', buildingId: 'poppy_cottage', x: -21, z: -1, radius: 2.75, roofHeight: 6.25 },
  { id: 'roof_hazel', buildingId: 'hazel_bakery', x: 19.5, z: -16.5, radius: 2.9, roofHeight: 6.55 },
  { id: 'roof_millhouse', buildingId: 'millhouse_loft', x: 78, z: -42, radius: 2.9, roofHeight: 6.55 },
  {
    id: 'roof_observatory',
    buildingId: 'starlight_observatory',
    x: -54,
    z: 62,
    radius: 2.9,
    roofHeight: 6.45,
  },
];
ROOFTOP_PADS.forEach((p) => warpInPlace(p as unknown as Record<string, unknown>));

export interface BreakablePropDef {
  id: string;
  kind: 'crate' | 'barrel';
  x: number;
  z: number;
  rotY: number;
  carrots: number;
}

export const BREAKABLE_CRATES: BreakablePropDef[] = [
  // Cloverfield Village (spaced neatly along cottage/stall edges)
  { id: 'crate_v1', kind: 'crate', x: 17.6, z: 6.2, rotY: 0.35, carrots: 3 },
  { id: 'barrel_v2', kind: 'barrel', x: 18.2, z: 4.3, rotY: 0.1, carrots: 2 },
  { id: 'crate_v3', kind: 'crate', x: -14.8, z: -18.0, rotY: 0.65, carrots: 3 },
  { id: 'barrel_v4', kind: 'barrel', x: 22.8, z: -12.8, rotY: 0.2, carrots: 3 },
  { id: 'crate_v5', kind: 'crate', x: -16.0, z: 2.0, rotY: -0.4, carrots: 2 },
  // Buttercup Meadows (inner + outer farmstead)
  { id: 'crate_m1', kind: 'crate', x: 35.5, z: -2.0, rotY: 0.25, carrots: 3 },
  { id: 'barrel_m2', kind: 'barrel', x: 42.5, z: 12.0, rotY: 0.5, carrots: 3 },
  { id: 'crate_m3', kind: 'crate', x: 49.5, z: 7.5, rotY: -0.3, carrots: 2 },
  { id: 'barrel_m4', kind: 'barrel', x: 61.5, z: 22.0, rotY: 0.8, carrots: 3 },
  { id: 'crate_m5', kind: 'crate', x: 76.0, z: 42.0, rotY: 0.15, carrots: 4 },
  { id: 'barrel_m6', kind: 'barrel', x: 96.0, z: 26.0, rotY: 0.7, carrots: 4 },
  { id: 'crate_m7', kind: 'crate', x: 108.0, z: 54.0, rotY: -0.2, carrots: 4 },
  { id: 'barrel_m8', kind: 'barrel', x: 54.0, z: 92.0, rotY: 0.4, carrots: 4 },
  // Whispering Woods (inner + deep outer grove)
  { id: 'crate_w1', kind: 'crate', x: -25.0, z: -34.0, rotY: 0.42, carrots: 3 },
  { id: 'barrel_w2', kind: 'barrel', x: -41.0, z: -46.5, rotY: 0.12, carrots: 3 },
  { id: 'crate_w3', kind: 'crate', x: -49.0, z: -38.0, rotY: -0.5, carrots: 2 },
  { id: 'crate_w4', kind: 'crate', x: -74.0, z: -66.0, rotY: 0.22, carrots: 4 },
  { id: 'barrel_w5', kind: 'barrel', x: -94.0, z: -46.0, rotY: 0.65, carrots: 4 },
  { id: 'crate_w6', kind: 'crate', x: -56.0, z: -96.0, rotY: -0.3, carrots: 4 },
  // Blossom Orchard (inner + outer hillside)
  { id: 'crate_o1', kind: 'crate', x: 52.0, z: -46.0, rotY: 0.2, carrots: 3 },
  { id: 'barrel_o2', kind: 'barrel', x: 74.0, z: -36.5, rotY: 0.7, carrots: 3 },
  { id: 'crate_o3', kind: 'crate', x: 85.0, z: -49.5, rotY: -0.25, carrots: 3 },
  { id: 'barrel_o4', kind: 'barrel', x: 106.0, z: -42.0, rotY: 0.5, carrots: 4 },
  { id: 'crate_o5', kind: 'crate', x: 74.0, z: -94.0, rotY: 0.1, carrots: 4 },
  { id: 'barrel_o6', kind: 'barrel', x: 46.0, z: -102.0, rotY: -0.4, carrots: 4 },
  // Starlight Ridge (inner + outer alpine rim)
  { id: 'barrel_r1', kind: 'barrel', x: -29.0, z: 34.0, rotY: 0.4, carrots: 3 },
  { id: 'crate_r2', kind: 'crate', x: -47.5, z: 58.0, rotY: -0.18, carrots: 3 },
  { id: 'barrel_r3', kind: 'barrel', x: -60.0, z: 68.0, rotY: 0.6, carrots: 2 },
  { id: 'crate_r4', kind: 'crate', x: -84.0, z: 82.0, rotY: 0.3, carrots: 4 },
  { id: 'barrel_r5', kind: 'barrel', x: -98.0, z: 48.0, rotY: -0.2, carrots: 4 },
  { id: 'crate_r6', kind: 'crate', x: -42.0, z: 104.0, rotY: 0.55, carrots: 4 },
  { id: 'barrel_r7', kind: 'barrel', x: 8.0, z: 108.0, rotY: 0.15, carrots: 4 },
];
BREAKABLE_CRATES.forEach((p) => warpInPlace(p as unknown as Record<string, unknown>));

/** How much river is here: 0 on dry ground, rising across the banks and water (keeps props out). */
export function getStreamDepth(x: number, z: number): number {
  return riverInfluence(x, z);
}

export function getPondOffset(x: number, z: number): number {
  const d = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
  if (d >= POND_RADIUS) return 0;
  // Outer rim slope down into pond basin
  const outerT = Math.min(1, Math.max(0, (POND_RADIUS - d) / 3.0));
  const basinDepth = outerT * outerT * (3 - 2 * outerT) * 1.25;
  // Central grassy island rising gently out of the water
  const islandT = Math.min(1, Math.max(0, (POND_ISLAND_RADIUS + 1.5 - d) / 1.9));
  const islandLift = islandT * islandT * (3 - 2 * islandT) * 1.68;
  return -basinDepth + islandLift;
}

// Base smooth countryside height without pond carve (used to anchor flat pond water surface).
// Takes world coordinates; the hills themselves are authored in pre-spread coordinates.
function getBaseTerrainHeight(wx: number, wz: number): number {
  const { x, z } = unwarpPoint(wx, wz);
  const distOrigin = Math.hypot(x, z);
  const villageFlatten = Math.min(1, Math.max(0, (distOrigin - 15) / 18));

  const rolling =
    Math.sin(x * 0.042) * Math.cos(z * 0.042) * 2.1 +
    Math.sin(x * 0.09 + 1.2) * Math.sin(z * 0.075) * 0.75 +
    Math.cos((x + z) * 0.025) * 1.3;

  // Buttercup Meadows sunny overlook hill on east
  const eastHillDist = Math.hypot(x - 66, z - 24);
  const eastHill = Math.max(0, 1 - eastHillDist / 28);
  const hillBump = eastHill * eastHill * 5.2;

  // Whispering Woods elevated mossy ridge on northwest
  const woodsDist = Math.hypot(x - -52, z - -56);
  const woodsBump = Math.max(0, 1 - woodsDist / 34) * 3.4;

  // Starlight Ridge scenic overlook plateau on southwest
  const ridgeDist = Math.hypot(x - -56, z - 66);
  const ridgeHill = Math.max(0, 1 - ridgeDist / 36);
  const ridgeBump = ridgeHill * ridgeHill * 6.2;

  // Blossom Orchard gentle sunlit terrace on northeast + Windmill Hill crest
  const orchardDist = Math.hypot(x - 74, z - -48);
  const orchardHill = Math.max(0, 1 - orchardDist / 34);
  const orchardBump = orchardHill * orchardHill * 2.8;

  const windmillCrestDist = Math.hypot(x - 96, z - -60);
  const windmillCrest = Math.max(0, 1 - windmillCrestDist / 12.5);
  const windmillCrestBump = windmillCrest * windmillCrest * 3.85;

  // Outer valley rim rising gently outside playable radius
  const rimStart = WORLD_PLAYABLE_RADIUS - 6;
  const rimDist = Math.max(0, distOrigin - rimStart);
  const rimHeight = Math.pow(rimDist * 0.14, 1.55) * 1.8;

  // Bramble Falls bluff (NW): the western backwater climbs up here and pours off the lip
  const fallsDist = Math.hypot(x - -108, z - -63);
  const fallsHill = Math.max(0, 1 - fallsDist / 30);
  const fallsBump = fallsHill * fallsHill * (3 - 2 * fallsHill) * 7.0;
  // Bramble highlands around the plunge pool and the western woods
  const highDist = Math.hypot(x - -86, z - -78);
  const highHill = Math.max(0, 1 - highDist / 28);
  const highBump = highHill * highHill * (3 - 2 * highHill) * 3.0;
  // gentle rise north of the village where the river bends round
  const northDist = Math.hypot(x - 14, z - -66);
  const northHill = Math.max(0, 1 - northDist / 17);
  const northBump = northHill * northHill * (3 - 2 * northHill) * 2.2;
  // low meadow knoll by Rapids Run
  const knollDist = Math.hypot(x - 38, z - 94);
  const knollHill = Math.max(0, 1 - knollDist / 16);
  const knollBump = knollHill * knollHill * (3 - 2 * knollHill) * 1.4;

  // Glowcap Hill: the river runs through a mushroom-lit tunnel under it (south)
  const tunnelDist = Math.hypot((x - -44) * 0.8, z - 118);
  const tunnelHill = Math.max(0, 1 - tunnelDist / 17);
  const tunnelBump = tunnelHill * tunnelHill * (3 - 2 * tunnelHill) * 7.5;

  return (
    rolling * villageFlatten +
    fallsBump +
    highBump +
    northBump +
    knollBump +
    tunnelBump +
    hillBump +
    woodsBump +
    ridgeBump +
    orchardBump +
    windmillCrestBump +
    rimHeight
  );
}

export function getPondWaterY(): number {
  return getBaseTerrainHeight(POND_CENTER.x, POND_CENTER.z) + POND_WATER_DROP;
}

initRiver(getBaseTerrainHeight, WORLD_MESH_SIZE, {
  x: POND_CENTER.x,
  z: POND_CENTER.z,
  r: POND_RADIUS,
  y: getBaseTerrainHeight(POND_CENTER.x, POND_CENTER.z) + POND_WATER_DROP,
});

// Smooth level grassy plateaus under hillside houses, windmill, barn, burrow garden, and hollow log glade
const BUILDING_TERRACES: Array<{ x: number; z: number; innerR: number; outerR: number }> = [
  { x: 0, z: 17, innerR: 5.5, outerR: 11.0 }, // Home Burrow
  { x: -10.8, z: 17.5, innerR: 6.2, outerR: 11.5 }, // Your Burrow Garden
  { x: -21, z: -1, innerR: 5.2, outerR: 10.5 }, // Poppy's Garden Cottage
  { x: 19.5, z: -16.5, innerR: 5.2, outerR: 10.5 }, // Hazel's Bakery
  { x: -21, z: -20, innerR: 5.2, outerR: 10.5 }, // Oliver's Den
  { x: 78, z: -42, innerR: 6.0, outerR: 13.0 }, // Windmill Millhouse
  { x: -54, z: 62, innerR: 6.5, outerR: 14.5 }, // Barnaby's Observatory & front terrace
  { x: 92, z: -52, innerR: 5.2, outerR: 12.0 }, // Distant Windmill
  { x: 84, z: 36, innerR: 7.4, outerR: 15.0 }, // Meadow Barn & Silo
  { x: HOLLOW_LOG.x, z: HOLLOW_LOG.z, innerR: 4.4, outerR: 9.0 }, // Hollow Mossy Log glade
];
// (the last entry already uses the hollow log's world position)
BUILDING_TERRACES.slice(0, -1).forEach((p) => warpInPlace(p));

// Continuous world terrain height function
export function getTerrainHeight(x: number, z: number): number {
  let h = getBaseTerrainHeight(x, z);

  // Smoothly level hillside pads beneath cottages, observatory, windmill, barn & hollow log
  for (let i = 0; i < BUILDING_TERRACES.length; i++) {
    const pad = BUILDING_TERRACES[i];
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < pad.outerR) {
      const padH = getBaseTerrainHeight(pad.x, pad.z);
      if (d <= pad.innerR) {
        h = padH;
      } else {
        const t = (pad.outerR - d) / (pad.outerR - pad.innerR);
        const smooth = t * t * (3 - 2 * t);
        h = h * (1 - smooth) + padH * smooth;
      }
    }
  }

  // Flatten pond basin slightly toward POND_CENTER terrain reference before applying pond carve
  const dPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
  if (dPond < POND_RADIUS + 2.5) {
    const pondBase = getBaseTerrainHeight(POND_CENTER.x, POND_CENTER.z);
    const blend = Math.max(0, 1 - Math.max(0, dPond - POND_RADIUS) / 2.5);
    h = h * (1 - blend) + pondBase * blend + getPondOffset(x, z);
  }

  return shapeRiverTerrain(x, z, h);
}

export function getRockPillarTopY(): number {
  return getTerrainHeight(ROCK_PILLAR.x, ROCK_PILLAR.z) + ROCK_PILLAR.extraHeight;
}

// Effective walkable ground height (includes bridges, pond stepping stones, hop rocks, bounce pillar, and rooftops when above eaves)
export function getWalkableHeight(x: number, z: number, actorY?: number): number {
  let h = getTerrainHeight(x, z);

  // Main Village-Meadows Footbridge
  if (Math.abs(z - BRIDGE_Z) < 2.2 && Math.abs(x - BRIDGE_X) < 5.6) {
    const t = Math.abs(x - BRIDGE_X) / 5.6;
    const arch = Math.cos(t * Math.PI * 0.5) * 1.35;
    const bridgeDeckY = getTerrainHeight(BRIDGE_X - 5.6, BRIDGE_Z) + 0.15 + arch;
    // swimmers and boats pass underneath
    if (actorY === undefined || actorY >= bridgeDeckY - 1.4) h = Math.max(h, bridgeDeckY);
  }
  // North Blossom Orchard Footbridge
  if (Math.abs(z - NORTH_BRIDGE_Z) < 2.2 && Math.abs(x - NORTH_BRIDGE_X) < 5.6) {
    const t = Math.abs(x - NORTH_BRIDGE_X) / 5.6;
    const arch = Math.cos(t * Math.PI * 0.5) * 1.35;
    const bridgeDeckY = getTerrainHeight(NORTH_BRIDGE_X - 5.6, NORTH_BRIDGE_Z) + 0.15 + arch;
    // swimmers and boats pass underneath
    if (actorY === undefined || actorY >= bridgeDeckY - 1.4) h = Math.max(h, bridgeDeckY);
  }

  // Bramble River footbridges & boat docks
  const deck = crossingDeckY(x, z, getTerrainHeight);
  if (deck !== null && (actorY === undefined || actorY >= deck - 1.4)) h = Math.max(h, deck);

  // Pond Stepping Stones
  const waterY = getPondWaterY();
  for (const st of POND_STEPPING_STONES) {
    if (Math.hypot(x - st.x, z - st.z) <= st.radius) {
      h = Math.max(h, waterY + 0.18);
    }
  }

  // Hoppable Scenic Rocks
  for (const hr of HOP_ROCKS) {
    const d = Math.hypot(x - hr.x, z - hr.z);
    if (d <= hr.radius) {
      const dome = Math.sqrt(Math.max(0, 1 - (d / (hr.radius + 0.15)) ** 2));
      h = Math.max(h, getTerrainHeight(hr.x, hr.z) + hr.height * (0.45 + 0.55 * dome));
    }
  }

  // Whispering Woods Bounce Rock Pillar
  if (Math.hypot(x - ROCK_PILLAR.x, z - ROCK_PILLAR.z) <= ROCK_PILLAR.radius) {
    h = Math.max(h, getRockPillarTopY());
  }

  // Walkable Cottage & Burrow Rooftop Pads (only active when actor is near/above rooftop level or placing static props)
  for (const pad of ROOFTOP_PADS) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d <= pad.radius) {
      const roofTop = getTerrainHeight(pad.x, pad.z) + pad.roofHeight - (d / pad.radius) * 0.38;
      if (actorY === undefined || actorY >= roofTop - 1.15) {
        h = Math.max(h, roofTop);
      }
    }
  }

  return h;
}

export function getRegionAt(wx: number, wz: number): { id: RegionId; name: string } {
  const { x, z } = unwarpPoint(wx, wz);
  return oldRegionAt(x, z);
}

function oldRegionAt(x: number, z: number): { id: RegionId; name: string } {
  if (x < -14 && z < -22) {
    return { id: 'woods', name: 'Whispering Woods' };
  }
  if (x > 20 && z < -22) {
    return { id: 'orchard', name: 'Blossom Orchard' };
  }
  if (x < -10 && z > 28) {
    return { id: 'ridge', name: 'Starlight Ridge' };
  }
  if (x > 19 || (z > 24 && x >= -10)) {
    return { id: 'meadows', name: 'Buttercup Meadows' };
  }
  return { id: 'village', name: 'Cloverfield Village' };
}

/** Oliver's Seed Shop / market stall (moved out a little so the square breathes). */
export const SEED_STALL_X = warpPoint(14.5, 4.5).x;
export const SEED_STALL_Z = warpPoint(14.5, 4.5).z;
/** Open lawns for the newer Village Builder projects (kept clear of trees & paths). */
export const PROJECT_SITES = {
  clock_tower: { x: 3.5, z: -25.0, r: 3.5 },
  carrot_windmill: { x: -28.0, z: 10.0, r: 4.5 },
  pond_gazebo: { x: -4.5, z: 44.0, r: 4.0 },
  bandstand: { x: 24.0, z: 10.5, r: 4.0 },
  greenhouse: { x: -4.0, z: 26.0, r: 4.0 },
  treehouse: { x: -27.0, z: -10.0, r: 4.5 },
};
Object.values(PROJECT_SITES).forEach((p) => warpInPlace(p));
export const ORDER_BOARD_POS = warpPoint(8.5, -18.0);
export const REGROW_BELL_POS = warpPoint(-11.5, -13.0);
export const BRIGADE_POST_POS = warpPoint(-11.0, 4.5);
export const CELEBRATION_CAKE_POS = warpPoint(5.0, -3.0);
export const RIDGE_CRYSTAL_ARCH_POS = { x: -62, z: 74 };
export const MEADOW_BARN_POS = { x: 84, z: 36 };

export const LANDMARKS: LandmarkDef[] = [
  {
    id: 'home_burrow',
    name: 'Your Home Burrow',
    region: 'village',
    x: 0,
    z: 15,
    radius: 9.0,
    xpReward: 75,
    description: 'Home sweet burrow, nestled into a mossy clover hill with a warm lantern, mailbox, and your very own garden.',
    interactHint: 'Step onto the mat to enter your cozy burrow',
  },
  {
    id: 'village_square',
    name: 'Cloverfield Square',
    region: 'village',
    x: 0,
    z: -7,
    radius: 12,
    xpReward: 50,
    description: 'The spacious sunlit heart of Cloverfield Village with a stone well, order board, and market stall.',
  },
  {
    id: 'brook_bridge',
    name: 'Babbling Brook Bridge',
    region: 'meadows',
    x: BRIDGE_X,
    z: BRIDGE_Z,
    radius: 7.5,
    xpReward: 50,
    description: 'An arched timber bridge linking Cloverfield Village to the sunny meadows.',
  },
  {
    id: 'carrot_patch',
    name: 'Sunny Carrot Gardens',
    region: 'meadows',
    x: 46,
    z: 10,
    radius: 10,
    xpReward: 50,
    description: 'Rows of freshly tended garden beds overflowing with crisp orange carrots.',
  },
  {
    id: 'sunflower_overlook',
    name: 'Buttercup Hill Overlook',
    region: 'meadows',
    x: 66,
    z: 24,
    radius: 11,
    xpReward: 75,
    description: 'A breezy hilltop carpeted in buttercups with a view across the whole valley.',
  },
  {
    id: 'whispering_edge',
    name: 'Whispering Woods Gate',
    region: 'woods',
    x: -36,
    z: -50,
    radius: 11,
    xpReward: 75,
    description: 'Towering mossy pines and giant glowing mushrooms mark the edge of Whispering Woods.',
  },
  {
    id: 'blossom_orchard',
    name: 'Blossom Orchard Bridge',
    region: 'orchard',
    x: NORTH_BRIDGE_X + 6,
    z: NORTH_BRIDGE_Z,
    radius: 10,
    xpReward: 75,
    description: 'Pink cherry-blossom petals drift across the northern brook crossing.',
  },
  {
    id: 'windmill_mill',
    name: 'Old Windmill Millhouse',
    region: 'orchard',
    x: 78,
    z: -42,
    radius: 11,
    xpReward: 90,
    description: 'A turning countryside windmill and warm timber millhouse smelling of cinnamon.',
  },
  {
    id: 'starlight_trail',
    name: 'Starlight Ridge Trail',
    region: 'ridge',
    x: -32,
    z: 38,
    radius: 10,
    xpReward: 75,
    description: 'A breezy mountain path lined with lavender wildflowers and crystal lanterns.',
  },
  {
    id: 'observatory_peak',
    name: "Barnaby's Observatory Peak",
    region: 'ridge',
    x: -54,
    z: 62,
    radius: 11,
    xpReward: 100,
    description: 'High atop Starlight Ridge stands Barnaby’s cozy stargazing cottage.',
  },
];
// bridge landmarks already use world bridge positions
LANDMARKS.forEach((l) => { if (l.id !== 'brook_bridge' && l.id !== 'blossom_orchard') warpInPlace(l as unknown as Record<string, unknown>); });

/** Burrow & Bough — Maple the Hedgehog's furniture shop (north-east of the square). */
export const FURNITURE_SHOP_POS = warpPoint(16.5, 13.5);
/** Where the player stands to shop (in front of Maple's counter). */
export const FURNITURE_SHOP_FRONT = { x: FURNITURE_SHOP_POS.x + Math.sin(-2.3) * 3.6, z: FURNITURE_SHOP_POS.z + Math.cos(-2.3) * 3.6 };

export const BUILDINGS: BuildingPlacement[] = [
  {
    id: 'player_burrow',
    kind: 'burrow',
    x: 0,
    z: 17,
    rotation: Math.PI,
    scale: 1.05,
    label: 'Home Burrow',
  },
  {
    id: 'poppy_cottage',
    kind: 'cottage',
    x: -21,
    z: -1,
    rotation: Math.PI * 0.42,
    scale: 1,
    roofColor: '#c96f4b',
    label: "Poppy's Garden Cottage",
  },
  {
    id: 'hazel_bakery',
    kind: 'cottage',
    x: 19.5,
    z: -16.5,
    rotation: -Math.PI * 0.35,
    scale: 1.05,
    roofColor: '#b55650',
    label: "Hazel's Bakery",
  },
  {
    id: 'oliver_cottage',
    kind: 'cottage',
    x: -21,
    z: -20,
    rotation: Math.PI * 0.18,
    scale: 0.95,
    roofColor: '#568c69',
    label: "Oliver's Den",
  },
  {
    id: 'millhouse_loft',
    kind: 'cottage',
    x: 78,
    z: -42,
    rotation: -Math.PI * 0.72,
    scale: 1.05,
    roofColor: '#d47c4a',
    label: 'Windmill Millhouse',
  },
  {
    id: 'starlight_observatory',
    kind: 'cottage',
    x: -54,
    z: 62,
    rotation: Math.PI * 0.72,
    scale: 1.05,
    roofColor: '#5a6cb5',
    label: "Barnaby's Observatory",
  },
  {
    id: 'market_stall',
    kind: 'stall',
    x: SEED_STALL_X,
    z: SEED_STALL_Z,
    rotation: -Math.PI * 0.62,
    scale: 1,
  },
  {
    id: 'village_well',
    kind: 'well',
    x: 0,
    z: -7,
    rotation: 0,
    scale: 1,
  },
  {
    id: 'village_signpost',
    kind: 'signpost',
    x: 6.2,
    z: -7.2,
    rotation: -0.35,
    scale: 1,
  },
  {
    id: 'order_board',
    kind: 'order_board',
    x: ORDER_BOARD_POS.x,
    z: ORDER_BOARD_POS.z,
    rotation: -0.45,
    scale: 1,
  },
  {
    id: 'regrow_bell',
    kind: 'regrow_bell',
    x: REGROW_BELL_POS.x,
    z: REGROW_BELL_POS.z,
    rotation: 0.35,
    scale: 1,
  },
  {
    id: 'brigade_post',
    kind: 'brigade_post',
    x: BRIGADE_POST_POS.x,
    z: BRIGADE_POST_POS.z,
    rotation: 0.45,
    scale: 1,
  },
  {
    id: 'furniture_shop',
    kind: 'furniture_shop',
    x: FURNITURE_SHOP_POS.x,
    z: FURNITURE_SHOP_POS.z,
    rotation: -2.3,
    scale: 1,
    label: 'Burrow & Bough',
  },
  {
    id: 'distant_windmill',
    kind: 'windmill',
    x: 92,
    z: -52,
    rotation: -0.6,
    scale: 1.35,
  },
];
// (stall, order board, bell, brigade post and furniture shop reuse already-placed positions)
{
  const placed = [
    [SEED_STALL_X, SEED_STALL_Z], [ORDER_BOARD_POS.x, ORDER_BOARD_POS.z], [REGROW_BELL_POS.x, REGROW_BELL_POS.z],
    [BRIGADE_POST_POS.x, BRIGADE_POST_POS.z], [FURNITURE_SHOP_POS.x, FURNITURE_SHOP_POS.z],
  ];
  BUILDINGS.forEach((b) => {
    if (placed.some(([x, z]) => x === b.x && z === b.z)) return;
    warpInPlace(b as unknown as Record<string, unknown>);
  });
}

function getBuildingDoorWorld(b: BuildingPlacement, localDoorZ: number) {
  const s = b.scale ?? 1;
  const x = b.x + Math.sin(b.rotation) * localDoorZ * s;
  const z = b.z + Math.cos(b.rotation) * localDoorZ * s;
  return { x, z };
}

const burrowDoor = getBuildingDoorWorld(BUILDINGS[0], 4.4);
const poppyDoor = getBuildingDoorWorld(BUILDINGS[1], 3.65);
const hazelDoor = getBuildingDoorWorld(BUILDINGS[2], 3.65);
const oliverDoor = getBuildingDoorWorld(BUILDINGS[3], 3.65);
const millhouseDoor = getBuildingDoorWorld(BUILDINGS[4], 3.65);
const observatoryDoor = getBuildingDoorWorld(BUILDINGS[5], 3.65);

export interface HouseDoorDef {
  id: string;
  name: string;
  description: string;
  outsideX: number;
  outsideZ: number;
  outsideYaw: number;
  interiorCenterX: number;
  interiorCenterZ: number;
  spawnX: number;
  spawnZ: number;
  exitDoorX: number;
  exitDoorZ: number;
  theme: 'burrow' | 'garden' | 'bakery' | 'explorer' | 'millhouse' | 'observatory';
  region: RegionId;
}

export const HOUSE_DOORS: HouseDoorDef[] = [
  {
    id: 'player_burrow',
    name: 'Your Cozy Burrow',
    description: 'Your warm underground home with a hearth, patchwork rug, and bookshelf.',
    outsideX: burrowDoor.x,
    outsideZ: burrowDoor.z,
    outsideYaw: BUILDINGS[0].rotation,
    interiorCenterX: 400,
    interiorCenterZ: 0,
    spawnX: 400,
    spawnZ: 4.5,
    exitDoorX: 400,
    exitDoorZ: 7.8,
    theme: 'burrow',
    region: 'village',
  },
  {
    id: 'poppy_cottage',
    name: "Poppy's Garden Cottage",
    description: 'Sunlit potting benches, terracotta flower pots, and sweet garden aromas.',
    outsideX: poppyDoor.x,
    outsideZ: poppyDoor.z,
    outsideYaw: BUILDINGS[1].rotation,
    interiorCenterX: 440,
    interiorCenterZ: 0,
    spawnX: 440,
    spawnZ: 4.5,
    exitDoorX: 440,
    exitDoorZ: 7.8,
    theme: 'garden',
    region: 'village',
  },
  {
    id: 'hazel_bakery',
    name: "Hazel's Bakery",
    description: 'A glowing brick bread oven, warm carrot pastries, and rustic pastry tables.',
    outsideX: hazelDoor.x,
    outsideZ: hazelDoor.z,
    outsideYaw: BUILDINGS[2].rotation,
    interiorCenterX: 480,
    interiorCenterZ: 0,
    spawnX: 480,
    spawnZ: 4.5,
    exitDoorX: 480,
    exitDoorZ: 7.8,
    theme: 'bakery',
    region: 'village',
  },
  {
    id: 'oliver_cottage',
    name: "Oliver's Den",
    description: 'Maps, lanterns, compasses, and crates from adventures across the valley.',
    outsideX: oliverDoor.x,
    outsideZ: oliverDoor.z,
    outsideYaw: BUILDINGS[3].rotation,
    interiorCenterX: 520,
    interiorCenterZ: 0,
    spawnX: 520,
    spawnZ: 4.5,
    exitDoorX: 520,
    exitDoorZ: 7.8,
    theme: 'explorer',
    region: 'village',
  },
  {
    id: 'millhouse_loft',
    name: 'Windmill Millhouse',
    description: 'Warm timber flour sacks, jam kettles, and orchard harvest shelves.',
    outsideX: millhouseDoor.x,
    outsideZ: millhouseDoor.z,
    outsideYaw: BUILDINGS[4].rotation,
    interiorCenterX: 560,
    interiorCenterZ: 0,
    spawnX: 560,
    spawnZ: 4.5,
    exitDoorX: 560,
    exitDoorZ: 7.8,
    theme: 'millhouse',
    region: 'orchard',
  },
  {
    id: 'starlight_observatory',
    name: "Barnaby's Observatory",
    description: 'Brass telescopes, glowing star charts, and cozy mountain lanterns.',
    outsideX: observatoryDoor.x,
    outsideZ: observatoryDoor.z,
    outsideYaw: BUILDINGS[5].rotation,
    interiorCenterX: 600,
    interiorCenterZ: 0,
    spawnX: 600,
    spawnZ: 4.5,
    exitDoorX: 600,
    exitDoorZ: 7.8,
    theme: 'observatory',
    region: 'ridge',
  },
];

export const QUESTS: CountrysideQuestDef[] = [
  {
    id: 'market_restock',
    title: 'Restock Cloverfield Market',
    stationName: 'Cloverfield Square Stall',
    actionLabel: 'Restock Market Basket',
    animKind: 'restock',
    xpReward: 70,
    scoreReward: 220,
    cost: { carrots: 8 },
    targetX: SEED_STALL_X - 2,
    targetZ: SEED_STALL_Z,
    landmarkId: 'village_square',
    completionMessage: 'The Cloverfield Market baskets are brimming with crisp carrots!',
  },
  {
    id: 'brook_wish',
    title: 'Make a Brook Wish',
    stationName: 'Babbling Brook Bridge',
    actionLabel: 'Toss Clover Into Brook',
    animKind: 'wish',
    xpReward: 65,
    scoreReward: 200,
    cost: { clovers: 2 },
    targetX: BRIDGE_X,
    targetZ: BRIDGE_Z,
    landmarkId: 'brook_bridge',
    completionMessage: 'Golden ripples shimmer across the brook from your lucky clovers!',
  },
  {
    id: 'hazel_tart',
    title: "Bake Hazel's Carrot-Berry Tart",
    stationName: "Hazel's Bakery Counter",
    actionLabel: 'Bake Carrot-Berry Tart',
    animKind: 'bake',
    xpReward: 100,
    scoreReward: 320,
    cost: { carrots: 6, berries: 4 },
    targetX: hazelDoor.x,
    targetZ: hazelDoor.z,
    interiorId: 'hazel_bakery',
    stationX: 480 + 2.5,
    stationZ: -2.8,
    completionMessage: 'A warm golden carrot-berry tart now sits steaming on Hazel’s counter!',
  },
  {
    id: 'poppy_bouquet',
    title: "Plant Poppy's Clover Bouquet",
    stationName: "Poppy's Potting Bench",
    actionLabel: 'Arrange Garden Bouquet',
    animKind: 'garden',
    xpReward: 95,
    scoreReward: 300,
    cost: { clovers: 3, berries: 3 },
    targetX: poppyDoor.x,
    targetZ: poppyDoor.z,
    interiorId: 'poppy_cottage',
    stationX: 440,
    stationZ: -5.4,
    completionMessage: 'Poppy’s potting bench bursts into bloom with clover & blossom vases!',
  },
  {
    id: 'oliver_tonic',
    title: "Brew Oliver's Forest Tonic",
    stationName: "Oliver's Explorer Desk",
    actionLabel: 'Brew Woodland Tonic',
    animKind: 'brew',
    xpReward: 110,
    scoreReward: 340,
    cost: { mushrooms: 4, berries: 3 },
    targetX: oliverDoor.x,
    targetZ: oliverDoor.z,
    interiorId: 'oliver_cottage',
    stationX: 520 + 0.6,
    stationZ: -4.8,
    completionMessage: 'Oliver’s glowing woodland lantern cauldron sparkles with emerald magic!',
  },
  {
    id: 'hilltop_bell',
    title: 'Ring the Overlook Sunbell',
    stationName: 'Buttercup Hill Overlook',
    actionLabel: 'Ring Overlook Sunbell',
    animKind: 'ring',
    xpReward: 80,
    scoreReward: 250,
    cost: { carrots: 5 },
    targetX: 66,
    targetZ: 24,
    landmarkId: 'sunflower_overlook',
    completionMessage: 'The golden sunbell rings out warmly across all of Bunnyburrow!',
  },
  {
    id: 'woods_ring',
    title: 'Awaken the Toadstool Ring',
    stationName: 'Whispering Woods Gate',
    actionLabel: 'Awaken Toadstool Ring',
    animKind: 'brew',
    xpReward: 90,
    scoreReward: 280,
    cost: { mushrooms: 3 },
    targetX: -36,
    targetZ: -50,
    landmarkId: 'whispering_edge',
    completionMessage: 'The giant toadstools shimmer with emerald forest magic!',
  },
  {
    id: 'burrow_feast',
    title: 'Host the Burrow Hearth Feast',
    stationName: 'Your Cozy Burrow Hearth',
    actionLabel: 'Prepare Hearth Feast',
    animKind: 'feast',
    xpReward: 150,
    scoreReward: 480,
    cost: { goldenCarrots: 1, carrots: 10 },
    targetX: burrowDoor.x,
    targetZ: burrowDoor.z,
    interiorId: 'player_burrow',
    stationX: 400,
    stationZ: -5.4,
    completionMessage: 'Your cozy burrow glows with a grand countryside feast spread!',
  },
  {
    id: 'orchard_jam',
    title: 'Simmer Orchard Berry Jam',
    stationName: 'Windmill Millhouse Hearth',
    actionLabel: 'Simmer Orchard Jam',
    animKind: 'mill',
    xpReward: 120,
    scoreReward: 380,
    cost: { berries: 5, clovers: 2 },
    targetX: millhouseDoor.x,
    targetZ: millhouseDoor.z,
    interiorId: 'millhouse_loft',
    stationX: 560,
    stationZ: -4.8,
    completionMessage: 'Sweet bubbling orchard berry jam jars line the Millhouse shelf!',
  },
  {
    id: 'windmill_sails',
    title: 'Bless the Windmill Harvest',
    stationName: 'Old Windmill Courtyard',
    actionLabel: 'Hang Harvest Ribbons',
    animKind: 'restock',
    xpReward: 105,
    scoreReward: 340,
    cost: { carrots: 8, clovers: 2 },
    targetX: 84,
    targetZ: -46,
    landmarkId: 'windmill_mill',
    completionMessage: 'Golden harvest ribbons flutter from the turning Windmill!',
  },
  {
    id: 'ridge_lanterns',
    title: "Align Barnaby's Starlight Lens",
    stationName: "Barnaby's Telescope Desk",
    actionLabel: 'Polish Starlight Lens',
    animKind: 'stargaze',
    xpReward: 135,
    scoreReward: 420,
    cost: { clovers: 3, mushrooms: 3 },
    targetX: observatoryDoor.x,
    targetZ: observatoryDoor.z,
    interiorId: 'starlight_observatory',
    stationX: 600,
    stationZ: -4.8,
    completionMessage: 'Barnaby’s brass telescope projects a shimmering constellation halo!',
  },
  {
    id: 'ridge_crystals',
    title: 'Chime the Ridge Crystal Arch',
    stationName: 'Starlight Ridge Overlook',
    actionLabel: 'Chime Ridge Crystals',
    animKind: 'ring',
    xpReward: 125,
    scoreReward: 400,
    cost: { goldenCarrots: 1, berries: 4 },
    targetX: -62,
    targetZ: 74,
    landmarkId: 'observatory_peak',
    completionMessage: 'Harmonic crystal chimes echo across Starlight Ridge!',
  },
  {
    id: 'find_3_babies',
    title: 'Find 3 Lost Baby Bunnies',
    stationName: 'Countryside Rescue',
    actionLabel: 'Rescue 3 Lost Baby Bunnies',
    animKind: 'restock',
    xpReward: 60,
    scoreReward: 200,
    cost: {},
    targetX: 0,
    targetZ: -6,
    autoCompleteOnBabies: 3,
    completionMessage: 'Three little bunnies are safely hopping back to Cloverfield Village!',
  },
  {
    id: 'hazel_celebration_cake',
    title: "Hazel's Celebration Cake",
    stationName: 'Cloverfield Celebration Table',
    actionLabel: 'Bake Grand Celebration Cake',
    animKind: 'bake',
    xpReward: 180,
    scoreReward: 550,
    cost: { carrots: 5, berries: 4 },
    targetX: CELEBRATION_CAKE_POS.x,
    targetZ: CELEBRATION_CAKE_POS.z,
    landmarkId: 'village_square',
    minRescuedBabies: 18,
    completionMessage:
      'Hazel bakes a towering strawberry-carrot Celebration Cake for all the rescued babies!',
  },
  {
    id: 'find_3_costumes',
    title: 'Find 3 Costume Bubbles',
    stationName: 'Countryside Wardrobe Hunt',
    actionLabel: 'Pop 3 Glowing Costume Bubbles',
    animKind: 'restock',
    xpReward: 75,
    scoreReward: 240,
    cost: {},
    targetX: 19.5,
    targetZ: -16.5,
    autoCompleteOnCostumes: 3,
    completionMessage: 'Stylish explorer! Three hidden costume bubbles popped across Bunnyburrow!',
  },
  {
    id: 'garden_first_carrot',
    title: 'Plant Your First Carrot',
    stationName: 'Your Burrow Garden',
    actionLabel: 'Plant a Carrot Seed in Your Garden',
    animKind: 'garden',
    xpReward: 40,
    scoreReward: 140,
    cost: {},
    targetX: -10.8,
    targetZ: 17.5,
    completionMessage: 'First carrot planted! Earned +1 rare Golden Carrot Seed!',
  },
  {
    id: 'garden_harvest_10',
    title: 'Harvest 10 Crops',
    stationName: 'Your Burrow Garden',
    actionLabel: 'Harvest 10 Grown Garden Crops',
    animKind: 'garden',
    xpReward: 100,
    scoreReward: 320,
    cost: {},
    targetX: -10.8,
    targetZ: 17.5,
    completionMessage: 'Master grower! Earned +2 rare Golden Carrot Seeds!',
  },
  {
    id: 'garden_giant_crop',
    title: 'Grow a Giant Crop',
    stationName: 'Your Burrow Garden',
    actionLabel: 'Harvest a Lucky Giant (2×) Crop',
    animKind: 'garden',
    xpReward: 120,
    scoreReward: 380,
    cost: {},
    targetX: -10.8,
    targetZ: 17.5,
    completionMessage: 'Enormous harvest! Earned +2 rare Golden Carrot Seeds!',
  },
];
// quests that point at a door already have world positions; the rest are authored
{
  const anchors: Array<[number, number]> = [
    ...HOUSE_DOORS.map((d): [number, number] => [d.outsideX, d.outsideZ]),
    [SEED_STALL_X, SEED_STALL_Z], [BRIDGE_X, BRIDGE_Z], [NORTH_BRIDGE_X, NORTH_BRIDGE_Z],
    [CELEBRATION_CAKE_POS.x, CELEBRATION_CAKE_POS.z], [ORDER_BOARD_POS.x, ORDER_BOARD_POS.z],
    [REGROW_BELL_POS.x, REGROW_BELL_POS.z], [BRIGADE_POST_POS.x, BRIGADE_POST_POS.z],
    [FURNITURE_SHOP_POS.x, FURNITURE_SHOP_POS.z],
  ];
  const placed = (x: number, z: number) => anchors.some(([ax, az]) => Math.hypot(ax - x, az - z) < 2.05);
  for (const q of QUESTS) {
    const rec = q as unknown as Record<string, unknown>;
    if (!placed(q.targetX, q.targetZ)) warpInPlace(rec, 'targetX', 'targetZ');
    if (q.stationX !== undefined && q.stationZ !== undefined && !placed(q.stationX, q.stationZ)) warpInPlace(rec, 'stationX', 'stationZ');
  }
}

export const TRIAL_COURSES: TrialCourseDef[] = [
  {
    id: 'trial_meadow',
    name: 'Buttercup Meadow Dash',
    region: 'meadows',
    startX: 34,
    startZ: 6,
    timeLimitSec: 45,
    xpReward: 85,
    scoreReward: 350,
    rings: [
      { x: 40, z: 8, yOffset: 1.3 },
      { x: 48, z: 12, yOffset: 1.5 },
      { x: 56, z: 16, yOffset: 1.4 },
      { x: 64, z: 22, yOffset: 1.7 },
      { x: 58, z: 30, yOffset: 1.4 },
      { x: 48, z: 26, yOffset: 1.4 },
      { x: 38, z: 18, yOffset: 1.3 },
    ],
  },
  {
    id: 'trial_orchard',
    name: 'Blossom Windmill Sprint',
    region: 'orchard',
    startX: 46,
    startZ: -42,
    timeLimitSec: 48,
    xpReward: 95,
    scoreReward: 400,
    rings: [
      { x: 54, z: -40, yOffset: 1.3 },
      { x: 64, z: -42, yOffset: 1.5 },
      { x: 74, z: -48, yOffset: 1.6 },
      { x: 84, z: -56, yOffset: 1.6 },
      { x: 74, z: -64, yOffset: 1.4 },
      { x: 60, z: -58, yOffset: 1.4 },
      { x: 50, z: -50, yOffset: 1.3 },
    ],
  },
  {
    id: 'trial_ridge',
    name: 'Starlight Ridge Leap',
    region: 'ridge',
    startX: -26,
    startZ: 36,
    timeLimitSec: 50,
    xpReward: 110,
    scoreReward: 450,
    rings: [
      { x: -34, z: 44, yOffset: 1.4 },
      { x: -42, z: 54, yOffset: 1.5 },
      { x: -48, z: 66, yOffset: 1.7 },
      { x: -60, z: 72, yOffset: 1.8 },
      { x: -68, z: 60, yOffset: 1.6 },
      { x: -58, z: 46, yOffset: 1.4 },
      { x: -42, z: 38, yOffset: 1.3 },
    ],
  },
  {
    id: 'trial_woods',
    name: 'Whispering Woods Slalom',
    region: 'woods',
    startX: -54,
    startZ: -42,
    timeLimitSec: 52,
    xpReward: 115,
    scoreReward: 460,
    rings: [
      { x: -64, z: -48, yOffset: 1.4 },
      { x: -76, z: -58, yOffset: 1.5 },
      { x: -86, z: -70, yOffset: 1.6 },
      { x: -74, z: -84, yOffset: 1.5 },
      { x: -60, z: -88, yOffset: 1.6 },
      { x: -48, z: -74, yOffset: 1.4 },
      { x: -46, z: -56, yOffset: 1.3 },
    ],
  },
];

export const NPCS: NpcDef[] = [
  {
    id: 'poppy',
    name: 'Poppy',
    role: 'Village Gardener',
    region: 'village',
    appearance: {
      furColor: 'peach',
      earStyle: 'lop',
      scarfColor: 'clover',
      hatStyle: 'flower_crown',
      packStyle: 'none',
      eyeColor: 'emerald',
    },
    waypoints: [
      { x: -14.5, z: 2.5 },
      { x: -12.5, z: -3.5 },
      { x: -15.0, z: -7.5 },
      { x: -15.5, z: -1.0 },
    ],
    gift: { clovers: 2 },
    giftLabel: '+2 Lucky Clovers',
    greetings: [
      'Hi neighbor! Look at the four-leaf clovers sprouting all over the valley today—here, take a couple lucky ones for your pack!',
    ],
    friendLines: [
      'If you ever run short on clovers or berries, ring the green Springtime Bell in Cloverfield Square to regrow the fields!',
      'Inside my Flower Shop you can arrange a Clover Bouquet—check your Backpack anytime to see what you still need!',
      'Notice the glowing light beams above clovers? I sprinkled extra morning dew so they are easier to spot!',
    ],
  },
  {
    id: 'hazel',
    name: 'Hazel',
    role: 'Countryside Baker',
    region: 'village',
    appearance: {
      furColor: 'cinnamon',
      earStyle: 'relaxed',
      scarfColor: 'berry',
      hatStyle: 'beret',
      packStyle: 'honey',
      eyeColor: 'amber',
    },
    waypoints: [
      { x: 14.5, z: -12.5 },
      { x: 14.8, z: -8.0 },
      { x: 10.5, z: -7.2 },
      { x: 13.8, z: -10.5 },
    ],
    gift: { carrots: 3 },
    giftLabel: '+3 Crisp Carrots',
    greetings: [
      'Welcome to Cloverfield Square! Nothing smells better than warm carrot-berry tarts. Take these fresh carrots for the trail!',
    ],
    friendLines: [
      'Stop by my Bakery with 6 Carrots and 4 Wild Berries whenever you want to bake a steaming tart together!',
      'Check the Village Order Board right beside me—delivering orders keeps earning points and XP forever!',
      'Tip from a baker: wild berries love growing around leafy shrubs in Buttercup Meadows and Blossom Orchard.',
    ],
  },
  {
    id: 'pip',
    name: 'Scout Pip',
    role: 'Meadow Dash Coach',
    region: 'meadows',
    appearance: {
      furColor: 'honey',
      earStyle: 'perky',
      scarfColor: 'sky',
      hatStyle: 'straw',
      packStyle: 'explorer',
      eyeColor: 'sky',
    },
    waypoints: [
      { x: 36, z: 3 },
      { x: 43, z: 8 },
      { x: 48, z: 13 },
      { x: 40, z: 12 },
    ],
    gift: { berries: 3 },
    giftLabel: '+3 Wild Berries',
    greetings: [
      'Hey speed-hopper! I set up the checkered Hop Dash gates across the meadows, orchard, and ridge. Grab these berries for energy!',
    ],
    friendLines: [
      'Hold Shift (or tap Run/Fast on touch) during a Hop Dash to sprint through all 7 emerald rings with seconds to spare!',
      'Climb up to Buttercup Hill Overlook to ring the Sunbell and spot a shiny Golden Carrot!',
      'You can see every Hop Dash ring circuit on the Map by switching to the Dash Routes tab.',
    ],
  },
  {
    id: 'oliver',
    name: 'Oliver',
    role: 'Woods Ranger',
    region: 'woods',
    appearance: {
      furColor: 'charcoal',
      earStyle: 'upright',
      scarfColor: 'sunflower',
      hatStyle: 'bandana',
      packStyle: 'explorer',
      eyeColor: 'amber',
    },
    waypoints: [
      { x: -29, z: -38 },
      { x: -34, z: -45 },
      { x: -40, z: -46 },
      { x: -33, z: -41 },
    ],
    gift: { mushrooms: 2 },
    giftLabel: '+2 Forest Mushrooms',
    greetings: [
      'Greetings, fellow explorer! Whispering Woods is packed with bouncy toadstools and forest mushrooms—here are two for your satchel!',
    ],
    friendLines: [
      'Try hopping onto the giant red and amber toadstools around the woods—they bounce you sky-high!',
      'Drop by my log cabin in Cloverfield Village anytime to brew a Forest Tonic at my explorer desk.',
      'Mushrooms love shady pine clearings here in Whispering Woods and up on Starlight Ridge.',
    ],
  },
  {
    id: 'mochi',
    name: 'Miller Mochi',
    role: 'Orchard Keeper',
    region: 'orchard',
    appearance: {
      furColor: 'snowdrop',
      earStyle: 'lop',
      scarfColor: 'coral',
      hatStyle: 'straw',
      packStyle: 'honey',
      eyeColor: 'espresso',
    },
    waypoints: [
      { x: 73, z: -39 },
      { x: 82, z: -43 },
      { x: 86, z: -49 },
      { x: 76, z: -47 },
    ],
    gift: { carrots: 2, clovers: 1 },
    giftLabel: '+2 Carrots + 1 Clover',
    greetings: [
      'Isn’t Blossom Orchard peaceful under the cherry blossoms? Welcome to the Windmill! Here’s a sweet harvest gift for you!',
    ],
    friendLines: [
      'Step inside the Windmill Millhouse behind me to simmer bubbling Orchard Berry Jam!',
      'Have you tried the Blossom Windmill Sprint? Those glowing rings weave right around the cherry trees.',
      'Golden harvest ribbons look wonderful on the Windmill once you bring 8 Carrots and 2 Clovers!',
    ],
  },
  {
    id: 'barnaby',
    name: 'Barnaby',
    role: 'Ridge Astronomer',
    region: 'ridge',
    appearance: {
      furColor: 'lilac',
      earStyle: 'upright',
      scarfColor: 'lavender',
      hatStyle: 'beret',
      packStyle: 'mushroom',
      eyeColor: 'sky',
    },
    waypoints: [
      { x: -48, z: 56 },
      { x: -53, z: 66 },
      { x: -59, z: 68 },
      { x: -51, z: 59 },
    ],
    gift: { goldenCarrots: 1 },
    giftLabel: '+1 Golden Carrot',
    greetings: [
      'Bravo making it all the way up Starlight Ridge! The view from up here is magical—accept this rare Golden Carrot as a mountain welcome!',
    ],
    friendLines: [
      'Come inside my Observatory dome whenever you have 3 Clovers and 3 Mushrooms to align the brass sky telescope!',
      'Every time you sign in with Google in the Menu, your score climbs the live Valley Scoreboard!',
      'Listen closely near the Ridge Crystal Arch—chime it with a Golden Carrot and Berries for an echo across the valley.',
    ],
  },
];

export const BABY_BUNNIES: BabyBunnyDef[] = [
  // Cloverfield Village (4)
  {
    id: 'baby_pipkin',
    name: 'Pipkin',
    personality: 'Pipkin, scared of butterflies',
    thankYouLine: 'Thank you for finding me! Even the village butterflies look friendly now!',
    region: 'village',
    difficulty: 'easy',
    spotHint: 'Behind your Home Burrow',
    x: 2.2,
    z: 22.8,
    furColor: 'cinnamon',
    scarfColor: 'clover',
  },
  {
    id: 'baby_clover',
    name: 'Clover',
    personality: 'Clover, counts every four-leaf sprout',
    thankYouLine: 'Yay! Now I can count four-leaf sprouts right beside Cloverfield Square!',
    region: 'village',
    difficulty: 'easy',
    spotHint: "Behind Poppy's Garden Cottage",
    x: -25.4,
    z: -2.5,
    furColor: 'snowdrop',
    scarfColor: 'berry',
  },
  {
    id: 'baby_biscuit',
    name: 'Biscuit',
    personality: 'Biscuit, follows bakery cinnamon trails',
    thankYouLine: 'Sniff sniff—thank you! Hazel promised warm carrot crumbs for everyone!',
    region: 'village',
    difficulty: 'easy',
    spotHint: "Behind Hazel's Bakery",
    x: 24.0,
    z: -18.0,
    furColor: 'honey',
    scarfColor: 'sunflower',
  },
  {
    id: 'baby_misty',
    name: 'Misty',
    personality: 'Misty, hides whenever acorns drop',
    thankYouLine: 'I’m so glad you spotted me in that berry bush! The square is much cozier!',
    region: 'village',
    difficulty: 'medium',
    spotHint: 'Inside a south village berry bush',
    x: -8.5,
    z: 14.5,
    furColor: 'lilac',
    scarfColor: 'sky',
  },

  // Buttercup Meadows (6)
  {
    id: 'baby_bramble',
    name: 'Bramble',
    personality: 'Bramble, listens to river pebbles hum',
    thankYouLine: 'Thank you! I liked the brook song, though I missed playing by the stone well!',
    region: 'meadows',
    difficulty: 'medium',
    spotHint: 'Under Babbling Brook Bridge',
    x: BRIDGE_X - 2.5,
    z: BRIDGE_Z + 2.35,
    furColor: 'pebble',
    scarfColor: 'coral',
  },
  {
    id: 'baby_daisy',
    name: 'Daisy',
    personality: 'Daisy, naps beside daisy chains',
    thankYouLine: 'Oh! Thank you for waking me by the path—let’s nap in sunny Cloverfield!',
    region: 'meadows',
    difficulty: 'easy',
    spotHint: 'Next to the eastern meadow path',
    x: 33.5,
    z: -8.5,
    furColor: 'cream',
    scarfColor: 'clover',
  },
  {
    id: 'baby_nutmeg',
    name: 'Nutmeg',
    personality: 'Nutmeg, nibbles baby carrot tops',
    thankYouLine: 'Thanks for rescuing me! Those Sunny Carrot Gardens made me super sleepy!',
    region: 'meadows',
    difficulty: 'easy',
    spotHint: 'Behind the Carrot Gardens',
    x: 51.5,
    z: 14.5,
    furColor: 'peach',
    scarfColor: 'lavender',
  },
  {
    id: 'baby_pebble',
    name: 'Pebble',
    personality: 'Pebble, collects smooth river stones',
    thankYouLine: 'Whoa, nice hop up that boulder! Thank you for bringing me safely home!',
    region: 'meadows',
    difficulty: 'medium',
    spotHint: 'On a hoppable meadow boulder',
    x: 59.5,
    z: 34.5,
    yOffset: 1.15,
    furColor: 'charcoal',
    scarfColor: 'sunbeam',
  },
  {
    id: 'baby_sunny',
    name: 'Sunny',
    personality: 'Sunny, chases warm dandelion fluff',
    thankYouLine: 'Yay, you found my hiding bush! Let’s race back to the village!',
    region: 'meadows',
    difficulty: 'medium',
    spotHint: 'Inside a Buttercup Meadows bush',
    x: 38.0,
    z: 26.0,
    furColor: 'honey',
    scarfColor: 'coral',
  },
  {
    id: 'baby_lilypad',
    name: 'Lilypad',
    personality: 'Lilypad, watches dragonflies skim the pond',
    thankYouLine: 'You hopped across the stepping stones for me! You’re the bravest bunny ever!',
    region: 'meadows',
    difficulty: 'hard',
    spotHint: 'On the sunny Pond Island',
    x: POND_CENTER.x,
    z: POND_CENTER.z,
    furColor: 'snowdrop',
    scarfColor: 'sky',
  },

  // Whispering Woods (5)
  {
    id: 'baby_sprout',
    name: 'Sprout',
    personality: 'Sprout, tiptoes past tall pine cones',
    thankYouLine: 'Whew! The woods felt so big—thank you for walking me home!',
    region: 'woods',
    difficulty: 'easy',
    spotHint: 'Next to the Whispering Woods trail',
    x: -20.5,
    z: -29.5,
    furColor: 'cream',
    scarfColor: 'clover',
  },
  {
    id: 'baby_twig',
    name: 'Twig',
    personality: 'Twig, wears tiny twigs like antlers',
    thankYouLine: 'Thank you for peeking inside that forest bush! Cloverfield feels so warm!',
    region: 'woods',
    difficulty: 'medium',
    spotHint: 'Inside a Whispering Woods bush',
    x: -31.0,
    z: -56.0,
    furColor: 'espresso',
    scarfColor: 'sunflower',
  },
  {
    id: 'baby_acorn',
    name: 'Acorn',
    personality: 'Acorn, bounced too high and got stuck',
    thankYouLine: 'Best toadstool bounce ever!! Thank you for rescuing me off that tall rock pillar!',
    region: 'woods',
    difficulty: 'hard',
    spotHint: 'Atop the Woods Rock Pillar (bounce up!)',
    x: ROCK_PILLAR.x,
    z: ROCK_PILLAR.z,
    yOffset: ROCK_PILLAR.extraHeight,
    furColor: 'cinnamon',
    scarfColor: 'berry',
  },
  {
    id: 'baby_truffle',
    name: 'Truffle',
    personality: 'Truffle, whispers secrets to glowing toadstools',
    thankYouLine: 'You braved the deep Mushroom Grove for me! Thank you so much!',
    region: 'woods',
    difficulty: 'hard',
    spotHint: 'Deep in the Mushroom Grove',
    x: -68.0,
    z: -68.0,
    furColor: 'charcoal',
    scarfColor: 'lavender',
  },
  {
    id: 'baby_mossy',
    name: 'Mossy',
    personality: 'Mossy, sleeps on soft velvet moss',
    thankYouLine: 'Thank you! The glowing mushrooms were pretty, but home with friends is better!',
    region: 'woods',
    difficulty: 'hard',
    spotHint: 'Deep Mushroom Grove western edge',
    x: -77.5,
    z: -52.0,
    furColor: 'pebble',
    scarfColor: 'clover',
  },

  // Blossom Orchard (5)
  {
    id: 'baby_petal',
    name: 'Petal',
    personality: 'Petal, catches falling pink blossoms',
    thankYouLine: 'A pink petal landed right on my nose when you arrived! Thank you!',
    region: 'orchard',
    difficulty: 'easy',
    spotHint: 'Beside the Blossom Orchard trail',
    x: 36.5,
    z: -43.5,
    furColor: 'peach',
    scarfColor: 'berry',
  },
  {
    id: 'baby_cinnamon',
    name: 'Cinnamon',
    personality: 'Cinnamon, loves warm apple-pie breezes',
    thankYouLine: 'Thank you! The Millhouse smelled wonderful, and the square is even nicer!',
    region: 'orchard',
    difficulty: 'easy',
    spotHint: 'Behind the Windmill Millhouse',
    x: 82.5,
    z: -39.0,
    furColor: 'cinnamon',
    scarfColor: 'coral',
  },
  {
    id: 'baby_maple',
    name: 'Maple',
    personality: 'Maple, curls up under cherry petals',
    thankYouLine: 'How did you spot my ears sticking out of that blossom bush?! Thank you!',
    region: 'orchard',
    difficulty: 'medium',
    spotHint: 'Inside a Blossom Orchard shrub',
    x: 57.0,
    z: -31.5,
    furColor: 'honey',
    scarfColor: 'obsidian',
  },
  {
    id: 'baby_puff',
    name: 'Puff',
    personality: 'Puff, watches clouds above the orchard',
    thankYouLine: 'That rock was comfy, yet bouncing with everyone in the village is best!',
    region: 'orchard',
    difficulty: 'medium',
    spotHint: 'On top of an Orchard boulder',
    x: 66.5,
    z: -62.0,
    yOffset: 1.15,
    furColor: 'cream',
    scarfColor: 'sky',
  },
  {
    id: 'baby_gale',
    name: 'Gale',
    personality: 'Gale, watches the giant windmill sails spin',
    thankYouLine: 'Whoosh! You climbed all the way to the top of Windmill Hill for me! Thank you!',
    region: 'orchard',
    difficulty: 'hard',
    spotHint: 'Atop Windmill Hill crest',
    x: 96.0,
    z: -60.0,
    furColor: 'snowdrop',
    scarfColor: 'sunbeam',
  },

  // Starlight Ridge (4)
  {
    id: 'baby_thistle',
    name: 'Thistle',
    personality: 'Thistle, hums along with mountain wind',
    thankYouLine: 'Brrr, it was breezy on the trail—thank you for bringing me back!',
    region: 'ridge',
    difficulty: 'easy',
    spotHint: 'Next to Starlight Ridge trail',
    x: -22.5,
    z: 31.5,
    furColor: 'lilac',
    scarfColor: 'lavender',
  },
  {
    id: 'baby_fern',
    name: 'Fern',
    personality: 'Fern, peeks through brass telescope lenses',
    thankYouLine: "Thanks! Barnaby's stars were sparkly, yet I missed hopping near the well!",
    region: 'ridge',
    difficulty: 'easy',
    spotHint: "Behind Barnaby's Observatory",
    x: -58.5,
    z: 65.5,
    furColor: 'pebble',
    scarfColor: 'clover',
  },
  {
    id: 'baby_spark',
    name: 'Spark',
    personality: 'Spark, counts shooting stars before dusk',
    thankYouLine: 'Thank you for finding my ridge bush! Now we can stargaze from the village!',
    region: 'ridge',
    difficulty: 'medium',
    spotHint: 'Inside a Starlight Ridge bush',
    x: -39.0,
    z: 58.0,
    furColor: 'peach',
    scarfColor: 'sunflower',
  },
  {
    id: 'baby_nova',
    name: 'Nova',
    personality: 'Nova, sings to shimmering ridge crystals',
    thankYouLine: 'You climbed the highest ridge rock to rescue me—thank you, hero bunny!',
    region: 'ridge',
    difficulty: 'hard',
    spotHint: 'Atop the high Starlight Ridge rock',
    x: -70.0,
    z: 72.0,
    yOffset: 1.25,
    furColor: 'lilac',
    scarfColor: 'sky',
  },
];

export function formatQuestCost(cost: QuestCost): string {
  const parts: string[] = [];
  if (cost.carrots) parts.push(`${cost.carrots} Carrots`);
  if (cost.goldenCarrots)
    parts.push(`${cost.goldenCarrots} Golden Carrot${cost.goldenCarrots > 1 ? 's' : ''}`);
  if (cost.berries) parts.push(`${cost.berries} Wild Berries`);
  if (cost.clovers) parts.push(`${cost.clovers} Lucky Clovers`);
  if (cost.mushrooms) parts.push(`${cost.mushrooms} Forest Mushrooms`);
  return parts.join(' + ');
}

export interface WorldLayout {
  collectibles: CollectibleDef[];
  trees: TreePlacement[];
  rocks: RockPlacement[];
  shrubs: ShrubPlacement[];
  mushrooms: MushroomPlacement[];
  colliders: StaticCollider[];
}

// ---------- Bramble River housekeeping ----------
// Anything hand-placed that the wider river now covers steps onto the nearest bank.
function keepOnBank(p: { x: number; z: number }, margin = 1.6): void {
  const hit = riverAt(p.x, p.z);
  if (!hit || hit.dist >= hit.sample.hw + 0.8) return;
  const r = hit.sample;
  const side = hit.offset >= 0 ? 1 : -1;
  const d = (r.hw + margin) * side;
  p.x = r.x - r.tz * d;
  p.z = r.z + r.tx * d;
}
TRIAL_COURSES.forEach((t) => t.rings.forEach((r) => warpInPlace(r)));
NPCS.forEach((n) => {
  warpInPlace(n as unknown as Record<string, unknown>);
  n.waypoints.forEach((w) => warpInPlace(w));
});
BABY_BUNNIES.forEach((b) => {
  // the pond-island and rock-pillar babies already sit on placed positions
  if ((b.x === POND_CENTER.x && b.z === POND_CENTER.z) || (b.x === ROCK_PILLAR.x && b.z === ROCK_PILLAR.z)) return;
  warpInPlace(b as unknown as Record<string, unknown>);
});
BREAKABLE_CRATES.forEach((c) => keepOnBank(c));
BABY_BUNNIES.forEach((b) => keepOnBank(b as unknown as { x: number; z: number }));
BABY_HIDING_BUSHES.forEach((b) => keepOnBank(b, 2.2));
NPCS.forEach((n) => n.waypoints.forEach((w) => keepOnBank(w, 2.0)));
TRIAL_COURSES.forEach((t) => t.rings.forEach((r) => keepOnBank(r, 2.0)));

// Brook Falls is now a side cascade tumbling off the east bank just below the little river drop.
{
  const f = WATERFALLS[0];
  const r = RIVER[Math.min(RIVER.length - 1, DROP_INDEX + 7)];
  const side = -1;
  const d = (r.hw + 3.2) * side;
  f.x = r.x - r.tz * d;
  f.z = r.z + r.tx * d;
  f.rotation = Math.atan2(r.x - f.x, r.z - f.z);
  f.alcoveX = f.x - Math.sin(f.rotation) * 0.4;
  f.alcoveZ = f.z - Math.cos(f.rotation) * 0.4;
  f.poolX = f.x + Math.sin(f.rotation) * 3.1;
  f.poolZ = f.z + Math.cos(f.rotation) * 3.1;
}

export const WORLD_LAYOUT: WorldLayout = (() => {
  const rand = mulberry32(202608);
  const collectibles: CollectibleDef[] = [];
  const trees: TreePlacement[] = [];
  const rocks: RockPlacement[] = [];
  const shrubs: ShrubPlacement[] = [];
  const mushrooms: MushroomPlacement[] = [];
  const colliders: StaticCollider[] = [];

  for (const b of BUILDINGS) {
    const s = b.scale ?? 1;
    if (b.kind === 'cottage') {
      const cosR = Math.cos(b.rotation);
      const sinR = Math.sin(b.rotation);
      [
        [-1.15, -0.75],
        [1.15, -0.75],
        [-1.15, 0.75],
        [1.15, 0.75],
      ].forEach(([lx, lz]) => {
        colliders.push({
          x: b.x + (lx * cosR + lz * sinR) * s,
          z: b.z + (-lx * sinR + lz * cosR) * s,
          radius: 1.75 * s,
        });
      });
    } else if (b.kind === 'burrow') {
      colliders.push({ x: b.x, z: b.z + 1.0, radius: 3.7 * s });
      colliders.push({ x: b.x - 1.7 * s, z: b.z + 0.4, radius: 2.5 * s });
      colliders.push({ x: b.x + 1.7 * s, z: b.z + 0.4, radius: 2.5 * s });
    } else if (b.kind === 'well') {
      colliders.push({ x: b.x, z: b.z, radius: 1.45 });
    } else if (b.kind === 'stall') {
      colliders.push({ x: b.x, z: b.z, radius: 1.9 });
    } else if (b.kind === 'windmill') {
      colliders.push({ x: b.x, z: b.z, radius: 2.8 * s });
    } else if (
      b.kind === 'order_board' ||
      b.kind === 'regrow_bell'
    ) {
      colliders.push({ x: b.x, z: b.z, radius: 0.95 });
    } else if (b.kind === 'furniture_shop') {
      colliders.push({ x: b.x, z: b.z, radius: 2.55 });
    }
  }

  // Buttercup Meadows Red Barn & Silo colliders
  colliders.push({ x: MEADOW_BARN_POS.x, z: MEADOW_BARN_POS.z, radius: 4.5 });
  colliders.push({ x: MEADOW_BARN_POS.x + 5.2, z: MEADOW_BARN_POS.z - 2.2, radius: 2.3 });

  // Giant Hollow Mossy Log thick side-wall colliders (keeps center tunnel wide & walkable!)
  {
    const cosR = Math.cos(HOLLOW_LOG.rotation);
    const sinR = Math.sin(HOLLOW_LOG.rotation);
    const wallOffsetZ = HOLLOW_LOG.radius + 0.24;
    for (const lx of [-2.8, -0.95, 0.95, 2.8]) {
      for (const lz of [-wallOffsetZ, wallOffsetZ]) {
        colliders.push({
          x: HOLLOW_LOG.x + lx * cosR + lz * sinR,
          z: HOLLOW_LOG.z - lx * sinR + lz * cosR,
          radius: 0.56,
        });
      }
    }
  }

  // Note: HOP_ROCKS and ROCK_PILLAR use 3D height-aware collision in engine.ts so bunnies can hop onto their tops!
  // Everything below is generated in authored (pre-spread) coordinates and placed at the end.
  const fixedColliders = colliders.length;
  const W = (x: number, z: number) => warpPoint(x, z);

  const isNearBuilding = (ax: number, az: number, minPad = 6.5) => {
    if (Math.hypot(ax - -10.8, az - 17.5) < minPad + 2.5) return true; // burrow garden (authored)
    const { x, z } = W(ax, az);
    for (const b of BUILDINGS) {
      if (Math.hypot(x - b.x, z - b.z) < minPad) return true;
    }
    if (Math.hypot(x - MEADOW_BARN_POS.x, z - MEADOW_BARN_POS.z) < minPad + 3.5) return true;
    for (const site of Object.values(PROJECT_SITES)) if (Math.hypot(x - site.x, z - site.z) < site.r + minPad * 0.6) return true;
    return false;
  };

  const isInPondZone = (ax: number, az: number, pad = 2.0) => {
    const { x, z } = W(ax, az);
    return Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z) < POND_RADIUS + pad;
  };

  const isNearBabySpot = (ax: number, az: number, pad = 2.8) => {
    const { x, z } = W(ax, az);
    return BABY_BUNNIES.some((baby) => Math.hypot(x - baby.x, z - baby.z) < pad);
  };

  const isNearScenicSpot = (ax: number, az: number, pad = 6.2) => {
    const { x, z } = W(ax, az);
    if (Math.hypot(x - HOLLOW_LOG.x, z - HOLLOW_LOG.z) < pad + 1.5) return true;
    for (const wf of WATERFALLS) {
      if (Math.hypot(x - wf.x, z - wf.z) < pad + 1.5) return true;
      if (Math.hypot(x - wf.poolX, z - wf.poolZ) < pad) return true;
    }
    return false;
  };

  // Curated trail carrots guiding out across all regions
  const guidedCarrots: Array<[number, number]> = [
    [0, 3],
    [0, -1],
    [4, -5],
    [11, -5],
    [17, -5],
    [OLD_BRIDGE_X, OLD_BRIDGE_Z],
    [34, -4],
    [40, 2],
    [45, 9],
    [48, 12],
    [44, 13],
    [-8, -14],
    [-15, -23],
    [-23, -34],
    [-31, -43],
    [OLD_NORTH_BRIDGE_X, OLD_NORTH_BRIDGE_Z],
    [44, -44],
    [60, -45],
    [-16, 18],
    [-28, 34],
    [-40, 48],
  ];

  guidedCarrots.forEach(([cx, cz], i) => {
    collectibles.push({
      id: `carrot_guide_${i}`,
      type: 'carrot',
      x: cx,
      z: cz,
      region: oldRegionAt(cx, cz).id,
    });
  });

  // Abundant carrots across all 5 regions + dense outer perimeter exploration rewards!
  let carrotCount = 0;
  let attempts = 0;
  while (carrotCount < 114 && attempts < 1800) {
    attempts++;
    const angle = rand() * Math.PI * 2;
    const isOuterBias = carrotCount >= 76;
    const dist = isOuterBias ? 76 + rand() * 54 : 11 + rand() * 116;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (getStreamDepth(W(x, z).x, W(x, z).z) > 0.15) continue;
    if (isInPondZone(x, z, 1.5)) continue;
    if (isNearBuilding(x, z, 6.2)) continue;
    if (Math.hypot(x - MEADOW_BARN_POS.x, z - MEADOW_BARN_POS.z) < 9.0) continue;
    if (collectibles.some((c) => Math.hypot(c.x - x, c.z - z) < 5.2)) continue;

    collectibles.push({
      id: `carrot_field_${carrotCount}`,
      type: 'carrot',
      x,
      z,
      region: oldRegionAt(x, z).id,
    });
    carrotCount++;
  }

  // Wild Berries across inner & outer meadows, orchard, and ridge
  let berryCount = 0;
  let berryAttempts = 0;
  while (berryCount < 56 && berryAttempts < 1300) {
    berryAttempts++;
    const angle = rand() * Math.PI * 2;
    const isOuterBias = berryCount >= 36;
    const dist = isOuterBias ? 78 + rand() * 50 : 14 + rand() * 112;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (getStreamDepth(W(x, z).x, W(x, z).z) > 0.12) continue;
    if (isInPondZone(x, z, 1.5)) continue;
    if (isNearBuilding(x, z, 6.2)) continue;
    if (Math.hypot(x - MEADOW_BARN_POS.x, z - MEADOW_BARN_POS.z) < 9.0) continue;
    if (collectibles.some((c) => Math.hypot(c.x - x, c.z - z) < 5.0)) continue;

    collectibles.push({
      id: `berry_${berryCount}`,
      type: 'berry',
      x,
      z,
      region: oldRegionAt(x, z).id,
    });
    berryCount++;
  }

  // Forest Mushrooms in Whispering Woods & Starlight Ridge (including deep outer grove!)
  let mushCount = 0;
  let mushAttempts = 0;
  while (mushCount < 36 && mushAttempts < 1100) {
    mushAttempts++;
    const inRidge = mushCount >= 22;
    const x = inRidge ? -16 - rand() * 98 : -16 - rand() * 98;
    const z = inRidge ? 30 + rand() * 88 : -18 - rand() * 94;
    if (Math.hypot(x, z) > WORLD_PLAYABLE_RADIUS - 8) continue;
    if (getStreamDepth(W(x, z).x, W(x, z).z) > 0.12) continue;
    if (isInPondZone(x, z, 1.5)) continue;
    if (isNearBuilding(x, z, 6.5)) continue;
    if (collectibles.some((c) => Math.hypot(c.x - x, c.z - z) < 5.0)) continue;

    collectibles.push({
      id: `mush_collect_${mushCount}`,
      type: 'mushroom',
      x,
      z,
      region: oldRegionAt(x, z).id,
    });
    mushCount++;
  }

  // Golden Carrots at scenic overlooks & outer perimeter corners across all 5 regions
  const goldenSpots: Array<[number, number]> = [
    [66, 24],
    [-38, -53],
    [54, -28],
    [-26, 22],
    [22, 46],
    [-55, -18],
    [88, -62],
    [-64, 76],
    [76, -16],
    [-76, 46],
    // 6 Outer-World Golden Carrots rewarding deep exploration!
    [108, 44],
    [72, 92],
    [-92, -68],
    [-46, -104],
    [98, -82],
    [-92, 82],
  ];
  goldenSpots.forEach(([gx, gz], i) => {
    collectibles.push({
      id: `golden_carrot_${i}`,
      type: 'golden_carrot',
      x: gx,
      z: gz,
      region: oldRegionAt(gx, gz).id,
    });
  });

  // Abundant Lucky Four-Leaf Clovers (32 outdoors + 2 indoors!)
  const cloverSpots: Array<[number, number]> = [
    [-7, 6],
    [9, 6],
    [15, -3],
    [22, 16],
    [38, -22],
    [58, 4],
    [-20, -40],
    [-42, -32],
    [8, 28],
    [72, 10],
    [34, 38],
    [-16, 48],
    [36, -42],
    [52, -52],
    [68, -32],
    [82, -36],
    [-24, 28],
    [-38, 56],
    [-52, 42],
    [-66, 58],
    [-44, 78],
    [48, -16],
    [-28, -16],
    [20, 48],
    // 8 Outer-World Clovers
    [102, 18],
    [92, 72],
    [34, 104],
    [-36, 108],
    [-104, 36],
    [-102, -32],
    [-66, -100],
    [56, -104],
  ];
  cloverSpots.forEach(([lx, lz], i) => {
    collectibles.push({
      id: `clover_${i}`,
      type: 'clover',
      x: lx,
      z: lz,
      region: oldRegionAt(lx, lz).id,
    });
  });

  // Rich themed indoor collectibles inside all 6 enterable houses (4–5 per house, regrows over time!)
  HOUSE_DOORS.forEach((door) => {
    const addIndoor = (id: string, type: CollectibleDef['type'], lx: number, lz: number) => {
      collectibles.push({
        id,
        type,
        x: door.interiorCenterX + lx,
        z: door.interiorCenterZ + lz,
        yOffset: 0.08,
        region: door.region,
        interiorId: door.id,
      });
    };

    if (door.theme === 'burrow') {
      addIndoor('indoor_burrow_carrot', 'carrot', -3.6, -2.6);
      addIndoor('indoor_burrow_golden', 'golden_carrot', 2.4, -4.4);
      addIndoor('indoor_burrow_clover', 'clover', -4.2, 4.2);
      addIndoor('indoor_burrow_berry', 'berry', 2.2, 4.6);
    } else if (door.theme === 'garden') {
      addIndoor('indoor_poppy_clover', 'clover', 3.4, -2.2);
      addIndoor('indoor_poppy_clover2', 'clover', -3.8, -1.8);
      addIndoor('indoor_poppy_berry', 'berry', 3.6, 4.4);
      addIndoor('indoor_poppy_mushroom', 'mushroom', -4.2, 4.5);
      addIndoor('indoor_poppy_carrot', 'carrot', 0.0, -3.4);
    } else if (door.theme === 'bakery') {
      addIndoor('indoor_hazel_golden', 'golden_carrot', -0.8, -3.6);
      addIndoor('indoor_hazel_carrot1', 'carrot', -2.8, 1.4);
      addIndoor('indoor_hazel_carrot2', 'carrot', 4.6, 1.2);
      addIndoor('indoor_hazel_berry', 'berry', -2.6, 4.8);
      addIndoor('indoor_hazel_golden2', 'golden_carrot', 5.2, -5.8);
    } else if (door.theme === 'explorer') {
      addIndoor('indoor_oliver_mushroom', 'mushroom', -3.4, -2.8);
      addIndoor('indoor_oliver_mushroom2', 'mushroom', 3.2, -2.6);
      addIndoor('indoor_oliver_carrot1', 'carrot', -3.6, 4.2);
      addIndoor('indoor_oliver_clover', 'clover', 3.0, 4.6);
      addIndoor('indoor_oliver_berry', 'berry', 0.0, -3.2);
    } else if (door.theme === 'millhouse') {
      addIndoor('indoor_millhouse_clover', 'clover', 3.6, -2.4);
      addIndoor('indoor_millhouse_golden', 'golden_carrot', -2.4, -3.4);
      addIndoor('indoor_millhouse_berry', 'berry', 3.4, 4.4);
      addIndoor('indoor_millhouse_carrot', 'carrot', -2.8, 4.6);
    } else if (door.theme === 'observatory') {
      addIndoor('indoor_observatory_golden', 'golden_carrot', -3.5, -2.6);
      addIndoor('indoor_observatory_golden2', 'golden_carrot', 3.4, -2.2);
      addIndoor('indoor_observatory_clover', 'clover', -3.2, 4.4);
      addIndoor('indoor_observatory_mushroom', 'mushroom', 3.6, 4.2);
      addIndoor('indoor_observatory_berry', 'berry', 0.0, -3.2);
    }
  });

  const isNearCollectible = (x: number, z: number, minPad = 2.6) => {
    for (const c of collectibles) {
      if (c.interiorId) continue;
      if (Math.hypot(x - c.x, z - c.z) < minPad) return true;
    }
    return false;
  };

  // Trees across Woods, Blossom Orchard (lots of blossom trees!), Ridge & Perimeter
  for (let i = 0; i < 210; i++) {
    let x = 0;
    let z = 0;
    let kind: TreePlacement['kind'] = 'oak';
    let scale = 0.85 + rand() * 0.45;

    if (i < 60) {
      // Whispering Woods NW
      x = -18 - rand() * 90;
      z = -20 - rand() * 90;
      kind = rand() > 0.25 ? 'pine' : 'oak';
      scale = 1.05 + rand() * 0.65;
    } else if (i < 100) {
      // Blossom Orchard NE
      x = 28 + rand() * 82;
      z = -24 - rand() * 80;
      kind = rand() > 0.2 ? 'blossom' : 'oak';
      scale = 0.95 + rand() * 0.45;
    } else if (i < 130) {
      // Starlight Ridge SW
      x = -18 - rand() * 85;
      z = 30 + rand() * 80;
      kind = rand() > 0.45 ? 'pine' : 'oak';
      scale = 0.95 + rand() * 0.55;
    } else if (i < 175) {
      // Perimeter framing ring
      const a = rand() * Math.PI * 2;
      const r = WORLD_PLAYABLE_RADIUS - 4 + rand() * 24;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      kind = rand() > 0.45 ? 'pine' : 'oak';
      scale = 1.1 + rand() * 0.6;
    } else {
      const a = rand() * Math.PI * 2;
      const r = 16 + rand() * 96;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      kind = rand() > 0.68 ? 'blossom' : 'oak';
    }

    if (getStreamDepth(W(x, z).x, W(x, z).z) > 0.1) continue;
    if (isInPondZone(x, z, 2.2)) continue;
    if (isNearBabySpot(x, z, 3.6)) continue;
    if (isNearScenicSpot(x, z, 5.8)) continue;
    if (Math.hypot(x - ROCK_PILLAR.x, z - ROCK_PILLAR.z) < 8) continue;
    if (oldPathFactor(x, z) > 0.35) continue;
    if (isNearBuilding(x, z, 7.8)) continue;
    if (isNearCollectible(x, z, 2.4)) continue;
    if (Math.hypot(x - BRIDGE_X, z - BRIDGE_Z) < 8) continue;
    if (Math.hypot(x - NORTH_BRIDGE_X, z - NORTH_BRIDGE_Z) < 8) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.5)) continue;

    trees.push({ x, z, scale, kind, tint: rand() });
    colliders.push({ x, z, radius: 0.72 * scale });
  }

  for (let i = 0; i < 64; i++) {
    const a = rand() * Math.PI * 2;
    const r = 14 + rand() * 114;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (isInPondZone(x, z, 1.8)) continue;
    if (isNearBabySpot(x, z, 3.2)) continue;
    if (isNearScenicSpot(x, z, 5.2)) continue;
    if (Math.hypot(x - ROCK_PILLAR.x, z - ROCK_PILLAR.z) < 7) continue;
    if (oldPathFactor(x, z) > 0.3) continue;
    if (isNearBuilding(x, z, 6.8)) continue;
    if (isNearCollectible(x, z, 2.4)) continue;
    if (Math.hypot(x - BRIDGE_X, z - BRIDGE_Z) < 7) continue;
    if (Math.hypot(x - NORTH_BRIDGE_X, z - NORTH_BRIDGE_Z) < 7) continue;

    const scale = 0.55 + rand() * 1.1;
    rocks.push({ x, z, scale, rotY: rand() * Math.PI * 2 });
    if (scale > 0.9) {
      colliders.push({ x, z, radius: 0.85 * scale });
    }
  }

  for (let i = 0; i < 120; i++) {
    const a = rand() * Math.PI * 2;
    const r = 11 + rand() * 114;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (getStreamDepth(W(x, z).x, W(x, z).z) > 0.08) continue;
    if (isInPondZone(x, z, 1.5)) continue;
    if (isNearBabySpot(x, z, 2.4)) continue;
    if (oldPathFactor(x, z) > 0.25) continue;
    if (isNearBuilding(x, z, 6.2)) continue;
    if (isNearCollectible(x, z, 2.2)) continue;
    if (Math.hypot(x - BRIDGE_X, z - BRIDGE_Z) < 6.5) continue;
    if (Math.hypot(x - NORTH_BRIDGE_X, z - NORTH_BRIDGE_Z) < 6.5) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 2.2)) continue;

    shrubs.push({
      x,
      z,
      scale: 0.75 + rand() * 0.65,
      hasBerries: rand() > 0.45,
      tint: rand(),
    });
  }

  const starterBouncers: Array<{ id?: string; x: number; z: number; scale: number; color: 'red' | 'amber' | 'cream' }> = [
    { x: -11, z: -24, scale: 1.7, color: 'red' },
    { x: 22, z: -18, scale: 1.75, color: 'amber' },
    { x: 52, z: 20, scale: 1.8, color: 'red' },
    { x: -34, z: 42, scale: 1.8, color: 'amber' },
    { x: 64, z: -38, scale: 1.75, color: 'red' },
    { id: 'bouncer_pillar_woods', x: ROCK_PILLAR.x + 4.4, z: ROCK_PILLAR.z, scale: 1.85, color: 'red' },
    // Rooftop & deep-grove helper bouncy toadstools for hidden costume bubbles
    { id: 'bouncer_roof_burrow', x: -4.4, z: 16.4, scale: 1.55, color: 'red' },
    { id: 'bouncer_roof_poppy', x: -20.6, z: 4.1, scale: 1.75, color: 'amber' },
    { id: 'bouncer_roof_hazel', x: 22.8, z: -11.5, scale: 1.75, color: 'red' },
    { id: 'bouncer_roof_millhouse', x: 74.2, z: -37.2, scale: 1.75, color: 'amber' },
    { id: 'bouncer_roof_observatory', x: -49.5, z: 58.0, scale: 1.75, color: 'red' },
    { id: 'bouncer_grove_costume', x: -56, z: -54, scale: 1.85, color: 'red' },
    // Outer-region bouncy toadstools for joyful traversal!
    { id: 'bouncer_outer_m1', x: 96, z: 48, scale: 1.85, color: 'amber' },
    { id: 'bouncer_outer_m2', x: 64, z: 86, scale: 1.8, color: 'red' },
    { id: 'bouncer_outer_w1', x: -84, z: -78, scale: 1.9, color: 'red' },
    { id: 'bouncer_outer_o1', x: 92, z: -76, scale: 1.8, color: 'amber' },
    { id: 'bouncer_outer_o2', x: 52, z: -92, scale: 1.8, color: 'red' },
    { id: 'bouncer_outer_r1', x: -82, z: 74, scale: 1.85, color: 'amber' },
  ];
  starterBouncers.forEach((sb, i) => {
    mushrooms.push({
      id: sb.id ?? `bouncer_trail_${i}`,
      x: sb.x,
      z: sb.z,
      scale: sb.scale,
      color: sb.color,
    });
    colliders.push({ x: sb.x, z: sb.z, radius: 0.2 * sb.scale });
  });

  for (let i = 0; i < 22; i++) {
    const x = -22 - rand() * 62;
    const z = -26 - rand() * 62;
    if (oldPathFactor(x, z) > 0.45) continue;
    if (isNearBabySpot(x, z, 3.0)) continue;
    if (Math.hypot(x - ROCK_PILLAR.x, z - ROCK_PILLAR.z) < 6.8) continue;
    if (isNearCollectible(x, z, 3.0)) continue;
    if (mushrooms.some((m) => Math.hypot(m.x - x, m.z - z) < 3.6)) continue;
    const roll = rand();
    const scale = 1.45 + rand() * 0.7;
    mushrooms.push({
      id: `bouncer_woods_${i}`,
      x,
      z,
      scale,
      color: roll < 0.5 ? 'red' : roll < 0.8 ? 'amber' : 'cream',
    });
    colliders.push({ x, z, radius: 0.2 * scale });
  }

  // Outer forest belt in the expanded countryside (a clearing to the north is kept for the mountain town)
  for (let i = 0; i < 55; i++) {
    const ang = rand() * Math.PI * 2;
    const r = 141 + rand() * 27;
    if (ang > 4.25 && ang < 5.15) continue; // north clearing
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (getStreamDepth(x, z) > 0.05) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 6.5)) continue;
    const roll = rand();
    const kind: TreePlacement['kind'] = z < -30 && x > 20 ? (roll < 0.6 ? 'blossom' : 'oak') : x < -20 && z < 0 ? 'pine' : roll < 0.45 ? 'oak' : roll < 0.8 ? 'pine' : 'blossom';
    const scale = 1.05 + rand() * 0.6;
    trees.push({ x, z, scale, kind, tint: rand() });
    colliders.push({ x, z, radius: 0.85 * scale });
  }
  for (let i = 0; i < 45; i++) {
    const ang = rand() * Math.PI * 2;
    const r = 140 + rand() * 28;
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
    if (getStreamDepth(x, z) > 0.05) continue;
    const scale = 0.9 + rand() * 1.4;
    rocks.push({ x, z, scale, rotY: rand() * Math.PI * 2 });
    colliders.push({ x, z, radius: 0.72 * scale });
  }
  for (let i = 0; i < 28; i++) {
    const ang = rand() * Math.PI * 2;
    const r = 142 + rand() * 24;
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
    if (getStreamDepth(x, z) > 0.05) continue;
    collectibles.push({ id: `outer_${i % 4 === 0 ? 'clover' : 'carrot'}_${i}`, type: i % 4 === 0 ? 'clover' : 'carrot', x, z, region: oldRegionAt(x, z).id });
  }

  // Place everything generated above into the world (spread downtown)
  const place = <T extends { x: number; z: number }>(p: T): T => { const w = W(p.x, p.z); p.x = w.x; p.z = w.z; return p; };
  collectibles.forEach((c) => { if (!c.interiorId) place(c); });
  trees.forEach(place);
  rocks.forEach(place);
  shrubs.forEach(place);
  mushrooms.forEach(place);
  for (let k = fixedColliders; k < colliders.length; k++) place(colliders[k]);
  // nothing may end up on a path or inside a building after spreading
  const buildingClear = (p: { x: number; z: number }) => !colliders.slice(0, fixedColliders).some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.radius + 1.2);

  // Keep scenery out of the Bramble River (buildings were already placed clear of it).
  const dry = (p: { x: number; z: number }) =>
    getStreamDepth(p.x, p.z) < 0.35 && !APPLE_TREES.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 3.6) && buildingClear(p);
  return {
    collectibles,
    trees: trees.filter(dry),
    rocks: rocks.filter(dry),
    shrubs: shrubs.filter(dry),
    mushrooms: mushrooms.filter(dry),
    colliders: [...colliders.filter(dry), ...APPLE_TREES.map((t) => ({ x: t.x, z: t.z, radius: 0.45 })), ...RIVER_COLLIDERS],
  };
})();
