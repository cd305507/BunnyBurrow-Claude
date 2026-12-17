import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import { CarrotIcon, GoldenCarrotIcon } from './CollectibleIcons';
import type { SaveData } from '../game/types';
import {
  ALWAYS_STOCKED,
  ALWAYS_STOCKED_FINISHES,
  DEAL_DISCOUNT,
  FLOORING_BY_ID,
  FURNITURE,
  FURNITURE_BY_ID,
  FURNITURE_SETS,
  SHOP_CATEGORIES,
  WALLPAPER_BY_ID,
  categoryOf,
  cloneBurrow,
  dayNumber,
  dealPrice,
  grantItem,
  normalizeBurrow,
  shopStockFor,
  type BurrowSave,
  type ShopCategory,
} from '../game/burrow/burrowData';
import { finishSwatch, furnitureThumbnail } from '../game/burrow/furnitureModels';

interface Props {
  getSave: () => SaveData;
  commitBurrow: (next: BurrowSave, cost?: { carrots?: number; golden?: number; xp?: number }) => boolean;
  onClose: () => void;
}

const MAPLE_LINES = [
  "Welcome to Burrow & Bough! Everything's hand-made, prickles and all.",
  'Fresh deals every morning, dear. Today’s Special won’t last!',
  'Furnish a whole set and the Home Society will swoon, mark my quills.',
  'Golden carrots? Ooh, then you’ll want a peek at the crystal pieces.',
];

function untilMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const ms = next.getTime() - now.getTime();
  return `${Math.floor(ms / 3600000)}h ${Math.floor((ms % 3600000) / 60000)}m`;
}

type Tab = 'deals' | 'featured' | ShopCategory | 'walls' | 'floors' | 'owned';
type Offer = { kind: 'furniture' | 'finish'; id: string; price: number; was?: number; currency: 'carrot' | 'golden'; limited?: 'deal' | 'special' };

