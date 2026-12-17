// Fishing system: pure data + rules (no Three.js / React) so it can be unit-tested.

export type SpotId = 'pond' | 'brook' | 'falls' | 'grotto' | 'ice';
export type FightStyle = 'wiggler' | 'puller' | 'leaper' | 'zigzagger' | 'sleeper';
export type Phase = 'dawn' | 'day' | 'golden' | 'dusk' | 'night';
export type Season = 'winter' | 'spring' | 'summer' | 'autumn';
export type BaitId = 'none' | 'carrot_bits' | 'berry_mash' | 'clover_sprig' | 'glow_grub';
export type RodId = 'twig' | 'willow' | 'bamboo' | 'golden';
export type FishShape = 'round' | 'long' | 'flat' | 'puffer' | 'cat' | 'shrimp' | 'eel' | 'boot' | 'duck' | 'sock' | 'frog' | 'letter' | 'bottle';

export interface FishColors { body: string; belly: string; fin: string; accent?: string }

export interface FishDef {
  id: string;
  name: string;
  spots: SpotId[];
  rarity: 0 | 1 | 2 | 3 | 4 | 5; // 0 = joke catch
  style: FightStyle;
  size: [number, number]; // cm
  time?: Phase[];
  weather?: 'rain' | 'afterRain';
  seasons?: Season[];
  months?: number[]; // 0-11
  bait?: BaitId;
  goldenOnly?: boolean; // golden-hour etc handled by time; this = only from golden ripples
  hint: string;
  flavor: string;
  shape: FishShape;
  colors: FishColors;
  phases?: FightStyle[]; // multi-phase boss reels
  journal?: boolean; // false = not counted as a species
  special?: 'wishing' | 'frog' | 'letter' | 'sock' | 'duck' | 'boot' | 'bottle';
}

const c = (body: string, belly: string, fin: string, accent?: string): FishColors => ({ body, belly, fin, accent });

