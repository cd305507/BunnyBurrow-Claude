export type RegionId = 'village' | 'meadows' | 'woods' | 'ridge' | 'orchard';

export type FurColorId =
  | 'cream'
  | 'cinnamon'
  | 'pebble'
  | 'charcoal'
  | 'espresso'
  | 'honey'
  | 'snowdrop'
  | 'lilac'
  | 'peach';

export type EarStyleId = 'upright' | 'perky' | 'lop' | 'relaxed';

export type ScarfColorId =
  | 'none'
  | 'clover'
  | 'berry'
  | 'sunflower'
  | 'sky'
  | 'lavender'
  | 'coral'
  | 'obsidian'
  | 'sunbeam'
  | 'knit_stripe'
  | 'polka_dot';

export type HatStyleId =
  | 'none'
  | 'straw'
  | 'beret'
  | 'flower_crown'
  | 'bandana'
  | 'acorn_cap'
  | 'wizard'
  | 'mushroom_cap';

export type EarAccessoryId =
  | 'none'
  | 'ribbon_bows'
  | 'ear_daisy'
  | 'earmuffs';

export type PackStyleId =
  | 'explorer'
  | 'mushroom'
  | 'honey'
  | 'picnic_basket'
  | 'leaf_backpack'
  | 'none';

export type GlassesStyleId =
  | 'none'
  | 'round_specs'
  | 'star_shades'
  | 'heart_glasses';

export type EyeColorId = 'espresso' | 'amber' | 'emerald' | 'sky';

export interface BunnyAppearance {
  furColor: FurColorId;
  earStyle: EarStyleId;
  scarfColor: ScarfColorId;
  hatStyle: HatStyleId;
  earAccessory?: EarAccessoryId;
  packStyle: PackStyleId;
  glasses?: GlassesStyleId;
  eyeColor: EyeColorId;
}

export type ControlScheme = 'auto' | 'touch' | 'keyboard';

export interface GameSettings {
  soundEnabled: boolean;
  ambienceEnabled: boolean;
  volume: number; // 0 - 1
  mouseSensitivity: number; // 0.5 - 2.0
  invertY: boolean;
  controlScheme: ControlScheme;
  glowEnabled?: boolean; // soft bloom on highlights (default on)
  swayingGrassEnabled?: boolean; // wind sway on grass & flowers (default on)
}

export type CollectibleType =
  | 'carrot'
  | 'golden_carrot'
  | 'clover'
  | 'berry'
  | 'mushroom';

export interface CollectibleDef {
  id: string;
  type: CollectibleType;
  x: number;
  z: number;
  yOffset?: number;
  region: RegionId;
  interiorId?: string;
}

export interface LandmarkDef {
  id: string;
  name: string;
  region: RegionId;
  x: number;
  z: number;
  radius: number;
  xpReward: number;
  description: string;
  interactHint?: string;
}

export interface QuestCost {
  carrots?: number;
  goldenCarrots?: number;
  clovers?: number;
  berries?: number;
  mushrooms?: number;
}

export type BunnyActionAnimKind =
  | 'bake'
  | 'garden'
  | 'brew'
  | 'feast'
  | 'restock'
  | 'wish'
  | 'ring'
  | 'mill'
  | 'stargaze';

export interface CountrysideQuestDef {
  id: string;
  title: string;
  stationName: string;
  actionLabel: string;
  animKind: BunnyActionAnimKind;
  xpReward: number;
  scoreReward: number;
  cost: QuestCost;
  targetX: number;
  targetZ: number;
  interiorId?: string;
  landmarkId?: string;
  stationX?: number;
  stationZ?: number;
  minRescuedBabies?: number;
  autoCompleteOnBabies?: number;
  autoCompleteOnCostumes?: number;
  completionMessage: string;
}

export interface CountrysideOrder {
  id: string;
  seedIndex: number;
  title: string;
  requester: string;
  cost: QuestCost;
  xpReward: number;
  scoreReward: number;
}

export interface TrialCourseDef {
  id: string;
  name: string;
  region: RegionId;
  startX: number;
  startZ: number;
  timeLimitSec: number;
  xpReward: number;
  scoreReward: number;
  rings: Array<{ x: number; z: number; yOffset: number }>;
}

