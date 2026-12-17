// =============================================================================
// Your Underground Burrow — pure game data & rules (no Three.js, unit-testable)
// =============================================================================
import { JOURNAL_FISH } from '../fishing/fishingData';

// ----------------------------------------------------------------------------
// Rooms, levels & connections
// ----------------------------------------------------------------------------
export type BurrowRoomId =
  | 'entry'
  | 'living'
  | 'kitchen'
  | 'bedroom'
  | 'library'
  | 'craft'
  | 'bath'
  | 'grotto'
  | 'crystal'
  | 'treasure';

export interface BurrowRoomDef {
  id: BurrowRoomId;
  name: string;
  level: number; // 1 = shallowest
  w: number; // grid cells (1 cell = 1 m)
  d: number;
  digCost: number; // carrots; 0 = open from the start
  digNote: string; // what Digby says before digging
  secret?: boolean;
  special?: 'grotto' | 'crystal';
  /** column on the cross-section map (0..2), purely visual */
  mapCol: number;
}

export const BURROW_ROOMS: BurrowRoomDef[] = [
  { id: 'entry', name: 'Entry Nook', level: 1, w: 6, d: 5, digCost: 0, digNote: '', mapCol: 0 },
  { id: 'living', name: 'Living Room', level: 1, w: 9, d: 7, digCost: 0, digNote: '', mapCol: 1 },
  { id: 'kitchen', name: 'Kitchen & Pantry', level: 2, w: 8, d: 6, digCost: 300, digNote: 'A kitchen right under your living room? I can smell the soup already!', mapCol: 1 },
  { id: 'bedroom', name: 'Bedroom', level: 2, w: 8, d: 6, digCost: 450, digNote: 'Nice soft clay over here. Perfect for a snoozy bedroom.', mapCol: 2 },
  { id: 'library', name: 'Library', level: 3, w: 8, d: 6, digCost: 650, digNote: "Deeper we go! Quiet earth down here, good for books.", mapCol: 1 },
  { id: 'craft', name: 'Craft Room', level: 3, w: 7, d: 6, digCost: 800, digNote: 'Roomy enough for a workbench and a whole lot of yarn.', mapCol: 2 },
  { id: 'bath', name: 'Bath', level: 3, w: 6, d: 5, digCost: 950, digNote: "I hear a little trickle of water. A bath would fit just so!", mapCol: 0 },
  { id: 'grotto', name: 'Mushroom Grotto', level: 4, w: 10, d: 8, digCost: 1300, digNote: 'Glowing mushrooms and a spring, deep down. My whiskers are tingling!', special: 'grotto', mapCol: 1 },
  { id: 'crystal', name: 'Crystal Cavern', level: 5, w: 10, d: 8, digCost: 1700, digNote: "The deepest dig of my career. Something's sparkling down there...", special: 'crystal', mapCol: 1 },
  { id: 'treasure', name: 'Secret Treasure Room', level: 5, w: 5, d: 5, digCost: 2000, digNote: "Psst. There's a hollow behind the crystals. Want me to peek?", secret: true, mapCol: 2 },
];
export const ROOM_BY_ID = Object.fromEntries(BURROW_ROOMS.map((r) => [r.id, r])) as Record<BurrowRoomId, BurrowRoomDef>;

export type ExitKind = 'tunnel' | 'stairs_down' | 'stairs_up' | 'ladder_down' | 'ladder_up' | 'secret';
export interface ExitDef {
  room: BurrowRoomId;
  to: BurrowRoomId;
  kind: ExitKind;
  /** grid cell the exit occupies (kept free of furniture) */
  cx: number;
  cz: number;
  /** wall the exit is set into, for tunnels: 'w' | 'e' | 'n' (back) */
  side: 'w' | 'e' | 'n';
}

/** Each connection appears once per room it touches. */
export const BURROW_EXITS: ExitDef[] = [
  { room: 'entry', to: 'living', kind: 'tunnel', cx: 5, cz: 2, side: 'e' },
  { room: 'living', to: 'entry', kind: 'tunnel', cx: 0, cz: 3, side: 'w' },
  { room: 'living', to: 'kitchen', kind: 'stairs_down', cx: 8, cz: 0, side: 'n' },
  { room: 'kitchen', to: 'living', kind: 'stairs_up', cx: 0, cz: 0, side: 'n' },
  { room: 'kitchen', to: 'bedroom', kind: 'tunnel', cx: 7, cz: 3, side: 'e' },
  { room: 'bedroom', to: 'kitchen', kind: 'tunnel', cx: 0, cz: 3, side: 'w' },
  { room: 'kitchen', to: 'library', kind: 'ladder_down', cx: 7, cz: 0, side: 'n' },
  { room: 'library', to: 'kitchen', kind: 'ladder_up', cx: 0, cz: 0, side: 'n' },
  { room: 'library', to: 'craft', kind: 'tunnel', cx: 7, cz: 3, side: 'e' },
  { room: 'craft', to: 'library', kind: 'tunnel', cx: 0, cz: 3, side: 'w' },
  { room: 'library', to: 'bath', kind: 'tunnel', cx: 0, cz: 3, side: 'w' },
  { room: 'bath', to: 'library', kind: 'tunnel', cx: 5, cz: 2, side: 'e' },
  { room: 'library', to: 'grotto', kind: 'stairs_down', cx: 7, cz: 0, side: 'n' },
  { room: 'grotto', to: 'library', kind: 'stairs_up', cx: 0, cz: 0, side: 'n' },
  { room: 'grotto', to: 'crystal', kind: 'stairs_down', cx: 9, cz: 0, side: 'n' },
  { room: 'crystal', to: 'grotto', kind: 'stairs_up', cx: 0, cz: 0, side: 'n' },
  { room: 'crystal', to: 'treasure', kind: 'secret', cx: 9, cz: 4, side: 'e' },
  { room: 'treasure', to: 'crystal', kind: 'secret', cx: 0, cz: 2, side: 'w' },
];
/** Cells kept clear for fixtures (the round front door in the Entry Nook). */
export const RESERVED_CELLS: Partial<Record<BurrowRoomId, Array<[number, number]>>> = {
  entry: [[2, 0], [3, 0]],
};
export const exitsOf = (room: BurrowRoomId) => BURROW_EXITS.filter((e) => e.room === room);
export const neighborsOf = (room: BurrowRoomId) => [...new Set(exitsOf(room).map((e) => e.to))];

// ----------------------------------------------------------------------------
// Furniture catalog (~80 items in themed sets)
// ----------------------------------------------------------------------------
export type FurnitureSetId =
  | 'cottage'
  | 'garden'
  | 'mushroom'
  | 'woodland'
  | 'bakery'
  | 'crystal'
  | 'library'
  | 'craft'
  | 'bath'
  | 'kitchen'
  | 'cozy'
  | 'grotto'
  | 'seaside'
  | 'festive'
  | 'nursery'
  | 'pottery'
  | 'starry';

export const FURNITURE_SETS: Record<FurnitureSetId, { name: string; color: string }> = {
  cottage: { name: 'Cottage', color: '#d9895b' },
  garden: { name: 'Garden', color: '#6fae4a' },
  mushroom: { name: 'Mushroom', color: '#d6453a' },
  woodland: { name: 'Woodland', color: '#8a5a32' },
  bakery: { name: 'Cozy Bakery', color: '#e6a04a' },
  crystal: { name: 'Crystal', color: '#a77cf0' },
  library: { name: 'Library', color: '#6b5aa8' },
  craft: { name: 'Craft', color: '#e5689a' },
  bath: { name: 'Bath', color: '#4aaec9' },
  kitchen: { name: 'Kitchen', color: '#c98a4a' },
  cozy: { name: 'Cozy Lights', color: '#f2b84b' },
  grotto: { name: 'Grotto', color: '#4fbf8a' },
  seaside: { name: 'Seaside', color: '#3f9fc8' },
  festive: { name: 'Festive', color: '#c9483a' },
  nursery: { name: 'Nursery', color: '#e8a0b8' },
  pottery: { name: 'Pottery Studio', color: '#b8613e' },
  starry: { name: 'Starry Night', color: '#3a4a8a' },
};

export type InteractKind = 'sit' | 'sleep' | 'lamp' | 'music' | 'bath';

export interface FurnitureDef {
  id: string;
  name: string;
  set: FurnitureSetId;
  /** model archetype used by the 3D builder */
  model: string;
  w: number;
  d: number;
  price: number;
  currency: 'carrot' | 'golden';
  rug?: boolean; // lies under furniture
  small?: boolean; // can sit on tables & shelves
  surface?: boolean; // tables & shelves that hold small items
  surfaceY?: number; // top height in metres
  light?: boolean; // counts toward lighting & can glow
  interact?: InteractKind;
  /** only via rewards, never in the daily shop */
  rewardOnly?: boolean;
  /** colour variant: palette overrides for the shared model */
  tint?: Record<string, number>;
}

const F = (
  id: string,
  name: string,
  set: FurnitureSetId,
  model: string,
  w: number,
  d: number,
  price: number,
  extra: Partial<FurnitureDef> = {},
): FurnitureDef => ({ id, name, set, model, w, d, price, currency: 'carrot', ...extra });

