import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Crown,
  Droplets,
  Heart,
  Lock,
  Sparkles,
  Sprout,
  Sun,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { formatGardenTimer, getPatchGrowthStatus } from '../game/garden';
import {
  BabyBunnyDef,
  FUR_PALETTES,
  GARDEN_MAX_PATCHES,
  GARDEN_SEEDS,
  GardenSaveState,
  GardenSeedId,
  RegionId,
  SCARF_PALETTES,
  getGardenLevelInfo,
} from '../game/types';
import { BABY_BUNNIES } from '../game/worldData';

interface JournalModalProps {
  rescuedBabies: string[];
  completedQuests: string[];
  brigadeStartingSquad: number;
  garden: GardenSaveState;
  sunflowerBrigadeBonus: boolean;
  onOpenBrigade: () => void;
  onOpenSeedShop: () => void;
  onClose: () => void;
}

const REGION_LABELS: Record<RegionId, string> = {
  village: 'Cloverfield Village',
  meadows: 'Buttercup Meadows',
  woods: 'Whispering Woods',
  orchard: 'Blossom Orchard',
  ridge: 'Starlight Ridge',
};

const MILESTONES = [
  { count: 6, label: 'Sunbeam Scarf', detail: 'New scarf color' },
  { count: 12, label: 'Acorn Cap', detail: 'New explorer hat' },
  { count: 18, label: "Hazel's Cake", detail: 'Celebration quest' },
  { count: 24, label: 'Burrow Guardian', detail: '+1 Golden Carrot & Title' },
];

const GARDEN_UNLOCK_MILESTONES = [
  { level: 2, harvests: 3, label: 'Wild Berry Seeds', detail: "Oliver's Stall" },
  { level: 3, harvests: 6, label: 'Sunflower Seeds', detail: '+30 XP & Bonus' },
  { level: 5, harvests: 15, label: 'Cozy Scarecrow', detail: 'Garden Decor' },
];

const SEED_EMOJI: Record<GardenSeedId, string> = {
  clover: '🍀',
  carrot: '🥕',
  berry: '🫐',
  sunflower: '🌻',
  golden_carrot: '✨🥕',
};