export interface ActiveTrialState {
  courseId: string;
  name: string;
  timeLeft: number;
  elapsed: number;
  ringsCollected: number;
  totalRings: number;
}

export type VillageProjectId =
  | 'bunny_playground'
  | 'bakery_patio'
  | 'butterfly_garden'
  | 'wishing_fountain'
  | 'lantern_promenade'
  | 'burrow_makeover'
  | 'clock_tower'
  | 'carrot_windmill'
  | 'pond_gazebo'
  | 'bandstand'
  | 'greenhouse'
  | 'treehouse';

export interface BrigadeUpgrades {
  volley: number; // 0..5 faster fire rate
  power: number; // 0..5 stronger carrot shots
  recruits: number; // 0..5 (+2 starting bunnies each)
}

export interface ActiveHideAndSeekState {
  region: RegionId;
  regionName: string;
  foundIds: string[];
  totalCount: number;
  timeLeft: number;
  hiderNames: string[];
  clue: string;
}

export type WorldEventKind = 'golden_shower' | 'firefly_catch' | 'merchant_wagon';

export interface ActiveWorldEventState {
  id: string;
  kind: WorldEventKind;
  title: string;
  subtitle: string;
  region: RegionId;
  regionName: string;
  x: number;
  z: number;
  timeLeft: number;
  progress: number;
  target: number;
}

export type GardenSeedId = 'clover' | 'carrot' | 'berry' | 'sunflower' | 'golden_carrot';

export interface GardenSeedDef {
  id: GardenSeedId;
  name: string;
  shortName: string;
  costCarrots: number | null; // null = quest-only rare seed
  growDurationSec: number; // Real-time growth in seconds (2–5 min)
  unlockGardenLevel: number;
  yieldLabel: string;
  xpReward: number;
  description: string;
  accentHex: string;
}

export const GARDEN_PATCH_UNLOCK_COST = 150; // Carrots to unlock +3 patches (up to 12)
export const GARDEN_MAX_PATCHES = 12;

export const GARDEN_SEEDS: Record<GardenSeedId, GardenSeedDef> = {
  clover: {
    id: 'clover',
    name: 'Lucky Clover Seeds',
    shortName: 'Clover',
    costCarrots: 3,
    growDurationSec: 120, // 2 min real time
    unlockGardenLevel: 1,
    yieldLabel: '1 Lucky Clover',
    xpReward: 12,
    description: 'Fast-growing 4-leaf clover used in Poppy’s quests & orders.',
    accentHex: '#22c55e',
  },
  carrot: {
    id: 'carrot',
    name: 'Crisp Carrot Seeds',
    shortName: 'Carrot',
    costCarrots: 5,
    growDurationSec: 150, // 2.5 min real time
    unlockGardenLevel: 1,
    yieldLabel: '3–5 Carrots',
    xpReward: 15,
    description: 'Sweet burrow carrots that sprout in a plump bundle.',
    accentHex: '#f97316',
  },
  berry: {
    id: 'berry',
    name: 'Wild Berry Bush Seeds',
    shortName: 'Berry Bush',
    costCarrots: 8,
    growDurationSec: 180, // 3 min real time
    unlockGardenLevel: 2,
    yieldLabel: '3 Wild Berries',
    xpReward: 20,
    description: 'Unlocks at Garden Lv 2. Grows juicy ruby valley berries.',
    accentHex: '#e11d64',
  },
  sunflower: {
    id: 'sunflower',
    name: 'Giant Sunflower Seeds',
    shortName: 'Sunflower',
    costCarrots: 15,
    growDurationSec: 240, // 4 min real time
    unlockGardenLevel: 3,
    yieldLabel: '30 XP + Bright Bloom',
    xpReward: 30,
    description: 'Unlocks at Garden Lv 3. Full garden of blooms gives +1 Bunny Brigade squad!',
    accentHex: '#eab308',
  },
  golden_carrot: {
    id: 'golden_carrot',
    name: 'Golden Carrot Seed',
    shortName: 'Golden Carrot',
    costCarrots: null, // Rare quest reward only
    growDurationSec: 300, // 5 min real time
    unlockGardenLevel: 1,
    yieldLabel: '1 Golden Carrot',
    xpReward: 55,
    description: 'Rare shimmering seed earned from garden quests. Yields a Golden Carrot!',
    accentHex: '#f59e0b',
  },
};