export const FURNITURE: FurnitureDef[] = [
  // Cottage
  F('rocking_chair', 'Rocking Chair', 'cottage', 'rocking_chair', 1, 1, 140, { interact: 'sit' }),
  F('quilt_bed', 'Quilt Bed', 'cottage', 'bed_quilt', 2, 3, 480, { interact: 'sleep' }),
  F('spinning_wheel', 'Spinning Wheel', 'cottage', 'spinning_wheel', 1, 1, 260),
  F('cottage_table', 'Cottage Table', 'cottage', 'table_rect', 2, 1, 160, { surface: true, surfaceY: 0.72 }),
  F('cottage_chair', 'Cottage Chair', 'cottage', 'chair', 1, 1, 70, { interact: 'sit' }),
  F('patchwork_rug', 'Patchwork Rug', 'cottage', 'rug_patch', 3, 2, 110, { rug: true }),
  F('cottage_dresser', 'Cottage Dresser', 'cottage', 'dresser', 2, 1, 220, { surface: true, surfaceY: 0.86 }),
  F('cottage_lamp', 'Cottage Lamp', 'cottage', 'table_lamp', 1, 1, 60, { small: true, light: true, interact: 'lamp' }),
  // Garden
  F('potted_fern', 'Potted Fern', 'garden', 'plant_fern', 1, 1, 45),
  F('sunflower_lamp', 'Sunflower Lamp', 'garden', 'lamp_sunflower', 1, 1, 190, { light: true, interact: 'lamp' }),
  F('watering_can_vase', 'Watering-Can Vase', 'garden', 'watering_can', 1, 1, 55, { small: true }),
  F('garden_bench', 'Garden Bench', 'garden', 'bench', 2, 1, 170, { interact: 'sit' }),
  F('flower_shelf', 'Flower-Box Shelf', 'garden', 'shelf_flowers', 2, 1, 200, { surface: true, surfaceY: 0.95 }),
  F('rose_trellis', 'Rose Trellis', 'garden', 'trellis', 1, 1, 120),
  F('herb_pots', 'Herb Pots', 'garden', 'herb_pots', 1, 1, 40, { small: true }),
  F('clover_rug', 'Clover Rug', 'garden', 'rug_clover', 2, 2, 90, { rug: true }),
  // Mushroom
  F('toadstool_stool', 'Toadstool Stool', 'mushroom', 'toadstool', 1, 1, 75, { interact: 'sit' }),
  F('mushroom_lamp', 'Mushroom Lamp', 'mushroom', 'lamp_mushroom', 1, 1, 180, { light: true, interact: 'lamp' }),
  F('spore_rug', 'Spore Rug', 'mushroom', 'rug_spore', 3, 3, 150, { rug: true }),
  F('mushroom_table', 'Mushroom Table', 'mushroom', 'table_mushroom', 2, 2, 240, { surface: true, surfaceY: 0.7 }),
  F('mushroom_bed', 'Mushroom Bed', 'mushroom', 'bed_mushroom', 2, 3, 560, { interact: 'sleep' }),
  F('puffball_pouf', 'Puffball Pouf', 'mushroom', 'pouf', 1, 1, 85, { interact: 'sit' }),
  F('mushroom_shelf', 'Mushroom Shelf', 'mushroom', 'shelf_mushroom', 2, 1, 210, { surface: true, surfaceY: 0.92 }),
  F('mini_mushroom_lamp', 'Mini Mushroom Lamp', 'mushroom', 'mini_mushroom', 1, 1, 50, { small: true, light: true, interact: 'lamp' }),
  // Woodland
  F('log_sofa', 'Log Sofa', 'woodland', 'sofa_log', 3, 1, 380, { interact: 'sit' }),
  F('acorn_clock', 'Acorn Clock', 'woodland', 'clock_acorn', 1, 1, 230),
  F('pinecone_shelf', 'Pinecone Shelf', 'woodland', 'shelf_pinecone', 2, 1, 190, { surface: true, surfaceY: 0.95 }),
  F('stump_table', 'Stump Table', 'woodland', 'stump', 1, 1, 90, { surface: true, surfaceY: 0.55 }),
  F('leaf_rug', 'Autumn Leaf Rug', 'woodland', 'rug_leaf', 3, 2, 120, { rug: true }),
  F('branch_lamp', 'Branch Lamp', 'woodland', 'lamp_branch', 1, 1, 170, { light: true, interact: 'lamp' }),
  F('owl_figurine', 'Owl Figurine', 'woodland', 'owl', 1, 1, 65, { small: true }),
  F('bark_wardrobe', 'Bark Wardrobe', 'woodland', 'wardrobe', 2, 1, 340),
  // Cozy Bakery
  F('brick_oven', 'Brick Oven', 'bakery', 'oven', 2, 1, 520, { light: true }),
  F('flour_sacks', 'Flour Sacks', 'bakery', 'sacks', 1, 1, 60),
  F('pie_stand', 'Pie Stand', 'bakery', 'pie_stand', 1, 1, 70, { small: true }),
  F('baker_table', "Baker's Table", 'bakery', 'table_baker', 2, 1, 210, { surface: true, surfaceY: 0.82 }),
  F('bread_basket', 'Bread Basket', 'bakery', 'bread_basket', 1, 1, 45, { small: true }),
  F('cake_display', 'Cake Display', 'bakery', 'cake_display', 1, 1, 150),
  F('rolling_pin', 'Rolling Pin Set', 'bakery', 'rolling_pin', 1, 1, 25, { small: true }),
  F('checkered_rug', 'Checkered Rug', 'bakery', 'rug_check', 2, 2, 95, { rug: true }),
  // Crystal (rare, golden carrots)
  F('geode_table', 'Geode Table', 'crystal', 'table_geode', 2, 2, 8, { currency: 'golden', surface: true, surfaceY: 0.72 }),
  F('glow_crystal_lamp', 'Glow Crystal Lamp', 'crystal', 'lamp_crystal', 1, 1, 5, { currency: 'golden', light: true, interact: 'lamp' }),
  F('amethyst_cluster', 'Amethyst Cluster', 'crystal', 'crystal_cluster', 1, 1, 4, { currency: 'golden' }),
  F('crystal_throne', 'Crystal Throne', 'crystal', 'throne', 1, 1, 12, { currency: 'golden', interact: 'sit', rewardOnly: true }),
  F('starlight_orb', 'Starlight Orb', 'crystal', 'orb', 1, 1, 3, { currency: 'golden', small: true, light: true, interact: 'lamp' }),
  F('quartz_rug', 'Quartz Rug', 'crystal', 'rug_quartz', 3, 3, 6, { currency: 'golden', rug: true }),
  // Library
  F('bookcase', 'Tall Bookcase', 'library', 'bookcase', 2, 1, 280),
  F('reading_chair', 'Reading Armchair', 'library', 'armchair', 1, 1, 210, { interact: 'sit' }),
  F('writing_desk', 'Writing Desk', 'library', 'desk', 2, 1, 240, { surface: true, surfaceY: 0.76 }),
  F('globe', 'Old Globe', 'library', 'globe', 1, 1, 180),
  F('candle_stack', 'Candle Stack', 'library', 'candles', 1, 1, 35, { small: true, light: true, interact: 'lamp' }),
  F('book_pile', 'Book Pile', 'library', 'books', 1, 1, 30, { small: true }),
  // Craft
  F('workbench', 'Workbench', 'craft', 'workbench', 2, 1, 260, { surface: true, surfaceY: 0.84 }),
  F('yarn_basket', 'Yarn Basket', 'craft', 'yarn', 1, 1, 40, { small: true }),
  F('easel', 'Painting Easel', 'craft', 'easel', 1, 1, 150),
  F('sewing_table', 'Sewing Table', 'craft', 'table_sewing', 2, 1, 230, { surface: true, surfaceY: 0.74 }),
  F('paint_pots', 'Paint Pots', 'craft', 'paint_pots', 1, 1, 30, { small: true }),
  // Bath
  F('clawfoot_tub', 'Clawfoot Tub', 'bath', 'tub', 2, 1, 620, { interact: 'bath' }),
  F('towel_rack', 'Towel Rack', 'bath', 'towel_rack', 1, 1, 90),
  F('bath_mat', 'Fluffy Bath Mat', 'bath', 'rug_bath', 2, 1, 50, { rug: true }),
  F('sink_basin', 'Washstand Sink', 'bath', 'sink', 1, 1, 200, { surface: true, surfaceY: 0.86 }),
  F('rubber_duck', 'Rubber Duck', 'bath', 'duck', 1, 1, 20, { small: true }),
  // Kitchen
  F('kitchen_counter', 'Kitchen Counter', 'kitchen', 'counter', 2, 1, 260, { surface: true, surfaceY: 0.9 }),
  F('iron_stove', 'Iron Stove', 'kitchen', 'stove', 1, 1, 300, { light: true }),
  F('cupboard', 'Pantry Cupboard', 'kitchen', 'cupboard', 1, 1, 180, { surface: true, surfaceY: 1.2 }),
  F('carrot_mug', 'Carrot Mug', 'kitchen', 'mug', 1, 1, 20, { small: true }),
  F('teapot', 'Teapot', 'kitchen', 'teapot', 1, 1, 45, { small: true }),
  F('dining_table', 'Dining Table', 'kitchen', 'table_round', 2, 2, 260, { surface: true, surfaceY: 0.74 }),
  // Cozy Lights & music
  F('gramophone', 'Gramophone', 'cozy', 'gramophone', 1, 1, 420, { interact: 'music' }),
  F('standing_lantern', 'Standing Lantern', 'cozy', 'lantern_stand', 1, 1, 120, { light: true, interact: 'lamp' }),
  F('firefly_jar', 'Firefly Jar', 'cozy', 'firefly_jar', 1, 1, 55, { small: true, light: true, interact: 'lamp' }),
  F('fireplace', 'Stone Fireplace', 'cozy', 'fireplace', 2, 1, 800, { light: true, interact: 'lamp' }),
  F('toy_chest', 'Toy Chest', 'cozy', 'chest', 1, 1, 130, { surface: true, surfaceY: 0.55 }),
  F('rocking_horse', 'Rocking Horse', 'cozy', 'rocking_horse', 1, 1, 210),
  F('plush_bunny', 'Plush Bunny', 'cozy', 'plush', 1, 1, 50, { small: true }),
  // Grotto
  F('moss_cushion', 'Moss Cushion', 'grotto', 'moss_cushion', 1, 1, 80, { interact: 'sit' }),
  F('lily_planter', 'Lily Planter', 'grotto', 'lily_planter', 2, 1, 190),
  F('glow_moss_rug', 'Glow-Moss Rug', 'grotto', 'rug_moss', 3, 2, 260, { rug: true, light: true, rewardOnly: true }),

  // ---------------------------------------------------------------- colour variants
  F('chair_bluebell', 'Bluebell Chair', 'cottage', 'chair', 1, 1, 70, { interact: 'sit', tint: { rose: 0x8cb8e8 } }),
  F('chair_mint', 'Mint Chair', 'garden', 'chair', 1, 1, 70, { interact: 'sit', tint: { rose: 0x9fd8b8, oak: 0xe2c79a } }),
  F('chair_lemon', 'Lemon Chair', 'bakery', 'chair', 1, 1, 70, { interact: 'sit', tint: { rose: 0xf2d46a } }),
  F('armchair_rose', 'Rose Armchair', 'cottage', 'armchair', 1, 1, 210, { interact: 'sit', tint: { plum: 0xd97a8a, lilac: 0xf2b6c1 } }),
  F('armchair_moss', 'Moss Armchair', 'woodland', 'armchair', 1, 1, 210, { interact: 'sit', tint: { plum: 0x6f8f4a, lilac: 0x9fb87a } }),
  F('armchair_ocean', 'Ocean Armchair', 'seaside', 'armchair', 1, 1, 220, { interact: 'sit', tint: { plum: 0x3f7fa8, lilac: 0x8cc6e3 } }),
  F('bed_bluebell', 'Bluebell Quilt Bed', 'cottage', 'bed_quilt', 2, 3, 480, { interact: 'sleep', tint: { rose: 0x8cb8e8 } }),
  F('bed_meadow', 'Meadow Quilt Bed', 'garden', 'bed_quilt', 2, 3, 480, { interact: 'sleep', tint: { rose: 0x9fcb7c, oak: 0xe2c79a } }),
  F('bed_starry', 'Starry Quilt Bed', 'starry', 'bed_quilt', 2, 3, 520, { interact: 'sleep', tint: { rose: 0x3a4a8a, cream: 0xf6e7a8, oak: 0x4a3a6a } }),
  F('bed_seaside', 'Seaside Quilt Bed', 'seaside', 'bed_quilt', 2, 3, 500, { interact: 'sleep', tint: { rose: 0x4aaec9, oak: 0xe8dcc0 } }),
  F('sofa_log_rose', 'Rosy Log Sofa', 'woodland', 'sofa_log', 3, 1, 380, { interact: 'sit', tint: { sage: 0xe88a96 } }),
  F('sofa_log_sun', 'Sunny Log Sofa', 'woodland', 'sofa_log', 3, 1, 380, { interact: 'sit', tint: { sage: 0xe6b04a } }),
  F('lamp_teal', 'Teal Table Lamp', 'cottage', 'table_lamp', 1, 1, 60, { small: true, light: true, interact: 'lamp', tint: { sage: 0x4aaec9 } }),
  F('lamp_rose', 'Rose Table Lamp', 'cottage', 'table_lamp', 1, 1, 60, { small: true, light: true, interact: 'lamp', tint: { sage: 0xe88a96 } }),
  F('mushroom_lamp_gold', 'Chanterelle Lamp', 'mushroom', 'lamp_mushroom', 1, 1, 190, { light: true, interact: 'lamp', tint: { red: 0xe6a030 } }),
  F('mushroom_lamp_plum', 'Plum Cap Lamp', 'mushroom', 'lamp_mushroom', 1, 1, 190, { light: true, interact: 'lamp', tint: { red: 0x8a5ab0 } }),
  F('toadstool_gold', 'Golden Toadstool', 'mushroom', 'toadstool', 1, 1, 80, { interact: 'sit', tint: { red: 0xe6b04a } }),
  F('toadstool_blue', 'Blue Toadstool', 'mushroom', 'toadstool', 1, 1, 80, { interact: 'sit', tint: { red: 0x4a8fd6 } }),
  F('pouf_pink', 'Pink Puff Pouf', 'nursery', 'pouf', 1, 1, 85, { interact: 'sit', tint: { linen: 0xf2c2cf } }),
  F('pouf_sky', 'Sky Puff Pouf', 'nursery', 'pouf', 1, 1, 85, { interact: 'sit', tint: { linen: 0xbfe0f2 } }),
  F('fern_golden', 'Golden Pothos', 'garden', 'plant_fern', 1, 1, 50, { tint: { leaf: 0x9fc04a } }),
  F('dresser_walnut', 'Walnut Dresser', 'woodland', 'dresser', 2, 1, 230, { surface: true, surfaceY: 0.86, tint: { birch: 0x8a5a3a } }),
  F('dresser_sky', 'Painted Sky Dresser', 'seaside', 'dresser', 2, 1, 230, { surface: true, surfaceY: 0.86, tint: { birch: 0x9fcde8 } }),
  F('bookcase_birch', 'Birch Bookcase', 'library', 'bookcase', 2, 1, 280, { tint: { walnut: 0xd9bf8f } }),
  F('wardrobe_blue', 'Painted Wardrobe', 'cottage', 'wardrobe', 2, 1, 340, { tint: { bark: 0x7fa8c8, walnut: 0x5a7a98, oak: 0xa8c8e0 } }),
  F('rocking_chair_sage', 'Sage Rocking Chair', 'garden', 'rocking_chair', 1, 1, 150, { interact: 'sit', tint: { walnut: 0xb07a4a, mustard: 0x9fb87a } }),
  F('bench_white', 'White Garden Bench', 'garden', 'bench', 2, 1, 170, { interact: 'sit', tint: { sage: 0xf4efe4 } }),
  F('bench_rose', 'Rose Garden Bench', 'garden', 'bench', 2, 1, 170, { interact: 'sit', tint: { sage: 0xe88a96 } }),
  F('tub_pink', 'Pink Clawfoot Tub', 'bath', 'tub', 2, 1, 640, { interact: 'bath', tint: { white: 0xf6c6d0 } }),
  F('counter_sky', 'Sky Kitchen Counter', 'kitchen', 'counter', 2, 1, 260, { surface: true, surfaceY: 0.9, tint: { sage: 0x8cc6e3 } }),
  F('counter_cream', 'Cream Kitchen Counter', 'kitchen', 'counter', 2, 1, 260, { surface: true, surfaceY: 0.9, tint: { sage: 0xf1e6cf } }),
  F('chest_teal', 'Teal Toy Chest', 'nursery', 'chest', 1, 1, 130, { surface: true, surfaceY: 0.55, tint: { red: 0x4aaec9 } }),
  F('chest_plum', 'Plum Treasure Chest', 'cozy', 'chest', 1, 1, 130, { surface: true, surfaceY: 0.55, tint: { red: 0x7a5aa8 } }),

  // ---------------------------------------------------------------- Seaside
  F('shell_chair', 'Seashell Chair', 'seaside', 'shell_chair', 1, 1, 190, { interact: 'sit' }),
  F('lighthouse_lamp', 'Lighthouse Lamp', 'seaside', 'lighthouse_lamp', 1, 1, 240, { light: true, interact: 'lamp' }),
  F('boat_bed', 'Rowboat Bed', 'seaside', 'boat_bed', 2, 3, 560, { interact: 'sleep' }),
  F('driftwood_table', 'Driftwood Table', 'seaside', 'driftwood_table', 2, 1, 180, { surface: true, surfaceY: 0.62 }),
  F('rug_wave', 'Wave Rug', 'seaside', 'rug_wave', 3, 2, 120, { rug: true }),
  F('fish_bowl', 'Fish Bowl', 'seaside', 'fish_bowl', 1, 1, 60, { small: true }),
  F('sailboat', 'Model Sailboat', 'seaside', 'sailboat', 1, 1, 75, { small: true }),
  F('rope_shelf', 'Rope Shelf', 'seaside', 'rope_shelf', 2, 1, 200, { surface: true, surfaceY: 0.9 }),
  F('beach_umbrella', 'Beach Umbrella', 'seaside', 'umbrella', 1, 1, 150),
  // ---------------------------------------------------------------- Festive
  F('fir_tree', 'Twinkly Fir Tree', 'festive', 'fir_tree', 1, 1, 320, { light: true, interact: 'lamp' }),
  F('presents', 'Present Pile', 'festive', 'presents', 1, 1, 90),
  F('candy_lamp', 'Candy Cane Lamp', 'festive', 'candy_lamp', 1, 1, 140, { light: true, interact: 'lamp' }),
  F('snow_globe', 'Snow Globe', 'festive', 'snow_globe', 1, 1, 70, { small: true }),
  F('gingerbread', 'Gingerbread House', 'festive', 'gingerbread', 1, 1, 85, { small: true }),
  F('sled', 'Wooden Sled', 'festive', 'sled', 2, 1, 160),
  F('rug_snowflake', 'Snowflake Rug', 'festive', 'rug_snowflake', 2, 2, 110, { rug: true }),
  F('nutcracker', 'Toy Soldier', 'festive', 'nutcracker', 1, 1, 120),
  // ---------------------------------------------------------------- Nursery
  F('crib', 'Baby Crib', 'nursery', 'crib', 2, 1, 360, { interact: 'sleep' }),
  F('toy_blocks', 'Toy Blocks', 'nursery', 'toy_blocks', 1, 1, 35, { small: true }),
  F('rug_abc', 'ABC Play Rug', 'nursery', 'rug_abc', 2, 2, 100, { rug: true }),
  F('teddy', 'Teddy Bear', 'nursery', 'teddy', 1, 1, 55, { small: true }),
  F('nightlight', 'Star Night-Light', 'nursery', 'nightlight', 1, 1, 50, { small: true, light: true, interact: 'lamp' }),
  F('toy_train', 'Toy Train', 'nursery', 'toy_train', 2, 1, 140),
  F('low_shelf', 'Picture-Book Shelf', 'nursery', 'low_shelf', 2, 1, 170, { surface: true, surfaceY: 0.62 }),
  F('cradle', 'Rocking Cradle', 'nursery', 'cradle', 1, 1, 220),
  // ---------------------------------------------------------------- Pottery Studio
  F('pottery_wheel', 'Pottery Wheel', 'pottery', 'pottery_wheel', 1, 1, 340),
  F('kiln', 'Little Kiln', 'pottery', 'kiln', 1, 1, 420, { light: true }),
  F('vase_shelf', 'Vase Shelf', 'pottery', 'vase_shelf', 2, 1, 230, { surface: true, surfaceY: 0.95 }),
  F('clay_vase', 'Glazed Vase', 'pottery', 'clay_vase', 1, 1, 45, { small: true }),
  F('bowl_stack', 'Bowl Stack', 'pottery', 'bowl_stack', 1, 1, 40, { small: true }),
  F('glaze_table', 'Glazing Table', 'pottery', 'glaze_table', 2, 1, 210, { surface: true, surfaceY: 0.78 }),
  F('drying_rack', 'Drying Rack', 'pottery', 'drying_rack', 1, 1, 160),
  F('big_urn', 'Speckled Urn', 'pottery', 'big_urn', 1, 1, 130),
  // ---------------------------------------------------------------- Starry Night
  F('moon_lamp', 'Moon Lamp', 'starry', 'moon_lamp', 1, 1, 200, { light: true, interact: 'lamp' }),
  F('telescope', 'Brass Telescope', 'starry', 'telescope', 1, 1, 300),
  F('rug_star', 'Constellation Rug', 'starry', 'rug_star', 3, 2, 140, { rug: true }),
  F('planet_stand', 'Planet Mobile', 'starry', 'planet_stand', 1, 1, 180),
  F('star_screen', 'Starry Folding Screen', 'starry', 'folding_screen', 2, 1, 190),
  F('comet_chair', 'Comet Egg Chair', 'starry', 'comet_chair', 1, 1, 170, { interact: 'sit' }),
  F('star_jar', 'Jar of Stars', 'starry', 'star_jar', 1, 1, 60, { small: true, light: true, interact: 'lamp' }),
  // ---------------------------------------------------------------- more for the older sets
  F('birdbath', 'Birdbath', 'garden', 'birdbath', 1, 1, 130),
  F('wheelbarrow', 'Wheelbarrow Planter', 'garden', 'wheelbarrow', 2, 1, 190),
  F('cactus', 'Little Cactus', 'garden', 'cactus', 1, 1, 30, { small: true }),
  F('bonsai', 'Bonsai Tree', 'garden', 'bonsai', 1, 1, 110, { small: true }),
  F('birdhouse', 'Birdhouse Post', 'woodland', 'birdhouse', 1, 1, 120),
  F('fox_figurine', 'Fox Figurine', 'woodland', 'fox', 1, 1, 65, { small: true }),
  F('cookie_jar', 'Cookie Jar', 'bakery', 'cookie_jar', 1, 1, 35, { small: true }),
  F('cupcake_tower', 'Cupcake Tower', 'bakery', 'cupcake_tower', 1, 1, 80, { small: true }),
  F('kettle', 'Copper Kettle', 'kitchen', 'kettle', 1, 1, 50, { small: true }),
  F('jar_set', 'Pantry Jars', 'kitchen', 'jar_set', 1, 1, 40, { small: true }),
  F('icebox', 'Icebox', 'kitchen', 'icebox', 1, 1, 280),
  F('library_ladder', 'Library Ladder', 'library', 'ladder', 1, 1, 150),
  F('chess_table', 'Chess Table', 'library', 'chess_table', 1, 1, 230),
  F('loom', 'Weaving Loom', 'craft', 'loom', 2, 1, 300),
  F('piano', 'Upright Piano', 'cozy', 'piano', 2, 1, 780, { interact: 'music' }),
  F('bean_bag', 'Bean Bag', 'cozy', 'bean_bag', 1, 1, 110, { interact: 'sit' }),
  F('floor_cushions', 'Floor Cushions', 'cozy', 'floor_cushions', 2, 1, 90, { interact: 'sit' }),
  F('aquarium', 'Fish Tank', 'cozy', 'aquarium', 2, 1, 360, { light: true, interact: 'lamp' }),
  // Fishing rewards (from Oliver's tackle, Digby's aquarium room and the pond tournament)
  F('grand_tank', 'Grand Tank', 'seaside', 'aquarium', 3, 1, 400, { light: true, interact: 'lamp', rewardOnly: true }),
  F('trophy_cup_bronze', 'Bronze Fishing Cup', 'seaside', 'trophy_cup', 1, 1, 60, { small: true, rewardOnly: true }),
  F('trophy_cup_silver', 'Silver Fishing Cup', 'seaside', 'trophy_cup', 1, 1, 120, { small: true, rewardOnly: true }),
  F('trophy_cup_gold', 'Gold Fishing Cup', 'seaside', 'trophy_cup', 1, 1, 240, { small: true, rewardOnly: true }),
  ...JOURNAL_FISH.map((f) => F(`trophy_${f.id}`, `${f.name} Trophy`, 'seaside', 'fish_trophy', 1, 1, 50, { small: true, rewardOnly: true })),
  F('laundry_basket', 'Laundry Basket', 'bath', 'laundry', 1, 1, 45),
  F('frog_fountain', 'Frog Fountain', 'grotto', 'frog_fountain', 1, 1, 270),
  F('stone_bench', 'Mossy Stone Bench', 'grotto', 'stone_bench', 2, 1, 200, { interact: 'sit' }),
  F('crystal_shelf', 'Crystal Shelf', 'crystal', 'crystal_shelf', 2, 1, 7, { currency: 'golden', surface: true, surfaceY: 0.9 }),
];
// Prices are kept friendly so a whole home can be furnished: about half the original list price.
const cheaper = (price: number, currency: 'carrot' | 'golden') =>
  currency === 'golden' ? Math.max(1, Math.ceil(price * 0.6)) : Math.max(10, Math.round((price * 0.5) / 5) * 5);
