import React, { useState } from 'react';
import {
  Check,
  Clock,
  Droplets,
  Lock,
  ShoppingBag,
  Sparkles,
  Sprout,
  Sun,
  X,
} from 'lucide-react';
import { formatGardenTimer } from '../game/garden';
import {
  GARDEN_MAX_PATCHES,
  GARDEN_PATCH_UNLOCK_COST,
  GARDEN_SEEDS,
  GardenSaveState,
  GardenSeedId,
  getGardenLevelInfo,
} from '../game/types';

interface GardenModalProps {
  mode: 'plant' | 'shop';
  patchId: number | null;
  carrots: number;
  garden: GardenSaveState;
  onPlantSeed: (patchId: number, seedId: GardenSeedId) => boolean;
  onBuySeed: (seedId: GardenSeedId, qty?: number) => boolean;
  onUnlockPatches: () => boolean;
  /** Opens Oliver's fishing tackle (free Twig Rod, rods, bait, bobbers). */
  onOpenTackle?: () => void;
  onClose: () => void;
}

const SEED_ORDER: GardenSeedId[] = ['clover', 'carrot', 'berry', 'sunflower', 'golden_carrot'];

const SEED_EMOJI: Record<GardenSeedId, string> = {
  clover: '🍀',
  carrot: '🥕',
  berry: '🫐',
  sunflower: '🌻',
  golden_carrot: '✨🥕',
};