export interface GardenPatchState {
  id: number; // 0..11
  seed: GardenSeedId | null;
  plantedAt: number; // Unix timestamp ms (0 when empty)
  watered: boolean;
}

export interface GardenSaveState {
  unlockedPatches: number; // 6, 9, or 12
  patches: GardenPatchState[];
  seeds: Record<GardenSeedId, number>;
  totalHarvests: number;
  giantHarvests: number;
  bestCropLabel: string;
  plantedFirstCarrot: boolean;
}

export interface GardenLevelInfo {
  level: number;
  title: string;
  harvestsInLevel: number;
  harvestsForNext: number;
  nextUnlockLabel: string | null;
  progress: number;
}

export function getGardenLevelInfo(totalHarvests: number): GardenLevelInfo {
  const safe = Math.max(0, Math.floor(totalHarvests));
  // Lv 1: 0-2, Lv 2: 3-5 (Berries), Lv 3: 6-9 (Sunflowers), Lv 4: 10-14, Lv 5+: 15+ (Scarecrow)
  const thresholds = [0, 3, 6, 10, 15, 25, 40, 60];
  let level = 1;
  for (let i = 1; i < thresholds.length; i++) {
    if (safe >= thresholds[i]) level = i + 1;
  }
  const curBase = thresholds[Math.min(level - 1, thresholds.length - 1)];
  const nextReq = thresholds[Math.min(level, thresholds.length - 1)];
  const span = Math.max(1, nextReq - curBase);
  const inLvl = Math.max(0, safe - curBase);
  const titles = [
    'Sprout Tender',
    'Berry Planter',
    'Sunflower Keeper',
    'Meadow Botanist',
    'Scarecrow Master',
    'Golden Harvester',
    'Grand Burrow Gardener',
    'Valley Flora Legend',
  ];
  const nextUnlockLabel =
    level < 2
      ? 'Lv 2: Unlock Berry Bush Seeds'
      : level < 3
        ? 'Lv 3: Unlock Sunflower Seeds'
        : level < 5
          ? 'Lv 5: Unlock Cozy Bunny Scarecrow'
          : null;
  return {
    level,
    title: titles[Math.min(level - 1, titles.length - 1)],
    harvestsInLevel: inLvl,
    harvestsForNext: level >= thresholds.length ? span : span,
    nextUnlockLabel,
    progress: level >= thresholds.length ? 1 : Math.min(1, inLvl / span),
  };
}

export interface NpcDef {
  id: string;
  name: string;
  role: string;
  region: RegionId;
  appearance: BunnyAppearance;
  waypoints: Array<{ x: number; z: number }>;
  gift: QuestCost;
  giftLabel: string;
  greetings: string[];
  friendLines: string[];
}

export interface NpcMapPosition {
  id: string;
  name: string;
  role: string;
  x: number;
  z: number;
  furColor: FurColorId;
}

export interface ActiveNpcChat {
  npcId: string;
  name: string;
  role: string;
  appearance: BunnyAppearance;
  message: string;
  giftNote?: string;
  isFirstMeeting: boolean;
  isBaby?: boolean;
  personality?: string;
}

export type BabyDifficulty = 'easy' | 'medium' | 'hard';

export interface BabyBunnyDef {
  id: string;
  name: string;
  personality: string;
  thankYouLine: string;
  region: RegionId;
  difficulty: BabyDifficulty;
  spotHint: string;
  x: number;
  z: number;
  yOffset?: number;
  furColor: FurColorId;
  scarfColor: Exclude<ScarfColorId, 'none'>;
}

export interface BabyMapState {
  id: string;
  name: string;
  region: RegionId;
  x: number;
  z: number;
  rescued: boolean;
  discoveredNear: boolean;
  furColor: FurColorId;
  scarfColor: Exclude<ScarfColorId, 'none'>;
}