for (const f of FURNITURE) f.price = cheaper(f.price, f.currency);
export const FURNITURE_BY_ID: Record<string, FurnitureDef> = Object.fromEntries(FURNITURE.map((f) => [f.id, f]));

// ----------------------------------------------------------------------------
// Shop categories (rooms of the house)
// ----------------------------------------------------------------------------
export type ShopCategory = 'living' | 'bedroom' | 'kitchen' | 'bath' | 'nursery' | 'study' | 'garden' | 'lighting' | 'rugs' | 'decor' | 'rare';
export const SHOP_CATEGORIES: Array<{ id: ShopCategory; name: string; icon: string }> = [
  { id: 'living', name: 'Living Room', icon: '🛋️' },
  { id: 'bedroom', name: 'Bedroom', icon: '🛏️' },
  { id: 'kitchen', name: 'Kitchen', icon: '🍳' },
  { id: 'bath', name: 'Bath', icon: '🛁' },
  { id: 'nursery', name: 'Nursery', icon: '🧸' },
  { id: 'study', name: 'Study & Hobbies', icon: '📚' },
  { id: 'garden', name: 'Garden & Grotto', icon: '🌿' },
  { id: 'lighting', name: 'Lighting', icon: '💡' },
  { id: 'rugs', name: 'Rugs', icon: '🧶' },
  { id: 'decor', name: 'Little Decor', icon: '🏺' },
  { id: 'rare', name: 'Rare Crystal', icon: '💎' },
];
const MODEL_CATEGORY: Record<string, ShopCategory> = {
  dresser: 'bedroom', wardrobe: 'bedroom', clock_acorn: 'living', bookcase: 'study', desk: 'study', globe: 'study', ladder: 'study', chess_table: 'study',
  armchair: 'living', telescope: 'study', planet_stand: 'bedroom', folding_screen: 'bedroom', comet_chair: 'bedroom',
  umbrella: 'garden', birdbath: 'garden', wheelbarrow: 'garden', birdhouse: 'garden', trellis: 'garden', bench: 'garden', stone_bench: 'garden', frog_fountain: 'garden', lily_planter: 'garden', moss_cushion: 'garden',
  sled: 'decor', presents: 'decor', nutcracker: 'decor', toy_train: 'nursery', rocking_horse: 'nursery', chest: 'nursery', plush: 'nursery',
  piano: 'living', gramophone: 'living', aquarium: 'living', bean_bag: 'living', floor_cushions: 'living', fireplace: 'living',
  boat_bed: 'bedroom', crib: 'nursery', cradle: 'nursery', icebox: 'kitchen', laundry: 'bath', towel_rack: 'bath',
  shell_chair: 'living', driftwood_table: 'living', rope_shelf: 'living', fir_tree: 'lighting',
  table_mushroom: 'living', shelf_mushroom: 'living', toadstool: 'living', pouf: 'living', sofa_log: 'living', stump: 'living', shelf_pinecone: 'living',
  spinning_wheel: 'study', easel: 'study', workbench: 'study', table_sewing: 'study', loom: 'study', pottery_wheel: 'study', kiln: 'study', vase_shelf: 'study', glaze_table: 'study', drying_rack: 'study', big_urn: 'decor',
  cake_display: 'kitchen', oven: 'kitchen', table_baker: 'kitchen', sacks: 'kitchen', table_round: 'kitchen', counter: 'kitchen', stove: 'kitchen', cupboard: 'kitchen',
  tub: 'bath', sink: 'bath', low_shelf: 'nursery', table_rect: 'living', chair: 'living', rocking_chair: 'living', plant_fern: 'garden', throne: 'rare',
};
const SET_CATEGORY: Partial<Record<FurnitureSetId, ShopCategory>> = { bath: 'bath', kitchen: 'kitchen', bakery: 'kitchen', nursery: 'nursery', garden: 'garden', grotto: 'garden', pottery: 'study', craft: 'study', library: 'study' };
export function categoryOf(def: FurnitureDef): ShopCategory {
  if (def.currency === 'golden') return 'rare';
  if (def.rug) return 'rugs';
  if (def.interact === 'sleep' && def.set !== 'nursery') return 'bedroom';
  if (def.light) return 'lighting';
  if (def.small) return def.set === 'nursery' ? 'nursery' : def.set === 'kitchen' || def.set === 'bakery' ? 'kitchen' : def.set === 'bath' ? 'bath' : 'decor';
  return MODEL_CATEGORY[def.model] ?? SET_CATEGORY[def.set] ?? 'living';
}

