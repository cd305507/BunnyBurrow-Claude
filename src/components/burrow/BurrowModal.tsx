import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Award,
  Check,
  LogOut,
  Mail,
  Map as MapIcon,
  Moon,
  Paintbrush,
  Redo2,
  RotateCw,
  Shovel,
  Sparkles,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import { CarrotIcon, GoldenCarrotIcon } from '../CollectibleIcons';
import type { BunnyAppearance, SaveData } from '../../game/types';
import { BABY_BUNNIES, NPCS } from '../../game/worldData';
import { bunnyAudio } from '../../game/audio';
import {
  BURROW_EXITS,
  BURROW_GOALS,
  BURROW_ROOMS,
  FLOORINGS,
  FURNITURE_BY_ID,
  FURNITURE_SETS,
  ROOM_BY_ID,
  WALLPAPERS,
  applyRatingMilestones,
  canPlace,
  claimMail,
  cloneBurrow,
  dailyBurrowUpkeep,
  dayNumber,
  exitsOf,
  footprint,
  goalDone,
  gradeAtLeast,
  grantItem,
  itemsOnTopOf,
  normalizeBurrow,
  reviewBurrow,
  type BurrowRoomId,
  type BurrowSave,
  type ExitDef,
  type Grade,
  type ReviewBreakdown,
} from '../../game/burrow/burrowData';
import { EditHistory, applyFinish, moveItem, placeFromInventory, putAway, roomOf, rotateItem } from '../../game/burrow/burrowEdit';
import { finishSwatch, furnitureThumbnail } from '../../game/burrow/furnitureModels';
import { TUNES, playTune, stopTune } from '../../game/burrow/burrowMusic';
import { createBurrowScene, type BurrowPick, type BurrowScene, type BurrowSceneEvent, type VisitorSpec } from './burrowScene';

type Cost = { carrots?: number; golden?: number; xp?: number };

interface Props {
  getSave: () => SaveData;
  commitBurrow: (next: BurrowSave, cost?: Cost) => boolean;
  appearance: BunnyAppearance;
  onCustomize: () => void;
  onClose: () => void;
}

type Panel = null | 'map' | 'mail' | 'review' | 'dig' | 'newroom';

const GRADE_COLOR: Record<Grade, string> = { A: '#2f9e57', B: '#4a8fd6', C: '#d9a233', D: '#d9783a', F: '#c9483a' };

// ----------------------------------------------------------------------------
// visitors & their comments
// ----------------------------------------------------------------------------
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}
function visitorsFor(b: BurrowSave, room: BurrowRoomId, rescued: string[], day: number): VisitorSpec[] {
  const items = b.rooms[room]?.items.length ?? 0;
  if (items < 3 && room !== 'living') return [];
  const pool: VisitorSpec[] = NPCS.filter((n) => ['hazel', 'poppy', 'oliver'].includes(n.id)).map((n) => ({ id: n.id, name: n.name, appearance: n.appearance, scale: 1 }));
  for (const id of rescued) {
    const bb = BABY_BUNNIES.find((x) => x.id === id);
    if (bb) pool.push({ id: bb.id, name: bb.name, appearance: { furColor: bb.furColor, earStyle: 'upright', scarfColor: bb.scarfColor, hatStyle: 'none', packStyle: 'none', eyeColor: 'amber' } as BunnyAppearance, scale: 0.62 });
  }
  const h = hash(room + day);
  if (h % 10 < 3 && room !== 'living') return [];
  const n = Math.min(pool.length, items >= 6 ? 2 : 1);
  const out: VisitorSpec[] = [];
  for (let i = 0; i < n; i++) {
    const v = pool[(h + i * 7) % pool.length];
    if (!out.includes(v)) out.push(v);
  }
  return out;
}
function visitorLine(b: BurrowSave, room: BurrowRoomId, who: string, n: number): string {
  const rs = b.rooms[room];
  const defs = (rs?.items ?? []).map((i) => FURNITURE_BY_ID[i.itemId]).filter(Boolean);
  const lines: string[] = [];
  if (!defs.length) lines.push('It echoes in here! A rug would make it cozy.', 'So much space... what are you going to put here?');
  if (defs.length) {
    const d = defs[(hash(who) + n) % defs.length];
    lines.push(`Ooh, I love your ${d.name}!`, `Is that a ${d.name}? So charming!`);
    const counts: Record<string, number> = {};
    defs.forEach((x) => (counts[x.set] = (counts[x.set] ?? 0) + 1));
    const top = Object.entries(counts).sort((a, c) => c[1] - a[1])[0];
    if (top && top[1] >= 3) lines.push(`All this ${FURNITURE_SETS[top[0] as keyof typeof FURNITURE_SETS].name.toLowerCase()} furniture! You have a style.`);
    if (!defs.some((x) => x.light)) lines.push("It's a little dim in here. Maybe a lamp?");
    if (defs.some((x) => x.interact === 'music')) lines.push('Play us a tune on the gramophone!');
  }
  if (rs?.wallpaper === 'wall_dirt') lines.push('Bare dirt walls... Maple sells lovely wallpaper!');
  if (ROOM_BY_ID[room].special === 'grotto') lines.push('The mushrooms glow like little moons!');
  if (ROOM_BY_ID[room].special === 'crystal') lines.push('Everything sparkles down here!');
  if (who === 'hazel') lines.push('This would be the perfect spot for a cup of carrot tea.');
  if (who === 'oliver') lines.push('My cousin Digby did a fine job on these tunnels.');
  if (who === 'poppy') lines.push('A few more plants and it would feel like spring in here!');
  return lines[(hash(who + room) + n) % lines.length];
}