export const FISH: FishDef[] = [
  // --- Dragonfly Pond ---
  { id: 'minnow', name: 'Minnow', spots: ['pond'], rarity: 1, style: 'wiggler', size: [4, 9], hint: 'Everywhere, all the time. Say hi!', flavor: 'Small, speedy, and very proud of it.', shape: 'long', colors: c('#a9c3cf', '#eef6f6', '#8fb1c0') },
  { id: 'sunfish', name: 'Sunfish', spots: ['pond'], rarity: 1, style: 'wiggler', size: [10, 22], time: ['dawn', 'day', 'golden'], hint: 'Basks in the pond on sunny days.', flavor: 'Smiles at everyone. Even herons.', shape: 'round', colors: c('#f4b64a', '#ffe4a1', '#e48a3a', '#5fa6c9') },
  { id: 'perch', name: 'Perch', spots: ['pond'], rarity: 2, style: 'wiggler', size: [15, 35], bait: 'carrot_bits', hint: 'Can’t resist Carrot Bits.', flavor: 'Stripy and a little bit vain.', shape: 'long', colors: c('#a7c35a', '#f1efbd', '#e8823e', '#4e6b2d') },
  { id: 'lily_carp', name: 'Lily Carp', spots: ['pond'], rarity: 2, style: 'puller', size: [30, 70], hint: 'Lazes under the lily pads.', flavor: 'Has opinions about water lilies.', shape: 'round', colors: c('#d9a55a', '#f6e3b4', '#c4813b') },
  { id: 'bubble_guppy', name: 'Bubble Guppy', spots: ['pond'], rarity: 2, style: 'wiggler', size: [3, 7], bait: 'berry_mash', hint: 'Follows the scent of Berry Mash.', flavor: 'Blows bubbles when nervous. Always nervous.', shape: 'round', colors: c('#8fd3f0', '#e6f7ff', '#ff9ad0') },
  { id: 'blushing_koi', name: 'Blushing Koi', spots: ['pond'], rarity: 4, style: 'puller', size: [40, 80], time: ['day', 'golden'], hint: 'A shy koi. Turns pink when caught.', flavor: 'Oh! You noticed me?', shape: 'long', colors: c('#fff4ea', '#ffffff', '#ff8fa8', '#ff6f8f') },
  { id: 'moonfish', name: 'Moonfish', spots: ['pond'], rarity: 4, style: 'leaper', size: [20, 45], time: ['night'], hint: 'Glows softly, only at night.', flavor: 'Hums lullabies to the lily pads.', shape: 'round', colors: c('#cfd8ff', '#f5f7ff', '#9fb0ff', '#fffbd0') },
  { id: 'clover_fish', name: 'Clover Fish', spots: ['pond'], rarity: 4, style: 'wiggler', size: [12, 28], weather: 'afterRain', bait: 'clover_sprig', hint: 'After rain, with a Clover Sprig…', flavor: 'Lucky to catch. Luckier to release?', shape: 'flat', colors: c('#6fcf7a', '#e6f9d8', '#3ea956', '#ffffff') },
  { id: 'carrot_goby', name: 'Carrot Goby', spots: ['pond', 'brook'], rarity: 2, style: 'wiggler', size: [6, 14], bait: 'carrot_bits', time: ['dawn', 'day'], hint: 'Daytime nibbler that loves Carrot Bits.', flavor: 'Orange is its whole personality.', shape: 'long', colors: c('#ff9a3c', '#ffe0b8', '#5fae4a') },
  { id: 'firefly_loach', name: 'Firefly Loach', spots: ['pond'], rarity: 3, style: 'zigzagger', size: [10, 20], time: ['dusk', 'night'], bait: 'glow_grub', hint: 'Glow Grubs at dusk or night.', flavor: 'Tail lights up like a tiny lantern.', shape: 'eel', colors: c('#6b5b3e', '#d9c98f', '#fff27a', '#fff27a') },
  { id: 'blossom_minnow', name: 'Blossom Minnow', spots: ['pond'], rarity: 2, style: 'wiggler', size: [5, 10], seasons: ['spring'], hint: 'Spring only, among the petals.', flavor: 'Smells faintly of cherry blossom.', shape: 'long', colors: c('#ffc3d6', '#fff0f5', '#ff9ab8') },
  { id: 'sunny_bluegill', name: 'Sunny Bluegill', spots: ['pond'], rarity: 2, style: 'wiggler', size: [10, 24], seasons: ['summer'], hint: 'A summer regular.', flavor: 'Wears its sunglasses on the inside.', shape: 'round', colors: c('#5b9fd6', '#ffe08a', '#3c72a8') },
  { id: 'snowflake_smelt', name: 'Snowflake Smelt', spots: ['pond', 'brook'], rarity: 3, style: 'wiggler', size: [8, 18], seasons: ['winter'], hint: 'Only in winter’s chill.', flavor: 'No two are quite alike.', shape: 'long', colors: c('#dceef8', '#ffffff', '#a8d4ec', '#ffffff') },
  { id: 'old_whiskers', name: 'Old Whiskers', spots: ['pond'], rarity: 5, style: 'puller', size: [110, 160], time: ['night'], bait: 'berry_mash', hint: 'A legend. Night, Berry Mash, patience…', flavor: 'Wears a tiny straw hat. Nobody knows why.', shape: 'cat', colors: c('#6d6152', '#c9b99a', '#4f463b', '#e8c46a'), phases: ['puller', 'leaper', 'zigzagger'] },
  // --- Babbling Brook ---
  { id: 'pebble_darter', name: 'Pebble Darter', spots: ['brook'], rarity: 1, style: 'wiggler', size: [5, 12], hint: 'Darts between the brook pebbles.', flavor: 'Speckled like a river stone.', shape: 'long', colors: c('#9a9a8a', '#e4e1d2', '#7f7b6a', '#5a574c') },
  { id: 'dawn_dace', name: 'Dawn Dace', spots: ['brook'], rarity: 2, style: 'wiggler', size: [10, 20], time: ['dawn'], hint: 'Early bunny gets the dace.', flavor: 'Up before the sun, every single day.', shape: 'long', colors: c('#f2c6a0', '#fff1e0', '#e79a74') },
  { id: 'honey_shiner', name: 'Honey Shiner', spots: ['brook'], rarity: 2, style: 'wiggler', size: [8, 16], bait: 'berry_mash', time: ['day'], hint: 'Sweet tooth. Berry Mash by day.', flavor: 'Sparkles like a drop of honey.', shape: 'long', colors: c('#f3c24a', '#fff2b8', '#d99a1e') },
  { id: 'rainbow_trout', name: 'Rainbow Trout', spots: ['brook'], rarity: 3, style: 'leaper', size: [25, 60], weather: 'afterRain', hint: 'Shows its colours after rain.', flavor: 'Brought its own rainbow.', shape: 'long', colors: c('#9cb88a', '#f8e6ef', '#c58aa0', '#ff8fb0') },
  { id: 'brook_salmon', name: 'Brook Salmon', spots: ['brook'], rarity: 3, style: 'leaper', size: [40, 85], hint: 'A strong leaper. Tap at the top of each jump!', flavor: 'Swims upstream on principle.', shape: 'long', colors: c('#d98a6a', '#ffe0cf', '#b06648') },
  { id: 'maple_trout', name: 'Maple Trout', spots: ['brook'], rarity: 3, style: 'leaper', size: [25, 50], seasons: ['autumn'], hint: 'Autumn leaves drift; so does this trout.', flavor: 'Smells a bit like syrup.', shape: 'long', colors: c('#d8743a', '#ffd9a8', '#a8452a') },
  { id: 'grumpy_puffer', name: 'Grumpy Pufferfish', spots: ['brook'], rarity: 2, style: 'sleeper', size: [10, 25], hint: 'Grumbles in the shallows.', flavor: 'Puffs up when caught. Hmph.', shape: 'puffer', colors: c('#d9c97a', '#fff6cf', '#b9a650') },
  { id: 'brook_phantom', name: 'Brook Phantom', spots: ['brook'], rarity: 5, style: 'zigzagger', size: [60, 95], time: ['golden'], hint: 'Translucent. Only at golden hour.', flavor: 'You can see the sunset through it.', shape: 'long', colors: c('rgba(220,240,255,0.55)', 'rgba(255,255,255,0.7)', 'rgba(255,214,150,0.7)', '#ffe7a8'), phases: ['zigzagger', 'leaper', 'puller'] },
  // --- Hidden Waterfall Pool ---
  { id: 'mossback_bass', name: 'Mossback Bass', spots: ['falls'], rarity: 2, style: 'puller', size: [25, 55], hint: 'Hides in the mossy waterfall pool.', flavor: 'Literally has moss on its back.', shape: 'round', colors: c('#5f8a4a', '#e2e8c4', '#3f6a33', '#8fbf5a') },
  { id: 'fern_pike', name: 'Fern Pike', spots: ['falls'], rarity: 3, style: 'zigzagger', size: [40, 90], hint: 'Darts side to side. Steer against it!', flavor: 'Fronds for fins. Fancy.', shape: 'eel', colors: c('#6aa85a', '#e7f4cf', '#3f7f3a') },
  { id: 'sleepy_catfish', name: 'Sleepy Catfish', spots: ['falls'], rarity: 3, style: 'sleeper', size: [30, 70], time: ['dusk', 'night'], hint: 'Snoozes by night in a nightcap.', flavor: 'Zzz… five more minutes…', shape: 'cat', colors: c('#8a7ea8', '#e4def0', '#6a5e88', '#6f9fe0') },
  { id: 'acorn_chub', name: 'Acorn Chub', spots: ['falls'], rarity: 2, style: 'puller', size: [15, 35], seasons: ['autumn'], hint: 'Fattens up in autumn.', flavor: 'Round as an acorn, twice as nutty.', shape: 'round', colors: c('#a8743e', '#f0d9b0', '#7a5228') },
  { id: 'velvet_eel', name: 'Velvet Eel', spots: ['falls'], rarity: 3, style: 'zigzagger', size: [40, 80], time: ['night'], bait: 'glow_grub', hint: 'Night + Glow Grub, by the falls.', flavor: 'Soft as a moonlit blanket.', shape: 'eel', colors: c('#3d3f6a', '#a3a6d6', '#6a6fb8') },
  { id: 'queen_lily', name: 'Queen Lily', spots: ['falls'], rarity: 5, style: 'puller', size: [90, 140], time: ['dawn', 'golden'], bait: 'clover_sprig', hint: 'Royalty. Dawn or golden hour, Clover Sprig.', flavor: 'A giant white-and-gold koi. Bow, please.', shape: 'long', colors: c('#fffaf0', '#ffffff', '#f1c75a', '#e8b13a'), phases: ['puller', 'zigzagger', 'leaper'] },
  // --- Burrow Mushroom Grotto spring ---
  { id: 'glow_tetra', name: 'Glow Tetra', spots: ['grotto'], rarity: 2, style: 'wiggler', size: [3, 6], hint: 'Glimmers in the grotto spring.', flavor: 'Its own little night-light.', shape: 'long', colors: c('#5fe0d0', '#dffaf6', '#ff7fd0', '#c8fff6') },
  { id: 'crystal_shrimp', name: 'Crystal Shrimp', spots: ['grotto'], rarity: 3, style: 'wiggler', size: [3, 8], hint: 'Clear as glass, deep underground.', flavor: 'Clink! (That was a shrimp.)', shape: 'shrimp', colors: c('rgba(200,230,255,0.75)', 'rgba(255,255,255,0.8)', '#b79be8') },
  { id: 'blind_cave_fish', name: 'Blind Cave Fish', spots: ['grotto'], rarity: 3, style: 'puller', size: [8, 16], hint: 'Finds bait by feel in the dark.', flavor: 'Doesn’t need eyes to find snacks.', shape: 'long', colors: c('#f3d6dc', '#fff0f2', '#e8b6c2') },
  // --- Special ---
  { id: 'wishing_fish', name: 'Wishing Fish', spots: ['pond', 'brook', 'falls'], rarity: 5, style: 'sleeper', size: [18, 26], hint: 'A silver whisper. Very, very rare.', flavor: '“Please let me go! I’ll grant a wish!”', shape: 'round', colors: c('#dfe6ee', '#ffffff', '#b9c6d6', '#ffffff'), special: 'wishing' },
  // --- Pebble Peak ice fishing (region not built yet; shown as coming soon) ---
  { id: 'frost_fish', name: 'Frost Fish', spots: ['ice'], rarity: 3, style: 'wiggler', size: [15, 30], months: [11], hint: 'Pebble Peak ice, December only. (Coming soon)', flavor: 'Brrr-illiant.', shape: 'long', colors: c('#bfe3f5', '#ffffff', '#8fc8e8'), journal: false },
  { id: 'snow_char', name: 'Snow Char', spots: ['ice'], rarity: 3, style: 'puller', size: [25, 50], hint: 'Pebble Peak ice. (Coming soon)', flavor: 'Snow on top, sunset underneath.', shape: 'long', colors: c('#e8eef2', '#ffb08a', '#c9d4dc'), journal: false },
  // --- Joke catches ---
  { id: 'old_boot', name: 'Old Boot', spots: ['pond', 'brook', 'falls'], rarity: 0, style: 'sleeper', size: [24, 30], hint: '', flavor: 'Size 9. No sign of the other one.', shape: 'boot', colors: c('#7a5a3e', '#9b7a58', '#4e3a28'), journal: false, special: 'boot' },
  { id: 'rubber_duck', name: 'Rubber Duck', spots: ['pond', 'brook'], rarity: 0, style: 'sleeper', size: [8, 10], hint: '', flavor: 'Squeak!', shape: 'duck', colors: c('#ffd84a', '#fff1a8', '#ff9a3c'), journal: false, special: 'duck' },
  { id: 'lost_sock', name: 'Lost Sock', spots: ['brook', 'falls'], rarity: 0, style: 'sleeper', size: [20, 24], hint: '', flavor: 'Fox-sized. Someone out there is missing this.', shape: 'sock', colors: c('#e85a4a', '#ffffff', '#ffd2a8'), journal: false, special: 'sock' },
  { id: 'pond_frog', name: 'A Frog', spots: ['pond', 'falls'], rarity: 0, style: 'sleeper', size: [6, 9], hint: '', flavor: '“Ribbit. I’d like to go home please.”', shape: 'frog', colors: c('#6fbf5a', '#d8f2c0', '#4f9a3e'), journal: false, special: 'frog' },
  { id: 'soggy_letter', name: 'Soggy Letter', spots: ['pond', 'brook'], rarity: 0, style: 'sleeper', size: [14, 18], hint: '', flavor: 'The ink is smudged, but there’s a name on it…', shape: 'letter', colors: c('#f4ecd6', '#ffffff', '#c9b88f'), journal: false, special: 'letter' },
  { id: 'bottle', name: 'Message in a Bottle', spots: ['pond', 'brook', 'falls', 'grotto'], rarity: 0, style: 'sleeper', size: [20, 26], hint: '', flavor: 'There’s a hand-drawn map inside!', shape: 'bottle', colors: c('rgba(160,220,200,0.7)', '#f4ecd6', '#c49a5a'), journal: false, special: 'bottle' },
];

