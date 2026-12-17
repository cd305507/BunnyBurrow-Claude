import assert from 'node:assert/strict';
import * as D from '../src/game/burrow/burrowData.ts';

let pass = 0;
const t = (name: string, fn: () => void) => { fn(); pass++; console.log('ok -', name); };

t('catalog has 170+ items, unique ids, sane sizes & prices, every set stocked', () => {
  assert.ok(D.FURNITURE.length >= 170, String(D.FURNITURE.length));
  for (const set of Object.keys(D.FURNITURE_SETS)) assert.ok(D.FURNITURE.filter((f) => f.set === set).length >= 4, set);
  assert.equal(new Set(D.WALLPAPERS.map((w) => w.id)).size, D.WALLPAPERS.length);
  assert.equal(new Set(D.FLOORINGS.map((w) => w.id)).size, D.FLOORINGS.length);
  assert.equal(new Set(D.FURNITURE.map((f) => f.id)).size, D.FURNITURE.length);
  for (const f of D.FURNITURE) {
    assert.ok(f.w >= 1 && f.d >= 1 && f.w <= 3 && f.d <= 3, f.id);
    if (f.currency === 'carrot') assert.ok(f.price >= 10 && f.price <= 400, f.id + ' ' + f.price);
    assert.ok(D.SHOP_CATEGORIES.some((c) => c.id === D.categoryOf(f)), 'category ' + f.id);
  }
});
t('every room is reachable and exits are inside rooms', () => {
  for (const e of D.BURROW_EXITS) {
    const r = D.ROOM_BY_ID[e.room];
    assert.ok(e.cx >= 0 && e.cx < r.w && e.cz >= 0 && e.cz < r.d, `${e.room}->${e.to}`);
    assert.ok(D.BURROW_EXITS.some((x) => x.room === e.to && x.to === e.room), 'two-way ' + e.room + e.to);
  }
  const seen = new Set(['entry']); const q = ['entry'];
  while (q.length) for (const n of D.neighborsOf(q.shift() as D.BurrowRoomId)) if (!seen.has(n)) { seen.add(n); q.push(n); }
  assert.equal(seen.size, D.BURROW_ROOMS.length);
  const costs = D.BURROW_ROOMS.filter((r) => r.digCost > 0).map((r) => r.digCost);
  assert.equal(Math.min(...costs), 300); assert.equal(Math.max(...costs), 2000);
});
t('old saves without a burrow get a valid default; garbage is cleaned', () => {
  const b = D.normalizeBurrow(undefined);
  assert.deepEqual(b.dug, ['entry', 'living']);
  assert.ok(b.inventory.cottage_chair === 1);
  const messy = D.normalizeBurrow({ dug: ['kitchen', 'nope'], rooms: { kitchen: { items: [{ uid: 'p7', itemId: 'cottage_chair', x: 1, z: 1, rot: 5 }, { uid: 'x', itemId: 'ghost', x: 0, z: 0, rot: 0 }], wallpaper: 'bad', flooring: 'floor_moss' } }, inventory: { ghost: 3, rocking_chair: 2 } });
  assert.deepEqual(messy.dug.sort(), ['entry', 'kitchen', 'living'].sort());
  assert.equal(messy.rooms.kitchen!.items.length, 1);
  assert.equal(messy.rooms.kitchen!.items[0].rot, 1);
  assert.equal(messy.rooms.kitchen!.wallpaper, 'wall_dirt');
  assert.equal(messy.rooms.kitchen!.flooring, 'floor_moss');
  assert.deepEqual(messy.inventory, { rocking_chair: 2 });
  assert.equal(messy.nextUid, 8);
});
t('placement: bounds, overlap, rugs under, smalls on surfaces, doorway kept clear', () => {
  const items: D.PlacedItem[] = [];
  assert.ok(!D.canPlace('living', items, { itemId: 'log_sofa', x: 7, z: 2, rot: 0 }).ok, 'out of bounds (3 wide at x=7 in 9-wide room)');
  assert.ok(D.canPlace('living', items, { itemId: 'log_sofa', x: 6, z: 2, rot: 0 }).ok);
  assert.ok(D.canPlace('living', items, { itemId: 'log_sofa', x: 7, z: 2, rot: 1 }).ok, 'rotated 1x3 fits');
  assert.ok(!D.canPlace('living', items, { itemId: 'cottage_chair', x: 8, z: 0, rot: 0 }).ok, 'stairs exit cell blocked');
  items.push({ uid: 'a', itemId: 'cottage_table', x: 2, z: 2, rot: 0 });
  assert.ok(!D.canPlace('living', items, { itemId: 'cottage_chair', x: 3, z: 2, rot: 0 }).ok, 'overlap');
  const rug = D.canPlace('living', items, { itemId: 'patchwork_rug', x: 1, z: 2, rot: 0 });
  assert.ok(rug.ok, 'rug under table');
  items.push({ uid: 'r', itemId: 'patchwork_rug', x: 1, z: 2, rot: 0 });
  assert.ok(!D.canPlace('living', items, { itemId: 'clover_rug', x: 2, z: 2, rot: 0 }).ok, 'rug on rug');
  const lamp = D.canPlace('living', items, { itemId: 'cottage_lamp', x: 3, z: 2, rot: 0 });
  assert.ok(lamp.ok && lamp.onSurface, 'lamp sits on the table');
  items.push({ uid: 'l', itemId: 'cottage_lamp', x: 3, z: 2, rot: 0, onSurface: true });
  assert.ok(!D.canPlace('living', items, { itemId: 'carrot_mug', x: 3, z: 2, rot: 0 }).ok, 'one small per surface cell');
  const mugFloor = D.canPlace('living', items, { itemId: 'carrot_mug', x: 5, z: 5, rot: 0 });
  assert.ok(mugFloor.ok && !mugFloor.onSurface, 'small on the floor');
  assert.equal(D.itemsOnTopOf(items, items[0]).length, 1);
  assert.ok(D.canPlace('living', items, { uid: 'a', itemId: 'cottage_table', x: 2, z: 2, rot: 0 }).ok, 'an item does not collide with itself');
  const spot = D.findFreeSpot('entry', [], 'quilt_bed');
  assert.ok(spot && D.canPlace('entry', [], { itemId: 'quilt_bed', ...spot }).ok);
});
t('daily shop: 12 deals + 2 wallpapers + 2 floors + special + weekly featured set', () => {
  const a = D.shopStockFor(20000), a2 = D.shopStockFor(20000), b = D.shopStockFor(20001);
  assert.deepEqual(a, a2);
  assert.equal(a.furniture.length, D.DAILY_FURNITURE);
  assert.equal(new Set(a.furniture).size, D.DAILY_FURNITURE);
  for (const c of D.SHOP_CATEGORIES) assert.ok(D.ALWAYS_STOCKED().filter((f) => D.categoryOf(f) === c.id).length >= 5, 'category stocked: ' + c.id);
  assert.ok(D.dealPrice(100, 'carrot') === 70);
  assert.equal(a.wallpapers.length, 2); assert.equal(a.floorings.length, 2);
  assert.ok(a.featured.items.length >= 4 && !a.furniture.some((id) => a.featured.items.includes(id)), 'featured set separate from daily picks');
  // featured set lasts a whole Monday-to-Sunday week, then changes
  const mon = 20001 - ((20001 + 3) % 7);
  for (let d = mon; d < mon + 7; d++) assert.equal(D.shopStockFor(d).featured.set, D.shopStockFor(mon).featured.set);
  assert.notEqual(D.shopStockFor(mon + 7).featured.set, D.shopStockFor(mon).featured.set);
  assert.notDeepEqual(a.furniture, b.furniture);
  assert.ok(D.WALLPAPER_BY_ID[a.wallpaper] && D.FLOORING_BY_ID[a.flooring] && D.FURNITURE_BY_ID[a.special.id]);
  for (let d = 19000; d < 19400; d++) { const s = D.shopStockFor(d); assert.ok(!s.furniture.some((id) => D.FURNITURE_BY_ID[id].rewardOnly)); }
});
t('review: empty is F, themed lit rooms score well, complete set bonus', () => {
  const b = D.defaultBurrow();
  assert.equal(D.reviewBurrow(b).grade, 'F');
  const mush = ['toadstool_stool', 'mushroom_lamp', 'spore_rug', 'mushroom_table', 'mushroom_bed', 'puffball_pouf', 'mushroom_shelf', 'mini_mushroom_lamp'];
  let uid = 1; const items: D.PlacedItem[] = [];
  for (const id of mush) { const s = D.findFreeSpot('living', items, id)!; const c = D.canPlace('living', items, { itemId: id, ...s }); items.push({ uid: 'p' + uid++, itemId: id, ...s, onSurface: c.ok && c.onSurface }); }
  b.rooms.living = { items, wallpaper: 'wall_mushroom_dots', flooring: 'floor_mushroom' };
  b.rooms.entry = { items: [{ uid: 'e1', itemId: 'standing_lantern', x: 0, z: 0, rot: 0 }, { uid: 'e2', itemId: 'potted_fern', x: 1, z: 0, rot: 0 }], wallpaper: 'wall_ivy', flooring: 'floor_moss' };
  const r = D.reviewBurrow(b);
  assert.ok(r.sets.includes('mushroom'), 'mushroom set complete');
  assert.ok(r.score >= 58 && D.gradeAtLeast(r.grade, 'C'), 'score ' + r.score);
  assert.match(r.note, /mushroom theme/i);
  assert.ok(D.goalDone('goal_full_set', b, r) && D.goalDone('goal_first_room', b, r));
});
t('a fully decorated, themed, lit home can earn an A', () => {
  const b = D.defaultBurrow();
  const fill = (room: D.BurrowRoomId, ids: string[], wall: string, floor: string) => {
    const items: D.PlacedItem[] = []; let n = 0;
    for (const id of ids) { const s = D.findFreeSpot(room, items, id); if (!s) continue; const c = D.canPlace(room, items, { itemId: id, ...s }); items.push({ uid: room + n++, itemId: id, ...s, onSurface: c.ok && c.onSurface }); }
    b.rooms[room] = { items, wallpaper: wall, flooring: floor };
    return items.length;
  };
  fill('living', ['toadstool_stool', 'mushroom_lamp', 'spore_rug', 'mushroom_table', 'puffball_pouf', 'mushroom_shelf', 'mini_mushroom_lamp', 'mushroom_bed', 'standing_lantern', 'gramophone', 'potted_fern'], 'wall_mushroom_dots', 'floor_mushroom');
  fill('entry', ['log_sofa', 'branch_lamp', 'leaf_rug', 'stump_table', 'owl_figurine', 'acorn_clock', 'pinecone_shelf'], 'wall_wood_panel', 'floor_straw');
  const r = D.reviewBurrow(b);
  assert.equal(r.grade, 'A', 'score ' + r.score + ' note ' + r.note);
});
t('nightly upkeep: gift mail, review only on a new day, milestones once', () => {
  const b = D.defaultBurrow();
  let res = D.dailyBurrowUpkeep(b, { day: 100, rescued: 3, questsDone: 0 });
  assert.equal(res.review, null, 'no review on very first visit');
  const mailAfterFirst = b.mail.length;
  assert.ok(b.mail.some((m) => m.id === 'rescue_3'));
  res = D.dailyBurrowUpkeep(b, { day: 100, rescued: 3, questsDone: 0 });
  assert.equal(b.mail.length, mailAfterFirst, 'same day: nothing new');
  res = D.dailyBurrowUpkeep(b, { day: 101, rescued: 3, questsDone: 0 });
  assert.ok(res.review && b.lastReview?.day === 101, 'review next day');
  const c = D.claimMail(b, 'rescue_3');
  assert.equal(b.inventory.plush_bunny, 1); assert.ok(b.catalog.includes('plush_bunny'));
  D.claimMail(b, 'rescue_3'); assert.equal(b.inventory.plush_bunny, 1, 'claim once'); void c;
  b.bestGrade = 'A'; D.applyRatingMilestones(b, 102);
  assert.ok(b.mail.some((m) => m.id === 'rate_A') && b.mail.some((m) => m.id === 'rate_B'));
  D.claimMail(b, 'rate_A'); assert.ok(b.finishes.includes('wall_gold_damask') && D.hasGoldPlaque(b));
});
console.log(`\n${pass} test groups passed`);

