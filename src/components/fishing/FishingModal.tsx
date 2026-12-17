import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SaveData } from '../../game/types';
import {
  AQUARIUM_ROOM_PRICE, BAITS, BOBBERS, BaitId, Conditions, DIG_SITES, FISH, FISH_BY_ID, FishDef, FishingChange, FishingSave, JOURNAL_FISH,
  LEGEND_RETURN_MS, LETTER_RECIPIENTS, MEDAL_CARROTS, MILESTONES, QUESTS, RODS, ROD_BY_ID, SPOTS, SpotId, TACKLE_LEVELS, TANK_DEFS, Tank,
  applyCatch, baitSlots, canCarryBait, cloneFishing, currentConditions, fishingDebug, gameHour, getTimeScale, isLegendary, mergeChange,
  normalizeFishing, returningLegend, rollFish, rollSize, sellPrice, setForcedRain, setTimeScale, settleRewards, skipHours, speciesCaught,
  tournamentMedal, weightKg,
} from '../../game/fishing/fishingData';
import { drawFish, fishCanvas } from './fishArt';
import { bunnyAudio } from '../../game/audio';
import { FURNITURE } from '../../game/burrow/burrowData';
import { COSTUME_BUBBLES } from '../../game/costumes';

interface Props {
  target: string; // SpotId, or 'dig:<mapId>'
  getSave: () => SaveData;
  commitFishing: (next: FishingSave, change?: FishingChange) => boolean;
  onClose: () => void;
}

type Tab = 'fish' | 'journal' | 'shop' | 'aquarium';
interface CatchResult { fish: FishDef; cm: number; perfect: boolean; golden: boolean; isNew: boolean; isRecord: boolean; returned: boolean }

const PHASE_ICON = { dawn: '🌅', day: '☀️', golden: '🌇', dusk: '🌆', night: '🌙' } as const;
const fmtHour = (h: number) => `${Math.floor(h) % 12 || 12}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
const stars = (n: number) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '—');
const vib = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* unsupported */ } };

function FishImg({ f, w = 96, h = 60, silhouette = false, pink = 0 }: { f: FishDef; w?: number; h?: number; silhouette?: boolean; pink?: number }) {
  const src = useMemo(() => fishCanvas(f, w, h, { silhouette, pink }), [f, w, h, silhouette, pink]);
  return <img src={src} width={w} height={h} alt={silhouette ? 'Unknown fish' : f.name} draggable={false} />;
}

const btn = 'rounded-2xl px-3 py-2 text-sm font-black shadow-sm active:scale-95 transition disabled:opacity-40';
const btnMain = `${btn} bg-[#ff9a3c] text-white`;
const btnSoft = `${btn} bg-white/80 text-[#5a3a22]`;

export function FishingModal({ target, getSave, commitFishing, onClose }: Props) {
  const isDig = target.startsWith('dig:');
  const [spot, setSpot] = useState<SpotId>(isDig ? 'pond' : ((target as SpotId) in SPOTS ? (target as SpotId) : 'pond'));
  const [tab, setTab] = useState<Tab>(target === 'shop' ? 'shop' : 'fish');
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);
  const save = () => normalizeFishing(getSave().fishing);
  const fs = save();
  const world = getSave();
  const burrowHasGrotto = !!world.burrow?.dug.includes('grotto');
  const friday = new Date().getDay() === 5;
  const [msg, setMsg] = useState<string | null>(null);
  const flash = (m: string) => { setMsg(m); window.setTimeout(() => setMsg((cur) => (cur === m ? null : cur)), 2600); };

  /** Commit a change, award any finished quests/milestones, and toast them. */
  const commit = useCallback((next: FishingSave, change: FishingChange = {}) => {
    const settled = settleRewards(next);
    const ok = commitFishing(settled.next, mergeChange(change, settled.change));
    if (ok) settled.messages.forEach((m, i) => window.setTimeout(() => flash(m), i * 1400));
    rerender();
    return ok;
  }, [commitFishing]);

  // ---------------- dig a treasure chest ----------------
  const [digResult, setDigResult] = useState<string | null>(null);
  useEffect(() => {
    if (!isDig) return;
    const id = target.slice(4);
    const s = save();
    const map = s.maps.find((m) => m.id === id);
    if (!map) { setDigResult('Nothing here but dirt.'); return; }
    const next = cloneFishing(s);
    next.maps = next.maps.filter((m) => m.id !== id);
    next.digsFound += 1;
    const roll = Math.random();
    const owned = new Set(getSave().unlockedCostumes);
    const lockedCostume = COSTUME_BUBBLES.find((c) => !owned.has(c.id));
    if (roll < 0.25 && lockedCostume) {
      commit(next, { costumeKey: lockedCostume.id, xp: 40 });
      setDigResult(`A costume piece! ${lockedCostume.id.split(':')[1].replace(/_/g, ' ')}`);
    } else if (roll < 0.5) {
      const pool = FURNITURE.filter((f) => f.currency === 'carrot' && f.price >= 150 && f.price <= 420);
      const item = pool[Math.floor(Math.random() * pool.length)];
      commit(next, { furnitureIds: [item.id], xp: 40 });
      setDigResult(`Rare furniture: ${item.name}! (sent to your burrow storage)`);
    } else {
      const c = 40 + Math.floor(Math.random() * 80);
      commit(next, { carrots: c, xp: 40 });
      setDigResult(`${c} carrots!`);
    }
    bunnyAudio.playFish('fanfare');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------- clock ----------------
  const [, tick] = useState(0);
  useEffect(() => { const i = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(i); }, []);
  const k = currentConditions(spot, fs.equippedBait, fs.rod);

  if (isDig) {
    return (
      <Shell onClose={onClose} title="Buried Treasure!">
        <div className="flex flex-col items-center gap-3 p-6 text-center">
          <div className="text-6xl">🧰</div>
          <div className="text-lg font-black text-[#5a3a22]">You dug up a chest!</div>
          <div className="text-[#7a5a3a]">{digResult ?? 'Digging…'}</div>
          <button className={btnMain} onClick={onClose}>Yay!</button>
        </div>
      </Shell>
    );
  }

  const header = (
    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#5a3a22]">
      <span className="rounded-full bg-white/80 px-2 py-1">{PHASE_ICON[k.phase]} {fmtHour(k.hour)}</span>
      {k.raining ? <span className="rounded-full bg-white/80 px-2 py-1">🌧️ Rain</span> : k.afterRain ? <span className="rounded-full bg-white/80 px-2 py-1">💧 After rain</span> : null}
      <span className="rounded-full bg-white/80 px-2 py-1">{{ winter: '❄️', spring: '🌸', summer: '🌻', autumn: '🍂' }[k.season]} {k.season}</span>
      {friday && <span className="rounded-full bg-[#ffe08a] px-2 py-1">🍟 Fish Fry Friday: 2× prices</span>}
      {k.fireflyNight && <span className="rounded-full bg-[#fff6b0] px-2 py-1">✨ Firefly Night</span>}
    </div>
  );

  return (
    <Shell onClose={onClose} title={tab === 'shop' ? "Oliver's Tackle" : tab === 'journal' ? 'Fish Journal' : tab === 'aquarium' ? 'Aquarium' : SPOTS[spot].name}>
      <div className="flex flex-wrap gap-1 px-3 pt-2">
        {(['fish', 'journal', 'shop', 'aquarium'] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`${btn} ${tab === t ? 'bg-[#5fae4a] text-white' : 'bg-white/70 text-[#5a3a22]'}`}>
            {{ fish: '🎣 Fish', journal: `📖 Journal ${speciesCaught(fs)}/${JOURNAL_FISH.length}`, shop: "🛒 Oliver's", aquarium: '🐠 Aquarium' }[t]}
          </button>
        ))}
      </div>
      <div className="px-3 pt-2">{header}</div>
      {msg && <div className="mx-3 mt-2 rounded-2xl bg-[#fff6d6] px-3 py-2 text-sm font-bold text-[#7a4a1a]">{msg}</div>}
      <div className="p-3">
        {tab === 'fish' && <FishTab spot={spot} setSpot={setSpot} burrowHasGrotto={burrowHasGrotto} save={save} commit={commit} flash={flash} getWorld={getSave} />}
        {tab === 'journal' && <JournalTab fs={fs} />}
        {tab === 'shop' && <ShopTab fs={fs} world={world} commit={commit} flash={flash} friday={friday} />}
        {tab === 'aquarium' && <AquariumTab fs={fs} world={world} commit={commit} flash={flash} />}
      </div>
    </Shell>
  );
}

