import { Award, Compass, Flag, Gift, Heart, Sparkles } from 'lucide-react';
import { HudToast } from '../game/types';
import {
  BerryIcon,
  CarrotIcon,
  CloverIcon,
  GoldenCarrotIcon,
  MushroomIcon,
} from './CollectibleIcons';

interface ToastFeedProps {
  toast: HudToast | null;
}

export function ToastFeed({ toast }: ToastFeedProps) {
  if (!toast) return null;

  const isMilestone =
    toast.kind === 'level' ||
    toast.kind === 'discovery' ||
    toast.kind === 'quest' ||
    toast.kind === 'trial' ||
    toast.kind === 'rescue' ||
    toast.kind === 'costume';

  if (isMilestone) {
    return (
      <div className="pointer-events-none fixed inset-x-0 top-[128px] z-30 flex justify-center px-3 sm:inset-x-auto sm:left-[300px] sm:right-4 sm:top-[108px] sm:bottom-auto sm:px-0">
        <div
          className={`animate-banner-in flex w-fit max-w-[min(28rem,calc(100vw-1.5rem))] items-start gap-2.5 overflow-hidden rounded-2xl border-2 px-3.5 py-2.5 shadow-xl sm:max-w-full sm:items-center sm:gap-3 sm:border-[3px] sm:px-5 sm:py-3 ${
            toast.kind === 'rescue' || toast.kind === 'costume'
              ? 'border-[#f59cb8] bg-[#fff7fa]/98'
              : 'border-[#7fd99b] bg-white/96'
          }`}
        >
          {toast.kind === 'rescue' ? (
            <Heart className="mt-0.5 h-5 w-5 shrink-0 fill-[#ec4880] text-[#ec4880] sm:mt-0 sm:h-6 sm:w-6" />
          ) : toast.kind === 'costume' ? (
            <Gift className="mt-0.5 h-5 w-5 shrink-0 text-[#ec4880] sm:mt-0 sm:h-6 sm:w-6" />
          ) : toast.kind === 'level' ? (
            <Award className="mt-0.5 h-5 w-5 shrink-0 text-[#f59e0b] sm:mt-0 sm:h-6 sm:w-6" />
          ) : toast.kind === 'quest' ? (
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#7c4dff] sm:mt-0 sm:h-6 sm:w-6" />
          ) : toast.kind === 'trial' ? (
            <Flag className="mt-0.5 h-5 w-5 shrink-0 text-[#ff8c24] sm:mt-0 sm:h-6 sm:w-6" />
          ) : (
            <Compass className="mt-0.5 h-5 w-5 shrink-0 text-[#2da0e8] sm:mt-0 sm:h-6 sm:w-6" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-bold leading-snug text-[#1d3526] break-words sm:text-lg">
              {toast.title}
            </p>
            {toast.subtitle && (
              <p className="mt-0.5 text-[11px] font-semibold leading-snug text-[#476855] break-words">
                {toast.subtitle}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const renderToastIcon = () => {
    switch (toast.kind) {
      case 'carrot':
        return <CarrotIcon className="h-4 w-4 shrink-0 sm:h-6 sm:w-6" />;
      case 'golden':
        return <GoldenCarrotIcon className="h-4 w-4 shrink-0 sm:h-6 sm:w-6" />;
      case 'berry':
        return <BerryIcon className="h-4 w-4 shrink-0 sm:h-6 sm:w-6" />;
      case 'mushroom':
        return <MushroomIcon className="h-4 w-4 shrink-0 sm:h-6 sm:w-6" />;
      case 'clover':
        return <CloverIcon className="h-4 w-4 shrink-0 sm:h-6 sm:w-6" />;
      default:
        return <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#2da0e8]" />;
    }
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[190px] z-25 flex justify-center px-3 sm:inset-x-auto sm:left-[300px] sm:right-4 sm:top-[108px] sm:bottom-auto sm:px-0">
      <div className="animate-toast-in flex w-fit max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-center gap-x-2 gap-y-0.5 overflow-hidden rounded-2xl border-2 border-[#a4dfba] bg-white/96 px-3 py-1.5 shadow-md sm:max-w-full sm:gap-x-2.5 sm:rounded-full sm:border-[3px] sm:border-[#5fcf86] sm:px-5 sm:py-2.5 sm:shadow-xl">
        {renderToastIcon()}
        <span className="min-w-0 text-center text-xs font-extrabold leading-snug text-[#1d3526] break-words sm:text-base">
          {toast.title}
        </span>
        {toast.subtitle && (
          <span className="min-w-0 text-center font-mono text-[11px] font-bold leading-snug text-[#28a85a] break-words sm:text-sm">
            {toast.subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