export interface TrailPoint {
  x: number;
  z: number;
}

export interface TrackedGoalInfo {
  id: string;
  title: string;
  subtitle: string;
  x: number;
  z: number;
  distance: number;
  angleDiffRad: number; // Relative to camera forward so arrow points straight ahead when 0
  readyToComplete: boolean;
}

export interface SaveData {
  version: number;
  slotId: string;
  slotName: string;
  playerPos: { x: number; y: number; z: number };
  playerYaw: number;
  cameraYaw: number;
  score: number;
  level: number;
  xp: number;
  carrots: number;
  goldenCarrots: number;
  clovers: number;
  berries: number;
  apples?: number;
  mushrooms: number;
  ordersCompleted: number;
  trialsCompleted: number;
  collectedIds: string[];
  discoveredLandmarks: string[];
  completedQuests: string[];
  bouncedMushrooms: string[];
  befriendedNpcs: string[];
  rescuedBabies: string[];
  unlockedCostumes: string[];
  brigadeBestScore: number;
  builtProjects: VillageProjectId[];
  brigadeUpgrades: BrigadeUpgrades;
  hideAndSeekWins: number;
  eventsCompleted: number;
  garden: GardenSaveState;
  exploredCells: string[];
  trailPoints: TrailPoint[];
  activeOrder: CountrysideOrder | null;
  bestTrialTimes: Record<string, number>;
  trackedGoalId: string | null;
  appearance: BunnyAppearance;
  settings: GameSettings;
  lastSavedAt: number;
  /** Your Underground Burrow (rooms, furniture, mail, reviews). Optional so old saves still load. */
  burrow?: import('./burrow/burrowData').BurrowSave;
  /** Fishing: journal, gear, aquarium, maps… Optional so old saves still load. */
  fishing?: import('./fishing/fishingData').FishingSave;
  /** Apple Orchard: harvest timestamps per tree/basket id */
  appleHarvests?: Record<string, number>;
  /** Bramble River boating progress */
  boating?: BoatingSave;
}

export interface CloudSaveSlotMeta {
  slotId: string;
  slotName: string;
  score: number;
  level: number;
  xp: number;
  regionName: string;
  carrots: number;
  clovers: number;
  completedQuestsCount: number;
  furColor: FurColorId;
  updatedAtMs: number;
  saveData: SaveData;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  accountHandle: string;
  photoURL: string;
  score: number;
  level: number;
  levelTitle: string;
  totalClovers: number;
  questsCompleted: number;
  trialsCompleted: number;
  furColor: string;
  activeSlotName: string;
  isOnline: boolean;
  updatedAtMs: number;
}

export interface HudToast {
  id: string;
  kind:
    | 'xp'
    | 'carrot'
    | 'golden'
    | 'clover'
    | 'berry'
    | 'mushroom'
    | 'discovery'
    | 'level'
    | 'quest'
    | 'trial'
    | 'rescue'
    | 'costume'
    | 'info';
  title: string;
  subtitle?: string;
  createdAt: number;
}

export type CostumeCategory = 'hat' | 'ear' | 'scarf' | 'pack' | 'glasses';

export interface CostumeUnlockEvent {
  id: string;
  category: CostumeCategory;
  categoryLabel: string;
  itemId: string;
  itemName: string;
  regionName: string;
  totalUnlocked: number;
  totalBubbles: number;
  createdAt: number;
}

export interface LevelInfo {
  level: number;
  title: string;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progress: number;
}

export type BoatKindId = 'leaf' | 'walnut' | 'lily' | 'canoe' | 'speedboat';
export interface BoatingSave {
  unlocked: BoatKindId[];
  favorite: BoatKindId | null;
  rides: number;
  bigAirs: number;
}