function Shell({ children, onClose, title }: { children: React.ReactNode; onClose: () => void; title: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2a3a4a]/45 p-2 backdrop-blur-sm" onPointerDown={(e) => e.stopPropagation()}>
      <div className="relative max-h-[96vh] w-full max-w-[780px] overflow-y-auto rounded-[28px] bg-gradient-to-b from-[#fff8ec] to-[#f4e6cf] shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-[28px] bg-[#fff8ec]/95 px-4 py-3">
          <div className="text-lg font-black text-[#5a3a22]">{title}</div>
          <button onClick={onClose} className="h-9 w-9 rounded-full bg-white text-lg font-black text-[#5a3a22] shadow" aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// =====================================================================================
// Fishing minigame
// =====================================================================================
interface Shadow { x: number; y: number; vx: number; vy: number; fish: FishDef; golden: boolean; flee: number; scale: number }
type GState = 'idle' | 'charging' | 'flying' | 'waiting' | 'nibble' | 'bite' | 'reel' | 'landed' | 'card';

function FishTab({ spot, setSpot, burrowHasGrotto, save, commit, flash, getWorld }: {
  spot: SpotId; setSpot: (s: SpotId) => void; burrowHasGrotto: boolean; save: () => FishingSave;
  commit: (n: FishingSave, c?: FishingChange) => boolean; flash: (m: string) => void; getWorld: () => SaveData;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [card, setCard] = useState<CatchResult | null>(null);
  const [wishOpen, setWishOpen] = useState(false);
  const [tour, setTour] = useState<{ endsAt: number; kg: number; n: number } | null>(null);
  const [tourResult, setTourResult] = useState<string | null>(null);
  const tourRef = useRef(tour);
  tourRef.current = tour;
  const fs = save();
  const hasRod = fs.hasRod;
  const G = useRef({
    state: 'idle' as GState, charge: 0, aim: 0, steer: 0, holding: false,
    bob: { x: 0, y: 0, sx: 0, sy: 0, t: 0 }, target: null as Shadow | null, shadows: [] as Shadow[],
    waitT: 0, nibbles: 0, nibbleT: 0, twitch: 0, biteT: 0, perfect: false, golden: false,
    T: 0.45, P: 0, redT: 0, lowT: 0, phaseIdx: 0, styleT: 0, zigDir: 1, jumpT: -1, nextJump: 2, clickT: 0, bonusFlash: 0,
    ripples: [] as Array<{ x: number; y: number; r: number; a: number }>, splash: 0, text: '' as string, textT: 0,
    goldRipple: null as null | { x: number; y: number; until: number }, nextGoldAt: Date.now() + (fishingDebug.enabled ? 12000 : 120000 + Math.random() * 120000),
    ominous: false, landedT: 0, result: null as null | { fish: FishDef; cm: number }, lastBait: '' as string,
  });
  const onCatchRef = useRef<(f: FishDef, perfect: boolean, golden: boolean) => void>(() => {});

  const say = (t: string) => { G.current.text = t; G.current.textT = 2.2; };

  // ---- catching: build result + card ----
  onCatchRef.current = (fish, perfect, golden) => {
    const s = save();
    const ret = isLegendary(fish) ? returningLegend(s, fish.id) : null;
    let cm = rollSize(fish, perfect);
    if (ret) cm = Math.round(ret.cm * 1.2 * 10) / 10;
    const k = currentConditions(spot, s.equippedBait, s.rod, golden);
    const { next, isNew, isRecord } = applyCatch(s, fish, cm, spot, { golden, raining: k.raining });
    if (ret) delete next.legendReturns[fish.id];
    if (perfect) next.perfectHooks += 1;
    const t = tourRef.current;
    if (t && Date.now() < t.endsAt && fish.journal !== false) {
      next.keep.push({ uid: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, id: fish.id, cm, at: Date.now() });
      const kg = weightKg(cm);
      setTour({ ...t, kg: Math.round((t.kg + kg) * 100) / 100, n: t.n + 1 });
      commit(next);
      say(`+${kg} kg ${fish.name}!`);
      G.current.state = 'idle';
      bunnyAudio.playFish('catch');
      return;
    }
    if (fish.special === 'letter' && !next.letter) next.letter = { to: LETTER_RECIPIENTS[Math.floor(Math.random() * LETTER_RECIPIENTS.length)] };
    if (fish.special === 'bottle') {
      const used = new Set(next.maps.map((m) => m.place));
      const site = DIG_SITES.find((d) => !used.has(d.place)) ?? DIG_SITES[0];
      next.maps.push({ id: `map_${Date.now()}`, x: site.x, z: site.z, place: site.place, foundAt: Date.now() });
    }
    commit(next);
    if (fish.special === 'duck') bunnyAudio.playSqueak();
    bunnyAudio.playFish(isLegendary(fish) ? 'legend' : 'catch');
    setCard({ fish, cm, perfect, golden, isNew, isRecord, returned: !!ret });
  };

  const closeCard = (action: 'keep' | 'release' | 'sell') => {
    if (!card) return;
    const s = cloneFishing(save());
    const { fish, cm } = card;
    const friday = new Date().getDay() === 5;
    let change: FishingChange = {};
    if (action === 'keep') {
      s.keep.push({ uid: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, id: fish.id, cm, at: Date.now() });
      if (fish.special === 'wishing') { s.wish.kept += 1; flash('The Wishing Fish sighs dramatically…'); }
    } else if (action === 'sell') {
      change = { carrots: sellPrice(fish, cm, friday) };
    } else {
      if (isLegendary(fish)) { s.legendReturns[fish.id] = { returnAt: Date.now() + LEGEND_RETURN_MS, cm }; flash(`${fish.name} swims off… something tells you it’ll be back.`); }
      if (fish.special === 'frog') { change = { xp: 15 }; flash('🐸 “Thank you, kind bunny!” (+15 XP)'); }
      if (fish.special === 'wishing') { commit(s, change); setCard(null); setWishOpen(true); G.current.state = 'idle'; return; }
    }
    commit(s, change);
    setCard(null);
    G.current.state = 'idle';
  };

  const grantWish = (choice: 'seed' | 'carrots' | 'bobber') => {
    const s = cloneFishing(save());
    s.wish.granted += 1;
    s.wish.lastChoice = choice;
    let change: FishingChange = {};
    if (choice === 'carrots') change = { carrots: 100 };
    if (choice === 'bobber' && !s.bobbers.includes('rainbow')) s.bobbers.push('rainbow');
    if (choice === 'seed') change = { golden: 1 }; // golden carrot seed: granted as a golden carrot to plant/buy with
    commit(s, change);
    setWishOpen(false);
    flash(choice === 'seed' ? '✨ Wish granted: a Golden Carrot (for a golden carrot seed)!' : choice === 'carrots' ? '✨ Wish granted: 100 carrots!' : '✨ Wish granted: Rainbow Bobber!');
  };

  // ---- main loop ----
  useEffect(() => {
    const cv = canvasRef.current!, wrap = wrapRef.current!;
    const g = cv.getContext('2d')!;
    let W = 600, H = 420, raf = 0, last = performance.now(), alive = true;
    const g0 = G.current;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      W = Math.max(300, Math.min(760, wrap.clientWidth));
      H = Math.round(Math.min(540, Math.max(320, W * 0.78)));
      cv.width = W * dpr; cv.height = H * dpr; cv.style.width = `${W}px`; cv.style.height = `${H}px`;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const y0 = () => H * 0.24;
    const tip = () => ({ x: W / 2 + 40, y: H - 98 });
    const cond = (golden = false): Conditions => { const s = save(); return currentConditions(spot, s.equippedBait, s.rod, golden); };
    const sizeScale = (f: FishDef) => { const avg = (f.size[0] + f.size[1]) / 2; return isLegendary(f) ? 1.8 : avg < 15 ? 0.65 : avg < 45 ? 1 : 1.35; };
    const spawnShadow = (golden = false, at?: { x: number; y: number }): Shadow => {
      const fish = rollFish(cond(golden));
      return { x: at?.x ?? 40 + Math.random() * (W - 80), y: at?.y ?? y0() + 40 + Math.random() * (H - y0() - 130), vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 16, fish, golden, flee: 0, scale: sizeScale(fish) };
    };
    const fillShadows = () => {
      const want = cond().fireflyNight ? 5 : 4;
      while (g0.shadows.length < want) g0.shadows.push(spawnShadow());
    };
    g0.shadows = [];
    fillShadows();
    g0.lastBait = save().equippedBait;

    const rod = () => ROD_BY_ID[save().rod];
    const greenZone = () => {
      const w = 0.34 * rod().greenMul * (g0.perfect ? 1.15 : 1) * (isLegendary(g0.target?.fish ?? FISH[0]) ? 0.85 : 1);
      return [0.55 - w / 2, 0.55 + w / 2] as const;
    };

    const press = (px: number | null) => {
      bunnyAudio.unlock?.();
      if (!save().hasRod) return;
      g0.holding = true;
      const s = g0.state;
      if (s === 'idle') { g0.state = 'charging'; g0.charge = 0; if (px !== null) g0.aim = Math.max(-1, Math.min(1, (px - W / 2) / (W * 0.45))); }
      else if (s === 'waiting') { g0.state = 'idle'; g0.target = null; say('Reeled in.'); }
      else if (s === 'nibble') { // too early!
        if (g0.target) { g0.target.flee = 2; g0.target = null; }
        g0.state = 'waiting'; g0.waitT = (4 + Math.random() * 3) * rod().biteMul; say('Too soon! You scared it away.');
      } else if (s === 'bite') {
        g0.perfect = g0.biteT <= 0.2;
        g0.state = 'reel'; g0.T = 0.5; g0.P = 0; g0.redT = 0; g0.lowT = 0; g0.phaseIdx = 0; g0.styleT = 0; g0.jumpT = -1; g0.nextJump = 1.6;
        const sv = save();
        if (sv.equippedBait !== 'none' && (sv.bait[sv.equippedBait] ?? 0) > 0) {
          const n = cloneFishing(sv); n.bait[n.equippedBait] = (n.bait[n.equippedBait] ?? 1) - 1;
          if ((n.bait[n.equippedBait] ?? 0) <= 0) { delete n.bait[n.equippedBait]; n.equippedBait = 'none'; }
          commit(n);
        }
        say(g0.perfect ? 'Perfect!' : 'Hooked!');
        bunnyAudio.playFish(g0.perfect ? 'perfect' : 'hook');
        vib(40);
      } else if (s === 'reel') {
        const style = curStyle();
        if (style === 'leaper' && g0.jumpT >= 0) {
          const p = g0.jumpT / 1.1;
          if (p > 0.38 && p < 0.68) { g0.P = Math.min(0.999, g0.P + 0.09); g0.bonusFlash = 0.6; say('Nice leap!'); bunnyAudio.playFish('perfect'); g0.jumpT = 1.2; }
        }
      }
    };
    const release = () => {
      g0.holding = false;
      if (g0.state === 'charging') {
        const t0 = tip();
        const tx = W / 2 + g0.aim * W * 0.42;
        const ty = H - 120 - g0.charge * (H - 120 - y0() - 30);
        g0.bob = { x: t0.x, y: t0.y, sx: tx, sy: ty, t: 0 };
        g0.state = 'flying';
        bunnyAudio.playFish('whoosh');
      }
    };
    const curStyle = () => {
      const f = g0.target?.fish;
      if (!f) return 'wiggler';
      return f.phases ? f.phases[Math.min(f.phases.length - 1, Math.floor(g0.P * f.phases.length))] : f.style;
    };

    const onDown = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(); downX = e.clientX; press(e.clientX - r.left); };
    let downX = 0;
    const onMove = (e: PointerEvent) => {
      if (!g0.holding) return;
      const r = cv.getBoundingClientRect();
      if (g0.state === 'charging') g0.aim = Math.max(-1, Math.min(1, (e.clientX - r.left - W / 2) / (W * 0.45)));
      if (g0.state === 'reel') { const dx = e.clientX - downX; g0.steer = Math.abs(dx) > 18 ? Math.sign(dx) : 0; }
    };
    const onUp = () => { g0.steer = 0; release(); };
    const keys = new Set<string>();
    const onKey = (e: KeyboardEvent) => {
      const down = e.type === 'keydown';
      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'e') {
        e.preventDefault();
        if (down && !keys.has(key)) { keys.add(key); press(null); }
        if (!down) { keys.delete(key); release(); }
      }
      if (key === 'a' || key === 'arrowleft') { if (down) keys.add('a'); else keys.delete('a'); }
      if (key === 'd' || key === 'arrowright') { if (down) keys.add('d'); else keys.delete('d'); }
      g0.steer = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      if (g0.state === 'charging' && g0.steer) g0.aim = Math.max(-1, Math.min(1, g0.aim + g0.steer * 0.08));
    };
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);

    const loop = (now: number) => {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const s = save();
      const k = currentConditions(spot, s.equippedBait, s.rod);
      if (s.equippedBait !== g0.lastBait) { g0.lastBait = s.equippedBait; g0.shadows = g0.shadows.filter((sh) => sh === g0.target); fillShadows(); }
      update(dt, t, k);
      draw(t, k, s);
      raf = requestAnimationFrame(loop);
    };

    const update = (dt: number, t: number, k: Conditions) => {
      // golden ripples
      const nowMs = Date.now();
      if (!g0.goldRipple && nowMs >= g0.nextGoldAt && spot !== 'grotto') {
        g0.goldRipple = { x: 60 + Math.random() * (W - 120), y: y0() + 50 + Math.random() * (H - y0() - 170), until: nowMs + 20000 };
        bunnyAudio.playFish('sparkle');
      }
      if (g0.goldRipple && nowMs > g0.goldRipple.until) { g0.goldRipple = null; g0.nextGoldAt = nowMs + (fishingDebug.enabled ? 15000 : 120000 + Math.random() * 120000); }
      // shadows wander
      for (const sh of g0.shadows) {
        if (sh === g0.target && (g0.state === 'waiting' || g0.state === 'nibble' || g0.state === 'bite' || g0.state === 'reel')) continue;
        if (sh.flee > 0) { sh.flee -= dt; sh.x += Math.sign(sh.x - W / 2 || 1) * 120 * dt; sh.y -= 40 * dt; continue; }
        sh.vx += (Math.random() - 0.5) * 30 * dt; sh.vy += (Math.random() - 0.5) * 18 * dt;
        sh.vx = Math.max(-30, Math.min(30, sh.vx)); sh.vy = Math.max(-14, Math.min(14, sh.vy));
        sh.x += sh.vx * dt; sh.y += sh.vy * dt;
        if (sh.x < 30 || sh.x > W - 30) sh.vx *= -1;
        if (sh.y < y0() + 30 || sh.y > H - 110) sh.vy *= -1;
        sh.x = Math.max(30, Math.min(W - 30, sh.x)); sh.y = Math.max(y0() + 30, Math.min(H - 110, sh.y));
      }
      g0.shadows = g0.shadows.filter((sh) => !(sh.flee > 0 && (sh.x < -60 || sh.x > W + 60 || sh.flee <= 0.01)) || sh === g0.target);
      if (g0.state !== 'reel') fillShadows();
      for (const r of g0.ripples) { r.r += 40 * dt; r.a -= 0.7 * dt; }
      g0.ripples = g0.ripples.filter((r) => r.a > 0);
      if (g0.textT > 0) g0.textT -= dt;
      if (g0.splash > 0) g0.splash -= dt;
      if (g0.bonusFlash > 0) g0.bonusFlash -= dt;
      if (k.raining && Math.random() < dt * 6) g0.ripples.push({ x: Math.random() * W, y: y0() + Math.random() * (H - y0()), r: 2, a: 0.4 });
      const current = SPOTS[spot].current ?? 0;

      switch (g0.state) {
        case 'charging': g0.charge = Math.min(1, g0.charge + dt / 1.1); break;
        case 'flying': {
          g0.bob.t += dt / 0.5;
          if (g0.bob.t >= 1) {
            g0.bob.x = g0.bob.sx; g0.bob.y = g0.bob.sy; g0.state = 'waiting';
            g0.ripples.push({ x: g0.bob.x, y: g0.bob.y, r: 4, a: 0.9 }, { x: g0.bob.x, y: g0.bob.y, r: 1, a: 0.7 });
            bunnyAudio.playFish('plop');
            g0.golden = false;
            const gr = g0.goldRipple;
            if (gr && Math.hypot(gr.x - g0.bob.x, gr.y - g0.bob.y) < 48) {
              g0.golden = true; g0.goldRipple = null; g0.nextGoldAt = Date.now() + (fishingDebug.enabled ? 15000 : 120000 + Math.random() * 120000);
              const sh = spawnShadow(true, { x: g0.bob.x + 60, y: g0.bob.y + 20 }); g0.shadows.push(sh); g0.target = sh; say('✨ Golden ripple!');
            } else {
              let best: Shadow | null = null, bd = 140;
              for (const sh of g0.shadows) { const d = Math.hypot(sh.x - g0.bob.x, sh.y - g0.bob.y); if (d < bd && sh.flee <= 0) { bd = d; best = sh; } }
              g0.target = best;
            }
            g0.waitT = g0.target ? 0 : (4 + Math.random() * 4) * rod().biteMul;
            g0.ominous = false;
          }
          break;
        }
        case 'waiting': case 'nibble': case 'bite': {
          g0.bob.x = Math.min(W - 20, g0.bob.x + current * dt);
          if (g0.twitch > 0) g0.twitch -= dt;
          if (!g0.target) {
            g0.waitT -= dt;
            if (g0.waitT <= 0) {
              let best: Shadow | null = null, bd = Infinity;
              for (const sh of g0.shadows) { const d = Math.hypot(sh.x - g0.bob.x, sh.y - g0.bob.y); if (d < bd && sh.flee <= 0) { bd = d; best = sh; } }
              g0.target = best;
            }
            break;
          }
          const sh = g0.target;
          if (isLegendary(sh.fish) && !g0.ominous) { g0.ominous = true; bunnyAudio.playFish('ominous'); say('A HUGE shadow approaches…'); }
          if (g0.state === 'waiting') {
            const dx = g0.bob.x - sh.x, dy = g0.bob.y + 10 - sh.y, d = Math.hypot(dx, dy);
            const sp = 42 / Math.max(0.5, rod().biteMul);
            if (d > 10) { sh.x += (dx / d) * sp * dt; sh.y += (dy / d) * sp * dt; sh.vx = dx; }
            else { g0.state = 'nibble'; g0.nibbles = 1 + Math.floor(Math.random() * 3); g0.nibbleT = (0.6 + Math.random() * 0.7) * rod().biteMul; }
          } else if (g0.state === 'nibble') {
            g0.nibbleT -= dt;
            if (g0.nibbleT <= 0) {
              if (g0.nibbles > 0) { g0.nibbles -= 1; g0.twitch = 0.18; bunnyAudio.playFish('plip'); g0.ripples.push({ x: g0.bob.x, y: g0.bob.y, r: 2, a: 0.5 }); g0.nibbleT = (0.6 + Math.random() * 0.8) * rod().biteMul; }
              else { g0.state = 'bite'; g0.biteT = 0; g0.splash = 0.4; bunnyAudio.playFish('bite'); vib(60); g0.ripples.push({ x: g0.bob.x, y: g0.bob.y, r: 6, a: 1 }); }
            }
          } else {
            g0.biteT += dt;
            if (g0.biteT > 0.8) { sh.flee = 2; g0.target = null; g0.state = 'idle'; say('It got away…'); }
          }
          break;
        }
        case 'reel': {
          const f = g0.target!.fish;
          const style = curStyle();
          const idx = f.phases ? Math.min(f.phases.length - 1, Math.floor(g0.P * f.phases.length)) : 0;
          if (idx !== g0.phaseIdx) { g0.phaseIdx = idx; say(['', 'Phase 2: it’s leaping!', 'Final phase: THRASH!'][idx] || 'It changes tactics!'); bunnyAudio.playFish('ominous'); }
          const power = isLegendary(f) ? 1.35 : 1 + f.rarity * 0.06;
          g0.styleT += dt;
          let pull = 0;
          if (style === 'wiggler') pull = (Math.sin(t * 9) * 0.55 + (Math.random() - 0.5) * 0.9) * dt;
          else if (style === 'puller') pull = 0.3 * dt + Math.sin(t * 1.5) * 0.12 * dt;
          else if (style === 'sleeper') pull = Math.sin(t) * 0.05 * dt;
          else if (style === 'leaper') {
            if (g0.jumpT < 0) { g0.nextJump -= dt; if (g0.nextJump <= 0) { g0.jumpT = 0; bunnyAudio.playFish('splash'); } pull = 0.12 * dt; }
            else { g0.jumpT += dt; pull = -0.35 * dt; if (g0.jumpT >= 1.1) { g0.jumpT = -1; g0.nextJump = 1.8 + Math.random() * 1.4; g0.ripples.push({ x: g0.bob.x, y: g0.bob.y, r: 5, a: 0.9 }); } }
          } else if (style === 'zigzagger') {
            if (g0.styleT > 0.9 + Math.random() * 0.8) { g0.styleT = 0; g0.zigDir *= -1; }
            pull = g0.steer === -g0.zigDir ? -0.05 * dt : g0.steer === 0 ? 0.32 * dt : 0.7 * dt;
            g0.bob.x = Math.max(30, Math.min(W - 30, g0.bob.x + g0.zigDir * 70 * dt));
          }
          g0.T += pull * power;
          g0.T += (g0.holding ? 0.5 : -0.55) * dt;
          g0.T = Math.max(0, Math.min(1, g0.T));
          const [lo, hi] = greenZone();
          const rate = (0.2 / (1 + f.rarity * 0.2)) * (g0.perfect ? 1.15 : 1) * (style === 'puller' ? 0.8 : 1) * (style === 'zigzagger' && g0.steer === -g0.zigDir ? 1.25 : 1);
          if (g0.holding) {
            if (g0.T >= lo && g0.T <= hi) g0.P += rate * dt;
            else if (g0.T > hi) g0.P += rate * 0.35 * dt;
          } else g0.P = Math.max(0, g0.P - 0.02 * dt);
          // fish drifts toward the dock as progress fills
          g0.bob.y += ((H - 130) - g0.bob.y) * Math.min(1, dt * g0.P * 0.8);
          g0.clickT -= dt;
          if (g0.holding && g0.clickT <= 0) { bunnyAudio.playFish('click'); g0.clickT = 0.24 - g0.T * 0.17; }
          if (g0.T >= 0.97) g0.redT += dt; else g0.redT = Math.max(0, g0.redT - dt);
          if (g0.T <= 0.1) g0.lowT += dt; else g0.lowT = Math.max(0, g0.lowT - dt * 0.5);
          if (g0.redT > 0.5) { g0.state = 'idle'; g0.target!.flee = 2; g0.target = null; say('Snap! The line broke.'); bunnyAudio.playFish('snap'); vib(80); }
          else if (g0.lowT > 2.2) { g0.state = 'idle'; g0.target!.flee = 2; g0.target = null; say('Too slack… it swam off.'); }
          else if (g0.P >= 1) {
            g0.state = 'landed'; g0.landedT = 0; g0.splash = 0.7;
            g0.result = { fish: f, cm: 0 };
            g0.ripples.push({ x: g0.bob.x, y: g0.bob.y, r: 8, a: 1 });
            bunnyAudio.playFish('splash');
          }
          break;
        }
        case 'landed': {
          g0.landedT += dt;
          if (g0.landedT > 0.8 && g0.result) {
            const f = g0.result.fish;
            g0.shadows = g0.shadows.filter((sh) => sh !== g0.target);
            g0.target = null; g0.result = null;
            g0.state = 'card';
            onCatchRef.current(f, g0.perfect, g0.golden);
          }
          break;
        }
      }
    };

    const draw = (t: number, k: Conditions, s: FishingSave) => {
      const Y0 = y0();
      const night = k.phase === 'night' ? 1 : k.phase === 'dusk' ? 0.55 : k.phase === 'dawn' ? 0.25 : 0;
      const sp = SPOTS[spot];
      // sky / cave
      const sky = g.createLinearGradient(0, 0, 0, Y0);
      if (spot === 'grotto') { sky.addColorStop(0, '#1f1838'); sky.addColorStop(1, '#3a2f5e'); }
      else if (k.phase === 'golden') { sky.addColorStop(0, '#ffb27a'); sky.addColorStop(1, '#ffe0a8'); }
      else if (k.phase === 'dusk') { sky.addColorStop(0, '#7a6aa8'); sky.addColorStop(1, '#f0a8a0'); }
      else if (k.phase === 'night') { sky.addColorStop(0, '#1e2550'); sky.addColorStop(1, '#3d4a80'); }
      else if (k.phase === 'dawn') { sky.addColorStop(0, '#a8b8e8'); sky.addColorStop(1, '#ffd2c0'); }
      else { sky.addColorStop(0, '#9fd3f0'); sky.addColorStop(1, '#e6f6ff'); }
      g.fillStyle = sky; g.fillRect(0, 0, W, Y0 + 2);
      if (k.raining && spot !== 'grotto') { g.fillStyle = 'rgba(120,135,150,0.35)'; g.fillRect(0, 0, W, Y0); }
      // sun / moon
      if (spot !== 'grotto') {
        const isMoon = k.phase === 'night' || k.phase === 'dusk';
        g.fillStyle = isMoon ? '#fff8d8' : k.phase === 'golden' ? '#ffcf6a' : '#fff3b0';
        g.shadowColor = g.fillStyle; g.shadowBlur = 24;
        g.beginPath(); g.arc(W * 0.82, Y0 * 0.4, 16, 0, Math.PI * 2); g.fill();
        g.shadowBlur = 0;
        if (isMoon) { g.fillStyle = 'rgba(255,255,255,0.8)'; for (let i = 0; i < 18; i++) { const sx = (i * 97) % W, sy = (i * 37) % (Y0 * 0.8); g.globalAlpha = 0.4 + 0.4 * Math.sin(t * 2 + i); g.fillRect(sx, sy, 2, 2); } g.globalAlpha = 1; }
      }
      // far bank: soft rounded hills / trees / mushrooms
      const bank = spot === 'grotto' ? '#4a3a6a' : spot === 'falls' ? '#4f7f4a' : '#7fb85a';
      g.fillStyle = bank;
      g.beginPath(); g.moveTo(0, Y0 + 6);
      for (let x = 0; x <= W; x += 40) g.quadraticCurveTo(x + 20, Y0 - 18 - Math.sin(x * 0.03) * 10, x + 40, Y0 + 6);
      g.lineTo(W, Y0 + 12); g.lineTo(0, Y0 + 12); g.fill();
      if (spot === 'falls') {
        g.fillStyle = 'rgba(230,248,255,0.75)';
        g.fillRect(W * 0.12, Y0 - 40, 26, 52);
        for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(W * 0.12 + 4 + i * 6, Y0 - 40 + ((t * 80 + i * 13) % 50), 3, 8); }
      }
      if (spot === 'grotto') for (let i = 0; i < 6; i++) { const mx = 30 + i * (W / 6); g.fillStyle = ['#ff8fd0', '#8ff0e0', '#c8a0ff'][i % 3]; g.shadowColor = g.fillStyle; g.shadowBlur = 14; g.beginPath(); g.ellipse(mx, Y0 - 6, 12, 7, 0, Math.PI, 0); g.fill(); g.shadowBlur = 0; g.fillStyle = '#e8dcc8'; g.fillRect(mx - 2, Y0 - 6, 4, 10); }
      // water
      const water = g.createLinearGradient(0, Y0, 0, H);
      water.addColorStop(0, sp.water[0]); water.addColorStop(1, sp.water[1]);
      g.fillStyle = water; g.fillRect(0, Y0 + 8, W, H - Y0);
      // gentle wave bands
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2;
      for (let i = 0; i < 7; i++) {
        const yy = Y0 + 30 + i * ((H - Y0) / 7);
        g.beginPath();
        for (let x = 0; x <= W; x += 20) g.lineTo(x, yy + Math.sin(x * 0.03 + t * 1.2 + i) * 3 + (spot === 'brook' ? Math.sin(t * 3 + x * 0.05) * 2 : 0));
        g.stroke();
      }
      // shadows (under the surface)
      for (const sh of g0.shadows) {
        if (g0.state === 'reel' && sh === g0.target) continue;
        const L = 34 * sh.scale;
        g.save();
        g.globalAlpha = sh.flee > 0 ? 0.25 : 0.45;
        g.fillStyle = sh.golden ? 'rgba(120,90,20,0.6)' : 'rgba(25,45,70,0.75)';
        g.translate(sh.x, sh.y);
        if ((sh === g0.target ? g0.bob.x - sh.x : sh.vx) < 0) g.scale(-1, 1);
        g.beginPath(); g.ellipse(0, 0, L / 2, L * 0.2, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(-L * 0.45, 0); g.lineTo(-L * 0.7, -L * 0.15 + Math.sin(t * 8) * 2); g.lineTo(-L * 0.7, L * 0.15 + Math.sin(t * 8) * 2); g.fill();
        g.restore();
      }
      // lily pads / rocks
      if (spot === 'pond') for (let i = 0; i < 5; i++) { const lx = ((i * 173) % (W - 60)) + 30, ly = Y0 + 30 + ((i * 89) % (H - Y0 - 160)); g.fillStyle = '#5fae4a'; g.beginPath(); g.arc(lx, ly, 14, 0.3, Math.PI * 2); g.lineTo(lx, ly); g.fill(); if (i % 2 === 0) { g.fillStyle = '#ffb8d0'; g.beginPath(); g.arc(lx + 4, ly - 3, 4, 0, Math.PI * 2); g.fill(); } }
      if (spot === 'brook') for (let i = 0; i < 4; i++) { const rx = ((i * 211) % (W - 40)) + 20, ry = Y0 + 50 + ((i * 113) % (H - Y0 - 170)); g.fillStyle = '#a8a89a'; g.beginPath(); g.ellipse(rx, ry, 18, 8, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.ellipse(rx + 18, ry + 2, 10, 2, 0, 0, Math.PI * 2); g.fill(); }
      // sparkles
      for (let i = 0; i < 22; i++) {
        const sx = (i * 137.5 + t * 6) % W, sy = Y0 + 16 + ((i * 61) % (H - Y0 - 30));
        const a = Math.max(0, Math.sin(t * 2.4 + i * 1.7));
        g.fillStyle = `rgba(255,255,255,${a * 0.75})`;
        g.beginPath(); g.moveTo(sx, sy - 3); g.lineTo(sx + 1, sy); g.lineTo(sx, sy + 3); g.lineTo(sx - 1, sy); g.fill();
        g.fillRect(sx - 3, sy - 0.5, 6, 1);
      }
      // golden ripple
      if (g0.goldRipple) {
        const gr = g0.goldRipple;
        for (let i = 0; i < 3; i++) { const r = 14 + ((t * 26 + i * 14) % 42); g.strokeStyle = `rgba(255,214,90,${1 - r / 56})`; g.lineWidth = 3; g.beginPath(); g.ellipse(gr.x, gr.y, r, r * 0.45, 0, 0, Math.PI * 2); g.stroke(); }
        for (let i = 0; i < 5; i++) { const a = t * 2 + i * 1.3; g.fillStyle = 'rgba(255,240,170,0.9)'; g.fillRect(gr.x + Math.cos(a) * 26, gr.y + Math.sin(a) * 10, 2.5, 2.5); }
      }
      // ripples
      for (const r of g0.ripples) { g.strokeStyle = `rgba(255,255,255,${r.a})`; g.lineWidth = 2; g.beginPath(); g.ellipse(r.x, r.y, r.r, r.r * 0.4, 0, 0, Math.PI * 2); g.stroke(); }
      // rain
      if (k.raining) { g.strokeStyle = 'rgba(220,235,255,0.55)'; g.lineWidth = 1.2; for (let i = 0; i < 60; i++) { const rx = (i * 53 + t * 140) % W, ry = (i * 97 + t * 420) % H; g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx - 3, ry + 10); g.stroke(); } }
      // night overlay + fireflies
      if (night > 0 && spot !== 'grotto') { g.fillStyle = `rgba(20,25,70,${night * 0.32})`; g.fillRect(0, 0, W, H); }
      if (k.fireflyNight && spot === 'pond') for (let i = 0; i < 26; i++) { const fx = (i * 71 + Math.sin(t * 0.7 + i) * 30 + W) % W, fy = Y0 - 10 + ((i * 43) % (H * 0.5)) + Math.sin(t * 1.3 + i) * 8; g.fillStyle = `rgba(255,240,120,${0.5 + 0.5 * Math.sin(t * 3 + i)})`; g.shadowColor = '#fff27a'; g.shadowBlur = 10; g.beginPath(); g.arc(fx, fy, 2.2, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0; }
      // dock / rock at the bottom
      if (spot === 'pond') { for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#b07e4c' : '#9a6a3c'; g.beginPath(); g.roundRect(W / 2 - 90 + i * 36, H - 60, 34, 70, 8); g.fill(); } }
      else { g.fillStyle = spot === 'grotto' ? '#5a4a7a' : '#9a9a8e'; g.beginPath(); g.ellipse(W / 2, H - 20, 120, 46, 0, Math.PI, 0); g.fill(); if (spot === 'falls') { g.fillStyle = '#6f9a4a'; g.beginPath(); g.ellipse(W / 2 - 40, H - 58, 50, 12, 0, Math.PI, 0); g.fill(); } }
      // bunny
      drawBunny(g, W / 2 - 4, H - 62, t, s, g0.state, g0.charge);
      // line + bobber
      const tp = tip();
      const flying = g0.state === 'flying';
      const showBob = flying || ['waiting', 'nibble', 'bite', 'reel', 'landed'].includes(g0.state);
      if (g0.state === 'charging') {
        const tx = W / 2 + g0.aim * W * 0.42, ty = H - 120 - g0.charge * (H - 120 - Y0 - 30);
        g.setLineDash([4, 8]); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(tp.x, tp.y); g.quadraticCurveTo((tp.x + tx) / 2, Math.min(tp.y, ty) - 60 - g0.charge * 60, tx, ty); g.stroke(); g.setLineDash([]);
        g.strokeStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(tx, ty, 12, 5, 0, 0, Math.PI * 2); g.stroke();
      }
      if (showBob) {
        let bx = g0.bob.x, by = g0.bob.y;
        if (flying) { const u = g0.bob.t; bx = tp.x + (g0.bob.sx - tp.x) * u; by = tp.y + (g0.bob.sy - tp.y) * u - Math.sin(u * Math.PI) * 90; }
        if (g0.state === 'nibble' && g0.twitch > 0) by += Math.sin(g0.twitch * 60) * 3;
        if (g0.state === 'bite') by += 6;
        g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(tp.x, tp.y); g.quadraticCurveTo((tp.x + bx) / 2, Math.max(tp.y, by) + (g0.state === 'reel' ? -10 : 20), bx, by); g.stroke();
        if (g0.state === 'reel' || g0.state === 'landed') {
          const f = g0.target?.fish ?? g0.result?.fish;
          const jp = g0.jumpT >= 0 ? g0.jumpT / 1.1 : -1;
          if (f && (jp >= 0 || g0.state === 'landed')) {
            const lift = g0.state === 'landed' ? Math.sin(Math.min(1, g0.landedT / 0.8) * Math.PI) * 80 : Math.sin(jp * Math.PI) * 60;
            drawFish(g, f, bx, by - lift, Math.min(110, 46 * sizeScale(f)), { t, flip: g0.zigDir < 0 });
          } else {
            g.fillStyle = 'rgba(25,45,70,0.5)'; g.beginPath(); g.ellipse(bx, by + 8, 22, 7, 0, 0, Math.PI * 2); g.fill();
          }
          g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(bx, by, 16 + Math.sin(t * 20) * 2, 5, 0, 0, Math.PI * 2); g.fill();
        } else drawBobber(g, bx, by, s.bobber, t);
        if (g0.state === 'bite') { g.fillStyle = '#ff5a4a'; g.font = '900 28px system-ui'; g.textAlign = 'center'; g.fillText('!', bx, by - 22); }
        if (g0.splash > 0) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI; g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(bx + Math.cos(a) * (22 - g0.splash * 20), by - Math.sin(a) * (30 - g0.splash * 30), 3, 0, Math.PI * 2); g.fill(); }
      }
      // reel HUD
      if (g0.state === 'reel') {
        const cx = W - 70, cy = H - 70, R = 52;
        const [lo, hi] = greenZone();
        const ang = (v: number) => Math.PI * (1 - v);
        g.lineCap = 'round';
        g.lineWidth = 14; g.strokeStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(cx, cy, R, Math.PI, 0); g.stroke();
        g.strokeStyle = '#ffd36a'; g.beginPath(); g.arc(cx, cy, R, ang(0.12), ang(0)); g.stroke();
        g.strokeStyle = '#7fd06a'; g.beginPath(); g.arc(cx, cy, R, Math.PI + Math.PI * lo, Math.PI + Math.PI * hi); g.stroke();
        g.strokeStyle = '#ff6a5a'; g.beginPath(); g.arc(cx, cy, R, Math.PI + Math.PI * 0.9, 0); g.stroke();
        const a = Math.PI + Math.PI * g0.T;
        g.fillStyle = '#5a3a22'; g.beginPath(); g.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, 9, 0, Math.PI * 2); g.fill();
        g.lineCap = 'butt';
        // progress ring around the fish
        g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(g0.bob.x, g0.bob.y, 30, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = g0.bonusFlash > 0 ? '#ffd36a' : '#7fd06a'; g.beginPath(); g.arc(g0.bob.x, g0.bob.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * g0.P); g.stroke();
        const style = curStyle();
        g.fillStyle = '#fff'; g.font = '800 13px system-ui'; g.textAlign = 'center';
        g.fillText(style === 'zigzagger' ? `Steer ${g0.zigDir > 0 ? '◀ A' : 'D ▶'}` : style === 'leaper' ? 'Tap at the top of each jump!' : 'Hold to reel · keep it green', cx - 10, cy + 26);
        if (style === 'zigzagger') { g.font = '900 30px system-ui'; g.fillText(g0.zigDir > 0 ? '◀' : '▶', g0.bob.x - g0.zigDir * 48, g0.bob.y + 10); }
      }
      // prompts / text
      g.textAlign = 'center';
      const prompt = !s.hasRod ? 'Visit Oliver’s stall for a free Twig Rod!' : g0.state === 'idle' ? 'Hold to aim & charge, release to cast' : g0.state === 'waiting' ? 'Wait for a bite… (tap to reel in)' : g0.state === 'nibble' ? 'Nibble… not yet!' : g0.state === 'bite' ? 'TAP NOW!' : '';
      if (prompt) { g.font = '800 15px system-ui'; g.fillStyle = 'rgba(60,40,20,0.55)'; const w = g.measureText(prompt).width + 24; g.beginPath(); g.roundRect(W / 2 - w / 2, Y0 + 14, w, 28, 14); g.fill(); g.fillStyle = '#fff'; g.fillText(prompt, W / 2, Y0 + 33); }
      if (g0.textT > 0 && g0.text) { g.globalAlpha = Math.min(1, g0.textT); g.font = '900 26px system-ui'; g.lineWidth = 6; g.strokeStyle = 'rgba(90,58,34,0.6)'; g.strokeText(g0.text, W / 2, Y0 + 78); g.fillStyle = g0.text.startsWith('Perfect') ? '#ffd36a' : '#fff'; g.fillText(g0.text, W / 2, Y0 + 78); g.globalAlpha = 1; }
      const tr = tourRef.current;
      if (tr) { const left = Math.max(0, Math.ceil((tr.endsAt - Date.now()) / 1000)); g.font = '900 16px system-ui'; g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(`🏆 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · ${tr.kg.toFixed(2)} kg (${tr.n})`, 12, 22); }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false; cancelAnimationFrame(raf); ro.disconnect();
      cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spot]);

  // tournament end
  useEffect(() => {
    if (!tour) return;
    const left = tour.endsAt - Date.now();
    const id = window.setTimeout(() => {
      const kg = tourRef.current?.kg ?? 0;
      const medal = tournamentMedal(kg);
      const s = cloneFishing(save());
      const best = kg > s.tournamentBest;
      if (best) s.tournamentBest = kg;
      commit(s, medal ? { carrots: MEDAL_CARROTS[medal], furnitureIds: [`trophy_cup_${medal}`], xp: 60 } : {});
      setTourResult(`${medal ? { gold: '🥇 Gold', silver: '🥈 Silver', bronze: '🥉 Bronze' }[medal] : 'No medal this time'} · ${kg.toFixed(2)} kg${best ? ' · NEW PERSONAL BEST!' : ''}${medal ? ` · +${MEDAL_CARROTS[medal]} carrots & a trophy cup for your burrow` : ''}`);
      setTour(null);
      bunnyAudio.playFish('fanfare');
    }, Math.max(0, left));
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour?.endsAt]);

  const spotsAvail: SpotId[] = ['pond', 'brook', 'falls', ...(burrowHasGrotto ? (['grotto'] as SpotId[]) : [])];
  const bait = fs.equippedBait;
  const baitLeft = bait !== 'none' ? fs.bait[bait] ?? 0 : 0;
  const friday = new Date().getDay() === 5;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <select className="rounded-xl bg-white px-2 py-1 text-sm font-bold text-[#5a3a22]" value={spot} onChange={(e) => setSpot(e.target.value as SpotId)} aria-label="Fishing spot">
          {spotsAvail.map((s) => <option key={s} value={s}>{SPOTS[s].name}</option>)}
        </select>
        <select className="rounded-xl bg-white px-2 py-1 text-sm font-bold text-[#5a3a22]" value={bait} aria-label="Bait"
          onChange={(e) => { const n = cloneFishing(save()); n.equippedBait = e.target.value as BaitId; commit(n); }}>
          <option value="none">No bait</option>
          {BAITS.filter((b) => (fs.bait[b.id] ?? 0) > 0).map((b) => <option key={b.id} value={b.id}>{b.name} ×{fs.bait[b.id]}</option>)}
        </select>
        <span className="text-xs font-bold text-[#7a5a3a]">{ROD_BY_ID[fs.rod].name}{fs.rodSkin && fs.rod === 'willow' ? ' (Seafoam)' : ''}{bait !== 'none' ? ` · ${baitLeft} bait` : ''}</span>
        {spot === 'pond' && hasRod && !tour && <button className={btnSoft} onClick={() => { setTourResult(null); setTour({ endsAt: Date.now() + 180000, kg: 0, n: 0 }); }}>🏆 Tournament: 3 min</button>}
      </div>
      {spot === 'brook' && <div className="text-xs font-bold text-[#4a7a9a]">The current drags your bobber downstream.</div>}
      <div ref={wrapRef} className="relative w-full overflow-hidden rounded-3xl shadow-inner" style={{ touchAction: 'none' }}>
        <canvas ref={canvasRef} className="block select-none" />
        {card && <CatchCard r={card} friday={friday} onAction={closeCard} />}
        {wishOpen && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30 p-4">
            <div className="w-full max-w-sm rounded-3xl bg-[#f3f6fa] p-4 text-center shadow-xl">
              <div className="text-lg font-black text-[#3a4a5a]">✨ “Thank you! Make a wish!”</div>
              <div className="mt-3 grid gap-2">
                <button className={btnMain} onClick={() => grantWish('seed')}>Golden carrot seed</button>
                <button className={btnMain} onClick={() => grantWish('carrots')}>100 carrots</button>
                <button className={btnMain} onClick={() => grantWish('bobber')}>Rare rainbow bobber</button>
              </div>
            </div>
          </div>
        )}
        {tourResult && <button className="absolute left-1/2 top-3 -translate-x-1/2 rounded-2xl bg-white/95 px-4 py-2 text-sm font-black text-[#5a3a22] shadow" onClick={() => setTourResult(null)}>{tourResult} ✕</button>}
      </div>
      <div className="text-xs text-[#7a5a3a]">Touch: hold & release to cast, tap to hook, hold to reel, swipe to steer. Keys: Space/E cast · hook · reel, A/D steer. Tournament best: {fs.tournamentBest.toFixed(2)} kg</div>
      {fs.letter && <div className="rounded-2xl bg-white/70 px-3 py-2 text-xs font-bold text-[#5a3a22]">✉️ Soggy letter for <b>{fs.letter.to[0].toUpperCase() + fs.letter.to.slice(1)}</b>: talk to them to deliver it.</div>}
      {fs.maps.length > 0 && <div className="rounded-2xl bg-[#f4ecd6] px-3 py-2 text-xs font-bold text-[#5a3a22]">🗺️ Treasure map{fs.maps.length > 1 ? 's' : ''}: X marks a spot {fs.maps.map((m) => m.place).join('; ')}. Walk there and press the action button to dig.</div>}
      {fishingDebug.enabled && <DebugBar flash={flash} getWorld={getWorld} />}
    </div>
  );
}