// ---------------------------------------------------------------- decorate edits
import * as E from '../src/game/burrow/burrowEdit.ts';
t('decorate: place, move with items on top, rotate, put away, finishes, undo/redo', () => {
  const b = D.defaultBurrow();
  const h = new E.EditHistory();
  h.push(b);
  const tbl = E.placeFromInventory(b, 'living', 'cottage_table', { x: 2, z: 2 });
  assert.ok(tbl.ok && b.inventory.cottage_table === undefined);
  h.push(b);
  const lamp = E.placeFromInventory(b, 'living', 'cottage_lamp', { x: 3, z: 2 });
  assert.ok(lamp.ok);
  const L = () => b.rooms.living!.items.find((i) => i.itemId === 'cottage_lamp')!;
  assert.ok(L().onSurface, 'lamp on the table');
  h.push(b);
  assert.ok(E.moveItem(b, 'living', (tbl as any).uid, 4, 4).ok);
  assert.deepEqual([L().x, L().z], [5, 4], 'lamp travelled with the table');
  h.push(b);
  const rr = E.rotateItem(b, 'living', (tbl as any).uid);
  assert.ok(rr.ok);
  const T = b.rooms.living!.items.find((i) => i.itemId === 'cottage_table')!;
  assert.equal(T.rot, 1);
  // after rotating a 2x1 table the lamp either still sits on it or went back to storage
  const lampNow = b.rooms.living!.items.find((i) => i.itemId === 'cottage_lamp');
  assert.ok(lampNow ? lampNow.onSurface && D.canPlace('living', b.rooms.living!.items.filter((i) => i !== lampNow), lampNow).ok : b.inventory.cottage_lamp === 1);
  h.push(b);
  assert.ok(E.putAway(b, 'living', T.uid).ok);
  assert.equal(b.rooms.living!.items.length, 0);
  assert.equal(b.inventory.cottage_table, 1);
  assert.equal(b.inventory.cottage_lamp, 1, 'table and lamp both back in storage');
  assert.ok(!E.applyFinish(b, 'living', 'wallpaper', 'wall_ivy').ok, 'must own it');
  b.finishes.push('wall_ivy');
  h.push(b);
  assert.ok(E.applyFinish(b, 'living', 'wallpaper', 'wall_ivy').ok);
  // undo everything back to empty, then redo
  let n = 0; while (h.undo(b)) n++;
  assert.equal(n, 6);
  assert.equal(b.rooms.living!.items.length, 0);
  assert.equal(b.inventory.cottage_table, 1);
  const count = () => b.rooms.living!.items.length as number;
  assert.ok(h.redo(b) && count() === 1, 'redo the table');
  assert.ok(h.redo(b) && count() === 2, 'redo the lamp');
  // uids stay unique after undo/redo
  const p2 = E.placeFromInventory(b, 'living', 'potted_fern');
  assert.ok(p2.ok);
  const uids = b.rooms.living!.items.map((i) => i.uid);
  assert.equal(new Set(uids).size, uids.length);
});
t('decorate: cannot place without stock, overlapping, or in the doorway; full room says so', () => {
  const b = D.defaultBurrow();
  assert.ok(!E.placeFromInventory(b, 'living', 'log_sofa').ok);
  E.placeFromInventory(b, 'living', 'cottage_chair', { x: 4, z: 4 });
  b.inventory.cottage_chair = 1;
  const r = E.placeFromInventory(b, 'living', 'cottage_chair', { x: 4, z: 4 });
  assert.ok(r.ok);
  const c2 = b.rooms.living!.items.find((i) => i.uid === (r as any).uid)!;
  assert.ok(!(c2.x === 4 && c2.z === 4), 'overlap avoided by moving to a free spot');
  assert.ok(!E.moveItem(b, 'living', c2.uid, 4, 4).ok, 'moving onto another item is refused');
  assert.ok(!E.moveItem(b, 'living', c2.uid, 8, 0).ok, 'stairs cell refused');
  b.inventory.cottage_chair = 99;
  let placed = 0; while (E.placeFromInventory(b, 'bath', 'cottage_chair').ok) placed++;
  assert.ok(placed > 20 && placed < 30, 'bath fills up: ' + placed);
  const full = E.placeFromInventory(b, 'bath', 'cottage_chair');
  assert.ok(!full.ok && /No room/.test((full as any).reason));
});
t('save round-trip keeps layouts, rotations, inventory, catalog and dug rooms', () => {
  const b = D.defaultBurrow();
  b.dug.push('kitchen');
  E.placeFromInventory(b, 'living', 'cottage_table', { x: 1, z: 1, rot: 1 });
  E.placeFromInventory(b, 'living', 'carrot_mug', { x: 1, z: 1 });
  b.finishes.push('floor_planks'); E.applyFinish(b, 'living', 'flooring', 'floor_planks');
  const json = JSON.parse(JSON.stringify({ burrow: b }));
  const back = D.normalizeBurrow(json.burrow);
  assert.deepEqual(back.rooms.living, b.rooms.living);
  assert.deepEqual(back.inventory, b.inventory);
  assert.deepEqual(back.dug.sort(), b.dug.sort());
  assert.ok(back.rooms.kitchen && back.rooms.kitchen.items.length === 0);
  assert.equal(back.nextUid, b.nextUid);
});
console.log(`${pass} test groups passed (with edits)`);