export interface NearbyInteractable {
  id: string;
  kind:
    | 'fishing'
    | 'boat'
    | 'apples'
    | 'landmark'
    | 'quest'
    | 'enter_house'
    | 'exit_house'
    | 'trial'
    | 'order_board'
    | 'regrow'
    | 'npc'
    | 'baby_rescue'
    | 'village_baby'
    | 'brigade_post'
    | 'furniture_shop'
    | 'costume_bubble'
    | 'projects_stand'
    | 'wishing_well'
    | 'hide_seek_baby'
    | 'merchant_wagon'
    | 'garden_patch'
    | 'seed_shop';
  label: string;
  actionShort: string;
  description: string;
  canAct?: boolean;
}

export interface HudSnapshot {
  slotId: string;
  slotName: string;
  playerPos: { x: number; y: number; z: number };
  playerYaw: number;
  cameraYaw: number;
  region: RegionId;
  regionName: string;
  currentInteriorId: string | null;
  currentInteriorName: string | null;
  score: number;
  levelInfo: LevelInfo;
  totalXp: number;
  carrots: number;
  goldenCarrots: number;
  clovers: number;
  berries: number;
  apples?: number;
  mushrooms: number;
  ordersCompleted: number;
  trialsCompleted: number;
  collectedIds: string[];
  collectedCount: number;
  totalCollectibles: number;
  discoveredLandmarks: string[];
  completedQuests: string[];
  befriendedNpcs: string[];
  npcPositions: NpcMapPosition[];
  rescuedBabies: string[];
  babyMapStates: BabyMapState[];
  unlockedCostumes: string[];
  brigadeBestScore: number;
  brigadeStartingSquad: number;
  builtProjects: VillageProjectId[];
  brigadeUpgrades: BrigadeUpgrades;
  hideAndSeekWins: number;
  eventsCompleted: number;
  garden: GardenSaveState;
  sunflowerBrigadeBonus: boolean;
  activeHideAndSeek: ActiveHideAndSeekState | null;
  activeWorldEvent: ActiveWorldEventState | null;
  nextEventInSec: number;
  exploredCells: string[];
  trailPoints: TrailPoint[];
  activeOrder: CountrysideOrder | null;
  bestTrialTimes: Record<string, number>;
  activeTrial: ActiveTrialState | null;
  trackedGoal: TrackedGoalInfo | null;
  nearbyInteractable: NearbyInteractable | null;
  isSprinting: boolean;
  isAirborne: boolean;
  isPointerLocked: boolean;
  lastSavedAt: number;
  /** Set while riding a boat (touch Hop button becomes Boost) */
  boating?: { kind: BoatKindId; name: string } | null;
  /** Swimming in deep water */
  swimming?: boolean;
}

export const FUR_PALETTES: Record<
  FurColorId,
  { name: string; primary: string; belly: string; innerEar: string; swatch: string; isDark?: boolean }
> = {
  cream: {
    name: 'Cream Puff',
    primary: '#f4ead8',
    belly: '#fffaf0',
    innerEar: '#f0b0aa',
    swatch: '#f4ead8',
  },
  charcoal: {
    name: 'Charcoal Soot',
    primary: '#2c3036',
    belly: '#515761',
    innerEar: '#c98892',
    swatch: '#2c3036',
    isDark: true,
  },
  cinnamon: {
    name: 'Cinnamon',
    primary: '#c9885b',
    belly: '#f5dfc8',
    innerEar: '#e8a49c',
    swatch: '#c9885b',
  },
  espresso: {
    name: 'Cocoa Bean',
    primary: '#593b2b',
    belly: '#b58d70',
    innerEar: '#d89a98',
    swatch: '#593b2b',
    isDark: true,
  },
  pebble: {
    name: 'Pebble Gray',
    primary: '#9aa3ad',
    belly: '#e7ebef',
    innerEar: '#ebb2b0',
    swatch: '#9aa3ad',
  },
  honey: {
    name: 'Honey Oat',
    primary: '#e5b96f',
    belly: '#fcf2dc',
    innerEar: '#f0aba3',
    swatch: '#e5b96f',
  },
  peach: {
    name: 'Apricot',
    primary: '#e89a74',
    belly: '#fce5d4',
    innerEar: '#f2a2a8',
    swatch: '#e89a74',
  },
  lilac: {
    name: 'Lavender',
    primary: '#b9a8d4',
    belly: '#efeaf8',
    innerEar: '#f0b6c8',
    swatch: '#b9a8d4',
  },
  snowdrop: {
    name: 'Snowdrop',
    primary: '#f6f8fa',
    belly: '#ffffff',
    innerEar: '#f5b8bd',
    swatch: '#f6f8fa',
  },
};