// ----------------------------------------------------------------------------
// Wallpaper & flooring
// ----------------------------------------------------------------------------
export interface FinishDef {
  id: string;
  name: string;
  price: number;
  currency: 'carrot' | 'golden';
  set?: FurnitureSetId;
  rewardOnly?: boolean;
}
export const WALLPAPERS: FinishDef[] = [
  { id: 'wall_dirt', name: 'Rough Dirt', price: 0, currency: 'carrot' },
  { id: 'wall_cream_stripe', name: 'Cream Stripes', price: 120, currency: 'carrot', set: 'cottage' },
  { id: 'wall_ivy', name: 'Ivy Vines', price: 150, currency: 'carrot', set: 'garden' },
  { id: 'wall_mushroom_dots', name: 'Toadstool Dots', price: 160, currency: 'carrot', set: 'mushroom' },
  { id: 'wall_wood_panel', name: 'Oak Panelling', price: 180, currency: 'carrot', set: 'woodland' },
  { id: 'wall_bluebell', name: 'Bluebell Floral', price: 140, currency: 'carrot' },
  { id: 'wall_stone', name: 'Cobbled Stone', price: 170, currency: 'carrot', set: 'kitchen' },
  { id: 'wall_starry', name: 'Starry Night', price: 220, currency: 'carrot', set: 'library' },
  { id: 'wall_gingham', name: 'Bakery Gingham', price: 130, currency: 'carrot', set: 'bakery' },
  { id: 'wall_crystal', name: 'Crystal Shimmer', price: 5, currency: 'golden', set: 'crystal' },
  { id: 'wall_gold_damask', name: 'Gold Damask', price: 0, currency: 'carrot', rewardOnly: true },
  { id: 'wall_seashell', name: 'Seashell Stripe', price: 150, currency: 'carrot', set: 'seaside' },
  { id: 'wall_candy', name: 'Candy Cane Stripe', price: 140, currency: 'carrot', set: 'festive' },
  { id: 'wall_clouds', name: 'Sleepy Clouds', price: 150, currency: 'carrot', set: 'nursery' },
  { id: 'wall_terracotta', name: 'Terracotta Wash', price: 140, currency: 'carrot', set: 'pottery' },
  { id: 'wall_moonphase', name: 'Moon Phases', price: 200, currency: 'carrot', set: 'starry' },
  { id: 'wall_rose_toile', name: 'Rose Toile', price: 170, currency: 'carrot', set: 'cottage' },
  { id: 'wall_mint_scallop', name: 'Mint Scallops', price: 140, currency: 'carrot', set: 'bath' },
  { id: 'wall_birch', name: 'Birch Bark', price: 160, currency: 'carrot', set: 'woodland' },
];
export const FLOORINGS: FinishDef[] = [
  { id: 'floor_dirt', name: 'Packed Dirt', price: 0, currency: 'carrot' },
  { id: 'floor_planks', name: 'Honey Planks', price: 140, currency: 'carrot', set: 'cottage' },
  { id: 'floor_moss', name: 'Moss Carpet', price: 130, currency: 'carrot', set: 'garden' },
  { id: 'floor_cobble', name: 'Cobblestone', price: 160, currency: 'carrot', set: 'kitchen' },
  { id: 'floor_checker', name: 'Checker Tiles', price: 150, currency: 'carrot', set: 'bakery' },
  { id: 'floor_straw', name: 'Woven Straw', price: 110, currency: 'carrot', set: 'woodland' },
  { id: 'floor_mushroom', name: 'Mushroom Tiles', price: 170, currency: 'carrot', set: 'mushroom' },
  { id: 'floor_crystal', name: 'Crystal Floor', price: 5, currency: 'golden', set: 'crystal' },
  { id: 'floor_gilded', name: 'Gilded Parquet', price: 0, currency: 'carrot', rewardOnly: true },
  { id: 'floor_sand', name: 'Sandy Boards', price: 130, currency: 'carrot', set: 'seaside' },
  { id: 'floor_plaid', name: 'Holiday Plaid', price: 140, currency: 'carrot', set: 'festive' },
  { id: 'floor_soft', name: 'Cloud Carpet', price: 150, currency: 'carrot', set: 'nursery' },
  { id: 'floor_terracotta', name: 'Terracotta Tiles', price: 160, currency: 'carrot', set: 'pottery' },
  { id: 'floor_night', name: 'Midnight Boards', price: 170, currency: 'carrot', set: 'starry' },
  { id: 'floor_herringbone', name: 'Herringbone Oak', price: 180, currency: 'carrot', set: 'library' },
  { id: 'floor_hex', name: 'Hexagon Tiles', price: 150, currency: 'carrot', set: 'bath' },
  { id: 'floor_flagstone', name: 'Garden Flagstones', price: 140, currency: 'carrot', set: 'garden' },
];
for (const f of [...WALLPAPERS, ...FLOORINGS]) if (f.price > 0) f.price = cheaper(f.price, f.currency);
export const WALLPAPER_BY_ID = Object.fromEntries(WALLPAPERS.map((w) => [w.id, w]));
export const FLOORING_BY_ID = Object.fromEntries(FLOORINGS.map((w) => [w.id, w]));