function DebugBar({ flash }: { flash: (m: string) => void; getWorld: () => SaveData }) {
  const [, f] = useState(0);
  return (
    <div className="flex flex-wrap gap-1 rounded-2xl bg-[#e8eef8] p-2 text-xs">
      <b className="self-center text-[#3a4a5a]">Debug ×{getTimeScale()}</b>
      {[1, 30, 120].map((n) => <button key={n} className={btnSoft} onClick={() => { setTimeScale(n); f((x) => x + 1); }}>×{n}</button>)}
      <button className={btnSoft} onClick={() => { skipHours(3); flash(`Skipped to ${fmtHour(gameHour())}`); }}>+3h</button>
      <button className={btnSoft} onClick={() => { setForcedRain(true); flash('Rain on'); }}>Rain on</button>
      <button className={btnSoft} onClick={() => { setForcedRain(false); flash('Rain off'); }}>Rain off</button>
      <button className={btnSoft} onClick={() => { setForcedRain(null); flash('Weather natural'); }}>Natural</button>
    </div>
  );
}

function CatchCard({ r, friday, onAction }: { r: CatchResult; friday: boolean; onAction: (a: 'keep' | 'release' | 'sell') => void }) {
  const f = r.fish;
  const joke = f.rarity === 0;
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/25 p-3">
      <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-white to-[#fff3dc] p-4 text-center shadow-2xl">
        {r.returned && <div className="mb-1 text-sm font-black text-[#b0503a]">{f.name} is back… and bigger!</div>}
        <div className="flex justify-center gap-2">
          {r.isNew && <span className="rounded-full bg-[#ff9a3c] px-2 py-0.5 text-xs font-black text-white">NEW!</span>}
          {r.isRecord && <span className="rounded-full bg-[#5fae4a] px-2 py-0.5 text-xs font-black text-white">RECORD!</span>}
          {r.perfect && <span className="rounded-full bg-[#ffd36a] px-2 py-0.5 text-xs font-black text-[#5a3a22]">Perfect Hook</span>}
          {r.golden && <span className="rounded-full bg-[#f1c75a] px-2 py-0.5 text-xs font-black text-[#5a3a22]">Golden Ripple</span>}
        </div>
        <div className="my-2 flex justify-center"><FishImg f={f} w={220} h={130} pink={1} /></div>
        <div className="text-xl font-black text-[#5a3a22]">{f.name}</div>
        <div className="text-sm font-bold text-[#7a5a3a]">{joke ? 'Joke catch' : `${r.cm} cm · ${weightKg(r.cm)} kg · `}<span className="text-[#e8a020]">{joke ? '' : stars(f.rarity)}</span></div>
        <div className="mt-1 text-sm italic text-[#7a5a3a]">{f.flavor}</div>
        {f.special === 'wishing' && <div className="mt-1 text-sm font-bold text-[#4a6a8a]">Release it and it will grant a wish!</div>}
        {f.special === 'bottle' && <div className="mt-1 text-sm font-bold text-[#4a6a8a]">A treasure map! Find the X out in the world and dig.</div>}
        {f.special === 'letter' && <div className="mt-1 text-sm font-bold text-[#4a6a8a]">It’s addressed to a villager. Deliver it!</div>}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button className={btnSoft} onClick={() => onAction('keep')}>Keep</button>
          <button className={btnSoft} onClick={() => onAction('release')}>Release</button>
          <button className={btnMain} onClick={() => onAction('sell')}>Sell {sellPrice(f, r.cm, friday)}🥕</button>
        </div>
      </div>
    </div>
  );
}

