import {
  BRIDGE_X,
  BRIDGE_Z,
  HOUSE_DOORS,
  LANDMARKS,
  NORTH_BRIDGE_X,
  NORTH_BRIDGE_Z,
  POND_CENTER,
  POND_ISLAND_RADIUS,
  POND_RADIUS,
  TRIAL_COURSES,
  WORLD_LAYOUT,
} from '../game/worldData';
import { warpPoint } from '../game/layoutWarp';
import { POND_CHANNEL, RIVER, RIVER_BRIDGES, RIVER_DOCKS } from '../game/river';
import { FUR_PALETTES, HudSnapshot } from '../game/types';

interface MiniMapProps {
  hud: HudSnapshot;
  onOpenFullMap: () => void;
}

export function MiniMap({ hud, onOpenFullMap }: MiniMapProps) {
  const size = 148;
  const half = size / 2;
  const worldSpan = 350;

  const toMapX = (wx: number) => half + (wx / worldSpan) * size;
  const toMapY = (wz: number) => half + (wz / worldSpan) * size;

  const streamPoints: string[] = [];
  for (let i = 0; i < RIVER.length; i += 6) {
    streamPoints.push(`${toMapX(RIVER[i].x).toFixed(1)},${toMapY(RIVER[i].z).toFixed(1)}`);
  }
  const channelPoints = POND_CHANNEL.map((p) => `${toMapX(p.x).toFixed(1)},${toMapY(p.z).toFixed(1)}`).join(' ');

  const trailStr = hud.trailPoints
    .map((p) => `${toMapX(p.x).toFixed(1)},${toMapY(p.z).toFixed(1)}`)
    .join(' ');

  const exploredSet = new Set(hud.exploredCells);
  const collectedSet = new Set(hud.collectedIds);

  const px = toMapX(hud.playerPos.x);
  const py = toMapY(hud.playerPos.z);
  const deg = (hud.playerYaw * 180) / Math.PI;

  return (
    <button
      type="button"
      onClick={onOpenFullMap}
      title="Open Countryside Map & Goals (M)"
      className="pointer-events-auto fixed bottom-4 left-4 z-20 flex flex-col items-center gap-1 rounded-2xl border-2 border-[#8cd4a1] bg-white/95 p-2 shadow-xl transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-[#2fb85d]"
    >
      <div className="overflow-hidden rounded-full border-2 border-[#a4dfba] shadow-inner">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="block bg-[#68a85a]"
        >
          <defs>
            <mask id="minimap-explored-mask">
              <rect width={size} height={size} fill="white" fillOpacity={0.38} />
              {hud.exploredCells.map((key) => {
                const [gx, gz] = key.split(',').map(Number);
                return (
                  <circle
                    key={key}
                    cx={toMapX(gx * 10)}
                    cy={toMapY(gz * 10)}
                    r={9.5}
                    fill="white"
                  />
                );
              })}
            </mask>
          </defs>

          <g mask="url(#minimap-explored-mask)">
            {/* Whispering Woods zone */}
            <circle cx={toMapX(warpPoint(-56, -56).x)} cy={toMapY(warpPoint(-56, -56).z)} r={30} fill="#3c6d45" />
            {/* Blossom Orchard zone */}
            <circle cx={toMapX(warpPoint(72, -52).x)} cy={toMapY(warpPoint(72, -52).z)} r={28} fill="#88c273" />
            {/* Buttercup Meadows zone */}
            <circle cx={toMapX(warpPoint(60, 18).x)} cy={toMapY(warpPoint(60, 18).z)} r={32} fill="#82c45e" />
            {/* Starlight Ridge zone */}
            <circle cx={toMapX(warpPoint(-56, 64).x)} cy={toMapY(warpPoint(-56, 64).z)} r={30} fill="#5e966c" />

            {/* Dirt paths */}
            <line x1={toMapX(warpPoint(0, 12).x)} y1={toMapY(warpPoint(0, 12).z)} x2={toMapX(warpPoint(0, -8).x)} y2={toMapY(warpPoint(0, -8).z)} stroke="#dfc08b" strokeWidth={2.5} strokeLinecap="round" />
            <line x1={toMapX(warpPoint(-8, -6).x)} y1={toMapY(warpPoint(-8, -6).z)} x2={toMapX(warpPoint(72, -2).x)} y2={toMapY(warpPoint(72, -2).z)} stroke="#dfc08b" strokeWidth={2.5} strokeLinecap="round" />
            <line x1={toMapX(warpPoint(-2, -8).x)} y1={toMapY(warpPoint(-2, -8).z)} x2={toMapX(warpPoint(-38, -52).x)} y2={toMapY(warpPoint(-38, -52).z)} stroke="#dfc08b" strokeWidth={2.2} strokeLinecap="round" />
            <line x1={toMapX(warpPoint(10, -10).x)} y1={toMapY(warpPoint(10, -10).z)} x2={toMapX(NORTH_BRIDGE_X)} y2={toMapY(NORTH_BRIDGE_Z)} stroke="#dfc08b" strokeWidth={2.2} strokeLinecap="round" />
            <line x1={toMapX(NORTH_BRIDGE_X)} y1={toMapY(NORTH_BRIDGE_Z)} x2={toMapX(warpPoint(80, -44).x)} y2={toMapY(warpPoint(80, -44).z)} stroke="#dfc08b" strokeWidth={2.2} strokeLinecap="round" />
            <line x1={toMapX(warpPoint(-8, 6).x)} y1={toMapY(warpPoint(-8, 6).z)} x2={toMapX(warpPoint(-54, 62).x)} y2={toMapY(warpPoint(-54, 62).z)} stroke="#dfc08b" strokeWidth={2.2} strokeLinecap="round" />

            {/* Brook & Both Bridges */}
            <polyline
              points={streamPoints.join(' ')}
              fill="none"
              stroke="#5bc4e6"
              strokeWidth={(11 / worldSpan) * size}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline points={channelPoints} fill="none" stroke="#5bc4e6" strokeWidth={(6 / worldSpan) * size} strokeLinecap="round" />
            {RIVER_BRIDGES.map((b) => (
              <circle key={b.id} cx={toMapX(b.x)} cy={toMapY(b.z)} r={1.6} fill="#9d6d43" />
            ))}
            {RIVER_DOCKS.map((d) => (
              <g key={d.id}>
                <circle cx={toMapX(d.x)} cy={toMapY(d.z)} r={2.6} fill="#2d8fd0" stroke="#fff" strokeWidth={0.8} />
                <path d={`M${toMapX(d.x) - 1.5},${toMapY(d.z) + 0.4} h3 l-0.6,0.9 h-1.8 z`} fill="#fff" />
              </g>
            ))}
            <rect x={toMapX(BRIDGE_X) - 3.5} y={toMapY(BRIDGE_Z) - 2} width={7} height={4} rx={1} fill="#9d6d43" />
            <rect x={toMapX(NORTH_BRIDGE_X) - 3.5} y={toMapY(NORTH_BRIDGE_Z) - 2} width={7} height={4} rx={1} fill="#9d6d43" />

            {/* Sparkling Pond & Island */}
            <circle
              cx={toMapX(POND_CENTER.x)}
              cy={toMapY(POND_CENTER.z)}
              r={(POND_RADIUS / worldSpan) * size}
              fill="#5bc4e6"
            />
            <circle
              cx={toMapX(POND_CENTER.x)}
              cy={toMapY(POND_CENTER.z)}
              r={(POND_ISLAND_RADIUS / worldSpan) * size}
              fill="#7ac766"
            />
          </g>

          {/* Visited Breadcrumb Trail */}
          {hud.trailPoints.length > 1 && (
            <polyline
              points={trailStr}
              fill="none"
              stroke="#fff4ba"
              strokeWidth={1.3}
              strokeDasharray="2 2"
              strokeLinecap="round"
              opacity={0.85}
            />
          )}

          {/* Uncollected Items in Explored Zones */}
          {WORLD_LAYOUT.collectibles.map((c) => {
            if (c.interiorId || collectedSet.has(c.id)) return null;
            const cellKey = `${Math.round(c.x / 10)},${Math.round(c.z / 10)}`;
            if (!exploredSet.has(cellKey)) return null;
            const fill =
              c.type === 'golden_carrot'
                ? '#ffe154'
                : c.type === 'berry'
                  ? '#ff6b9e'
                  : c.type === 'mushroom'
                    ? '#ffc15e'
                    : c.type === 'clover'
                      ? '#46ff87'
                      : '#ff8a2b';
            return (
              <circle
                key={c.id}
                cx={toMapX(c.x)}
                cy={toMapY(c.z)}
                r={c.type === 'golden_carrot' ? 1.8 : 1.1}
                fill={fill}
              />
            );
          })}

          {/* Enterable Houses */}
          {HOUSE_DOORS.map((d) => (
            <rect
              key={d.id}
              x={toMapX(d.outsideX) - 2}
              y={toMapY(d.outsideZ) - 2}
              width={4}
              height={4}
              rx={0.8}
              fill="#f7c96d"
              stroke="#3b2514"
              strokeWidth={0.7}
            />
          ))}

          {/* Hop Dash Trial Markers */}
          {TRIAL_COURSES.map((tr) => (
            <circle
              key={tr.id}
              cx={toMapX(tr.startX)}
              cy={toMapY(tr.startZ)}
              r={2.1}
              fill="#ff8c24"
              stroke="#3b2514"
              strokeWidth={0.7}
            />
          ))}

          {/* Landmarks */}
          {LANDMARKS.map((lm) => {
            const discovered = hud.discoveredLandmarks.includes(lm.id);
            return (
              <circle
                key={lm.id}
                cx={toMapX(lm.x)}
                cy={toMapY(lm.z)}
                r={discovered ? 2.6 : 1.9}
                fill={discovered ? '#ffd23f' : 'rgba(255,255,255,0.5)'}
                stroke="#3b2514"
                strokeWidth={0.9}
              />
            );
          })}

          {/* Live NPC Villagers */}
          {hud.npcPositions.map((npc) => (
            <circle
              key={`mini_npc_${npc.id}`}
              cx={toMapX(npc.x)}
              cy={toMapY(npc.z)}
              r={2.5}
              fill={FUR_PALETTES[npc.furColor].swatch}
              stroke="#ec4899"
              strokeWidth={1.1}
            />
          ))}

          {/* Baby Bunnies: Filled Hearts when Rescued, Faint ? Near Discovered Spots */}
          {hud.babyMapStates.map((b) => {
            if (!b.rescued && !b.discoveredNear) return null;
            const bx = toMapX(b.x);
            const by = toMapY(b.z);
            if (b.rescued) {
              return (
                <g key={`mini_baby_${b.id}`} transform={`translate(${bx}, ${by})`}>
                  <path
                    d="M0 2.3 C-2.2 0.3 -3.2 -1.6 -1.6 -2.5 C-0.6 -3 0 -2.1 0 -1.7 C0 -2.1 0.6 -3 1.6 -2.5 C3.2 -1.6 2.2 0.3 0 2.3 Z"
                    fill="#ec4880"
                    stroke="#ffffff"
                    strokeWidth={0.55}
                  />
                </g>
              );
            }
            return (
              <g key={`mini_baby_${b.id}`} transform={`translate(${bx}, ${by})`} opacity={0.78}>
                <circle cx={0} cy={0} r={2.6} fill="#fff4f8" stroke="#d95384" strokeWidth={0.7} />
                <text x={0} y={1.5} textAnchor="middle" fill="#c72c61" fontSize="4.6" fontWeight="900">
                  ?
                </text>
              </g>
            );
          })}

          {/* Active Waypoint Target Ring */}
          {hud.trackedGoal && (
            <circle
              cx={toMapX(hud.trackedGoal.x)}
              cy={toMapY(hud.trackedGoal.z)}
              r={5}
              fill="none"
              stroke={hud.trackedGoal.readyToComplete ? '#6be088' : '#ffe175'}
              strokeWidth={1.6}
            />
          )}

          {/* High-Contrast Player Directional Arrow */}
          <g transform={`translate(${px}, ${py})`}>
            <circle cx={0} cy={0} r={9} fill="rgba(255, 31, 90, 0.28)" stroke="#ffffff" strokeWidth={1.1} />
            <g transform={`rotate(${180 - deg})`}>
              <polygon
                points="0,-7.5 5.4,5.8 0,2.6 -5.4,5.8"
                fill="#ff1f5a"
                stroke="#ffffff"
                strokeWidth={1.8}
                strokeLinejoin="round"
              />
              <polygon
                points="0,-7.5 5.4,5.8 0,2.6 -5.4,5.8"
                fill="#ff1f5a"
                stroke="#18251c"
                strokeWidth={0.8}
                strokeLinejoin="round"
              />
            </g>
          </g>
        </svg>
      </div>

      <div className="flex w-full items-center justify-between px-1 text-[11px] font-extrabold text-[#1d3526]">
        <span>Map · Trail</span>
        <span className="font-mono text-[10px] text-[#28a85a]">M</span>
      </div>
    </button>
  );
}