export const FISH_BY_ID: Record<string, FishDef> = Object.fromEntries(FISH.map((f) => [f.id, f]));
export const JOURNAL_FISH = FISH.filter((f) => f.journal !== false);
export const isLegendary = (f: FishDef) => f.rarity === 5 && f.special !== 'wishing';

export interface SpotDef { id: SpotId; name: string; blurb: string; water: [string, string]; current?: number }
export const SPOTS: Record<SpotId, SpotDef> = {
  pond: { id: 'pond', name: 'Dragonfly Pond', blurb: 'Lily pads, dragonflies and a very old catfish.', water: ['#7cc7d8', '#3e8fae'] },
  brook: { id: 'brook', name: 'Babbling Brook', blurb: 'The current tugs your bobber downstream.', water: ['#8ad4dc', '#4a9fb8'], current: 18 },
  falls: { id: 'falls', name: 'Hidden Waterfall Pool', blurb: 'A secret pool deep in Whispering Woods.', water: ['#6fc0b8', '#2f7f88'] },
  grotto: { id: 'grotto', name: 'Mushroom Grotto Spring', blurb: 'A glowing spring beneath your burrow.', water: ['#5a7fd0', '#2a3a7a'] },
  ice: { id: 'ice', name: 'Pebble Peak', blurb: 'Ice fishing coming soon!', water: ['#dfeff8', '#a8cde0'] },
};

