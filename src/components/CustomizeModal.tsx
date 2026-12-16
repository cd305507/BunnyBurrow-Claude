import { Ban, Check, Gift, Lock, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import {
  COSTUME_BUBBLES,
  getCostumeRegionHint,
  isCostumeItemBubbleLocked,
} from '../game/costumes';
import {
  BunnyAppearance,
  EYE_COLORS,
  EarAccessoryId,
  EarStyleId,
  EyeColorId,
  FUR_PALETTES,
  FurColorId,
  GlassesStyleId,
  HatStyleId,
  PackStyleId,
  SCARF_PALETTES,
  ScarfColorId,
} from '../game/types';

interface CustomizeModalProps {
  appearance: BunnyAppearance;
  rescuedCount: number;
  unlockedCostumes: string[];
  onChange: (next: BunnyAppearance) => void;
  onClose: () => void;
}

type WardrobeTab = 'fur' | 'scarf' | 'hat' | 'ears' | 'satchel' | 'glasses';

const TABS: Array<{ id: WardrobeTab; label: string }> = [
  { id: 'fur', label: 'Fur' },
  { id: 'scarf', label: 'Scarf' },
  { id: 'hat', label: 'Hat' },
  { id: 'ears', label: 'Ears' },
  { id: 'satchel', label: 'Satchel' },
  { id: 'glasses', label: 'Glasses' },
];

const EAR_OPTIONS: Array<{ id: EarStyleId; label: string; desc: string }> = [
  { id: 'upright', label: 'Classic Upright', desc: 'Alert & tall' },
  { id: 'perky', label: 'Perky V-Ears', desc: 'Wide playful tilt' },
  { id: 'relaxed', label: 'Half-Lop', desc: 'One up, one lop' },
  { id: 'lop', label: 'Floppy Lop', desc: 'Cozy drooping' },
];

const EAR_ACCESSORY_OPTIONS: Array<{ id: EarAccessoryId; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'ribbon_bows', label: 'Berry Ribbon Bows' },
  { id: 'ear_daisy', label: 'Meadow Daisy' },
  { id: 'earmuffs', label: 'Cloud Earmuffs' },
];

const HAT_OPTIONS: Array<{ id: HatStyleId; label: string; unlockAtBabies?: number }> = [
  { id: 'none', label: 'No Hat' },
  { id: 'bandana', label: 'Meadow Cap' },
  { id: 'straw', label: 'Sunburst Straw Hat' },
  { id: 'flower_crown', label: 'Flower Crown' },
  { id: 'beret', label: 'Berry Beret' },
  { id: 'wizard', label: 'Starlight Wizard' },
  { id: 'mushroom_cap', label: 'Toadstool Hat' },
  { id: 'acorn_cap', label: 'Acorn Cap', unlockAtBabies: 12 },
];

const PACK_OPTIONS: Array<{ id: PackStyleId; label: string }> = [
  { id: 'explorer', label: 'Explorer Bag' },
  { id: 'mushroom', label: 'Toadstool Pack' },
  { id: 'honey', label: 'Honey Satchel' },
  { id: 'picnic_basket', label: 'Picnic Basket' },
  { id: 'leaf_backpack', label: 'Clover Leaf Pack' },
  { id: 'none', label: 'No Satchel' },
];

const GLASSES_OPTIONS: Array<{ id: GlassesStyleId; label: string }> = [
  { id: 'none', label: 'No Glasses' },
  { id: 'round_specs', label: 'Cozy Round Specs' },
  { id: 'star_shades', label: 'Starlight Shades' },
  { id: 'heart_glasses', label: 'Blossom Hearts' },
];

function FurIcon({
  primary,
  belly,
  innerEar,
}: {
  primary: string;
  belly: string;
  innerEar: string;
}) {
  return (
    <svg viewBox="0 0 44 44" className="h-10 w-10" aria-hidden="true">
      <ellipse cx="16" cy="12" rx="4.2" ry="9.5" transform="rotate(-8 16 12)" fill={primary} stroke="#1d3526" strokeWidth="1.4" />
      <ellipse cx="28" cy="12" rx="4.2" ry="9.5" transform="rotate(8 28 12)" fill={primary} stroke="#1d3526" strokeWidth="1.4" />
      <ellipse cx="16" cy="12.5" rx="2" ry="6" transform="rotate(-8 16 12.5)" fill={innerEar} />
      <ellipse cx="28" cy="12.5" rx="2" ry="6" transform="rotate(8 28 12.5)" fill={innerEar} />
      <ellipse cx="22" cy="28" rx="12" ry="10.2" fill={primary} stroke="#1d3526" strokeWidth="1.5" />
      <ellipse cx="22" cy="31" rx="6.2" ry="4.4" fill={belly} opacity="0.92" />
      <ellipse cx="22" cy="29.5" rx="2" ry="1.4" fill="#f28794" />
    </svg>
  );
}

function EarIcon({ style, fur = '#f4ead8', inner = '#f0b0aa' }: { style: EarStyleId; fur?: string; inner?: string }) {
  return (
    <svg viewBox="0 0 48 40" className="h-9 w-11 shrink-0" aria-hidden="true">
      {style === 'upright' && (
        <>
          <ellipse cx="18" cy="13" rx="4" ry="10.5" transform="rotate(-4 18 13)" fill={fur} stroke="#1d3526" strokeWidth="1.4" />
          <ellipse cx="30" cy="13" rx="4" ry="10.5" transform="rotate(4 30 13)" fill={fur} stroke="#1d3526" strokeWidth="1.4" />
          <ellipse cx="18" cy="13.5" rx="1.8" ry="6.5" transform="rotate(-4 18 13.5)" fill={inner} />
          <ellipse cx="30" cy="13.5" rx="1.8" ry="6.5" transform="rotate(4 30 13.5)" fill={inner} />
        </>
      )}
      {style === 'perky' && (
        <>
          <ellipse cx="14.5" cy="13.5" rx="4" ry="10.5" transform="rotate(-24 14.5 13.5)" fill={fur} stroke="#1d3526" strokeWidth="1.4" />
          <ellipse cx="33.5" cy="13.5" rx="4" ry="10.5" transform="rotate(24 33.5 13.5)" fill={fur} stroke="#1d3526" strokeWidth="1.4" />
          <ellipse cx="14.5" cy="14" rx="1.8" ry="6.5" transform="rotate(-24 14.5 14)" fill={inner} />
          <ellipse cx="33.5" cy="14" rx="1.8" ry="6.5" transform="rotate(24 33.5 14)" fill={inner} />
        </>
      )}
      {style === 'relaxed' && (
        <>
          <ellipse cx="18" cy="13" rx="4" ry="10.5" transform="rotate(-8 18 13)" fill={fur} stroke="#1d3526" strokeWidth="1.4" />
          <ellipse cx="18" cy="13.5" rx="1.8" ry="6.5" transform="rotate(-8 18 13.5)" fill={inner} />
          <ellipse cx="35.5" cy="24" rx="4" ry="10" transform="rotate(56 35.5 24)" fill={fur} stroke="#1d3526" strokeWidth="1.4" />
          <ellipse cx="35" cy="24.5" rx="1.8" ry="6" transform="rotate(56 35 24.5)" fill={inner} />
        </>
      )}
      {style === 'lop' && (
        <>
          <ellipse cx="10.5" cy="25.5" rx="4" ry="10.2" transform="rotate(-48 10.5 25.5)" fill={fur} stroke="#1d3526" strokeWidth="1.4" />
          <ellipse cx="37.5" cy="25.5" rx="4" ry="10.2" transform="rotate(48 37.5 25.5)" fill={fur} stroke="#1d3526" strokeWidth="1.4" />
          <ellipse cx="11" cy="26" rx="1.7" ry="6" transform="rotate(-48 11 26)" fill={inner} />
          <ellipse cx="37" cy="26" rx="1.7" ry="6" transform="rotate(48 37 26)" fill={inner} />
        </>
      )}
      <path d="M13 36 C13 24 35 24 35 36 Z" fill={fur} stroke="#1d3526" strokeWidth="1.5" />
    </svg>
  );
}

