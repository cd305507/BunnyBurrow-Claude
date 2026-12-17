// Soft, rounded storybook fish drawn on a 2D canvas. Shared by the minigame, cards, journal and aquarium.
import { FishDef } from '../../game/fishing/fishingData';

export interface FishDrawOpts { silhouette?: boolean; t?: number; flip?: boolean; pink?: number; puffed?: number }

const round = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};

export function drawFish(g: CanvasRenderingContext2D, f: FishDef, x: number, y: number, len: number, o: FishDrawOpts = {}) {
  const t = o.t ?? 0;
  const sil = !!o.silhouette;
  const col = (v: string) => (sil ? 'rgba(40,52,70,0.55)' : v);
  g.save();
  g.translate(x, y);
  if (o.flip) g.scale(-1, 1);
  const L = len;
  const wig = Math.sin(t * 6) * 0.12;
  const shape = f.shape;

  const eye = (ex: number, ey: number, r: number, sleepy = false) => {
    if (sil) return;
    if (sleepy || f.id === 'blind_cave_fish') {
      g.strokeStyle = '#3a2a2a';
      g.lineWidth = Math.max(1, r * 0.35);
      g.beginPath();
      g.arc(ex, ey, r * 0.7, 0.2, Math.PI - 0.2);
      g.stroke();
      return;
    }
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(ex, ey, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a2230';
    g.beginPath(); g.arc(ex + r * 0.15, ey + r * 0.1, r * 0.62, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(ex + r * 0.35, ey - r * 0.25, r * 0.22, 0, Math.PI * 2); g.fill();
  };
  const blush = (bx: number, by: number, r: number) => {
    if (sil) return;
    g.fillStyle = 'rgba(255,120,150,0.35)';
    g.beginPath(); g.ellipse(bx, by, r, r * 0.6, 0, 0, Math.PI * 2); g.fill();
  };

  if (shape === 'round' || shape === 'long' || shape === 'flat' || shape === 'eel' || shape === 'cat' || shape === 'puffer') {
    const puff = o.puffed ?? 0;
    const H = shape === 'round' ? 0.62 : shape === 'flat' ? 0.55 : shape === 'eel' ? 0.24 : shape === 'cat' ? 0.46 : shape === 'puffer' ? 0.7 + puff * 0.3 : 0.42;
    const bw = L * (shape === 'puffer' ? 0.7 : 0.78);
    const bh = L * H;
    // tail
    g.fillStyle = col(f.colors.fin);
    g.save();
    g.translate(-bw * 0.48, 0);
    g.rotate(wig);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-L * 0.2, -bh * 0.55, -L * 0.26, -bh * 0.45);
    g.quadraticCurveTo(-L * 0.17, 0, -L * 0.26, bh * 0.45);
    g.quadraticCurveTo(-L * 0.2, bh * 0.55, 0, 0);
    g.fill();
    g.restore();
    // dorsal fin
    g.beginPath();
    g.moveTo(-bw * 0.2, -bh * 0.4);
    g.quadraticCurveTo(0, -bh * 0.85, bw * 0.18, -bh * 0.42);
    g.fill();
    // body
    g.fillStyle = col(f.colors.body);
    g.beginPath();
    if (shape === 'eel') {
      g.moveTo(-bw * 0.5, 0);
      for (let i = 0; i <= 10; i++) {
        const px = -bw * 0.5 + (bw * i) / 10;
        g.lineTo(px, -bh * 0.5 + Math.sin(t * 5 + i * 0.8) * bh * 0.15);
      }
      g.arc(bw * 0.5 - bh * 0.5, 0, bh * 0.5, -Math.PI / 2, Math.PI / 2);
      for (let i = 10; i >= 0; i--) {
        const px = -bw * 0.5 + (bw * i) / 10;
        g.lineTo(px, bh * 0.5 + Math.sin(t * 5 + i * 0.8) * bh * 0.15);
      }
      g.closePath();
    } else {
      g.ellipse(0, 0, bw / 2, bh / 2, 0, 0, Math.PI * 2);
    }
    g.fill();
    if (!sil) {
      // belly
      g.save();
      g.clip();
      g.fillStyle = f.colors.belly;
      g.beginPath();
      g.ellipse(bw * 0.05, bh * 0.35, bw * 0.5, bh * 0.32, 0, 0, Math.PI * 2);
      g.fill();
      // markings
      if (f.colors.accent) {
        g.fillStyle = f.colors.accent;
        if (f.id === 'perch' || f.id === 'sunny_bluegill') for (let i = -1; i <= 1; i++) { round(g, i * bw * 0.18 - bw * 0.04, -bh * 0.5, bw * 0.07, bh * 0.7, 4); g.fill(); }
        else if (f.id === 'blushing_koi' || f.id === 'queen_lily') {
          const p = f.id === 'blushing_koi' ? (o.pink ?? 0) : 1;
          g.fillStyle = f.id === 'blushing_koi' ? `rgba(255,111,143,${0.35 + p * 0.6})` : f.colors.accent;
          g.beginPath(); g.ellipse(-bw * 0.12, -bh * 0.18, bw * 0.16, bh * 0.16, 0.4, 0, Math.PI * 2); g.fill();
          g.beginPath(); g.ellipse(bw * 0.16, bh * 0.02, bw * 0.1, bh * 0.12, -0.3, 0, Math.PI * 2); g.fill();
        } else if (f.id === 'pebble_darter' || f.id === 'rainbow_trout') {
          for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(-bw * 0.3 + i * bw * 0.1, -bh * 0.12 + (i % 2) * bh * 0.12, bh * 0.05, 0, Math.PI * 2); g.fill(); }
          if (f.id === 'rainbow_trout') { g.fillStyle = 'rgba(255,143,176,0.55)'; round(g, -bw * 0.45, -bh * 0.05, bw * 0.85, bh * 0.13, 6); g.fill(); }
        } else if (f.id === 'clover_fish') {
          for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(-bw * 0.15 + Math.cos(i * 1.57) * bh * 0.09, -bh * 0.1 + Math.sin(i * 1.57) * bh * 0.09, bh * 0.08, 0, Math.PI * 2); g.fill(); }
        } else {
          g.globalAlpha = 0.6;
          g.beginPath(); g.ellipse(-bw * 0.05, -bh * 0.12, bw * 0.3, bh * 0.08, 0, 0, Math.PI * 2); g.fill();
          g.globalAlpha = 1;
        }
      }
      g.restore();
      // soft highlight
      g.fillStyle = 'rgba(255,255,255,0.28)';
      g.beginPath(); g.ellipse(-bw * 0.05, -bh * 0.22, bw * 0.28, bh * 0.1, -0.1, 0, Math.PI * 2); g.fill();
    }
    if (shape === 'puffer' && !sil) {
      g.strokeStyle = f.colors.fin;
      g.lineWidth = Math.max(1, L * 0.02);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const r1 = bh * 0.5, r2 = r1 + L * (0.04 + puff * 0.06);
        g.beginPath(); g.moveTo(Math.cos(a) * bw * 0.5, Math.sin(a) * r1); g.lineTo(Math.cos(a) * (bw * 0.5 + (r2 - r1)), Math.sin(a) * r2); g.stroke();
      }
    }
    const ex = bw * 0.28, ey = -bh * 0.08, er = Math.max(2, L * 0.065);
    eye(ex, ey, er, f.id === 'sleepy_catfish');
    blush(ex - er * 0.2, ey + er * 1.6, er * 0.9);
    if (!sil) {
      // smile (grumpy puffer frowns)
      g.strokeStyle = '#4a3036';
      g.lineWidth = Math.max(1, L * 0.018);
      g.beginPath();
      if (f.id === 'grumpy_puffer') g.arc(bw * 0.42, bh * 0.18, L * 0.04, Math.PI + 0.4, -0.4);
      else g.arc(bw * 0.42, bh * 0.02, L * 0.04, 0.3, Math.PI - 0.6);
      g.stroke();
    }
    if (shape === 'cat') {
      g.strokeStyle = col('#3a3028');
      g.lineWidth = Math.max(1, L * 0.012);
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(bw * 0.45, bh * 0.05); g.quadraticCurveTo(bw * 0.7, bh * 0.1 * s + bh * 0.2, bw * 0.78, bh * 0.35 * s + bh * 0.1); g.stroke(); }
    }
    if (!sil && f.id === 'old_whiskers') {
      // tiny straw hat
      g.fillStyle = '#e8c46a';
      g.beginPath(); g.ellipse(bw * 0.12, -bh * 0.5, L * 0.12, L * 0.03, 0, 0, Math.PI * 2); g.fill();
      round(g, bw * 0.12 - L * 0.06, -bh * 0.5 - L * 0.07, L * 0.12, L * 0.07, L * 0.03); g.fill();
      g.fillStyle = '#c0503a'; g.fillRect(bw * 0.12 - L * 0.06, -bh * 0.5 - L * 0.025, L * 0.12, L * 0.018);
    }
    if (!sil && f.id === 'sleepy_catfish') {
      g.fillStyle = '#6f9fe0';
      g.beginPath(); g.moveTo(bw * 0.02, -bh * 0.38); g.quadraticCurveTo(bw * 0.25, -bh * 0.95, bw * 0.5, -bh * 0.75); g.lineTo(bw * 0.4, -bh * 0.36); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(bw * 0.5, -bh * 0.75, L * 0.03, 0, Math.PI * 2); g.fill();
    }
    if (!sil && f.id === 'queen_lily') {
      g.fillStyle = '#f1c75a';
      g.beginPath();
      const cx = bw * 0.15, cy = -bh * 0.52, w = L * 0.14;
      g.moveTo(cx - w / 2, cy); g.lineTo(cx - w / 2, cy - w * 0.5); g.lineTo(cx - w / 4, cy - w * 0.25); g.lineTo(cx, cy - w * 0.6); g.lineTo(cx + w / 4, cy - w * 0.25); g.lineTo(cx + w / 2, cy - w * 0.5); g.lineTo(cx + w / 2, cy);
      g.fill();
    }
    if (!sil && (f.id === 'moonfish' || f.id === 'glow_tetra' || f.id === 'firefly_loach')) {
      g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, L * 0.6);
      gr.addColorStop(0, 'rgba(255,250,200,0.35)');
      gr.addColorStop(1, 'rgba(255,250,200,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(0, 0, L * 0.6, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'source-over';
    }
  } else if (shape === 'shrimp') {
    g.fillStyle = col(f.colors.body);
    for (let i = 0; i < 6; i++) {
      const a = -0.6 + i * 0.32;
      g.beginPath(); g.ellipse(Math.cos(a) * L * 0.25 - L * 0.05, Math.sin(a) * L * 0.25, L * 0.11, L * 0.08, a, 0, Math.PI * 2); g.fill();
    }
    g.strokeStyle = col(f.colors.fin); g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(L * 0.2, -L * 0.15); g.quadraticCurveTo(L * 0.45, -L * 0.4, L * 0.5, -L * 0.1); g.stroke();
    eye(L * 0.16, -L * 0.12, Math.max(2, L * 0.05));
  } else if (shape === 'boot') {
    g.fillStyle = col(f.colors.body);
    round(g, -L * 0.2, -L * 0.4, L * 0.28, L * 0.6, L * 0.06); g.fill();
    round(g, -L * 0.2, 0, L * 0.6, L * 0.22, L * 0.1); g.fill();
    g.fillStyle = col(f.colors.fin); g.fillRect(-L * 0.22, L * 0.18, L * 0.64, L * 0.06);
  } else if (shape === 'duck') {
    g.fillStyle = col(f.colors.body);
    g.beginPath(); g.ellipse(0, L * 0.08, L * 0.38, L * 0.24, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(L * 0.2, -L * 0.2, L * 0.18, 0, Math.PI * 2); g.fill();
    g.fillStyle = col(f.colors.fin); g.beginPath(); g.ellipse(L * 0.42, -L * 0.17, L * 0.1, L * 0.05, 0, 0, Math.PI * 2); g.fill();
    eye(L * 0.25, -L * 0.25, Math.max(2, L * 0.04));
  } else if (shape === 'sock') {
    g.fillStyle = col(f.colors.body);
    round(g, -L * 0.15, -L * 0.45, L * 0.3, L * 0.65, L * 0.08); g.fill();
    g.beginPath(); g.ellipse(L * 0.08, L * 0.2, L * 0.28, L * 0.14, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = col(f.colors.belly); g.fillRect(-L * 0.15, -L * 0.45, L * 0.3, L * 0.1);
    g.fillStyle = col(f.colors.fin); g.fillRect(-L * 0.15, -L * 0.22, L * 0.3, L * 0.06);
  } else if (shape === 'frog') {
    g.fillStyle = col(f.colors.body);
    g.beginPath(); g.ellipse(0, L * 0.05, L * 0.4, L * 0.28, 0, 0, Math.PI * 2); g.fill();
    for (const s of [-1, 1]) { g.beginPath(); g.arc(s * L * 0.18, -L * 0.2, L * 0.12, 0, Math.PI * 2); g.fill(); eye(s * L * 0.18, -L * 0.21, Math.max(2, L * 0.07)); }
    if (!sil) { g.strokeStyle = '#2f5a24'; g.lineWidth = 2; g.beginPath(); g.arc(0, L * 0.02, L * 0.18, 0.3, Math.PI - 0.3); g.stroke(); blush(-L * 0.26, L * 0.08, L * 0.06); blush(L * 0.26, L * 0.08, L * 0.06); }
  } else if (shape === 'letter') {
    g.rotate(-0.15);
    g.fillStyle = col(f.colors.body);
    round(g, -L * 0.4, -L * 0.26, L * 0.8, L * 0.52, L * 0.05); g.fill();
    g.strokeStyle = col(f.colors.fin); g.lineWidth = 2;
    g.beginPath(); g.moveTo(-L * 0.4, -L * 0.26); g.lineTo(0, L * 0.05); g.lineTo(L * 0.4, -L * 0.26); g.stroke();
    if (!sil) { g.fillStyle = '#e8473e'; g.beginPath(); g.arc(0, L * 0.05, L * 0.06, 0, Math.PI * 2); g.fill(); }
  } else if (shape === 'bottle') {
    g.rotate(-0.4);
    g.fillStyle = col(f.colors.body);
    round(g, -L * 0.36, -L * 0.15, L * 0.55, L * 0.3, L * 0.12); g.fill();
    round(g, L * 0.16, -L * 0.07, L * 0.2, L * 0.14, L * 0.04); g.fill();
    g.fillStyle = col(f.colors.fin); g.fillRect(L * 0.33, -L * 0.07, L * 0.06, L * 0.14);
    if (!sil) { g.fillStyle = f.colors.belly; g.save(); g.rotate(0.1); g.fillRect(-L * 0.25, -L * 0.07, L * 0.3, L * 0.14); g.restore(); }
  }
  g.restore();
}

export function fishCanvas(f: FishDef, w: number, h: number, opts: FishDrawOpts = {}): string {
  const cv = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = w * dpr;
  cv.height = h * dpr;
  const g = cv.getContext('2d')!;
  g.scale(dpr, dpr);
  drawFish(g, f, w / 2, h / 2, Math.min(w * 0.8, h * 1.3), opts);
  return cv.toDataURL();
}
