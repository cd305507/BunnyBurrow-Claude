import {
  CheckCircle2,
  ClipboardList,
  Layers,
  Navigation,
  PackageCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { createOrderBoardChoices } from '../game/storage';
import { BunnyAppearance, CountrysideOrder, HudSnapshot, QuestCost } from '../game/types';
import { NPCS } from '../game/worldData';
import { CollectibleIcon, CollectibleIconKind } from './CollectibleIcons';
import { BunnyPortraitSvg } from './CustomizeModal';

interface OrderBoardModalProps {
  hud: HudSnapshot;
  onDeliverOrder: (order: CountrysideOrder) => boolean;
  onDeliverAllReady: () => { count: number; xp: number; score: number };
  onTrackOrder: (order: CountrysideOrder) => void;
  onClose: () => void;
}

interface IngredientRow {
  key: keyof QuestCost;
  iconKind: CollectibleIconKind;
  label: string;
  have: number;
  need: number;
}

const PIN_COLORS = ['#e6455d', '#2fb85d', '#f5a623'];
const SLIP_TILTS = ['-rotate-[0.7deg]', 'rotate-[0.45deg]', '-rotate-[0.55deg]'];

const ORDER_NOTES: Record<string, string> = {
  "Hazel's Morning Pastry Batch": 'Fresh out of the oven once we get crisp carrots & sweet berries!',
  "Poppy's Clover Garland": 'Weaving a lucky welcome wreath for all our rescued little bunnies.',
  "Oliver's Trail Provisions": 'Packing warm snacks for a scouting hike toward Whispering Woods.',
  "Barnaby's Starlight Tea": 'Brewing a glowing clover & forest mushroom blend for stargazing.',
  "Maple's Blossom Jam Jars": 'Simmering sunny orchard jam—bring juicy berries & garden carrots!',
  "Bramble's Woodland Stew": 'A hearty kettle of forest mushrooms & sweet root veggies for the square.',
};

function findRequesterAppearance(requester: string): BunnyAppearance {
  const lower = requester.toLowerCase();
  const match = NPCS.find((n) => lower.includes(n.name.toLowerCase()));
  return (
    match?.appearance ?? {
      furColor: 'honey',
      earStyle: 'upright',
      scarfColor: 'clover',
      hatStyle: 'straw',
      earAccessory: 'none',
      packStyle: 'explorer',
      glasses: 'none',
      eyeColor: 'espresso',
    }
  );
}

export function OrderBoardModal({
  hud,
  onDeliverOrder,
  onDeliverAllReady,
  onTrackOrder,
  onClose,
}: OrderBoardModalProps) {
  const [stampedIds, setStampedIds] = useState<string[]>([]);
  const [sessionTotal, setSessionTotal] = useState<{ count: number; xp: number; score: number }>({
    count: 0,
    xp: 0,
    score: 0,
  });

  const orders = useMemo(
    () => createOrderBoardChoices(hud.ordersCompleted),
    [hud.ordersCompleted],
  );

  const getRows = (cost: QuestCost): IngredientRow[] => {
    const rows: IngredientRow[] = [];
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
        label: 'Golden',
        have: hud.goldenCarrots,
        need: cost.goldenCarrots,
      });
    }
    if (cost.berries) {
      rows.push({
        key: 'berries',
        iconKind: 'berries',
        label: 'Berries',
        have: hud.berries,
        need: cost.berries,
      });
    }
    if (cost.mushrooms) {
      rows.push({
        key: 'mushrooms',
        iconKind: 'mushrooms',
        label: 'Mushrooms',
        have: hud.mushrooms,
        need: cost.mushrooms,
      });
    }
    if (cost.clovers) {
      rows.push({
        key: 'clovers',
        iconKind: 'clovers',
        label: 'Clovers',
        have: hud.clovers,
        need: cost.clovers,
      });
    }
    return rows;
  };

  const readyOrders = orders.filter((o) => getRows(o.cost).every((r) => r.have >= r.need));

  const handleDeliverSingle = (order: CountrysideOrder) => {
    if (stampedIds.length > 0) return;
    setStampedIds([order.id]);
    window.setTimeout(() => {
      const ok = onDeliverOrder(order);
      if (ok) {
        setSessionTotal((prev) => ({
          count: prev.count + 1,
          xp: prev.xp + order.xpReward,
          score: prev.score + order.scoreReward,
        }));
      }
      setStampedIds([]);
    }, 200);
  };

  const handleDeliverAll = () => {
    if (stampedIds.length > 0 || readyOrders.length === 0) return;
    setStampedIds(readyOrders.map((o) => o.id));
    window.setTimeout(() => {
      const res = onDeliverAllReady();
      if (res.count > 0) {
        setSessionTotal((prev) => ({
          count: prev.count + res.count,
          xp: prev.xp + res.xp,
          score: prev.score + res.score,
        }));
      }
      setStampedIds([]);
    }, 220);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#183828]/45 p-3 sm:p-4">
      {/* Wooden Timber Outer Frame */}
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border-[5px] border-[#8b5a2b] bg-[#c89660] text-[#261a10] shadow-2xl">
        {/* Carved Wood Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[#7a4b21] bg-[#a36b36] px-4 py-3 text-[#fff9eb] sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#7a4b21] text-[#ffe082] shadow-inner">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display truncate text-lg font-bold tracking-tight sm:text-xl">
                Cloverfield Village Order Board
              </h2>
              <p className="truncate text-[11px] font-semibold text-[#ffefc7]">
                Deliver one slip or batch-fill all ready orders · {hud.ordersCompleted} total
                delivered
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {readyOrders.length > 0 && (
              <button
                type="button"
                disabled={stampedIds.length > 0}
                onClick={handleDeliverAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#27a85a] px-3.5 py-2 text-xs font-extrabold whitespace-nowrap text-white shadow-md transition-colors hover:bg-[#1f914c] active:scale-[0.98]"
              >
                <Layers className="h-4 w-4" />
                <span>Deliver All Ready ({readyOrders.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close order board"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#7a4b21] text-[#fff6df] transition-colors hover:bg-[#5e3817]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live Session Delivery Tally */}
        {sessionTotal.count > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b07d48] bg-[#fef6dc] px-4 py-2 text-xs font-extrabold text-[#2a5c36] sm:px-5">
            <span className="flex items-center gap-1.5">
              <PackageCheck className="h-4 w-4 text-[#27a85a]" />
              Delivered {sessionTotal.count} {sessionTotal.count === 1 ? 'order' : 'orders'} this
              visit (+{sessionTotal.xp} XP · +{sessionTotal.score} pts)!
            </span>
            <span className="text-[11px] font-bold text-[#7c5323]">
              Keep delivering or close to watch goods toss into the basket
            </span>
          </div>
        )}

        {/* Corkboard Interior with 3 Pinned Parchment Slips */}
        <div className="flex-1 overflow-y-auto bg-[radial-gradient(#b37e47_1px,transparent_1px)] bg-[length:14px_14px] p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {orders.map((order, idx) => {
              const rows = getRows(order.cost);
              const isReady = rows.every((r) => r.have >= r.need);
              const isFeatured = hud.activeOrder?.id === order.id;
              const isStamped = stampedIds.includes(order.id);
              const portrait = findRequesterAppearance(order.requester);
              const note =
                ORDER_NOTES[order.title] ??
                'Drop your fresh harvest right into the woven basket below!';

              return (
                <div
                  key={order.id}
                  className={`relative flex flex-col justify-between rounded-2xl border-2 px-3.5 pt-5 pb-3.5 shadow-lg transition-transform ${
                    SLIP_TILTS[idx % SLIP_TILTS.length]
                  } ${
                    isReady
                      ? 'border-[#e6a62e] bg-[#fffcf0]'
                      : 'border-[#dfcaa0] bg-[#fcf6e3]'
                  }`}
                >
                  {/* Pushpin at top center */}
                  <span
                    aria-hidden="true"
                    className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white shadow-md"
                    style={{ backgroundColor: PIN_COLORS[idx % PIN_COLORS.length] }}
                  />

                  {/* Wax Stamp overlay when delivering! */}
                  {isStamped && (
                    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-[#fff8e6]/70">
                      <div className="-rotate-12 rounded-2xl border-4 border-[#c92a42] bg-[#fff0f2] px-4 py-2 text-center shadow-xl">
                        <p className="font-display text-lg font-black tracking-wider text-[#c92a42] uppercase">
                          DELIVERED!
                        </p>
                      </div>
                    </div>
                  )}

                  <div>
                    {/* Villager Portrait & Header */}
                    <div className="flex items-center gap-2.5 border-b border-dashed border-[#dec89e] pb-2.5">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#e3cfa8] bg-white shadow-inner">
                        <BunnyPortraitSvg appearance={portrait} className="h-11 w-11" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[10px] font-extrabold tracking-wide text-[#9c6424] uppercase">
                          {order.requester}
                        </p>
                        <h3 className="font-display text-sm font-bold leading-snug text-[#261a10]">
                          {order.title}
                        </h3>
                      </div>
                    </div>

                    <p className="mt-2 text-[11px] font-medium leading-snug text-[#634c32]">
                      &ldquo;{note}&rdquo;
                    </p>

                    {/* Required Harvest Goods */}
                    <div className="mt-3 space-y-1.5">
                      {rows.map((row) => {
                        const met = row.have >= row.need;
                        return (
                          <div
                            key={row.key}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                              met
                                ? 'border-[#8adba4] bg-[#eefcf2] text-[#176e38]'
                                : 'border-[#e8d5b3] bg-white text-[#784e1c]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <CollectibleIcon kind={row.iconKind} className="h-4 w-4 shrink-0" />
                              <span>{row.label}</span>
                            </div>
                            <div className="flex items-center gap-1 font-mono text-[11px] font-extrabold tabular-nums">
                              <span>
                                {Math.min(row.have, row.need)}/{row.need}
                              </span>
                              {met && <CheckCircle2 className="h-3.5 w-3.5 text-[#28a85a]" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Reward & Action Footer */}
                  <div className="mt-3.5 border-t border-dashed border-[#dec89e] pt-3">
                    <div className="mb-2 flex items-center justify-between text-[11px] font-extrabold text-[#8a5514] tabular-nums">
                      <span className="flex items-center gap-1">
                        <Sparkles className="h-3.5 w-3.5 text-[#e69517]" />+{order.xpReward} XP
                      </span>
                      <span>+{order.scoreReward} pts</span>
                    </div>

                    {isReady ? (
                      <button
                        type="button"
                        disabled={stampedIds.length > 0}
                        onClick={() => handleDeliverSingle(order)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#27a85a] px-3 py-2 text-xs font-extrabold text-white shadow-md transition-colors hover:bg-[#1f914c] active:scale-[0.98]"
                      >
                        <PackageCheck className="h-4 w-4" />
                        <span>Deliver Goods</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onTrackOrder(order);
                          onClose();
                        }}
                        className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-colors ${
                          isFeatured
                            ? 'border border-[#e6a62e] bg-[#fff1cc] text-[#8a520e]'
                            : 'border border-[#d9c094] bg-white text-[#5e4427] hover:bg-[#fff8e8]'
                        }`}
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        <span>{isFeatured ? 'Pinned to Compass' : 'Pin & Gather'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Cozy Satchel Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t-[3px] border-[#7a4b21] bg-[#a36b36] px-4 py-2.5 text-xs font-bold text-[#fff9eb] sm:px-5">
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span className="inline-flex items-center gap-1">
              <CollectibleIcon kind="carrot" className="h-4 w-4" />
              {hud.carrots}
            </span>
            <span className="inline-flex items-center gap-1">
              <CollectibleIcon kind="berry" className="h-4 w-4" />
              {hud.berries}
            </span>
            <span className="inline-flex items-center gap-1">
              <CollectibleIcon kind="mushroom" className="h-4 w-4" />
              {hud.mushrooms}
            </span>
            <span className="inline-flex items-center gap-1">
              <CollectibleIcon kind="clover" className="h-4 w-4" />
              {hud.clovers}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-[#7a4b21] px-4 py-1.5 text-xs font-extrabold whitespace-nowrap text-[#fff9eb] transition-colors hover:bg-[#5e3817]"
            >
              {sessionTotal.count > 0 ? 'Done & Toss Into Basket' : 'Back to Square'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