export const GardenModal: React.FC<GardenModalProps> = ({
  mode,
  patchId,
  carrots,
  garden,
  onPlantSeed,
  onBuySeed,
  onUnlockPatches,
  onOpenTackle,
  onClose,
}) => {
  const [tab, setTab] = useState<'plant' | 'shop'>(mode);
  const gInfo = getGardenLevelInfo(garden.totalHarvests);
  const activePatchId = patchId ?? 0;
  const activePatch = garden.patches[activePatchId];
  const canPlantHere =
    activePatchId < garden.unlockedPatches && activePatch && activePatch.seed === null;

  const canExpand = garden.unlockedPatches < GARDEN_MAX_PATCHES;
  const canAffordExpand = carrots >= GARDEN_PATCH_UNLOCK_COST;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#102418]/75 p-3">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 border-[#7ad492] bg-[#fffdf7] text-[#183322] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#e5f0df] bg-[#f4fbf0] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#dcfce7] text-[#15803d]">
              {tab === 'plant' ? <Sprout className="h-5 w-5" /> : <ShoppingBag className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-black text-[#183322]">
                {tab === 'plant'
                  ? `Plant Garden Patch #${activePatchId + 1}`
                  : "Oliver's Seed Shop"}
              </h2>
              <p className="truncate text-xs font-semibold text-[#477554]">
                Garden Lv.{gInfo.level} · {gInfo.title} · 🥕 {carrots} Carrots
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Garden"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#d6e6d0] bg-white text-[#285235] transition hover:bg-[#eef7ea]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex gap-2 border-b border-[#e8f2e2] bg-[#fafdf8] px-4 py-2.5 sm:px-5">
          {patchId !== null && (
            <button
              type="button"
              onClick={() => setTab('plant')}
              className={`flex-1 rounded-xl border px-3 py-2 text-xs font-extrabold transition sm:text-sm ${
                tab === 'plant'
                  ? 'border-[#26a65b] bg-[#26a65b] text-white shadow-sm'
                  : 'border-[#d6e6d0] bg-white text-[#275136] hover:bg-[#eef7ea]'
              }`}
            >
              🌱 Plant Patch #{activePatchId + 1}
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('shop')}
            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-extrabold transition sm:text-sm ${
              tab === 'shop'
                ? 'border-[#d97706] bg-[#f59e0b] text-white shadow-sm'
                : 'border-[#e6dec8] bg-white text-[#6b4d1b] hover:bg-[#fff9eb]'
            }`}
          >
            🛒 Oliver&apos;s Seed Shop
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          {tab === 'shop' && onOpenTackle && (
            <button onClick={onOpenTackle} className="w-full rounded-2xl border border-[#7fb8d8] bg-[#e6f4fb] px-4 py-3 text-left text-sm font-extrabold text-[#2f5f7a] shadow-sm active:scale-[0.99]">
              🎣 Oliver&apos;s Tackle: free Twig Rod, rods, bait &amp; bobbers →
            </button>
          )}
          {tab === 'plant' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#dcecd6] bg-[#f6fcf3] px-3.5 py-2.5 text-xs font-semibold text-[#315a3f]">
                <span className="inline-flex items-center gap-1.5">
                  <Droplets className="h-4 w-4 text-[#0284c7]" />
                  Water once while growing for <strong>+25% yield</strong>!
                </span>
                <span className="inline-flex items-center gap-1 text-[#b45309]">
                  <Sparkles className="h-3.5 w-3.5" />
                  10% Giant 2× luck
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {SEED_ORDER.map((seedId) => {
                  const def = GARDEN_SEEDS[seedId];
                  const owned = garden.seeds[seedId] ?? 0;
                  const unlocked = gInfo.level >= def.unlockGardenLevel;
                  const canPlant = canPlantHere && owned > 0;

                  return (
                    <div
                      key={seedId}
                      className={`flex flex-col justify-between rounded-2xl border p-3 transition ${
                        canPlant
                          ? 'border-[#7ad492] bg-white shadow-sm'
                          : 'border-[#e3ebe0] bg-[#f7faf6]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#f1f9ee] text-xl">
                            {SEED_EMOJI[seedId]}
                          </span>
                          <div>
                            <div className="text-sm font-black text-[#183322]">{def.name}</div>
                            <div className="flex items-center gap-2 text-[11px] font-bold text-[#4a7457]">
                              <span className="inline-flex items-center gap-0.5">
                                <Clock className="h-3 w-3" />
                                {formatGardenTimer(def.growDurationSec)}
                              </span>
                              <span>·</span>
                              <span>{def.yieldLabel}</span>
                            </div>
                          </div>
                        </div>
                        <span
                          className={`rounded-lg px-2 py-0.5 text-xs font-black ${
                            owned > 0
                              ? 'bg-[#dcfce7] text-[#15803d]'
                              : 'bg-[#eef2ed] text-[#6d8273]'
                          }`}
                        >
                          ×{owned}
                        </span>
                      </div>

                      <p className="mt-2 text-[11px] font-semibold leading-snug text-[#4d6f58]">
                        {def.description}
                      </p>

                      <div className="mt-2.5 flex items-center gap-2">
                        {owned > 0 ? (
                          <button
                            type="button"
                            disabled={!canPlant}
                            onClick={() => {
                              if (onPlantSeed(activePatchId, seedId)) {
                                onClose();
                              }
                            }}
                            className="w-full rounded-xl bg-[#26a65b] px-3 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#1e8c4c] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Plant {def.shortName}
                          </button>
                        ) : def.costCarrots === null ? (
                          <div className="w-full rounded-xl border border-[#f5d08a] bg-[#fffbeb] px-3 py-2 text-center text-[11px] font-extrabold text-[#92400e]">
                            Earn from Garden Quests
                          </div>
                        ) : !unlocked ? (
                          <div className="flex w-full items-center justify-center gap-1 rounded-xl border border-[#dce5da] bg-[#f1f5f0] px-3 py-2 text-[11px] font-extrabold text-[#5d7564]">
                            <Lock className="h-3.5 w-3.5" />
                            Unlocks at Garden Lv.{def.unlockGardenLevel}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={carrots < def.costCarrots}
                            onClick={() => onBuySeed(seedId, 1)}
                            className="w-full rounded-xl border border-[#f3c46c] bg-[#fff8e6] px-3 py-2 text-xs font-extrabold text-[#92400e] transition hover:bg-[#ffefc4] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Buy 1 Seed (🥕 {def.costCarrots})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              {/* Expand Garden Banner */}
              <div className="rounded-2xl border border-[#e3efd9] bg-[#f8fdf5] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-[#183322]">
                      Burrow Garden Size: {garden.unlockedPatches} / {GARDEN_MAX_PATCHES} Patches
                    </div>
                    <p className="text-xs font-semibold text-[#4c7559]">
                      {canExpand
                        ? 'Unlock 3 more raised soil beds beside Your Home Burrow!'
                        : 'All 12 cozy garden patches are unlocked!'}
                    </p>
                  </div>
                  {canExpand ? (
                    <button
                      type="button"
                      disabled={!canAffordExpand}
                      onClick={() => onUnlockPatches()}
                      className="rounded-xl bg-[#26a65b] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#1e8c4c] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Unlock +3 Patches (🥕 {GARDEN_PATCH_UNLOCK_COST})
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-xl bg-[#dcfce7] px-3 py-1.5 text-xs font-extrabold text-[#166534]">
                      <Check className="h-3.5 w-3.5" /> Fully Expanded
                    </span>
                  )}
                </div>
              </div>

              {/* Seed Shop Cards */}
              <div className="space-y-2.5">
                {SEED_ORDER.map((seedId) => {
                  const def = GARDEN_SEEDS[seedId];
                  const owned = garden.seeds[seedId] ?? 0;
                  const unlocked = gInfo.level >= def.unlockGardenLevel;
                  const price = def.costCarrots;
                  const canBuy1 = price !== null && unlocked && carrots >= price;
                  const canBuy5 = price !== null && unlocked && carrots >= price * 5;

                  return (
                    <div
                      key={seedId}
                      className={`flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 sm:flex-row sm:items-center ${
                        unlocked && price !== null
                          ? 'border-[#d8e9d3] bg-white shadow-sm'
                          : 'border-[#e4ebe2] bg-[#f6f9f5]'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#f2faef] text-2xl">
                          {SEED_EMOJI[seedId]}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-black text-[#183322]">
                              {def.name}
                            </span>
                            <span className="rounded-md bg-[#eef7eb] px-2 py-0.5 text-[11px] font-extrabold text-[#2b6840]">
                              In Pouch: {owned}
                            </span>
                            {seedId === 'sunflower' && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-[#fef3c7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#b45309]">
                                <Sun className="h-3 w-3" /> Full Garden = +1 Brigade Bunny
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#4a7457]">
                            <span>⏱ {formatGardenTimer(def.growDurationSec)}</span>
                            <span>·</span>
                            <span>{def.yieldLabel}</span>
                            <span>·</span>
                            <span>+{def.xpReward} XP</span>
                          </div>
                          <p className="mt-0.5 text-[11px] font-semibold text-[#55745f]">
                            {def.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 sm:flex-col sm:items-end">
                        {price === null ? (
                          <span className="rounded-xl border border-[#f5d08a] bg-[#fffbeb] px-3 py-1.5 text-[11px] font-extrabold text-[#92400e]">
                            Quest Reward Only
                          </span>
                        ) : !unlocked ? (
                          <span className="inline-flex items-center gap-1 rounded-xl border border-[#d7e2d4] bg-[#eef3ed] px-3 py-1.5 text-[11px] font-extrabold text-[#5a7262]">
                            <Lock className="h-3.5 w-3.5" />
                            Garden Lv.{def.unlockGardenLevel}
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={!canBuy1}
                              onClick={() => onBuySeed(seedId, 1)}
                              className="rounded-xl bg-[#26a65b] px-3 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#1e8c4c] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              +1 (🥕 {price})
                            </button>
                            <button
                              type="button"
                              disabled={!canBuy5}
                              onClick={() => onBuySeed(seedId, 5)}
                              className="rounded-xl border border-[#7ad492] bg-[#ecfdf3] px-2.5 py-2 text-xs font-extrabold text-[#166534] transition hover:bg-[#dcfce7] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              +5 (🥕 {price * 5})
                            </button>
                          </div>
                        )}
                      </div>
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