function drawBobber(g: CanvasRenderingContext2D, x: number, y: number, id: string, t: number) {
  const b = BOBBERS.find((v) => v.id === id) ?? BOBBERS[0];
  const bob = Math.sin(t * 3) * 1.5;
  g.save(); g.translate(x, y + bob);
  g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(0, 4, 11, 3.5, 0, 0, Math.PI * 2); g.fill();
  if (id === 'star' || id === 'heart') {
    g.fillStyle = b.colors[0];
    g.beginPath();
    if (id === 'star') for (let i = 0; i < 10; i++) { const r = i % 2 ? 4 : 9, a = -Math.PI / 2 + (i * Math.PI) / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r - 2); }
    else { g.moveTo(0, 5); g.bezierCurveTo(-11, -3, -5, -11, 0, -5); g.bezierCurveTo(5, -11, 11, -3, 0, 5); }
    g.fill();
  } else {
    g.fillStyle = b.colors[1]; g.beginPath(); g.arc(0, 0, 8, 0, Math.PI); g.fill();
    g.fillStyle = b.colors[0]; g.beginPath(); g.arc(0, 0, 8, Math.PI, 0); g.fill();
    if (id === 'mushroom') { g.fillStyle = '#fff'; g.beginPath(); g.arc(-3, -4, 1.6, 0, 7); g.arc(3, -3, 1.4, 0, 7); g.fill(); }
    if (id === 'duck') { g.fillStyle = '#ff9a3c'; g.fillRect(6, -3, 5, 2.5); g.fillStyle = '#222'; g.fillRect(2, -5, 2, 2); }
    if (id === 'carrot') { g.fillStyle = '#5fae4a'; g.beginPath(); g.ellipse(0, -10, 2, 4, 0, 0, 7); g.fill(); }
  }
  g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(-3, -4, 2, 0, Math.PI * 2); g.fill();
  g.restore();
}

