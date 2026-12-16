import { Backpack, CheckCircle2, ClipboardList, Gift, Heart, Navigation, Sparkles, X } from 'lucide-react';
import { HudSnapshot, QuestCost } from '../game/types';
import { QUESTS } from '../game/worldData';
import { CollectibleIcon, CollectibleIconKind } from './CollectibleIcons';

interface BackpackModalProps {
  hud: HudSnapshot;
  onTrackGoal: (goalId: string) => void;
  onClose: () => void;
}

interface RequirementRow {
  key: keyof QuestCost;
  iconKind: CollectibleIconKind;
  label: string;
  have: number;
  need: number;
}

export function BackpackModal({ hud, onTrackGoal, onClose }: BackpackModalProps) {
  const inventoryCards: Array<{
    kind: CollectibleIconKind;
    name: string;
    count: number;
    accentBg: string;
    accentBorder: string;
    hint: string;
  }> = [
    {
      kind: 'carrot',
      name: 'Carrots',
      count: hud.carrots,
      accentBg: 'bg-[#fff6ed]',
      accentBorder: 'border-[#ffd2ab]',
      hint: 'Found along paths & sunny fields',
    },
    {
      kind: 'golden_carrot',
      name: 'Golden Carrots',
      count: hud.goldenCarrots,
      accentBg: 'bg-[#fffbeb]',
      accentBorder: 'border-[#fde078]',
      hint: 'Hidden on high overlooks & inside attics',
    },
    {
      kind: 'berry',
      name: 'Wild Berries',
      count: hud.berries,
      accentBg: 'bg-[#fff2f7]',
      accentBorder: 'border-[#f7b8cf]',
      hint: 'Grow near shrubs in Meadows & Orchard',
    },
    {
      kind: 'mushroom',
      name: 'Forest Mushrooms',
      count: hud.mushrooms,
      accentBg: 'bg-[#fff6eb]',
      accentBorder: 'border-[#f7ca94]',
      hint: 'Found in Whispering Woods & Ridge',
    },
    {
      kind: 'clover',
      name: 'Lucky Clovers',
      count: hud.clovers,
      accentBg: 'bg-[#effcf3]',
      accentBorder: 'border-[#96e0af]',
      hint: 'Glowing four-leaf clovers with light beams',
    },
  ];

  const getBreakdown = (cost: QuestCost): RequirementRow[] => {
    const rows: RequirementRow[] = [];
    if (cost.carrots) {
      rows.push({
        key: 'carrots',
        iconKind: 'carrots',
        label: 'Carrots',
        have: hud.carrots,
        need: cost.carrots,
      });
    }
    if (cost.goldenCarrots) {
      rows.push({
        key: 'goldenCarrots',
        iconKind: 'goldenCarrots',
        label: 'Golden Carrots',
        have: hud.goldenCarrots,
        need: cost.goldenCarrots,
      });
    }
    if (cost.berries) {
      rows.push({
        key: 'berries',
        iconKind: 'berries',
        label: 'Wild Berries',
        have: hud.berries,
        need: cost.berries,
      });
    }
    if (cost.clovers) {
      rows.push({
        key: 'clovers',
        iconKind: 'clovers',
        label: 'Lucky Clovers',
        have: hud.clovers,
        need: cost.clovers,
      });
    }
    if (cost.mushrooms) {
      rows.push({
        key: 'mushrooms',
        iconKind: 'mushrooms',
        label: 'Forest Mushrooms',
        have: hud.mushrooms,
        need: cost.mushrooms,
      });
    }
    return rows;
  };

  const remainingQuests = QUESTS.filter((q) => !hud.completedQuests.includes(q.id));

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#183828]/35 p-3 sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 border-[#f6ba6f] bg-[#fcfef9] text-[#1d3526] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#f0e5d1] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Backpack className="h-5 w-5 text-[#e87917]" />
            <div>
              <h2 className="font-display text-xl font-bold text-[#1d3526]">Your Backpack</h2>
              <p className="text-xs font-medium text-[#476855]">
                Check what you have and what you still need before heading out
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#5b7d68] transition-colors hover:bg-[#fff4e6] hover:text-[#1d3526]"
            aria-label="Close backpack"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Inventory Grid with real Collectible Icons */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {inventoryCards.map((item) => (
              <div
                key={item.name}
                className={`flex flex-col justify-between rounded-2xl border-2 ${item.accentBorder} ${item.accentBg} p-3 shadow-sm`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <CollectibleIcon kind={item.kind} className="h-7 w-7 shrink-0" />
                  <span className="font-mono text-lg font-extrabold text-[#1d3526] tabular-nums">
                    {item.count}
                  </span>
                </div>
                <p className="mt-2 text-xs font-extrabold text-[#1d3526]">{item.name}</p>
                <p className="mt-0.5 text-[10px] leading-snug text-[#5b7d68]">{item.hint}</p>
              </div>
            ))}
          </div>

          {/* Active Harvest Order */}
          {hud.activeOrder && (
            <div className="rounded-2xl border-2 border-[#ffd47a] bg-[#fff9eb] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-[#d97706]" />
                  <div>
                    <p className="text-xs font-extrabold text-[#1d3526]">
                      Village Order: {hud.activeOrder.title}
                    </p>
                    <p className="text-[11px] font-medium text-[#6e5628]">
                      Deliver at Cloverfield Order Board · +{hud.activeOrder.xpReward} XP · +
                      {hud.activeOrder.scoreReward} pts
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onTrackGoal('active_order');
                    onClose();
                  }}
                  className="flex items-center gap-1 rounded-xl bg-[#ff8c24] px-3 py-1.5 text-[11px] font-extrabold text-white shadow-sm hover:bg-[#eb7a14] whitespace-nowrap"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>Track Board</span>
                </button>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {getBreakdown(hud.activeOrder.cost).map((row) => {
                  const missing = Math.max(0, row.need - row.have);
                  return (
                    <div
                      key={row.key}
                      className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                        missing === 0
                          ? 'border-[#7fd99b] bg-[#edfff2] text-[#17783a]'
                          : 'border-[#f3c68f] bg-white text-[#9c5308]'
                      }`}
                    >
                      <CollectibleIcon kind={row.iconKind} className="h-4 w-4 shrink-0" />
                      <span>
                        {row.label}: {Math.min(row.have, row.need)}/{row.need}
                      </span>
                      {missing > 0 ? (
                        <span className="font-mono text-[10px] text-[#c95308]">
                          (Need {missing} more)
                        </span>
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#28a85a]" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Story Activities Needed Breakdown */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-[#476855]">
                Countryside &amp; House Activities ({hud.completedQuests.length}/{QUESTS.length}{' '}
                Done)
              </h3>
              <span className="text-[11px] font-semibold text-[#5b7d68]">
                Click Track to set compass beacon
              </span>
            </div>

            {remainingQuests.length === 0 ? (
              <div className="rounded-2xl border-2 border-[#8cd4a1] bg-[#edfff2] p-4 text-center">
                <Sparkles className="mx-auto h-6 w-6 text-[#28a85a]" />
                <p className="mt-1 text-sm font-extrabold text-[#1d3526]">
                  All Countryside Story Activities Complete!
                </p>
                <p className="mt-0.5 text-xs text-[#476855]">
                  Complete Village Harvest Orders, race Hop Dash Ring Trials, or ring the
                  Springtime Bell to keep climbing the live scoreboard!
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {remainingQuests.map((q) => {
                  const rows = getBreakdown(q.cost);
                  const babyGoal = q.autoCompleteOnBabies ?? 0;
                  const costumeGoal = q.autoCompleteOnCostumes ?? 0;
                  const minBabies = q.minRescuedBabies ?? 0;
                  const babyOk =
                    (babyGoal === 0 || hud.rescuedBabies.length >= babyGoal) &&
                    (minBabies === 0 || hud.rescuedBabies.length >= minBabies);
                  const costumeOk =
                    costumeGoal === 0 || hud.unlockedCostumes.length >= costumeGoal;
                  const allReady =
                    rows.every((r) => r.have >= r.need) && babyOk && costumeOk;
                  return (
                    <div
                      key={q.id}
                      className={`rounded-2xl border-2 p-3.5 ${
                        allReady
                          ? 'border-[#7fd99b] bg-[#edfff2]'
                          : 'border-[#e3efe7] bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold text-[#1d3526]">{q.title}</p>
                          <p className="text-[11px] font-medium text-[#476855]">
                            {q.stationName} · +{q.xpReward} XP · +{q.scoreReward} pts
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onTrackGoal(q.id);
                            onClose();
                          }}
                          className={`flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-extrabold text-white shadow-sm whitespace-nowrap ${
                            allReady
                              ? 'bg-[#7c4dff] hover:bg-[#6a38f2]'
                              : 'bg-[#2da0e8] hover:bg-[#1e8fd6]'
                          }`}
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          <span>{allReady ? 'Ready · Track' : 'Track'}</span>
                        </button>
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {babyGoal > 0 && (
                          <div className="flex items-center gap-1.5 rounded-xl border border-[#f5b8cd] bg-[#fff5f8] px-2.5 py-1 text-[11px] font-bold text-[#c93469]">
                            <Heart className="h-3.5 w-3.5 fill-current" />
                            <span>
                              Lost Babies Rescued: {Math.min(hud.rescuedBabies.length, babyGoal)}/{babyGoal}
                            </span>
                          </div>
                        )}
                        {costumeGoal > 0 && (
                          <div className="flex items-center gap-1.5 rounded-xl border border-[#d6c2ff] bg-[#f6f2ff] px-2.5 py-1 text-[11px] font-bold text-[#6638cc]">
                            <Gift className="h-3.5 w-3.5" />
                            <span>
                              Costume Bubbles: {Math.min(hud.unlockedCostumes.length, costumeGoal)}/{costumeGoal}
                            </span>
                          </div>
                        )}
                        {minBabies > 0 && hud.rescuedBabies.length < minBabies && (
                          <div className="flex items-center gap-1.5 rounded-xl border border-[#f5b8cd] bg-[#fff5f8] px-2.5 py-1 text-[11px] font-bold text-[#c93469]">
                            <Heart className="h-3.5 w-3.5 fill-current" />
                            <span>
                              Requires {minBabies} Rescued Babies ({hud.rescuedBabies.length}/{minBabies})
                            </span>
                          </div>
                        )}
                        {rows.map((row) => {
                          const missing = Math.max(0, row.need - row.have);
                          return (
                            <div
                              key={row.key}
                              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                                missing === 0
                                  ? 'border-[#7fd99b] bg-white text-[#17783a]'
                                  : 'border-[#f3c68f] bg-[#fffaf2] text-[#9c5308]'
                              }`}
                            >
                              <CollectibleIcon kind={row.iconKind} className="h-4 w-4 shrink-0" />
                              <span>
                                {row.label}: {Math.min(row.have, row.need)}/{row.need}
                              </span>
                              {missing > 0 ? (
                                <span className="font-mono text-[10px] text-[#c95308]">
                                  (Missing {missing})
                                </span>
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5 text-[#28a85a]" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-[#f0e5d1] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-[#e87917] px-5 py-2 text-xs font-extrabold text-white shadow-md transition-colors hover:bg-[#d1680c]"
          >
            Back to Exploring (B)
          </button>
        </div>
      </div>
    </div>
  );
}
