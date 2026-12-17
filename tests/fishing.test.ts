import assert from 'node:assert/strict';
import * as F from '../src/game/fishing/fishingData.ts';
import * as B from '../src/game/burrow/burrowData.ts';

let pass = 0;
const t = (name: string, fn: () => void) => { fn(); pass++; console.log('ok -', name); };
const seq = (vals: number[]) => { let i = 0; return () => vals[i++ % vals.length]; };
const k = (over: Partial<F.Conditions> = {}): F.Conditions => ({ spot: 'pond', phase: 'day', hour: 12, raining: false, afterRain: false, month: 6, season: 'summer', bait: 'none', rod: 'twig', golden: false, fireflyNight: false, weekday: 2, ...over });

t('roster: ~30 species, unique ids, sane data', () => {
  assert.ok(F.JOURNAL_FISH.length >= 28 && F.JOURNAL_FISH.length <= 34, String(F.JOURNAL_FISH.length));
  assert.equal(new Set(F.FISH.map((f) => f.id)).size, F.FISH.length);
  for (const f of F.FISH) { assert.ok(f.size[0] < f.size[1], f.id); assert.ok(f.spots.length > 0, f.id); }
  for (const s of ['pond', 'brook', 'falls', 'grotto'] as const) assert.ok(F.JOURNAL_FISH.some((f) => f.spots.includes(s)), s);
});
t('every journal species is catchable under some conditions', () => {
  const phases: F.Phase[] = ['dawn', 'day', 'golden', 'dusk', 'night'];
  const baits: F.BaitId[] = ['none', 'carrot_bits', 'berry_mash', 'clover_sprig', 'glow_grub'];
  for (const f of F.JOURNAL_FISH) {
    if (f.special === 'wishing') continue;
    let ok = false;
    for (const spot of f.spots) for (const phase of phases) for (const bait of baits) for (let m = 0; m < 12; m++)
      if (F.meetsConditions(f, k({ spot, phase, bait, month: m, season: F.seasonOf(m), raining: true, afterRain: true }))) ok = true;
    assert.ok(ok, f.id);
  }
});
t('conditions: moonfish only at night; clover fish needs rain + clover; Old Whiskers needs night + berry mash', () => {
  const moon = F.FISH_BY_ID.moonfish, clover = F.FISH_BY_ID.clover_fish, ow = F.FISH_BY_ID.old_whiskers;
  assert.ok(!F.meetsConditions(moon, k()));
  assert.ok(F.meetsConditions(moon, k({ phase: 'night' })));
  assert.ok(!F.meetsConditions(clover, k({ bait: 'clover_sprig' })));
  assert.ok(F.meetsConditions(clover, k({ bait: 'clover_sprig', afterRain: true })));
  assert.ok(!F.meetsConditions(ow, k({ phase: 'night' })));
  assert.ok(F.meetsConditions(ow, k({ phase: 'night', bait: 'berry_mash' })));
  assert.ok(F.meetsConditions(F.FISH_BY_ID.brook_phantom, k({ spot: 'brook', phase: 'golden' })));
  assert.ok(!F.meetsConditions(F.FISH_BY_ID.snowflake_smelt, k()));
});
t('golden ripple: always uncommon or better, rares ~2x more likely', () => {
  let rare = 0, rareG = 0;
  for (let i = 0; i < 4000; i++) {
    const f = F.rollFish(k({ golden: true }));
    if (f.special !== 'wishing' && f.special !== 'bottle') assert.ok(f.rarity >= 2, f.id);
    if (f.rarity >= 3) rareG++;
    if (F.rollFish(k()).rarity >= 3) rare++;
  }
  assert.ok(rareG > rare * 1.5, `${rareG} vs ${rare}`);
});
t('bait attracts its specialists', () => {
  let n0 = 0, n1 = 0;
  for (let i = 0; i < 3000; i++) { if (F.rollFish(k()).id === 'perch') n0++; if (F.rollFish(k({ bait: 'carrot_bits' })).id === 'perch') n1++; }
  assert.equal(n0, 0);
  assert.ok(n1 > 100, String(n1));
});
t('surprises: wishing fish ~1%, bottles ~3%', () => {
  assert.equal(F.rollFish(k(), seq([0.005])).id, 'wishing_fish');
  assert.equal(F.rollFish(k(), seq([0.5, 0.01])).id, 'bottle');
  let w = 0; for (let i = 0; i < 20000; i++) if (F.rollFish(k()).id === 'wishing_fish') w++;
  assert.ok(w > 120 && w < 300, String(w));
});
t('perfect hook +15% size; prices by rarity; Fish Fry Friday doubles', () => {
  const f = F.FISH_BY_ID.lily_carp;
  assert.ok(Math.abs(F.rollSize(f, true, () => 0.5) - F.rollSize(f, false, () => 0.5) * 1.15) < 0.1);
  assert.ok(F.sellPrice(F.FISH_BY_ID.minnow, 5, false) >= 2 && F.sellPrice(F.FISH_BY_ID.minnow, 9, false) <= 5);
  assert.ok(F.sellPrice(F.FISH_BY_ID.old_whiskers, 120, false) >= 150);
  assert.equal(F.sellPrice(F.FISH_BY_ID.perch, 20, true), F.sellPrice(F.FISH_BY_ID.perch, 20, false) * 2);
});
t('clock: real Eastern time hits every phase; sunrise 6am, sunset 7pm; rain ~15% of days', () => {
  const seen = new Set<string>();
  for (let h = 0; h < 24; h++) seen.add(F.phaseAt(F.gameHour(h * 3600_000)));
  assert.equal(seen.size, 5);
  assert.equal(F.phaseAt(5.9), 'night'); assert.equal(F.phaseAt(6.1), 'dawn'); assert.equal(F.phaseAt(19.1), 'dusk'); assert.equal(F.phaseAt(21), 'night');
  // noon UTC on a winter day is 7am Eastern
  assert.ok(Math.abs(F.gameHour(Date.UTC(2026, 0, 15, 12)) - 7) < 0.01);
  let rainy = 0;
  for (let d = 0; d < 2000; d++) { let r = false; for (let h = 0; h < 24; h += 0.5) if (F.weatherAt(Date.UTC(2026, 0, 1) + d * F.CYCLE_MS + h * 3600_000).raining) r = true; if (r) rainy++; }
  assert.ok(rainy > 220 && rainy < 380, String(rainy));
  assert.equal(F.seasonOf(11), 'winter'); assert.equal(F.seasonOf(3), 'spring'); assert.equal(F.seasonOf(9), 'autumn');
});
t('catch records, NEW/RECORD, quests & milestones', () => {
  let s = F.defaultFishing();
  let r = F.applyCatch(s, F.FISH_BY_ID.minnow, 6, 'pond');
  assert.ok(r.isNew && !r.isRecord);
  r = F.applyCatch(r.next, F.FISH_BY_ID.minnow, 8, 'brook');
  assert.ok(!r.isNew && r.isRecord);
  assert.deepEqual(r.next.records.minnow.spots, ['pond', 'brook']);
  s = r.next;
  for (const id of ['sunfish', 'perch', 'lily_carp', 'bubble_guppy']) s = F.applyCatch(s, F.FISH_BY_ID[id], 20, 'pond').next;
  const settled = F.settleRewards(s);
  assert.ok(settled.next.quests.includes('first_fish') && settled.next.quests.includes('five_kinds'));
  assert.equal(settled.change.costumeKey, 'hat:straw');
  assert.ok((settled.change.carrots ?? 0) >= 80);
  assert.equal(F.settleRewards(settled.next).messages.length, 0, 'rewards are not paid twice');
  assert.equal(F.applyCatch(s, F.FISH_BY_ID.old_boot, 25, 'pond').next.records.old_boot, undefined);
});
t('legendaries come back 7 days later', () => {
  const s = F.defaultFishing();
  s.legendReturns.old_whiskers = { returnAt: 1000, cm: 130 };
  assert.equal(F.returningLegend(s, 'old_whiskers', 999), null);
  assert.equal(F.returningLegend(s, 'old_whiskers', 1000)?.cm, 130);
  assert.equal(F.LEGEND_RETURN_MS, 7 * 24 * 3600 * 1000);
});
t('old saves without fishing data load safely', () => {
  const n = F.normalizeFishing(undefined);
  assert.equal(n.hasRod, false);
  const odd = F.normalizeFishing({ rods: ['twig', 'bogus'] as never, rod: 'bogus' as never, keep: [{ uid: 'a', id: 'nope', cm: 1, at: 0 }] } as never);
  assert.deepEqual(odd.rods, ['twig']); assert.equal(odd.rod, 'twig'); assert.equal(odd.keep.length, 0);
});
t('tournament medals; tackle slots; aquarium bonus capped', () => {
  assert.equal(F.tournamentMedal(0.5), null); assert.equal(F.tournamentMedal(1), 'bronze'); assert.equal(F.tournamentMedal(6.2), 'gold');
  const s = F.defaultFishing();
  s.bait = { carrot_bits: 3, berry_mash: 2 };
  assert.ok(!F.canCarryBait(s, 'glow_grub')); s.tackleLevel = 1; assert.ok(F.canCarryBait(s, 'glow_grub'));
  assert.equal(F.aquariumBonus(s), 0);
  s.aquariumRoom = true; s.tanks = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, size: 'grand' as const, fish: ['minnow', 'perch'] }));
  assert.equal(F.aquariumBonus(s), 12);
});
t('fishing furniture exists in the burrow catalog and aquarium lifts the home rating', () => {
  for (const id of ['grand_tank', 'trophy_cup_gold', 'trophy_cup_bronze', 'fish_bowl', 'aquarium', 'trophy_old_whiskers']) assert.ok(B.FURNITURE_BY_ID[id], id);
  const b = B.defaultBurrow();
  const base = B.reviewBurrow(b).score;
  b.aquariumBonus = 10;
  assert.equal(B.reviewBurrow(b).score, Math.min(100, base + 10));
});
console.log(`\n${pass} fishing tests passed`);
