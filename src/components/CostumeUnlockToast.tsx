import { Check, Sparkles, X } from 'lucide-react';
import {
  BunnyAppearance,
  CostumeUnlockEvent,
  EarAccessoryId,
  GlassesStyleId,
  HatStyleId,
  PackStyleId,
  ScarfColorId,
} from '../game/types';
import { BunnyPortraitSvg } from './CustomizeModal';

interface CostumeUnlockToastProps {
  event: CostumeUnlockEvent | null;
  appearance: BunnyAppearance;
  onWearNow: (nextAppearance: BunnyAppearance) => void;
  onDismiss: () => void;
}

export function applyCostumeToAppearance(
  base: BunnyAppearance,
  event: CostumeUnlockEvent,
): BunnyAppearance {
  switch (event.category) {
    case 'hat':
      return { ...base, hatStyle: event.itemId as HatStyleId };
    case 'ear':
      return { ...base, earAccessory: event.itemId as EarAccessoryId };
    case 'scarf':
      return { ...base, scarfColor: event.itemId as ScarfColorId };
    case 'pack':
      return { ...base, packStyle: event.itemId as PackStyleId };
    case 'glasses':
      return { ...base, glasses: event.itemId as GlassesStyleId };
  }
}

const CONFETTI_PIECES = [
  { left: '8%', top: '12%', bg: '#ff6b9d', rot: '-20deg', w: 8, h: 5 },
  { left: '19%', top: '82%', bg: '#ffd23f', rot: '25deg', w: 7, h: 7 },
  { left: '34%', top: '10%', bg: '#56d882', rot: '14deg', w: 9, h: 4 },
  { left: '54%', top: '86%', bg: '#5cc4ff', rot: '-30deg', w: 8, h: 5 },
  { left: '72%', top: '10%', bg: '#b082ff', rot: '28deg', w: 7, h: 7 },
  { left: '88%', top: '20%', bg: '#ff9642', rot: '-16deg', w: 9, h: 4 },
  { left: '92%', top: '76%', bg: '#ff6b9d', rot: '35deg', w: 7, h: 5 },
];

export function CostumeUnlockToast({
  event,
  appearance,
  onWearNow,
  onDismiss,
}: CostumeUnlockToastProps) {
  if (!event) return null;

  const previewAppearance = applyCostumeToAppearance(appearance, event);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[128px] z-35 flex justify-center px-3 sm:inset-x-auto sm:left-[300px] sm:right-4 sm:top-[108px] sm:bottom-auto sm:px-0">
      <div className="pointer-events-auto animate-banner-in relative flex w-full max-w-[min(27rem,calc(100vw-1.5rem))] items-center gap-3 overflow-hidden rounded-3xl border-2 border-[#f7a6c0] bg-[#fffdf9] p-3 shadow-2xl sm:gap-3.5 sm:p-3.5">
        {/* Festive static confetti accents */}
        {CONFETTI_PIECES.map((c, idx) => (
          <span
            key={idx}
            aria-hidden="true"
            className="pointer-events-none absolute rounded-sm opacity-80"
            style={{
              left: c.left,
              top: c.top,
              width: `${c.w}px`,
              height: `${c.h}px`,
              backgroundColor: c.bg,
              transform: `rotate(${c.rot})`,
            }}
          />
        ))}

        {/* Live Bunny Preview wearing the newly unlocked item */}
        <div className="relative z-10 flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border-2 border-[#f7cfe0] bg-gradient-to-b from-[#fff5fa] to-[#f2fbf5] shadow-inner">
          <BunnyPortraitSvg appearance={previewAppearance} className="h-18 w-18" />
        </div>

        <div className="relative z-10 min-w-0 flex-1 pr-5">
          <div className="flex items-center gap-1 text-[10px] font-extrabold tracking-wide text-[#d9366e] uppercase">
            <Sparkles className="h-3 w-3 shrink-0" />
            <span>Prize Bubble Unlocked!</span>
          </div>
          <p className="font-display mt-0.5 text-sm font-bold leading-snug text-[#1d3526] break-words sm:text-base">
            New {event.categoryLabel}: {event.itemName}!
          </p>
          <p className="mt-0.5 text-[11px] font-semibold text-[#476855]">
            {event.totalUnlocked} / {event.totalBubbles} hidden costumes · +50 XP
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onWearNow(previewAppearance)}
              className="inline-flex items-center gap-1 rounded-xl bg-[#ec4880] px-3 py-1 text-[11px] font-extrabold text-white shadow-sm transition-colors hover:bg-[#d9366e]"
            >
              <Check className="h-3 w-3" />
              <span>Wear Now</span>
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-xl border border-[#e3efe7] bg-white px-2.5 py-1 text-[11px] font-bold text-[#476855] transition-colors hover:bg-[#f4fbf7]"
            >
              Keep Current
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss costume preview"
          className="absolute top-2.5 right-2.5 z-10 rounded-full p-1 text-[#6a8775] transition-colors hover:bg-[#fff0f5] hover:text-[#1d3526]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
