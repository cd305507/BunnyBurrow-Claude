// Split big world-spanning InstancedMeshes into map tiles so the renderer can
// skip tiles that are off-screen or outside the shadow camera. Static meshes only.
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

export function chunkInstancedMesh(mesh: THREE.InstancedMesh, cell = 48): THREE.InstancedMesh[] {
  const parent = mesh.parent;
  if (!parent || mesh.count < 40) return [mesh];
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, _m);
    _p.setFromMatrixPosition(_m);
    const key = `${Math.floor(_p.x / cell)},${Math.floor(_p.z / cell)}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = []));
    b.push(i);
  }
  if (buckets.size <= 1) return [mesh];
  const out: THREE.InstancedMesh[] = [];
  for (const idx of buckets.values()) {
    const chunk = new THREE.InstancedMesh(mesh.geometry, mesh.material, idx.length);
    idx.forEach((src, k) => {
      mesh.getMatrixAt(src, _m);
      chunk.setMatrixAt(k, _m);
      if (mesh.instanceColor) {
        mesh.getColorAt(src, _c);
        chunk.setColorAt(k, _c);
      }
    });
    chunk.instanceMatrix.needsUpdate = true;
    if (chunk.instanceColor) chunk.instanceColor.needsUpdate = true;
    chunk.castShadow = mesh.castShadow;
    chunk.receiveShadow = mesh.receiveShadow;
    chunk.renderOrder = mesh.renderOrder;
    chunk.name = mesh.name;
    chunk.computeBoundingSphere();
    // a little slack for shader sway / wind
    if (chunk.boundingSphere) chunk.boundingSphere.radius += 3;
    chunk.frustumCulled = true;
    chunk.position.copy(mesh.position);
    chunk.quaternion.copy(mesh.quaternion);
    chunk.scale.copy(mesh.scale);
    parent.add(chunk);
    out.push(chunk);
  }
  parent.remove(mesh);
  return out;
}

/** Chunk every big static InstancedMesh under root (skipping the ones listed). */
export function chunkStaticInstances(root: THREE.Object3D, skip: Set<THREE.Object3D>, cell = 48): number {
  const targets: THREE.InstancedMesh[] = [];
  root.traverse((o) => {
    const im = o as THREE.InstancedMesh;
    if (!im.isInstancedMesh || skip.has(im) || im.count < 40) return;
    // per-instance custom attributes would no longer line up after splitting
    const hasPerInstance = Object.values(im.geometry.attributes).some((a) => (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute);
    if (!hasPerInstance) targets.push(im);
  });
  let made = 0;
  for (const t of targets) made += chunkInstancedMesh(t, cell).length;
  return made;
}

/**
 * Gather small static props that sit directly under `root` into per-tile wrapper groups so
 * whole tiles can be hidden when far from the player. Props keep their own transforms and
 * visibility flags; only the wrapper is toggled.
 */
export function makePropTiles(root: THREE.Object3D, skip: Set<THREE.Object3D>, cell = 40) {
  const tiles = new Map<string, { g: THREE.Group; cx: number; cz: number }>();
  const box = new THREE.Box3();
  const sphere = new THREE.Sphere();
  const kids = [...root.children];
  for (const c of kids) {
    if (skip.has(c) || (c as THREE.Light).isLight || (c as THREE.InstancedMesh).isInstancedMesh) continue;
    box.setFromObject(c);
    if (box.isEmpty()) continue;
    box.getBoundingSphere(sphere);
    if (sphere.radius > 14 || sphere.center.y > 22) continue; // big landmarks, clouds & sky stay
    const kx = Math.floor(sphere.center.x / cell), kz = Math.floor(sphere.center.z / cell);
    const key = `${kx},${kz}`;
    let t = tiles.get(key);
    if (!t) {
      t = { g: new THREE.Group(), cx: (kx + 0.5) * cell, cz: (kz + 0.5) * cell };
      t.g.name = 'propTile';
      root.add(t.g);
      tiles.set(key, t);
    }
    t.g.add(c); // root is at the origin, so world placement is unchanged
  }
  const list = [...tiles.values()];
  return {
    count: list.length,
    update(px: number, pz: number, range = 130) {
      const r2 = (range + cell * 0.71) ** 2;
      for (const t of list) t.g.visible = (t.cx - px) ** 2 + (t.cz - pz) ** 2 < r2;
    },
  };
}