export interface RodDef { id: RodId; name: string; price: number; currency: 'carrot' | 'golden'; perk: string; greenMul: number; biteMul: number; rareMul: number }
export const RODS: RodDef[] = [
  { id: 'twig', name: 'Twig Rod', price: 0, currency: 'carrot', perk: 'A trusty stick with string.', greenMul: 1, biteMul: 1, rareMul: 1 },
  { id: 'willow', name: 'Willow Rod', price: 200, currency: 'carrot', perk: '20% bigger green zone.', greenMul: 1.2, biteMul: 1, rareMul: 1 },
  { id: 'bamboo', name: 'Bamboo Rod', price: 600, currency: 'carrot', perk: 'Bites come faster. Keeps the Willow’s green zone.', greenMul: 1.2, biteMul: 0.6, rareMul: 1 },
  { id: 'golden', name: 'Golden Rod', price: 3, currency: 'golden', perk: 'Rare fish more likely; legendaries may break their rules.', greenMul: 1.2, biteMul: 0.6, rareMul: 1.6 },
];
export const ROD_BY_ID = Object.fromEntries(RODS.map((r) => [r.id, r])) as Record<RodId, RodDef>;

export interface BobberDef { id: string; name: string; price: number; colors: [string, string]; reward?: boolean }
export const BOBBERS: BobberDef[] = [
  { id: 'classic', name: 'Classic', price: 0, colors: ['#e8473e', '#ffffff'] },
  { id: 'carrot', name: 'Carrot', price: 40, colors: ['#ff9a3c', '#5fae4a'] },
  { id: 'duck', name: 'Rubber Duck', price: 60, colors: ['#ffd84a', '#ff9a3c'] },
  { id: 'mushroom', name: 'Mushroom', price: 60, colors: ['#e8473e', '#fff6e6'] },
  { id: 'star', name: 'Star', price: 80, colors: ['#ffd84a', '#fff6c0'] },
  { id: 'heart', name: 'Heart', price: 80, colors: ['#ff7fa8', '#ffd6e4'] },
  { id: 'rainbow', name: 'Rainbow (wish)', price: 0, colors: ['#9b8cff', '#7fe0c8'], reward: true },
  { id: 'golden', name: 'Golden (Pond Legend)', price: 0, colors: ['#f1c75a', '#fff1b0'], reward: true },
];