const BabyPortraitSvg: React.FC<{ baby: BabyBunnyDef; rescued: boolean }> = ({
  baby,
  rescued,
}) => {
  const fur = FUR_PALETTES[baby.furColor] ?? FUR_PALETTES.cream;
  const scarf = SCARF_PALETTES[baby.scarfColor] ?? SCARF_PALETTES.clover;

  if (!rescued) {
    return (
      <svg viewBox="0 0 64 64" className="h-12 w-12" aria-hidden="true">
        <ellipse cx="24" cy="18" rx="5.5" ry="12" fill="#cbd5cb" transform="rotate(-12 24 18)" />
        <ellipse cx="40" cy="18" rx="5.5" ry="12" fill="#cbd5cb" transform="rotate(12 40 18)" />
        <circle cx="32" cy="39" r="16" fill="#cbd5cb" />
        <text
          x="32"
          y="44"
          textAnchor="middle"
          fontSize="16"
          fontWeight="900"
          fill="#6b7f70"
        >
          ?
        </text>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 64" className="h-12 w-12" aria-hidden="true">
      <ellipse
        cx="23"
        cy="17"
        rx="5.6"
        ry="12.5"
        fill={fur.primary}
        stroke="#274331"
        strokeWidth="1.8"
        transform="rotate(-12 23 17)"
      />
      <ellipse cx="23.5" cy="18" rx="2.6" ry="7.8" fill={fur.innerEar} transform="rotate(-12 23.5 18)" />
      <ellipse
        cx="41"
        cy="17"
        rx="5.6"
        ry="12.5"
        fill={fur.primary}
        stroke="#274331"
        strokeWidth="1.8"
        transform="rotate(12 41 17)"
      />
      <ellipse cx="40.5" cy="18" rx="2.6" ry="7.8" fill={fur.innerEar} transform="rotate(12 40.5 18)" />
      <circle
        cx="32"
        cy="37"
        r="15.5"
        fill={fur.primary}
        stroke="#274331"
        strokeWidth="1.8"
      />
      <ellipse cx="32" cy="41.5" rx="9.5" ry="7.5" fill={fur.belly} />
      <circle cx="25.5" cy="35.5" r="2.3" fill="#1e1511" />
      <circle cx="38.5" cy="35.5" r="2.3" fill="#1e1511" />
      <circle cx="26.2" cy="34.7" r="0.8" fill="#ffffff" />
      <circle cx="39.2" cy="34.7" r="0.8" fill="#ffffff" />
      <ellipse cx="21.5" cy="39.5" rx="2.5" ry="1.4" fill="#f49aa6" opacity="0.7" />
      <ellipse cx="42.5" cy="39.5" rx="2.5" ry="1.4" fill="#f49aa6" opacity="0.7" />
      <ellipse cx="32" cy="39.5" rx="2.6" ry="1.8" fill="#f27d8e" />
      {/* Tiny scarf */}
      <rect
        x="19"
        y="48"
        width="26"
        height="7"
        rx="3.5"
        fill={scarf.hex}
        stroke="#274331"
        strokeWidth="1.5"
      />
      <rect x="37" y="52" width="5.5" height="8" rx="2.5" fill={scarf.hex} stroke="#274331" strokeWidth="1.4" />
    </svg>
  );
};

export const JournalModal: React.FC<JournalModalProps> = ({
  rescuedBabies,
  completedQuests,
  brigadeStartingSquad,
  garden,
  sunflowerBrigadeBonus,
  onOpenBrigade,
  onOpenSeedShop,
  onClose,
}) => {
  const [page, setPage] = useState<'bunnies' | 'garden'>('bunnies');
  const [regionFilter, setRegionFilter] = useState<'all' | RegionId>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (page !== 'garden') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [page]);

  const rescuedSet = useMemo(() => new Set(rescuedBabies), [rescuedBabies]);
  const rescuedCount = rescuedBabies.length;
  const totalCount = BABY_BUNNIES.length;
  const find3Done = completedQuests.includes('find_3_babies');
  const cakeDone = completedQuests.includes('hazel_celebration_cake');

  const gInfo = getGardenLevelInfo(garden.totalHarvests);
  const qFirstCarrot = completedQuests.includes('garden_first_carrot');
  const qHarvest10 = completedQuests.includes('garden_harvest_10');
  const qGiantCrop = completedQuests.includes('garden_giant_crop');

  const filteredBabies = useMemo(
    () =>
      regionFilter === 'all'
        ? BABY_BUNNIES
        : BABY_BUNNIES.filter((b) => b.region === regionFilter),
    [regionFilter],
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#102418]/75 p-3">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border-2 border-[#7ad492] bg-[#fffdf7] text-[#183322] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#e5f0df] bg-[#f4fbf0] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                page === 'garden'
                  ? 'bg-[#dcfce7] text-[#15803d]'
                  : 'bg-[#fce7f3] text-[#db2777]'
              }`}
            >
              {page === 'garden' ? (
                <Sprout className="h-5 w-5" />
              ) : (
                <BookOpen className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-black text-[#183322]">
                {page === 'garden'
                  ? 'Countryside Journal · Your Burrow Garden'
                  : 'Countryside Journal · Lost Bunnies'}
              </h2>
              <p className="truncate text-xs font-semibold text-[#477554]">
                {page === 'garden'
                  ? `Garden Lv.${gInfo.level} (${gInfo.title}) · ${garden.totalHarvests} total harvests`
                  : `${rescuedCount} / ${totalCount} baby bunnies rescued & living in Cloverfield Village`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Journal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#d6e6d0] bg-white text-[#285235] transition hover:bg-[#eef7ea]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Journal Page Switcher */}
        <div className="flex gap-2 border-b border-[#e8f2e2] bg-[#fafdf8] px-4 py-2 sm:px-5">
          <button
            type="button"
            onClick={() => setPage('bunnies')}
            className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition sm:text-sm ${
              page === 'bunnies'
                ? 'border-[#db2777] bg-[#db2777] text-white shadow-sm'
                : 'border-[#d6e6d0] bg-white text-[#275136] hover:bg-[#eef7ea]'
            }`}
          >
            🐰 Lost Bunnies ({rescuedCount}/{totalCount})
          </button>
          <button
            type="button"
            onClick={() => setPage('garden')}
            className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition sm:text-sm ${
              page === 'garden'
                ? 'border-[#26a65b] bg-[#26a65b] text-white shadow-sm'
                : 'border-[#d6e6d0] bg-white text-[#275136] hover:bg-[#eef7ea]'
            }`}
          >
            🌱 Garden (Lv.{gInfo.level})
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {page === 'garden' ? (
            <>
              {/* Garden Summary Stats */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-2xl border border-[#dcecd6] bg-[#f8fdf5] p-3">
                  <div className="text-[11px] font-bold text-[#4a7457]">Total Harvests</div>
                  <div className="mt-0.5 text-2xl font-black text-[#183322]">
                    {garden.totalHarvests}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#dcecd6] bg-[#f8fdf5] p-3">
                  <div className="text-[11px] font-bold text-[#4a7457]">Patches Unlocked</div>
                  <div className="mt-0.5 text-2xl font-black text-[#183322]">
                    {garden.unlockedPatches} / {GARDEN_MAX_PATCHES}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#f2e2b6] bg-[#fffcf2] p-3">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-[#9a6312]">
                    <Trophy className="h-3.5 w-3.5" /> Best Crop
                  </div>
                  <div className="mt-1 truncate text-sm font-black text-[#6b4209]">
                    {garden.bestCropLabel || 'None yet'}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#f5d0e3] bg-[#fff5fa] p-3">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-[#a61c5c]">
                    <Sparkles className="h-3.5 w-3.5" /> Giant Crops
                  </div>
                  <div className="mt-0.5 text-2xl font-black text-[#9d174d]">
                    {garden.giantHarvests}
                  </div>
                </div>
              </div>

              {/* Garden Level & Unlocks */}
              <div className="rounded-2xl border border-[#e3efd9] bg-[#f8fdf5] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-[#183322]">
                      Garden Level {gInfo.level} · {gInfo.title}
                    </div>
                    <p className="text-[11px] font-semibold text-[#4c7559]">
                      {gInfo.nextUnlockLabel
                        ? `${Math.max(1, gInfo.harvestsForNext - gInfo.harvestsInLevel)} more harvests to Level ${gInfo.level + 1} · ${gInfo.nextUnlockLabel}`
                        : `${Math.max(1, gInfo.harvestsForNext - gInfo.harvestsInLevel)} more harvests to next Garden Level`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenSeedShop}
                    className="rounded-xl bg-[#f59e0b] px-3 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#d97706]"
                  >
                    🛒 Oliver&apos;s Seed Shop
                  </button>
                </div>

                <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#dfecda]">
                  <div
                    className="h-full rounded-full bg-[#26a65b] transition-all duration-300"
                    style={{ width: `${Math.round(gInfo.progress * 100)}%` }}
                  />
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {GARDEN_UNLOCK_MILESTONES.map((m) => {
                    const unlocked = gInfo.level >= m.level;
                    return (
                      <div
                        key={m.level}
                        className={`rounded-xl border px-3 py-2 text-xs ${
                          unlocked
                            ? 'border-[#7ad492] bg-[#ecfdf3] text-[#14532d]'
                            : 'border-[#dfe8dc] bg-white text-[#5c7564]'
                        }`}
                      >
                        <div className="flex items-center justify-between font-black">
                          <span>Lv.{m.level} ({m.harvests} Harvests)</span>
                          {unlocked ? (
                            <Check className="h-3.5 w-3.5 text-[#16a34a]" />
                          ) : (
                            <Lock className="h-3 w-3 opacity-60" />
                          )}
                        </div>
                        <div className="mt-0.5 font-extrabold">{m.label}</div>
                        <div className="text-[10px] font-semibold opacity-80">{m.detail}</div>
                      </div>
                    );
                  })}
                </div>

                {/* Sunflower Brigade Bonus Banner */}
                <div
                  className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                    sunflowerBrigadeBonus
                      ? 'border-[#f4b942] bg-[#fef9c3] text-[#854d0e]'
                      : 'border-[#e4eadf] bg-white text-[#4b6e56]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Sun className="h-4 w-4 text-[#eab308]" />
                    {sunflowerBrigadeBonus
                      ? 'Full Sunflower Garden Active! +1 Starting Bunny in Bunny Brigade!'
                      : 'Tip: Fill every unlocked patch with blooming Sunflowers for +1 starting bunny in Bunny Brigade!'}
                  </span>
                </div>

                {/* Garden Quests */}
                <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] font-bold">
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                      qFirstCarrot
                        ? 'bg-[#dcfce7] text-[#166534]'
                        : 'bg-[#fff7ed] text-[#9a3412]'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    Plant your first carrot {qFirstCarrot ? '✓' : '(+1 Golden Seed)'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                      qHarvest10
                        ? 'bg-[#dcfce7] text-[#166534]'
                        : 'bg-[#fff7ed] text-[#9a3412]'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    Harvest 10 crops ({Math.min(10, garden.totalHarvests)}/10)
                    {qHarvest10 ? ' ✓' : ''}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                      qGiantCrop
                        ? 'bg-[#dcfce7] text-[#166534]'
                        : 'bg-[#fff7ed] text-[#9a3412]'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    Grow a Giant crop {qGiantCrop ? '✓' : '(+2 Golden Seeds)'}
                  </span>
                </div>
              </div>

              {/* Seed Pouch Strip */}
              <div className="rounded-2xl border border-[#e3efd9] bg-white p-3.5">
                <div className="text-xs font-black uppercase tracking-wide text-[#4a7457]">
                  Your Seed Pouch
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(['clover', 'carrot', 'berry', 'sunflower', 'golden_carrot'] as GardenSeedId[]).map(
                    (sid) => (
                      <div
                        key={sid}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfecda] bg-[#f8fdf5] px-2.5 py-1.5 text-xs font-extrabold text-[#1d3e28]"
                      >
                        <span>{SEED_EMOJI[sid]}</span>
                        <span>{GARDEN_SEEDS[sid].shortName}</span>
                        <span className="rounded-md bg-[#dcfce7] px-1.5 py-0.5 text-[11px] font-black text-[#166534]">
                          ×{garden.seeds[sid] ?? 0}
                        </span>
                      </div>
                    ),
                  )}
                </div>
              </div>

              {/* Live 12-Patch Garden Plot Status */}
              <div>
                <div className="mb-2 text-xs font-black uppercase tracking-wide text-[#4a7457]">
                  Live Burrow Garden Patches (Grows in Real Time!)
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {garden.patches.map((patch, idx) => {
                    const unlocked = idx < garden.unlockedPatches;
                    if (!unlocked) {
                      return (
                        <div
                          key={patch.id}
                          className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d4dfd0] bg-[#f4f7f3] p-3 text-center text-[#6b8071]"
                        >
                          <Lock className="h-4 w-4 opacity-70" />
                          <div className="mt-1 text-xs font-black">Patch #{idx + 1}</div>
                          <div className="text-[10px] font-semibold">150 Carrots (+3)</div>
                        </div>
                      );
                    }
                    if (!patch.seed) {
                      return (
                        <div
                          key={patch.id}
                          className="flex flex-col items-center justify-center rounded-2xl border border-[#dcecd6] bg-[#fafdf8] p-3 text-center"
                        >
                          <span className="text-lg">🟫</span>
                          <div className="mt-0.5 text-xs font-black text-[#264b33]">
                            Patch #{idx + 1}
                          </div>
                          <div className="text-[10px] font-semibold text-[#5b7e66]">
                            Empty soil · Ready to plant
                          </div>
                        </div>
                      );
                    }

                    const def = GARDEN_SEEDS[patch.seed];
                    const status = getPatchGrowthStatus(patch, nowMs);
                    return (
                      <div
                        key={patch.id}
                        className={`flex flex-col items-center justify-center rounded-2xl border p-3 text-center ${
                          status.isReady
                            ? 'border-[#f4b942] bg-[#fffbeb] shadow-sm'
                            : 'border-[#86d99a] bg-white'
                        }`}
                      >
                        <div className="text-xl">{SEED_EMOJI[patch.seed]}</div>
                        <div className="mt-0.5 text-xs font-black text-[#183322]">
                          {def.shortName}
                        </div>
                        {status.isReady ? (
                          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#fef3c7] px-2 py-0.5 text-[10px] font-black text-[#b45309]">
                            <Sparkles className="h-3 w-3" /> Ready to Harvest!
                          </span>
                        ) : (
                          <div className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#336947]">
                            <span>{formatGardenTimer(status.remainingSec)}</span>
                            {patch.watered ? (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-[#e0f2fe] px-1.5 py-0.5 text-[10px] font-extrabold text-[#0369a1]">
                                <Droplets className="h-2.5 w-2.5" /> +25%
                              </span>
                            ) : (
                              <span className="rounded-full bg-[#fff1f2] px-1.5 py-0.5 text-[10px] font-extrabold text-[#be123c]">
                                Thirsty
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Progress + Milestones Banner */}
              <div className="rounded-2xl border border-[#e3efd9] bg-[#f8fdf5] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Heart className="h-5 w-5 fill-[#ec4899] text-[#ec4899]" />
                <span className="text-base font-black text-[#183322]">
                  {rescuedCount} / {totalCount} Rescued
                </span>
                {rescuedCount >= 24 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#fef3c7] px-2.5 py-0.5 text-xs font-black text-[#b45309]">
                    <Crown className="h-3.5 w-3.5" /> Burrow Guardian
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenBrigade}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#db2777] px-3 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#be185d]"
              >
                <Users className="h-3.5 w-3.5" />
                Bunny Brigade ({brigadeStartingSquad} Squad)
              </button>
            </div>

            <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#dfecda]">
              <div
                className="h-full rounded-full bg-[#ec4899] transition-all duration-300"
                style={{ width: `${Math.min(100, (rescuedCount / totalCount) * 100)}%` }}
              />
            </div>

            {/* 4 Milestones */}
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {MILESTONES.map((m) => {
                const unlocked = rescuedCount >= m.count;
                return (
                  <div
                    key={m.count}
                    className={`rounded-xl border px-2.5 py-2 text-xs ${
                      unlocked
                        ? 'border-[#7ad492] bg-[#ecfdf3] text-[#14532d]'
                        : 'border-[#dfe8dc] bg-white text-[#5c7564]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-black">
                      <span>{m.count} Babies</span>
                      {unlocked ? (
                        <Check className="h-3.5 w-3.5 text-[#16a34a]" />
                      ) : (
                        <Lock className="h-3 w-3 opacity-60" />
                      )}
                    </div>
                    <div className="mt-0.5 truncate font-extrabold">{m.label}</div>
                    <div className="truncate text-[10px] font-semibold opacity-80">{m.detail}</div>
                  </div>
                );
              })}
            </div>

            {/* Baby Rescue Quests strip */}
            <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] font-bold">
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                  find3Done
                    ? 'bg-[#dcfce7] text-[#166534]'
                    : 'bg-[#fff7ed] text-[#9a3412]'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Quest: Find 3 Lost Baby Bunnies ({Math.min(3, rescuedCount)}/3)
                {find3Done ? ' ✓' : ''}
              </span>
              {rescuedCount >= 18 && (
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                    cakeDone
                      ? 'bg-[#dcfce7] text-[#166534]'
                      : 'bg-[#fce7f3] text-[#9d174d]'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  Hazel's Celebration Cake {cakeDone ? 'Baked ✓' : '(Ready in Square!)'}
                </span>
              )}
            </div>
          </div>

          {/* Region Filter Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'village', 'meadows', 'woods', 'orchard', 'ridge'] as const).map((r) => {
              const active = regionFilter === r;
              const subset =
                r === 'all' ? BABY_BUNNIES : BABY_BUNNIES.filter((b) => b.region === r);
              const foundInSubset = subset.filter((b) => rescuedSet.has(b.id)).length;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRegionFilter(r)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? 'border-[#26a65b] bg-[#26a65b] text-white'
                      : 'border-[#d8e7d3] bg-white text-[#295137] hover:bg-[#f2faf0]'
                  }`}
                >
                  {r === 'all' ? 'All' : REGION_LABELS[r].split(' ')[0]} ({foundInSubset}/
                  {subset.length})
                </button>
              );
            })}
          </div>

          {/* 24-Silhouette Grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
            {filteredBabies.map((baby) => {
              const rescued = rescuedSet.has(baby.id);
              const diffColor =
                baby.difficulty === 'easy'
                  ? 'bg-[#e8f8ec] text-[#1d7a42]'
                  : baby.difficulty === 'medium'
                    ? 'bg-[#fef3c7] text-[#b45309]'
                    : 'bg-[#fce7f3] text-[#be185d]';

              return (
                <div
                  key={baby.id}
                  className={`flex flex-col items-center rounded-2xl border p-2.5 text-center transition ${
                    rescued
                      ? 'border-[#86d99a] bg-white shadow-sm'
                      : 'border-[#e2ebe0] bg-[#f5f8f4]'
                  }`}
                >
                  <BabyPortraitSvg baby={baby} rescued={rescued} />
                  <div className="mt-1 w-full truncate text-sm font-black text-[#183322]">
                    {rescued ? baby.name : 'Lost Bunny'}
                  </div>
                  <div className="w-full truncate text-[10px] font-bold text-[#4a7757]">
                    {REGION_LABELS[baby.region]}
                  </div>
                  {rescued ? (
                    <p className="mt-1 line-clamp-2 text-[11px] font-semibold leading-snug text-[#395b45]">
                      {baby.personality}
                    </p>
                  ) : (
                    <div className="mt-1.5 flex items-center justify-center gap-1">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold capitalize ${diffColor}`}
                      >
                        {baby.difficulty}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