function EarAccessoryIcon({ style, locked }: { style: EarAccessoryId; locked?: boolean }) {
  if (style === 'none') {
    return (
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-[#97b8a4] text-[#6a8e78]">
        <Ban className="h-4 w-4" />
      </span>
    );
  }
  return (
    <svg
      viewBox="0 0 44 36"
      className={`h-9 w-11 ${locked ? 'brightness-0 opacity-25' : ''}`}
      aria-hidden="true"
    >
      {style === 'ribbon_bows' && (
        <>
          <ellipse cx="14" cy="18" rx="8" ry="5.2" transform="rotate(-14 14 18)" fill="#e84b7a" stroke="#691731" strokeWidth="1.4" />
          <ellipse cx="30" cy="18" rx="8" ry="5.2" transform="rotate(14 30 18)" fill="#e84b7a" stroke="#691731" strokeWidth="1.4" />
          <circle cx="22" cy="18" r="3.8" fill="#ff82a8" stroke="#691731" strokeWidth="1.3" />
          <path d="M19 21 L14 31 M25 21 L30 31" stroke="#e84b7a" strokeWidth="2.8" strokeLinecap="round" />
        </>
      )}
      {style === 'ear_daisy' && (
        <>
          <g transform="translate(22 18)">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <ellipse
                key={deg}
                cx="0"
                cy="-8.5"
                rx="3.4"
                ry="6"
                transform={`rotate(${deg})`}
                fill="#ffffff"
                stroke="#8aa693"
                strokeWidth="1.1"
              />
            ))}
            <circle cx="0" cy="0" r="5" fill="#ffd23f" stroke="#a67208" strokeWidth="1.3" />
          </g>
        </>
      )}
      {style === 'earmuffs' && (
        <>
          <path d="M9 21 C9 7 35 7 35 21" fill="none" stroke="#6f87e8" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="9.5" cy="23" r="6.5" fill="#fff7fa" stroke="#5b6ea8" strokeWidth="1.5" />
          <circle cx="34.5" cy="23" r="6.5" fill="#fff7fa" stroke="#5b6ea8" strokeWidth="1.5" />
          <circle cx="9.5" cy="23" r="3.2" fill="#f7bdd4" />
          <circle cx="34.5" cy="23" r="3.2" fill="#f7bdd4" />
        </>
      )}
    </svg>
  );
}

function EyeIcon({ hex }: { hex: string }) {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden="true">
      <ellipse cx="16" cy="16" rx="9.5" ry="11" fill={hex} stroke="#1d3526" strokeWidth="1.6" />
      <circle cx="19" cy="12" r="3.4" fill="#ffffff" />
      <circle cx="13" cy="20" r="1.7" fill="#ffffff" opacity="0.9" />
    </svg>
  );
}