function drawBunny(g: CanvasRenderingContext2D, x: number, y: number, t: number, s: FishingSave, state: GState, charge: number) {
  g.save(); g.translate(x, y);
  const lean = state === 'charging' ? -0.15 - charge * 0.15 : state === 'reel' ? Math.sin(t * 10) * 0.05 - 0.1 : 0;
  g.rotate(lean);
  g.fillStyle = 'rgba(40,30,20,0.18)'; g.beginPath(); g.ellipse(0, 26, 30, 8, 0, 0, Math.PI * 2); g.fill();
  // body
  g.fillStyle = '#fbf6ef';
  g.beginPath(); g.ellipse(0, 6, 24, 22, 0, 0, Math.PI * 2); g.fill();
  if (s.titles.includes('vest')) { g.fillStyle = '#6f8a4a'; g.beginPath(); g.ellipse(0, 8, 22, 18, 0, 0.2, Math.PI - 0.2); g.fill(); g.fillStyle = '#e8c46a'; g.fillRect(-12, 6, 6, 5); g.fillRect(6, 6, 6, 5); }
  // ears
  for (const sx of [-1, 1]) {
    g.save(); g.translate(sx * 8, -26); g.rotate(sx * 0.15 + Math.sin(t * 2 + sx) * 0.05);
    g.fillStyle = '#fbf6ef'; g.beginPath(); g.ellipse(0, -14, 6, 16, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffc6d2'; g.beginPath(); g.ellipse(0, -13, 3, 11, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  // head
  g.fillStyle = '#fbf6ef'; g.beginPath(); g.arc(0, -16, 17, 0, Math.PI * 2); g.fill();
  if (s.milestones.includes(5)) { g.fillStyle = '#e8c46a'; g.beginPath(); g.ellipse(0, -30, 20, 5, 0, 0, Math.PI * 2); g.fill(); g.beginPath(); g.roundRect(-10, -42, 20, 12, 6); g.fill(); g.fillStyle = '#5a9ad0'; g.fillRect(-10, -34, 20, 3); }
  g.fillStyle = '#ffb3c2'; g.beginPath(); g.ellipse(-9, -11, 4, 2.5, 0, 0, 7); g.ellipse(9, -11, 4, 2.5, 0, 0, 7); g.fill();
  g.fillStyle = '#3a2a2a'; g.beginPath(); g.arc(-5, -16, 2.2, 0, 7); g.arc(5, -16, 2.2, 0, 7); g.fill();
  g.fillStyle = '#ff9aac'; g.beginPath(); g.ellipse(0, -11, 2.2, 1.6, 0, 0, 7); g.fill();
  // rod
  const rodCol = s.rod === 'golden' ? '#f1c75a' : s.rod === 'bamboo' ? '#c9b26a' : s.rod === 'willow' ? (s.rodSkin === 'seafoam' ? '#7fd8c0' : '#a8845a') : '#8a5f34';
  g.strokeStyle = rodCol; g.lineWidth = 3.5; g.lineCap = 'round';
  const bend = state === 'reel' ? 10 : 0;
  g.beginPath(); g.moveTo(12, 2); g.quadraticCurveTo(30, -20 + bend, 44, -36 + bend * 1.5); g.stroke();
  g.fillStyle = '#fbf6ef'; g.beginPath(); g.arc(14, 2, 6, 0, 7); g.fill();
  g.restore();
}

// =====================================================================================
// Journal
// =====================================================================================
function JournalTab({ fs }: { fs: FishingSave }) {
  const [sel, setSel] = useState<FishDef | null>(null);
  const n = speciesCaught(fs);
  const icons = (f: FishDef) => [
    f.time ? f.time.map((p) => PHASE_ICON[p]).join('') : '🕐 any',
    f.weather ? (f.weather === 'rain' ? '🌧️' : '💧 after rain') : '',
    f.seasons ? f.seasons.map((s) => ({ winter: '❄️', spring: '🌸', summer: '🌻', autumn: '🍂' }[s])).join('') : '',
    f.bait ? `🪱 ${BAITS.find((b) => b.id === f.bait)?.name}` : '',
    `📍 ${f.spots.map((s) => SPOTS[s].name.split(' ').pop()).join(', ')}`,
  ].filter(Boolean).join('  ');
  return (
    <div className="flex flex-col gap-3">
      <div className="text-sm font-black text-[#5a3a22]">{n} / {JOURNAL_FISH.length} species</div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {JOURNAL_FISH.map((f) => {
          const rec = fs.records[f.id];
          return (
            <button key={f.id} onClick={() => setSel(f)} className={`flex flex-col items-center rounded-2xl p-2 text-center ${rec ? 'bg-white' : 'bg-white/50'} ${sel?.id === f.id ? 'ring-2 ring-[#ff9a3c]' : ''}`}>
              <FishImg f={f} w={84} h={52} silhouette={!rec} pink={1} />
              <div className="text-[11px] font-black text-[#5a3a22]">{rec ? f.name : '???'}</div>
              <div className="text-[10px] text-[#e8a020]">{rec ? stars(f.rarity) : ''}</div>
              {!rec && <div className="text-[10px] leading-tight text-[#7a5a3a]">{f.hint}</div>}
            </button>
          );
        })}
      </div>
      {sel && (
        <div className="rounded-2xl bg-white p-3 text-sm text-[#5a3a22]">
          <div className="font-black">{fs.records[sel.id] ? sel.name : '???'}</div>
          {fs.records[sel.id] ? (
            <div>Best {fs.records[sel.id].best} cm · caught {fs.records[sel.id].count}× · spots: {fs.records[sel.id].spots.map((s) => SPOTS[s].name).join(', ')}{isLegendary(sel) && fs.legendReturns[sel.id] ? ' · released (it will be back)' : ''}</div>
          ) : <div className="italic">{sel.hint}</div>}
          <div className="mt-1 text-xs">{icons(sel)}</div>
        </div>
      )}
      <div className="rounded-2xl bg-white/70 p-3 text-xs text-[#5a3a22]">
        <div className="font-black">❄️ Pebble Peak ice fishing: coming soon</div>
        Frost Fish (December) and Snow Char will arrive with Pebble Peak.
      </div>
      <div className="rounded-2xl bg-white/80 p-3">
        <div className="text-sm font-black text-[#5a3a22]">Quests</div>
        {QUESTS.map((q) => <div key={q.id} className="text-sm text-[#5a3a22]">{fs.quests.includes(q.id) ? '✅' : '⬜'} {q.title} <span className="text-xs text-[#7a5a3a]">(+{q.reward.carrots}🥕)</span></div>)}
        <div className="mt-2 text-sm font-black text-[#5a3a22]">Milestones</div>
        {MILESTONES.map((m) => <div key={m.at} className="text-sm text-[#5a3a22]">{fs.milestones.includes(m.at) ? '🏅' : '⬜'} {m.at} species: {m.reward}</div>)}
        {fs.titles.includes('Pond Legend') && <div className="mt-2 font-black text-[#c08a1a]">Title: Pond Legend</div>}
      </div>
    </div>
  );
}

// =====================================================================================
// Oliver's tackle shop
// =====================================================================================
function ShopTab({ fs, world, commit, flash, friday }: { fs: FishingSave; world: SaveData; commit: (n: FishingSave, c?: FishingChange) => boolean; flash: (m: string) => void; friday: boolean }) {
  const buy = (fn: (n: FishingSave) => void, change: FishingChange, ok: string) => {
    const n = cloneFishing(fs);
    fn(n);
    if (commit(n, change)) flash(ok); else flash('Not enough to pay for that.');
  };
  const sellAll = () => {
    const total = fs.keep.reduce((s, k) => s + sellPrice(FISH_BY_ID[k.id], k.cm, friday), 0);
    if (!total) return;
    buy((n) => { n.keep = []; }, { carrots: total }, `Sold everything for ${total} carrots!`);
  };
  const resources = { carrots: world.carrots, berries: world.berries, clovers: world.clovers };
  return (
    <div className="flex flex-col gap-3 text-[#5a3a22]">
      <div className="text-xs font-bold">You have 🥕 {world.carrots} · 🌟 {world.goldenCarrots} · 🫐 {world.berries} · 🍀 {world.clovers}</div>
      {!fs.hasRod && <button className={btnMain} onClick={() => buy((n) => { n.hasRod = true; n.rods = ['twig']; n.rod = 'twig'; }, {}, 'Oliver hands you a Twig Rod!')}>Take Oliver’s free Twig Rod</button>}
      <section className="rounded-2xl bg-white/80 p-3">
        <div className="font-black">Rods</div>
        {RODS.map((r) => {
          const owned = fs.rods.includes(r.id);
          return (
            <div key={r.id} className="flex items-center justify-between gap-2 py-1 text-sm">
              <div><b>{r.name}</b> <span className="text-xs">{r.perk}</span></div>
              {owned ? <button className={fs.rod === r.id ? btnMain : btnSoft} onClick={() => buy((n) => { n.rod = r.id; }, {}, `${r.name} equipped`)}>{fs.rod === r.id ? 'Equipped' : 'Equip'}</button>
                : <button className={btnSoft} disabled={!fs.hasRod && r.id !== 'twig'} onClick={() => buy((n) => { n.rods.push(r.id); n.rod = r.id; n.hasRod = true; }, r.currency === 'golden' ? { golden: -r.price } : { carrots: -r.price }, `Bought the ${r.name}!`)}>{r.price ? `${r.price}${r.currency === 'golden' ? '🌟' : '🥕'}` : 'Free'}</button>}
            </div>
          );
        })}
      </section>
      <section className="rounded-2xl bg-white/80 p-3">
        <div className="font-black">Bait <span className="text-xs font-bold">({Object.keys(fs.bait).length}/{baitSlots(fs)} slots)</span></div>
        {BAITS.map((b) => {
          const res = Object.keys(b.cost)[0] as keyof typeof resources | undefined;
          return (
            <div key={b.id} className="flex items-center justify-between gap-2 py-1 text-sm">
              <div><b>{b.name}</b> ×{fs.bait[b.id] ?? 0} <span className="text-xs">{b.from}</span></div>
              {res ? <button className={btnSoft} disabled={resources[res] < 1 || !canCarryBait(fs, b.id)} onClick={() => buy((n) => { n.bait[b.id] = (n.bait[b.id] ?? 0) + b.makes; }, { [res]: -1 }, `Made ${b.makes} ${b.name}`)}>Make</button> : <span className="text-xs">🌙 Woods at night</span>}
            </div>
          );
        })}
        {fs.tackleLevel < TACKLE_LEVELS.length - 1 && (
          <button className={`${btnSoft} mt-1`} onClick={() => buy((n) => { n.tackleLevel += 1; }, { carrots: -TACKLE_LEVELS[fs.tackleLevel + 1].price }, 'Tackle box upgraded!')}>Upgrade tackle box → {TACKLE_LEVELS[fs.tackleLevel + 1].slots} bait slots ({TACKLE_LEVELS[fs.tackleLevel + 1].price}🥕)</button>
        )}
      </section>
      <section className="rounded-2xl bg-white/80 p-3">
        <div className="font-black">Bobbers</div>
        <div className="flex flex-wrap gap-2 pt-1">
          {BOBBERS.filter((b) => !b.reward || fs.bobbers.includes(b.id)).map((b) => {
            const owned = fs.bobbers.includes(b.id);
            return (
              <button key={b.id} className={fs.bobber === b.id ? btnMain : btnSoft} onClick={() => owned ? buy((n) => { n.bobber = b.id; }, {}, `${b.name} bobber on!`) : buy((n) => { n.bobbers.push(b.id); n.bobber = b.id; }, { carrots: -b.price }, `Bought the ${b.name} bobber!`)}>
                <span style={{ color: b.colors[0] }}>●</span> {b.name}{owned ? '' : ` ${b.price}🥕`}
              </button>
            );
          })}
        </div>
      </section>
      <section className="rounded-2xl bg-white/80 p-3">
        <div className="flex items-center justify-between"><div className="font-black">Sell fish {friday && <span className="text-xs">(Fish Fry Friday: 2×!)</span>}</div>{fs.keep.length > 0 && <button className={btnMain} onClick={sellAll}>Sell all</button>}</div>
        {fs.keep.length === 0 && <div className="text-sm">Your fish basket is empty.</div>}
        <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
          {fs.keep.map((k) => {
            const f = FISH_BY_ID[k.id];
            const p = sellPrice(f, k.cm, friday);
            return (
              <div key={k.uid} className="flex flex-col items-center rounded-xl bg-[#fff8ec] p-1 text-xs">
                <FishImg f={f} w={70} h={40} pink={1} />
                <b>{f.name}</b>{f.rarity ? `${k.cm} cm` : ''}
                <button className={btnSoft} onClick={() => buy((n) => { n.keep = n.keep.filter((x) => x.uid !== k.uid); }, { carrots: p }, `Sold for ${p} carrots`)}>Sell {p}🥕</button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// =====================================================================================
// Aquarium + trophies (Digby digs the room; tanks are real burrow furniture)
// =====================================================================================
function AquariumTab({ fs, world, commit, flash }: { fs: FishingSave; world: SaveData; commit: (n: FishingSave, c?: FishingChange) => boolean; flash: (m: string) => void }) {
  const [sel, setSel] = useState<string | null>(fs.tanks[0]?.id ?? null);
  const caught = JOURNAL_FISH.filter((f) => fs.records[f.id]);
  const act = (fn: (n: FishingSave) => void, change: FishingChange, ok: string) => { const n = cloneFishing(fs); fn(n); if (commit(n, change)) flash(ok); else flash('Not enough carrots.'); };
  if (!fs.aquariumRoom) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-white/80 p-5 text-center text-[#5a3a22]">
        <div className="text-5xl">🦫🐠</div>
        <div className="font-black">Digby the Mole: “I can dig you an Aquarium Room, deep and cool. 800 carrots!”</div>
        <div className="text-sm">Tanks you buy become burrow furniture you can place, and your aquarium boosts your home rating.</div>
        <button className={btnMain} disabled={world.carrots < AQUARIUM_ROOM_PRICE} onClick={() => act((n) => { n.aquariumRoom = true; }, { carrots: -AQUARIUM_ROOM_PRICE, xp: 80 }, 'Digby dug your Aquarium Room!')}>Dig it! ({AQUARIUM_ROOM_PRICE}🥕)</button>
      </div>
    );
  }
  const tank = fs.tanks.find((t) => t.id === sel) ?? null;
  return (
    <div className="flex flex-col gap-3 text-[#5a3a22]">
      <TankView tanks={fs.tanks} />
      <div className="flex flex-wrap gap-2">
        {(Object.keys(TANK_DEFS) as Array<keyof typeof TANK_DEFS>).map((size) => (
          <button key={size} className={btnSoft} onClick={() => act((n) => { const id = `tank_${Date.now()}`; n.tanks.push({ id, size, fish: [] }); setSel(id); }, { carrots: -TANK_DEFS[size].price, furnitureIds: [TANK_DEFS[size].furniture] }, `New ${TANK_DEFS[size].name}! (Also in your burrow storage.)`)}>
            + {TANK_DEFS[size].name} ({TANK_DEFS[size].cap} fish) {TANK_DEFS[size].price}🥕
          </button>
        ))}
      </div>
      {fs.tanks.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {fs.tanks.map((t, i) => <button key={t.id} className={sel === t.id ? btnMain : btnSoft} onClick={() => setSel(t.id)}>{TANK_DEFS[t.size].name} {i + 1} ({t.fish.length}/{TANK_DEFS[t.size].cap})</button>)}
        </div>
      )}
      {tank && (
        <div className="rounded-2xl bg-white/80 p-3">
          <div className="text-sm font-black">Add a species to this {TANK_DEFS[tank.size].name}{tank.size !== 'grand' ? ' (legendaries need a Grand Tank)' : ''}</div>
          <div className="flex flex-wrap gap-1 pt-1">
            {caught.map((f) => {
              const inTank = tank.fish.includes(f.id);
              const blocked = !inTank && (tank.fish.length >= TANK_DEFS[tank.size].cap || (isLegendary(f) && tank.size !== 'grand'));
              return (
                <button key={f.id} disabled={blocked} className={`${inTank ? btnMain : btnSoft} !px-2 !py-1 text-xs`} onClick={() => act((n) => { const tt = n.tanks.find((x) => x.id === tank.id)!; tt.fish = inTank ? tt.fish.filter((x) => x !== f.id) : [...tt.fish, f.id]; }, {}, inTank ? `${f.name} moved out` : `${f.name} moved in!`)}>
                  {f.name}
                </button>
              );
            })}
            {caught.length === 0 && <span className="text-sm">Catch some fish first!</span>}
          </div>
        </div>
      )}
      <div className="rounded-2xl bg-white/80 p-3">
        <div className="text-sm font-black">Trophy wall: mount your biggest catch</div>
        <div className="flex flex-wrap gap-1 pt-1">
          {caught.map((f) => (
            <button key={f.id} disabled={fs.trophies.includes(f.id)} className={`${btnSoft} !px-2 !py-1 text-xs`} onClick={() => act((n) => { n.trophies.push(f.id); }, { carrots: -30, furnitureIds: [`trophy_${f.id}`] }, `${f.name} trophy (${fs.records[f.id].best} cm) sent to your burrow storage!`)}>
              {fs.trophies.includes(f.id) ? '🏆 ' : ''}{f.name} {fs.records[f.id].best}cm{fs.trophies.includes(f.id) ? '' : ' · 30🥕'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function TankView({ tanks }: { tanks: Tank[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d')!;
    const W = Math.min(740, cv.parentElement!.clientWidth), H = 170;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = `${W}px`; cv.style.height = `${H}px`;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    let raf = 0, alive = true;
    const loop = (ms: number) => {
      if (!alive) return;
      const t = ms / 1000;
      g.clearRect(0, 0, W, H);
      g.fillStyle = '#5a4630'; g.fillRect(0, 0, W, H);
      if (!tanks.length) { g.fillStyle = '#f4e6cf'; g.font = '800 15px system-ui'; g.textAlign = 'center'; g.fillText('Buy a tank to fill your Aquarium Room!', W / 2, H / 2); }
      const n = Math.max(1, tanks.length);
      const tw = Math.min(260, (W - 20) / n - 10);
      tanks.forEach((tk, i) => {
        const x = 14 + i * (tw + 10), w = tk.size === 'bowl' ? tw * 0.7 : tw, h = tk.size === 'grand' ? 140 : tk.size === 'tank' ? 120 : 90, y = H - h - 10;
        const wg = g.createLinearGradient(0, y, 0, y + h);
        wg.addColorStop(0, '#9fe0ee'); wg.addColorStop(1, '#3f9ab8');
        g.fillStyle = wg; g.beginPath(); g.roundRect(x, y, w, h, tk.size === 'bowl' ? 40 : 14); g.fill();
        g.fillStyle = '#e8d8a8'; g.fillRect(x + 4, y + h - 12, w - 8, 8);
        for (let s = 0; s < 4; s++) { g.strokeStyle = '#4f8f3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 12 + s * (w / 4), y + h - 8); g.quadraticCurveTo(x + 18 + s * (w / 4) + Math.sin(t + s) * 5, y + h - 40, x + 12 + s * (w / 4), y + h - 60); g.stroke(); }
        tk.fish.forEach((id, j) => {
          const f = FISH_BY_ID[id];
          if (!f) return;
          const sp = 0.3 + (j % 3) * 0.12;
          const fx = x + w / 2 + Math.sin(t * sp + j * 2) * (w / 2 - 26);
          const fy = y + 22 + ((j * 23) % Math.max(10, h - 50)) + Math.sin(t * 1.3 + j) * 4;
          const L = Math.min(isLegendary(f) ? 70 : 42, w * 0.35);
          drawFish(g, f, fx, fy, L, { t: t + j, flip: Math.cos(t * sp + j * 2) < 0, pink: 1 });
          if (f.special === 'wishing' && Math.sin(t * 0.5 + j) > 0.6) { g.fillStyle = '#fff'; g.font = '700 11px system-ui'; g.textAlign = 'center'; g.fillText('*sigh*', fx, fy - 16); }
        });
        for (let b = 0; b < 3; b++) { g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(x + w - 16, y + h - ((t * 30 + b * 30) % (h - 10)), 2.5, 0, 7); g.fill(); }
        g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 2; g.beginPath(); g.roundRect(x, y, w, h, tk.size === 'bowl' ? 40 : 14); g.stroke();
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [tanks]);
  return <div className="w-full overflow-hidden rounded-2xl"><canvas ref={ref} /></div>;
}