export function FurnitureShopModal({ getSave, commitBurrow, onClose }: Props) {
  const day = useMemo(() => dayNumber(), []);
  const stock = useMemo(() => shopStockFor(day), [day]);
  const [save, setSave] = useState(() => getSave());
  const burrow = useMemo(() => normalizeBurrow(save.burrow), [save]);
  const [tab, setTab] = useState<Tab>('deals');
  const [flash, setFlash] = useState<string | null>(null);
  const [clock, setClock] = useState(untilMidnight());
  const listRef = useRef<HTMLDivElement | null>(null);
  const line = MAPLE_LINES[day % MAPLE_LINES.length];
  // Village Clock Tower perk: 10% off everything here
  const towerOff = (save.builtProjects as string[]).includes('clock_tower') ? 0.9 : 1;
  const withPerk = (p: number, cur: 'carrot' | 'golden') => (cur === 'golden' || towerOff === 1 ? p : Math.max(5, Math.round((p * towerOff) / 5) * 5));

  useEffect(() => {
    const t = setInterval(() => setClock(untilMidnight()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 2200);
    return () => clearTimeout(t);
  }, [flash]);
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  const boughtToday = burrow.purchasesToday.day === day ? burrow.purchasesToday.ids : [];
  const furnitureOffer = (id: string, limited?: Offer['limited']): Offer => {
    const f = FURNITURE_BY_ID[id];
    if (limited === 'deal') return { kind: 'furniture', id, price: withPerk(dealPrice(f.price, f.currency), f.currency), was: f.price, currency: f.currency, limited };
    if (limited === 'special') return { kind: 'furniture', id, price: withPerk(stock.special.price, stock.special.currency), was: stock.special.currency === 'carrot' ? f.price : undefined, currency: stock.special.currency, limited };
    return { kind: 'furniture', id, price: withPerk(f.price, f.currency), currency: f.currency };
  };
  const finishOffer = (id: string): Offer => {
    const f = WALLPAPER_BY_ID[id] ?? FLOORING_BY_ID[id];
    return { kind: 'finish', id, price: withPerk(f.price, f.currency), currency: f.currency };
  };

  const nameOf = (o: Offer) => (o.kind === 'furniture' ? FURNITURE_BY_ID[o.id].name : (WALLPAPER_BY_ID[o.id] ?? FLOORING_BY_ID[o.id]).name);
  const limitKey = (o: Offer) => `${o.limited ? o.limited + ':' : ''}${o.id}`;
  const isSold = (o: Offer) => (!!o.limited && boughtToday.includes(limitKey(o))) || (o.kind === 'finish' && burrow.finishes.includes(o.id));

  const buy = (o: Offer) => {
    const wallet = o.currency === 'golden' ? save.goldenCarrots : save.carrots;
    if (wallet < o.price) {
      setFlash(o.currency === 'golden' ? 'Not enough golden carrots yet!' : 'Not enough carrots yet!');
      return;
    }
    const b = cloneBurrow(burrow);
    grantItem(b, o.id);
    if (o.limited) {
      if (b.purchasesToday.day !== day) b.purchasesToday = { day, ids: [] };
      b.purchasesToday.ids.push(limitKey(o));
    }
    const ok = commitBurrow(b, o.currency === 'golden' ? { golden: o.price, xp: 3 } : { carrots: o.price, xp: 3 });
    if (ok) {
      setSave(getSave());
      setFlash(`${nameOf(o)} sent to your burrow storage!`);
    }
  };

  const owned = (id: string) => (burrow.inventory[id] ?? 0) + Object.values(burrow.rooms).reduce((n, r) => n + (r?.items.filter((i) => i.itemId === id).length ?? 0), 0);

  const card = (o: Offer) => {
    const sold = isSold(o);
    const def = o.kind === 'furniture' ? FURNITURE_BY_ID[o.id] : undefined;
    const have = def ? owned(o.id) : 0;
    return (
      <div key={limitKey(o)} className={`flex flex-col rounded-2xl border-2 bg-white p-2 ${o.limited === 'special' ? 'border-[#e6b04a] bg-[#fffbea]' : o.limited === 'deal' ? 'border-[#f2c6a8]' : 'border-[#efdfc4]'}`}>
        <div className="relative flex justify-center">
          <img src={o.kind === 'furniture' ? furnitureThumbnail(o.id) : finishSwatch(o.id)} alt="" className={`h-20 w-20 sm:h-24 sm:w-24 ${o.kind === 'finish' ? 'rounded-xl' : ''} ${sold ? 'opacity-40' : ''}`} draggable={false} />
          {o.limited === 'special' && <span className="absolute left-0 top-0 rounded-full bg-[#e6b04a] px-2 py-0.5 text-[10px] font-black text-white">SPECIAL</span>}
          {o.limited === 'deal' && <span className="absolute left-0 top-0 rounded-full bg-[#e4574a] px-2 py-0.5 text-[10px] font-black text-white">−{Math.round(DEAL_DISCOUNT * 100)}%</span>}
          {def && <span className="absolute right-0 top-0 max-w-[62%] truncate rounded-full px-2 py-0.5 text-[10px] font-black text-white" style={{ background: FURNITURE_SETS[def.set].color }}>{FURNITURE_SETS[def.set].name}</span>}
        </div>
        <div className="mt-1 line-clamp-1 text-sm font-black text-[#4a2c14]">{nameOf(o)}</div>
        <div className="line-clamp-1 text-[11px] font-semibold text-[#8a6444]">
          {def ? `${def.w}×${def.d}${def.interact ? ` · ${{ sit: 'sit', sleep: 'sleep', lamp: 'light', music: 'music', bath: 'bubbles' }[def.interact]}` : ''}${def.small ? ' · on tables' : ''}` : o.id.startsWith('wall') ? 'Wallpaper · use anywhere' : 'Flooring · use anywhere'}
          {have > 0 && ` · own ${have}`}
        </div>
        <button disabled={sold} onClick={() => buy(o)} className="mt-2 flex items-center justify-center gap-1 rounded-xl bg-[#d9895b] py-1.5 text-sm font-black text-white shadow active:scale-95 disabled:bg-[#cbbca6]">
          {sold ? (
            <>
              <Check className="h-4 w-4" /> {o.kind === 'finish' ? 'Owned' : 'Sold out today'}
            </>
          ) : (
            <>
              {o.currency === 'golden' ? <GoldenCarrotIcon className="h-4 w-4" /> : <CarrotIcon className="h-4 w-4" />} {o.price}
              {o.was !== undefined && o.was > o.price && <span className="ml-1 text-xs font-bold line-through opacity-70">{o.was}</span>}
            </>
          )}
        </button>
      </div>
    );
  };

  // ---------------------------------------------------------------- tab contents
  const all = ALWAYS_STOCKED();
  const finishes = ALWAYS_STOCKED_FINISHES();
  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'deals', label: '🏷️ Today’s Deals' },
    { id: 'featured', label: `⭐ ${FURNITURE_SETS[stock.featured.set].name} Set` },
    ...SHOP_CATEGORIES.map((c) => ({ id: c.id as Tab, label: `${c.icon} ${c.name}`, count: all.filter((f) => categoryOf(f) === c.id).length })),
    { id: 'walls', label: '🖼️ Wallpaper', count: finishes.filter((f) => f.id.startsWith('wall')).length },
    { id: 'floors', label: '🪵 Flooring', count: finishes.filter((f) => f.id.startsWith('floor')).length },
    { id: 'owned', label: '📖 Reorder' },
  ];

  let offers: Offer[] = [];
  let note = '';
  if (tab === 'deals') {
    offers = [furnitureOffer(stock.special.id, 'special'), ...stock.furniture.map((id) => furnitureOffer(id, 'deal'))];
    note = `${Math.round(DEAL_DISCOUNT * 100)}% off, one of each per day. New deals in ${clock}.`;
  } else if (tab === 'featured') {
    offers = stock.featured.items.map((id) => furnitureOffer(id));
    note = 'This week’s featured theme. Changes every Monday.';
  } else if (tab === 'walls' || tab === 'floors') {
    offers = finishes.filter((f) => f.id.startsWith(tab === 'walls' ? 'wall' : 'floor')).map((f) => finishOffer(f.id));
    note = 'Buy once, use in every room.';
  } else if (tab === 'owned') {
    offers = FURNITURE.filter((f) => burrow.catalog.includes(f.id)).map((f) => furnitureOffer(f.id));
    note = 'Everything you’ve ever owned, including gifts and rewards. Order another any time.';
  } else {
    offers = all.filter((f) => categoryOf(f) === tab).sort((a, b) => a.price - b.price).map((f) => furnitureOffer(f.id));
    note = 'Always in stock. Buy as many as you like.';
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2a1a10]/70 p-2 sm:p-3" data-testid="furniture-shop">
      <div className="flex h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border-2 border-[#e7d2b0] bg-[#fffaf0] text-[#4a2c14] shadow-2xl sm:h-[90vh]">
        <div className="flex items-center justify-between gap-2 border-b border-[#efdfc4] bg-[#fbefdc] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <MaplePortrait />
            <div className="min-w-0">
              <h2 className="truncate text-lg font-black">Burrow &amp; Bough</h2>
              <p className="line-clamp-2 text-xs font-semibold text-[#8a6444]">Maple: “{line}”</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 text-sm font-black">
            <span className="hidden items-center gap-1 rounded-full bg-white px-2.5 py-1 sm:flex"><CarrotIcon className="h-4 w-4" /> {save.carrots}</span>
            <span className="hidden items-center gap-1 rounded-full bg-white px-2.5 py-1 sm:flex"><GoldenCarrotIcon className="h-4 w-4" /> {save.goldenCarrots}</span>
            <button className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e7d2b0] bg-white" onClick={onClose} aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2 border-b border-[#efdfc4] px-3 py-1.5 text-xs font-black sm:hidden">
          <span className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1"><CarrotIcon className="h-4 w-4" /> {save.carrots}</span>
          <span className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1"><GoldenCarrotIcon className="h-4 w-4" /> {save.goldenCarrots}</span>
        </div>
        {/* category toggle */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-[#efdfc4] px-3 py-2" style={{ scrollbarWidth: 'thin' }} role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-extrabold transition sm:text-sm ${tab === t.id ? 'bg-[#d9895b] text-white shadow' : 'bg-white text-[#7a4e2c] hover:bg-[#f6e7cf]'}`}
            >
              {t.label}
              {t.count !== undefined && <span className={`ml-1 ${tab === t.id ? 'text-white/80' : 'text-[#b0906a]'}`}>{t.count}</span>}
            </button>
          ))}
        </div>
        <div ref={listRef} className="flex-1 overflow-y-auto p-3 sm:p-4">
          <div className="mb-3 flex items-center gap-1.5 rounded-2xl bg-[#fbefdc] px-3 py-2 text-xs font-bold text-[#7a4e2c]">
            <Sparkles className="h-4 w-4 shrink-0 text-[#e6b04a]" /> {note}
            {towerOff < 1 && <span className="ml-auto shrink-0 rounded-full bg-[#5fb06a] px-2 py-0.5 text-[10px] text-white">Clock Tower −10%</span>}
          </div>
          {offers.length ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">{offers.map(card)}</div>
          ) : (
            <p className="text-sm font-semibold text-[#8a6444]">Nothing here yet.</p>
          )}
          <p className="mt-3 text-xs font-semibold text-[#8a6444]">Purchases go straight to your burrow storage. Open Decorate at home to place them.</p>
        </div>
        {flash && <div className="border-t border-[#efdfc4] bg-[#eefaf0] px-4 py-2 text-center text-sm font-black text-[#2f7a45]">{flash}</div>}
      </div>
    </div>
  );
}

function MaplePortrait() {
  return (
    <svg viewBox="0 0 64 64" className="h-12 w-12 shrink-0" aria-hidden>
      {Array.from({ length: 11 }).map((_, i) => {
        const a = Math.PI * (0.95 + (i / 10) * 1.1);
        return <path key={i} d={`M32 30 L${32 + Math.cos(a) * 30} ${30 + Math.sin(a) * 26} L${32 + Math.cos(a + 0.18) * 20} ${30 + Math.sin(a + 0.18) * 18} Z`} fill="#7a5232" />;
      })}
      <ellipse cx="32" cy="38" rx="18" ry="17" fill="#f1d9b8" />
      <circle cx="25" cy="34" r="2.6" fill="#1a1010" />
      <circle cx="39" cy="34" r="2.6" fill="#1a1010" />
      <ellipse cx="32" cy="43" rx="4" ry="3" fill="#2a1a12" />
      <ellipse cx="21" cy="41" rx="3.5" ry="2" fill="#f2a0b0" />
      <ellipse cx="43" cy="41" rx="3.5" ry="2" fill="#f2a0b0" />
      <path d="M18 52 Q32 62 46 52 L46 64 L18 64 Z" fill="#8cc6e3" />
    </svg>
  );
}