export interface BaitDef { id: BaitId; name: string; from: string; makes: number; cost: Partial<Record<'carrots' | 'berries' | 'clovers', number>> }
export const BAITS: BaitDef[] = [
  { id: 'carrot_bits', name: 'Carrot Bits', from: '1 carrot → 3', makes: 3, cost: { carrots: 1 } },
  { id: 'berry_mash', name: 'Berry Mash', from: '1 berry → 2', makes: 2, cost: { berries: 1 } },
  { id: 'clover_sprig', name: 'Clover Sprig', from: '1 clover → 2', makes: 2, cost: { clovers: 1 } },
  { id: 'glow_grub', name: 'Glow Grub', from: 'Found in Whispering Woods at night', makes: 0, cost: {} },
];
export const TACKLE_LEVELS = [
  { slots: 2, price: 0 },
  { slots: 3, price: 150 },
  { slots: 4, price: 400 },
];

// ----------------------------------------------------------------------------
// Clock, weather, seasons
// ----------------------------------------------------------------------------
export const CYCLE_MS = 24 * 60 * 60 * 1000; // one real day (US Eastern time)
let anchorReal = Date.now();
let anchorVirtual = Date.now();
let timeScale = 1;
let forcedRain: boolean | null = null;
export const fishingDebug = { enabled: false };

export function virtualNow(real = Date.now()): number {
  return anchorVirtual + (real - anchorReal) * timeScale;
}
export function setTimeScale(scale: number) {
  anchorVirtual = virtualNow();
  anchorReal = Date.now();
  timeScale = Math.max(0.1, scale);
}
export function skipHours(h: number) {
  anchorVirtual += (h / 24) * CYCLE_MS;
}
export function setForcedRain(v: boolean | null) { forcedRain = v; }
export const getTimeScale = () => timeScale;

// The world runs on real US Eastern time (daylight saving handled by the browser).
const DAY_MS = 24 * 60 * 60 * 1000;
let etCacheKey = -1;
let etCacheOffset = 0;
function easternOffsetMs(t: number): number {
  const key = Math.floor(t / 900_000); // refresh every 15 minutes
  if (key === etCacheKey) return etCacheOffset;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23',
    }).formatToParts(new Date(t));
    const v = (k: string) => Number(parts.find((p) => p.type === k)?.value ?? 0);
    const asUtc = Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second'));
    etCacheOffset = Math.round((asUtc - t) / 60_000) * 60_000;
  } catch {
    etCacheOffset = -5 * 3600_000;
  }
  etCacheKey = key;
  return etCacheOffset;
}
/** 0..24 hour of the day in US Eastern time. */
export function gameHour(t = virtualNow()): number {
  const local = t + easternOffsetMs(t);
  return (((local % DAY_MS) + DAY_MS) % DAY_MS) / 3600_000;
}
export function gameDay(t = virtualNow()): number {
  return Math.floor((t + easternOffsetMs(t)) / DAY_MS);
}
export function phaseAt(hour: number): Phase {
  // sunrise starts at 6am, sunset starts at 7pm (Eastern)
  if (hour >= 6 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 18) return 'day';
  if (hour >= 18 && hour < 19) return 'golden';
  if (hour >= 19 && hour < 20.6) return 'dusk';
  return 'night';
}
const hash = (n: number) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};
/** ~15% of in-game days get a rain shower of ~5 game hours. */
function rainWindow(day: number): [number, number] | null {
  if (hash(day * 7 + 3) >= 0.15) return null;
  const start = 3 + hash(day * 13 + 1) * 15;
  return [start, start + 5];
}
export function weatherAt(t = virtualNow()) {
  const day = gameDay(t);
  const h = gameHour(t);
  const w = rainWindow(day);
  let raining = !!w && h >= w[0] && h < w[1];
  let afterRain = raining || (!!w && h >= w[1] && h < w[1] + 8);
  const prev = rainWindow(day - 1);
  if (prev && prev[1] + 8 > 24 && h < prev[1] + 8 - 24) afterRain = true;
  if (forcedRain !== null) {
    raining = forcedRain;
    afterRain = forcedRain || afterRain;
  }
  return { raining, afterRain };
}
export function seasonOf(month: number): Season {
  if (month === 11 || month <= 1) return 'winter';
  if (month <= 4) return 'spring';
  if (month <= 7) return 'summer';
  return 'autumn';
}

export interface Conditions {
  spot: SpotId;
  phase: Phase;
  hour: number;
  raining: boolean;
  afterRain: boolean;
  month: number;
  season: Season;
  bait: BaitId;
  rod: RodId;
  golden: boolean; // cast into a golden ripple
  fireflyNight: boolean;
  weekday: number; // real-world 0=Sun
}

export function currentConditions(spot: SpotId, bait: BaitId, rod: RodId, golden = false, now = new Date()): Conditions {
  const t = virtualNow(now.getTime());
  const hour = gameHour(t);
  const phase = phaseAt(hour);
  const w = weatherAt(t);
  const month = now.getMonth();
  const weekday = now.getDay();
  return {
    spot, phase, hour, raining: w.raining, afterRain: w.afterRain, month, season: seasonOf(month), bait, rod, golden,
    fireflyNight: weekday === 6 && (phase === 'night' || phase === 'dusk'), weekday,
  };
}