// ----------------------------------------------------------------------------
// Save format
// ----------------------------------------------------------------------------
export interface PlacedItem {
  uid: string;
  itemId: string;
  x: number; // footprint min-corner cell
  z: number;
  rot: number; // 0..3 quarter turns
  onSurface?: boolean;
}
export interface RoomState {
  items: PlacedItem[];
  wallpaper: string;
  flooring: string;
}
export interface BurrowMail {
  id: string;
  from: string;
  text: string;
  itemId?: string;
  finishId?: string;
  carrots?: number;
  golden?: number;
  sentDay: number;
  claimed: boolean;
}
export interface BurrowReview {
  day: number;
  score: number;
  grade: Grade;
  note: string;
}
export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';
export interface BurrowSave {
  version: 1;
  dug: BurrowRoomId[];
  rooms: Partial<Record<BurrowRoomId, RoomState>>;
  inventory: Record<string, number>; // furniture not placed
  finishes: string[]; // owned wallpaper/flooring ids (unlimited use)
  catalog: string[]; // every furniture/finish id ever owned
  mail: BurrowMail[];
  lastReview: BurrowReview | null;
  bestGrade: Grade | null;
  rewardsClaimed: string[]; // milestone & goal keys
  goals: string[]; // completed burrow goal ids
  isNight: boolean;
  /** Home-rating points from the fishing Aquarium Room (0-12). Optional for old saves. */
  aquariumBonus?: number;
  lastVisitDay: number;
  purchasesToday: { day: number; ids: string[] };
  nextUid: number;
}

