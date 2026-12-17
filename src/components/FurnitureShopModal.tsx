import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, ShoppingBag, Sparkles, X } from 'lucide-react';
import { CarrotIcon, GoldenCarrotIcon } from './CollectibleIcons';
import type { SaveData } from '../game/types';
import {
  FLOORING_BY_ID,
  FURNITURE,
  FURNITURE_BY_ID,
  FURNITURE_SETS,
  WALLPAPER_BY_ID,
  cloneBurrow,
  dayNumber,
  grantItem,
  normalizeBurrow,
  shopStockFor,
  type BurrowSave,
  type FurnitureSetId,
} from '../game/burrow/burrowData';
import { finishSwatch, furnitureThumbnail } from '../game/burrow/furnitureModels';

interface Props {
  getSave: () => SaveData;
  commitBurrow: (next: BurrowSave, cost?: { carrots?: number; golden?: number; xp?: number }) => boolean;
  onClose: () => void;
}

const MAPLE_LINES = [
  "Welcome to Burrow & Bough! Everything's hand-made, prickles and all.",
  'Fresh stock every morning, dear. Today’s Special won’t last!',
  "Furnish a whole set and the Home Society will swoon, mark my quills.",
  'Golden carrots? Ooh, then you’ll want a peek at the crystal pieces.',
];

function untilMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const ms = next.getTime() - now.getTime();
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return `${h}h ${m}m`;
}

type Offer = { kind: 'furniture' | 'finish'; id: string; price: number; currency: 'carrot' | 'golden'; special?: boolean };