export function meetsConditions(f: FishDef, k: Conditions, ignoreRules = false): boolean {
  if (!f.spots.includes(k.spot)) return false;
  if (ignoreRules) return true;
  if (f.time && !f.time.includes(k.phase)) return false;
  if (f.weather === 'rain' && !k.raining) return false;
  if (f.weather === 'afterRain' && !k.afterRain) return false;
  if (f.seasons && !f.seasons.includes(k.season)) return false;
  if (f.months && !f.months.includes(k.month)) return false;
  if (f.bait && f.bait !== k.bait) return false;
  return true;
}

const RARITY_WEIGHT = [6, 60, 30, 12, 5, 1.2];

/** Pick what a fish shadow will turn out to be. rng injectable for tests. */
export function rollFish(k: Conditions, rng: () => number = Math.random): FishDef {
  // surprises first
  if (k.spot !== 'ice' && k.spot !== 'grotto' && rng() < 0.01) return FISH_BY_ID.wishing_fish;
  if (k.spot !== 'ice' && rng() < 0.03) return FISH_BY_ID.bottle;
  const rod = ROD_BY_ID[k.rod];
  const legendRulebreak = k.rod === 'golden' && rng() < 0.08;
  const pool = FISH.filter((f) => f.special !== 'wishing' && f.special !== 'bottle' && (meetsConditions(f, k) || (legendRulebreak && isLegendary(f) && f.spots.includes(k.spot))));
  const weighted = pool
    .filter((f) => !k.golden || f.rarity >= 2)
    .map((f) => {
      let w = RARITY_WEIGHT[f.rarity];
      if (f.rarity >= 3) w *= rod.rareMul * (k.golden ? 2 : 1);
      if (f.bait && f.bait === k.bait) w *= 1.8; // bait specialists show up when you use their bait
      if (k.fireflyNight && f.time?.includes('night')) w *= 2;
      if (k.fireflyNight && f.id === 'moonfish') w *= 2;
      if (isLegendary(f)) w *= 0.6;
      return { f, w };
    });
  const total = weighted.reduce((s, x) => s + x.w, 0);
  if (total <= 0) return FISH_BY_ID.minnow;
  let r = rng() * total;
  for (const x of weighted) {
    r -= x.w;
    if (r <= 0) return x.f;
  }
  return weighted[weighted.length - 1].f;
}

export function rollSize(f: FishDef, perfect: boolean, rng: () => number = Math.random): number {
  const [a, b] = f.size;
  const skew = Math.pow(rng(), 1.6); // big ones are rarer
  let s = a + (b - a) * skew;
  if (perfect) s *= 1.15;
  return Math.round(s * 10) / 10;
}
export const weightKg = (cm: number) => Math.round(0.012 * Math.pow(cm / 10, 3) * 100) / 100;

export function sellPrice(f: FishDef, cm: number, friday: boolean): number {
  const [a, b] = f.size;
  const t = Math.max(0, Math.min(1.3, (cm - a) / Math.max(1, b - a)));
  const base = [1, 2 + Math.round(t * 3), 10 + Math.round(t * 4), 25 + Math.round(t * 15), 40 + Math.round(t * 20), 150 + Math.round(t * 100)][f.rarity];
  return base * (friday ? 2 : 1);
}

// ----------------------------------------------------------------------------
// Save state
// ----------------------------------------------------------------------------
export interface FishRecord { best: number; count: number; spots: SpotId[]; firstAt: number }
export interface CaughtFish { uid: string; id: string; cm: number; at: number }
export interface TreasureMap { id: string; x: number; z: number; place: string; foundAt: number }
export interface Tank { id: string; size: 'bowl' | 'tank' | 'grand'; fish: string[] }

export interface FishingSave {
  version: 1;
  hasRod: boolean;
  rods: RodId[];
  rod: RodId;
  bobbers: string[];
  bobber: string;
  rodSkin: string | null;
  tackleLevel: number;
  bait: Partial<Record<BaitId, number>>;
  equippedBait: BaitId;
  records: Record<string, FishRecord>;
  keep: CaughtFish[];
  quests: string[]; // completed quest ids
  milestones: number[];
  perfectHooks: number;
  goldenCatches: number;
  rainCatches: number;
  totalCatches: number;
  tournamentBest: number; // kg
  wish: { granted: number; kept: number; lastChoice: string | null };
  maps: TreasureMap[];
  digsFound: number;
  legendReturns: Record<string, { returnAt: number; cm: number; seen?: boolean }>;
  letter: { to: string } | null;
  lettersDelivered: number;
  aquariumRoom: boolean;
  tanks: Tank[];
  trophies: string[]; // fish ids mounted
  titles: string[];
  lastGrubAt: number;
}

export function defaultFishing(): FishingSave {
  return {
    version: 1, hasRod: false, rods: [], rod: 'twig', bobbers: ['classic'], bobber: 'classic', rodSkin: null, tackleLevel: 0,
    bait: {}, equippedBait: 'none', records: {}, keep: [], quests: [], milestones: [], perfectHooks: 0, goldenCatches: 0,
    rainCatches: 0, totalCatches: 0, tournamentBest: 0, wish: { granted: 0, kept: 0, lastChoice: null }, maps: [], digsFound: 0,
    legendReturns: {}, letter: null, lettersDelivered: 0, aquariumRoom: false, tanks: [], trophies: [], titles: [], lastGrubAt: 0,
  };
}

