import {
  Backpack,
  Compass,
  Flag,
  Hammer,
  Heart,
  Home,
  Map as MapIcon,
  Navigation,
  Palette,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { User } from '../game/account';
import { useLayoutEffect, useRef } from 'react';
import { HudSnapshot } from '../game/types';
import {
  BerryIcon,
  BunnyHeadIcon,
  CarrotIcon,
  CloverIcon,
  GoldenCarrotIcon,
  MushroomIcon,
} from './CollectibleIcons';

interface TopHudProps {
  hud: HudSnapshot;
  isTouchMode: boolean;
  user: User | null;
  onOpenBackpack: () => void;
  onOpenJournal: () => void;
  onOpenMap: () => void;
  onOpenProjects: () => void;
  onOpenCustomize: () => void;
  onOpenPause: () => void;
  onTrackGoal: (goalId: string) => void;
  onLayout?: (layout: HudLayout) => void;
}

/** Live screen edges of the HUD so alerts can sit just below it, never on top of it. */
export interface HudLayout {
  leftRight: number;
  leftBottom: number;
  rightLeft: number;
  rightBottom: number;
}

export function TopHud({
  hud,
  isTouchMode,
  user,
  onOpenBackpack,
  onOpenJournal,
  onOpenMap,
  onOpenProjects,
  onOpenCustomize,
  onOpenPause,
  onTrackGoal,
  onLayout,
}: TopHudProps) {
  const leftColRef = useRef<HTMLDivElement>(null);
  const rightColRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const report = () => {
      const l = leftColRef.current?.getBoundingClientRect();
      const r = rightColRef.current?.getBoundingClientRect();
      if (!l || !r || !onLayout) return;
      onLayout({ leftRight: l.right, leftBottom: l.bottom, rightLeft: r.left, rightBottom: r.bottom });
    };
    report();
    const ro = new ResizeObserver(report);
    if (leftColRef.current) ro.observe(leftColRef.current);
    if (rightColRef.current) ro.observe(rightColRef.current);
    window.addEventListener('resize', report);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', report);
    };
  }, [onLayout]);
  const xpPct = Math.round(hud.levelInfo.progress * 100);
  const goal = hud.trackedGoal;
  const rescuedCount = hud.rescuedBabies.length;

  // Unwrap angle continuously across ±180° so the arrow never whips
  const prevDegRef = useRef(0);
  const prevGoalIdRef = useRef<string | null>(null);
  let arrowDeg = prevDegRef.current;
  if (goal) {
    const rawDeg = (goal.angleDiffRad * 180) / Math.PI;
    if (prevGoalIdRef.current !== goal.id) {
      prevGoalIdRef.current = goal.id;
      prevDegRef.current = rawDeg;
    } else {
      let delta = rawDeg - prevDegRef.current;
      while (delta > 180) delta -= 360;
      while (delta < -180) delta += 360;
      prevDegRef.current += delta;
    }
    arrowDeg = Math.round(prevDegRef.current);
  } else {
    prevGoalIdRef.current = null;
  }

  return (
    <header
      className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-2 sm:gap-4 sm:p-4"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
    >
      {/* Top-Left: Clean Level Pill, Lost Bunnies Journal, Active Trial Timer, & Compass Goal */}
      <div ref={leftColRef} className="pointer-events-auto flex min-w-0 flex-1 max-w-[min(250px,calc(100vw_-_172px))] flex-col gap-1.5 sm:max-w-[270px]">
        <div className="flex items-center gap-1.5 rounded-2xl border-2 border-[#a4dfba] bg-white/95 py-1.5 pl-1.5 pr-2 shadow-md sm:gap-2.5 sm:pr-3.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-[#ffe98f] bg-[#ffb72b] font-display text-xs font-extrabold text-[#1d3526] shadow-sm tabular-nums sm:h-8 sm:w-8 sm:text-sm">
            {hud.levelInfo.level}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[11px] font-extrabold text-[#1d3526] sm:text-xs">
                {hud.regionName}
              </span>
              {hud.currentInteriorId ? (
                <Home className="h-3.5 w-3.5 shrink-0 text-[#f28c28]" />
              ) : (
                <Compass className="h-3.5 w-3.5 shrink-0 text-[#28a85a]" />
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#dff3e6]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2ec46a] to-[#7be45a] transition-transform duration-200"
                  style={{ width: `${Math.max(8, xpPct)}%` }}
                />
              </div>
              <span className="font-mono text-[10px] font-extrabold text-[#d97706] tabular-nums">
                {hud.score}
              </span>
              <button
                type="button"
                onClick={onOpenJournal}
                aria-label={`Open Lost Bunnies Journal: ${rescuedCount} of 24 rescued`}
                className="-my-1 -mr-1 flex shrink-0 items-center gap-0.5 rounded-full bg-[#fff0f5] px-1.5 py-0.5 sm:hidden"
              >
                <BunnyHeadIcon className="h-3.5 w-3.5" />
                <span className="font-mono text-[10px] font-extrabold text-[#d6336c] tabular-nums">
                  {rescuedCount}/24
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Slim Lost Bunnies Journal Counter Pill */}
        <button
          type="button"
          onClick={onOpenJournal}
          title="Open Lost Bunnies Journal (J)"
          aria-label={`Open Lost Bunnies Journal: ${rescuedCount} of 24 rescued`}
          className="hidden items-center justify-between gap-1.5 rounded-2xl border-2 border-[#f5a7c0] bg-[#fff7fa]/96 px-2.5 py-1 text-left shadow-md transition-colors hover:bg-[#ffedf3] sm:flex"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <BunnyHeadIcon className="h-4 w-4 shrink-0" />
            <span className="truncate text-[10px] font-extrabold text-[#1d3526] sm:text-[11px]">
              {rescuedCount >= 24 ? 'Burrow Guardian' : 'Lost Bunnies'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <span className="font-mono text-[10px] font-extrabold text-[#d6336c] tabular-nums sm:text-[11px]">
              {rescuedCount}/24
            </span>
            {!isTouchMode && (
              <span className="hidden font-mono text-[10px] font-bold text-[#9c5a74] sm:inline">
                J
              </span>
            )}
          </div>
        </button>

        {/* Active Hop Dash Trial Banner */}
        {hud.activeTrial && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#ff9d3b] bg-[#fff5e6]/96 px-2.5 py-1.5 text-[#1d3526] shadow-md">
            <div className="flex min-w-0 items-center gap-1.5">
              <Flag className="h-3.5 w-3.5 shrink-0 text-[#ff8c24]" />
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[10px] font-extrabold">{hud.activeTrial.name}</p>
                <p className="font-mono text-[10px] font-bold text-[#c96206]">
                  {hud.activeTrial.ringsCollected}/{hud.activeTrial.totalRings} Rings
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-xl bg-[#ff8c24] px-2 py-0.5 font-mono text-[11px] font-extrabold text-white tabular-nums">
              {hud.activeTrial.timeLeft.toFixed(1)}s
            </span>
          </div>
        )}

        {/* Active Baby Bunny Hide-and-Seek Banner */}
        {hud.activeHideAndSeek && (
          <button
            type="button"
            onClick={() => onTrackGoal('active_hide_seek')}
            title={`Hide & Seek in ${hud.activeHideAndSeek.regionName} — Click to point compass`}
            className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#f28eb0] bg-[#fff2f7]/96 px-2.5 py-1.5 text-left text-[#1d3526] shadow-md transition-colors hover:bg-[#ffe5ef]"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <Heart className="h-3.5 w-3.5 shrink-0 fill-[#e64072] text-[#e64072]" />
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[10px] font-extrabold text-[#9c1d4c]">
                  Hide &amp; Seek · {hud.activeHideAndSeek.foundIds.length}/
                  {hud.activeHideAndSeek.totalCount}
                </p>
                <p className="truncate text-[9px] font-bold text-[#6e3b50]">
                  {hud.activeHideAndSeek.regionName}
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-xl bg-[#e64072] px-2 py-0.5 font-mono text-[10px] font-extrabold text-white tabular-nums">
              {Math.ceil(hud.activeHideAndSeek.timeLeft)}s
            </span>
          </button>
        )}

        {/* Active Rotating Valley World Event Banner */}
        {hud.activeWorldEvent && (
          <button
            type="button"
            onClick={() => onTrackGoal('active_world_event')}
            title={`${hud.activeWorldEvent.title} — Click to point compass`}
            className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#f6c453] bg-[#fff9e8]/96 px-2.5 py-1.5 text-left text-[#1d3526] shadow-md transition-colors hover:bg-[#fff2cf]"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#d97706]" />
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[10px] font-extrabold text-[#854d0e]">
                  {hud.activeWorldEvent.title}
                </p>
                <p className="truncate text-[9px] font-bold text-[#785a26]">
                  {hud.activeWorldEvent.kind === 'merchant_wagon'
                    ? 'Visit Cart in Village'
                    : `${hud.activeWorldEvent.progress}/${hud.activeWorldEvent.target} · ${hud.activeWorldEvent.regionName}`}
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-xl bg-[#e08a1e] px-2 py-0.5 font-mono text-[10px] font-extrabold text-white tabular-nums">
              {Math.ceil(hud.activeWorldEvent.timeLeft)}s
            </span>
          </button>
        )}

        {/* Sleek Goal Compass Card */}
        {goal && (
          <button
            type="button"
            onClick={onOpenMap}
            title={`${goal.title} — ${goal.subtitle}`}
            className={`flex items-center gap-1.5 rounded-2xl border-2 px-2 py-1.5 text-left shadow-md transition-colors sm:gap-2 sm:px-3 ${
              goal.readyToComplete
                ? 'border-[#3dc26a] bg-[#edfff2]/96 hover:bg-[#dffce7]'
                : 'border-[#7ecdf2] bg-white/95 hover:bg-[#f2faff]'
            }`}
          >
            <div
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full shadow-sm ${
                goal.readyToComplete
                  ? 'bg-[#2fb85d] text-white'
                  : 'bg-[#2da0e8] text-white'
              }`}
            >
              <Navigation
                className="h-3.5 w-3.5"
                style={{ transform: `rotate(${arrowDeg}deg)` }}
              />
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="flex items-center justify-between gap-1">
                <span className="line-clamp-2 text-[10px] font-extrabold leading-tight text-[#1d3526] sm:line-clamp-1 sm:text-[11px]">
                  {goal.title}
                </span>
                <span className="shrink-0 font-mono text-[10px] font-extrabold text-[#1b7fb8] tabular-nums">
                  {goal.distance}m
                </span>
              </div>
              <p className="hidden truncate text-[9px] font-semibold text-[#476855] sm:block sm:text-[10px]">
                {goal.subtitle}
              </p>
            </div>
          </button>
        )}
      </div>

      {/* Top-Right: Compact Single-Row Backpack Bar + Clean 3-Button Toolbar */}
      <div ref={rightColRef} className="pointer-events-auto flex shrink-0 flex-col items-end gap-1.5">
        {/* Clickable Bag Strip with Real Collectible Icons */}
        <button
          type="button"
          onClick={onOpenBackpack}
          title="Open Backpack & Missing Items (B)"
          aria-label="Open Backpack and collected items"
          className="inline-flex w-fit flex-nowrap items-center gap-1 rounded-full border-2 border-[#f6ba6f] bg-white/95 px-2 py-1 shadow-md transition-colors hover:bg-[#fff8ec] sm:gap-2.5 sm:px-3 sm:py-1.5"
        >
          <span className="flex items-center gap-1 text-[10px] font-extrabold text-[#d1680c]">
            <Backpack className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">Bag</span>
          </span>

          <div className="flex items-center gap-0.5" title="Carrots">
            <CarrotIcon className="h-3 w-3 sm:h-4 sm:w-4" />
            <span className="font-mono text-[10px] font-extrabold text-[#c95308] tabular-nums sm:text-xs">
              {hud.carrots}
            </span>
          </div>

          <div className="flex items-center gap-0.5" title="Golden Carrots">
            <GoldenCarrotIcon className="h-3 w-3 sm:h-4 sm:w-4" />
            <span className="font-mono text-[10px] font-extrabold text-[#b87b00] tabular-nums sm:text-xs">
              {hud.goldenCarrots}
            </span>
          </div>

          <div className="flex items-center gap-0.5" title="Wild Berries">
            <BerryIcon className="h-3 w-3 sm:h-4 sm:w-4" />
            <span className="font-mono text-[10px] font-extrabold text-[#bd295c] tabular-nums sm:text-xs">
              {hud.berries}
            </span>
          </div>

          {(hud.apples ?? 0) > 0 && (
            <div className="flex items-center gap-0.5" title="Apples">
              <span className="text-[10px] leading-none sm:text-xs" aria-hidden="true">🍎</span>
              <span className="font-mono text-[10px] font-extrabold text-[#c62f3b] tabular-nums sm:text-xs">
                {hud.apples}
              </span>
            </div>
          )}

          <div className="flex items-center gap-0.5" title="Forest Mushrooms">
            <MushroomIcon className="h-3 w-3 sm:h-4 sm:w-4" />
            <span className="font-mono text-[10px] font-extrabold text-[#b85d09] tabular-nums sm:text-xs">
              {hud.mushrooms}
            </span>
          </div>

          <div className="flex items-center gap-0.5" title="Lucky Clovers">
            <CloverIcon className="h-3 w-3 sm:h-4 sm:w-4" />
            <span className="font-mono text-[10px] font-extrabold text-[#198c44] tabular-nums sm:text-xs">
              {hud.clovers}
            </span>
          </div>
        </button>

        {/* Compact 3-Button Toolbar (Map, Bunny, Menu) */}
        <div className="inline-flex w-fit flex-nowrap items-center gap-0.5 rounded-2xl border-2 border-[#a4dfba] bg-white/95 p-0.5 shadow-md sm:gap-1 sm:p-1">
          <button
            type="button"
            onClick={onOpenMap}
            aria-label="Open countryside map and goals"
            className="flex shrink-0 items-center gap-1 min-h-[34px] min-w-[34px] justify-center rounded-xl px-1.5 py-1 text-[11px] font-extrabold text-[#1d3526] transition-colors sm:min-h-0 sm:min-w-0 hover:bg-[#e5f8ec] whitespace-nowrap sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <MapIcon className="h-[18px] w-[18px] text-[#28a85a] sm:h-4 sm:w-4" />
            <span className="hidden sm:inline">Map</span>
            {!isTouchMode && (
              <span className="hidden font-mono text-[10px] text-[#5c826b] md:inline">M</span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenProjects}
            aria-label="Open Cloverfield Village Builder and Events"
            className="flex shrink-0 items-center gap-1 min-h-[34px] min-w-[34px] justify-center rounded-xl px-1.5 py-1 text-[11px] font-extrabold text-[#1d3526] transition-colors sm:min-h-0 sm:min-w-0 hover:bg-[#fff3e2] whitespace-nowrap sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <Hammer className="h-[18px] w-[18px] text-[#d97706] sm:h-4 sm:w-4" />
            <span className="hidden sm:inline">Build</span>
          </button>

          <button
            type="button"
            onClick={onOpenCustomize}
            aria-label="Customize bunny look"
            className="flex shrink-0 items-center gap-1 min-h-[34px] min-w-[34px] justify-center rounded-xl px-1.5 py-1 text-[11px] font-extrabold text-[#1d3526] transition-colors sm:min-h-0 sm:min-w-0 hover:bg-[#ffeaf1] whitespace-nowrap sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <Palette className="h-[18px] w-[18px] text-[#eb5082] sm:h-4 sm:w-4" />
            <span className="hidden sm:inline">Bunny</span>
            {!isTouchMode && (
              <span className="hidden font-mono text-[10px] text-[#5c826b] md:inline">C</span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenPause}
            aria-label="Open menu, Google saves, and scoreboard"
            className="relative flex shrink-0 items-center gap-1 min-h-[34px] min-w-[34px] justify-center rounded-xl px-1.5 py-1 text-[11px] font-extrabold text-[#1d3526] transition-colors sm:min-h-0 sm:min-w-0 hover:bg-[#e8f5ff] whitespace-nowrap sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs"
          >
            <Settings className="h-[18px] w-[18px] text-[#2da0e8] sm:h-4 sm:w-4" />
            <span className="hidden sm:inline">Menu</span>
            {user && (
              <span
                title={`Signed in as ${user.displayName ?? 'Player'}`}
                className="h-2 w-2 rounded-full bg-[#28a85a]"
              />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