export function FurnitureShopModal({ getSave, commitBurrow, onClose }: Props) {
  const day = useMemo(() => dayNumber(), []);
  const stock = useMemo(() => shopStockFor(day), [day]);
  const [save, setSave] = useState(() => getSave());
  const burrow = useMemo(() => normalizeBurrow(save.burrow), [save]);
  const [tab, setTab] = useState<'today' | 'catalog'>('today');
  const [setFilter, setSetFilter] = useState<FurnitureSetId | 'all'>('all');
  const [flash, setFlash] = useState<string | null>(null);
  const [clock, setClock] = useState(untilMidnight());
  const line = MAPLE_LINES[day % MAPLE_LINES.length];
  useEffect(() => {
    const t = setInterval(() => setClock(untilMidnight()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 2200);
    return () => clearTimeout(t);
  }, [flash]);

  const boughtToday = burrow.purchasesToday.day === day ? burrow.purchasesToday.ids : [];

  const offers: Offer[] = [
    ...stock.furniture.map((id) => ({ kind: 'furniture' as const, id, price: FURNITURE_BY_ID[id].price, currency: FURNITURE_BY_ID[id].currency })),
    ...stock.wallpapers.map((id) => ({ kind: 'finish' as const, id, price: WALLPAPER_BY_ID[id].price, currency: 'carrot' as const })),
    ...stock.floorings.map((id) => ({ kind: 'finish' as const, id, price: FLOORING_BY_ID[id].price, currency: 'carrot' as const })),
  ];
  const featuredOffers: Offer[] = stock.featured.items.map((id) => ({ kind: 'furniture', id, price: FURNITURE_BY_ID[id].price, currency: FURNITURE_BY_ID[id].currency }));
  const nextMonday = (() => { const n = new Date(); const d = (8 - n.getDay()) % 7 || 7; return d === 1 ? 'tomorrow' : `in ${d} days`; })();
  const special: Offer = { kind: 'furniture', id: stock.special.id, price: stock.special.price, currency: stock.special.currency, special: true };

  const buy = (o: Offer, fromCatalog = false) => {
    const wallet = o.currency === 'golden' ? save.goldenCarrots : save.carrots;
    if (wallet < o.price) {
      setFlash(o.currency === 'golden' ? 'Not enough golden carrots yet!' : 'Not enough carrots yet!');
      return;
    }
    const b = cloneBurrow(burrow);
    grantItem(b, o.id);
    if (!fromCatalog) {
      if (b.purchasesToday.day !== day) b.purchasesToday = { day, ids: [] };
      b.purchasesToday.ids.push((o.special ? 'special:' : '') + o.id);
    }
    const ok = commitBurrow(b, o.currency === 'golden' ? { golden: o.price, xp: 5 } : { carrots: o.price, xp: 5 });
    if (ok) {
      setSave(getSave());
      setFlash(`${nameOf(o)} sent to your burrow storage!`);
    }
  };
  const nameOf = (o: Offer) => (o.kind === 'furniture' ? FURNITURE_BY_ID[o.id].name : (WALLPAPER_BY_ID[o.id] ?? FLOORING_BY_ID[o.id]).name);
  const isSold = (o: Offer) => boughtToday.includes((o.special ? 'special:' : '') + o.id) || (o.kind === 'finish' && burrow.finishes.includes(o.id));

  const card = (o: Offer, fromCatalog = false) => {
    const sold = !fromCatalog && isSold(o);
    const owned = o.kind === 'furniture' ? (burrow.inventory[o.id] ?? 0) + Object.values(burrow.rooms).reduce((n, r) => n + (r?.items.filter((i) => i.itemId === o.id).length ?? 0), 0) : 0;
    const def = o.kind === 'furniture' ? FURNITURE_BY_ID[o.id] : undefined;
    return (
      <div key={(o.special ? 's' : '') + o.id} className={`flex flex-col rounded-2xl border-2 bg-white p-2 ${o.special ? 'border-[#e6b04a] bg-[#fffbea]' : 'border-[#efdfc4]'}`}>
        <div className="relative flex justify-center">
          <img src={o.kind === 'furniture' ? furnitureThumbnail(o.id) : finishSwatch(o.id)} alt="" className={`h-24 w-24 ${o.kind === 'finish' ? 'rounded-xl' : ''} ${sold ? 'opacity-40' : ''}`} draggable={false} />
          {o.special && <span className="absolute left-0 top-0 rounded-full bg-[#e6b04a] px-2 py-0.5 text-[10px] font-black text-white">SPECIAL</span>}
          {def && <span className="absolute right-0 top-0 rounded-full px-2 py-0.5 text-[10px] font-black text-white" style={{ background: FURNITURE_SETS[def.set].color }}>{FURNITURE_SETS[def.set].name}</span>}
        </div>
        <div className="mt-1 line-clamp-1 text-sm font-black text-[#4a2c14]">{nameOf(o)}</div>
        <div className="text-[11px] font-semibold text-[#8a6444]">
          {def ? `${def.w}×${def.d}${def.interact ? ` · ${{ sit: 'sit', sleep: 'sleep', lamp: 'light', music: 'music', bath: 'bubbles' }[def.interact]}` : ''}${def.small ? ' · fits on tables' : ''}${def.rug ? ' · rug' : ''}` : o.id.startsWith('wall') ? 'Wallpaper · unlimited use' : 'Flooring · unlimited use'}
          {owned > 0 && ` · own ${owned}`}
        </div>
        <button
          disabled={sold}
          onClick={() => buy(o, fromCatalog)}
          className="mt-2 flex items-center justify-center gap-1 rounded-xl bg-[#d9895b] py-1.5 text-sm font-black text-white shadow disabled:bg-[#cbbca6]"
        >
          {sold ? (
            <>
              <Check className="h-4 w-4" /> {o.kind === 'finish' && burrow.finishes.includes(o.id) ? 'Owned' : 'Sold out today'}
            </>
          ) : (
            <>
              {o.currency === 'golden' ? <GoldenCarrotIcon className="h-4 w-4" /> : <CarrotIcon className="h-4 w-4" />} {o.price}
            </>
          )}
        </button>
      </div>
    );
  };

  const catalog = FURNITURE.filter((f) => burrow.catalog.includes(f.id) && (setFilter === 'all' || f.set === setFilter));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2a1a10]/70 p-3" data-testid="furniture-shop">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border-2 border-[#e7d2b0] bg-[#fffaf0] text-[#4a2c14] shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-[#efdfc4] bg-[#fbefdc] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <MaplePortrait />
            <div className="min-w-0">
              <h2 className="truncate text-lg font-black">Burrow &amp; Bough</h2>
              <p className="line-clamp-2 text-xs font-semibold text-[#8a6444]">Maple: “{line}”</p>
            </div>
          </div>
          <button className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e7d2b0] bg-white" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-[#efdfc4] px-4 py-2">
          <button onClick={() => setTab('today')} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-extrabold ${tab === 'today' ? 'bg-[#d9895b] text-white' : 'text-[#7a4e2c] hover:bg-[#f6e7cf]'}`}>
            <ShoppingBag className="h-4 w-4" /> Today’s stock
          </button>
          <button onClick={() => setTab('catalog')} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-extrabold ${tab === 'catalog' ? 'bg-[#d9895b] text-white' : 'text-[#7a4e2c] hover:bg-[#f6e7cf]'}`}>
            <BookOpen className="h-4 w-4" /> Catalog ({burrow.catalog.filter((c) => FURNITURE_BY_ID[c]).length})
          </button>
          <div className="ml-auto flex items-center gap-2 text-sm font-black">
            <span className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1"><CarrotIcon className="h-4 w-4" /> {save.carrots}</span>
            <span className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1"><GoldenCarrotIcon className="h-4 w-4" /> {save.goldenCarrots}</span>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'today' ? (
            <>
              <div className="mb-3 flex items-center justify-between rounded-2xl bg-[#fbefdc] px-3 py-2 text-xs font-bold text-[#7a4e2c]">
                <span className="flex items-center gap-1"><Sparkles className="h-4 w-4 text-[#e6b04a]" /> Special of the Day</span>
                <span>New stock in {clock}</span>
              </div>
              <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">{card(special)}</div>
              <div className="mb-2 text-xs font-black uppercase tracking-wide text-[#b0703a]">Today’s picks</div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{offers.map((o) => card(o))}</div>
              <div className="mb-2 mt-5 flex flex-wrap items-baseline justify-between gap-1">
                <div className="text-xs font-black uppercase tracking-wide" style={{ color: FURNITURE_SETS[stock.featured.set].color }}>
                  Featured Set of the Week · {FURNITURE_SETS[stock.featured.set].name}
                </div>
                <div className="text-[11px] font-bold text-[#8a6444]">Whole set in stock · changes {nextMonday}</div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{featuredOffers.map((o) => card(o))}</div>
              <p className="mt-3 text-xs font-semibold text-[#8a6444]">Purchases go straight to your burrow storage. Open Decorate at home to place them.</p>
            </>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {(['all', ...Object.keys(FURNITURE_SETS)] as Array<FurnitureSetId | 'all'>).map((sid) => (
                  <button key={sid} onClick={() => setSetFilter(sid)} className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${setFilter === sid ? 'text-white' : 'bg-white text-[#7a4e2c]'}`} style={setFilter === sid ? { background: sid === 'all' ? '#d9895b' : FURNITURE_SETS[sid].color } : undefined}>
                    {sid === 'all' ? 'All' : FURNITURE_SETS[sid].name}
                  </button>
                ))}
              </div>
              {catalog.length ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{catalog.map((f) => card({ kind: 'furniture', id: f.id, price: f.price, currency: f.currency }, true))}</div>
              ) : (
                <p className="text-sm font-semibold text-[#8a6444]">Anything you’ve ever owned shows up here, so you can order another any time.</p>
              )}
            </>
          )}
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
