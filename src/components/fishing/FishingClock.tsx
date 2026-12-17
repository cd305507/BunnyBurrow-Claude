import { useEffect, useState } from 'react';
import { gameHour, phaseAt, weatherAt } from '../../game/fishing/fishingData';

const ICON = { dawn: '🌅', day: '☀️', golden: '🌇', dusk: '🌆', night: '🌙' } as const;

/** Small sun/moon time pill for the HUD (24-minute day cycle). */
export function FishingClock() {
  const [, tick] = useState(0);
  useEffect(() => {
    const i = window.setInterval(() => tick((n) => n + 1), 2000);
    return () => window.clearInterval(i);
  }, []);
  const h = gameHour();
  const w = weatherAt();
  const label = `${Math.floor(h) % 12 || 12}:${String(Math.floor((h % 1) * 6) * 10).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`;
  return (
    <div className="pointer-events-none fixed bottom-3 left-1/2 z-30 -translate-x-1/2 rounded-full bg-white/75 px-3 py-1 text-xs font-black text-[#5a3a22] shadow backdrop-blur-sm">
      {ICON[phaseAt(h)]} {label}{w.raining ? ' · 🌧️' : ''}
    </div>
  );
}