export function normalizeFishing(raw: Partial<FishingSave> | null | undefined): FishingSave {
  const d = defaultFishing();
  if (!raw || typeof raw !== 'object') return d;
  const arr = <T,>(v: unknown, fb: T[]): T[] => (Array.isArray(v) ? (v as T[]) : fb);
  const num = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
  const rods = arr<RodId>(raw.rods, []).filter((r) => r in ROD_BY_ID);
  return {
    ...d,
    hasRod: !!raw.hasRod,
    rods,
    rod: raw.rod && rods.includes(raw.rod) ? raw.rod : rods[0] ?? 'twig',
    bobbers: arr<string>(raw.bobbers, d.bobbers).length ? arr<string>(raw.bobbers, d.bobbers) : d.bobbers,
    bobber: typeof raw.bobber === 'string' ? raw.bobber : 'classic',
    rodSkin: typeof raw.rodSkin === 'string' ? raw.rodSkin : null,
    tackleLevel: Math.max(0, Math.min(TACKLE_LEVELS.length - 1, num(raw.tackleLevel, 0))),
    bait: raw.bait && typeof raw.bait === 'object' ? { ...raw.bait } : {},
    equippedBait: (raw.equippedBait as BaitId) ?? 'none',
    records: raw.records && typeof raw.records === 'object' ? { ...raw.records } : {},
    keep: arr<CaughtFish>(raw.keep, []).filter((k) => k && FISH_BY_ID[k.id]),
    quests: arr<string>(raw.quests, []),
    milestones: arr<number>(raw.milestones, []),
    perfectHooks: num(raw.perfectHooks, 0),
    goldenCatches: num(raw.goldenCatches, 0),
    rainCatches: num(raw.rainCatches, 0),
    totalCatches: num(raw.totalCatches, 0),
    tournamentBest: num(raw.tournamentBest, 0),
    wish: { ...d.wish, ...(raw.wish ?? {}) },
    maps: arr<TreasureMap>(raw.maps, []),
    digsFound: num(raw.digsFound, 0),
    legendReturns: raw.legendReturns && typeof raw.legendReturns === 'object' ? { ...raw.legendReturns } : {},
    letter: raw.letter && typeof raw.letter.to === 'string' ? { to: raw.letter.to } : null,
    lettersDelivered: num(raw.lettersDelivered, 0),
    aquariumRoom: !!raw.aquariumRoom,
    tanks: arr<Tank>(raw.tanks, []),
    trophies: arr<string>(raw.trophies, []),
    titles: arr<string>(raw.titles, []),
    lastGrubAt: num(raw.lastGrubAt, 0),
  };
}

export const speciesCaught = (s: FishingSave) => JOURNAL_FISH.filter((f) => s.records[f.id]).length;
export const baitSlotsUsed = (s: FishingSave) => (Object.keys(s.bait) as BaitId[]).filter((b) => (s.bait[b] ?? 0) > 0).length;
export const baitSlots = (s: FishingSave) => TACKLE_LEVELS[s.tackleLevel].slots;
export const canCarryBait = (s: FishingSave, b: BaitId) => (s.bait[b] ?? 0) > 0 || baitSlotsUsed(s) < baitSlots(s);

// ----------------------------------------------------------------------------
// Quests & milestones
// ----------------------------------------------------------------------------
export interface QuestDef { id: string; title: string; reward: { carrots?: number; xp?: number }; done: (s: FishingSave) => boolean }
export const QUESTS: QuestDef[] = [
  { id: 'first_fish', title: 'Catch your first fish', reward: { carrots: 20, xp: 40 }, done: (s) => speciesCaught(s) >= 1 },
  { id: 'five_kinds', title: 'Catch 5 different fish', reward: { carrots: 60, xp: 80 }, done: (s) => speciesCaught(s) >= 5 },
  { id: 'perfect_hook', title: 'Land a Perfect Hook', reward: { carrots: 25, xp: 50 }, done: (s) => s.perfectHooks >= 1 },
  { id: 'golden_ripple', title: 'Catch something in a golden ripple', reward: { carrots: 40, xp: 60 }, done: (s) => s.goldenCatches >= 1 },
  { id: 'rain_catch', title: 'Catch a fish in the rain', reward: { carrots: 30, xp: 50 }, done: (s) => s.rainCatches >= 1 },
  { id: 'old_whiskers', title: 'Reel in Old Whiskers', reward: { carrots: 200, xp: 300 }, done: (s) => !!s.records.old_whiskers },
  { id: 'deliver_letter', title: 'Deliver a soggy letter', reward: { carrots: 30, xp: 40 }, done: (s) => s.lettersDelivered >= 1 },
];

export interface MilestoneDef { at: number; title: string; reward: string }
export const MILESTONES: MilestoneDef[] = [
  { at: 5, title: 'Fishing Hat', reward: 'Straw fishing hat (costume)' },
  { at: 10, title: 'Seafoam', reward: 'Seafoam skin for your rod' },
  { at: 20, title: 'Fisherman’s Vest', reward: 'Fisherman’s vest (worn while fishing)' },
  { at: JOURNAL_FISH.length, title: 'Pond Legend', reward: 'Title “Pond Legend” + Golden Bobber' },
];