export const SCARF_PALETTES: Record<
  ScarfColorId,
  { name: string; hex: string; stripe: string }
> = {
  none: { name: 'No Scarf', hex: '#000000', stripe: '#000000' },
  clover: { name: 'Clover Green', hex: '#3d9956', stripe: '#a6e08b' },
  berry: { name: 'Berry Red', hex: '#d14b5a', stripe: '#f7c2c7' },
  sunflower: { name: 'Buttercup Gold', hex: '#e8a825', stripe: '#fde89b' },
  sky: { name: 'Brook Blue', hex: '#3b8ec2', stripe: '#b7e1f7' },
  lavender: { name: 'Starlight Lilac', hex: '#8b6bc4', stripe: '#e0d1ff' },
  coral: { name: 'Orchard Coral', hex: '#e66c4c', stripe: '#ffd1be' },
  obsidian: { name: 'Midnight Plaid', hex: '#353a42', stripe: '#a2aab8' },
  sunbeam: { name: 'Sunbeam Ribbon', hex: '#ffd038', stripe: '#fff7c2' },
  knit_stripe: { name: 'Rainbow Knit', hex: '#e8685a', stripe: '#56c2d6' },
  polka_dot: { name: 'Berry Polka Dot', hex: '#d4487e', stripe: '#fff5f8' },
};

export const EYE_COLORS: Record<EyeColorId, { name: string; hex: string }> = {
  espresso: { name: 'Espresso', hex: '#261a14' },
  amber: { name: 'Amber Gold', hex: '#c77d1a' },
  emerald: { name: 'Meadow', hex: '#268049' },
  sky: { name: 'Brook Blue', hex: '#2b6cb0' },
};

export const LEVEL_TITLES = [
  'Little Sprout',
  'Meadow Hopper',
  'Clover Scout',
  'Trailblazer Bunny',
  'Sunbeam Seeker',
  'Grove Wanderer',
  'Golden Forager',
  'Countryside Legend',
  'Orchard Keeper',
  'Starlight Pioneer',
  'Blossom Ranger',
  'Windmill Steward',
  'Ridge Wayfinder',
  'Emerald Guardian',
  'Grand Burrow Champion',
  'Valley Luminary',
  // levels 17-99, a new title every 7 levels
  'Moonlit Explorer',
  'Riverboat Captain',
  'Mountain Rambler',
  'Wildflower Sage',
  'Hearth Hero',
  'Thunderhop Ace',
  'Lantern Bearer',
  'Comet Chaser',
  'Aurora Hopper',
  'Grand Meadow Marshal',
  'Keeper of Cloverfield',
  // level 100
  'Legend of Bunnyburrow',
];
export const MAX_LEVEL = 100;

/** Title for a level: one per level up to 16, then a new one every 7 levels, and a final title at 100. */
export function levelTitleFor(level: number): string {
  if (level >= MAX_LEVEL) return LEVEL_TITLES[LEVEL_TITLES.length - 1];
  if (level <= 16) return LEVEL_TITLES[Math.max(0, level - 1)];
  return LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 2, 15 + Math.floor((level - 16) / 7))];
}

export function getLevelInfo(totalXp: number, rescuedBabiesCount = 0): LevelInfo {
  let level = 1;
  let remaining = Math.max(0, totalXp);
  let needed = 60;

  while (remaining >= needed && level < MAX_LEVEL) {
    remaining -= needed;
    level += 1;
    needed = 60 + (level - 1) * 35;
  }

  const baseTitle = levelTitleFor(level);
  const title = rescuedBabiesCount >= 24 ? 'Burrow Guardian' : baseTitle;
  return {
    level,
    title,
    xpIntoLevel: remaining,
    xpForNextLevel: needed,
    progress: Math.min(1, remaining / needed),
  };
}