function HatIcon({ style, locked }: { style: HatStyleId; locked?: boolean }) {
  if (style === 'none') {
    return (
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-[#97b8a4] text-[#6a8e78]">
        <Ban className="h-4 w-4" />
      </span>
    );
  }
  return (
    <svg
      viewBox="0 0 44 36"
      className={`h-9 w-11 ${locked ? 'brightness-0 opacity-25' : ''}`}
      aria-hidden="true"
    >
      {style === 'straw' && (
        <>
          <ellipse cx="22" cy="25" rx="19" ry="5.5" fill="#efd081" stroke="#6b4b16" strokeWidth="1.4" />
          <path d="M11 23 C11 11 33 11 33 23 Z" fill="#efd081" stroke="#6b4b16" strokeWidth="1.4" />
          <path d="M11.5 21.5 Q22 24.5 32.5 21.5" fill="none" stroke="#cf4a64" strokeWidth="3.5" strokeLinecap="round" />
        </>
      )}
      {style === 'beret' && (
        <>
          <path d="M8 22 C8 12 36 10 37 21 C38 26 9 27 8 22 Z" fill="#cf4a64" stroke="#5c1626" strokeWidth="1.5" />
          <path d="M23 12 L25 7" stroke="#5c1626" strokeWidth="2.2" strokeLinecap="round" />
          <ellipse cx="18" cy="16" rx="5" ry="1.8" fill="#ea7890" opacity="0.65" />
        </>
      )}
      {style === 'flower_crown' && (
        <>
          <path d="M8 22 Q22 14 36 22" fill="none" stroke="#3fa34d" strokeWidth="4.2" strokeLinecap="round" />
          <circle cx="11" cy="19" r="4.3" fill="#ff9ec2" stroke="#852b4f" strokeWidth="1" />
          <circle cx="11" cy="19" r="1.6" fill="#ffe266" />
          <circle cx="22" cy="15" r="4.8" fill="#ffe266" stroke="#856514" strokeWidth="1" />
          <circle cx="22" cy="15" r="1.7" fill="#ff7aa8" />
          <circle cx="33" cy="19" r="4.3" fill="#ff9ec2" stroke="#852b4f" strokeWidth="1" />
          <circle cx="33" cy="19" r="1.6" fill="#ffe266" />
        </>
      )}
      {style === 'bandana' && (
        <>
          <path d="M9 21 Q22 12 35 21 L35 26 Q22 18 9 26 Z" fill="#3c89c9" stroke="#184369" strokeWidth="1.4" />
          <circle cx="35" cy="23" r="3.4" fill="#3c89c9" stroke="#184369" strokeWidth="1.3" />
          <path d="M36 24 L41 29 M36 22 L41 18" stroke="#3c89c9" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {style === 'acorn_cap' && (
        <>
          <path d="M9 24 C9 12 35 12 35 24 Z" fill="#7d5131" stroke="#3e2512" strokeWidth="1.5" />
          <ellipse cx="22" cy="24" rx="14" ry="3.2" fill="#9a6840" stroke="#3e2512" strokeWidth="1.3" />
          <path d="M22 13 C22 8 25 7 27 6" fill="none" stroke="#4d311a" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M14 19 L19 15 M21 19 L27 15 M28 19 L31 17" stroke="#5b381e" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      {style === 'wizard' && (
        <>
          <ellipse cx="22" cy="28" rx="19" ry="5" fill="#463a94" stroke="#221957" strokeWidth="1.4" />
          <path d="M10 27 L21 4 L34 27 Z" fill="#594bb5" stroke="#221957" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M12 24.5 Q22 27.5 32 24.5" fill="none" stroke="#ffd24a" strokeWidth="2.8" />
          <polygon points="21,11 22.3,14 25.5,14.2 23,16.2 23.8,19.2 21,17.5 18.2,19.2 19,16.2 16.5,14.2 19.7,14" fill="#ffe678" />
        </>
      )}
      {style === 'mushroom_cap' && (
        <>
          <path d="M5 25 C5 8 39 8 39 25 Z" fill="#d94436" stroke="#6b1912" strokeWidth="1.5" />
          <ellipse cx="22" cy="25" rx="17" ry="4" fill="#f5e6cc" stroke="#6b1912" strokeWidth="1.3" />
          <circle cx="14" cy="17" r="3" fill="#ffffff" />
          <circle cx="24" cy="13.5" r="2.7" fill="#ffffff" />
          <circle cx="31" cy="19.5" r="2.2" fill="#ffffff" />
        </>
      )}
    </svg>
  );
}

function PackIcon({ style, locked }: { style: PackStyleId; locked?: boolean }) {
  if (style === 'none') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-dashed border-[#97b8a4] text-[#6a8e78]">
        <Ban className="h-3.5 w-3.5" />
      </span>
    );
  }
  return (
    <svg
      viewBox="0 0 38 38"
      className={`h-9 w-9 shrink-0 ${locked ? 'brightness-0 opacity-25' : ''}`}
      aria-hidden="true"
    >
      {style === 'explorer' && (
        <>
          <rect x="8" y="4" width="22" height="7" rx="3.5" fill="#d9cdb3" stroke="#523c24" strokeWidth="1.4" />
          <line x1="13" y1="4" x2="13" y2="11" stroke="#8f5932" strokeWidth="2" />
          <line x1="25" y1="4" x2="25" y2="11" stroke="#8f5932" strokeWidth="2" />
          <rect x="8" y="10" width="22" height="23" rx="6" fill="#7d8858" stroke="#394025" strokeWidth="1.5" />
          <path d="M8 15 C8 10 30 10 30 15 L29 21 Q19 24 9 21 Z" fill="#8f5932" stroke="#472811" strokeWidth="1.3" />
          <rect x="16.5" y="19" width="5" height="4" rx="1" fill="#e6be56" stroke="#61450b" strokeWidth="1" />
        </>
      )}
      {style === 'mushroom' && (
        <>
          <rect x="10" y="16" width="18" height="17" rx="5" fill="#f7eddc" stroke="#5e3e28" strokeWidth="1.5" />
          <path d="M5 18 C5 6 33 6 33 18 Z" fill="#d9483b" stroke="#6e1b14" strokeWidth="1.5" />
          <circle cx="13" cy="13" r="2.6" fill="#ffffff" />
          <circle cx="23" cy="11" r="2.2" fill="#ffffff" />
          <circle cx="26" cy="15.5" r="1.8" fill="#ffffff" />
        </>
      )}
      {style === 'honey' && (
        <>
          <rect x="8" y="9" width="22" height="23" rx="7" fill="#e59d2c" stroke="#694106" strokeWidth="1.5" />
          <path d="M8 14 C8 9 30 9 30 14 L29 20 Q19 23 9 20 Z" fill="#f6c453" stroke="#694106" strokeWidth="1.3" />
          <polygon points="19,17 22,19 22,22 19,24 16,22 16,19" fill="#8f5932" stroke="#472811" strokeWidth="1" />
        </>
      )}
      {style === 'picnic_basket' && (
        <>
          <path d="M12 13 C12 5 26 5 26 13" fill="none" stroke="#996432" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="6" y="13" width="26" height="20" rx="5" fill="#d9a157" stroke="#69441a" strokeWidth="1.5" />
          <line x1="6" y1="20" x2="32" y2="20" stroke="#996432" strokeWidth="1.3" />
          <line x1="6" y1="26" x2="32" y2="26" stroke="#996432" strokeWidth="1.3" />
          <line x1="14" y1="13" x2="14" y2="33" stroke="#996432" strokeWidth="1.3" />
          <line x1="24" y1="13" x2="24" y2="33" stroke="#996432" strokeWidth="1.3" />
          <path d="M6 13 L32 13 L30 17 L8 17 Z" fill="#e04f5f" stroke="#691c25" strokeWidth="1.1" />
        </>
      )}
      {style === 'leaf_backpack' && (
        <>
          <path d="M19 5 C31 8 34 22 19 34 C4 22 7 8 19 5 Z" fill="#46b85c" stroke="#1e5e2b" strokeWidth="1.6" />
          <path d="M19 7 L19 32 M19 14 L26 11 M19 20 L12 17 M19 25 L26 22" stroke="#a6f29e" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

function GlassesIcon({ style, locked }: { style: GlassesStyleId; locked?: boolean }) {
  if (style === 'none') {
    return (
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-[#97b8a4] text-[#6a8e78]">
        <Ban className="h-4 w-4" />
      </span>
    );
  }
  return (
    <svg
      viewBox="0 0 46 28"
      className={`h-8 w-12 ${locked ? 'brightness-0 opacity-25' : ''}`}
      aria-hidden="true"
    >
      {style === 'round_specs' && (
        <>
          <circle cx="13" cy="14" r="8" fill="#d9f3ff" fillOpacity="0.6" stroke="#c78a28" strokeWidth="2.2" />
          <circle cx="33" cy="14" r="8" fill="#d9f3ff" fillOpacity="0.6" stroke="#c78a28" strokeWidth="2.2" />
          <path d="M21 14 Q23 11 25 14" fill="none" stroke="#c78a28" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="10" y1="11" x2="14" y2="11" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="30" y1="11" x2="34" y2="11" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
      {style === 'star_shades' && (
        <>
          <polygon
            points="13,4 15.8,10.2 22.4,10.8 17.3,15 18.8,21.5 13,18 7.2,21.5 8.7,15 3.6,10.8 10.2,10.2"
            fill="#5f3dc4"
            stroke="#f5c842"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <polygon
            points="33,4 35.8,10.2 42.4,10.8 37.3,15 38.8,21.5 33,18 27.2,21.5 28.7,15 23.6,10.8 30.2,10.2"
            fill="#5f3dc4"
            stroke="#f5c842"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <line x1="20" y1="13" x2="26" y2="13" stroke="#f5c842" strokeWidth="2.2" />
        </>
      )}
      {style === 'heart_glasses' && (
        <>
          <path
            d="M13 22 C6 17 4 12 7 8.5 C9.2 6 12.2 7.2 13 9.5 C13.8 7.2 16.8 6 19 8.5 C22 12 20 17 13 22 Z"
            fill="#ff87b2"
            fillOpacity="0.82"
            stroke="#c72863"
            strokeWidth="1.7"
          />
          <path
            d="M33 22 C26 17 24 12 27 8.5 C29.2 6 32.2 7.2 33 9.5 C33.8 7.2 36.8 6 39 8.5 C42 12 40 17 33 22 Z"
            fill="#ff87b2"
            fillOpacity="0.82"
            stroke="#c72863"
            strokeWidth="1.7"
          />
          <path d="M20 12 Q23 10 26 12" fill="none" stroke="#c72863" strokeWidth="2" />
        </>
      )}
    </svg>
  );
}

function ScarfIcon({
  id,
  hex,
  stripe,
  locked,
}: {
  id: ScarfColorId;
  hex: string;
  stripe: string;
  locked?: boolean;
}) {
  if (id === 'none') {
    return (
      <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-[#97b8a4] text-[#6a8e78]">
        <Ban className="h-3.5 w-3.5" />
      </span>
    );
  }
  return (
    <svg
      viewBox="0 0 42 36"
      className={`h-8 w-10 ${locked ? 'brightness-0 opacity-25' : ''}`}
      aria-hidden="true"
    >
      <path d="M24 18 L32 32 L23 33 L18 19 Z" fill={hex} stroke="#1d3526" strokeWidth="1.3" strokeLinejoin="round" />
      {id === 'knit_stripe' ? (
        <>
          <line x1="20" y1="22" x2="27" y2="21" stroke="#ffd24a" strokeWidth="2.4" />
          <line x1="22" y1="26" x2="29" y2="25" stroke="#56c2d6" strokeWidth="2.4" />
          <line x1="23" y1="30" x2="30" y2="29" stroke="#62cc75" strokeWidth="2.4" />
        </>
      ) : id === 'polka_dot' ? (
        <>
          <circle cx="24" cy="24" r="1.8" fill="#fff5f8" />
          <circle cx="27" cy="29" r="1.8" fill="#fff5f8" />
        </>
      ) : (
        <line x1="22" y1="27" x2="29" y2="26" stroke={stripe} strokeWidth="2.6" strokeLinecap="round" />
      )}
      <ellipse cx="20" cy="14" rx="13" ry="6.2" fill={hex} stroke="#1d3526" strokeWidth="1.4" />
      {id === 'knit_stripe' ? (
        <>
          <path d="M10 13 Q20 17 30 13" fill="none" stroke="#ffd24a" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M11 16 Q20 20 29 16" fill="none" stroke="#56c2d6" strokeWidth="2.2" strokeLinecap="round" />
        </>
      ) : id === 'polka_dot' ? (
        <>
          <circle cx="13" cy="14" r="1.7" fill="#fff5f8" />
          <circle cx="20" cy="15.5" r="1.7" fill="#fff5f8" />
          <circle cx="27" cy="14" r="1.7" fill="#fff5f8" />
        </>
      ) : (
        <path d="M10 15 Q20 19 30 15" fill="none" stroke={stripe} strokeWidth="2.4" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function BunnyPortraitSvg({
  appearance,
  className = 'h-22 w-22',
}: {
  appearance: BunnyAppearance;
  className?: string;
}) {
  const fur = FUR_PALETTES[appearance.furColor] ?? FUR_PALETTES.cream;
  const eye = EYE_COLORS[appearance.eyeColor ?? 'espresso'] ?? EYE_COLORS.espresso;
  const scarf = SCARF_PALETTES[appearance.scarfColor] ?? SCARF_PALETTES.none;
  const hat = appearance.hatStyle ?? 'none';
  const earAcc = appearance.earAccessory ?? 'none';
  const pack = appearance.packStyle ?? 'explorer';
  const glasses = appearance.glasses ?? 'none';
  const ear = appearance.earStyle;

  return (
    <svg viewBox="0 0 110 110" className={className} aria-label="Bunny preview">
      {/* Backpack / Satchel Peek behind shoulders */}
      {pack !== 'none' && (
        <g transform="translate(65, 58)">
          {pack === 'leaf_backpack' ? (
            <>
              <path d="M11 -2 C22 2 24 16 11 26 C-1 16 0 2 11 -2 Z" fill="#46b85c" stroke="#1d3526" strokeWidth="2" />
              <line x1="11" y1="2" x2="11" y2="23" stroke="#a6f29e" strokeWidth="1.6" />
            </>
          ) : pack === 'picnic_basket' ? (
            <>
              <path d="M4 1 C4 -6 16 -6 16 1" fill="none" stroke="#996432" strokeWidth="2.2" />
              <rect x="0" y="1" width="21" height="22" rx="5" fill="#d9a157" stroke="#5e3a16" strokeWidth="2" />
              <rect x="1" y="1" width="19" height="5" rx="2" fill="#e04f5f" />
              <line x1="1" y1="11" x2="20" y2="11" stroke="#996432" strokeWidth="1.4" />
              <line x1="10" y1="6" x2="10" y2="22" stroke="#996432" strokeWidth="1.4" />
            </>
          ) : (
            <>
              <rect
                x="0"
                y="0"
                width="20"
                height="24"
                rx="6"
                fill={pack === 'mushroom' ? '#d9483b' : pack === 'honey' ? '#e59d2c' : '#7d8858'}
                stroke="#1d3526"
                strokeWidth="2"
              />
              {pack === 'mushroom' && <circle cx="11" cy="7" r="3" fill="#fff" />}
              {pack === 'explorer' && (
                <rect x="1" y="-5" width="18" height="7" rx="3.5" fill="#d9cdb3" stroke="#1d3526" strokeWidth="1.6" />
              )}
            </>
          )}
        </g>
      )}

      {/* Ears */}
      {ear === 'upright' && (
        <>
          <ellipse cx="42" cy="24" rx="7.5" ry="20" transform="rotate(-5 42 24)" fill={fur.primary} stroke="#1d3526" strokeWidth="2" />
          <ellipse cx="68" cy="24" rx="7.5" ry="20" transform="rotate(5 68 24)" fill={fur.primary} stroke="#1d3526" strokeWidth="2" />
          <ellipse cx="42" cy="25" rx="3.8" ry="13" transform="rotate(-5 42 25)" fill={fur.innerEar} />
          <ellipse cx="68" cy="25" rx="3.8" ry="13" transform="rotate(5 68 25)" fill={fur.innerEar} />
        </>
      )}
      {ear === 'perky' && (
        <>
          <ellipse cx="36" cy="25" rx="7.5" ry="20" transform="rotate(-24 36 25)" fill={fur.primary} stroke="#1d3526" strokeWidth="2" />
          <ellipse cx="74" cy="25" rx="7.5" ry="20" transform="rotate(24 74 25)" fill={fur.primary} stroke="#1d3526" strokeWidth="2" />
          <ellipse cx="36" cy="26" rx="3.8" ry="13" transform="rotate(-24 36 26)" fill={fur.innerEar} />
          <ellipse cx="74" cy="26" rx="3.8" ry="13" transform="rotate(24 74 26)" fill={fur.innerEar} />
        </>
      )}
      {ear === 'relaxed' && (
        <>
          <ellipse cx="42" cy="24" rx="7.5" ry="20" transform="rotate(-8 42 24)" fill={fur.primary} stroke="#1d3526" strokeWidth="2" />
          <ellipse cx="42" cy="25" rx="3.8" ry="13" transform="rotate(-8 42 25)" fill={fur.innerEar} />
          <ellipse cx="78" cy="48" rx="7.5" ry="19" transform="rotate(56 78 48)" fill={fur.primary} stroke="#1d3526" strokeWidth="2" />
          <ellipse cx="77" cy="49" rx="3.5" ry="12" transform="rotate(56 77 49)" fill={fur.innerEar} />
        </>
      )}
      {ear === 'lop' && (
        <>
          <ellipse cx="29" cy="52" rx="7.2" ry="19" transform="rotate(-42 29 52)" fill={fur.primary} stroke="#1d3526" strokeWidth="2" />
          <ellipse cx="81" cy="52" rx="7.2" ry="19" transform="rotate(42 81 52)" fill={fur.primary} stroke="#1d3526" strokeWidth="2" />
          <ellipse cx="30" cy="53" rx="3.2" ry="11" transform="rotate(-42 30 53)" fill={fur.innerEar} />
          <ellipse cx="80" cy="53" rx="3.2" ry="11" transform="rotate(42 80 53)" fill={fur.innerEar} />
        </>
      )}

      {/* Shoulders & Belly */}
      <ellipse cx="55" cy="90" rx="22" ry="16" fill={fur.primary} stroke="#1d3526" strokeWidth="2" />
      <ellipse cx="55" cy="93" rx="13" ry="11" fill={fur.belly} />

      {/* Head */}
      <ellipse cx="55" cy="58" rx="24" ry="20.5" fill={fur.primary} stroke="#1d3526" strokeWidth="2" />
      {/* Cheeks & Muzzle */}
      <ellipse cx="55" cy="65" rx="12" ry="8.5" fill={fur.belly} />
      <ellipse cx="38" cy="62" rx="4.2" ry="2.6" fill="#f49ba4" opacity="0.65" />
      <ellipse cx="72" cy="62" rx="4.2" ry="2.6" fill="#f49ba4" opacity="0.65" />
      {/* Eyes */}
      <ellipse cx="44" cy="54" rx="4.2" ry="5" fill={eye.hex} />
      <ellipse cx="66" cy="54" rx="4.2" ry="5" fill={eye.hex} />
      <circle cx="45.5" cy="52" r="1.6" fill="#ffffff" />
      <circle cx="67.5" cy="52" r="1.6" fill="#ffffff" />
      {/* Pink Nose */}
      <ellipse cx="55" cy="62" rx="3.6" ry="2.4" fill="#f28794" />

      {/* Glasses */}
      {glasses === 'round_specs' && (
        <g>
          <circle cx="44" cy="54" r="7.5" fill="#e6f7ff" fillOpacity="0.38" stroke="#c78a28" strokeWidth="2.1" />
          <circle cx="66" cy="54" r="7.5" fill="#e6f7ff" fillOpacity="0.38" stroke="#c78a28" strokeWidth="2.1" />
          <path d="M51.5 54 Q55 51.5 58.5 54" fill="none" stroke="#c78a28" strokeWidth="2" />
        </g>
      )}
      {glasses === 'star_shades' && (
        <g>
          <polygon
            points="44,45.5 46.5,51 52.5,51.5 47.8,55.2 49.2,61 44,57.8 38.8,61 40.2,55.2 35.5,51.5 41.5,51"
            fill="#5f3dc4"
            stroke="#f5c842"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <polygon
            points="66,45.5 68.5,51 74.5,51.5 69.8,55.2 71.2,61 66,57.8 60.8,61 62.2,55.2 57.5,51.5 63.5,51"
            fill="#5f3dc4"
            stroke="#f5c842"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <line x1="51" y1="53" x2="59" y2="53" stroke="#f5c842" strokeWidth="2.1" />
        </g>
      )}
      {glasses === 'heart_glasses' && (
        <g>
          <path
            d="M44 61.5 C37.5 57 36 52.2 38.6 49.2 C40.5 47 43.2 48.2 44 50.2 C44.8 48.2 47.5 47 49.4 49.2 C52 52.2 50.5 57 44 61.5 Z"
            fill="#ff87b2"
            fillOpacity="0.68"
            stroke="#c72863"
            strokeWidth="1.7"
          />
          <path
            d="M66 61.5 C59.5 57 58 52.2 60.6 49.2 C62.5 47 65.2 48.2 66 50.2 C66.8 48.2 69.5 47 71.4 49.2 C74 52.2 72.5 57 66 61.5 Z"
            fill="#ff87b2"
            fillOpacity="0.68"
            stroke="#c72863"
            strokeWidth="1.7"
          />
          <path d="M51 53 Q55 51 59 53" fill="none" stroke="#c72863" strokeWidth="2" />
        </g>
      )}

      {/* Ear Accessories */}
      {earAcc === 'ribbon_bows' && (
        <>
          <g transform="translate(38, 37) rotate(-18)">
            <ellipse cx="-5" cy="0" rx="5.5" ry="3.6" fill="#e84b7a" stroke="#691731" strokeWidth="1.3" />
            <ellipse cx="5" cy="0" rx="5.5" ry="3.6" fill="#e84b7a" stroke="#691731" strokeWidth="1.3" />
            <circle cx="0" cy="0" r="2.6" fill="#ff94b4" stroke="#691731" strokeWidth="1.1" />
          </g>
          <g transform="translate(72, 37) rotate(18)">
            <ellipse cx="-5" cy="0" rx="5.5" ry="3.6" fill="#e84b7a" stroke="#691731" strokeWidth="1.3" />
            <ellipse cx="5" cy="0" rx="5.5" ry="3.6" fill="#e84b7a" stroke="#691731" strokeWidth="1.3" />
            <circle cx="0" cy="0" r="2.6" fill="#ff94b4" stroke="#691731" strokeWidth="1.1" />
          </g>
        </>
      )}
      {earAcc === 'ear_daisy' && (
        <g transform="translate(73, 40)">
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <ellipse
              key={deg}
              cx="0"
              cy="-6"
              rx="2.8"
              ry="4.8"
              transform={`rotate(${deg})`}
              fill="#ffffff"
              stroke="#7e9e88"
              strokeWidth="1"
            />
          ))}
          <circle cx="0" cy="0" r="3.8" fill="#ffd23f" stroke="#a67208" strokeWidth="1.1" />
        </g>
      )}
      {earAcc === 'earmuffs' && (
        <g>
          <path d="M30 56 C30 33 80 33 80 56" fill="none" stroke="#6f87e8" strokeWidth="3.6" strokeLinecap="round" />
          <circle cx="30" cy="57" r="7.5" fill="#fff7fa" stroke="#5b6ea8" strokeWidth="1.7" />
          <circle cx="80" cy="57" r="7.5" fill="#fff7fa" stroke="#5b6ea8" strokeWidth="1.7" />
          <circle cx="30" cy="57" r="3.6" fill="#f7bdd4" />
          <circle cx="80" cy="57" r="3.6" fill="#f7bdd4" />
        </g>
      )}

      {/* Headwear */}
      {hat === 'straw' && (
        <g transform="translate(55, 38)">
          <ellipse cx="0" cy="3" rx="26" ry="6" fill="#efd081" stroke="#6b4b16" strokeWidth="1.8" />
          <path d="M-13 2 C-13 -11 13 -11 13 2 Z" fill="#efd081" stroke="#6b4b16" strokeWidth="1.8" />
          <path d="M-13 0 Q0 3 13 0" fill="none" stroke="#cf4a64" strokeWidth="3.5" />
        </g>
      )}
      {hat === 'beret' && (
        <g transform="translate(58, 36) rotate(-10)">
          <path d="M-17 4 C-17 -8 17 -8 17 4 C17 9 -17 9 -17 4 Z" fill="#cf4a64" stroke="#5c1626" strokeWidth="1.8" />
          <line x1="0" y1="-5" x2="2" y2="-10" stroke="#5c1626" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      )}
      {hat === 'flower_crown' && (
        <g transform="translate(55, 39)">
          <path d="M-18 3 Q0 -5 18 3" fill="none" stroke="#3fa34d" strokeWidth="4" strokeLinecap="round" />
          <circle cx="-13" cy="1" r="4.5" fill="#ff9ec2" />
          <circle cx="0" cy="-2" r="5" fill="#ffe266" />
          <circle cx="13" cy="1" r="4.5" fill="#ff9ec2" />
        </g>
      )}
      {hat === 'bandana' && (
        <path d="M33 48 Q55 38 77 48 L76 53 Q55 44 34 53 Z" fill="#3c89c9" stroke="#184369" strokeWidth="1.6" />
      )}
      {hat === 'acorn_cap' && (
        <g transform="translate(55, 37)">
          <path d="M-19 5 C-19 -11 19 -11 19 5 Z" fill="#7d5131" stroke="#3e2512" strokeWidth="1.8" />
          <ellipse cx="0" cy="5" rx="20" ry="4" fill="#9a6840" stroke="#3e2512" strokeWidth="1.6" />
          <path d="M0 -8 C0 -14 4 -15 6 -16" fill="none" stroke="#4d311a" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      )}
      {hat === 'wizard' && (
        <g transform="translate(55, 38)">
          <ellipse cx="0" cy="4" rx="24" ry="5.5" fill="#463a94" stroke="#221957" strokeWidth="1.8" />
          <path d="M-14 3 L0 -26 L14 3 Z" fill="#594bb5" stroke="#221957" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M-12 0 Q0 3.5 12 0" fill="none" stroke="#ffd24a" strokeWidth="3.2" />
          <polygon points="0,-16 1.8,-11.5 6.4,-11.2 2.8,-8.2 4,-3.8 0,-6.4 -4,-3.8 -2.8,-8.2 -6.4,-11.2 -1.8,-11.5" fill="#ffe678" />
        </g>
      )}
      {hat === 'mushroom_cap' && (
        <g transform="translate(55, 39)">
          <path d="M-23 3 C-23 -18 23 -18 23 3 Z" fill="#d94436" stroke="#6b1912" strokeWidth="1.8" />
          <ellipse cx="0" cy="3" rx="23" ry="4.5" fill="#f5e6cc" stroke="#6b1912" strokeWidth="1.5" />
          <circle cx="-11" cy="-6" r="3.8" fill="#ffffff" />
          <circle cx="2" cy="-10" r="3.4" fill="#ffffff" />
          <circle cx="13" cy="-4" r="2.8" fill="#ffffff" />
        </g>
      )}

      {/* Scarf */}
      {appearance.scarfColor !== 'none' && (
        <g>
          <path d="M60 77 L68 96 L57 97 L53 78 Z" fill={scarf.hex} stroke="#1d3526" strokeWidth="1.6" />
          {appearance.scarfColor === 'knit_stripe' ? (
            <>
              <line x1="55" y1="84" x2="64" y2="83" stroke="#ffd24a" strokeWidth="2.8" />
              <line x1="57" y1="90" x2="66" y2="89" stroke="#56c2d6" strokeWidth="2.8" />
            </>
          ) : appearance.scarfColor === 'polka_dot' ? (
            <>
              <circle cx="60" cy="85" r="2.2" fill="#fff5f8" />
              <circle cx="62" cy="92" r="2.2" fill="#fff5f8" />
            </>
          ) : (
            <line x1="57" y1="88" x2="65" y2="87" stroke={scarf.stripe} strokeWidth="2.8" />
          )}
          <ellipse cx="55" cy="77" rx="18" ry="6" fill={scarf.hex} stroke="#1d3526" strokeWidth="1.6" />
          {appearance.scarfColor === 'knit_stripe' ? (
            <>
              <path d="M40 76 Q55 80 70 76" fill="none" stroke="#ffd24a" strokeWidth="2.4" />
              <path d="M41 79.5 Q55 83 69 79.5" fill="none" stroke="#56c2d6" strokeWidth="2.2" />
            </>
          ) : appearance.scarfColor === 'polka_dot' ? (
            <>
              <circle cx="44" cy="77.5" r="2" fill="#fff5f8" />
              <circle cx="55" cy="79" r="2" fill="#fff5f8" />
              <circle cx="66" cy="77.5" r="2" fill="#fff5f8" />
            </>
          ) : (
            <path d="M40 78 Q55 82 70 78" fill="none" stroke={scarf.stripe} strokeWidth="2.4" />
          )}
        </g>
      )}
    </svg>
  );
}

function BunnyPortraitPreview({ appearance }: { appearance: BunnyAppearance }) {
  const fur = FUR_PALETTES[appearance.furColor] ?? FUR_PALETTES.cream;
  const scarf = SCARF_PALETTES[appearance.scarfColor] ?? SCARF_PALETTES.none;
  const hat = appearance.hatStyle ?? 'none';
  const earAcc = appearance.earAccessory ?? 'none';
  const pack = appearance.packStyle ?? 'explorer';
  const glasses = appearance.glasses ?? 'none';
  const ear = appearance.earStyle;

  const extraTags = [
    hat !== 'none' ? HAT_OPTIONS.find((h) => h.id === hat)?.label : null,
    earAcc !== 'none' ? EAR_ACCESSORY_OPTIONS.find((e) => e.id === earAcc)?.label : null,
    glasses !== 'none' ? GLASSES_OPTIONS.find((g) => g.id === glasses)?.label : null,
    pack !== 'none' ? PACK_OPTIONS.find((p) => p.id === pack)?.label : null,
    appearance.scarfColor !== 'none' ? scarf.name : null,
  ].filter(Boolean);

  return (
    <div className="flex items-center gap-3.5 rounded-2xl border-2 border-[#f7dce6] bg-gradient-to-r from-[#fff6fa] via-[#fcfef9] to-[#f2fbf5] p-3">
      <div className="relative flex h-22 w-22 shrink-0 items-center justify-center rounded-2xl border border-[#f5c7d7] bg-white shadow-inner sm:h-24 sm:w-24">
        <BunnyPortraitSvg appearance={appearance} className="h-20 w-20 sm:h-22 sm:w-22" />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-extrabold tracking-wide text-[#eb5082] uppercase">
          Explore &amp; Brigade Outfit
        </p>
        <p className="mt-0.5 text-sm font-extrabold text-[#1d3526]">
          {fur.name} · {EAR_OPTIONS.find((e) => e.id === ear)?.label}
        </p>
        <p className="mt-1 text-xs font-medium leading-snug text-[#476855]">
          {extraTags.length > 0 ? extraTags.join(' · ') : 'Natural Cozy Look'}
        </p>
      </div>
    </div>
  );
}

export function CustomizeModal({
  appearance,
  rescuedCount,
  unlockedCostumes,
  onChange,
  onClose,
}: CustomizeModalProps) {
  const [activeTab, setActiveTab] = useState<WardrobeTab>('fur');
  const hatStyle = appearance.hatStyle ?? 'none';
  const earAccessory = appearance.earAccessory ?? 'none';
  const packStyle = appearance.packStyle ?? 'explorer';
  const glassesStyle = appearance.glasses ?? 'none';
  const eyeColor = appearance.eyeColor ?? 'espresso';
  const activeFur = FUR_PALETTES[appearance.furColor] ?? FUR_PALETTES.cream;

  const foundBubblesCount = COSTUME_BUBBLES.filter((b) => unlockedCostumes.includes(b.id)).length;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#183828]/35 p-3 sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 border-[#f7a6c0] bg-[#fcfef9] text-[#1d3526] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#f7dce6] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Sparkles className="h-5 w-5 shrink-0 text-[#ec4880]" />
            <div className="min-w-0">
              <h2 className="font-display truncate text-xl font-bold tracking-tight text-[#1d3526]">
                Bunny Wardrobe
              </h2>
            </div>
            <span className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-full border border-[#f5c2d4] bg-[#fff2f7] px-2.5 py-0.5 text-[11px] font-extrabold text-[#c93469]">
              <Gift className="h-3 w-3" />
              {foundBubblesCount}/{COSTUME_BUBBLES.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#5b7d68] transition-colors hover:bg-[#fff0f5] hover:text-[#1d3526]"
            aria-label="Close wardrobe"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live Preview + Category Tabs */}
        <div className="space-y-3 border-b border-[#edf4ee] bg-[#fafdf9] px-5 pt-4 pb-3">
          <BunnyPortraitPreview appearance={appearance} />

          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
            {TABS.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-xl px-2.5 py-2 text-xs font-extrabold transition-colors ${
                    isSelected
                      ? 'bg-[#ec4880] text-white shadow-sm'
                      : 'border border-[#dceae0] bg-white text-[#3b5e49] hover:bg-[#f1faf4]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'fur' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-xs font-extrabold text-[#476855]">Fur Coat</h3>
                <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-2.5">
                  {(Object.keys(FUR_PALETTES) as FurColorId[]).map((id) => {
                    const pal = FUR_PALETTES[id];
                    const active = appearance.furColor === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChange({ ...appearance, furColor: id })}
                        className={`relative flex flex-col items-center gap-1 rounded-2xl border-2 p-2.5 transition-colors ${
                          active
                            ? 'border-[#ec4880] bg-[#fff2f7]'
                            : 'border-[#e3efe7] bg-white hover:bg-[#f4fbf7]'
                        }`}
                      >
                        {active && (
                          <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#ec4880] text-white">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                        <FurIcon primary={pal.primary} belly={pal.belly} innerEar={pal.innerEar} />
                        <span className="text-center text-[11px] font-bold text-[#1d3526]">
                          {pal.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-extrabold text-[#476855]">Eye Color</h3>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
                  {(Object.keys(EYE_COLORS) as EyeColorId[]).map((id) => {
                    const eye = EYE_COLORS[id];
                    const active = eyeColor === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChange({ ...appearance, eyeColor: id })}
                        className={`relative flex items-center gap-2.5 rounded-2xl border-2 px-3 py-2 transition-colors ${
                          active
                            ? 'border-[#2da0e8] bg-[#eef8ff]'
                            : 'border-[#e3efe7] bg-white hover:bg-[#f4fbf7]'
                        }`}
                      >
                        <EyeIcon hex={eye.hex} />
                        <span className="text-xs font-bold text-[#1d3526]">{eye.name}</span>
                        {active && (
                          <span className="ml-auto flex h-4 w-4 items-center justify-center rounded-full bg-[#2da0e8] text-white">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'scarf' && (
            <div>
              <h3 className="text-xs font-extrabold text-[#476855]">Cozy Scarves</h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(Object.keys(SCARF_PALETTES) as ScarfColorId[]).map((id) => {
                  const scarf = SCARF_PALETTES[id];
                  const active = appearance.scarfColor === id;
                  const babyUnlockAt = id === 'sunbeam' ? 6 : 0;
                  const babyLocked = babyUnlockAt > rescuedCount;
                  const bubbleLocked = isCostumeItemBubbleLocked('scarf', id, unlockedCostumes);
                  const locked = babyLocked || bubbleLocked;
                  const regionHint = bubbleLocked ? getCostumeRegionHint('scarf', id) : null;

                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={locked}
                      onClick={() => onChange({ ...appearance, scarfColor: id })}
                      className={`relative flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 transition-colors ${
                        locked
                          ? 'cursor-not-allowed border-[#e6ece8] bg-[#f4f7f5]'
                          : active
                            ? 'border-[#2da0e8] bg-[#eef8ff]'
                            : 'border-[#e3efe7] bg-white hover:bg-[#f4fbf7]'
                      }`}
                    >
                      {locked ? (
                        <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#7c9485] text-white">
                          <Lock className="h-2.5 w-2.5" />
                        </span>
                      ) : active ? (
                        <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#2da0e8] text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      ) : null}
                      <ScarfIcon id={id} hex={scarf.hex} stripe={scarf.stripe} locked={locked} />
                      <span
                        className={`text-center text-[11px] font-bold ${
                          locked ? 'text-[#6c8274]' : 'text-[#1d3526]'
                        }`}
                      >
                        {bubbleLocked ? 'Mystery Scarf' : scarf.name}
                      </span>
                      {babyLocked && (
                        <span className="text-center text-[10px] font-extrabold text-[#b85a77]">
                          Rescue {babyUnlockAt} Babies
                        </span>
                      )}
                      {regionHint && (
                        <span className="text-center text-[10px] font-bold leading-tight text-[#6a52b8]">
                          {regionHint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'hat' && (
            <div>
              <h3 className="text-xs font-extrabold text-[#476855]">Hats &amp; Crowns</h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {HAT_OPTIONS.map((opt) => {
                  const active = hatStyle === opt.id;
                  const babyLocked = (opt.unlockAtBabies ?? 0) > rescuedCount;
                  const bubbleLocked = isCostumeItemBubbleLocked('hat', opt.id, unlockedCostumes);
                  const locked = babyLocked || bubbleLocked;
                  const regionHint = bubbleLocked ? getCostumeRegionHint('hat', opt.id) : null;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={locked}
                      onClick={() => onChange({ ...appearance, hatStyle: opt.id })}
                      className={`relative flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 transition-colors ${
                        locked
                          ? 'cursor-not-allowed border-[#e6ece8] bg-[#f4f7f5]'
                          : active
                            ? 'border-[#ff8c24] bg-[#fff5eb]'
                            : 'border-[#e3efe7] bg-white hover:bg-[#f4fbf7]'
                      }`}
                    >
                      {locked ? (
                        <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#7c9485] text-white">
                          <Lock className="h-2.5 w-2.5" />
                        </span>
                      ) : active ? (
                        <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#ff8c24] text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      ) : null}
                      <HatIcon style={opt.id} locked={locked} />
                      <span
                        className={`text-center text-[11px] font-bold ${
                          locked ? 'text-[#6c8274]' : 'text-[#1d3526]'
                        }`}
                      >
                        {bubbleLocked ? 'Mystery Hat' : opt.label}
                      </span>
                      {babyLocked && (
                        <span className="text-center text-[10px] font-extrabold text-[#b85a77]">
                          Rescue {opt.unlockAtBabies} Babies
                        </span>
                      )}
                      {regionHint && (
                        <span className="text-center text-[10px] font-bold leading-tight text-[#6a52b8]">
                          {regionHint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'ears' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-xs font-extrabold text-[#476855]">Ear Style</h3>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
                  {EAR_OPTIONS.map((opt) => {
                    const active = appearance.earStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChange({ ...appearance, earStyle: opt.id })}
                        className={`relative flex flex-col items-center gap-1.5 rounded-2xl border-2 p-2.5 text-center transition-colors ${
                          active
                            ? 'border-[#2fb85d] bg-[#edfff2]'
                            : 'border-[#e3efe7] bg-white hover:bg-[#f4fbf7]'
                        }`}
                      >
                        {active && (
                          <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#2fb85d] text-white">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                        <EarIcon style={opt.id} fur={activeFur.primary} inner={activeFur.innerEar} />
                        <div>
                          <p className="text-xs font-extrabold text-[#1d3526]">{opt.label}</p>
                          <p className="text-[10px] text-[#476855]">{opt.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-extrabold text-[#476855]">Ear Accessories</h3>
                <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {EAR_ACCESSORY_OPTIONS.map((opt) => {
                    const active = earAccessory === opt.id;
                    const locked = isCostumeItemBubbleLocked('ear', opt.id, unlockedCostumes);
                    const regionHint = locked ? getCostumeRegionHint('ear', opt.id) : null;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={locked}
                        onClick={() => onChange({ ...appearance, earAccessory: opt.id })}
                        className={`relative flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 transition-colors ${
                          locked
                            ? 'cursor-not-allowed border-[#e6ece8] bg-[#f4f7f5]'
                            : active
                              ? 'border-[#ec4880] bg-[#fff2f7]'
                              : 'border-[#e3efe7] bg-white hover:bg-[#f4fbf7]'
                        }`}
                      >
                        {locked ? (
                          <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#7c9485] text-white">
                            <Lock className="h-2.5 w-2.5" />
                          </span>
                        ) : active ? (
                          <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#ec4880] text-white">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        ) : null}
                        <EarAccessoryIcon style={opt.id} locked={locked} />
                        <span
                          className={`text-center text-[11px] font-bold ${
                            locked ? 'text-[#6c8274]' : 'text-[#1d3526]'
                          }`}
                        >
                          {locked ? 'Mystery Accessory' : opt.label}
                        </span>
                        {regionHint && (
                          <span className="text-center text-[10px] font-bold leading-tight text-[#6a52b8]">
                            {regionHint}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'satchel' && (
            <div>
              <h3 className="text-xs font-extrabold text-[#476855]">Satchels &amp; Packs</h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {PACK_OPTIONS.map((opt) => {
                  const active = packStyle === opt.id;
                  const locked = isCostumeItemBubbleLocked('pack', opt.id, unlockedCostumes);
                  const regionHint = locked ? getCostumeRegionHint('pack', opt.id) : null;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={locked}
                      onClick={() => onChange({ ...appearance, packStyle: opt.id })}
                      className={`relative flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 transition-colors ${
                        locked
                          ? 'cursor-not-allowed border-[#e6ece8] bg-[#f4f7f5]'
                          : active
                            ? 'border-[#7c4dff] bg-[#f4f0ff]'
                            : 'border-[#e3efe7] bg-white hover:bg-[#f4fbf7]'
                      }`}
                    >
                      {locked ? (
                        <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#7c9485] text-white">
                          <Lock className="h-2.5 w-2.5" />
                        </span>
                      ) : active ? (
                        <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#7c4dff] text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      ) : null}
                      <PackIcon style={opt.id} locked={locked} />
                      <span
                        className={`text-center text-xs font-bold leading-tight ${
                          locked ? 'text-[#6c8274]' : 'text-[#1d3526]'
                        }`}
                      >
                        {locked ? 'Mystery Satchel' : opt.label}
                      </span>
                      {regionHint && (
                        <span className="text-center text-[10px] font-bold leading-tight text-[#6a52b8]">
                          {regionHint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'glasses' && (
            <div>
              <h3 className="text-xs font-extrabold text-[#476855]">Eyewear &amp; Shades</h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {GLASSES_OPTIONS.map((opt) => {
                  const active = glassesStyle === opt.id;
                  const locked = isCostumeItemBubbleLocked('glasses', opt.id, unlockedCostumes);
                  const regionHint = locked ? getCostumeRegionHint('glasses', opt.id) : null;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={locked}
                      onClick={() => onChange({ ...appearance, glasses: opt.id })}
                      className={`relative flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 transition-colors ${
                        locked
                          ? 'cursor-not-allowed border-[#e6ece8] bg-[#f4f7f5]'
                          : active
                            ? 'border-[#2da0e8] bg-[#eef8ff]'
                            : 'border-[#e3efe7] bg-white hover:bg-[#f4fbf7]'
                      }`}
                    >
                      {locked ? (
                        <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#7c9485] text-white">
                          <Lock className="h-2.5 w-2.5" />
                        </span>
                      ) : active ? (
                        <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#2da0e8] text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      ) : null}
                      <GlassesIcon style={opt.id} locked={locked} />
                      <span
                        className={`text-center text-[11px] font-bold ${
                          locked ? 'text-[#6c8274]' : 'text-[#1d3526]'
                        }`}
                      >
                        {locked ? 'Mystery Glasses' : opt.label}
                      </span>
                      {regionHint && (
                        <span className="text-center text-[10px] font-bold leading-tight text-[#6a52b8]">
                          {regionHint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#f7dce6] px-5 py-3.5">
          <p className="text-[11px] font-semibold text-[#5b7d68]">
            Pop glowing prize bubbles around the valley to unlock silhouettes!
          </p>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-2xl bg-[#ec4880] px-5 py-2.5 text-xs font-extrabold text-white shadow-md transition-colors hover:bg-[#d9366e]"
          >
            Back to Countryside
          </button>
        </div>
      </div>
    </div>
  );
}