export const STARTER_ITEMS = ['cottage_chair', 'cottage_table', 'patchwork_rug', 'potted_fern', 'standing_lantern', 'cottage_lamp', 'carrot_mug'];

export function defaultBurrow(): BurrowSave {
  const inv: Record<string, number> = {};
  STARTER_ITEMS.forEach((id) => (inv[id] = (inv[id] ?? 0) + 1));
  return {
    version: 1,
    dug: ['entry', 'living'],
    rooms: {
      entry: { items: [], wallpaper: 'wall_dirt', flooring: 'floor_dirt' },
      living: { items: [], wallpaper: 'wall_dirt', flooring: 'floor_dirt' },
    },
    inventory: inv,
    finishes: ['wall_dirt', 'floor_dirt'],
    catalog: [...STARTER_ITEMS],
    mail: [],
    lastReview: null,
    bestGrade: null,
    rewardsClaimed: [],
    goals: [],
    isNight: false,
    lastVisitDay: 0,
    purchasesToday: { day: 0, ids: [] },
    nextUid: 1,
  };
}

/** Accepts anything (old saves have no burrow) and returns a valid BurrowSave. */
export function normalizeBurrow(raw: unknown): BurrowSave {
  const base = defaultBurrow();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<BurrowSave>;
  const validRoom = (id: unknown): id is BurrowRoomId => typeof id === 'string' && id in ROOM_BY_ID;
  const dug = Array.isArray(r.dug) ? r.dug.filter(validRoom) : base.dug;
  for (const must of ['entry', 'living'] as BurrowRoomId[]) if (!dug.includes(must)) dug.unshift(must);
  const rooms: BurrowSave['rooms'] = {};
  for (const id of dug) {
    const rs = r.rooms?.[id];
    rooms[id] = {
      items: Array.isArray(rs?.items)
        ? rs!.items.filter((it) => it && typeof it.itemId === 'string' && FURNITURE_BY_ID[it.itemId] && Number.isFinite(it.x) && Number.isFinite(it.z))
            .map((it) => ({ ...it, rot: ((Math.round(it.rot) % 4) + 4) % 4 }))
        : [],
      wallpaper: typeof rs?.wallpaper === 'string' && WALLPAPER_BY_ID[rs.wallpaper] ? rs.wallpaper : 'wall_dirt',
      flooring: typeof rs?.flooring === 'string' && FLOORING_BY_ID[rs.flooring] ? rs.flooring : 'floor_dirt',
    };
  }
  const inventory: Record<string, number> = {};
  if (r.inventory && typeof r.inventory === 'object') {
    for (const [k, v] of Object.entries(r.inventory)) if (FURNITURE_BY_ID[k] && Number.isFinite(v) && v > 0) inventory[k] = Math.floor(v);
  } else Object.assign(inventory, base.inventory);
  let nextUid = Number.isFinite(r.nextUid) ? (r.nextUid as number) : 1;
  for (const rs of Object.values(rooms)) for (const it of rs!.items) {
    const n = parseInt(String(it.uid).replace(/\D/g, ''), 10);
    if (Number.isFinite(n) && n >= nextUid) nextUid = n + 1;
  }
  return {
    version: 1,
    dug: [...new Set(dug)],
    rooms,
    inventory,
    finishes: Array.isArray(r.finishes) ? [...new Set(['wall_dirt', 'floor_dirt', ...r.finishes.filter((f) => typeof f === 'string')])] : base.finishes,
    catalog: Array.isArray(r.catalog) ? [...new Set(r.catalog.filter((c) => typeof c === 'string'))] : base.catalog,
    mail: Array.isArray(r.mail) ? r.mail.filter((m) => m && typeof m.id === 'string') : [],
    lastReview: r.lastReview && typeof r.lastReview === 'object' ? (r.lastReview as BurrowReview) : null,
    bestGrade: (['A', 'B', 'C', 'D', 'F'] as Grade[]).includes(r.bestGrade as Grade) ? (r.bestGrade as Grade) : null,
    rewardsClaimed: Array.isArray(r.rewardsClaimed) ? r.rewardsClaimed.filter((x) => typeof x === 'string') : [],
    goals: Array.isArray(r.goals) ? r.goals.filter((x) => typeof x === 'string') : [],
    isNight: !!r.isNight,
    lastVisitDay: Number.isFinite(r.lastVisitDay) ? (r.lastVisitDay as number) : 0,
    purchasesToday:
      r.purchasesToday && Number.isFinite(r.purchasesToday.day) && Array.isArray(r.purchasesToday.ids)
        ? r.purchasesToday
        : { day: 0, ids: [] },
    nextUid,
  };
}

export const cloneBurrow = (b: BurrowSave): BurrowSave => JSON.parse(JSON.stringify(b));

// ----------------------------------------------------------------------------
// Placement rules
// ----------------------------------------------------------------------------
/** Footprint size after rotation. */
export const footprint = (def: FurnitureDef, rot: number) => (rot % 2 === 0 ? { w: def.w, d: def.d } : { w: def.d, d: def.w });
export const cellsOf = (it: { x: number; z: number; rot: number; itemId: string }) => {
  const def = FURNITURE_BY_ID[it.itemId];
  const { w, d } = footprint(def, it.rot);
  const out: Array<[number, number]> = [];
  for (let i = 0; i < w; i++) for (let k = 0; k < d; k++) out.push([it.x + i, it.z + k]);
  return out;
};
export type PlaceCheck = { ok: true; onSurface: boolean } | { ok: false; reason: string };

/**
 * Can `cand` go in `room`? Rugs only collide with rugs. Small items sit on a
 * surface (one per cell) when every cell is covered by tables/shelves; otherwise
 * they take floor space like furniture. Exits always stay clear.
 */
export function canPlace(roomId: BurrowRoomId, items: PlacedItem[], cand: { uid?: string; itemId: string; x: number; z: number; rot: number }): PlaceCheck {
  const room = ROOM_BY_ID[roomId];
  const def = FURNITURE_BY_ID[cand.itemId];
  if (!room || !def) return { ok: false, reason: 'Unknown item' };
  const cells = cellsOf(cand);
  for (const [x, z] of cells) if (x < 0 || z < 0 || x >= room.w || z >= room.d) return { ok: false, reason: "Doesn't fit here" };
  const others = items.filter((it) => it.uid !== cand.uid);
  const key = (x: number, z: number) => `${x},${z}`;
  const exitCells = new Set([...exitsOf(roomId).map((e) => key(e.cx, e.cz)), ...(RESERVED_CELLS[roomId] ?? []).map(([x, z]) => key(x, z))]);
  if (!def.rug && cells.some(([x, z]) => exitCells.has(key(x, z)))) return { ok: false, reason: 'Keep the doorway clear' };
  const rugCells = new Set<string>();
  const floorCells = new Set<string>();
  const surfaceCells = new Set<string>();
  const topCells = new Set<string>();
  for (const it of others) {
    const d2 = FURNITURE_BY_ID[it.itemId];
    if (!d2) continue;
    for (const [x, z] of cellsOf(it)) {
      const k = key(x, z);
      if (d2.rug) rugCells.add(k);
      else if (d2.small && it.onSurface) topCells.add(k);
      else {
        floorCells.add(k);
        if (d2.surface) surfaceCells.add(k);
      }
    }
  }
  if (def.rug) {
    if (cells.some(([x, z]) => rugCells.has(key(x, z)))) return { ok: false, reason: 'Rugs can’t overlap' };
    return { ok: true, onSurface: false };
  }
  if (def.small && cells.every(([x, z]) => surfaceCells.has(key(x, z)))) {
    if (cells.some(([x, z]) => topCells.has(key(x, z)))) return { ok: false, reason: 'Something’s already there' };
    return { ok: true, onSurface: true };
  }
  if (cells.some(([x, z]) => floorCells.has(key(x, z)))) return { ok: false, reason: 'Something’s in the way' };
  return { ok: true, onSurface: false };
}

/** Moving/removing a surface also needs to know what sits on it. */
export const itemsOnTopOf = (items: PlacedItem[], host: PlacedItem) => {
  const hostCells = new Set(cellsOf(host).map(([x, z]) => `${x},${z}`));
  return items.filter((it) => it.uid !== host.uid && it.onSurface && cellsOf(it).every(([x, z]) => hostCells.has(`${x},${z}`)));
};

