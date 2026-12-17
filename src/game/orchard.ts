// Apple Orchard (Blossom Orchard region): rows of apple trees you can shake for
// apples, plus the scattered harvest baskets that can be collected. Trees and
// baskets refill over time.
import * as THREE from 'three';

export interface AppleSpot {
  id: string;
  x: number;
  z: number;
}

/** Orchard rows north of the windmill path. */
export const APPLE_TREES: AppleSpot[] = (() => {
  const out: AppleSpot[] = [];
  const xs = [38, 46, 54, 62];
  const zs = [-57, -65, -73];
  zs.forEach((z, r) =>
    xs.forEach((x, c) => out.push({ id: `apple_tree_${r}_${c}`, x: x + (r % 2) * 3.5, z })),
  );
  return out;
})();

export const APPLE_BASKETS: AppleSpot[] = [
  [48, -36], [64, -46], [72, -52], [86, -42], [96, -68], [70, -80], [57, -82], [88, -82],
].map(([x, z], i) => ({ id: `apple_basket_${i}`, x, z }));

export const TREE_APPLES = 3;
export const BASKET_APPLES = 5;
export const TREE_REGROW_MS = 4 * 60_000;
export const BASKET_REFILL_MS = 15 * 60_000;

export function isRipe(harvestedAt: number | undefined, regrowMs: number, now = Date.now()): boolean {
  return !harvestedAt || now - harvestedAt >= regrowMs;
}

export function nearestAppleSpot(x: number, z: number, maxD: number): { spot: AppleSpot; kind: 'tree' | 'basket' } | null {
  let best: { spot: AppleSpot; kind: 'tree' | 'basket' } | null = null;
  let bd = maxD;
  for (const t of APPLE_TREES) {
    const d = Math.hypot(t.x - x, t.z - z) - 1.2;
    if (d < bd) { bd = d; best = { spot: t, kind: 'tree' }; }
  }
  for (const b of APPLE_BASKETS) {
    const d = Math.hypot(b.x - x, b.z - z);
    if (d < bd) { bd = d; best = { spot: b, kind: 'basket' }; }
  }
  return best;
}

export function createOrchard(
  scene: THREE.Scene,
  ground: (x: number, z: number) => number,
  barkMat: THREE.Material,
) {
  const root = new THREE.Group();
  scene.add(root);
  const appleMat = new THREE.MeshStandardMaterial({ color: 0xe33a44, roughness: 0.32 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5aa83e, roughness: 0.8 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x6fbd4a, roughness: 0.8 });
  const basketMat = new THREE.MeshStandardMaterial({ color: 0xb87b44, roughness: 0.85 });
  const appleGeo = new THREE.SphereGeometry(0.17, 10, 8);
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 2.2, 8);
  const canopyGeo = new THREE.IcosahedronGeometry(1.5, 1);
  const basketGeo = new THREE.CylinderGeometry(0.55, 0.42, 0.56, 12);

  const treeApples = new Map<string, THREE.Group>();
  const treeShake = new Map<string, { g: THREE.Group; t: number }>();
  const basketApples = new Map<string, THREE.Group>();

  for (const t of APPLE_TREES) {
    const g = new THREE.Group();
    g.position.set(t.x, ground(t.x, t.z), t.z);
    const trunk = new THREE.Mesh(trunkGeo, barkMat);
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    g.add(trunk);
    const crown = new THREE.Group();
    crown.position.y = 2.6;
    [[0, 0, 0, 1], [0.8, -0.2, 0.3, 0.75], [-0.7, -0.1, -0.4, 0.8], [0.1, 0.5, -0.6, 0.7]].forEach(([x, y, z, s], i) => {
      const c = new THREE.Mesh(canopyGeo, i % 2 ? leafMat2 : leafMat);
      c.position.set(x, y, z);
      c.scale.setScalar(s);
      c.castShadow = true;
      crown.add(c);
    });
    const apples = new THREE.Group();
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + (k % 3) * 0.4;
      const r = 1.25 + (k % 2) * 0.25;
      const apple = new THREE.Mesh(appleGeo, appleMat);
      apple.position.set(Math.cos(a) * r, -0.5 + (k % 3) * 0.45, Math.sin(a) * r);
      apples.add(apple);
    }
    crown.add(apples);
    g.add(crown);
    root.add(g);
    treeApples.set(t.id, apples);
    treeShake.set(t.id, { g: crown, t: 0 });
  }
  for (const b of APPLE_BASKETS) {
    const g = new THREE.Group();
    g.position.set(b.x, ground(b.x, b.z), b.z);
    const mesh = new THREE.Mesh(basketGeo, basketMat);
    mesh.position.y = 0.28;
    mesh.castShadow = true;
    g.add(mesh);
    const apples = new THREE.Group();
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2;
      const apple = new THREE.Mesh(appleGeo, appleMat);
      apple.position.set(Math.cos(ang) * 0.24, 0.6 + (k % 2) * 0.09, Math.sin(ang) * 0.24);
      apples.add(apple);
    }
    g.add(apples);
    root.add(g);
    basketApples.set(b.id, apples);
  }

  return {
    sync(trees: Record<string, number>, baskets: Record<string, number>, now = Date.now()) {
      for (const t of APPLE_TREES) treeApples.get(t.id)!.visible = isRipe(trees[t.id], TREE_REGROW_MS, now);
      for (const b of APPLE_BASKETS) basketApples.get(b.id)!.visible = isRipe(baskets[b.id], BASKET_REFILL_MS, now);
    },
    shake(id: string) {
      const s = treeShake.get(id);
      if (s) s.t = 0.8;
    },
    update(dt: number) {
      for (const s of treeShake.values()) {
        if (s.t <= 0) continue;
        s.t = Math.max(0, s.t - dt);
        s.g.rotation.z = Math.sin(s.t * 30) * 0.08 * s.t;
      }
    },
    dispose() {
      [appleMat, leafMat, leafMat2, basketMat].forEach((m) => m.dispose());
      [appleGeo, trunkGeo, canopyGeo, basketGeo].forEach((g) => g.dispose());
      scene.remove(root);
    },
  };
}
