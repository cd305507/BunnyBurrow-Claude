import { Sparkles, Store, X } from 'lucide-react';
import { useState } from 'react';
import { HudSnapshot, QuestCost } from '../game/types';
import { MERCHANT_TRADES, MerchantTradeOffer } from '../game/worldEvents';
import {
  BerryIcon,
  CarrotIcon,
  CloverIcon,
  GoldenCarrotIcon,
  MushroomIcon,
} from './CollectibleIcons';

interface MerchantCartModalProps {
  hud: HudSnapshot;
  onExecuteTrade: (offer: MerchantTradeOffer) => boolean;
  onClose: () => void;
}

function canAfford(hud: HudSnapshot, cost: QuestCost): boolean {
  if ((cost.carrots ?? 0) > hud.carrots) return false;
  if ((cost.goldenCarrots ?? 0) > hud.goldenCarrots) return false;
  if ((cost.berries ?? 0) > hud.berries) return false;
  if ((cost.mushrooms ?? 0) > hud.mushrooms) return false;
  if ((cost.clovers ?? 0) > hud.clovers) return false;
  return true;
}

export function MerchantCartModal({
  hud,
  onExecuteTrade,
  onClose,
}: MerchantCartModalProps) {
  const [lastTradeNote, setLastTradeNote] = useState<string | null>(null);

  const handleTrade = (offer: MerchantTradeOffer) => {
    if (onExecuteTrade(offer)) {
      setLastTradeNote(`Traded for ${offer.title}! (${offer.rewardLabel})`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#182c1f]/65 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] border-[3px] border-[#8cb5f0] bg-[#fffdf7] text-[#1d3526] shadow-2xl">
        <div className="flex items-center justify-between border-b-2 border-[#dce9fb] bg-gradient-to-r from-[#ebf3ff] via-[#fff7e6] to-[#ffedf2] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#4374c7] text-white shadow-sm">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#1d3526]">
                Pippin’s Traveling Cart
              </h2>
              <p className="text-xs font-semibold text-[#4d6380]">
                Specialty valley swaps &amp; golden bundles!
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Pippin's Cart"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#c9dcf7] bg-white text-[#3b5273] hover:bg-[#edf4ff]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
          {lastTradeNote && (
            <div className="flex items-center gap-2 rounded-2xl border border-[#8fdba9] bg-[#edfff3] px-3.5 py-2 text-xs font-extrabold text-[#167a3c]">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>{lastTradeNote}</span>
            </div>
          )}

          {MERCHANT_TRADES.map((offer) => {
            const ok = canAfford(hud, offer.cost);
            return (
              <div
                key={offer.id}
                className="flex flex-col gap-2.5 rounded-2xl border-2 border-[#e4ecf7] bg-white p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-extrabold text-[#1d3526]">
                      {offer.title}
                    </h3>
                    <p className="mt-0.5 text-xs font-medium text-[#52695b]">
                      {offer.subtitle}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-xl bg-[#fff3d6] px-2.5 py-1 text-[11px] font-extrabold text-[#a86200]">
                    {offer.rewardLabel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-extrabold">
                    {offer.cost.carrots && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#fff5eb] px-2 py-0.5 text-[#c25408]">
                        <CarrotIcon className="h-3.5 w-3.5" />
                        {hud.carrots}/{offer.cost.carrots}
                      </span>
                    )}
                    {offer.cost.goldenCarrots && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#fff9e0] px-2 py-0.5 text-[#a87000]">
                        <GoldenCarrotIcon className="h-3.5 w-3.5" />
                        {hud.goldenCarrots}/{offer.cost.goldenCarrots}
                      </span>
                    )}
                    {offer.cost.berries && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#fff0f5] px-2 py-0.5 text-[#bd295c]">
                        <BerryIcon className="h-3.5 w-3.5" />
                        {hud.berries}/{offer.cost.berries}
                      </span>
                    )}
                    {offer.cost.mushrooms && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#fff6eb] px-2 py-0.5 text-[#b55c09]">
                        <MushroomIcon className="h-3.5 w-3.5" />
                        {hud.mushrooms}/{offer.cost.mushrooms}
                      </span>
                    )}
                    {offer.cost.clovers && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#edfff2] px-2 py-0.5 text-[#188740]">
                        <CloverIcon className="h-3.5 w-3.5" />
                        {hud.clovers}/{offer.cost.clovers}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!ok}
                    onClick={() => handleTrade(offer)}
                    className={`rounded-xl px-4 py-1.5 text-xs font-extrabold transition ${
                      ok
                        ? 'bg-[#4374c7] text-white shadow-[0_2px_0_#2b5194] hover:bg-[#3664b3]'
                        : 'cursor-not-allowed bg-[#e6edf5] text-[#8fa0b5]'
                    }`}
                  >
                    {ok ? 'Swap!' : 'Need More'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
