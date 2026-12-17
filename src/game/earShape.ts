import * as THREE from 'three';

/**
 * A real rabbit-ear shape (not a capsule): narrow at the base, widest about a
 * third of the way up, tapering to a soft rounded tip, flattened front-to-back,
 * with a shallow cup on the front and a gentle backward curve toward the tip.
 * The base sits at y = 0 and the ear points up +y; the cupped face is +z.
 */
export function makeBunnyEarGeometry(length = 0.56, width = 0.12, depth = 0.42, segments = 22): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // base pinch -> broad leaf belly (~35% up) -> soft rounded tip
    const belly = Math.sin(Math.PI * Math.pow(t, 0.78));
    const pinch = 0.38 + 0.62 * Math.min(1, t / 0.22);
    const r = width * Math.pow(Math.max(0, belly), 0.85) * pinch;
    pts.push(new THREE.Vector2(Math.max(i === steps ? 0 : 0.004, r), t * length));
  }
  const geo = new THREE.LatheGeometry(pts, segments);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    let z = p.getZ(i) * depth;
    const t = y / length;
    // shallow cup: flatten the front face, keep the back rounded
    if (z > 0) z *= 0.35;
    // tips lean back a touch, like a relaxed rabbit ear
    z -= t * t * length * 0.11;
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}
