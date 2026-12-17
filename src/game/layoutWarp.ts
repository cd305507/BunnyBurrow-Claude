// Downtown spread: Cloverfield Village was laid out tight, so the whole map is
// authored in "old" coordinates and placed in the world through this gentle
// radial warp around the village square. Everything within ~26 m spreads out
// by 30%, the next ring shifts outward by the same 7.8 m, and the shift fades
// to nothing by 56 m, so the countryside beyond is untouched.
//
//   warpPoint(oldX, oldZ)   -> world position
//   unwarpPoint(x, z)       -> authored position (for terrain/path/region lookups)

const CX = 0;
const CZ = -3;
const SPREAD = 0.3;
const R_SCALE = 26; // fully scaled inside this radius
const R_HOLD = 40; // constant shift out to here
const R_FADE = 56; // shift gone by here
const SHIFT = SPREAD * R_SCALE; // 7.8 m

function shiftAt(r: number): number {
  if (r <= R_SCALE) return r * SPREAD;
  if (r <= R_HOLD) return SHIFT;
  if (r >= R_FADE) return 0;
  return SHIFT * (1 - (r - R_HOLD) / (R_FADE - R_HOLD));
}

/** Authored radius -> world radius (monotonic). */
function mapR(r: number): number {
  return r + shiftAt(r);
}

export function warpPoint(x: number, z: number): { x: number; z: number } {
  const dx = x - CX, dz = z - CZ;
  const r = Math.hypot(dx, dz);
  if (r < 1e-6 || r >= R_FADE) return { x, z };
  const k = mapR(r) / r;
  return { x: CX + dx * k, z: CZ + dz * k };
}

export function unwarpPoint(x: number, z: number): { x: number; z: number } {
  const dx = x - CX, dz = z - CZ;
  const R = Math.hypot(dx, dz);
  if (R < 1e-6 || R >= R_FADE) return { x, z };
  // invert the monotonic radius map
  let lo = 0, hi = R;
  if (R <= mapR(R_SCALE)) {
    lo = hi = R / (1 + SPREAD);
  } else {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (mapR(mid) < R) lo = mid; else hi = mid;
    }
  }
  const r = (lo + hi) / 2;
  const k = r / R;
  return { x: CX + dx * k, z: CZ + dz * k };
}

/** Warp an object's x/z (or other named) fields in place; returns it. */
export function warpInPlace<T extends Record<string, unknown>>(o: T, xKey = 'x', zKey = 'z'): T {
  const x = o[xKey], z = o[zKey];
  if (typeof x !== 'number' || typeof z !== 'number') return o;
  const w = warpPoint(x, z);
  (o as Record<string, unknown>)[xKey] = w.x;
  (o as Record<string, unknown>)[zKey] = w.z;
  return o;
}

/** Warp [x, z, ...rest] tuples in place. */
export function warpTuples<T extends number[]>(list: T[]): T[] {
  for (const t of list) {
    const w = warpPoint(t[0], t[1]);
    t[0] = w.x;
    t[1] = w.z;
  }
  return list;
}