export const TANK_DEFS = {
  bowl: { name: 'Fish Bowl', cap: 2, price: 60, furniture: 'fish_bowl' },
  tank: { name: 'Fish Tank', cap: 5, price: 360, furniture: 'aquarium' },
  grand: { name: 'Grand Tank', cap: 8, price: 900, furniture: 'grand_tank' },
} as const;
export const AQUARIUM_ROOM_PRICE = 800;
export function aquariumBonus(s: FishingSave): number {
  if (!s.aquariumRoom) return 0;
  const species = new Set(s.tanks.flatMap((t) => t.fish)).size;
  return Math.min(12, s.tanks.length * 1.5 + species * 0.6 + s.trophies.length * 0.5);
}

// Treasure map dig sites (outdoor, walkable spots around the world)
export const DIG_SITES: Array<{ x: number; z: number; place: string }> = [
  { x: 14, z: 8, place: 'east of the village square' },
  { x: -18, z: 14, place: 'by the meadow fence' },
  { x: 46, z: 24, place: 'near the Brook Falls' },
  { x: 58, z: -40, place: 'in Blossom Orchard' },
  { x: -32, z: -40, place: 'in Whispering Woods' },
  { x: 2, z: 56, place: 'north of Dragonfly Pond' },
  { x: 70, z: 50, place: 'out in the far meadows' },
];

export const LETTER_RECIPIENTS = ['hazel', 'poppy', 'oliver'];
export const LEGEND_RETURN_MS = 7 * 24 * 3600 * 1000;

// ----------------------------------------------------------------------------
// Save transitions (pure)
// ----------------------------------------------------------------------------
export interface FishingChange {
  carrots?: number; golden?: number; berries?: number; clovers?: number; xp?: number; // deltas (negative = spend)
  costumeKey?: string;
  furnitureIds?: string[];
  toast?: { title: string; subtitle?: string };
}
export const cloneFishing = (s: FishingSave): FishingSave => JSON.parse(JSON.stringify(s));

export function applyCatch(s: FishingSave, f: FishDef, cm: number, spot: SpotId, flags: { golden?: boolean; raining?: boolean; now?: number } = {}) {
  const next = cloneFishing(s);
  const now = flags.now ?? Date.now();
  next.totalCatches += 1;
  if (flags.golden) next.goldenCatches += 1;
  if (flags.raining) next.rainCatches += 1;
  let isNew = false, isRecord = false;
  if (f.journal !== false) {
    const rec = next.records[f.id];
    if (!rec) {
      isNew = true;
      next.records[f.id] = { best: cm, count: 1, spots: [spot], firstAt: now };
    } else {
      rec.count += 1;
      if (cm > rec.best) { rec.best = cm; isRecord = true; }
      if (!rec.spots.includes(spot)) rec.spots.push(spot);
    }
  }
  return { next, isNew, isRecord };
}

/** A legendary you released earlier that has come back (bigger!) */
export function returningLegend(s: FishingSave, id: string, now = Date.now()) {
  const r = s.legendReturns[id];
  return r && now >= r.returnAt ? r : null;
}

/** Award any newly finished quests / milestones. Returns updated save and a combined change. */
export function settleRewards(s: FishingSave): { next: FishingSave; change: FishingChange; messages: string[] } {
  const next = cloneFishing(s);
  const change: FishingChange = {};
  const messages: string[] = [];
  for (const q of QUESTS) {
    if (!next.quests.includes(q.id) && q.done(next)) {
      next.quests.push(q.id);
      change.carrots = (change.carrots ?? 0) + (q.reward.carrots ?? 0);
      change.xp = (change.xp ?? 0) + (q.reward.xp ?? 0);
      messages.push(`Quest complete: ${q.title} (+${q.reward.carrots ?? 0} carrots)`);
    }
  }
  const n = speciesCaught(next);
  for (const m of MILESTONES) {
    if (n >= m.at && !next.milestones.includes(m.at)) {
      next.milestones.push(m.at);
      messages.push(`Milestone ${m.at} species: ${m.reward}`);
      if (m.at === 5) change.costumeKey = 'hat:straw';
      if (m.at === 10) next.rodSkin = 'seafoam';
      if (m.at === 20 && !next.titles.includes('vest')) next.titles.push('vest');
      if (m.at === JOURNAL_FISH.length) {
        if (!next.titles.includes('Pond Legend')) next.titles.push('Pond Legend');
        if (!next.bobbers.includes('golden')) next.bobbers.push('golden');
      }
    }
  }
  return { next, change, messages };
}

export const mergeChange = (a: FishingChange, b: FishingChange): FishingChange => ({
  carrots: (a.carrots ?? 0) + (b.carrots ?? 0) || undefined,
  golden: (a.golden ?? 0) + (b.golden ?? 0) || undefined,
  berries: (a.berries ?? 0) + (b.berries ?? 0) || undefined,
  clovers: (a.clovers ?? 0) + (b.clovers ?? 0) || undefined,
  xp: (a.xp ?? 0) + (b.xp ?? 0) || undefined,
  costumeKey: b.costumeKey ?? a.costumeKey,
  furnitureIds: [...(a.furnitureIds ?? []), ...(b.furnitureIds ?? [])],
  toast: b.toast ?? a.toast,
});

export function tournamentMedal(kg: number): 'gold' | 'silver' | 'bronze' | null {
  return kg >= 6 ? 'gold' : kg >= 3 ? 'silver' : kg >= 1 ? 'bronze' : null;
}
export const MEDAL_CARROTS = { bronze: 30, silver: 60, gold: 120 } as const;