// ----------------------------------------------------------------------------
// component
// ----------------------------------------------------------------------------
export function BurrowModal({ getSave, commitBurrow, appearance, onCustomize, onClose }: Props) {
  const today = useMemo(() => dayNumber(), []);
  const initial = useMemo(() => {
    const s = getSave();
    return { save: s, burrow: normalizeBurrow(s.burrow) };
  }, [getSave]);
  const [burrow, setBurrow] = useState<BurrowSave>(initial.burrow);
  const burrowRef = useRef(burrow);
  burrowRef.current = burrow;
  const [wallet, setWallet] = useState({ carrots: initial.save.carrots, golden: initial.save.goldenCarrots });
  const [roomId, setRoomId] = useState<BurrowRoomId>('entry');
  const roomRef = useRef(roomId);
  roomRef.current = roomId;
  const [mode, setMode] = useState<'walk' | 'decorate'>('walk');
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [panel, setPanel] = useState<Panel>(null);
  const [digTarget, setDigTarget] = useState<ExitDef | null>(null);
  const [newRoom, setNewRoom] = useState<{ room: BurrowRoomId; via: ExitDef } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [tray, setTray] = useState<'furniture' | 'wallpaper' | 'flooring'>('furniture');
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [fade, setFade] = useState(0);
  const [reviewCard, setReviewCard] = useState<{ r: ReviewBreakdown; fresh: boolean } | null>(null);
  const [bubbles, setBubbles] = useState<Array<{ id: string; name: string; text: string; x: number; y: number }>>([]);
  const [tune, setTune] = useState<string | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<BurrowScene | null>(null);
  const history = useRef(new EditHistory());
  const dirty = useRef(false);
  const visitorsRef = useRef<VisitorSpec[]>([]);
  const lineCount = useRef(0);
  const rescued = initial.save.rescuedBabies;

  const say = useCallback((text: string) => setToast({ text, key: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // ------------------------------------------------------------ persistence
  const refreshWallet = useCallback(() => {
    const s = getSave();
    setWallet({ carrots: s.carrots, golden: s.goldenCarrots });
  }, [getSave]);

  /** Check goals after any change; rewards are paid straight away. */
  const withGoals = useCallback((b: BurrowSave): { b: BurrowSave; cost: Cost; done: string[] } => {
    const r = reviewBurrow(b);
    const cost: Cost = {};
    const done: string[] = [];
    for (const g of BURROW_GOALS) {
      if (b.goals.includes(g.id) || !goalDone(g.id, b, r)) continue;
      b.goals.push(g.id);
      done.push(g.title);
      if (g.reward.carrots) cost.carrots = (cost.carrots ?? 0) - g.reward.carrots;
      if (g.reward.golden) cost.golden = (cost.golden ?? 0) - g.reward.golden;
      if (g.reward.itemId) grantItem(b, g.reward.itemId);
      if (g.reward.finishId) grantItem(b, g.reward.finishId);
      cost.xp = (cost.xp ?? 0) + 60;
    }
    return { b, cost, done };
  }, []);

  const commit = useCallback(
    (next: BurrowSave, cost: Cost = {}): boolean => {
      const g = withGoals(next);
      const total: Cost = {
        carrots: (cost.carrots ?? 0) + (g.cost.carrots ?? 0),
        golden: (cost.golden ?? 0) + (g.cost.golden ?? 0),
        xp: (cost.xp ?? 0) + (g.cost.xp ?? 0),
      };
      if ((cost.carrots ?? 0) > 0 && wallet.carrots < (cost.carrots ?? 0)) return false;
      const ok = commitBurrow(g.b, total);
      if (!ok) return false;
      setBurrow(cloneBurrow(g.b));
      refreshWallet();
      if (g.done.length) setTimeout(() => say(`Goal complete: ${g.done.join(', ')}! Rewards added.`), 300);
      sceneRef.current?.setPlaque(g.b.rewardsClaimed.includes('rate_A'));
      return true;
    },
    [commitBurrow, refreshWallet, say, wallet.carrots, withGoals],
  );

  // ------------------------------------------------------------ scene setup
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const lowPower = window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600;
    const sc = createBurrowScene(el, { lowPower, appearance });
    sceneRef.current = sc;
    // test hooks (read-only peeks used by the automated checks)
    Object.assign(window as object, { __burrowScene: sc, __burrowState: () => burrowRef.current, __burrowRoom: () => roomRef.current });
    // daily upkeep: villager gifts, milestones, and the overnight Home Society review
    const b = cloneBurrow(initial.burrow);
    const res = dailyBurrowUpkeep(b, { day: today, rescued: rescued.length, questsDone: initial.save.completedQuests.length });
    commit(b);
    if (res.review) setTimeout(() => setReviewCard({ r: res.review!, fresh: true }), 700);
    sc.setNight(b.isNight);
    sc.setPlaque(b.rewardsClaimed.includes('rate_A'));
    sc.showRoom('entry', b.rooms, new Set(b.dug));
    const onResize = () => sc.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      stopTune();
      sc.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // visitors per room (walk mode only)
  useEffect(() => {
    const sc = sceneRef.current;
    if (!sc) return;
    if (mode !== 'walk') {
      setBubbles([]);
      return;
    }
    const v = visitorsFor(burrowRef.current, roomId, rescued, today);
    visitorsRef.current = v;
    sc.setVisitors(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, mode]);

  // speech bubbles follow visitors
  useEffect(() => {
    let raf = 0;
    let lastLine = 0;
    let current: { id: string; text: string; until: number } | null = null;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const sc = sceneRef.current;
      if (!sc || modeRef.current !== 'walk' || !visitorsRef.current.length) {
        setBubbles((b) => (b.length ? [] : b));
        return;
      }
      if (!current || t > current.until) {
        if (t - lastLine > 6500 || !current) {
          const v = visitorsRef.current[lineCount.current % visitorsRef.current.length];
          current = { id: v.id, text: visitorLine(burrowRef.current, roomRef.current, v.id, lineCount.current++), until: t + 4200 };
          lastLine = t;
        } else current = null;
      }
      const anchors = sc.visitorAnchors();
      const out: Array<{ id: string; name: string; text: string; x: number; y: number }> = [];
      if (current) {
        const a = anchors.find((x) => x.id === current!.id);
        const v = visitorsRef.current.find((x) => x.id === current!.id);
        if (a?.visible && v) out.push({ id: v.id, name: v.name, text: current.text, x: a.x, y: a.y });
      }
      setBubbles((prev) => (prev.length === out.length && prev.every((p, i) => p.text === out[i].text && Math.abs(p.x - out[i].x) < 1 && Math.abs(p.y - out[i].y) < 1) ? prev : out));
    };
    raf = requestAnimationFrame(loop);
    (window as unknown as { __burrowTalk?: (id: string) => void }).__burrowTalk = (id: string) => {
      current = { id, text: visitorLine(burrowRef.current, roomRef.current, id, lineCount.current++), until: performance.now() + 4500 };
      lastLine = performance.now();
    };
    return () => cancelAnimationFrame(raf);
  }, []);

  // ------------------------------------------------------------ room changes
  const goRoom = useCallback((to: BurrowRoomId, from?: BurrowRoomId) => {
    setFade(1);
    setTimeout(() => {
      const b = burrowRef.current;
      sceneRef.current?.showRoom(to, b.rooms, new Set(b.dug), from);
      setRoomId(to);
      setSelected(null);
      history.current.clear();
      setTimeout(() => setFade(0), 60);
    }, 260);
  }, []);

  // ------------------------------------------------------------ interactions
  const openDig = useCallback((e: ExitDef) => {
    setDigTarget(e);
    setPanel('dig');
  }, []);

  const doSleep = useCallback(
    (uid: string) => {
      const sc = sceneRef.current;
      sc?.sitOn(uid);
      setFade(1);
      setTimeout(() => {
        const b = cloneBurrow(burrowRef.current);
        b.isNight = !b.isNight;
        let fresh: ReviewBreakdown | null = null;
        // the Home Society calls overnight — once a day
        if (b.lastReview?.day !== today) {
          fresh = reviewBurrow(b);
          b.lastReview = { day: today, score: fresh.score, grade: fresh.grade, note: fresh.note };
          if (!b.bestGrade || gradeAtLeast(fresh.grade, b.bestGrade)) b.bestGrade = fresh.grade;
          applyRatingMilestones(b, today);
        }
        commit(b);
        sc?.setNight(b.isNight);
        setFade(0);
        say(b.isNight ? 'Goodnight! The lanterns glow softly.' : 'Good morning, sleepyhead!');
        if (fresh) setTimeout(() => setReviewCard({ r: fresh!, fresh: true }), 900);
      }, 1100);
    },
    [commit, say, today],
  );

  const onArrive = useCallback(
    (e: BurrowSceneEvent) => {
      const sc = sceneRef.current;
      if (!sc) return;
      if (e.kind === 'exit') {
        if (burrowRef.current.dug.includes(e.exit.to)) goRoom(e.exit.to, e.exit.room);
        else openDig(e.exit);
        return;
      }
      if (e.kind === 'digby') return openDig(e.exit);
      if (e.kind === 'npc') {
        (window as unknown as { __burrowTalk?: (id: string) => void }).__burrowTalk?.(e.id);
        return;
      }
      if (e.kind === 'fixture') {
        if (e.fixture === 'door') onClose();
        else if (e.fixture === 'mail') setPanel('mail');
        else if (e.fixture === 'mirror') onCustomize();
        else setPanel('review');
        return;
      }
      const it = burrowRef.current.rooms[roomRef.current]?.items.find((i) => i.uid === e.uid);
      const def = it ? FURNITURE_BY_ID[it.itemId] : undefined;
      if (!it || !def) return;
      switch (def.interact) {
        case 'sit':
          if (sc.sitOn(it.uid)) say(`You sit on the ${def.name}. Tap anywhere to hop up.`);
          break;
        case 'sleep':
          doSleep(it.uid);
          break;
        case 'lamp': {
          const on = !sc.isLampOn(it.uid);
          sc.setLampOn(it.uid, on);
          bunnyAudio.playMushroomBounce();
          say(on ? `${def.name} on` : `${def.name} off`);
          break;
        }
        case 'music': {
          const order: Array<string | null> = [null, ...TUNES.map((t) => t.id as string)];
          const next = order[(order.indexOf(tune) + 1) % order.length];
          if (next) {
            const ok = playTune(next);
            sc.setMusic(it.uid);
            setTune(next);
            say(ok && bunnyAudio.isSoundOn() ? `♪ Now playing: ${TUNES.find((t) => t.id === next)!.name}` : `♪ ${TUNES.find((t) => t.id === next)!.name} (turn sound on to hear it)`);
          } else {
            stopTune();
            sc.setMusic(null);
            setTune(null);
            say('The gramophone winds down.');
          }
          break;
        }
        case 'bath': {
          sc.setBath(it.uid);
          sc.sitOn(it.uid);
          say('Splish splash! Bubble time. Tap anywhere to get out.');
          break;
        }
        default:
          say(`${def.name}, from the ${FURNITURE_SETS[def.set].name} set.`);
      }
    },
    [doSleep, goRoom, onClose, onCustomize, openDig, say, tune],
  );
  useEffect(() => {
    sceneRef.current?.onEvent(onArrive);
  }, [onArrive]);

  // ------------------------------------------------------------ decorate edits
  const edit = useCallback(
    (fn: (b: BurrowSave) => { ok: boolean; reason?: string; note?: string; uid?: string }) => {
      const b = cloneBurrow(burrowRef.current);
      history.current.push(b);
      const r = fn(b) as { ok: boolean; reason?: string; note?: string; uid?: string };
      if (!r.ok) {
        history.current.cancel();
        say(r.reason ?? "Can't do that");
        return null;
      }
      dirty.current = true;
      setBurrow(b);
      sceneRef.current?.syncRoom(roomOf(b, roomRef.current));
      if (r.note) say(r.note);
      return r;
    },
    [say],
  );
  const saveDecor = useCallback(() => {
    if (!dirty.current) return;
    dirty.current = false;
    commit(cloneBurrow(burrowRef.current));
  }, [commit]);

  const enterDecorate = () => {
    sceneRef.current?.standUp();
    setMode('decorate');
    sceneRef.current?.setMode('decorate');
    history.current.clear();
    setPanel(null);
  };
  const exitDecorate = () => {
    saveDecor();
    setSelected(null);
    sceneRef.current?.setSelected(null);
    sceneRef.current?.setGhost(null);
    setMode('walk');
    sceneRef.current?.setMode('walk');
    say('Saved!');
  };
  const undo = () => {
    const b = cloneBurrow(burrowRef.current);
    if (!history.current.undo(b)) return;
    dirty.current = true;
    setBurrow(b);
    setSelected(null);
    sceneRef.current?.setSelected(null);
    sceneRef.current?.syncRoom(roomOf(b, roomRef.current));
  };
  const redo = () => {
    const b = cloneBurrow(burrowRef.current);
    if (!history.current.redo(b)) return;
    dirty.current = true;
    setBurrow(b);
    sceneRef.current?.syncRoom(roomOf(b, roomRef.current));
  };
  useEffect(() => {
    sceneRef.current?.setSelected(selected);
  }, [selected, burrow]);

  // ------------------------------------------------------------ pointer input
  // press-and-drag joystick for walking (taps still walk to a spot)
  const stick = useRef<{ id: number; sx: number; sy: number; active: boolean } | null>(null);
  const [stickUi, setStickUi] = useState<{ x: number; y: number; kx: number; ky: number } | null>(null);
  const stickVec = useRef({ x: 0, z: 0 });
  const keyVec = useRef({ x: 0, z: 0 });
  const pushMove = () => {
    const x = stickVec.current.x + keyVec.current.x;
    const z = stickVec.current.z + keyVec.current.z;
    if ((x || z) && sceneRef.current?.isSitting()) {
      sceneRef.current.standUp();
      sceneRef.current.setBath(null);
    }
    sceneRef.current?.keyMove(modeRef.current === 'walk' ? x : 0, modeRef.current === 'walk' ? z : 0);
  };
  const endStick = () => {
    stick.current = null;
    stickVec.current = { x: 0, z: 0 };
    setStickUi(null);
    pushMove();
  };

  const drag = useRef<{
    id: number;
    sx: number;
    sy: number;
    uid?: string;
    moved: boolean;
    grabDx: number;
    grabDz: number;
    cand?: { x: number; z: number; ok: boolean };
  } | null>(null);

  const onPointerDown = (ev: React.PointerEvent) => {
    if (panel) return;
    bunnyAudio.unlock();
    const sc = sceneRef.current;
    if (!sc) return;
    try {
      (ev.target as HTMLElement).setPointerCapture?.(ev.pointerId);
    } catch {
      /* some browsers refuse capture; movement still works without it */
    }
    const d: NonNullable<typeof drag.current> = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, moved: false, grabDx: 0, grabDz: 0 };
    if (modeRef.current === 'decorate') {
      const p = sc.pick(ev.clientX, ev.clientY);
      if (p?.type === 'item') {
        const it = burrowRef.current.rooms[roomRef.current]?.items.find((i) => i.uid === p.uid);
        const f = sc.floorAt(ev.clientX, ev.clientY);
        if (it && f) {
          const fp = footprint(FURNITURE_BY_ID[it.itemId], it.rot);
          d.uid = it.uid;
          d.grabDx = f.x - (it.x + fp.w / 2);
          d.grabDz = f.z - (it.z + fp.d / 2);
        }
      }
    }
    drag.current = d;
    if (modeRef.current === 'walk') stick.current = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, active: false };
  };
  const onPointerMove = (ev: React.PointerEvent) => {
    const st = stick.current;
    if (st && st.id === ev.pointerId && modeRef.current === 'walk') {
      const dx = ev.clientX - st.sx;
      const dy = ev.clientY - st.sy;
      const len = Math.hypot(dx, dy);
      if (!st.active && len > 14) st.active = true;
      if (st.active) {
        const max = 56;
        const k = Math.min(1, len / max);
        const nx = len ? dx / len : 0;
        const ny = len ? dy / len : 0;
        // the camera looks into the room: screen right = +x, screen down = +z
        stickVec.current = { x: nx * k, z: ny * k };
        setStickUi({ x: st.sx, y: st.sy, kx: nx * Math.min(len, max), ky: ny * Math.min(len, max) });
        pushMove();
      }
      return;
    }
    const d = drag.current;
    const sc = sceneRef.current;
    if (!d || !sc || d.id !== ev.pointerId || !d.uid) return;
    if (!d.moved && Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 7) return;
    const b = burrowRef.current;
    const rs = b.rooms[roomRef.current];
    const it = rs?.items.find((i) => i.uid === d.uid);
    const f = sc.floorAt(ev.clientX, ev.clientY);
    if (!it || !f || !rs) return;
    if (!d.moved) {
      d.moved = true;
      setSelected(it.uid);
      const tops = FURNITURE_BY_ID[it.itemId].surface ? itemsOnTopOf(rs.items, it).map((x) => x.uid) : [];
      sc.setHidden([it.uid, ...tops]);
    }
    const fp = footprint(FURNITURE_BY_ID[it.itemId], it.rot);
    const x = Math.round(f.x - d.grabDx - fp.w / 2);
    const z = Math.round(f.z - d.grabDz - fp.d / 2);
    const tops = FURNITURE_BY_ID[it.itemId].surface ? itemsOnTopOf(rs.items, it) : [];
    const others = rs.items.filter((i) => i.uid !== it.uid && !tops.includes(i));
    const chk = canPlace(roomRef.current, others, { ...it, x, z });
    let y = 0;
    if (chk.ok && chk.onSurface) {
      const host = others.find((o) => FURNITURE_BY_ID[o.itemId].surface && !o.onSurface && x >= o.x && z >= o.z && x < o.x + footprint(FURNITURE_BY_ID[o.itemId], o.rot).w && z < o.z + footprint(FURNITURE_BY_ID[o.itemId], o.rot).d);
      y = host ? FURNITURE_BY_ID[host.itemId].surfaceY ?? 0.75 : 0;
    }
    d.cand = { x, z, ok: chk.ok };
    sc.setGhost({ itemId: it.itemId, x, z, rot: it.rot, ok: chk.ok, y });
  };
  const onPointerUp = (ev: React.PointerEvent) => {
    if (stick.current && stick.current.id === ev.pointerId) {
      const wasActive = stick.current.active;
      endStick();
      if (wasActive) {
        drag.current = null;
        return;
      }
    }
    const d = drag.current;
    drag.current = null;
    const sc = sceneRef.current;
    if (!d || !sc || d.id !== ev.pointerId) return;
    if (d.moved && d.uid) {
      sc.setGhost(null);
      sc.setHidden([]);
      if (d.cand?.ok) edit((b) => moveItem(b, roomRef.current, d.uid!, d.cand!.x, d.cand!.z));
      else say("It won't fit there");
      return;
    }
    if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) > 10) return;
    const p = sc.pick(ev.clientX, ev.clientY);
    if (modeRef.current === 'decorate') {
      setSelected(p?.type === 'item' ? p.uid : null);
      return;
    }
    if (!p) return;
    if (sc.isSitting()) {
      sc.standUp();
      sc.setBath(null);
      if (p.type === 'floor') return;
    }
    sc.walkTo(p as BurrowPick);
  };

  // keyboard (listeners registered once; read live state through refs)
  const hotkeys = useRef<{ undo: () => void; redo: () => void; edit: typeof edit; exitDecorate: () => void; panel: Panel; closePanel: () => void }>(null!);
  hotkeys.current = { undo, redo, edit, exitDecorate, panel, closePanel: () => setPanel(null) };
  useEffect(() => {
    const keys = new Set<string>();
    const update = () => {
      const x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      const z = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
      keyVec.current = { x, z };
      pushMove();
    };
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const h = hotkeys.current;
      if (modeRef.current === 'decorate') {
        if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) h.redo(); else h.undo(); return; }
        if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); h.redo(); return; }
        if (k === 'r' && selectedRef.current) { h.edit((b) => rotateItem(b, roomRef.current, selectedRef.current!)); return; }
        if ((k === 'delete' || k === 'backspace') && selectedRef.current) { h.edit((b) => putAway(b, roomRef.current, selectedRef.current!)); setSelected(null); return; }
      }
      if (k === 'escape') {
        if (h.panel) h.closePanel();
        else if (modeRef.current === 'decorate') h.exitDecorate();
        return;
      }
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
        keys.add(k);
        update();
      }
    };
    const up = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
      update();
    };
    // a key held while walking in (or released while the tab was hidden) must never leave the bunny stuck
    const reset = () => {
      keys.clear();
      update();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  // ------------------------------------------------------------ digging
  const digDiscount = (initial.save.builtProjects as string[]).includes('treehouse') ? 0.75 : 1;
  const digCostOf = (id: BurrowRoomId) => Math.round((ROOM_BY_ID[id].digCost * digDiscount) / 5) * 5;
  const dig = (e: ExitDef) => {
    const def = { ...ROOM_BY_ID[e.to], digCost: digCostOf(e.to) };
    const b = cloneBurrow(burrowRef.current);
    if (b.dug.includes(e.to)) return;
    if (wallet.carrots < def.digCost) {
      say(`Digby needs ${def.digCost} carrots for that dig.`);
      return;
    }
    b.dug.push(e.to);
    roomOf(b, e.to);
    if (!commit(b, { carrots: def.digCost, xp: 50 })) return;
    setPanel(null);
    const play = () =>
      sceneRef.current?.playDig(e, () => {
        sceneRef.current?.setDug(new Set(b.dug));
        setNewRoom({ room: e.to, via: e });
        setPanel('newroom');
      });
    if (roomRef.current !== e.room) {
      goRoom(e.room);
      setTimeout(play, 700);
    } else play();
  };

  // ------------------------------------------------------------ derived
  const room = ROOM_BY_ID[roomId];
  const rs = burrow.rooms[roomId];
  const unread = burrow.mail.filter((m) => !m.claimed).length;
  const selItem = selected ? rs?.items.find((i) => i.uid === selected) : undefined;
  const invList = Object.entries(burrow.inventory).filter(([, n]) => n > 0);
  const preview = useMemo(() => reviewBurrow(burrow), [burrow]);

  // ------------------------------------------------------------ render
  const pill = 'pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/50 bg-[#2a1a10]/55 px-3 py-1.5 text-xs font-extrabold text-[#fff6e6] shadow-lg backdrop-blur-md sm:text-sm';
  const btn = 'pointer-events-auto flex h-10 items-center gap-1.5 rounded-2xl border border-white/50 bg-[#fff8ec]/90 px-3 text-xs font-extrabold text-[#5a3418] shadow-lg backdrop-blur-md transition hover:bg-white active:scale-95 sm:text-sm';

  return (
    <div className="fixed inset-0 z-50 select-none overflow-hidden bg-[#22160e]" data-testid="burrow">
      <div
        ref={mountRef}
        className="absolute inset-0"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          endStick();
          drag.current = null;
          sceneRef.current?.setGhost(null);
          sceneRef.current?.setHidden([]);
        }}
      />

      {stickUi && (
        <div className="pointer-events-none absolute z-[5]" style={{ left: stickUi.x - 48, top: stickUi.y - 48 }}>
          <div className="relative h-24 w-24 rounded-full border-2 border-white/60 bg-white/15 backdrop-blur-sm">
            <div className="absolute h-11 w-11 rounded-full bg-white/80 shadow-lg" style={{ left: 26 + stickUi.kx * 0.5, top: 26 + stickUi.ky * 0.5 }} />
          </div>
        </div>
      )}

      {/* fade */}
      <div className="pointer-events-none absolute inset-0 bg-black transition-opacity duration-300" style={{ opacity: fade }} />

      {/* visitor bubbles */}
      {bubbles.map((b) => (
        <div key={b.id} className="pointer-events-none absolute z-[3] -translate-x-1/2 -translate-y-full" style={{ left: Math.min(Math.max(b.x, 118), (mountRef.current?.clientWidth ?? 400) - 118), top: Math.max(b.y - 6, 150) }}>
          <div className="max-w-[220px] rounded-2xl border-2 border-[#e7d2b0] bg-white px-3 py-2 text-xs font-bold text-[#4a2c14] shadow-xl sm:text-sm">
            <div className="text-[10px] font-black uppercase tracking-wide text-[#b0703a]">{b.name}</div>
            {b.text}
          </div>
          <div className="mx-auto h-0 w-0 border-x-8 border-t-8 border-x-transparent border-t-white" />
        </div>
      ))}

      {/* top HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[4] flex flex-wrap items-start justify-between gap-2 p-2.5 sm:p-4" style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top))' }}>
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className={pill}>
            <span className="truncate">{room.name}</span>
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] sm:text-xs">Level {room.level}</span>
          </div>
          <div className="flex gap-1.5">
            <div className={pill}>
              <CarrotIcon className="h-4 w-4" /> {wallet.carrots}
            </div>
            <div className={pill}>
              <GoldenCarrotIcon className="h-4 w-4" /> {wallet.golden}
            </div>
          </div>
        </div>
        {mode === 'walk' ? (
          <div className="flex flex-wrap justify-end gap-1.5">
            <button className={btn} onClick={() => setPanel('map')} aria-label="Burrow map">
              <MapIcon className="h-4 w-4" /> <span className="hidden sm:inline">Map</span>
            </button>
            <button className={btn} onClick={enterDecorate} aria-label="Decorate">
              <Paintbrush className="h-4 w-4" /> <span className="hidden sm:inline">Decorate</span>
            </button>
            <button className={`${btn} relative`} onClick={() => setPanel('mail')} aria-label="Mail">
              <Mail className="h-4 w-4" /> <span className="hidden sm:inline">Mail</span>
              {unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#e4574a] px-1 text-[10px] text-white">{unread}</span>}
            </button>
            <button className={btn} onClick={() => setPanel('review')} aria-label="Burrow review">
              <Award className="h-4 w-4" /> <span className="hidden sm:inline">Review</span>
            </button>
            <button className={btn} onClick={onClose} aria-label="Leave burrow">
              <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Leave</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap justify-end gap-1.5">
            <button className={`${btn} disabled:opacity-40`} onClick={undo} disabled={!history.current.canUndo()} aria-label="Undo">
              <Undo2 className="h-4 w-4" />
            </button>
            <button className={`${btn} disabled:opacity-40`} onClick={redo} disabled={!history.current.canRedo()} aria-label="Redo">
              <Redo2 className="h-4 w-4" />
            </button>
            <button className={`${btn} !bg-[#5fb06a] !text-white`} onClick={exitDecorate}>
              <Check className="h-4 w-4" /> Done
            </button>
          </div>
        )}
      </div>

      {/* walk hint / night toggle state */}
      {mode === 'walk' && !panel && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] flex justify-center p-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          <div className={`${pill} !pointer-events-none !text-[11px] sm:!text-xs`}>
            {burrow.isNight ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            Drag or tap to walk · tap furniture to use it · tap Digby to dig
          </div>
        </div>
      )}

      {/* decorate tray */}
      {mode === 'decorate' && (
        <div className="absolute inset-x-0 bottom-0 z-[4] p-2 sm:p-3" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
          {selItem && (
            <div className="mx-auto mb-2 flex w-fit items-center gap-1.5 rounded-2xl border border-[#e7d2b0] bg-[#fff8ec]/95 p-1.5 shadow-xl">
              <span className="px-2 text-xs font-black text-[#5a3418] sm:text-sm">{FURNITURE_BY_ID[selItem.itemId].name}</span>
              <button className={btn} onClick={() => edit((b) => rotateItem(b, roomId, selItem.uid))}>
                <RotateCw className="h-4 w-4" /> Rotate
              </button>
              <button
                className={btn}
                onClick={() => {
                  edit((b) => putAway(b, roomId, selItem.uid));
                  setSelected(null);
                }}
              >
                <Archive className="h-4 w-4" /> Put away
              </button>
              <button className={btn} onClick={() => setSelected(null)} aria-label="Deselect">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          <div className="mx-auto max-w-4xl rounded-3xl border-2 border-[#e7d2b0] bg-[#fff8ec]/95 shadow-2xl backdrop-blur">
            <div className="flex gap-1 border-b border-[#efdfc4] p-1.5">
              {(['furniture', 'wallpaper', 'flooring'] as const).map((t) => (
                <button key={t} onClick={() => setTray(t)} className={`flex-1 rounded-xl px-2 py-1.5 text-xs font-extrabold capitalize sm:text-sm ${tray === t ? 'bg-[#d9895b] text-white' : 'text-[#7a4e2c] hover:bg-[#f6e7cf]'}`}>
                  {t === 'furniture' ? `Storage (${invList.reduce((a, [, n]) => a + n, 0)})` : t}
                </button>
              ))}
            </div>
            <div className="flex gap-2 overflow-x-auto p-2" style={{ scrollbarWidth: 'thin' }}>
              {tray === 'furniture' &&
                (invList.length ? (
                  invList.map(([id, n]) => (
                    <button
                      key={id}
                      className="relative flex w-[84px] shrink-0 flex-col items-center rounded-2xl border border-[#efdfc4] bg-white p-1 text-[10px] font-bold text-[#5a3418] hover:border-[#d9895b] active:scale-95 sm:w-[96px] sm:text-xs"
                      onClick={() => {
                        const r = edit((b) => placeFromInventory(b, roomId, id));
                        if (r?.uid) setSelected(r.uid);
                      }}
                    >
                      <img src={furnitureThumbnail(id)} alt="" className="h-16 w-16 sm:h-20 sm:w-20" draggable={false} />
                      <span className="line-clamp-1">{FURNITURE_BY_ID[id].name}</span>
                      {n > 1 && <span className="absolute right-1 top-1 rounded-full bg-[#d9895b] px-1.5 text-[10px] text-white">×{n}</span>}
                    </button>
                  ))
                ) : (
                  <div className="px-3 py-5 text-xs font-bold text-[#8a6444] sm:text-sm">Storage is empty. Visit Maple at Burrow &amp; Bough in the village for new furniture!</div>
                ))}
              {tray !== 'furniture' &&
                (tray === 'wallpaper' ? WALLPAPERS : FLOORINGS)
                  .filter((f) => burrow.finishes.includes(f.id))
                  .map((f) => {
                    const cur = tray === 'wallpaper' ? rs?.wallpaper : rs?.flooring;
                    return (
                      <button
                        key={f.id}
                        onClick={() => edit((b) => applyFinish(b, roomId, tray, f.id))}
                        className={`flex w-[84px] shrink-0 flex-col items-center rounded-2xl border-2 bg-white p-1 text-[10px] font-bold text-[#5a3418] active:scale-95 sm:w-[96px] sm:text-xs ${cur === f.id ? 'border-[#5fb06a]' : 'border-[#efdfc4]'}`}
                      >
                        <img src={finishSwatch(f.id)} alt="" className="h-16 w-16 rounded-xl sm:h-20 sm:w-20" draggable={false} />
                        <span className="line-clamp-1">{f.name}</span>
                      </button>
                    );
                  })}
            </div>
            <div className="px-3 pb-2 text-[10px] font-semibold text-[#9a7454] sm:text-xs">Drag furniture to move it · tap to select · R rotates · rugs go under, small things sit on tables</div>
          </div>
        </div>
      )}

      {/* toast */}
      {toast && (
        <div key={toast.key} className="pointer-events-none absolute left-1/2 top-[22%] z-[6] -translate-x-1/2 animate-[fadeIn_.2s_ease-out] rounded-2xl border-2 border-[#e7d2b0] bg-[#fff8ec] px-4 py-2 text-center text-sm font-extrabold text-[#5a3418] shadow-2xl">
          {toast.text}
        </div>
      )}

      {/* panels */}
      {panel && (
        <div className="absolute inset-0 z-[8] flex items-center justify-center bg-[#1a0f08]/55 p-3" onPointerDown={(e) => e.target === e.currentTarget && setPanel(null)}>
          <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border-2 border-[#e7d2b0] bg-[#fffaf0] text-[#4a2c14] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#efdfc4] bg-[#fbefdc] px-4 py-3">
              <h2 className="text-lg font-black">
                {panel === 'map' && 'Burrow Map'}
                {panel === 'mail' && 'Mailbox'}
                {panel === 'review' && 'Burrow Review'}
                {panel === 'dig' && 'Digby the Mole'}
                {panel === 'newroom' && 'New room!'}
              </h2>
              <button className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e7d2b0] bg-white" onClick={() => setPanel(null)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-4">
              {panel === 'map' && (
                <BurrowMap
                  burrow={burrow}
                  current={roomId}
                  onRoom={(r) => {
                    setPanel(null);
                    if (r !== roomId) goRoom(r);
                  }}
                  onDig={(e) => openDig(e)}
                  costOf={digCostOf}
                />
              )}
              {panel === 'mail' && (
                <div className="space-y-2">
                  {!burrow.mail.length && <p className="text-sm font-semibold text-[#8a6444]">No letters yet. Villagers send gifts now and then, and milestones bring surprises!</p>}
                  {burrow.mail.map((m) => (
                    <div key={m.id} className={`flex items-center gap-3 rounded-2xl border p-3 ${m.claimed ? 'border-[#efe4d2] bg-white/60 opacity-70' : 'border-[#e7d2b0] bg-white'}`}>
                      {m.itemId ? <img src={furnitureThumbnail(m.itemId)} className="h-14 w-14 shrink-0" alt="" /> : m.finishId ? <img src={finishSwatch(m.finishId)} className="h-14 w-14 shrink-0 rounded-xl" alt="" /> : <Mail className="h-10 w-10 shrink-0 text-[#d9895b]" />}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-black uppercase tracking-wide text-[#b0703a]">From {m.from}</div>
                        <div className="text-sm font-semibold">{m.text}</div>
                        {(m.itemId || m.finishId) && <div className="text-xs font-bold text-[#7a4e2c]">Enclosed: {m.itemId ? FURNITURE_BY_ID[m.itemId]?.name : [...WALLPAPERS, ...FLOORINGS].find((f) => f.id === m.finishId)?.name}</div>}
                      </div>
                      {!m.claimed && (
                        <button
                          className="rounded-xl bg-[#5fb06a] px-3 py-2 text-xs font-black text-white"
                          onClick={() => {
                            const b = cloneBurrow(burrowRef.current);
                            const got = claimMail(b, m.id);
                            commit(b, { carrots: -got.carrots, golden: -got.golden });
                            say('Added to your storage!');
                          }}
                        >
                          Open
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {panel === 'review' && <ReviewPanel burrow={burrow} preview={preview} />}
              {panel === 'dig' && digTarget && (() => {
                const def = { ...ROOM_BY_ID[digTarget.to], digCost: digCostOf(digTarget.to) };
                const afford = wallet.carrots >= def.digCost;
                return (
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <DigbyPortrait />
                      <div className="rounded-2xl border border-[#e7d2b0] bg-white p-3 text-sm font-semibold">
                        <div className="text-xs font-black uppercase text-[#b0703a]">Digby (Oliver's cousin)</div>
                        {def.digNote}
                      </div>
                    </div>
                    <div className="flex items-center justify-between rounded-2xl bg-[#fbefdc] p-3">
                      <div>
                        <div className="text-base font-black">{def.name}</div>
                        <div className="text-xs font-bold text-[#8a6444]">Level {def.level} · {def.w}×{def.d} room</div>
                      </div>
                      <div className="flex items-center gap-1 text-lg font-black">
                        <CarrotIcon className="h-5 w-5" /> {def.digCost}
                      </div>
                    </div>
                    <button disabled={!afford} onClick={() => dig(digTarget)} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#d9895b] py-3 text-base font-black text-white shadow-lg disabled:opacity-45">
                      <Shovel className="h-5 w-5" /> {afford ? 'Dig it out!' : `Need ${def.digCost - wallet.carrots} more carrots`}
                    </button>
                  </div>
                );
              })()}
              {panel === 'newroom' && newRoom && (
                <div className="space-y-3 text-center">
                  <Sparkles className="mx-auto h-10 w-10 text-[#e6b04a]" />
                  <div className="text-2xl font-black">{ROOM_BY_ID[newRoom.room].name}</div>
                  <p className="text-sm font-semibold text-[#8a6444]">Digby dusts off his paws. "All yours! Fresh dirt walls, ready for decorating."</p>
                  <button
                    className="w-full rounded-2xl bg-[#5fb06a] py-3 font-black text-white"
                    onClick={() => {
                      setPanel(null);
                      goRoom(newRoom.room, newRoom.via.room);
                    }}
                  >
                    Go inside
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* review card after the Home Society visits */}
      {reviewCard && !panel && (
        <div className="absolute inset-0 z-[9] flex items-center justify-center bg-[#1a0f08]/55 p-3">
          <div className="w-full max-w-sm rounded-3xl border-4 border-[#e6c25a] bg-[#fffaf0] p-5 text-center text-[#4a2c14] shadow-2xl">
            <div className="text-xs font-black uppercase tracking-widest text-[#b0703a]">The Bunnyburrow Home Society</div>
            <div className="text-sm font-bold text-[#8a6444]">visited while you slept</div>
            <div className="mx-auto my-3 flex h-24 w-24 items-center justify-center rounded-full border-4 text-6xl font-black" style={{ color: GRADE_COLOR[reviewCard.r.grade], borderColor: GRADE_COLOR[reviewCard.r.grade] }}>
              {reviewCard.r.grade}
            </div>
            <div className="text-sm font-bold">Score {reviewCard.r.score} / 100</div>
            <p className="mt-2 text-sm font-semibold italic">"{reviewCard.r.note}"</p>
            {burrow.rewardsClaimed.includes('rate_A') && <p className="mt-2 text-xs font-bold text-[#b08a20]">A gold plaque shines on your front door.</p>}
            <button className="mt-4 w-full rounded-2xl bg-[#d9895b] py-2.5 font-black text-white" onClick={() => setReviewCard(null)}>
              Lovely!
            </button>
          </div>
        </div>
      )}
      {tune && <div className="pointer-events-none absolute bottom-16 left-3 z-[4] rounded-full bg-[#2a1a10]/60 px-3 py-1 text-xs font-bold text-white">♪ {TUNES.find((t) => t.id === tune)?.name}</div>}
    </div>
  );
}

// ----------------------------------------------------------------------------
// sub-panels
// ----------------------------------------------------------------------------
function DigbyPortrait() {
  return (
    <svg viewBox="0 0 80 80" className="h-20 w-20 shrink-0" aria-hidden>
      <ellipse cx="40" cy="52" rx="26" ry="24" fill="#5b4a44" />
      <ellipse cx="40" cy="58" rx="17" ry="15" fill="#8a7468" />
      <circle cx="40" cy="34" r="18" fill="#5b4a44" />
      <path d="M20 28 a20 20 0 0 1 40 0 z" fill="#f2c14a" />
      <rect x="16" y="26" width="48" height="5" rx="2.5" fill="#e0ad3a" />
      <circle cx="40" cy="20" r="4" fill="#fff4c2" />
      <circle cx="33" cy="36" r="5" fill="none" stroke="#3a2a20" strokeWidth="2" />
      <circle cx="47" cy="36" r="5" fill="none" stroke="#3a2a20" strokeWidth="2" />
      <circle cx="33" cy="36" r="1.6" fill="#111" />
      <circle cx="47" cy="36" r="1.6" fill="#111" />
      <ellipse cx="40" cy="44" rx="6" ry="4" fill="#f2a0b0" />
    </svg>
  );
}

function ReviewPanel({ burrow, preview }: { burrow: BurrowSave; preview: ReviewBreakdown }) {
  const last = burrow.lastReview;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-2xl border border-[#e7d2b0] bg-white p-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-4 text-4xl font-black" style={{ color: GRADE_COLOR[last?.grade ?? preview.grade], borderColor: GRADE_COLOR[last?.grade ?? preview.grade] }}>
          {last?.grade ?? '?'}
        </div>
        <div className="text-sm">
          <div className="font-black">{last ? `Last review: ${last.grade} (${last.score})` : 'No review yet'}</div>
          <div className="font-semibold italic text-[#7a4e2c]">{last ? `"${last.note}"` : 'Sleep in a bed and the Home Society will drop by overnight.'}</div>
          {burrow.bestGrade && <div className="text-xs font-bold text-[#8a6444]">Best ever: {burrow.bestGrade}</div>}
        </div>
      </div>
      <div className="rounded-2xl bg-[#fbefdc] p-3 text-sm">
        <div className="font-black">If they visited right now: {preview.grade} ({preview.score})</div>
        <ul className="mt-1 space-y-0.5 text-xs font-semibold text-[#7a4e2c]">
          <li>Furnished rooms: {preview.furnishedRooms}</li>
          <li>Lights placed: {preview.lighting}</li>
          <li>Different kinds of furniture: {preview.variety}</li>
          <li>Complete sets: {preview.sets.length ? preview.sets.map((s) => FURNITURE_SETS[s].name).join(', ') : 'none yet'}</li>
          <li>Tip: rooms that match one theme, with wallpaper and flooring to match, score best.</li>
        </ul>
      </div>
      <div>
        <div className="mb-1 text-xs font-black uppercase tracking-wide text-[#b0703a]">Burrow goals</div>
        <div className="space-y-1.5">
          {BURROW_GOALS.map((g) => {
            const done = burrow.goals.includes(g.id);
            const rw = [g.reward.carrots && `${g.reward.carrots} carrots`, g.reward.golden && `${g.reward.golden} golden`, g.reward.itemId && FURNITURE_BY_ID[g.reward.itemId]?.name].filter(Boolean).join(' + ');
            return (
              <div key={g.id} className={`flex items-center gap-2 rounded-xl border p-2 text-sm ${done ? 'border-[#bfe3c6] bg-[#eefaf0]' : 'border-[#efdfc4] bg-white'}`}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${done ? 'bg-[#5fb06a] text-white' : 'bg-[#f1e4cf]'}`}>{done ? <Check className="h-4 w-4" /> : ''}</span>
                <div className="min-w-0">
                  <div className="font-black">{g.title}</div>
                  <div className="text-xs font-semibold text-[#8a6444]">{g.desc} Reward: {rw}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="text-xs font-semibold text-[#8a6444]">Milestones: a C sends a lantern, a B sends a rare Starlight Orb, and an A earns a gold door plaque plus Gold Damask wallpaper and Gilded Parquet.</div>
    </div>
  );
}

function BurrowMap({ burrow, current, onRoom, onDig, costOf }: { burrow: BurrowSave; current: BurrowRoomId; onRoom: (r: BurrowRoomId) => void; onDig: (e: ExitDef) => void; costOf: (r: BurrowRoomId) => number }) {
  // ant-farm cross-section: 5 levels × 3 columns
  const W = 330, LH = 74, top = 40;
  const pos = (id: BurrowRoomId) => {
    const r = ROOM_BY_ID[id];
    const cw = 92 + r.w * 2;
    return { x: 18 + r.mapCol * 104 + (96 - cw) / 2 + 4, y: top + (r.level - 1) * LH + 10, w: cw - 8, h: LH - 26 };
  };
  const dug = new Set(burrow.dug);
  const links = BURROW_EXITS.filter((e) => e.room < e.to);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${top + 5 * LH + 6}`} className="w-full" role="img" aria-label="Burrow cross-section map">
        <defs>
          <pattern id="soil" width="14" height="14" patternUnits="userSpaceOnUse">
            <rect width="14" height="14" fill="#8a5e3c" />
            <circle cx="3" cy="4" r="1.2" fill="#6e4a2e" />
            <circle cx="10" cy="10" r="1.6" fill="#a07452" />
          </pattern>
        </defs>
        <rect x="0" y="0" width={W} height={top} fill="#bfe3f0" />
        <rect x="0" y={top - 10} width={W} height="12" fill="#6fae4a" />
        <rect x="0" y={top} width={W} height={5 * LH + 6} fill="url(#soil)" />
        <rect x="0" y={top + 4 * LH} width={W} height={LH + 6} fill="#4a3a5a" opacity="0.35" />
        {/* front door */}
        <circle cx={pos('entry').x + 18} cy={top - 6} r="9" fill="#5f9b45" stroke="#8a5a34" strokeWidth="2" />
        <line x1={pos('entry').x + 18} y1={top + 2} x2={pos('entry').x + 18} y2={pos('entry').y} stroke="#3a281a" strokeWidth="6" />
        {links.map((e) => {
          const a = pos(e.room), b = pos(e.to);
          const open = dug.has(e.room) && dug.has(e.to);
          return <line key={e.room + e.to} x1={a.x + a.w / 2} y1={a.y + a.h / 2} x2={b.x + b.w / 2} y2={b.y + b.h / 2} stroke={open ? '#3a281a' : '#6e4a2e'} strokeWidth={open ? 7 : 4} strokeDasharray={open ? undefined : '4 4'} strokeLinecap="round" />;
        })}
        {BURROW_ROOMS.map((r) => {
          const p = pos(r.id);
          const isDug = dug.has(r.id);
          const reachable = !isDug && exitsOf(r.id).some((e) => dug.has(e.to));
          const hidden = r.secret && !isDug && !dug.has('crystal');
          if (hidden) return null;
          const exit = BURROW_EXITS.find((e) => e.to === r.id && dug.has(e.room));
          return (
            <g
              key={r.id}
              style={{ cursor: 'pointer' }}
              onClick={() => (isDug ? onRoom(r.id) : reachable && exit ? onDig(exit) : undefined)}
            >
              <rect x={p.x} y={p.y} width={p.w} height={p.h} rx="14" fill={isDug ? (r.special === 'grotto' ? '#3f6a52' : r.special === 'crystal' ? '#6a5a90' : '#f4e2c4') : '#6e4a2e'} stroke={r.id === current ? '#ffd36a' : isDug ? '#c99a62' : '#4a2e1a'} strokeWidth={r.id === current ? 4 : 2} strokeDasharray={isDug ? undefined : '5 4'} />
              <text x={p.x + p.w / 2} y={p.y + p.h / 2 - (isDug ? 0 : 6)} textAnchor="middle" dominantBaseline="middle" fontSize="10.5" fontWeight="800" fill={isDug ? (r.special ? '#fff' : '#4a2c14') : '#f1dcc0'}>
                {r.name.replace(' & Pantry', '').replace('Secret ', '')}
              </text>
              {!isDug && (
                <text x={p.x + p.w / 2} y={p.y + p.h / 2 + 9} textAnchor="middle" fontSize="9.5" fontWeight="800" fill={reachable ? '#ffd36a' : '#c9a27a'}>
                  {reachable ? `Dig · ${costOf(r.id)}🥕` : 'Locked'}
                </text>
              )}
              {r.id === current && <circle cx={p.x + 10} cy={p.y + 10} r="5" fill="#ffd36a" />}
            </g>
          );
        })}
        {[1, 2, 3, 4, 5].map((l) => (
          <text key={l} x={W - 6} y={top + (l - 1) * LH + 16} textAnchor="end" fontSize="8" fontWeight="800" fill="#f1dcc0" opacity="0.8">
            L{l}
          </text>
        ))}
      </svg>
      <p className="mt-2 text-xs font-semibold text-[#8a6444]">Tap a room to jump there. Dashed rooms are still solid dirt; tap one next to a dug room to have Digby dig it out.</p>
    </div>
  );
}
