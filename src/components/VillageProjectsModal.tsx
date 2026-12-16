import {
  CheckCircle2,
  Compass,
  Hammer,
  Play,
  Sparkles,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { HudSnapshot, QuestCost, VillageProjectId, WorldEventKind } from '../game/types';
import { VILLAGE_PROJECTS, VillageProjectDef } from '../game/villageProjects';
import {
  BerryIcon,
  CarrotIcon,
  CloverIcon,
  GoldenCarrotIcon,
  MushroomIcon,
} from './CollectibleIcons';

interface VillageProjectsModalProps {
  hud: HudSnapshot;
  onBuildProject: (projectId: VillageProjectId) => boolean;
  onStartHideAndSeek: () => boolean;
  onCancelHideAndSeek: () => void;
  onTriggerWorldEvent: (kind?: WorldEventKind) => void;
  onTrackWorldPoint: (goalId: string) => void;
  onClose: () => void;
}

function canAffordCost(hud: HudSnapshot, cost: QuestCost): boolean {
  if ((cost.carrots ?? 0) > hud.carrots) return false;
  if ((cost.goldenCarrots ?? 0) > hud.goldenCarrots) return false;
  if ((cost.clovers ?? 0) > hud.clovers) return false;
  if ((cost.berries ?? 0) > hud.berries) return false;
  if ((cost.mushrooms ?? 0) > hud.mushrooms) return false;
  return true;
}

function CostChips({ hud, cost }: { hud: HudSnapshot; cost: QuestCost }) {
  const entries: Array<{
    key: string;
    need: number;
    have: number;
    icon: React.ReactNode;
  }> = [];
  if (cost.carrots)
    entries.push({
      key: 'carrots',
      need: cost.carrots,
      have: hud.carrots,
      icon: <CarrotIcon className="h-3.5 w-3.5" />,
    });
  if (cost.goldenCarrots)
    entries.push({
      key: 'golden',
      need: cost.goldenCarrots,
      have: hud.goldenCarrots,
      icon: <GoldenCarrotIcon className="h-3.5 w-3.5" />,
    });
  if (cost.berries)
    entries.push({
      key: 'berries',
      need: cost.berries,
      have: hud.berries,
      icon: <BerryIcon className="h-3.5 w-3.5" />,
    });
  if (cost.mushrooms)
    entries.push({
      key: 'mushrooms',
      need: cost.mushrooms,
      have: hud.mushrooms,
      icon: <MushroomIcon className="h-3.5 w-3.5" />,
    });
  if (cost.clovers)
    entries.push({
      key: 'clovers',
      need: cost.clovers,
      have: hud.clovers,
      icon: <CloverIcon className="h-3.5 w-3.5" />,
    });

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {entries.map((e) => {
        const ok = e.have >= e.need;
        return (
          <span
            key={e.key}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${
              ok
                ? 'border-[#8edba9] bg-[#ecfff2] text-[#157a3c]'
                : 'border-[#f0c7b4] bg-[#fff4ee] text-[#b84c27]'
            }`}
          >
            {e.icon}
            {e.have}/{e.need}
          </span>
        );
      })}
    </div>
  );
}

export function VillageProjectsModal({
  hud,
  onBuildProject,
  onStartHideAndSeek,
  onCancelHideAndSeek,
  onTriggerWorldEvent,
  onTrackWorldPoint,
  onClose,
}: VillageProjectsModalProps) {
  const [tab, setTab] = useState<'projects' | 'events'>('projects');
  const [justBuiltId, setJustBuiltId] = useState<VillageProjectId | null>(null);

  const builtCount = hud.builtProjects.length;
  const totalProjects = VILLAGE_PROJECTS.length;

  const handleBuild = (p: VillageProjectDef) => {
    const ok = onBuildProject(p.id);
    if (ok) {
      setJustBuiltId(p.id);
    }
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#182c1f]/65 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border-[3px] border-[#8fd6a8] bg-[#fffdf7] text-[#1d3526] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#d8efe0] bg-gradient-to-r from-[#eafaf0] via-[#fff9e8] to-[#eef7ff] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#2eb85c] text-white shadow-sm">
              <Hammer className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#1d3526]">
                Cloverfield Village Builder
              </h2>
              <p className="text-xs font-semibold text-[#4b6e58]">
                {builtCount}/{totalProjects} Village Projects Built · {hud.hideAndSeekWins} Hide &amp; Seek Wins · {hud.eventsCompleted} Events Cleared
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Village Builder"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#c7e6d2] bg-white text-[#355943] hover:bg-[#eaf7ef]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="flex items-center gap-2 border-b border-[#e2f2e7] bg-[#f7fcf9] px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab('projects')}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
              tab === 'projects'
                ? 'bg-[#2eb85c] text-white shadow-sm'
                : 'bg-white text-[#3d614b] hover:bg-[#eaf7ef]'
            }`}
          >
            <Hammer className="h-3.5 w-3.5" />
            Village Projects ({builtCount}/{totalProjects})
          </button>
          <button
            type="button"
            onClick={() => setTab('events')}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
              tab === 'events'
                ? 'bg-[#e87924] text-white shadow-sm'
                : 'bg-white text-[#3d614b] hover:bg-[#fff3e6]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Hide &amp; Seek + Valley Events
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'projects' ? (
            <div className="space-y-3">
              {justBuiltId && (
                <div className="rounded-2xl border-2 border-[#7edba0] bg-[#edfff3] px-4 py-2.5 text-xs font-extrabold text-[#167a3c]">
                  Project constructed in Cloverfield Village! Close this menu to walk around and admire your new village upgrade.
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {VILLAGE_PROJECTS.map((project) => {
                  const built = hud.builtProjects.includes(project.id);
                  const affordable = !built && canAffordCost(hud, project.cost);
                  return (
                    <div
                      key={project.id}
                      className={`flex flex-col justify-between rounded-2xl border-2 p-3.5 transition ${
                        built
                          ? 'border-[#86daa4] bg-[#f1fff5]'
                          : 'border-[#e3eee6] bg-white'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-display text-sm font-extrabold text-[#1d3526]">
                              {project.name}
                            </h3>
                            <p className="text-[11px] font-bold text-[#5e806b]">
                              {project.locationName}
                            </p>
                          </div>
                          {built ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#2eb85c] px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                              <CheckCircle2 className="h-3 w-3" />
                              Built
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-[#fff3d6] px-2 py-0.5 text-[10px] font-extrabold text-[#b86b00]">
                              +{project.xpReward} XP
                            </span>
                          )}
                        </div>

                        <p className="mt-1.5 text-xs font-medium leading-snug text-[#466352]">
                          {project.tagline}
                        </p>

                        <div className="mt-2 rounded-xl bg-[#f4faf6] px-2.5 py-1.5 text-[11px] font-extrabold text-[#1d7a44]">
                          Perk: {project.perkLabel}
                        </div>
                      </div>

                      <div className="mt-3 space-y-2">
                        {!built && <CostChips hud={hud} cost={project.cost} />}
                        {built ? (
                          <div className="text-center text-[11px] font-extrabold text-[#228c4a]">
                            Active &amp; shining in Cloverfield Village!
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!affordable}
                            onClick={() => handleBuild(project)}
                            className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
                              affordable
                                ? 'bg-[#2eb85c] text-white shadow-[0_3px_0_#1e8a42] hover:bg-[#25a450] active:translate-y-0.5'
                                : 'cursor-not-allowed bg-[#e6eee9] text-[#8ba394]'
                            }`}
                          >
                            <Hammer className="h-3.5 w-3.5" />
                            {affordable ? 'Build in Village!' : 'Gather More Harvest'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Baby Bunny Hide-and-Seek Card */}
              <div className="rounded-2xl border-2 border-[#f4acc5] bg-[#fff7fa] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-extrabold text-[#8a234b]">
                      Baby Bunny Hide-and-Seek
                    </h3>
                    <p className="mt-0.5 text-xs font-semibold text-[#6e4255]">
                      3 of your rescued babies dash off to hide in a region! Find all 3 for{' '}
                      <span className="font-extrabold text-[#b86700]">
                        +120 XP, +2 Golden Carrots &amp; +12 Carrots
                      </span>
                      .
                    </p>
                  </div>
                  <span className="rounded-full bg-[#ffe3ee] px-2.5 py-1 font-mono text-[11px] font-extrabold text-[#b8285c]">
                    {hud.hideAndSeekWins} Wins
                  </span>
                </div>

                {hud.activeHideAndSeek ? (
                  <div className="mt-3 rounded-xl border border-[#f5b8ce] bg-white p-3">
                    <div className="flex items-center justify-between text-xs font-extrabold text-[#8a234b]">
                      <span>
                        Searching {hud.activeHideAndSeek.regionName} ({hud.activeHideAndSeek.foundIds.length}/
                        {hud.activeHideAndSeek.totalCount} found)
                      </span>
                      <span className="font-mono text-[#d6336c]">
                        {formatCountdown(Math.ceil(hud.activeHideAndSeek.timeLeft))}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-[#5e4650]">
                      Clue: “{hud.activeHideAndSeek.clue}”
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onTrackWorldPoint('active_hide_seek');
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#e64072] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#cc2f60]"
                      >
                        <Compass className="h-3.5 w-3.5" />
                        Track Hider
                      </button>
                      <button
                        type="button"
                        onClick={onCancelHideAndSeek}
                        className="rounded-xl border border-[#e5c4d0] bg-white px-3 py-1.5 text-xs font-bold text-[#6b4855] hover:bg-[#fff0f5]"
                      >
                        End Round
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3">
                    {hud.rescuedBabies.length < 3 ? (
                      <p className="text-xs font-bold text-[#9c4b68]">
                        Rescue at least 3 lost baby bunnies to unlock Hide-and-Seek ({hud.rescuedBabies.length}/3 rescued).
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (onStartHideAndSeek()) onClose();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#e64072] px-4 py-2 text-xs font-extrabold text-white shadow-[0_3px_0_#b82854] hover:bg-[#cf3363]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        Start Hide &amp; Seek Round!
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Rotating Live World Events Card */}
              <div className="rounded-2xl border-2 border-[#ffd280] bg-[#fffaf0] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-extrabold text-[#7d4708]">
                      Live Rotating Valley Events
                    </h3>
                    <p className="mt-0.5 text-xs font-semibold text-[#6e5534]">
                      Every few minutes, a special event rolls into the valley: Golden Carrot Showers, Glowing Firefly Swarms, or Pippin’s Traveling Merchant Cart!
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#ffefc9] px-2.5 py-1 font-mono text-[11px] font-extrabold text-[#a65f00]">
                    <Timer className="h-3 w-3" />
                    {hud.activeWorldEvent
                      ? `${formatCountdown(Math.ceil(hud.activeWorldEvent.timeLeft))} left`
                      : `Next in ${formatCountdown(hud.nextEventInSec)}`}
                  </span>
                </div>

                {hud.activeWorldEvent ? (
                  <div className="mt-3 rounded-xl border border-[#f5d38c] bg-white p-3">
                    <p className="text-xs font-extrabold text-[#7d4708]">
                      Active Now: {hud.activeWorldEvent.title}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-[#63513a]">
                      {hud.activeWorldEvent.subtitle}
                      {hud.activeWorldEvent.kind !== 'merchant_wagon' &&
                        ` (${hud.activeWorldEvent.progress}/${hud.activeWorldEvent.target})`}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onTrackWorldPoint('active_world_event');
                        onClose();
                      }}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-[#eb8c1e] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#d17811]"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      Point Compass to Event
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onTriggerWorldEvent('golden_shower');
                        onClose();
                      }}
                      className="rounded-xl border border-[#f2c977] bg-white px-3 py-1.5 text-xs font-extrabold text-[#8c5406] hover:bg-[#fff4d9]"
                    >
                      Golden Carrot Shower
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onTriggerWorldEvent('firefly_catch');
                        onClose();
                      }}
                      className="rounded-xl border border-[#a6e09e] bg-white px-3 py-1.5 text-xs font-extrabold text-[#1e783d] hover:bg-[#ecfff0]"
                    >
                      Firefly Swarm
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onTriggerWorldEvent('merchant_wagon');
                        onClose();
                      }}
                      className="rounded-xl border border-[#a8c6f5] bg-white px-3 py-1.5 text-xs font-extrabold text-[#2a5da8] hover:bg-[#edf5ff]"
                    >
                      Pippin’s Merchant Cart
                    </button>
                  </div>
                )}
              </div>

              {/* Natural Harvest Regrowth Note */}
              <div className="flex items-start gap-2.5 rounded-2xl border border-[#c7e6d2] bg-[#f2fbf5] p-3.5 text-xs font-semibold text-[#395e47]">
                <Sun className="mt-0.5 h-4 w-4 shrink-0 text-[#28a85a]" />
                <span>
                  <strong className="font-extrabold text-[#1d3526]">Natural Valley Regrowth:</strong>{' '}
                  Picked outdoor carrots, berries, mushrooms, and clovers naturally sprout back every 5–10 minutes while you roam elsewhere—or ring the Springtime Bell in Cloverfield Square for an instant full bloom!
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
