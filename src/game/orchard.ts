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

/** Windfall apples lying under each tree (walk over them to pick them up). */
export const GROUND_APPLES: Array<AppleSpot & { tree: string }> = APPLE_TREES.flatMap((t, ti) =>
  [0, 1, 2].map((k) => {
    const a = k * 2.1 + ti * 0.7;
    const r = 1.5 + ((k + ti) % 3) * 0.35;
    return { id: `${t.id}_g${k}`, tree: t.id, x: t.x + Math.cos(a) * r, z: t.z + Math.sin(a) * r };
  }),
);
export const GROUND_REGROW_MS = 3 * 60_000;
export const TREE_APPLES = 3;
export const BASKET_APPLES = 5;
export const TREE_REGROW_MS = 4 * 60_000;
export const BASKET_REFILL_MS = 15 * 60_000;

export function isRipe(harvestedAt: number | undefined, regrowMs: number, now = Date.now()): boolean {
  return !harvestedAt || now - harvestedAt >= regrowMs;
}

/** The apple tree within reach (to shake), if any. */
export function nearestAppleSpot(x: number, z: number, maxD: number): { spot: AppleSpot; kind: 'tree' } | null {
  let best: { spot: AppleSpot; kind: 'tree' } | null = null;
  let bd = maxD;
  for (const t of APPLE_TREES) {
    const d = Math.hypot(t.x - x, t.z - z) - 1.2;
    if (d < bd) { bd = d; best = { spot: t, kind: 'tree' }; }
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
  const groundMesh = new Map<string, THREE.Mesh>();
  for (const ga of GROUND_APPLES) {
    const m = new THREE.Mesh(appleGeo, appleMat);
    m.scale.setScalar(1.3);
    m.position.set(ga.x, ground(ga.x, ga.z) + 0.2, ga.z);
    m.castShadow = true;
    root.add(m);
    groundMesh.set(ga.id, m);
  }
  interface Dropped { mesh: THREE.Mesh; x: number; z: number; y: number; vy: number; floor: number; alive: boolean }
  const dropped: Dropped[] = [];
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
      for (const ga of GROUND_APPLES) groundMesh.get(ga.id)!.visible = isRipe(trees[ga.id], GROUND_REGROW_MS, now);
    },
    /** Shake a tree: its apples tumble to the ground around it, ready to pick up. */
    shake(id: string) {
      const s = treeShake.get(id);
      if (s) s.t = 0.8;
      const t = APPLE_TREES.find((x) => x.id === id);
      if (!t) return;
      for (let k = 0; k < TREE_APPLES; k++) {
        const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 1.2;
        const x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r;
        const mesh = new THREE.Mesh(appleGeo, appleMat);
        mesh.scale.setScalar(1.3);
        const floor = ground(x, z) + 0.2;
        mesh.position.set(x, floor + 2.8 + Math.random() * 0.6, z);
        root.add(mesh);
        dropped.push({ mesh, x, z, y: mesh.position.y, vy: 0, floor, alive: true });
      }
    },
    /** Pick up anything within reach; returns how many apples and which spots were picked. */
    collectNear(px: number, pz: number, harvests: Record<string, number>, now = Date.now()): { apples: number; ids: string[]; basket: boolean } {
      const out = { apples: 0, ids: [] as string[], basket: false };
      if (px < 25 || px > 110 || pz < -95 || pz > -25) return out; // only around the orchard
      for (const ga of GROUND_APPLES) {
        if (Math.abs(ga.x - px) > 1.4 || Math.abs(ga.z - pz) > 1.4) continue;
        if (Math.hypot(ga.x - px, ga.z - pz) < 1.25 && isRipe(harvests[ga.id], GROUND_REGROW_MS, now)) {
          out.apples += 1;
          out.ids.push(ga.id);
        }
      }
      for (const d of dropped) {
        if (d.alive && d.y <= d.floor + 0.05 && Math.hypot(d.x - px, d.z - pz) < 1.3) {
          d.alive = false;
          root.remove(d.mesh);
          out.apples += 1;
        }
      }
      for (const b of APPLE_BASKETS) {
        if (Math.hypot(b.x - px, b.z - pz) < 1.5 && isRipe(harvests[b.id], BASKET_REFILL_MS, now)) {
          out.apples += BASKET_APPLES;
          out.ids.push(b.id);
          out.basket = true;
        }
      }
      return out;
    },
    update(dt: number) {
      for (const d of dropped) {
        if (!d.alive || d.y <= d.floor) continue;
        d.vy -= 18 * dt;
        d.y = Math.max(d.floor, d.y + d.vy * dt);
        if (d.y === d.floor && d.vy < -4) { d.vy = -d.vy * 0.3; d.y += 0.01; }
        d.mesh.position.y = d.y;
      }
      for (let i = dropped.length - 1; i >= 0; i--) if (!dropped[i].alive) dropped.splice(i, 1);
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
