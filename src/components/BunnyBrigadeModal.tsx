import { Pause, Play, RotateCcw, Sparkles, Trophy, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { bunnyAudio } from '../game/audio';
import {
  BrigadeUpgrades,
  BunnyAppearance,
  FUR_PALETTES,
  SCARF_PALETTES,
} from '../game/types';
import { BABY_BUNNIES } from '../game/worldData';
import { BrigadeScene, TRACK_HALF, createBrigadeScene } from './brigade/brigadeScene';

const STAGE_CHAPTERS = [
  { name: 'Clover Brook Bridge', skyTop: '#72c5f0', skyMid: '#b6e6fb', bankTop: '#7cc65e', bankBot: '#529b3c' },
  { name: 'Blossom Crossing', skyTop: '#89c4f4', skyMid: '#f7d6e6', bankTop: '#88cf76', bankBot: '#5da64f' },
  { name: 'Mushroom Causeway', skyTop: '#5ca9c7', skyMid: '#a7dfd5', bankTop: '#4da362', bankBot: '#2f7344' },
  { name: 'Starlight Viaduct', skyTop: '#5c5ea8', skyMid: '#b3a3e8', bankTop: '#7d8cc4', bankBot: '#576296' },
];

export const BRIGADE_UPGRADE_COSTS: Record<keyof BrigadeUpgrades, number[]> = {
  volley: [15, 30, 50, 75, 110], // carrots
  power: [20, 40, 65, 95, 135], // carrots
  recruits: [1, 2, 3, 4, 5], // golden carrots
};

interface BunnyBrigadeModalProps {
  rescuedBabies: string[];
  playerAppearance: BunnyAppearance;
  bestScore: number;
  bagCarrots: number;
  bagGoldenCarrots: number;
  upgrades: BrigadeUpgrades;
  sunflowerBonus?: boolean;
  onBuyUpgrade: (key: keyof BrigadeUpgrades) => boolean;
  onFinishRun: (scoreEarned: number, xpEarned: number, bonusCarrots: number, bossesBeaten?: number) => void;
  onClose: () => void;
}

interface BrigadeBunnyMember {
  fur: string;
  belly: string;
  earInner: string;
  scarf: string;
  isLeader?: boolean;
  isBaby?: boolean;
  offsetU: number;
  offsetZ: number;
  phase: number;
}

interface GatePair {
  id: number;
  z: number; // 0 = horizon, 1 = player line
  leftTriggered: boolean;
  rightTriggered: boolean;
  left: GateOption;
  right: GateOption;
  swayAmp?: number;
  swayPhase?: number;
}

interface GateOption {
  kind: 'add' | 'mul' | 'fire' | 'sub' | 'subPct';
  value: number;
  labelTop: string;
  labelBottom: string;
  positive: boolean;
}

interface EnemyEntity {
  id: number;
  kind: 'gnome' | 'mole' | 'brute' | 'barrel' | 'badger';
  u: number; // -0.78 .. 0.78
  z: number; // 0 .. 1.1
  hp: number;
  maxHp: number;
  hitFlash: number;
  phase: number;
  defeated: boolean;
  rewardCarrots: number;
  speed: number;
}

interface PausedBrigadeRun {
  stage: number;
  stageDist: number;
  scroll: number;
  squad: number;
  peakSquad: number;
  carrots: number;
  xp: number;
  defeatedCount: number;
  herdU: number;
  fireBoostTimer: number;
  waveTimer: number;
  waveCount: number;
  bossSpawned: boolean;
  bossSummonTimer: number;
  bossGateTimer: number;
  stageClearCooldown: number;
  gates: GatePair[];
  enemies: EnemyEntity[];
  nextId: number;
}

const PAUSED_RUN_STORAGE_KEY = 'bunnyburrow_brigade_paused_v1';
let pausedRunMemory: PausedBrigadeRun | null = null;

function loadPausedBrigadeRun(): PausedBrigadeRun | null {
  if (pausedRunMemory) return pausedRunMemory;
  try {
    const raw = window.sessionStorage.getItem(PAUSED_RUN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PausedBrigadeRun;
    if (
      parsed &&
      typeof parsed.stage === 'number' &&
      typeof parsed.squad === 'number' &&
      parsed.squad > 0 &&
      Array.isArray(parsed.gates) &&
      Array.isArray(parsed.enemies)
    ) {
      pausedRunMemory = parsed;
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function savePausedBrigadeRun(run: PausedBrigadeRun): void {
  pausedRunMemory = run;
  try {
    window.sessionStorage.setItem(PAUSED_RUN_STORAGE_KEY, JSON.stringify(run));
  } catch {
    // Ignore storage quota errors
  }
}

function clearPausedBrigadeRun(): void {
  pausedRunMemory = null;
  try {
    window.sessionStorage.removeItem(PAUSED_RUN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function getStageDifficultyLabel(stage: number): string {
  if (stage <= 1) return 'Warm-Up';
  if (stage === 2) return 'Brisk';
  if (stage === 3) return 'Tough';
  if (stage === 4) return 'Fierce';
  return 'Legend';
}

interface CarrotShot {
  u: number;
  z: number;
  vu: number;
  vz: number;
  damage: number;
  golden: boolean;
}

interface PopParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  age: number;
  maxAge: number;
  kind: 'spark' | 'ring' | 'dust';
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  maxAge: number;
  scale: number;
}

const LOGICAL_W = 480;
const LOGICAL_H = 600;
const HORIZON_Y = 82;
const BOTTOM_Y = 552;
const PLAYER_Z = 0.86;
const STAGE_LENGTH = 100; // stage distance units until Boss Badger arrives

// Perspective mapping from bridge coordinates (u in [-1, 1], z in [0, 1.1]) to canvas pixels
function projectBridge(u: number, z: number): { x: number; y: number; scale: number; halfW: number } {
  const clampedZ = Math.max(-0.05, z);
  const t = Math.pow(Math.max(0, clampedZ), 1.48);
  const y = HORIZON_Y + (BOTTOM_Y - HORIZON_Y) * t;
  const halfW = 54 + (192 - 54) * t;
  const scale = 0.28 + 0.88 * t;
  const x = LOGICAL_W * 0.5 + u * halfW;
  return { x, y, scale, halfW };
}

function createGatePair(id: number, stage: number, waveIdx: number): GatePair {
  const positivePool: GateOption[] = [
    { kind: 'add', value: 2 + Math.min(4, stage), labelTop: `+${2 + Math.min(4, stage)}`, labelBottom: 'BUNNIES', positive: true },
    { kind: 'add', value: 4 + Math.min(5, stage), labelTop: `+${4 + Math.min(5, stage)}`, labelBottom: 'BUNNIES', positive: true },
    { kind: 'mul', value: 2, labelTop: 'x2', labelBottom: 'SQUAD', positive: true },
    { kind: 'fire', value: 1, labelTop: 'x2', labelBottom: 'CARROTS', positive: true },
    { kind: 'add', value: 3 + Math.min(4, stage), labelTop: `+${3 + Math.min(4, stage)}`, labelBottom: 'BUNNIES', positive: true },
  ];
  const flatLoss = 3 + stage * 2;
  const hazardPool: GateOption[] = [
    { kind: 'sub', value: flatLoss, labelTop: `-${flatLoss}`, labelBottom: 'THORNS', positive: false },
    { kind: 'sub', value: flatLoss + 2, labelTop: `-${flatLoss + 2}`, labelBottom: 'BRAMBLE', positive: false },
    ...(stage >= 2
      ? [{ kind: 'subPct' as const, value: Math.min(35, 18 + stage * 4), labelTop: `-${Math.min(35, 18 + stage * 4)}%`, labelBottom: 'AMBUSH', positive: false }]
      : []),
  ];

  // Hazards become more frequent as stages climb (Stage 1: every 3rd, Stage 2+: every 2nd!)
  const hasHazard = stage >= 2 ? waveIdx % 2 === 1 : waveIdx % 3 === 1;
  // Don't offer x2 SQUAD too frequently once squad is already big
  const aIdx = (id * 3 + stage) % positivePool.length;
  const a = positivePool[aIdx];
  let b = positivePool[(id * 3 + stage + 2) % positivePool.length];
  if (b.labelTop === a.labelTop && b.labelBottom === a.labelBottom) {
    b = positivePool[(id * 3 + stage + 3) % positivePool.length];
  }
  if (hasHazard) {
    b = hazardPool[(id + stage) % hazardPool.length];
  }
  const swap = (id + stage) % 2 === 1;
  // From Stage 3+, some gates gently sway side-to-side so you have to track your lane!
  const swayAmp = stage >= 3 && waveIdx % 2 === 0 ? Math.min(0.14, 0.06 + (stage - 3) * 0.025) : 0;
  return {
    id,
    z: 0.04,
    leftTriggered: false,
    rightTriggered: false,
    left: swap ? b : a,
    right: swap ? a : b,
    swayAmp,
    swayPhase: id * 1.3,
  };
}

export function BunnyBrigadeModal({
  rescuedBabies,
  playerAppearance,
  bestScore,
  bagCarrots,
  bagGoldenCarrots,
  upgrades,
  sunflowerBonus = false,
  onBuyUpgrade,
  onFinishRun,
  onClose,
}: BunnyBrigadeModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageElRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<BrigadeScene | null>(null);
  const startingSquad =
    2 + rescuedBabies.length + upgrades.recruits * 2 + (sunflowerBonus ? 1 : 0);
  const [pausedSnapshot, setPausedSnapshot] = useState<PausedBrigadeRun | null>(() =>
    loadPausedBrigadeRun(),
  );
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'ended'>('ready');
  const [stageNum, setStageNum] = useState(() => pausedSnapshot?.stage ?? 1);
  const [squadCount, setSquadCount] = useState(() => pausedSnapshot?.squad ?? startingSquad);
  const [carrotsEarned, setCarrotsEarned] = useState(() => pausedSnapshot?.carrots ?? 0);
  const [xpEarned, setXpEarned] = useState(() => pausedSnapshot?.xp ?? 0);
  const [stageProgress, setStageProgress] = useState(() =>
    pausedSnapshot ? Math.min(1, pausedSnapshot.stageDist / STAGE_LENGTH) : 0,
  );
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [endReason, setEndReason] = useState<'victory' | 'defeat'>('victory');
  const [finalStats, setFinalStats] = useState({
    score: 0,
    xp: 0,
    bonusCarrots: 0,
    stagesCleared: 0,
    peakSquad: startingSquad,
    defeatedCount: 0,
  });

  const upgradesRef = useRef(upgrades);
  upgradesRef.current = upgrades;
  const startingSquadRef = useRef(startingSquad);
  startingSquadRef.current = startingSquad;

  // Build initial herd visual members (lead player bunny + rescued babies + helper)
  const initialHerd = useMemo<BrigadeBunnyMember[]>(() => {
    const playerFur = FUR_PALETTES[playerAppearance.furColor];
    const playerScarf = SCARF_PALETTES[playerAppearance.scarfColor];
    const members: BrigadeBunnyMember[] = [
      {
        fur: playerFur.primary,
        belly: playerFur.belly,
        earInner: playerFur.innerEar,
        scarf: playerScarf.hex,
        isLeader: true,
        offsetU: 0,
        offsetZ: -0.055,
        phase: 0,
      },
      {
        fur: '#f6efe4',
        belly: '#ffffff',
        earInner: '#f7b8c9',
        scarf: '#38c768',
        offsetU: -0.08,
        offsetZ: 0.02,
        phase: 0.9,
      },
    ];
    rescuedBabies.forEach((id, idx) => {
      const baby = BABY_BUNNIES.find((b) => b.id === id);
      if (!baby) return;
      const fur = FUR_PALETTES[baby.furColor];
      const scarf = SCARF_PALETTES[baby.scarfColor];
      const ring = Math.floor(idx / 6) + 1;
      const angle = ((idx % 6) / 6) * Math.PI * 2 + ring * 0.45;
      members.push({
        fur: fur.primary,
        belly: fur.belly,
        earInner: fur.innerEar,
        scarf: scarf.hex,
        isBaby: true,
        offsetU: Math.cos(angle) * (0.075 * ring),
        offsetZ: 0.02 + Math.abs(Math.sin(angle)) * (0.024 * ring),
        phase: idx * 0.65,
      });
    });
    return members;
  }, [playerAppearance, rescuedBabies]);

  // Mutable zero-GC simulation refs
  const herdURef = useRef(0);
  const targetURef = useRef(0);
  const herdVelRef = useRef(0); // smooth-follow velocity for fluid steering
  // Trackpad-style dragging: pressing never jumps the herd; sliding moves it from where it is
  const dragRef = useRef<{ startX: number; startU: number; width: number } | null>(null);
  const kbVelRef = useRef(0); // eased keyboard steering speed
  const keysRef = useRef<Set<string>>(new Set());
  const pointerActiveRef = useRef(false);
  const membersRef = useRef<BrigadeBunnyMember[]>([...initialHerd]);
  const squadRef = useRef(startingSquad);
  const peakSquadRef = useRef(startingSquad);
  const stageRef = useRef(1);
  const stageDistRef = useRef(0);
  const scrollRef = useRef(0);
  const carrotsRef = useRef(0);
  const xpRef = useRef(0);
  const defeatedCountRef = useRef(0);
  const fireBoostTimerRef = useRef(0);
  const fireCooldownRef = useRef(0);
  const nextIdRef = useRef(1);
  const waveTimerRef = useRef(0);
  const waveCountRef = useRef(0);
  const bossSpawnedRef = useRef(false);
  const bossSummonTimerRef = useRef(3.2);
  const bossGateTimerRef = useRef(4.4);
  const stageClearCooldownRef = useRef(0);
  const gatesRef = useRef<GatePair[]>([]);
  const enemiesRef = useRef<EnemyEntity[]>([]);
  const shotsRef = useRef<CarrotShot[]>([]);
  const particlesRef = useRef<PopParticle[]>([]);
  const floatsRef = useRef<FloatText[]>([]);
  const bannerTimerRef = useRef(0);
  const shakeRef = useRef(0);

  const syncVisualMembers = useCallback((desiredCount: number) => {
    const cap = Math.min(44, Math.max(1, desiredCount));
    const arr = membersRef.current;
    const furKeys = Object.keys(FUR_PALETTES) as Array<keyof typeof FUR_PALETTES>;
    const scarfKeys = Object.keys(SCARF_PALETTES) as Array<keyof typeof SCARF_PALETTES>;
    while (arr.length < cap) {
      const idx = arr.length;
      const fur = FUR_PALETTES[furKeys[idx % furKeys.length]];
      const scarf = SCARF_PALETTES[scarfKeys[(idx * 3) % scarfKeys.length]];
      const row = Math.floor((idx - 1) / 6);
      const col = (idx - 1) % 6;
      const spread = ((col - 2.5) / 2.8) * (0.2 + row * 0.025);
      arr.push({
        fur: fur.primary,
        belly: fur.belly,
        earInner: fur.innerEar,
        scarf: scarf.hex,
        offsetU: spread + Math.sin(idx * 2.1) * 0.022,
        offsetZ: 0.015 + row * 0.023 + (col % 2) * 0.008,
        phase: idx * 0.55,
      });
    }
    if (arr.length > cap) {
      arr.length = cap;
    }
  }, []);

  const showBanner = useCallback((text: string, duration = 1.65) => {
    setBannerText(text);
    bannerTimerRef.current = duration;
  }, []);

  const capturePausedSnapshot = useCallback((): PausedBrigadeRun => {
    const snap: PausedBrigadeRun = {
      stage: stageRef.current,
      stageDist: stageDistRef.current,
      scroll: scrollRef.current,
      squad: squadRef.current,
      peakSquad: peakSquadRef.current,
      carrots: carrotsRef.current,
      xp: xpRef.current,
      defeatedCount: defeatedCountRef.current,
      herdU: herdURef.current,
      fireBoostTimer: fireBoostTimerRef.current,
      waveTimer: waveTimerRef.current,
      waveCount: waveCountRef.current,
      bossSpawned: bossSpawnedRef.current,
      bossSummonTimer: bossSummonTimerRef.current,
      bossGateTimer: bossGateTimerRef.current,
      stageClearCooldown: stageClearCooldownRef.current,
      gates: gatesRef.current.map((g) => ({
        ...g,
        left: { ...g.left },
        right: { ...g.right },
      })),
      enemies: enemiesRef.current.map((e) => ({ ...e })),
      nextId: nextIdRef.current,
    };
    savePausedBrigadeRun(snap);
    setPausedSnapshot(snap);
    return snap;
  }, []);

  const pauseRun = useCallback(() => {
    if (phase !== 'playing') return;
    pointerActiveRef.current = false;
    keysRef.current.clear();
    capturePausedSnapshot();
    setStageNum(stageRef.current);
    setSquadCount(squadRef.current);
    setCarrotsEarned(carrotsRef.current);
    setXpEarned(xpRef.current);
    setStageProgress(Math.min(1, stageDistRef.current / STAGE_LENGTH));
    setPhase('paused');
    bunnyAudio.playInteract();
  }, [capturePausedSnapshot, phase]);

  const resumeSavedRun = useCallback(() => {
    const snap = loadPausedBrigadeRun();
    if (!snap) return;
    bunnyAudio.unlock();
    bunnyAudio.playInteract();
    herdURef.current = snap.herdU;
    targetURef.current = snap.herdU;
    pointerActiveRef.current = false;
    membersRef.current = initialHerd.map((m) => ({ ...m }));
    squadRef.current = snap.squad;
    peakSquadRef.current = Math.max(snap.peakSquad, snap.squad);
    syncVisualMembers(snap.squad);
    stageRef.current = snap.stage;
    stageDistRef.current = snap.stageDist;
    scrollRef.current = snap.scroll;
    carrotsRef.current = snap.carrots;
    xpRef.current = snap.xp;
    defeatedCountRef.current = snap.defeatedCount;
    fireBoostTimerRef.current = snap.fireBoostTimer;
    fireCooldownRef.current = 0.1;
    waveTimerRef.current = snap.waveTimer;
    waveCountRef.current = snap.waveCount;
    bossSpawnedRef.current = snap.bossSpawned;
    bossSummonTimerRef.current = snap.bossSummonTimer;
    bossGateTimerRef.current = snap.bossGateTimer;
    stageClearCooldownRef.current = snap.stageClearCooldown;
    gatesRef.current = snap.gates.map((g) => ({
      ...g,
      left: { ...g.left },
      right: { ...g.right },
    }));
    enemiesRef.current = snap.enemies.map((e) => ({ ...e }));
    nextIdRef.current = snap.nextId;
    shotsRef.current = [];
    particlesRef.current = [];
    floatsRef.current = [];
    shakeRef.current = 0;

    setStageNum(snap.stage);
    setSquadCount(snap.squad);
    setCarrotsEarned(snap.carrots);
    setXpEarned(snap.xp);
    setStageProgress(Math.min(1, snap.stageDist / STAGE_LENGTH));
    setPhase('playing');
    showBanner(`RESUMED STAGE ${snap.stage}!`, 1.25);
  }, [initialHerd, showBanner, syncVisualMembers]);

  const handleCloseWithSave = useCallback(() => {
    if (phase === 'playing' && squadRef.current > 0) {
      capturePausedSnapshot();
    }
    onClose();
  }, [capturePausedSnapshot, onClose, phase]);

  const cashOutPausedRun = useCallback(() => {
    clearPausedBrigadeRun();
    setPausedSnapshot(null);
    const stagesCleared = Math.max(0, stageRef.current - 1);
    const totalScore = Math.max(
      25,
      Math.round(
        carrotsRef.current +
          defeatedCountRef.current * 14 +
          stagesCleared * 180 +
          peakSquadRef.current * 4,
      ),
    );
    const totalXp = Math.max(20, Math.round(xpRef.current + stagesCleared * 45));
    const bonusCarrots = Math.max(2, Math.floor(carrotsRef.current / 14) + stagesCleared * 4);
    setEndReason('victory');
    setFinalStats({
      score: totalScore,
      xp: totalXp,
      bonusCarrots,
      stagesCleared,
      peakSquad: peakSquadRef.current,
      defeatedCount: defeatedCountRef.current,
    });
    setPhase('ended');
    bunnyAudio.playRescueChime();
    onFinishRun(totalScore, totalXp, bonusCarrots, stagesCleared);
  }, [onFinishRun]);

  const startRun = useCallback(() => {
    bunnyAudio.unlock();
    bunnyAudio.playInteract();
    clearPausedBrigadeRun();
    setPausedSnapshot(null);
    herdURef.current = 0;
    targetURef.current = 0;
    herdVelRef.current = 0;
    kbVelRef.current = 0;
    pointerActiveRef.current = false;
    membersRef.current = initialHerd.map((m) => ({ ...m }));
    squadRef.current = startingSquad;
    peakSquadRef.current = startingSquad;
    syncVisualMembers(startingSquad);
    stageRef.current = 1;
    stageDistRef.current = 0;
    scrollRef.current = 0;
    carrotsRef.current = 0;
    xpRef.current = 0;
    defeatedCountRef.current = 0;
    fireBoostTimerRef.current = 0;
    fireCooldownRef.current = 0.08;
    waveTimerRef.current = 0.85;
    waveCountRef.current = 0;
    bossSpawnedRef.current = false;
    bossSummonTimerRef.current = 3.2;
    bossGateTimerRef.current = 4.4;
    stageClearCooldownRef.current = 0;
    const squadPowerScale = 1 + Math.max(0, startingSquad - 8) * 0.032;
    const initGnomeHp = Math.round(64 * squadPowerScale);
    gatesRef.current = [createGatePair(nextIdRef.current++, 1, 0)];
    enemiesRef.current = [
      {
        id: nextIdRef.current++,
        kind: 'gnome',
        u: -0.46,
        z: 0.24,
        hp: initGnomeHp,
        maxHp: initGnomeHp,
        hitFlash: 0,
        phase: 0.3,
        defeated: false,
        rewardCarrots: 12,
        speed: 0.16,
      },
      {
        id: nextIdRef.current++,
        kind: 'gnome',
        u: 0.0,
        z: 0.28,
        hp: initGnomeHp,
        maxHp: initGnomeHp,
        hitFlash: 0,
        phase: 1.1,
        defeated: false,
        rewardCarrots: 12,
        speed: 0.16,
      },
      {
        id: nextIdRef.current++,
        kind: 'gnome',
        u: 0.46,
        z: 0.24,
        hp: initGnomeHp,
        maxHp: initGnomeHp,
        hitFlash: 0,
        phase: 1.9,
        defeated: false,
        rewardCarrots: 12,
        speed: 0.16,
      },
    ];
    shotsRef.current = [];
    particlesRef.current = [];
    floatsRef.current = [];
    shakeRef.current = 0;

    setStageNum(1);
    setSquadCount(startingSquad);
    setCarrotsEarned(0);
    setXpEarned(0);
    setStageProgress(0);
    setEndReason('victory');
    setPhase('playing');
    showBanner(`STAGE 1 · ${STAGE_CHAPTERS[0].name.toUpperCase()}!`, 1.4);
  }, [initialHerd, showBanner, startingSquad, syncVisualMembers]);

  // Keyboard listener (fast A/D, ArrowLeft/ArrowRight, P to pause/resume, Space to start)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        handleCloseWithSave();
        return;
      }
      if (e.code === 'KeyP') {
        if (phase === 'playing') {
          e.preventDefault();
          pauseRun();
          return;
        }
        if (phase === 'paused') {
          e.preventDefault();
          resumeSavedRun();
          return;
        }
      }
      if (phase === 'ready' && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        if (loadPausedBrigadeRun()) {
          resumeSavedRun();
        } else {
          startRun();
        }
        return;
      }
      if (phase === 'ended' && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        startRun();
        return;
      }
      keysRef.current.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleCloseWithSave, pauseRun, phase, resumeSavedRun, startRun]);

  // Pointer / touch / hover steering — ultra-agile!
  const updateTargetFromClientX = useCallback((clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const normX = (clientX - rect.left) / rect.width; // 0..1
    // Map full playable bridge area smoothly to [-0.74, 0.74]
    const mappedU = ((normX - 0.5) / 0.38) * 0.74;
    targetURef.current = Math.max(-0.74, Math.min(0.74, mappedU));
  }, []);

  // Full-screen 3D renderer (drawing only — gameplay stays in the loop below)
  useEffect(() => {
    const el = stageElRef.current;
    if (!el) return;
    const lowPower =
      window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600;
    let sc: BrigadeScene | null = null;
    try {
      sc = createBrigadeScene(el, { lowPower });
    } catch {
      sc = null;
    }
    sceneRef.current = sc;
    const ro = new ResizeObserver(() => sc?.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      sceneRef.current = null;
      sc?.dispose();
    };
  }, []);

  // Main Simulation Loop (+ overlay drawing for badges, sparkles & floating text)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const lowPowerDevice =
      window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600;
    const dpr = Math.min(window.devicePixelRatio || 1, lowPowerDevice ? 1.35 : 2);
    const fitOverlay = () => {
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    fitOverlay();
    // logical (old 2D bridge) coords -> 3D anchor, so effects spawned by the
    // simulation appear exactly where things are in the 3D scene
    const anchors = new WeakMap<object, { X: number; Z: number; H: number }>();
    const anchorFor = (o: object, x0: number, y0: number, height: number) => {
      let a = anchors.get(o);
      if (!a) {
        const t = Math.max(0, Math.min(1.15, (y0 - HORIZON_Y) / (BOTTOM_Y - HORIZON_Y)));
        const zz = Math.pow(t, 1 / 1.48);
        const halfW = 54 + (192 - 54) * t;
        const uu = (x0 - LOGICAL_W * 0.5) / halfW;
        const w = sceneRef.current?.toWorld(uu, zz, PLAYER_Z) ?? { x: 0, z: 0 };
        a = { X: w.x, Z: w.z, H: halfW };
        anchors.set(o, a);
      }
      const pr = sceneRef.current?.project(a.X, height, a.Z);
      if (!pr) return null;
      const k = Math.min(2.4, pr.ppm / (a.H / TRACK_HALF));
      return { x: pr.x, y: pr.y, k };
    };

    let rafId = 0;
    let lastTs = performance.now();
    let hudSyncAccum = 0;

    const spawnBurst = (x: number, y: number, color: string, countIn = 8) => {
      const count = lowPowerDevice ? Math.ceil(countIn * 0.5) : countIn;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const spd = 48 + Math.random() * 115;
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 26,
          color,
          size: 2.5 + Math.random() * 3.5,
          age: 0,
          maxAge: 0.34 + Math.random() * 0.22,
          kind: 'spark',
        });
      }
      particlesRef.current.push({
        x,
        y,
        vx: 0,
        vy: 0,
        color,
        size: 10,
        age: 0,
        maxAge: 0.24,
        kind: 'ring',
      });
    };

    const spawnFloat = (x: number, y: number, text: string, color: string, scale = 1) => {
      floatsRef.current.push({ x, y, text, color, age: 0, maxAge: 0.85, scale });
    };

    const finishGame = (reason: 'victory' | 'defeat') => {
      clearPausedBrigadeRun();
      setPausedSnapshot(null);
      const stagesCleared = Math.max(0, stageRef.current - (reason === 'victory' ? 0 : 1));
      const totalScore = Math.max(
        25,
        Math.round(carrotsRef.current + defeatedCountRef.current * 14 + stagesCleared * 180 + peakSquadRef.current * 4),
      );
      const totalXp = Math.max(20, Math.round(xpRef.current + stagesCleared * 45));
      const bonusCarrots = Math.max(2, Math.floor(carrotsRef.current / 14) + stagesCleared * 4);
      setEndReason(reason);
      setFinalStats({
        score: totalScore,
        xp: totalXp,
        bonusCarrots,
        stagesCleared,
        peakSquad: peakSquadRef.current,
        defeatedCount: defeatedCountRef.current,
      });
      setPhase('ended');
      if (reason === 'victory') {
        bunnyAudio.playRescueChime();
      } else {
        bunnyAudio.playInteract();
      }
      onFinishRun(totalScore, totalXp, bonusCarrots, stagesCleared);
    };

    const drawSceneryAndBridge = (timeSec: number, scroll: number) => {
      const chapter = STAGE_CHAPTERS[(stageRef.current - 1) % STAGE_CHAPTERS.length];
      // 1. Warm sunlit sky gradient tinted by current Stage Chapter
      const sky = ctx.createLinearGradient(0, 0, 0, HORIZON_Y + 34);
      sky.addColorStop(0, chapter.skyTop);
      sky.addColorStop(0.65, chapter.skyMid);
      sky.addColorStop(1, '#e8f7df');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, LOGICAL_W, HORIZON_Y + 34);

      // Soft storybook clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 140 + timeSec * 7) % (LOGICAL_W + 90)) - 45;
        const cy = 26 + (i % 2) * 16;
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.arc(cx + 18, cy - 4, 22, 0, Math.PI * 2);
        ctx.arc(cx + 38, cy + 1, 16, 0, Math.PI * 2);
        ctx.fill();
      }

      // Distant rolling sunlit hills
      ctx.fillStyle = chapter.bankTop;
      ctx.beginPath();
      ctx.moveTo(0, HORIZON_Y + 12);
      ctx.quadraticCurveTo(95, HORIZON_Y - 22, 190, HORIZON_Y + 4);
      ctx.quadraticCurveTo(285, HORIZON_Y - 18, 390, HORIZON_Y + 6);
      ctx.quadraticCurveTo(445, HORIZON_Y - 12, LOGICAL_W, HORIZON_Y + 8);
      ctx.lineTo(LOGICAL_W, HORIZON_Y + 30);
      ctx.lineTo(0, HORIZON_Y + 30);
      ctx.closePath();
      ctx.fill();

      // 2. Lush grassy meadow banks background below horizon
      const bankGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, LOGICAL_H);
      bankGrad.addColorStop(0, chapter.bankTop);
      bankGrad.addColorStop(0.5, chapter.bankTop);
      bankGrad.addColorStop(1, chapter.bankBot);
      ctx.fillStyle = bankGrad;
      ctx.fillRect(0, HORIZON_Y, LOGICAL_W, LOGICAL_H - HORIZON_Y);

      // 3. Sparkling babbling brook flanking both sides of the bridge
      const drawBrookSide = (side: -1 | 1) => {
        const pTop = projectBridge(side * 1.16, 0.02);
        const pBot = projectBridge(side * 1.16, 1.06);
        const pOuterTop = projectBridge(side * 1.95, 0.02);
        const pOuterBot = projectBridge(side * 2.1, 1.06);

        const waterGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, LOGICAL_H);
        waterGrad.addColorStop(0, '#78c9e8');
        waterGrad.addColorStop(0.5, '#4eb0dc');
        waterGrad.addColorStop(1, '#3693c4');
        ctx.fillStyle = waterGrad;
        ctx.beginPath();
        ctx.moveTo(pTop.x, pTop.y);
        ctx.lineTo(pOuterTop.x, pOuterTop.y);
        ctx.lineTo(pOuterBot.x, pOuterBot.y);
        ctx.lineTo(pBot.x, pBot.y);
        ctx.closePath();
        ctx.fill();

        // Shoreline grass highlight rim
        ctx.strokeStyle = '#9fe07d';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(pOuterTop.x, pOuterTop.y);
        ctx.lineTo(pOuterBot.x, pOuterBot.y);
        ctx.stroke();

        // Animated water shimmer ripples
        ctx.strokeStyle = 'rgba(230, 250, 255, 0.55)';
        for (let r = 0; r < 9; r++) {
          const rz = ((r / 9) + scroll * 0.48) % 1;
          if (rz < 0.04) continue;
          const rp = projectBridge(side * (1.42 + Math.sin(r * 2.3) * 0.14), rz);
          ctx.lineWidth = Math.max(1, 2.2 * rp.scale);
          ctx.beginPath();
          ctx.moveTo(rp.x - 10 * rp.scale, rp.y);
          ctx.quadraticCurveTo(rp.x, rp.y - 2.5 * rp.scale, rp.x + 12 * rp.scale, rp.y);
          ctx.stroke();
        }
      };
      drawBrookSide(-1);
      drawBrookSide(1);

      // 4. Scrolling side trees, bushes, flowers & arched side wooden footbridges
      for (let i = 0; i < 6; i++) {
        const z = ((i / 6) + scroll * 0.42) % 1;
        if (z < 0.04) continue;

        // Occasional arched wooden side footbridges crossing the brook!
        if (i % 3 === 1) {
          for (const side of [-1, 1] as const) {
            const inner = projectBridge(side * 1.12, z);
            const outer = projectBridge(side * 1.98, z);
            const s = inner.scale;
            ctx.save();
            ctx.strokeStyle = '#7d502d';
            ctx.fillStyle = '#b9824f';
            ctx.lineWidth = Math.max(1.5, 3 * s);
            const midX = (inner.x + outer.x) * 0.5;
            const archY = inner.y - 14 * s;
            // Arch plank
            ctx.beginPath();
            ctx.moveTo(inner.x, inner.y + 4 * s);
            ctx.quadraticCurveTo(midX, archY, outer.x, outer.y + 4 * s);
            ctx.lineTo(outer.x, outer.y + 13 * s);
            ctx.quadraticCurveTo(midX, archY + 10 * s, inner.x, inner.y + 13 * s);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            // Handrail
            ctx.beginPath();
            ctx.moveTo(inner.x, inner.y - 10 * s);
            ctx.quadraticCurveTo(midX, archY - 14 * s, outer.x, outer.y - 10 * s);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Lush trees & wildflower bushes on outer riverbanks
        for (const side of [-1, 1] as const) {
          const p = projectBridge(side * (2.28 + ((i + (side > 0 ? 1 : 0)) % 2) * 0.25), z);
          const s = p.scale;
          if (p.x < -75 || p.x > LOGICAL_W + 75) continue;
          // Trunk
          ctx.fillStyle = '#6f482b';
          ctx.fillRect(p.x - 7 * s, p.y - 46 * s, 14 * s, 50 * s);
          // Canopy puffs
          ctx.fillStyle = '#3d8335';
          ctx.beginPath();
          ctx.arc(p.x - 16 * s, p.y - 52 * s, 24 * s, 0, Math.PI * 2);
          ctx.arc(p.x + 15 * s, p.y - 50 * s, 23 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#5eb048';
          ctx.beginPath();
          ctx.arc(p.x, p.y - 68 * s, 29 * s, 0, Math.PI * 2);
          ctx.fill();
          // Bright sunlit crown
          ctx.fillStyle = '#89d45d';
          ctx.beginPath();
          ctx.arc(p.x - 6 * s, p.y - 76 * s, 14 * s, 0, Math.PI * 2);
          ctx.fill();

          // Bank wildflower cluster
          const f = projectBridge(side * 2.02, z);
          ctx.fillStyle = i % 2 === 0 ? '#ffe96e' : '#ff9cc4';
          ctx.beginPath();
          ctx.arc(f.x, f.y + 2 * s, 3.6 * s, 0, Math.PI * 2);
          ctx.arc(f.x + side * 7 * s, f.y + 6 * s, 3 * s, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 5. Main Wooden Plank Bridge Deck (3D Trapezoid)
      const topL = projectBridge(-1, 0);
      const topR = projectBridge(1, 0);
      const botL = projectBridge(-1, 1.08);
      const botR = projectBridge(1, 1.08);

      const deckGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, LOGICAL_H);
      deckGrad.addColorStop(0, '#c89b6e');
      deckGrad.addColorStop(0.5, '#ba8858');
      deckGrad.addColorStop(1, '#a97748');
      ctx.fillStyle = deckGrad;
      ctx.beginPath();
      ctx.moveTo(topL.x, topL.y);
      ctx.lineTo(topR.x, topR.y);
      ctx.lineTo(botR.x, botR.y);
      ctx.lineTo(botL.x, botL.y);
      ctx.closePath();
      ctx.fill();

      // Perspective horizontal wooden planks scrolling smoothly toward camera
      const plankCount = 20;
      for (let i = 0; i < plankCount; i++) {
        const pz = ((i / plankCount) + scroll * 0.72) % 1;
        const pL = projectBridge(-1, pz);
        const pR = projectBridge(1, pz);
        // Subtle plank shade variation
        ctx.strokeStyle = 'rgba(84, 51, 24, 0.34)';
        ctx.lineWidth = Math.max(1, 2.2 * pL.scale);
        ctx.beginPath();
        ctx.moveTo(pL.x, pL.y);
        ctx.lineTo(pR.x, pR.y);
        ctx.stroke();

        // Warm top bevel highlight
        ctx.strokeStyle = 'rgba(246, 214, 170, 0.2)';
        ctx.lineWidth = Math.max(0.7, 1.2 * pL.scale);
        ctx.beginPath();
        ctx.moveTo(pL.x, pL.y + 1.5 * pL.scale);
        ctx.lineTo(pR.x, pR.y + 1.5 * pL.scale);
        ctx.stroke();
      }

      // Center soft lane guide sheen
      ctx.strokeStyle = 'rgba(255, 236, 198, 0.16)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 12]);
      ctx.beginPath();
      ctx.moveTo(LOGICAL_W * 0.5, HORIZON_Y + 6);
      ctx.lineTo(LOGICAL_W * 0.5, LOGICAL_H);
      ctx.stroke();
      ctx.setLineDash([]);

      // 6. Stone Parapet Walls on left & right edges of the bridge
      for (const side of [-1, 1] as const) {
        const innerTop = projectBridge(side * 1.0, 0);
        const outerTop = projectBridge(side * 1.17, 0);
        const innerBot = projectBridge(side * 1.0, 1.08);
        const outerBot = projectBridge(side * 1.17, 1.08);

        // Wall inner drop shadow on wood deck
        ctx.fillStyle = 'rgba(54, 34, 16, 0.22)';
        ctx.beginPath();
        ctx.moveTo(innerTop.x, innerTop.y);
        ctx.lineTo(innerTop.x - side * 8, innerTop.y);
        ctx.lineTo(innerBot.x - side * 18, innerBot.y);
        ctx.lineTo(innerBot.x, innerBot.y);
        ctx.closePath();
        ctx.fill();

        // Stone wall top cap
        const stoneGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, LOGICAL_H);
        stoneGrad.addColorStop(0, '#d8d5cc');
        stoneGrad.addColorStop(0.5, '#c2beb3');
        stoneGrad.addColorStop(1, '#aba79c');
        ctx.fillStyle = stoneGrad;
        ctx.beginPath();
        ctx.moveTo(innerTop.x, innerTop.y - 6);
        ctx.lineTo(outerTop.x, outerTop.y - 6);
        ctx.lineTo(outerBot.x, outerBot.y - 18);
        ctx.lineTo(innerBot.x, innerBot.y - 18);
        ctx.closePath();
        ctx.fill();

        // Stone wall inner side face
        ctx.fillStyle = '#8f8b80';
        ctx.beginPath();
        ctx.moveTo(innerTop.x, innerTop.y - 6);
        ctx.lineTo(innerBot.x, innerBot.y - 18);
        ctx.lineTo(innerBot.x, innerBot.y + 2);
        ctx.lineTo(innerTop.x, innerTop.y + 1);
        ctx.closePath();
        ctx.fill();

        // Perspective stone block mortar divisions
        const blockCount = 15;
        ctx.strokeStyle = 'rgba(78, 74, 65, 0.45)';
        for (let b = 0; b < blockCount; b++) {
          const bz = ((b / blockCount) + scroll * 0.72) % 1;
          const pIn = projectBridge(side * 1.0, bz);
          const pOut = projectBridge(side * 1.17, bz);
          const wallH = 6 + 12 * Math.pow(bz, 1.48);
          ctx.lineWidth = Math.max(1, 1.8 * pIn.scale);
          ctx.beginPath();
          ctx.moveTo(pIn.x, pIn.y - wallH);
          ctx.lineTo(pOut.x, pOut.y - wallH);
          ctx.moveTo(pIn.x, pIn.y - wallH);
          ctx.lineTo(pIn.x, pIn.y);
          ctx.stroke();
        }
      }
    };

    const getGateSwayOffset = (gate: GatePair, timeSec: number): number => {
      if (!gate.swayAmp) return 0;
      return Math.sin(timeSec * 2.4 + (gate.swayPhase ?? 0)) * gate.swayAmp;
    };

    const drawGate = (gate: GatePair, timeSec: number) => {
      const sway = getGateSwayOffset(gate, timeSec);
      const renderSide = (opt: GateOption, side: -1 | 1) => {
        const centerU = side * 0.5 + sway;
        const p = projectBridge(centerU, gate.z);
        const s = p.scale;
        const w = 132 * s;
        const h = 104 * s;
        const x = p.x;
        const y = p.y;

        ctx.save();
        // Soft ground glow under gate
        ctx.fillStyle = opt.positive
          ? 'rgba(92, 214, 255, 0.28)'
          : 'rgba(255, 92, 92, 0.28)';
        ctx.beginPath();
        ctx.ellipse(x, y + 3 * s, w * 0.56, 12 * s, 0, 0, Math.PI * 2);
        ctx.fill();

        // Glowing portal energy curtain
        const pulse = 0.88 + Math.sin(timeSec * 6 + side) * 0.1;
        const grad = ctx.createLinearGradient(x, y - h, x, y);
        if (opt.positive) {
          grad.addColorStop(0, `rgba(116, 224, 255, ${0.86 * pulse})`);
          grad.addColorStop(0.55, `rgba(56, 152, 232, ${0.78 * pulse})`);
          grad.addColorStop(1, `rgba(130, 234, 255, ${0.42 * pulse})`);
        } else {
          grad.addColorStop(0, `rgba(255, 130, 118, ${0.86 * pulse})`);
          grad.addColorStop(0.55, `rgba(218, 58, 66, ${0.78 * pulse})`);
          grad.addColorStop(1, `rgba(255, 120, 108, ${0.42 * pulse})`);
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(x - w * 0.44, y);
        ctx.lineTo(x - w * 0.44, y - h * 0.65);
        ctx.quadraticCurveTo(x, y - h * 1.06, x + w * 0.44, y - h * 0.65);
        ctx.lineTo(x + w * 0.44, y);
        ctx.closePath();
        ctx.fill();

        // Inner icy rim glow
        ctx.strokeStyle = opt.positive ? '#d9f9ff' : '#ffd8d6';
        ctx.lineWidth = Math.max(1.5, 3.2 * s);
        ctx.stroke();

        // Carved wooden vine arch posts
        ctx.strokeStyle = opt.positive ? '#6d4726' : '#572222';
        ctx.lineWidth = Math.max(2.5, 7 * s);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - w * 0.48, y + 2 * s);
        ctx.lineTo(x - w * 0.48, y - h * 0.67);
        ctx.quadraticCurveTo(x, y - h * 1.12, x + w * 0.48, y - h * 0.67);
        ctx.lineTo(x + w * 0.48, y + 2 * s);
        ctx.stroke();

        // Glowing clover emblem on top of positive gates
        if (opt.positive) {
          const cy = y - h * 0.92;
          ctx.fillStyle = '#7bf0ff';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1, 1.5 * s);
          for (let k = 0; k < 4; k++) {
            const ang = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
            ctx.beginPath();
            ctx.arc(x + Math.cos(ang) * 7 * s, cy + Math.sin(ang) * 7 * s, 6.2 * s, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        // Bold crisp multiplier text
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(18, 44, 72, 0.72)';
        ctx.shadowBlur = lowPowerDevice ? 0 : 5 * s;
        ctx.font = `900 ${Math.max(10, Math.round(30 * s))}px "Fredoka", "Nunito", system-ui, sans-serif`;
        ctx.fillText(opt.labelTop, x, y - h * 0.46);
        ctx.font = `800 ${Math.max(7, Math.round(13 * s))}px "Nunito", system-ui, sans-serif`;
        ctx.fillText(opt.labelBottom, x, y - h * 0.2);
        ctx.restore();
      };

      if (!gate.leftTriggered) renderSide(gate.left, -1);
      if (!gate.rightTriggered) renderSide(gate.right, 1);
    };

    const drawEnemy = (enemy: EnemyEntity, timeSec: number) => {
      const p = projectBridge(enemy.u, enemy.z);
      const s = p.scale;
      const x = p.x;
      const y = p.y;
      const wobble = Math.sin(timeSec * 8 + enemy.phase) * 3.5 * s;

      ctx.save();
      // Contact shadow
      const shadowW =
        enemy.kind === 'badger'
          ? 60 * s
          : enemy.kind === 'brute'
            ? 38 * s
            : enemy.kind === 'mole'
              ? 36 * s
              : enemy.kind === 'barrel'
                ? 28 * s
                : 24 * s;
      ctx.fillStyle = 'rgba(42, 26, 12, 0.32)';
      ctx.beginPath();
      ctx.ellipse(x, y + 3 * s, shadowW, shadowW * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      if (enemy.kind === 'barrel') {
        const bob = Math.abs(Math.sin(timeSec * 5 + enemy.phase)) * 3 * s;
        // Glowing golden bonus carrot crate!
        ctx.fillStyle = 'rgba(255, 220, 96, 0.32)';
        ctx.beginPath();
        ctx.arc(x, y - 22 * s - bob, 26 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = enemy.hitFlash > 0 ? '#fff7d6' : '#c9823c';
        ctx.strokeStyle = '#6f4019';
        ctx.lineWidth = Math.max(1.5, 2.5 * s);
        ctx.beginPath();
        ctx.roundRect(x - 19 * s, y - 40 * s - bob, 38 * s, 36 * s, 7 * s);
        ctx.fill();
        ctx.stroke();
        // Horizontal iron/gold bands
        ctx.fillStyle = '#f2c14e';
        ctx.fillRect(x - 19 * s, y - 33 * s - bob, 38 * s, 4.5 * s);
        ctx.fillRect(x - 19 * s, y - 16 * s - bob, 38 * s, 4.5 * s);
        // Cute carrot emblem on crate
        ctx.fillStyle = '#ff7b24';
        ctx.beginPath();
        ctx.moveTo(x, y - 18 * s - bob);
        ctx.lineTo(x + 6 * s, y - 29 * s - bob);
        ctx.lineTo(x - 6 * s, y - 29 * s - bob);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#48c759';
        ctx.beginPath();
        ctx.arc(x, y - 30.5 * s - bob, 3.2 * s, 0, Math.PI * 2);
        ctx.fill();
      } else if (enemy.kind === 'brute') {
        // Armored Badger Bruiser (Stage 2+ heavy charger)
        const stomp = Math.abs(Math.sin(timeSec * 9.5 + enemy.phase)) * 5 * s;
        ctx.fillStyle = enemy.hitFlash > 0 ? '#fff2cc' : '#5f4b44';
        ctx.beginPath();
        ctx.ellipse(x, y - 24 * s - stomp, 26 * s, 23 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        // Iron shoulder armor plates
        ctx.fillStyle = '#8b99a8';
        ctx.beginPath();
        ctx.ellipse(x - 21 * s, y - 34 * s - stomp, 9 * s, 11 * s, -0.25, 0, Math.PI * 2);
        ctx.ellipse(x + 21 * s, y - 34 * s - stomp, 9 * s, 11 * s, 0.25, 0, Math.PI * 2);
        ctx.fill();
        // Head + Viking/iron helmet
        ctx.fillStyle = '#f0ece4';
        ctx.beginPath();
        ctx.arc(x, y - 47 * s - stomp, 16 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2d2a29';
        ctx.beginPath();
        ctx.ellipse(x - 7 * s, y - 47 * s - stomp, 5 * s, 8 * s, 0.12, 0, Math.PI * 2);
        ctx.ellipse(x + 7 * s, y - 47 * s - stomp, 5 * s, 8 * s, -0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff6b4a';
        ctx.beginPath();
        ctx.arc(x - 6.5 * s, y - 47 * s - stomp, 2.4 * s, 0, Math.PI * 2);
        ctx.arc(x + 6.5 * s, y - 47 * s - stomp, 2.4 * s, 0, Math.PI * 2);
        ctx.fill();
        // Helmet dome
        ctx.fillStyle = enemy.hitFlash > 0 ? '#ffffff' : '#6c7c8c';
        ctx.beginPath();
        ctx.arc(x, y - 51 * s - stomp, 17 * s, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f2c14e';
        ctx.fillRect(x - 17 * s, y - 53 * s - stomp, 34 * s, 4 * s);
      } else if (enemy.kind === 'gnome') {
        const bounce = Math.abs(Math.sin(timeSec * 8 + enemy.phase)) * 4 * s;
        // Boots
        ctx.fillStyle = '#4e321e';
        ctx.beginPath();
        ctx.ellipse(x - 8 * s, y - 1 * s, 6 * s, 4 * s, 0, 0, Math.PI * 2);
        ctx.ellipse(x + 8 * s, y - 1 * s, 6 * s, 4 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        // Blue tunic
        ctx.fillStyle = enemy.hitFlash > 0 ? '#fff2cc' : '#3a7bb8';
        ctx.beginPath();
        ctx.ellipse(x, y - 18 * s - bounce, 17 * s, 17 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        // Belt
        ctx.fillStyle = '#57361f';
        ctx.fillRect(x - 16 * s, y - 14 * s - bounce, 32 * s, 4.5 * s);
        ctx.fillStyle = '#f2c94c';
        ctx.fillRect(x - 4 * s, y - 14.5 * s - bounce, 8 * s, 5.5 * s);
        // Face
        ctx.fillStyle = '#f7c7a2';
        ctx.beginPath();
        ctx.arc(x, y - 34 * s - bounce, 12 * s, 0, Math.PI * 2);
        ctx.fill();
        // Fluffy white beard
        ctx.fillStyle = '#f5f5f2';
        ctx.beginPath();
        ctx.moveTo(x - 12 * s, y - 32 * s - bounce);
        ctx.quadraticCurveTo(x, y - 12 * s - bounce, x + 12 * s, y - 32 * s - bounce);
        ctx.closePath();
        ctx.fill();
        // Big bulbous nose
        ctx.fillStyle = '#eb9b78';
        ctx.beginPath();
        ctx.arc(x, y - 33 * s - bounce, 4.2 * s, 0, Math.PI * 2);
        ctx.fill();
        // Grumpy eyes & brows
        ctx.fillStyle = '#241a14';
        ctx.beginPath();
        ctx.arc(x - 4.5 * s, y - 37 * s - bounce, 1.8 * s, 0, Math.PI * 2);
        ctx.arc(x + 4.5 * s, y - 37 * s - bounce, 1.8 * s, 0, Math.PI * 2);
        ctx.fill();
        // Pointy red gnome hat
        ctx.fillStyle = enemy.hitFlash > 0 ? '#ffffff' : '#d63e34';
        ctx.beginPath();
        ctx.moveTo(x - 15 * s, y - 40 * s - bounce);
        ctx.quadraticCurveTo(x + wobble * 0.4, y - 72 * s - bounce, x + 15 * s, y - 40 * s - bounce);
        ctx.closePath();
        ctx.fill();
      } else if (enemy.kind === 'mole') {
        // Dirt mound
        ctx.fillStyle = '#735032';
        ctx.beginPath();
        ctx.ellipse(x, y - 3 * s, 32 * s, 12 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#8b6340';
        for (let k = -2; k <= 2; k++) {
          ctx.beginPath();
          ctx.arc(x + k * 10 * s, y - 6 * s + Math.abs(k) * 1.5 * s, 7.5 * s, 0, Math.PI * 2);
          ctx.fill();
        }
        // Round mole body popping out
        const pop = Math.sin(timeSec * 5 + enemy.phase) * 3 * s;
        ctx.fillStyle = enemy.hitFlash > 0 ? '#fff2cc' : '#8d6e56';
        ctx.beginPath();
        ctx.ellipse(x, y - 22 * s - pop, 20 * s, 21 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        // Light belly & snout
        ctx.fillStyle = '#d8b79a';
        ctx.beginPath();
        ctx.ellipse(x, y - 16 * s - pop, 12 * s, 11 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e79aa6';
        ctx.beginPath();
        ctx.ellipse(x, y - 24 * s - pop, 5.5 * s, 4 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        // Buck teeth & grumpy eyes
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 4 * s, y - 19 * s - pop, 3.6 * s, 4.5 * s);
        ctx.fillRect(x + 0.6 * s, y - 19 * s - pop, 3.6 * s, 4.5 * s);
        ctx.fillStyle = '#1f1612';
        ctx.beginPath();
        ctx.arc(x - 7 * s, y - 30 * s - pop, 2.3 * s, 0, Math.PI * 2);
        ctx.arc(x + 7 * s, y - 30 * s - pop, 2.3 * s, 0, Math.PI * 2);
        ctx.fill();
        // Little claws
        ctx.fillStyle = '#f2cab0';
        ctx.beginPath();
        ctx.arc(x - 20 * s, y - 12 * s, 5.5 * s, 0, Math.PI * 2);
        ctx.arc(x + 20 * s, y - 12 * s, 5.5 * s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // GIANT BOSS BADGER!
        const stomp = Math.abs(Math.sin(timeSec * 5.2)) * 5 * s;
        // Outstretched arms
        ctx.fillStyle = enemy.hitFlash > 0 ? '#fff4d6' : '#536d8a';
        ctx.beginPath();
        ctx.ellipse(x - 46 * s, y - 48 * s - stomp, 18 * s, 10 * s, -0.35, 0, Math.PI * 2);
        ctx.ellipse(x + 46 * s, y - 48 * s - stomp, 18 * s, 10 * s, 0.35, 0, Math.PI * 2);
        ctx.fill();
        // Big paws
        ctx.fillStyle = '#2c2928';
        ctx.beginPath();
        ctx.arc(x - 62 * s, y - 44 * s - stomp, 9 * s, 0, Math.PI * 2);
        ctx.arc(x + 62 * s, y - 44 * s - stomp, 9 * s, 0, Math.PI * 2);
        ctx.fill();
        // Huge round badger torso in leather tunic
        ctx.fillStyle = enemy.hitFlash > 0 ? '#fff2cc' : '#8c5c37';
        ctx.beginPath();
        ctx.ellipse(x, y - 34 * s - stomp, 42 * s, 34 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        // Fur collar
        ctx.fillStyle = '#dfc39a';
        ctx.beginPath();
        ctx.ellipse(x, y - 57 * s - stomp, 34 * s, 12 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        // Iconic striped badger head
        ctx.fillStyle = '#f5f2ec';
        ctx.beginPath();
        ctx.ellipse(x, y - 74 * s - stomp, 32 * s, 26 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        // Ears
        ctx.fillStyle = '#2d2a29';
        ctx.beginPath();
        ctx.arc(x - 24 * s, y - 94 * s - stomp, 9 * s, 0, Math.PI * 2);
        ctx.arc(x + 24 * s, y - 94 * s - stomp, 9 * s, 0, Math.PI * 2);
        ctx.fill();
        // Bold black badger stripes across eyes
        ctx.fillStyle = '#2c2928';
        ctx.beginPath();
        ctx.ellipse(x - 14 * s, y - 76 * s - stomp, 10 * s, 15 * s, 0.16, 0, Math.PI * 2);
        ctx.ellipse(x + 14 * s, y - 76 * s - stomp, 10 * s, 15 * s, -0.16, 0, Math.PI * 2);
        ctx.fill();
        // Glowing yellow fierce eyes
        ctx.fillStyle = '#ffdb58';
        ctx.beginPath();
        ctx.arc(x - 12 * s, y - 76 * s - stomp, 4 * s, 0, Math.PI * 2);
        ctx.arc(x + 12 * s, y - 76 * s - stomp, 4 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1c1512';
        ctx.beginPath();
        ctx.arc(x - 12 * s, y - 76 * s - stomp, 2 * s, 0, Math.PI * 2);
        ctx.arc(x + 12 * s, y - 76 * s - stomp, 2 * s, 0, Math.PI * 2);
        ctx.fill();
        // Snout & frown
        ctx.fillStyle = '#241e1c';
        ctx.beginPath();
        ctx.ellipse(x, y - 65 * s - stomp, 8 * s, 5.5 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3b2419';
        ctx.lineWidth = Math.max(1.5, 3 * s);
        ctx.beginPath();
        ctx.arc(x, y - 54 * s - stomp, 9 * s, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }

      // Crisp HP bar floating overhead
      const barY =
        enemy.kind === 'badger'
          ? y - 118 * s
          : enemy.kind === 'brute'
            ? y - 78 * s
            : enemy.kind === 'barrel'
              ? y - 52 * s
              : enemy.kind === 'mole'
                ? y - 56 * s
                : y - 76 * s;
      const barW = (enemy.kind === 'badger' ? 114 : enemy.kind === 'brute' ? 68 : 52) * s;
      const barH = Math.max(5, (enemy.kind === 'badger' ? 11 : 7) * s);
      const ratio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));

      ctx.fillStyle = 'rgba(34, 20, 14, 0.8)';
      ctx.beginPath();
      ctx.roundRect(x - barW * 0.5 - 1.5, barY - 1.5, barW + 3, barH + 3, 5);
      ctx.fill();

      ctx.fillStyle =
        enemy.kind === 'barrel'
          ? '#f5b82e'
          : enemy.kind === 'badger'
            ? '#e8413a'
            : enemy.kind === 'brute'
              ? '#d9483b'
              : '#ef5647';
      ctx.beginPath();
      ctx.roundRect(x - barW * 0.5, barY, barW * ratio, barH, 4);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.max(9, Math.round((enemy.kind === 'badger' ? 16 : 12) * s))}px "Fredoka", "Nunito", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.strokeStyle = 'rgba(28, 16, 10, 0.88)';
      ctx.lineWidth = 3;
      const hpText = Math.ceil(enemy.hp).toLocaleString();
      ctx.strokeText(hpText, x, barY - 2);
      ctx.fillText(hpText, x, barY - 2);
      ctx.restore();
    };

    const drawHerd = (timeSec: number) => {
      // Draw from farthest back-to-front so foreground bunnies overlap cleanly
      const sorted = [...membersRef.current].sort((a, b) => a.offsetZ - b.offsetZ);
      for (const m of sorted) {
        const bu = Math.max(-0.82, Math.min(0.82, herdURef.current + m.offsetU));
        const bz = PLAYER_Z + m.offsetZ;
        const p = projectBridge(bu, bz);
        const s = p.scale * (m.isLeader ? 1.12 : m.isBaby ? 0.82 : 0.9);
        const hop = Math.abs(Math.sin(timeSec * 12.5 + m.phase)) * 8.5 * s;
        const x = p.x;
        const y = p.y;

        ctx.save();
        // Ground contact shadow
        ctx.fillStyle = 'rgba(46, 28, 14, 0.34)';
        ctx.beginPath();
        ctx.ellipse(x, y + 3 * s, 14 * s, 5.5 * s, 0, 0, Math.PI * 2);
        ctx.fill();

        // Bunny back-view body
        ctx.fillStyle = m.fur;
        ctx.beginPath();
        ctx.ellipse(x, y - 12 * s - hop, 11.5 * s, 13 * s, 0, 0, Math.PI * 2);
        ctx.fill();

        // Scarf wrap around neck
        ctx.fillStyle = m.scarf;
        ctx.beginPath();
        ctx.ellipse(x, y - 22 * s - hop, 10.5 * s, 4.2 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        if (m.isLeader) {
          // Fluttering scarf tail
          ctx.beginPath();
          ctx.moveTo(x + 4 * s, y - 21 * s - hop);
          ctx.lineTo(x + 12 * s, y - 12 * s - hop + Math.sin(timeSec * 14) * 2 * s);
          ctx.lineTo(x + 5 * s, y - 12 * s - hop);
          ctx.closePath();
          ctx.fill();
        }

        // Satchel on lead bunny
        if (m.isLeader && playerAppearance.packStyle !== 'none') {
          ctx.fillStyle =
            playerAppearance.packStyle === 'leaf_backpack'
              ? '#4db85c'
              : playerAppearance.packStyle === 'picnic_basket'
                ? '#d99a52'
                : '#b56e3d';
          ctx.beginPath();
          ctx.roundRect(x - 7.5 * s, y - 18 * s - hop, 15 * s, 11 * s, 4 * s);
          ctx.fill();
          ctx.strokeStyle = '#6f4222';
          ctx.lineWidth = 1.4 * s;
          ctx.stroke();
        }

        // Fluffy cotton tail!
        ctx.fillStyle = m.belly;
        ctx.beginPath();
        ctx.arc(x, y - 6 * s - hop, 5.6 * s, 0, Math.PI * 2);
        ctx.fill();

        // Round head
        ctx.fillStyle = m.fur;
        ctx.beginPath();
        ctx.arc(x, y - 29 * s - hop, 9.6 * s, 0, Math.PI * 2);
        ctx.fill();

        // Upright bunny ears
        const earSway = Math.sin(timeSec * 12 + m.phase) * 0.08;
        for (const side of [-1, 1] as const) {
          ctx.save();
          ctx.translate(x + side * 4.6 * s, y - 36 * s - hop);
          ctx.rotate(side * 0.14 + earSway);
          ctx.fillStyle = m.fur;
          ctx.beginPath();
          ctx.ellipse(0, -9 * s, 3.6 * s, 10.5 * s, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = m.earInner;
          ctx.beginPath();
          ctx.ellipse(0, -8.5 * s, 1.8 * s, 6.8 * s, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Lead bunny hat accent
        if (m.isLeader && playerAppearance.hatStyle !== 'none') {
          const hy = y - 37 * s - hop;
          if (playerAppearance.hatStyle === 'wizard') {
            ctx.fillStyle = '#4c3aa8';
            ctx.beginPath();
            ctx.moveTo(x - 10 * s, hy);
            ctx.lineTo(x, hy - 18 * s);
            ctx.lineTo(x + 10 * s, hy);
            ctx.closePath();
            ctx.fill();
          } else if (playerAppearance.hatStyle === 'straw') {
            ctx.fillStyle = '#f2cf74';
            ctx.beginPath();
            ctx.ellipse(x, hy + 1 * s, 13 * s, 4 * s, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(x, hy - 2 * s, 7.5 * s, Math.PI, 0);
            ctx.fill();
          } else if (playerAppearance.hatStyle === 'flower_crown') {
            ctx.fillStyle = '#53b859';
            ctx.beginPath();
            ctx.ellipse(x, hy, 10 * s, 3.5 * s, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ff85b3';
            ctx.beginPath();
            ctx.arc(x - 5 * s, hy - 1 * s, 3 * s, 0, Math.PI * 2);
            ctx.arc(x + 5 * s, hy - 1 * s, 3 * s, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffe56b';
            ctx.beginPath();
            ctx.arc(x, hy - 2 * s, 3 * s, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle =
              playerAppearance.hatStyle === 'mushroom_cap'
                ? '#e04848'
                : playerAppearance.hatStyle === 'beret'
                  ? '#d9456b'
                  : '#b67d46';
            ctx.beginPath();
            ctx.ellipse(x, hy - 1 * s, 10.5 * s, 5.5 * s, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    };

    const drawCarrotShot = (shot: CarrotShot) => {
      const p = projectBridge(shot.u, shot.z);
      const pTail = projectBridge(shot.u - shot.vu * 0.055, shot.z - shot.vz * 0.055);
      const s = p.scale;

      ctx.save();
      // Glowing golden motion streak behind carrot
      const streak = ctx.createLinearGradient(p.x, p.y, pTail.x, pTail.y);
      streak.addColorStop(0, shot.golden ? 'rgba(255, 232, 102, 0.92)' : 'rgba(255, 206, 106, 0.78)');
      streak.addColorStop(1, 'rgba(255, 206, 106, 0)');
      ctx.strokeStyle = streak;
      ctx.lineWidth = Math.max(2, 6.5 * s);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(pTail.x, pTail.y);
      ctx.stroke();

      // Carrot body pointing forward
      ctx.translate(p.x, p.y);
      ctx.fillStyle = shot.golden ? '#ffd347' : '#ff7e29';
      ctx.beginPath();
      ctx.moveTo(0, -10 * s);
      ctx.lineTo(4.5 * s, 6 * s);
      ctx.lineTo(-4.5 * s, 6 * s);
      ctx.closePath();
      ctx.fill();
      // Green leaf tuft
      ctx.fillStyle = '#4bc455';
      ctx.beginPath();
      ctx.arc(0, 7.5 * s, 3.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const timeSec = now * 0.001;

      if (bannerTimerRef.current > 0) {
        bannerTimerRef.current = Math.max(0, bannerTimerRef.current - dt);
        if (bannerTimerRef.current === 0) setBannerText(null);
      }

      if (phase === 'playing') {
        scrollRef.current += dt * (bossSpawnedRef.current ? 0.32 : 0.78);
        if (!bossSpawnedRef.current && stageClearCooldownRef.current <= 0) {
          stageDistRef.current += dt * 7.8;
        }
        if (fireBoostTimerRef.current > 0) {
          fireBoostTimerRef.current = Math.max(0, fireBoostTimerRef.current - dt);
        }
        if (shakeRef.current > 0) {
          shakeRef.current = Math.max(0, shakeRef.current - dt * 2.8);
        }

        // Ultra-responsive keyboard + pointer steering!
        const keys = keysRef.current;
        const leftHeld = keys.has('ArrowLeft') || keys.has('KeyA');
        const rightHeld = keys.has('ArrowRight') || keys.has('KeyD');
        const turboKey = keys.has('ShiftLeft') || keys.has('ShiftRight');
        // Keys ease in and out instead of starting/stopping instantly
        const kbSpeed = turboKey ? 2.4 : 1.85;
        const kbDesired = leftHeld !== rightHeld ? (rightHeld ? 1 : -1) * kbSpeed : 0;
        kbVelRef.current += (kbDesired - kbVelRef.current) * (1 - Math.exp(-11 * dt));
        if (Math.abs(kbVelRef.current) > 0.001) {
          targetURef.current += kbVelRef.current * dt;
          targetURef.current = Math.max(-0.74, Math.min(0.74, targetURef.current));
        }

        // Fluid, springy follow (critically damped): glides to the finger/keys and settles without jitter
        {
          const smoothTime = pointerActiveRef.current ? 0.11 : 0.14;
          const omega = 2 / smoothTime;
          const x = omega * dt;
          const ex = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
          const change = herdURef.current - targetURef.current;
          const temp = (herdVelRef.current + omega * change) * dt;
          herdVelRef.current = (herdVelRef.current - omega * temp) * ex;
          herdURef.current = targetURef.current + (change + temp) * ex;
        }

        // Stage clear transition timer (snappy 1.05s breather!)
        if (stageClearCooldownRef.current > 0) {
          stageClearCooldownRef.current -= dt;
          if (stageClearCooldownRef.current <= 0) {
            stageRef.current += 1;
            stageDistRef.current = 0;
            bossSpawnedRef.current = false;
            bossSummonTimerRef.current = Math.max(2.0, 3.4 - stageRef.current * 0.22);
            bossGateTimerRef.current = 4.2;
            waveTimerRef.current = 0.15;
            setStageNum(stageRef.current);
            const nextChapter =
              STAGE_CHAPTERS[(stageRef.current - 1) % STAGE_CHAPTERS.length];
            showBanner(
              `STAGE ${stageRef.current} (${getStageDifficultyLabel(stageRef.current).toUpperCase()}) · ${nextChapter.name.toUpperCase()}!`,
              1.45,
            );
          }
        } else {
          const st = stageRef.current;
          // Progressive difficulty curve: escalates cleanly every stage + gently scales for veteran squads
          const stageMult = 1 + (st - 1) * 0.42 + Math.pow(st - 1, 1.45) * 0.22;
          const squadPowerScale = 1 + Math.max(0, startingSquadRef.current - 8) * 0.032;
          const hpScale = stageMult * squadPowerScale;
          const speedMult = Math.min(1.6, 1 + (st - 1) * 0.08);

          // Spawn waves & Boss Badger
          if (!bossSpawnedRef.current && stageDistRef.current >= STAGE_LENGTH) {
            bossSpawnedRef.current = true;
            bossSummonTimerRef.current = Math.max(2.1, 3.3 - st * 0.22);
            bossGateTimerRef.current = 4.0;
            const bossHp = Math.round(760 * hpScale);
            enemiesRef.current.push({
              id: nextIdRef.current++,
              kind: 'badger',
              u: 0,
              z: 0.08,
              hp: bossHp,
              maxHp: bossHp,
              hitFlash: 0,
              phase: 0,
              defeated: false,
              rewardCarrots: 170 + st * 90,
              speed: Math.min(0.082, 0.056 + (st - 1) * 0.006),
            });
            // Flanking bodyguards arrive right with the boss so the bridge stays lively!
            const guardHp = Math.round(95 * hpScale);
            for (const side of [-0.52, 0.52]) {
              enemiesRef.current.push({
                id: nextIdRef.current++,
                kind: st >= 3 ? 'mole' : 'gnome',
                u: side,
                z: 0.16,
                hp: guardHp,
                maxHp: guardHp,
                hitFlash: 0,
                phase: Math.random() * 5,
                defeated: false,
                rewardCarrots: 18,
                speed: 0.145 * speedMult,
              });
            }
            showBanner(`BOSS BADGER · STAGE ${st}!`, 1.5);
          } else if (bossSpawnedRef.current) {
            // Keep boss fights intense: periodic minion reinforcements + mid-boss tactical gate!
            bossSummonTimerRef.current -= dt;
            if (bossSummonTimerRef.current <= 0) {
              bossSummonTimerRef.current = Math.max(1.9, 3.3 - st * 0.22);
              const minionCount = st >= 3 ? 3 : 2;
              const minionHp = Math.round(78 * hpScale);
              for (let k = 0; k < minionCount; k++) {
                const uPos = -0.56 + (k / Math.max(1, minionCount - 1)) * 1.12;
                enemiesRef.current.push({
                  id: nextIdRef.current++,
                  kind: st >= 4 && k === 1 ? 'brute' : 'gnome',
                  u: uPos,
                  z: 0.12 + k * 0.03,
                  hp: st >= 4 && k === 1 ? Math.round(210 * hpScale) : minionHp,
                  maxHp: st >= 4 && k === 1 ? Math.round(210 * hpScale) : minionHp,
                  hitFlash: 0,
                  phase: Math.random() * 6,
                  defeated: false,
                  rewardCarrots: 16,
                  speed: 0.155 * speedMult,
                });
              }
            }
            bossGateTimerRef.current -= dt;
            if (bossGateTimerRef.current <= 0) {
              bossGateTimerRef.current = 4.6;
              gatesRef.current.push(
                createGatePair(nextIdRef.current++, st, waveCountRef.current++),
              );
            }
          } else {
            // Action-packed combo waves with NO long dead breaks!
            waveTimerRef.current -= dt;
            if (waveTimerRef.current <= 0) {
              waveCountRef.current += 1;
              const pat = waveCountRef.current % 4;
              const baseCadence = Math.max(0.78, 1.18 - (st - 1) * 0.08);
              const gnomeHp = Math.round(82 * hpScale);
              const moleHp = Math.round(175 * hpScale);
              const bruteHp = Math.round(290 * hpScale);
              const barrelHp = Math.round(115 * hpScale);

              if (pat === 1) {
                // Pattern 1: Multiplier Gate + Flanking Gnomes behind it (never empty!)
                gatesRef.current.push(
                  createGatePair(nextIdRef.current++, st, waveCountRef.current),
                );
                const flankCount = 2 + Math.min(2, Math.floor(st / 2));
                for (let k = 0; k < flankCount; k++) {
                  const uPos = -0.58 + (k / Math.max(1, flankCount - 1)) * 1.16;
                  enemiesRef.current.push({
                    id: nextIdRef.current++,
                    kind: 'gnome',
                    u: Math.max(-0.68, Math.min(0.68, uPos)),
                    z: 0.16 + (k % 2) * 0.03,
                    hp: gnomeHp,
                    maxHp: gnomeHp,
                    hitFlash: 0,
                    phase: Math.random() * 6,
                    defeated: false,
                    rewardCarrots: 14,
                    speed: 0.16 * speedMult,
                  });
                }
                waveTimerRef.current = baseCadence * 1.05;
              } else if (pat === 2) {
                // Pattern 2: V-Formation Swarm + Center Armored Mole (plus a Bonus Carrot Crate!)
                const count = 3 + Math.min(2, st);
                for (let k = 0; k < count; k++) {
                  const isCenter = k === Math.floor(count / 2);
                  const uPos = -0.62 + (k / Math.max(1, count - 1)) * 1.24;
                  const vOffset = Math.abs(k - (count - 1) / 2) * 0.04;
                  const kind = isCenter ? 'mole' : 'gnome';
                  const hp = isCenter ? moleHp : gnomeHp;
                  enemiesRef.current.push({
                    id: nextIdRef.current++,
                    kind,
                    u: Math.max(-0.68, Math.min(0.68, uPos)),
                    z: 0.05 + vOffset,
                    hp,
                    maxHp: hp,
                    hitFlash: 0,
                    phase: Math.random() * 6,
                    defeated: false,
                    rewardCarrots: isCenter ? 28 : 14,
                    speed: (isCenter ? 0.13 : 0.162) * speedMult,
                  });
                }
                waveTimerRef.current = baseCadence * 0.98;
              } else if (pat === 3) {
                // Pattern 3: Tactical Gate + Bonus Carrot Crate (or Charging Bruiser on Stage 2+!)
                gatesRef.current.push(
                  createGatePair(nextIdRef.current++, st, waveCountRef.current),
                );
                const crateSide = waveCountRef.current % 2 === 0 ? -0.48 : 0.48;
                enemiesRef.current.push({
                  id: nextIdRef.current++,
                  kind: 'barrel',
                  u: crateSide,
                  z: 0.18,
                  hp: barrelHp,
                  maxHp: barrelHp,
                  hitFlash: 0,
                  phase: Math.random() * 4,
                  defeated: false,
                  rewardCarrots: 30 + st * 8,
                  speed: 0.135 * speedMult,
                });
                if (st >= 2) {
                  enemiesRef.current.push({
                    id: nextIdRef.current++,
                    kind: 'brute',
                    u: -crateSide,
                    z: 0.14,
                    hp: bruteHp,
                    maxHp: bruteHp,
                    hitFlash: 0,
                    phase: Math.random() * 4,
                    defeated: false,
                    rewardCarrots: 42 + st * 10,
                    speed: 0.175 * speedMult,
                  });
                }
                waveTimerRef.current = baseCadence * 1.1;
              } else {
                // Pattern 4: Full Bridge Wall Row (carve a lane through!)
                const count = Math.min(5, 3 + Math.floor((st + 1) / 2));
                for (let k = 0; k < count; k++) {
                  const uPos = -0.64 + (k / Math.max(1, count - 1)) * 1.28;
                  const isHeavy = st >= 2 && (k === 1 || k === count - 2);
                  const kind = isHeavy ? (st >= 3 ? 'brute' : 'mole') : 'gnome';
                  const hp = kind === 'brute' ? bruteHp : kind === 'mole' ? moleHp : gnomeHp;
                  enemiesRef.current.push({
                    id: nextIdRef.current++,
                    kind,
                    u: uPos,
                    z: 0.05 + (k % 2) * 0.025,
                    hp,
                    maxHp: hp,
                    hitFlash: 0,
                    phase: Math.random() * 6,
                    defeated: false,
                    rewardCarrots: kind === 'brute' ? 42 : kind === 'mole' ? 28 : 14,
                    speed: (kind === 'brute' ? 0.165 : kind === 'mole' ? 0.135 : 0.16) * speedMult,
                  });
                }
                waveTimerRef.current = baseCadence * 1.05;
              }
            }
          }
        }

        // Auto-fire carrot volleys from the herd (balanced so stages stay thrilling!)
        fireCooldownRef.current -= dt;
        const volleyMult = Math.max(0.58, 1 - upgradesRef.current.volley * 0.085);
        const powerMult = 1 + upgradesRef.current.power * 0.2;
        const volleyInterval =
          Math.max(
            0.09,
            (fireBoostTimerRef.current > 0 ? 0.145 : 0.225) -
              Math.min(0.075, squadRef.current * 0.0018),
          ) * volleyMult;
        if (fireCooldownRef.current <= 0) {
          fireCooldownRef.current = volleyInterval;
          const streams = Math.min(5, 1 + Math.floor(Math.sqrt(squadRef.current) * 0.62));
          const damagePerCarrot = (7.5 + Math.min(22, Math.sqrt(squadRef.current) * 3.4)) * powerMult;
          const isGolden = fireBoostTimerRef.current > 0 || upgradesRef.current.power >= 3;
          for (let i = 0; i < streams; i++) {
            const frac = streams === 1 ? 0 : (i / (streams - 1) - 0.5) * 2;
            const spreadU = frac * Math.min(0.3, 0.085 + streams * 0.038);
            shotsRef.current.push({
              u: Math.max(-0.78, Math.min(0.78, herdURef.current + spreadU)),
              z: PLAYER_Z - 0.06,
              vu: frac * 0.055,
              vz: -1.18,
              damage: damagePerCarrot * (fireBoostTimerRef.current > 0 ? 1.5 : 1),
              golden: isGolden,
            });
          }
        }

        // Update carrot projectiles & hit enemies
        const activeShots: CarrotShot[] = [];
        for (const s of shotsRef.current) {
          s.u += s.vu * dt;
          s.z += s.vz * dt;
          if (s.z < 0.02) continue;

          let hit = false;
          for (const e of enemiesRef.current) {
            if (e.defeated) continue;
            const hitU =
              e.kind === 'badger'
                ? 0.34
                : e.kind === 'brute'
                  ? 0.22
                  : e.kind === 'mole' || e.kind === 'barrel'
                    ? 0.2
                    : 0.16;
            const hitZ = e.kind === 'badger' ? 0.09 : 0.068;
            if (Math.abs(s.u - e.u) < hitU && Math.abs(s.z - e.z) < hitZ) {
              hit = true;
              e.hp -= s.damage;
              e.hitFlash = 0.11;
              const hpPos = projectBridge(s.u, s.z);
              spawnBurst(hpPos.x, hpPos.y - 16 * hpPos.scale, '#ffd452', 4);
              if (e.hp <= 0) {
                e.defeated = true;
                defeatedCountRef.current += 1;
                carrotsRef.current += e.rewardCarrots;
                xpRef.current +=
                  e.kind === 'badger'
                    ? 105
                    : e.kind === 'brute'
                      ? 24
                      : e.kind === 'barrel'
                        ? 18
                        : e.kind === 'mole'
                          ? 14
                          : 8;
                const ep = projectBridge(e.u, e.z);
                spawnBurst(
                  ep.x,
                  ep.y - 26 * ep.scale,
                  e.kind === 'barrel' ? '#7ef7ff' : '#ffe26a',
                  e.kind === 'badger' ? 24 : 11,
                );
                if (e.kind === 'barrel') {
                  squadRef.current = Math.min(80, squadRef.current + 2);
                  peakSquadRef.current = Math.max(peakSquadRef.current, squadRef.current);
                  syncVisualMembers(squadRef.current);
                  bunnyAudio.playUnlock();
                  spawnFloat(
                    ep.x,
                    ep.y - 44 * ep.scale,
                    `+${e.rewardCarrots} 🥕 & +2 BUNNIES!`,
                    '#8ff7ff',
                    1.08,
                  );
                } else {
                  spawnFloat(
                    ep.x,
                    ep.y - 42 * ep.scale,
                    `+${e.rewardCarrots} 🥕`,
                    '#fff082',
                    e.kind === 'badger' ? 1.35 : 0.95,
                  );
                }
                if (e.kind === 'badger') {
                  bunnyAudio.playRescueChime();
                  shakeRef.current = 0.55;
                  showBanner(`STAGE ${stageRef.current} CLEARED! +${e.rewardCarrots} CARROTS`, 1.1);
                  stageClearCooldownRef.current = 1.05;
                  // Clear remaining minions on boss defeat
                  for (const other of enemiesRef.current) other.defeated = true;
                } else if (e.kind !== 'barrel') {
                  bunnyAudio.playPickup('carrot');
                }
              }
              break;
            }
          }
          if (!hit) activeShots.push(s);
        }
        shotsRef.current = activeShots;

        // Update multiplier gates — check left & right portals independently based on actual touch
        const activeGates: GatePair[] = [];
        const applyGateOption = (chosen: GateOption, gateCenterU: number): boolean => {
          const p = projectBridge(gateCenterU, PLAYER_Z - 0.04);
          if (chosen.kind === 'add') {
            squadRef.current = Math.min(80, squadRef.current + chosen.value);
            bunnyAudio.playPickup('clover');
            spawnBurst(p.x, p.y - 28, '#6de8ff', 12);
            spawnFloat(p.x, p.y - 46, `+${chosen.value} BUNNIES!`, '#8ff6ff', 1.15);
          } else if (chosen.kind === 'mul') {
            squadRef.current = Math.min(80, squadRef.current * chosen.value);
            bunnyAudio.playUnlock();
            spawnBurst(p.x, p.y - 28, '#72f5ff', 16);
            spawnFloat(p.x, p.y - 46, `x2 SQUAD!`, '#9affff', 1.25);
          } else if (chosen.kind === 'fire') {
            fireBoostTimerRef.current = 5.5;
            bunnyAudio.playUnlock();
            spawnBurst(p.x, p.y - 28, '#ffe066', 14);
            spawnFloat(p.x, p.y - 46, `GOLDEN CARROTS!`, '#ffe97d', 1.15);
          } else if (chosen.kind === 'subPct') {
            const lost = Math.max(2, Math.round((squadRef.current * chosen.value) / 100));
            squadRef.current = Math.max(0, squadRef.current - lost);
            shakeRef.current = 0.42;
            bunnyAudio.playLand('wood');
            spawnBurst(p.x, p.y - 24, '#ff6d6d', 12);
            spawnFloat(p.x, p.y - 46, `-${lost} SQUAD!`, '#ff9494', 1.15);
          } else {
            squadRef.current = Math.max(0, squadRef.current - chosen.value);
            shakeRef.current = 0.38;
            bunnyAudio.playLand('wood');
            spawnBurst(p.x, p.y - 24, '#ff6d6d', 10);
            spawnFloat(p.x, p.y - 46, `-${chosen.value} SQUAD`, '#ff9494', 1.1);
          }
          peakSquadRef.current = Math.max(peakSquadRef.current, squadRef.current);
          syncVisualMembers(squadRef.current);
          if (squadRef.current <= 0) {
            finishGame('defeat');
            return true;
          }
          return false;
        };

        let defeatedByGate = false;
        const gateSpeed = Math.min(0.36, 0.27 + (stageRef.current - 1) * 0.018);
        for (const g of gatesRef.current) {
          g.z += dt * gateSpeed;
          // Gate plane overlaps the lead bunny line while z is within [PLAYER_Z - 0.05, PLAYER_Z + 0.03]
          // Visual portal spans: Left u in [-0.85+sway, -0.15+sway], Right u in [+0.15+sway, +0.85+sway]
          // Lead bunny body half-width in u is ~0.10, so you only touch a portal you actually walk into.
          if (!defeatedByGate && g.z >= PLAYER_Z - 0.05 && g.z <= PLAYER_Z + 0.03) {
            const u = herdURef.current;
            const sway = getGateSwayOffset(g, timeSec);
            const bunnyHalfU = 0.1;
            const touchesLeft = u - bunnyHalfU <= -0.15 + sway && u + bunnyHalfU >= -0.85 + sway;
            const touchesRight = u + bunnyHalfU >= 0.15 + sway && u - bunnyHalfU <= 0.85 + sway;

            if (!g.leftTriggered && touchesLeft) {
              g.leftTriggered = true;
              if (applyGateOption(g.left, -0.5 + sway)) {
                defeatedByGate = true;
              }
            }
            if (!defeatedByGate && !g.rightTriggered && touchesRight) {
              g.rightTriggered = true;
              if (applyGateOption(g.right, 0.5 + sway)) {
                defeatedByGate = true;
              }
            }
          }
          if (g.z < 1.12 && (!g.leftTriggered || !g.rightTriggered)) {
            activeGates.push(g);
          }
        }
        gatesRef.current = activeGates;
        if (defeatedByGate) {
          return;
        }

        // Update enemies advancing down bridge
        const activeEnemies: EnemyEntity[] = [];
        let defeatedPlayer = false;
        for (const e of enemiesRef.current) {
          if (e.defeated) continue;
          e.z += dt * e.speed;
          if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
          if (e.kind === 'badger') {
            // Boss sways faster and wider in later stages
            const swaySpeed = 1.2 + (stageRef.current - 1) * 0.18;
            const swayAmp = Math.min(0.42, 0.26 + (stageRef.current - 1) * 0.035);
            e.u = Math.sin(timeSec * swaySpeed) * swayAmp;
          }

          if (e.z >= PLAYER_Z - 0.04) {
            // Bonus carrot barrels don't hurt your squad if they roll past!
            if (e.kind === 'barrel') {
              continue;
            }
            const collideDist = e.kind === 'badger' ? 0.52 : e.kind === 'brute' ? 0.28 : 0.24;
            if (Math.abs(e.u - herdURef.current) < collideDist || e.kind === 'badger') {
              const loss =
                e.kind === 'badger'
                  ? squadRef.current
                  : e.kind === 'brute'
                    ? Math.max(4, Math.ceil(e.hp / 24) + stageRef.current)
                    : Math.max(2, Math.ceil(e.hp / 24));
              squadRef.current = Math.max(0, squadRef.current - loss);
              syncVisualMembers(squadRef.current);
              shakeRef.current = 0.45;
              bunnyAudio.playLand('wood');
              const p = projectBridge(e.u, PLAYER_Z);
              spawnBurst(p.x, p.y - 20, '#ff6c5c', 12);
              spawnFloat(p.x, p.y - 46, `-${loss} SQUAD!`, '#ff8c7a', 1.15);
              if (squadRef.current <= 0) {
                defeatedPlayer = true;
                break;
              }
              continue;
            }
          }
          if (e.z < 1.06) activeEnemies.push(e);
        }
        enemiesRef.current = activeEnemies;
        if (defeatedPlayer) {
          finishGame('defeat');
        }

        // Particles & floating texts
        particlesRef.current = particlesRef.current.filter((pt) => {
          pt.age += dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 180 * dt;
          return pt.age < pt.maxAge;
        });
        floatsRef.current = floatsRef.current.filter((fl) => {
          fl.age += dt;
          fl.y -= 42 * dt;
          return fl.age < fl.maxAge;
        });

        // Throttled React HUD state sync (~10Hz)
        hudSyncAccum += dt;
        if (hudSyncAccum >= 0.09) {
          hudSyncAccum = 0;
          setSquadCount(squadRef.current);
          setCarrotsEarned(carrotsRef.current);
          setXpEarned(xpRef.current);
          setStageProgress(Math.min(1, stageDistRef.current / STAGE_LENGTH));
        }
      } else if (phase !== 'paused') {
        // Gentle scenic bridge scroll on Ready / Ended screen (frozen cleanly when Paused!)
        scrollRef.current += dt * 0.16;
      }

      // --- DRAW FRAME (3D scene mirrors the simulation; nothing below changes gameplay) ---
      const sc3 = sceneRef.current;
      if (sc3) {
        sc3.render({
          time: timeSec,
          dt,
          scroll: scrollRef.current,
          herdU: herdURef.current,
          playerZ: PLAYER_Z,
          members: membersRef.current,
          gates: gatesRef.current.map((g) => ({ ...g, sway: getGateSwayOffset(g, timeSec) })),
          enemies: enemiesRef.current,
          shots: shotsRef.current,
          shake: shakeRef.current,
          chapter: (stageRef.current - 1) % STAGE_CHAPTERS.length,
          running: phase === 'playing',
        });
      }
      fitOverlay();
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      // Gnome health badges: number above a slim red bar, floating over each head
      if (sc3) {
        for (const e of enemiesRef.current) {
          if (e.defeated) continue;
          const w = sc3.toWorld(e.u, e.z, PLAYER_Z);
          const pr = sc3.project(w.x, sc3.enemyHeadHeight(e.kind) + 0.25, w.z);
          if (!pr || pr.y < 0 || pr.y > ch) continue;
          const k = Math.max(0.55, Math.min(1.5, pr.ppm / 46));
          const bw = (e.kind === 'badger' ? 96 : 52) * k;
          const bh = 7 * k;
          const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
          ctx.fillStyle = 'rgba(40,16,12,0.55)';
          ctx.beginPath();
          ctx.roundRect(pr.x - bw / 2, pr.y, bw, bh, bh / 2);
          ctx.fill();
          ctx.fillStyle = '#ef3b45';
          ctx.beginPath();
          ctx.roundRect(pr.x - bw / 2, pr.y, Math.max(bh, bw * ratio), bh, bh / 2);
          ctx.fill();
          ctx.font = `900 ${Math.round(15 * k)}px "Fredoka", "Outfit", "Nunito", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.lineWidth = 3.5 * k;
          ctx.strokeStyle = 'rgba(40,20,10,0.85)';
          const hpText = Math.ceil(e.hp).toLocaleString();
          ctx.strokeText(hpText, pr.x, pr.y - 2 * k);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(hpText, pr.x, pr.y - 2 * k);
        }
      }

      // Hit sparkles, rings & dust (spawned by the simulation)
      ctx.save();
      for (const pt of particlesRef.current) {
        const ox = pt.x - pt.vx * pt.age;
        const oy = pt.y - pt.vy * pt.age;
        const an = anchorFor(pt, ox, oy, 1.0);
        if (!an) continue;
        const px = an.x + (pt.x - ox) * an.k;
        const py = an.y + (pt.y - oy) * an.k;
        const alpha = Math.max(0, 1 - pt.age / pt.maxAge);
        ctx.globalAlpha = alpha;
        ctx.globalCompositeOperation = pt.kind === 'spark' ? 'lighter' : 'source-over';
        if (pt.kind === 'ring') {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 3 * an.k;
          ctx.beginPath();
          ctx.arc(px, py, (pt.size + (pt.age / pt.maxAge) * 28) * an.k, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(px, py, Math.max(0.5, pt.size * alpha * an.k), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Floating pop-ups ("+5 BUNNIES!", damage numbers): glowing, dimensional text
      for (const fl of floatsRef.current) {
        const an = anchorFor(fl, fl.x, fl.y, 1.4);
        if (!an) continue;
        const alpha = Math.max(0, 1 - fl.age / fl.maxAge);
        const size = Math.round(20 * fl.scale * Math.max(0.8, Math.min(1.8, an.k)));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `900 ${size}px "Fredoka", "Outfit", "Nunito", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        const ty = an.y - fl.age * 70;
        ctx.lineWidth = size * 0.28;
        ctx.strokeStyle = 'rgba(60,30,6,0.9)';
        ctx.strokeText(fl.text, an.x, ty + size * 0.08);
        ctx.lineWidth = size * 0.14;
        ctx.strokeStyle = 'rgba(255,240,190,0.95)';
        ctx.strokeText(fl.text, an.x, ty);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, an.x, ty);
        ctx.restore();
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [onFinishRun, phase, playerAppearance, showBanner, syncVisualMembers]);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#9fd0ee]">
      <div className="absolute inset-0">
        {/* Interactive Bridge Canvas Stage */}
        <div ref={stageElRef} className="absolute inset-0 overflow-hidden">
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              pointerActiveRef.current = true;
              const rect = e.currentTarget.getBoundingClientRect();
              dragRef.current = { startX: e.clientX, startU: herdURef.current, width: Math.max(1, rect.width) };
              targetURef.current = herdURef.current;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                /* capture not supported */
              }
            }}
            onPointerMove={(e) => {
              if (phase !== 'playing') return;
              const drag = dragRef.current;
              if (drag) {
                // relative drag: full bridge width ≈ a comfortable 75% of the screen width swipe
                const du = ((e.clientX - drag.startX) / drag.width) * 2.0;
                targetURef.current = Math.max(-0.74, Math.min(0.74, drag.startU + du));
              } else if (e.pointerType === 'mouse' && e.buttons === 0) {
                // desktop hover still steers directly (the cursor moves continuously, so no jumps)
                pointerActiveRef.current = true;
                updateTargetFromClientX(e.clientX);
              }
            }}
            onPointerUp={() => {
              pointerActiveRef.current = false;
              dragRef.current = null;
            }}
            onPointerCancel={() => {
              pointerActiveRef.current = false;
              dragRef.current = null;
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse' && !dragRef.current) pointerActiveRef.current = false;
            }}
            className="absolute inset-0 z-[1] block h-full w-full cursor-ew-resize touch-none"
          />

          {/* Floating frosted-glass HUD (Switch-style) */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-[2] flex items-start justify-between gap-2 px-3 sm:px-5"
            style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}
          >
            <div className="pointer-events-auto flex shrink-0 flex-col items-start gap-2">
              {phase === 'playing' ? (
                <button
                  type="button"
                  onClick={pauseRun}
                  aria-label="Pause Bunny Brigade"
                  title="Pause run (P)"
                  className="flex h-10 items-center gap-1.5 rounded-full border border-white/70 bg-white/55 px-4 font-display text-sm font-extrabold text-[#4a2e16] shadow-[0_6px_20px_rgba(60,40,20,0.18)] backdrop-blur-md transition hover:bg-white/75"
                >
                  <Pause className="h-4 w-4 fill-current" />
                  Pause
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCloseWithSave}
                  aria-label="Close Bunny Brigade"
                  className="flex h-10 items-center gap-1.5 rounded-full border border-white/70 bg-white/55 px-4 font-display text-sm font-extrabold text-[#4a2e16] shadow-[0_6px_20px_rgba(60,40,20,0.18)] backdrop-blur-md transition hover:bg-white/75"
                >
                  <X className="h-4 w-4" />
                  Close
                </button>
              )}
              <div className="flex h-10 items-center gap-1.5 rounded-full border border-white/70 bg-white/55 px-4 font-display text-base font-extrabold tabular-nums text-[#4a2e16] shadow-[0_6px_20px_rgba(60,40,20,0.18)] backdrop-blur-md">
                <span aria-hidden="true">🥕</span>
                {carrotsEarned.toLocaleString()}
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
              <div className="max-w-full rounded-[22px] border border-white/75 bg-white/60 px-3 py-1.5 text-center shadow-[0_8px_26px_rgba(60,40,20,0.2)] backdrop-blur-md sm:px-7 sm:py-2">
                <h2 className="font-display text-[13px] font-extrabold leading-tight tracking-wide text-[#5a3414] sm:text-2xl">
                  MINI-GAME: BUNNY BRIGADE
                </h2>
              </div>
              <div className="max-w-full rounded-full border border-white/70 bg-white/55 px-3 py-1 text-center font-display text-[11px] font-extrabold text-[#5a3414] shadow-[0_6px_20px_rgba(60,40,20,0.18)] backdrop-blur-md sm:px-5 sm:text-sm">
                STAGE {stageNum} ({getStageDifficultyLabel(stageNum)}) · SQUAD: {squadCount}
              </div>
            </div>
            <div className="pointer-events-auto flex shrink-0 flex-col items-end gap-2">
              <div className="flex h-10 items-center gap-1.5 rounded-full border border-white/70 bg-white/55 px-4 font-display text-base font-extrabold tabular-nums text-[#4a2e16] shadow-[0_6px_20px_rgba(60,40,20,0.18)] backdrop-blur-md">
                <Sparkles className="h-4 w-4 text-[#e0a100]" />
                {xpEarned.toLocaleString()} XP
              </div>
              {phase === 'playing' && (
                <button
                  type="button"
                  onClick={handleCloseWithSave}
                  aria-label="Save progress and leave Bunny Brigade"
                  title="Save progress & leave"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/70 bg-white/55 text-[#4a2e16] shadow-[0_6px_20px_rgba(60,40,20,0.18)] backdrop-blur-md transition hover:bg-white/75"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Steering hint + golden progress track */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] flex flex-col items-center gap-2 px-4 sm:px-8"
            style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}
          >
            {phase === 'playing' && (
              <p className="text-center font-display text-[11px] font-extrabold tracking-wide text-white/90 drop-shadow-[0_2px_3px_rgba(40,20,6,0.8)] sm:text-sm">
                ← MOVE MOUSE, SWIPE, OR A / D TO STEER HERD →
              </p>
            )}
            <div className="flex w-full max-w-3xl items-center gap-3">
              <div className="relative h-4 flex-1 rounded-full border border-white/60 bg-[#3b2412]/45 shadow-inner backdrop-blur-sm">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#ffb13b] via-[#ffd45a] to-[#fff0a0] shadow-[0_0_14px_rgba(255,200,80,0.85)] transition-[width] duration-100"
                  style={{ width: `${Math.max(4, Math.round(stageProgress * 100))}%` }}
                />
                <div
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-[60%] transition-[left] duration-100"
                  style={{ left: `${Math.max(4, Math.min(96, Math.round(stageProgress * 100)))}%` }}
                >
                  <svg viewBox="0 0 40 28" className="h-7 w-10 animate-bounce drop-shadow-[0_2px_3px_rgba(40,20,6,0.6)]" aria-hidden="true">
                    <ellipse cx="20" cy="18" rx="11" ry="7" fill="#fffdf7" />
                    <circle cx="30" cy="13" r="6" fill="#fffdf7" />
                    <ellipse cx="30" cy="5" rx="2.2" ry="5.5" transform="rotate(20 30 5)" fill="#fffdf7" />
                    <ellipse cx="34" cy="6" rx="2" ry="5" transform="rotate(35 34 6)" fill="#f8e3e6" />
                    <circle cx="9" cy="16" r="3" fill="#fffdf7" />
                    <circle cx="32" cy="12" r="1" fill="#3a2a20" />
                  </svg>
                </div>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white/70 bg-white/55 text-[#d89a00] shadow backdrop-blur-md">
                <Trophy className="h-5 w-5 fill-[#ffd54f]" />
              </div>
            </div>
          </div>

          {/* Floating Stage / Boss Banner */}
          {phase === 'playing' && bannerText && (
            <div className="pointer-events-none absolute top-[118px] left-1/2 z-[3] -translate-x-1/2 animate-bounce rounded-full border-2 border-[#fff2b2] bg-[#5e3418]/88 px-4 py-1.5 text-center font-display text-xs font-extrabold tracking-wide text-[#fff7dc] shadow-lg backdrop-blur-sm sm:top-[132px] sm:text-sm">
              {bannerText}
            </div>
          )}

          {/* Ready Start Overlay with Permanent Brigade Upgrades */}
          {phase === 'ready' && (
            <div className="absolute inset-0 z-[4] flex flex-col items-center justify-center overflow-y-auto bg-[#1c2f21]/58 p-3 text-center">
              <div className="w-full max-w-[395px] rounded-[24px] border-[3px] border-[#f2d09a] bg-[#fffaf0] p-4 text-[#2c2418] shadow-2xl">
                <h3 className="font-display text-lg font-extrabold text-[#2a4224]">
                  Defend the Brook Bridge!
                </h3>
                <p className="mt-1 text-[11px] font-semibold leading-snug text-[#5c5344]">
                  Multiply your squad through blue clover gates, blast gnomes &amp; moles, and push through themed bridge chapters!
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-2xl border border-[#e6d7b9] bg-[#f8f1e2] p-2 text-xs">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#82745c]">
                      Starting Squad
                    </div>
                    <div className="font-display text-base font-extrabold text-[#248c46]">
                      {startingSquad} Bunnies
                    </div>
                    <div className="text-[10px] text-[#6d624d]">
                      2 + {rescuedBabies.length} rescued + {upgrades.recruits * 2} recruits
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#82745c]">
                      Your Bag &amp; Best
                    </div>
                    <div className="font-display text-sm font-extrabold text-[#c97b1e]">
                      🥕 {bagCarrots} · 🌟 {bagGoldenCarrots}
                    </div>
                    <div className="text-[10px] text-[#6d624d]">
                      Best: {bestScore.toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Permanent Brigade Armory Upgrades */}
                <div className="mt-2.5 space-y-1.5 rounded-2xl border border-[#e6d7b9] bg-white p-2.5 text-left">
                  <div className="text-[10px] font-extrabold uppercase tracking-wide text-[#7c623d]">
                    Permanent Brigade Upgrades
                  </div>
                  {(
                    [
                      {
                        key: 'volley' as const,
                        label: 'Rapid Volley',
                        desc: '+10% fire speed',
                        icon: '🥕',
                        isGolden: false,
                      },
                      {
                        key: 'power' as const,
                        label: 'Golden Power',
                        desc: '+22% shot power',
                        icon: '🥕',
                        isGolden: false,
                      },
                      {
                        key: 'recruits' as const,
                        label: 'Extra Recruits',
                        desc: '+2 starting squad',
                        icon: '🌟',
                        isGolden: true,
                      },
                    ]
                  ).map((u) => {
                    const lvl = upgrades[u.key];
                    const maxed = lvl >= 5;
                    const cost = maxed ? 0 : BRIGADE_UPGRADE_COSTS[u.key][lvl];
                    const canBuy =
                      !maxed &&
                      (u.isGolden ? bagGoldenCarrots >= cost : bagCarrots >= cost);
                    return (
                      <div
                        key={u.key}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#faf5ea] px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-extrabold text-[#2a4224]">
                            {u.label} <span className="text-[#c97b1e]">Lv.{lvl}/5</span>
                          </div>
                          <div className="text-[10px] font-semibold text-[#6e6049]">
                            {u.desc}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canBuy}
                          onClick={() => {
                            if (onBuyUpgrade(u.key)) {
                              bunnyAudio.playUnlock();
                            }
                          }}
                          className={`shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-extrabold transition ${
                            maxed
                              ? 'bg-[#ddf5e4] text-[#1d7a3f]'
                              : canBuy
                                ? 'bg-[#eb8c1e] text-white hover:bg-[#d1760f]'
                                : 'cursor-not-allowed bg-[#e5dfd2] text-[#948875]'
                          }`}
                        >
                          {maxed ? 'MAX' : `${u.icon} ${cost}`}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {pausedSnapshot ? (
                  <div className="mt-3 space-y-2">
                    <button
                      type="button"
                      onClick={resumeSavedRun}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2eb85c] py-2.5 font-display text-base font-extrabold text-white shadow-[0_4px_0_#1e8a42] transition hover:bg-[#27a852] active:translate-y-0.5"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Resume Stage {pausedSnapshot.stage} (Squad {pausedSnapshot.squad})
                    </button>
                    <button
                      type="button"
                      onClick={startRun}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#d4be98] bg-white py-1.5 font-display text-xs font-extrabold text-[#5c4c36] transition hover:bg-[#f7efe0]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Start Fresh from Stage 1
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={startRun}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2eb85c] py-2.5 font-display text-base font-extrabold text-white shadow-[0_4px_0_#1e8a42] transition hover:bg-[#27a852] active:translate-y-0.5"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Start Brigade Charge!
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Mid-Run Pause Overlay — Leave & Come Back Anytime */}
          {phase === 'paused' && (
            <div className="absolute inset-0 z-[4] flex flex-col items-center justify-center bg-[#1c2f21]/68 p-5 text-center">
              <div className="w-full max-w-[350px] rounded-[24px] border-[3px] border-[#f2d09a] bg-[#fffaf0] p-5 text-[#2c2418] shadow-2xl">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e3f5ff] text-[#1e7bb8]">
                  <Pause className="h-6 w-6" />
                </div>
                <h3 className="mt-2 font-display text-xl font-extrabold text-[#2a4224]">
                  Brigade Paused!
                </h3>
                <p className="mt-1 text-xs font-semibold text-[#5f5546]">
                  Stage {stageNum} ({getStageDifficultyLabel(stageNum)}) · Squad {squadCount} ·{' '}
                  {carrotsEarned.toLocaleString()} 🥕 saved. Leave anytime to tend your garden or explore and come right back!
                </p>
                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    onClick={resumeSavedRun}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2eb85c] py-2.5 font-display text-base font-extrabold text-white shadow-[0_3px_0_#1e8a42] transition hover:bg-[#27a852]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Resume Charge
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseWithSave}
                    className="flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-[#7cc5e8] bg-[#eef9ff] py-2 font-display text-sm font-extrabold text-[#1a6596] transition hover:bg-[#ddf2ff]"
                  >
                    Save Progress &amp; Leave Popup
                  </button>
                  <button
                    type="button"
                    onClick={cashOutPausedRun}
                    className="flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-[#e5cfa6] bg-[#fff5e2] py-2 font-display text-xs font-extrabold text-[#8a5108] transition hover:bg-[#ffebc4]"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    End Run &amp; Collect Rewards Now
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* End-of-Run Summary Overlay */}
          {phase === 'ended' && (
            <div className="absolute inset-0 z-[4] flex flex-col items-center justify-center bg-[#1c2f21]/65 p-5 text-center">
              <div className="w-full max-w-[360px] rounded-[24px] border-[3px] border-[#f2d09a] bg-[#fffaf0] p-5 text-[#2c2418] shadow-2xl">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff0c4] text-[#d68c16]">
                  <Trophy className="h-7 w-7" />
                </div>
                <h3 className="mt-2 font-display text-xl font-extrabold text-[#2a4224]">
                  {endReason === 'victory' ? 'Bridge Defended!' : 'Great Brigade Charge!'}
                </h3>
                <p className="mt-1 text-xs font-semibold text-[#5f5546]">
                  Cleared {finalStats.stagesCleared} {finalStats.stagesCleared === 1 ? 'stage' : 'stages'} · Peak squad{' '}
                  {finalStats.peakSquad} · {finalStats.defeatedCount} baddies bopped!
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl border border-[#e6d7b9] bg-[#f8f1e2] p-2.5">
                  <div>
                    <div className="text-[9px] font-bold uppercase text-[#82745c]">Score</div>
                    <div className="font-display text-base font-extrabold text-[#c97b1e]">
                      +{finalStats.score.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-bold uppercase text-[#82745c]">XP</div>
                    <div className="font-display text-base font-extrabold text-[#248c46]">
                      +{finalStats.xp.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-bold uppercase text-[#82745c]">Bag Bonus</div>
                    <div className="font-display text-base font-extrabold text-[#d9610b]">
                      +{finalStats.bonusCarrots} 🥕
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={startRun}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#2eb85c] py-2.5 font-display text-sm font-extrabold text-white shadow-[0_3px_0_#1e8a42] transition hover:bg-[#27a852]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Play Again
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhase('ready')}
                    className="rounded-2xl border-2 border-[#f0c784] bg-[#fff5df] px-3 py-2.5 font-display text-xs font-extrabold text-[#8a5108] transition hover:bg-[#ffebc2]"
                  >
                    Upgrades
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-2xl border-2 border-[#d4be98] bg-white px-3 py-2.5 font-display text-xs font-bold text-[#4a3d2b] transition hover:bg-[#f7efe0]"
                  >
                    Exit
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
