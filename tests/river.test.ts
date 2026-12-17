// Bramble River sanity checks: layout, levels, crossings and docks.
import assert from 'node:assert/strict';
import { BUILDINGS, HOUSE_DOORS, getWalkableHeight } from '../src/game/worldData';
import { DROP_INDEX, FALLS_INDEX, RIVER, RIVER_BRIDGES, RIVER_DOCKS, riverAt } from '../src/game/river';
import { APPLE_TREES } from '../src/game/orchard';

let passed = 0;
const ok = (name: string, fn: () => void) => { fn(); passed++; console.log('ok -', name); };

ok('river is a long loop', () => {
  assert.ok(RIVER.length > 500);
  const a = RIVER[0], b = RIVER[RIVER.length - 1];
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 2, 'loop closes');
});
ok('water runs downhill from the falls pool to the brook drop', () => {
  for (let i = 1; i < DROP_INDEX; i++) assert.ok(RIVER[i].y <= RIVER[i - 1].y + 0.02, `rises at ${i}`);
});
ok('Bramble Falls and the Brook Falls drop are real drops', () => {
  assert.ok(RIVER[FALLS_INDEX].y - RIVER[FALLS_INDEX + 1].y > 1.8);
  assert.ok(RIVER[DROP_INDEX - 1].y - RIVER[DROP_INDEX].y > 0.9);
});
ok('width stays boat-friendly (8-14 m)', () => {
  for (const r of RIVER) assert.ok(r.hw >= 4 && r.hw <= 7.01, `hw ${r.hw}`);
});
ok('no building or door sits in the water', () => {
  for (const b of BUILDINGS) { const h = riverAt(b.x, b.z); assert.ok(!h || h.dist > h.sample.hw + 1, b.id); }
  for (const d of HOUSE_DOORS) { const h = riverAt(d.outsideX, d.outsideZ); assert.ok(!h || h.dist > h.sample.hw, d.id); }
  for (const t of APPLE_TREES) { const h = riverAt(t.x, t.z); assert.ok(!h || h.dist > h.sample.hw + 2, t.id); }
});
ok('footbridges lift walkers well above the water and let swimmers pass under', () => {
  for (const b of RIVER_BRIDGES) {
    const top = getWalkableHeight(b.x, b.z, b.waterY + 5);
    assert.ok(top > b.waterY + 1.4, `${b.id} deck ${top}`);
    assert.ok(getWalkableHeight(b.x, b.z, b.waterY - 0.4) < b.waterY, `${b.id} swim under`);
  }
});
ok('ten docks, each with its boat spot on open water', () => {
  assert.equal(RIVER_DOCKS.length, 10);
  assert.equal(RIVER_DOCKS.filter((d) => d.home).length, 1);
  for (const d of RIVER_DOCKS) {
    const h = riverAt(d.boatX, d.boatZ);
    assert.ok(h && h.dist < h.sample.hw - 0.5, d.id);
  }
});
console.log(`\n${passed} river tests passed`);
