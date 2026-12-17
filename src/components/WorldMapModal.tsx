import {
  CheckCircle2,
  ClipboardList,
  Compass,
  Flag,
  HeartHandshake,
  Home,
  Lock,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import { CountrysideQuestDef, FUR_PALETTES, HudSnapshot } from '../game/types';
import {
  BABY_BUNNIES,
  BRIDGE_X,
  BRIDGE_Z,
  BRIGADE_POST_POS,
  HOUSE_DOORS,
  LANDMARKS,
  NORTH_BRIDGE_X,
  NORTH_BRIDGE_Z,
  NPCS,
  ORDER_BOARD_POS,
  POND_CENTER,
  POND_ISLAND_RADIUS,
  POND_RADIUS,
  QUESTS,
  REGROW_BELL_POS,
  TRIAL_COURSES,
  WORLD_LAYOUT,
  formatQuestCost,
  getRegionAt,
} from '../game/worldData';
import { warpPoint } from '../game/layoutWarp';
import { POND_CHANNEL, RIVER, RIVER_BRIDGES, RIVER_DOCKS } from '../game/river';

interface WorldMapModalProps {
  hud: HudSnapshot;
  onSelectGoal: (goalId: string) => void;
  onClose: () => void;
}

type MapLayer = 'overview' | 'dashes' | 'items';

interface SelectedMapPin {
  key: string;
  x: number;
  z: number;
  title: string;
  subtitle: string;
  trackGoalId?: string;
}

const REGION_BADGES = [
  { label: 'Whispering Woods', x: -82, z: -102, bg: 'rgba(26, 56, 34, 0.78)', fg: '#dcf7e2' },
  { label: 'Blossom Orchard', x: 82, z: -102, bg: 'rgba(130, 56, 86, 0.76)', fg: '#fff1f6' },
  { label: 'Cloverfield', x: 0, z: -36, bg: 'rgba(28, 72, 42, 0.78)', fg: '#f8f5e6' },
  { label: 'Buttercup Meadows', x: 78, z: 72, bg: 'rgba(116, 78, 16, 0.78)', fg: '#fff9e6' },
  { label: 'Starlight Ridge', x: -78, z: 108, bg: 'rgba(46, 52, 108, 0.8)', fg: '#eef2ff' },
];

export function WorldMapModal({ hud, onSelectGoal, onClose }: WorldMapModalProps) {
  const [tab, setTab] = useState<'goals' | 'landmarks' | 'houses' | 'friends'>('goals');
  const [layer, setLayer] = useState<MapLayer>('overview');
  const [selectedPin, setSelectedPin] = useState<SelectedMapPin | null>(null);

  const width = 500;
  const height = 500;
  const worldSpan = 356;

  const toX = (wx: number) => width / 2 + (wx / worldSpan) * width;
  const toY = (wz: number) => height / 2 + (wz / worldSpan) * height;

  const px = toX(hud.playerPos.x);
  const py = toY(hud.playerPos.z);
  const playerDeg = (hud.playerYaw * 180) / Math.PI;

  const [zoom, setZoom] = useState(1);
  const [panCenter, setPanCenter] = useState<{ x: number; y: number }>({
    x: width / 2,
    y: height / 2,
  });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const panDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startCenterX: number;
    startCenterY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const clampPan = (cx: number, cy: number, z: number) => {
    const halfW = width / z / 2;
    const halfH = height / z / 2;
    return {
      x: Math.min(width - halfW, Math.max(halfW, cx)),
      y: Math.min(height - halfH, Math.max(halfH, cy)),
    };
  };

  const applyZoom = (nextZoom: number) => {
    const clampedZ = Math.min(3.4, Math.max(1, Number(nextZoom.toFixed(2))));
    if (clampedZ <= 1.01) {
      setZoom(1);
      setPanCenter({ x: width / 2, y: height / 2 });
      return;
    }
    const baseCenter = zoom <= 1.01 ? { x: px, y: py } : panCenter;
    setZoom(clampedZ);
    setPanCenter(clampPan(baseCenter.x, baseCenter.y, clampedZ));
  };

  const vbW = width / zoom;
  const vbH = height / zoom;
  const clampedCenter = clampPan(panCenter.x, panCenter.y, zoom);
  const vbX = clampedCenter.x - vbW / 2;
  const vbY = clampedCenter.y - vbH / 2;

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (zoom <= 1.01) return;
    panDragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCenterX: clampedCenter.x,
      startCenterY: clampedCenter.y,
      moved: false,
    };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = panDragRef.current;
    const svg = svgRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !svg) return;
    const dxPx = e.clientX - drag.startClientX;
    const dyPx = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dxPx, dyPx) > 5) {
      drag.moved = true;
    }
    if (drag.moved) {
      const rect = svg.getBoundingClientRect();
      const scaleX = vbW / Math.max(1, rect.width);
      const scaleY = vbH / Math.max(1, rect.height);
      setPanCenter(
        clampPan(
          drag.startCenterX - dxPx * scaleX,
          drag.startCenterY - dyPx * scaleY,
          zoom,
        ),
      );
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.moved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    }
    panDragRef.current = null;
  };

  const selectPinSafe = (pin: SelectedMapPin) => {
    if (suppressClickRef.current) return;
    setSelectedPin(pin);
  };

  const streamPts: string[] = [];
  for (let i = 0; i < RIVER.length; i += 3) {
    streamPts.push(`${toX(RIVER[i].x).toFixed(1)},${toY(RIVER[i].z).toFixed(1)}`);
  }
  const channelPts = POND_CHANNEL.map((p) => `${toX(p.x).toFixed(1)},${toY(p.z).toFixed(1)}`).join(' ');

  const trailPts = hud.trailPoints
    .map((p) => `${toX(p.x).toFixed(1)},${toY(p.z).toFixed(1)}`)
    .join(' ');

  const exploredSet = new Set(hud.exploredCells);
  const collectedSet = new Set(hud.collectedIds);

  const isQuestReady = (q: CountrysideQuestDef) => {
    if ((q.minRescuedBabies ?? 0) > hud.rescuedBabies.length) return false;
    if (q.autoCompleteOnBabies) return hud.rescuedBabies.length >= q.autoCompleteOnBabies;
    const c = q.cost;
    return (
      hud.carrots >= (c.carrots ?? 0) &&
      hud.goldenCarrots >= (c.goldenCarrots ?? 0) &&
      hud.berries >= (c.berries ?? 0) &&
      hud.clovers >= (c.clovers ?? 0) &&
      hud.mushrooms >= (c.mushrooms ?? 0)
    );
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#183828]/40 p-3 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border-2 border-[#94dbac] bg-[#fcfef9] text-[#1d3526] shadow-2xl">
        {/* Clean Full-Width Header with Top-Right Close Button */}
        <div className="flex items-center justify-between border-b border-[#dcf0e3] bg-[#f6fcf8] px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="flex items-center gap-2">
              <Compass className="h-5 w-5 text-[#28a85a]" />
              <h2 className="font-display text-lg font-bold text-[#1d3526] sm:text-xl">
                Bunnyburrow Atlas
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-xs font-bold text-[#466c55] tabular-nums">
              <span className="text-[#c72c61]">
                ♥ {hud.rescuedBabies.length}/{BABY_BUNNIES.length} Babies
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {hud.completedQuests.length}/{QUESTS.length} Goals
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {hud.discoveredLandmarks.length}/{LANDMARKS.length} Landmarks
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {hud.befriendedNpcs.length}/{NPCS.length} Friends
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {hud.collectedCount}/{hud.totalCollectibles} Items
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#cde9d7] bg-white text-[#355a44] shadow-sm transition-colors hover:bg-[#e8f6ed] hover:text-[#1d3526]"
            aria-label="Close map"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Two-Column Body */}
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-4 sm:p-6 md:flex-row">
          {/* Left: Interactive Clutter-Free Countryside Map + Tap Inspector */}
          <div className="flex flex-1 flex-col gap-2.5">
            {/* Map Layer Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 rounded-xl border border-[#d6ede0] bg-[#effaf3] p-1">
                {(
                  [
                    { id: 'overview', label: 'Places & Pins' },
                    { id: 'dashes', label: 'Dash Routes' },
                    { id: 'items', label: 'Items & Clovers' },
                  ] as Array<{ id: MapLayer; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLayer(opt.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                      layer === opt.id
                        ? 'bg-[#28a85a] text-white shadow-sm'
                        : 'text-[#3c664d] hover:bg-white/70'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-semibold text-[#567863]">
                Tap any pin to inspect
              </span>
            </div>

            <div className="relative mx-auto w-full">
              <svg
                ref={svgRef}
                viewBox={`${vbX.toFixed(1)} ${vbY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}`}
                onPointerDown={handleSvgPointerDown}
                onPointerMove={handleSvgPointerMove}
                onPointerUp={handleSvgPointerUp}
                onPointerCancel={handleSvgPointerUp}
                onWheel={(e) => {
                  e.preventDefault();
                  applyZoom(zoom + (e.deltaY < 0 ? 0.4 : -0.4));
                }}
                style={{ touchAction: zoom > 1.01 ? 'none' : 'auto' }}
                className={`mx-auto max-h-[50vh] w-full select-none rounded-2xl border-2 border-[#a4dfba] bg-[#5fa859] shadow-inner ${
                  zoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : ''
                }`}
              >
              <defs>
                <mask id="worldmap-explored-mask">
                  <rect width={width} height={height} fill="white" fillOpacity={0.34} />
                  {hud.exploredCells.map((key) => {
                    const [gx, gz] = key.split(',').map(Number);
                    return (
                      <circle
                        key={key}
                        cx={toX(gx * 10)}
                        cy={toY(gz * 10)}
                        r={24}
                        fill="white"
                      />
                    );
                  })}
                </mask>
              </defs>

              <g mask="url(#worldmap-explored-mask)">
                {/* 5 Countryside Regions */}
                <circle cx={toX(warpPoint(-56, -56).x)} cy={toY(warpPoint(-56, -56).z)} r={96} fill="#315c3a" />
                <circle cx={toX(warpPoint(72, -52).x)} cy={toY(warpPoint(72, -52).z)} r={92} fill="#88c273" />
                <circle cx={toX(warpPoint(60, 18).x)} cy={toY(warpPoint(60, 18).z)} r={98} fill="#76bd55" />
                <circle cx={toX(warpPoint(-56, 64).x)} cy={toY(warpPoint(-56, 64).z)} r={94} fill="#5e966c" />
                <circle cx={toX(warpPoint(0, -2).x)} cy={toY(warpPoint(0, -2).z)} r={56} fill="#66aa56" />

                {/* Dirt Paths */}
                <line x1={toX(warpPoint(0, 12).x)} y1={toY(warpPoint(0, 12).z)} x2={toX(warpPoint(0, -8).x)} y2={toY(warpPoint(0, -8).z)} stroke="#d5b37c" strokeWidth={6} strokeLinecap="round" />
                <line x1={toX(warpPoint(-8, -6).x)} y1={toY(warpPoint(-8, -6).z)} x2={toX(warpPoint(72, -2).x)} y2={toY(warpPoint(72, -2).z)} stroke="#d5b37c" strokeWidth={5.5} strokeLinecap="round" />
                <line x1={toX(warpPoint(-2, -8).x)} y1={toY(warpPoint(-2, -8).z)} x2={toX(warpPoint(-38, -52).x)} y2={toY(warpPoint(-38, -52).z)} stroke="#d5b37c" strokeWidth={5} strokeLinecap="round" />
                <line x1={toX(warpPoint(10, -10).x)} y1={toY(warpPoint(10, -10).z)} x2={toX(NORTH_BRIDGE_X)} y2={toY(NORTH_BRIDGE_Z)} stroke="#d5b37c" strokeWidth={5} strokeLinecap="round" />
                <line x1={toX(NORTH_BRIDGE_X)} y1={toY(NORTH_BRIDGE_Z)} x2={toX(warpPoint(80, -44).x)} y2={toY(warpPoint(80, -44).z)} stroke="#d5b37c" strokeWidth={5} strokeLinecap="round" />
                <line x1={toX(warpPoint(-8, 6).x)} y1={toY(warpPoint(-8, 6).z)} x2={toX(warpPoint(-54, 62).x)} y2={toY(warpPoint(-54, 62).z)} stroke="#d5b37c" strokeWidth={5} strokeLinecap="round" />

                {/* Brook & Timber Bridges */}
                <polyline points={streamPts.join(' ')} fill="none" stroke="#57bce0" strokeWidth={Math.max(6, toX(12) - toX(0))} strokeLinecap="round" strokeLinejoin="round" />
                <polyline points={channelPts} fill="none" stroke="#57bce0" strokeWidth={Math.max(4, toX(6.5) - toX(0))} strokeLinecap="round" />
                {RIVER_BRIDGES.map((b) => (
                  <circle key={b.id} cx={toX(b.x)} cy={toY(b.z)} r={4} fill="#9d6d43" stroke="#fff" strokeWidth={1} />
                ))}
                {RIVER_DOCKS.map((d) => (
                  <g key={d.id}>
                    <title>{d.name}{d.home ? ' (home dock)' : ''}</title>
                    <circle cx={toX(d.x)} cy={toY(d.z)} r={7} fill="#2d8fd0" stroke="#fff" strokeWidth={1.6} />
                    <path d={`M${toX(d.x) - 4},${toY(d.z) + 1} h8 l-1.6,2.6 h-4.8 z M${toX(d.x) - 0.4},${toY(d.z) + 1} v-6 l3.6,4.6 h-3.6`} fill="#fff" />
                  </g>
                ))}
                <rect x={toX(BRIDGE_X) - 8} y={toY(BRIDGE_Z) - 4} width={16} height={8} rx={2} fill="#9d6d43" />
                <rect x={toX(NORTH_BRIDGE_X) - 8} y={toY(NORTH_BRIDGE_Z) - 4} width={16} height={8} rx={2} fill="#9d6d43" />

                {/* Sparkling Pond & Stepping-Stone Island */}
                <circle
                  cx={toX(POND_CENTER.x)}
                  cy={toY(POND_CENTER.z)}
                  r={(POND_RADIUS / worldSpan) * width}
                  fill="#57bce0"
                  stroke="#3b9bbf"
                  strokeWidth={1.5}
                />
                <circle
                  cx={toX(POND_CENTER.x)}
                  cy={toY(POND_CENTER.z)}
                  r={(POND_ISLAND_RADIUS / worldSpan) * width}
                  fill="#78c463"
                  stroke="#4c8c3d"
                  strokeWidth={1}
                />
              </g>

              {/* Non-Overlapping Region Perimeter Badges */}
              {REGION_BADGES.map((rb) => {
                const rx = toX(rb.x);
                const ry = toY(rb.z);
                const bw = rb.label.length * 5.8 + 16;
                return (
                  <g key={rb.label} pointerEvents="none">
                    <rect
                      x={rx - bw / 2}
                      y={ry - 9}
                      width={bw}
                      height={18}
                      rx={9}
                      fill={rb.bg}
                    />
                    <text
                      x={rx}
                      y={ry + 3.2}
                      textAnchor="middle"
                      fill={rb.fg}
                      fontSize="9"
                      fontWeight="800"
                    >
                      {rb.label}
                    </text>
                  </g>
                );
              })}

              {/* Walked Breadcrumb Trail */}
              {hud.trailPoints.length > 1 && (
                <polyline
                  points={trailPts}
                  fill="none"
                  stroke="#fff0a6"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  strokeLinecap="round"
                  opacity={0.72}
                />
              )}

              {/* Layer: Items & Clovers (only rendered when Items layer is active so Overview stays clean!) */}
              {layer === 'items' &&
                WORLD_LAYOUT.collectibles.map((c) => {
                  if (c.interiorId || collectedSet.has(c.id)) return null;
                  const cellKey = `${Math.round(c.x / 10)},${Math.round(c.z / 10)}`;
                  if (!exploredSet.has(cellKey)) return null;
                  const fill =
                    c.type === 'golden_carrot'
                      ? '#ffe154'
                      : c.type === 'berry'
                        ? '#ff5e96'
                        : c.type === 'mushroom'
                          ? '#ffa940'
                          : c.type === 'clover'
                            ? '#3dff8b'
                            : '#ff7b1c';
                  const r =
                    c.type === 'golden_carrot'
                      ? 4.8
                      : c.type === 'clover'
                        ? 4.5
                        : 2.8;
                  return (
                    <circle
                      key={c.id}
                      cx={toX(c.x)}
                      cy={toY(c.z)}
                      r={r}
                      fill={fill}
                      stroke="#18251c"
                      strokeWidth={c.type === 'clover' || c.type === 'golden_carrot' ? 1.2 : 0.7}
                    />
                  );
                })}

              {/* Layer: Dash Routes (draws the exact numbered ring circuits!) */}
              {layer === 'dashes' &&
                TRIAL_COURSES.map((tr) => {
                  const pts = [
                    `${toX(tr.startX).toFixed(1)},${toY(tr.startZ).toFixed(1)}`,
                    ...tr.rings.map((r) => `${toX(r.x).toFixed(1)},${toY(r.z).toFixed(1)}`),
                  ].join(' ');
                  return (
                    <g key={`route_${tr.id}`}>
                      <polyline
                        points={pts}
                        fill="none"
                        stroke="#ff8c24"
                        strokeWidth={2.8}
                        strokeDasharray="5 4"
                        strokeLinecap="round"
                      />
                      {tr.rings.map((r, idx) => (
                        <g key={`${tr.id}_r_${idx}`}>
                          <circle
                            cx={toX(r.x)}
                            cy={toY(r.z)}
                            r={6.5}
                            fill="#4bffb0"
                            stroke="#18251c"
                            strokeWidth={1.2}
                          />
                          <text
                            x={toX(r.x)}
                            y={toY(r.z) + 2.8}
                            textAnchor="middle"
                            fill="#18251c"
                            fontSize="7.5"
                            fontWeight="900"
                          >
                            {idx + 1}
                          </text>
                        </g>
                      ))}
                    </g>
                  );
                })}

              {/* Houses (Crisp Roof+Wall House Icons — clickable, no overlapping text!) */}
              {HOUSE_DOORS.map((d) => {
                const hx = toX(d.outsideX);
                const hy = toY(d.outsideZ);
                const isSelected = selectedPin?.key === `house_${d.id}`;
                return (
                  <g
                    key={d.id}
                    transform={`translate(${hx}, ${hy})`}
                    onClick={() =>
                      selectPinSafe({
                        key: `house_${d.id}`,
                        x: d.outsideX,
                        z: d.outsideZ,
                        title: d.name,
                        subtitle: d.description,
                        trackGoalId: d.id,
                      })
                    }
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle cx={0} cy={0} r={11} fill="rgba(45, 160, 232, 0.25)" stroke="#2da0e8" strokeWidth={2} />
                    )}
                    <polygon points="0,-7.5 7,-1 -7,-1" fill="#d96b43" stroke="#18251c" strokeWidth={1.1} strokeLinejoin="round" />
                    <rect x={-5} y={-1} width={10} height={7} rx={1} fill="#fff3d1" stroke="#18251c" strokeWidth={1.1} />
                    <rect x={-1.8} y={1.5} width={3.6} height={4.5} fill="#8a5632" />
                  </g>
                );
              })}

              {/* Landmarks (Stars without overlapping map text — tap to inspect!) */}
              {LANDMARKS.map((lm) => {
                const discovered = hud.discoveredLandmarks.includes(lm.id);
                const lx = toX(lm.x);
                const ly = toY(lm.z);
                const isSelected = selectedPin?.key === `lm_${lm.id}`;
                return (
                  <g
                    key={lm.id}
                    transform={`translate(${lx}, ${ly})`}
                    onClick={() =>
                      selectPinSafe({
                        key: `lm_${lm.id}`,
                        x: lm.x,
                        z: lm.z,
                        title: discovered ? lm.name : 'Undiscovered Landmark',
                        subtitle: discovered
                          ? lm.description
                          : 'Tap Track on Compass to explore toward this undiscovered spot!',
                        trackGoalId: lm.id,
                      })
                    }
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle cx={0} cy={0} r={11} fill="rgba(45, 160, 232, 0.25)" stroke="#2da0e8" strokeWidth={2} />
                    )}
                    <circle
                      cx={0}
                      cy={0}
                      r={discovered ? 5.6 : 4.8}
                      fill={discovered ? '#ffd23f' : '#d2ded6'}
                      stroke="#18251c"
                      strokeWidth={1.4}
                    />
                    {!discovered && (
                      <text x={0} y={2.8} textAnchor="middle" fill="#18251c" fontSize="7.5" fontWeight="900">
                        ?
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Village Order Board & Regrowth Bell */}
              <g
                transform={`translate(${toX(ORDER_BOARD_POS.x)}, ${toY(ORDER_BOARD_POS.z)})`}
                onClick={() =>
                  selectPinSafe({
                    key: 'order_board',
                    x: ORDER_BOARD_POS.x,
                    z: ORDER_BOARD_POS.z,
                    title: 'Village Order Board',
                    subtitle: hud.activeOrder
                      ? `${hud.activeOrder.title} · Needs ${formatQuestCost(hud.activeOrder.cost)}`
                      : 'Check fresh village delivery orders!',
                    trackGoalId: hud.activeOrder ? 'active_order' : undefined,
                  })
                }
                className="cursor-pointer"
              >
                <rect x={-5} y={-5} width={10} height={10} rx={2.5} fill="#ff8c24" stroke="#18251c" strokeWidth={1.3} />
                <text x={0} y={2.8} textAnchor="middle" fill="#ffffff" fontSize="7.5" fontWeight="900">
                  !
                </text>
              </g>

              <g
                transform={`translate(${toX(REGROW_BELL_POS.x)}, ${toY(REGROW_BELL_POS.z)})`}
                onClick={() =>
                  selectPinSafe({
                    key: 'regrow_bell',
                    x: REGROW_BELL_POS.x,
                    z: REGROW_BELL_POS.z,
                    title: 'Springtime Regrowth Bell',
                    subtitle: 'Ring to regrow carrots, berries, mushrooms, and clovers valley-wide.',
                  })
                }
                className="cursor-pointer"
              >
                <circle cx={0} cy={0} r={5.2} fill="#67e883" stroke="#18251c" strokeWidth={1.3} />
              </g>

              {/* Bunny Brigade Starting Post */}
              <g
                transform={`translate(${toX(BRIGADE_POST_POS.x)}, ${toY(BRIGADE_POST_POS.z)})`}
                onClick={() =>
                  selectPinSafe({
                    key: 'brigade_post',
                    x: BRIGADE_POST_POS.x,
                    z: BRIGADE_POST_POS.z,
                    title: 'Bunny Brigade Starting Post',
                    subtitle: `Lead your herd of ${hud.brigadeStartingSquad} bunnies! Every rescued baby adds +1 to your starting squad.`,
                  })
                }
                className="cursor-pointer"
              >
                <rect x={-5.2} y={-5.2} width={10.4} height={10.4} rx={3} fill="#7c4dff" stroke="#ffffff" strokeWidth={1.4} />
                <text x={0} y={2.8} textAnchor="middle" fill="#ffffff" fontSize="7.5" fontWeight="900">
                  B
                </text>
              </g>

              {/* Hop Dash Trial Start Gates (Crisp Orange Flag Badges) */}
              {TRIAL_COURSES.map((tr) => {
                const tx = toX(tr.startX);
                const ty = toY(tr.startZ);
                const isSelected = selectedPin?.key === `trial_${tr.id}`;
                return (
                  <g
                    key={tr.id}
                    transform={`translate(${tx}, ${ty})`}
                    onClick={() =>
                      selectPinSafe({
                        key: `trial_${tr.id}`,
                        x: tr.startX,
                        z: tr.startZ,
                        title: `Hop Dash: ${tr.name}`,
                        subtitle: `${tr.rings.length} Rings in ${tr.timeLimitSec}s (+${tr.scoreReward} pts)`,
                        trackGoalId: tr.id,
                      })
                    }
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle cx={0} cy={0} r={12} fill="rgba(255, 140, 36, 0.28)" stroke="#ff8c24" strokeWidth={2} />
                    )}
                    <circle cx={0} cy={0} r={7.5} fill="#ff7b1c" stroke="#ffffff" strokeWidth={1.6} />
                    <polygon points="-2.8,-4 4.5,-1.5 -2.8,1" fill="#ffffff" />
                    <line x1={-2.8} y1={-4} x2={-2.8} y2={4.5} stroke="#ffffff" strokeWidth={1.5} strokeLinecap="round" />
                  </g>
                );
              })}

              {/* Live NPC Villager Bunny Pins */}
              {hud.npcPositions.map((npc) => {
                const nx = toX(npc.x);
                const ny = toY(npc.z);
                const def = NPCS.find((n) => n.id === npc.id);
                const befriended = hud.befriendedNpcs.includes(npc.id);
                const regionName = getRegionAt(npc.x, npc.z).name;
                const isSelected = selectedPin?.key === `npc_${npc.id}`;
                const furSwatch = FUR_PALETTES[npc.furColor].swatch;
                return (
                  <g
                    key={`map_npc_${npc.id}`}
                    transform={`translate(${nx}, ${ny})`}
                    onClick={() =>
                      selectPinSafe({
                        key: `npc_${npc.id}`,
                        x: npc.x,
                        z: npc.z,
                        title: `${npc.name} · ${npc.role}`,
                        subtitle: befriended
                          ? `Friend in ${regionName} · Tap Track to visit and chat!`
                          : `In ${regionName} · Say hello for ${def?.giftLabel ?? 'a welcome gift'}!`,
                        trackGoalId: `npc_${npc.id}`,
                      })
                    }
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle
                        cx={0}
                        cy={0}
                        r={12}
                        fill="rgba(236, 72, 153, 0.22)"
                        stroke="#ec4899"
                        strokeWidth={2}
                      />
                    )}
                    {/* Tiny Bunny Silhouette Pin */}
                    <ellipse cx={-2.4} cy={-5.8} rx={1.8} ry={3.8} fill={furSwatch} stroke="#9d174d" strokeWidth={1.1} />
                    <ellipse cx={2.4} cy={-5.8} rx={1.8} ry={3.8} fill={furSwatch} stroke="#9d174d" strokeWidth={1.1} />
                    <circle cx={0} cy={0.8} r={5.4} fill={furSwatch} stroke={befriended ? '#16a34a' : '#ec4899'} strokeWidth={1.7} />
                    <circle cx={-1.7} cy={0.3} r={0.85} fill="#18251c" />
                    <circle cx={1.7} cy={0.3} r={0.85} fill="#18251c" />
                  </g>
                );
              })}

              {/* Lost & Rescued Baby Bunnies: Filled Hearts when Rescued, Faint ? Only Near Discovered Areas */}
              {hud.babyMapStates.map((b) => {
                if (!b.rescued && !b.discoveredNear) return null;
                const bx = toX(b.x);
                const by = toY(b.z);
                const def = BABY_BUNNIES.find((item) => item.id === b.id);
                const isSelected = selectedPin?.key === `baby_${b.id}`;
                if (b.rescued) {
                  return (
                    <g
                      key={`map_baby_${b.id}`}
                      transform={`translate(${bx}, ${by})`}
                      onClick={() =>
                        selectPinSafe({
                          key: `baby_${b.id}`,
                          x: b.x,
                          z: b.z,
                          title: `${b.name} · Rescued Baby Bunny`,
                          subtitle: def
                            ? `Living happily in Cloverfield Village · ${def.personality}`
                            : 'Living happily in Cloverfield Village!',
                        })
                      }
                      className="cursor-pointer"
                    >
                      {isSelected && (
                        <circle cx={0} cy={0} r={10} fill="rgba(236, 72, 128, 0.24)" stroke="#ec4880" strokeWidth={1.8} />
                      )}
                      <path
                        d="M0 4.6 C-4.4 0.8 -6.4 -2.8 -3.1 -4.7 C-1.2 -5.7 0 -4.1 0 -3.2 C0 -4.1 1.2 -5.7 3.1 -4.7 C6.4 -2.8 4.4 0.8 0 4.6 Z"
                        fill="#ec4880"
                        stroke="#ffffff"
                        strokeWidth={1.2}
                      />
                    </g>
                  );
                }
                return (
                  <g
                    key={`map_baby_${b.id}`}
                    transform={`translate(${bx}, ${by})`}
                    opacity={0.74}
                    onClick={() =>
                      selectPinSafe({
                        key: `baby_${b.id}`,
                        x: b.x,
                        z: b.z,
                        title: 'Lost Baby Bunny Nearby?',
                        subtitle:
                          'A shivering little bunny was spotted near this discovered area! Look for a pulsing "!" bubble.',
                      })
                    }
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle cx={0} cy={0} r={10.5} fill="rgba(236, 72, 128, 0.18)" stroke="#e64072" strokeWidth={1.6} />
                    )}
                    <circle
                      cx={0}
                      cy={0}
                      r={6.2}
                      fill="#fff4f8"
                      stroke="#df6791"
                      strokeWidth={1.2}
                      strokeDasharray="2 1.5"
                    />
                    <text
                      x={0}
                      y={2.9}
                      textAnchor="middle"
                      fill="#c72c61"
                      fontSize="8.5"
                      fontWeight="900"
                    >
                      ?
                    </text>
                  </g>
                );
              })}

              {/* Active Waypoint Ring */}
              {hud.trackedGoal && (
                <circle
                  cx={toX(hud.trackedGoal.x)}
                  cy={toY(hud.trackedGoal.z)}
                  r={13}
                  fill="none"
                  stroke={hud.trackedGoal.readyToComplete ? '#6be088' : '#ffe175'}
                  strokeWidth={3}
                />
              )}

              {/* High-Contrast Player Location Marker + Directional Facing Arrow */}
              <g transform={`translate(${px}, ${py})`} pointerEvents="none">
                <circle
                  cx={0}
                  cy={0}
                  r={17}
                  fill="rgba(255, 31, 90, 0.25)"
                  stroke="#ffffff"
                  strokeWidth={2}
                />
                <g transform={`rotate(${180 - playerDeg})`}>
                  <polygon
                    points="0,-13 9,9 0,4.4 -9,9"
                    fill="#ff1f5a"
                    stroke="#ffffff"
                    strokeWidth={2.6}
                    strokeLinejoin="round"
                  />
                  <polygon
                    points="0,-13 9,9 0,4.4 -9,9"
                    fill="#ff1f5a"
                    stroke="#18251c"
                    strokeWidth={1.0}
                    strokeLinejoin="round"
                  />
                </g>
                <rect
                  x={-15}
                  y={12}
                  width={30}
                  height={13}
                  rx={6.5}
                  fill="#18251c"
                  stroke="#ffffff"
                  strokeWidth={1.4}
                />
                <text
                  x={0}
                  y={21}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="8"
                  fontWeight="800"
                >
                  YOU
                </text>
              </g>
            </svg>

              {/* Floating Map Zoom + / - / Reset Controls */}
              <div className="absolute top-2.5 right-2.5 flex flex-col gap-1 rounded-2xl border border-[#bde6ca] bg-white/95 p-1 shadow-md">
                <button
                  type="button"
                  onClick={() => applyZoom(zoom + 0.6)}
                  disabled={zoom >= 3.35}
                  aria-label="Zoom in map"
                  title="Zoom in"
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-[#1d3526] transition-colors hover:bg-[#e5f8ec] disabled:opacity-35"
                >
                  <Plus className="h-4 w-4 stroke-[2.5]" />
                </button>
                <div className="text-center font-mono text-[10px] font-extrabold text-[#28a85a] tabular-nums">
                  {zoom.toFixed(1)}x
                </div>
                <button
                  type="button"
                  onClick={() => applyZoom(zoom - 0.6)}
                  disabled={zoom <= 1.01}
                  aria-label="Zoom out map"
                  title="Zoom out"
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-[#1d3526] transition-colors hover:bg-[#e5f8ec] disabled:opacity-35"
                >
                  <Minus className="h-4 w-4 stroke-[2.5]" />
                </button>
                {zoom > 1.01 && (
                  <button
                    type="button"
                    onClick={() => applyZoom(1)}
                    aria-label="Reset map zoom"
                    title="Reset zoom"
                    className="flex h-7 w-8 items-center justify-center rounded-xl border-t border-[#e2f2e8] text-[#476855] transition-colors hover:bg-[#e5f8ec] hover:text-[#1d3526]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Map Legend & Selected Pin Inspector Card */}
            {selectedPin ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#a8e3be] bg-[#f4fcf7] px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-[#1d3526] break-words">
                    {selectedPin.title}
                  </p>
                  <p className="text-[11px] font-medium leading-snug text-[#476855] break-words">
                    {selectedPin.subtitle}
                  </p>
                </div>
                {selectedPin.trackGoalId && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectGoal(selectedPin.trackGoalId!);
                      onClose();
                    }}
                    className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#28a85a] px-3 py-1.5 text-[11px] font-extrabold text-white shadow-sm transition-colors hover:bg-[#21914d]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>Track</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#dceee3] bg-[#f8fcfa] px-3 py-2 text-[11px] font-semibold text-[#476855]">
                <span>
                  {zoom > 1.01
                    ? 'Drag map to pan · Tap any House, Flag, or Star pin.'
                    : 'Tap any pin to inspect · Use + / - to zoom in.'}
                </span>
                {layer === 'items' && (
                  <span className="font-bold text-[#198c44]">
                    Green = Clovers · Gold = Golden Carrots
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right: Countryside Goals, Dashes, Landmarks & Houses Directory */}
          <div className="flex w-full flex-col justify-between md:w-80">
            <div>
              <div className="flex items-center gap-1 rounded-xl bg-[#ecf8f0] p-1">
                <button
                  type="button"
                  onClick={() => setTab('goals')}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-extrabold transition-colors ${
                    tab === 'goals'
                      ? 'bg-[#2fb85d] text-white shadow-sm'
                      : 'text-[#446952] hover:text-[#1d3526]'
                  }`}
                >
                  Goals
                </button>
                <button
                  type="button"
                  onClick={() => setTab('landmarks')}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-extrabold transition-colors ${
                    tab === 'landmarks'
                      ? 'bg-[#2da0e8] text-white shadow-sm'
                      : 'text-[#446952] hover:text-[#1d3526]'
                  }`}
                >
                  Spots
                </button>
                <button
                  type="button"
                  onClick={() => setTab('houses')}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-extrabold transition-colors ${
                    tab === 'houses'
                      ? 'bg-[#e87917] text-white shadow-sm'
                      : 'text-[#446952] hover:text-[#1d3526]'
                  }`}
                >
                  Houses
                </button>
                <button
                  type="button"
                  onClick={() => setTab('friends')}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-extrabold transition-colors ${
                    tab === 'friends'
                      ? 'bg-[#db2777] text-white shadow-sm'
                      : 'text-[#446952] hover:text-[#1d3526]'
                  }`}
                >
                  Friends
                </button>
              </div>

              {tab === 'goals' && (
                <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
                  {hud.activeOrder && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectGoal('active_order');
                        onClose();
                      }}
                      className={`w-full rounded-2xl border-2 p-3 text-left transition-colors ${
                        hud.trackedGoal?.id === 'active_order'
                          ? 'border-[#ff8c24] bg-[#fff5eb]'
                          : 'border-[#ffd47a] bg-[#fffaf0] hover:bg-[#fff2d6]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <ClipboardList className="h-4 w-4 shrink-0 text-[#e87917]" />
                          <span className="truncate text-xs font-extrabold text-[#1d3526]">
                            Order: {hud.activeOrder.title}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] font-extrabold text-[#d97706]">
                          +{hud.activeOrder.scoreReward} pts
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] font-medium text-[#6e5628]">
                        Village Order Board · Needs {formatQuestCost(hud.activeOrder.cost)}
                      </p>
                    </button>
                  )}

                  {TRIAL_COURSES.map((tr) => {
                    const best = hud.bestTrialTimes[tr.id];
                    const isTracked = hud.trackedGoal?.id === tr.id;
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => {
                          onSelectGoal(tr.id);
                          onClose();
                        }}
                        className={`w-full rounded-2xl border-2 p-3 text-left transition-colors ${
                          isTracked
                            ? 'border-[#ff8c24] bg-[#fff5eb]'
                            : 'border-[#f6d6b8] bg-white hover:bg-[#fff8f0]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <Flag className="h-4 w-4 shrink-0 text-[#ff8c24]" />
                            <span className="truncate text-xs font-extrabold text-[#1d3526]">
                              Dash: {tr.name}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-extrabold text-[#d97706]">
                            +{tr.scoreReward} pts
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] font-medium text-[#476855]">
                          {tr.rings.length} Rings in {tr.timeLimitSec}s
                          {best ? ` · Best: ${best.toFixed(1)}s` : ''}
                        </p>
                      </button>
                    );
                  })}

                  {QUESTS.map((q) => {
                    const done = hud.completedQuests.includes(q.id);
                    const lockedByBabies =
                      (q.minRescuedBabies ?? 0) > hud.rescuedBabies.length;
                    const ready = !done && !lockedByBabies && isQuestReady(q);
                    const isTracked = hud.trackedGoal?.id === q.id;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        disabled={done || lockedByBabies}
                        onClick={() => {
                          onSelectGoal(q.id);
                          onClose();
                        }}
                        className={`w-full rounded-2xl border-2 p-3 text-left transition-colors ${
                          done
                            ? 'border-[#e4efe8] bg-[#f4f9f6] opacity-65'
                            : lockedByBabies
                              ? 'cursor-not-allowed border-[#f2dce5] bg-[#fdf6f9] opacity-80'
                              : isTracked
                                ? 'border-[#2da0e8] bg-[#eef8ff]'
                                : ready
                                  ? 'border-[#3dc26a] bg-[#edfff2] hover:bg-[#dffbe8]'
                                  : 'border-[#dceee3] bg-white hover:bg-[#f4fbf7]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            {done ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2fb85d]" />
                            ) : lockedByBabies ? (
                              <Lock className="h-4 w-4 shrink-0 text-[#c72c61]" />
                            ) : ready ? (
                              <Sparkles className="h-4 w-4 shrink-0 text-[#2fb85d]" />
                            ) : (
                              <Navigation className="h-4 w-4 shrink-0 text-[#2da0e8]" />
                            )}
                            <span className="truncate text-xs font-extrabold text-[#1d3526]">
                              {q.title}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-extrabold text-[#d97706]">
                            +{q.xpReward} XP
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] font-medium text-[#476855]">
                          {done
                            ? 'Completed!'
                            : lockedByBabies
                              ? `Unlocks at ${q.minRescuedBabies} rescued babies (${hud.rescuedBabies.length}/${q.minRescuedBabies})`
                              : q.autoCompleteOnBabies
                                ? `Rescued ${Math.min(hud.rescuedBabies.length, q.autoCompleteOnBabies)} / ${q.autoCompleteOnBabies} lost baby bunnies`
                                : ready
                                  ? `Ready! Go to ${q.stationName}`
                                  : `${q.stationName} · Needs ${formatQuestCost(q.cost)}`}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {tab === 'landmarks' && (
                <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
                  {LANDMARKS.map((lm) => {
                    const discovered = hud.discoveredLandmarks.includes(lm.id);
                    const isTracked = hud.trackedGoal?.id === lm.id;
                    return (
                      <button
                        key={lm.id}
                        type="button"
                        onClick={() => {
                          onSelectGoal(lm.id);
                          onClose();
                        }}
                        className={`w-full rounded-2xl border-2 p-3 text-left transition-colors ${
                          isTracked
                            ? 'border-[#2da0e8] bg-[#eef8ff]'
                            : discovered
                              ? 'border-[#dceee3] bg-[#f5fbf7] hover:bg-[#e9f7ef]'
                              : 'border-[#dceee3] bg-white hover:bg-[#f4fbf7]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {discovered ? (
                            <MapPin className="h-4 w-4 shrink-0 text-[#f59e0b]" />
                          ) : (
                            <Lock className="h-4 w-4 shrink-0 text-[#6c8b77]" />
                          )}
                          <span className="text-xs font-extrabold text-[#1d3526]">
                            {discovered ? lm.name : 'Unexplored Landmark (Track)'}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[#476855]">
                          {discovered
                            ? lm.description
                            : 'Tap to set a sky beacon toward this undiscovered spot.'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {tab === 'houses' && (
                <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
                  {HOUSE_DOORS.map((d) => {
                    const isTracked = hud.trackedGoal?.id === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          onSelectGoal(d.id);
                          onClose();
                        }}
                        className={`w-full rounded-2xl border-2 p-3 text-left transition-colors ${
                          isTracked
                            ? 'border-[#e87917] bg-[#fff5eb]'
                            : 'border-[#dceee3] bg-white hover:bg-[#f4fbf7]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <Home className="h-4 w-4 shrink-0 text-[#e87917]" />
                            <span className="truncate text-xs font-extrabold text-[#1d3526]">
                              {d.name}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-bold text-[#476855] uppercase">
                            {d.region}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[#476855]">
                          {d.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {tab === 'friends' && (
                <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
                  {NPCS.map((npc) => {
                    const befriended = hud.befriendedNpcs.includes(npc.id);
                    const isTracked = hud.trackedGoal?.id === `npc_${npc.id}`;
                    const livePos = hud.npcPositions.find((p) => p.id === npc.id);
                    const regionName = livePos
                      ? getRegionAt(livePos.x, livePos.z).name
                      : npc.region;
                    return (
                      <button
                        key={npc.id}
                        type="button"
                        onClick={() => {
                          onSelectGoal(`npc_${npc.id}`);
                          onClose();
                        }}
                        className={`w-full rounded-2xl border-2 p-3 text-left transition-colors ${
                          isTracked
                            ? 'border-[#ec4899] bg-[#fdf2f8]'
                            : befriended
                              ? 'border-[#a7e3bd] bg-[#f4fcf7] hover:bg-[#e7faee]'
                              : 'border-[#f6d0e4] bg-white hover:bg-[#fff5fa]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-4 w-4 shrink-0 rounded-full border-2 border-[#9d174d]"
                              style={{
                                backgroundColor: FUR_PALETTES[npc.appearance.furColor].swatch,
                              }}
                            />
                            <span className="truncate text-xs font-extrabold text-[#1d3526]">
                              {npc.name}
                            </span>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-extrabold text-[#be185d]">
                            {befriended ? (
                              <>
                                <HeartHandshake className="h-3.5 w-3.5 text-[#28a85a]" />
                                <span className="text-[#1f8a48]">Friend</span>
                              </>
                            ) : (
                              <>
                                <Users className="h-3.5 w-3.5" />
                                <span>Meet</span>
                              </>
                            )}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] font-medium text-[#476855]">
                          {npc.role} · {regionName}
                          {!befriended ? ` · Gift: ${npc.giftLabel}` : ''}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-4 w-full rounded-2xl bg-[#2fb85d] px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition-colors hover:bg-[#27a350]"
            >
              Resume Exploring (M)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