/** First free spot for a new item, scanning from the middle of the room outward. */
export function findFreeSpot(roomId: BurrowRoomId, items: PlacedItem[], itemId: string): { x: number; z: number; rot: number } | null {
  const room = ROOM_BY_ID[roomId];
  const spots: Array<[number, number, number, number]> = [];
  for (let rot = 0; rot < 4; rot++) for (let x = 0; x < room.w; x++) for (let z = 0; z < room.d; z++) {
    const dist = Math.abs(x - room.w / 2 + 0.5) + Math.abs(z - room.d / 2 + 0.5) + rot * 0.01;
    spots.push([dist, x, z, rot]);
  }
  spots.sort((a, b) => a[0] - b[0]);
  for (const [, x, z, rot] of spots) if (canPlace(roomId, items, { itemId, x, z, rot }).ok) return { x, z, rot };
  return null;
}

// ----------------------------------------------------------------------------
// Days & the daily shop
// ----------------------------------------------------------------------------
/** Local calendar day number (changes at the player's midnight). */
export function dayNumber(now = new Date()): number {
  const local = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round(local.getTime() / 86400000);
}
function seeded(seed: number) {
  let s = (seed * 9301 + 49297) % 233280 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
export interface ShopStock {
  day: number;
  furniture: string[]; // today's deals (discounted, one each per day)
  wallpaper: string;
  flooring: string;
  wallpapers: string[]; // 2
  floorings: string[]; // 2
  special: { id: string; price: number; currency: 'carrot' | 'golden' };
  /** Featured Set of the week: a themed set shown in full (changes every Monday) */
  featured: { set: FurnitureSetId; items: string[] };
}
export const DAILY_FURNITURE = 12;
/** Today's deals are this much off. */
export const DEAL_DISCOUNT = 0.3;
export const dealPrice = (price: number, currency: 'carrot' | 'golden') => (currency === 'golden' ? price : Math.max(5, Math.round((price * (1 - DEAL_DISCOUNT)) / 5) * 5));
/** Everything the shop always carries (all non-reward furniture). */
export const ALWAYS_STOCKED = () => FURNITURE.filter((f) => !f.rewardOnly);
export const ALWAYS_STOCKED_FINISHES = () => [...WALLPAPERS, ...FLOORINGS].filter((f) => f.price > 0 && !f.rewardOnly);
const FEATURED_SETS: FurnitureSetId[] = ['seaside', 'festive', 'nursery', 'pottery', 'starry', 'cottage', 'garden', 'mushroom', 'woodland', 'bakery', 'library', 'craft', 'bath', 'kitchen', 'cozy'];
export function featuredSetFor(day: number): { set: FurnitureSetId; items: string[] } {
  // weeks start on Monday (day 0 of the epoch was a Thursday)
  const week = Math.floor((day + 3) / 7);
  const set = FEATURED_SETS[((week % FEATURED_SETS.length) + FEATURED_SETS.length) % FEATURED_SETS.length];
  return { set, items: FURNITURE.filter((f) => f.set === set && !f.rewardOnly && f.currency === 'carrot').map((f) => f.id) };
}
export function shopStockFor(day: number): ShopStock {
  const r = seeded(day);
  const pool = FURNITURE.filter((f) => !f.rewardOnly && f.currency === 'carrot');
  const pick = <T,>(arr: T[], n: number) => {
    const a = [...arr];
    const out: T[] = [];
    while (out.length < n && a.length) out.push(a.splice(Math.floor(r() * a.length), 1)[0]);
    return out;
  };
  const featured = featuredSetFor(day);
  const furniture = pick(pool.filter((f) => !featured.items.includes(f.id)), DAILY_FURNITURE).map((f) => f.id);
  const walls = WALLPAPERS.filter((w) => w.price > 0 && !w.rewardOnly && w.currency === 'carrot');
  const floors = FLOORINGS.filter((w) => w.price > 0 && !w.rewardOnly && w.currency === 'carrot');
  const wallpapers = pick(walls, 2).map((w) => w.id);
  const floorings = pick(floors, 2).map((w) => w.id);
  const wallpaper = wallpapers[0];
  const flooring = floorings[0];
  // Special of the Day: a rare crystal piece some days, otherwise a 30%-off big item
  const rareDay = r() < 0.4;
  let special: ShopStock['special'];
  if (rareDay) {
    const rare = FURNITURE.filter((f) => f.currency === 'golden' && !f.rewardOnly);
    const f = rare[Math.floor(r() * rare.length)];
    special = { id: f.id, price: f.price, currency: 'golden' };
  } else {
    const big = pool.filter((f) => f.price >= 100 && !furniture.includes(f.id) && !featured.items.includes(f.id));
    const f = big[Math.floor(r() * big.length)];
    special = { id: f.id, price: Math.round((f.price * 0.7) / 5) * 5, currency: 'carrot' };
  }
  return { day, furniture, wallpaper, flooring, wallpapers, floorings, special, featured };
}

// ----------------------------------------------------------------------------
// Burrow Review (Bunnyburrow Home Society)
// ----------------------------------------------------------------------------
export interface ReviewBreakdown {
  score: number;
  grade: Grade;
  note: string;
  sets: FurnitureSetId[]; // complete sets placed
  lighting: number;
  variety: number;
  furnishedRooms: number;
  themeRoom: { room: BurrowRoomId; set: FurnitureSetId } | null;
}
export const gradeFor = (score: number): Grade => (score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : score >= 35 ? 'D' : 'F');
const GRADE_ORDER: Grade[] = ['F', 'D', 'C', 'B', 'A'];
export const gradeAtLeast = (g: Grade | null, min: Grade) => !!g && GRADE_ORDER.indexOf(g) >= GRADE_ORDER.indexOf(min);

export function reviewBurrow(b: BurrowSave): ReviewBreakdown {
  const placedIds = new Set<string>();
  let total = 0;
  let weight = 0;
  let furnished = 0;
  let lights = 0;
  const kinds = new Set<string>();
  let themeRoom: ReviewBreakdown['themeRoom'] = null;
  let bestTheme = 0;
  for (const id of b.dug) {
    const rs = b.rooms[id];
    if (!rs) continue;
    const defs = rs.items.map((it) => FURNITURE_BY_ID[it.itemId]).filter(Boolean);
    defs.forEach((d) => placedIds.add(d.id));
    if (defs.length === 0) continue;
    furnished++;
    const roomLights = defs.filter((d) => d.light).length;
    lights += roomLights;
    defs.forEach((d) => kinds.add(d.model));
    const variety = new Set(defs.map((d) => d.model)).size;
    let s = Math.min(26, defs.length * 2.6) + Math.min(14, variety * 1.8) + Math.min(14, roomLights * 5);
    if (rs.wallpaper !== 'wall_dirt') s += 8;
    if (rs.flooring !== 'floor_dirt') s += 8;
    // matching room: most items from one set
    const counts: Partial<Record<FurnitureSetId, number>> = {};
    defs.forEach((d) => (counts[d.set] = (counts[d.set] ?? 0) + 1));
    const [topSet, topN] = (Object.entries(counts) as Array<[FurnitureSetId, number]>).sort((a, c) => c[1] - a[1])[0];
    const wallSet = WALLPAPER_BY_ID[rs.wallpaper]?.set;
    const floorSet = FLOORING_BY_ID[rs.flooring]?.set;
    if (topN >= 4 && topN / defs.length >= 0.6) {
      s += 12 + (wallSet === topSet ? 4 : 0) + (floorSet === topSet ? 4 : 0);
      if (topN > bestTheme) {
        bestTheme = topN;
        themeRoom = { room: id, set: topSet };
      }
    }
    // bigger, fuller rooms count for more than a sparse nook
    const wgt = Math.sqrt(defs.length);
    total += Math.min(100, s) * wgt;
    weight += wgt;
  }
  const roomAvg = weight ? total / weight : 0;
  // a set is complete with one of each design (colour variants count as the same piece)
  const placedModels = new Set([...placedIds].map((id) => `${FURNITURE_BY_ID[id].set}:${FURNITURE_BY_ID[id].model}`));
  const completeSets = (Object.keys(FURNITURE_SETS) as FurnitureSetId[]).filter((set) =>
    FURNITURE.filter((f) => f.set === set && !f.rewardOnly).every((f) => placedModels.has(`${set}:${f.model}`)),
  );
  let score = roomAvg * 0.8 + Math.min(14, furnished * 4) + Math.min(15, completeSets.length * 7.5) + Math.min(12, b.aquariumBonus ?? 0);
  score = Math.round(Math.max(0, Math.min(100, score)));
  const grade = gradeFor(score);
  // a short, funny note from the Home Society
  const notes: string[] = [];
  if (themeRoom) notes.push(`Lovely ${FURNITURE_SETS[themeRoom.set].name.toLowerCase()} theme in the ${ROOM_BY_ID[themeRoom.room].name}!`);
  else if (furnished > 0) notes.push(['Charming chaos!', 'A delightful jumble of styles!', 'Eclectic, in a good way!'][score % 3]);
  if (furnished === 0) notes.push("Our inspector sat on the floor. There was nowhere else. Perhaps a chair?");
  else if (lights < furnished) notes.push('Needs more lighting. Our inspector bumped a whisker.');
  else if (kinds.size < 6) notes.push('Try a little more variety.');
  else if (completeSets.length === 0) notes.push('Complete a full furniture set for bonus points!');
  else notes.push('Simply hop-tastic. Tea next week?');
  return { score, grade, note: notes.join(' '), sets: completeSets, lighting: lights, variety: kinds.size, furnishedRooms: furnished, themeRoom };
}

// ----------------------------------------------------------------------------
// Goals & milestone rewards
// ----------------------------------------------------------------------------
export interface BurrowGoal {
  id: string;
  title: string;
  desc: string;
  reward: { carrots?: number; golden?: number; itemId?: string; finishId?: string };
}
export const BURROW_GOALS: BurrowGoal[] = [
  { id: 'goal_first_room', title: 'Furnish your first room', desc: 'Place 5 pieces of furniture in one room.', reward: { carrots: 120, itemId: 'firefly_jar' } },
  { id: 'goal_full_set', title: 'Complete a full furniture set', desc: 'Place every piece of one themed set.', reward: { carrots: 250, golden: 2 } },
  { id: 'goal_grotto', title: 'Dig to the Mushroom Grotto', desc: 'Have Digby dig all the way down to Level 4.', reward: { carrots: 300, itemId: 'glow_moss_rug' } },
  { id: 'goal_a_rating', title: 'Earn an A rating', desc: 'Get an A from the Bunnyburrow Home Society.', reward: { golden: 5, itemId: 'crystal_throne' } },
];
export function goalDone(id: string, b: BurrowSave, review: ReviewBreakdown): boolean {
  if (id === 'goal_first_room') return b.dug.some((r) => (b.rooms[r]?.items.length ?? 0) >= 5);
  if (id === 'goal_full_set') return review.sets.length > 0;
  if (id === 'goal_grotto') return b.dug.includes('grotto');
  if (id === 'goal_a_rating') return gradeAtLeast(b.bestGrade, 'A');
  return false;
}
/** Rating milestones (sent by mail once): B → rare piece, A → gold plaque + wallpapers. */
export const RATING_MILESTONES: Array<{ key: string; grade: Grade; mail: Omit<BurrowMail, 'id' | 'sentDay' | 'claimed'> }> = [
  { key: 'rate_C', grade: 'C', mail: { from: 'Bunnyburrow Home Society', text: 'A solid C! Here is a little something to brighten things up.', itemId: 'standing_lantern' } },
  { key: 'rate_B', grade: 'B', mail: { from: 'Bunnyburrow Home Society', text: 'A splendid B! Please accept this rare Starlight Orb.', itemId: 'starlight_orb' } },
  { key: 'rate_A', grade: 'A', mail: { from: 'Bunnyburrow Home Society', text: 'An A! A gold plaque now hangs on your door, and these papers are yours.', finishId: 'wall_gold_damask' } },
  { key: 'rate_A_floor', grade: 'A', mail: { from: 'Bunnyburrow Home Society', text: 'And a gilded floor to match. Bravo!', finishId: 'floor_gilded' } },
];

// ----------------------------------------------------------------------------
// Mail from villagers & milestones
// ----------------------------------------------------------------------------
export const VILLAGER_LETTERS: Array<{ from: string; lines: string[] }> = [
  { from: 'Hazel', lines: ['I baked too much again! Found this in my cupboard, thought of you.', 'A little housewarming treat for your burrow!'] },
  { from: 'Poppy', lines: ['My garden gave me extra, so here you go!', 'Saw this and it just looked like YOU.'] },
  { from: 'Oliver', lines: ['Found this on the trail. Better in your burrow than mine!', 'Digby says hi. He also says you owe him a carrot.'] },
  { from: 'Maple', lines: ['A thank-you from Burrow & Bough! Come by again soon.', 'This one was sitting in the back room. Enjoy!'] },
];

/** Daily mail: villagers sometimes send a gift (deterministic per day). */
export function dailyGiftFor(day: number): BurrowMail | null {
  const r = seeded(day * 7 + 3);
  if (r() > 0.5) return null;
  const sender = VILLAGER_LETTERS[Math.floor(r() * VILLAGER_LETTERS.length)];
  const pool = FURNITURE.filter((f) => !f.rewardOnly && f.currency === 'carrot' && f.price <= 120);
  const item = pool[Math.floor(r() * pool.length)];
  return { id: `gift_${day}`, from: sender.from, text: sender.lines[Math.floor(r() * sender.lines.length)], itemId: item.id, sentDay: day, claimed: false };
}

export const RESCUE_MILESTONES: Array<{ key: string; count: number; itemId: string }> = [
  { key: 'rescue_3', count: 3, itemId: 'plush_bunny' },
  { key: 'rescue_6', count: 6, itemId: 'rocking_horse' },
  { key: 'rescue_12', count: 12, itemId: 'toy_chest' },
  { key: 'rescue_24', count: 24, itemId: 'fireplace' },
];
export const QUEST_MILESTONES: Array<{ key: string; count: number; itemId: string }> = [
  { key: 'quests_3', count: 3, itemId: 'globe' },
  { key: 'quests_8', count: 8, itemId: 'reading_chair' },
  { key: 'quests_15', count: 15, itemId: 'gramophone' },
];
export const BRIGADE_BOSS_ITEMS = ['acorn_clock', 'branch_lamp', 'cake_display', 'easel', 'lily_planter', 'mushroom_lamp'];

/** Gives an item/finish to the player (inventory + catalog). */
export function grantItem(b: BurrowSave, id: string, n = 1) {
  if (FURNITURE_BY_ID[id]) b.inventory[id] = (b.inventory[id] ?? 0) + n;
  else if (WALLPAPER_BY_ID[id] || FLOORING_BY_ID[id]) {
    if (!b.finishes.includes(id)) b.finishes.push(id);
  }
  if (!b.catalog.includes(id)) b.catalog.push(id);
}
export function sendMail(b: BurrowSave, m: Omit<BurrowMail, 'id' | 'sentDay' | 'claimed'> & { id?: string }, day: number) {
  const id = m.id ?? `mail_${day}_${b.mail.length}_${Math.floor(Math.random() * 1e6)}`;
  if (b.mail.some((x) => x.id === id)) return;
  b.mail.unshift({ ...m, id, sentDay: day, claimed: false });
  if (b.mail.length > 40) b.mail.length = 40;
}

/**
 * Runs once per visit: daily villager gift, rescue/quest milestones, the nightly
 * review (once per new day) and rating milestone mail. Returns what changed.
 */
export function dailyBurrowUpkeep(
  b: BurrowSave,
  ctx: { day: number; rescued: number; questsDone: number },
): { review: ReviewBreakdown | null; newMail: number } {
  const before = b.mail.length;
  let review: ReviewBreakdown | null = null;
  if (ctx.day !== b.lastVisitDay) {
    const gift = dailyGiftFor(ctx.day);
    if (gift && !b.mail.some((m) => m.id === gift.id)) b.mail.unshift(gift);
    // nightly review: the Home Society came by while you slept
    if (b.lastVisitDay !== 0) {
      review = reviewBurrow(b);
      b.lastReview = { day: ctx.day, score: review.score, grade: review.grade, note: review.note };
      if (!b.bestGrade || gradeAtLeast(review.grade, b.bestGrade)) b.bestGrade = review.grade;
    }
    b.lastVisitDay = ctx.day;
  }
  for (const m of RESCUE_MILESTONES) {
    if (ctx.rescued >= m.count && !b.rewardsClaimed.includes(m.key)) {
      b.rewardsClaimed.push(m.key);
      sendMail(b, { id: m.key, from: 'The Rescued Bunnies', text: `${m.count} of us are home safe because of you! We made you this.`, itemId: m.itemId }, ctx.day);
    }
  }
  for (const m of QUEST_MILESTONES) {
    if (ctx.questsDone >= m.count && !b.rewardsClaimed.includes(m.key)) {
      b.rewardsClaimed.push(m.key);
      sendMail(b, { id: m.key, from: 'Cloverfield Village', text: `For finishing ${m.count} quests: a thank-you from the whole village!`, itemId: m.itemId }, ctx.day);
    }
  }
  applyRatingMilestones(b, ctx.day);
  return { review, newMail: b.mail.length - before };
}
export function applyRatingMilestones(b: BurrowSave, day: number) {
  for (const m of RATING_MILESTONES) {
    if (gradeAtLeast(b.bestGrade, m.grade) && !b.rewardsClaimed.includes(m.key)) {
      b.rewardsClaimed.push(m.key);
      sendMail(b, { id: m.key, ...m.mail }, day);
    }
  }
}
export function claimMail(b: BurrowSave, mailId: string): { carrots: number; golden: number } {
  const m = b.mail.find((x) => x.id === mailId);
  if (!m || m.claimed) return { carrots: 0, golden: 0 };
  m.claimed = true;
  if (m.itemId) grantItem(b, m.itemId);
  if (m.finishId) grantItem(b, m.finishId);
  return { carrots: m.carrots ?? 0, golden: m.golden ?? 0 };
}
export const hasGoldPlaque = (b: BurrowSave) => b.rewardsClaimed.includes('rate_A');
