// In-world fishing pieces: docks & signs, a gentle day/night cycle, light rain, Saturday fireflies.
import * as THREE from 'three';
import { bankPoint, nearestRiverIndex } from '../river';
import { POND_CENTER, POND_RADIUS, getStreamCenterX, getTerrainHeight, getPondWaterY } from '../worldData';
import { SpotId, gameHour, phaseAt, weatherAt, virtualNow } from './fishingData';

export interface FishingSpotPlace { id: SpotId | 'ice_sign'; x: number; z: number; label: string; radius: number }

const pondDir = (() => {
  const dx = -POND_CENTER.x, dz = -POND_CENTER.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
})();
const BROOK_Z = 20;
export const FALLS_POOL = { x: -62, z: -58 };
const SECRET_LOG = { x: -55.5, z: -52.5 };

// A flat rock on the village (west) bank of the Bramble River, a little north of the pond-path bridge.
function brookRock(): { x: number; z: number } {
  const p = bankPoint(nearestRiverIndex(getStreamCenterX(BROOK_Z), BROOK_Z) - 6, 1, 1.4);
  return { x: p.x, z: p.z };
}

export const FISHING_PLACES: FishingSpotPlace[] = [
  { id: 'pond', x: POND_CENTER.x + pondDir.x * (POND_RADIUS + 0.4), z: POND_CENTER.z + pondDir.z * (POND_RADIUS + 0.4), label: 'Dragonfly Pond Dock', radius: 2.4 },
  { id: 'brook', ...brookRock(), label: 'Bramble River Rock', radius: 2.2 },
  { id: 'falls', x: FALLS_POOL.x + 3.4, z: FALLS_POOL.z + 2.2, label: 'Hidden Waterfall Pool', radius: 2.2 },
  { id: 'ice_sign', x: -40, z: 84, label: 'Ice fishing (Pebble Peak)', radius: 2.4 },
];

export function nearestFishingPlace(x: number, z: number): FishingSpotPlace | null {
  for (const p of FISHING_PLACES) if (Math.hypot(x - p.x, z - p.z) <= p.radius) return p;
  return null;
}

const mat = (color: number, rough = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });

function makeSignTexture(text: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#c99a62';
  g.beginPath();
  g.roundRect(6, 6, 244, 116, 22);
  g.fill();
  g.strokeStyle = '#8a5f34';
  g.lineWidth = 6;
  g.stroke();
  g.fillStyle = '#4a2f18';
  g.textAlign = 'center';
  g.font = 'bold 30px system-ui, sans-serif';
  const lines = text.split('\n');
  lines.forEach((l, i) => g.fillText(l, 128, 64 + (i - (lines.length - 1) / 2) * 36 + 10));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addSign(root: THREE.Group, x: number, z: number, text: string, rotY: number) {
  const y = getTerrainHeight(x, z);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.3, 8), mat(0x8a5f34));
  post.position.set(x, y + 0.65, z);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.62, 0.08), [mat(0xb98a52), mat(0xb98a52), mat(0xb98a52), mat(0xb98a52), new THREE.MeshStandardMaterial({ map: makeSignTexture(text), roughness: 0.85 }), mat(0xb98a52)]);
  board.position.set(x, y + 1.35, z);
  board.rotation.y = rotY;
  post.castShadow = board.castShadow = true;
  root.add(post, board);
}

export function createFishingWorld(scene: THREE.Scene, opts: { lowPower: boolean }) {
  const root = new THREE.Group();
  root.name = 'fishing';
  scene.add(root);
  const wood = mat(0xb07e4c, 0.85);
  const woodDark = mat(0x8a5f34, 0.9);

  // Pond dock: rounded planks reaching over the water
  {
    const p = FISHING_PLACES[0];
    const yaw = Math.atan2(-pondDir.x, -pondDir.z);
    const dock = new THREE.Group();
    const waterY = getPondWaterY();
    for (let i = 0; i < 6; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.42), i % 2 ? wood : woodDark);
      plank.position.set(0, 0, -i * 0.46 + 0.6);
      plank.castShadow = plank.receiveShadow = true;
      dock.add(plank);
    }
    for (const sx of [-0.75, 0.75]) for (const sz of [0.4, -1.9]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.1, 8), woodDark);
      leg.position.set(sx, -0.5, sz);
      dock.add(leg);
    }
    dock.position.set(p.x, Math.max(waterY + 0.25, getTerrainHeight(p.x, p.z) + 0.05), p.z);
    dock.rotation.y = yaw;
    root.add(dock);
    addSign(root, p.x + pondDir.z * 1.6, p.z - pondDir.x * 1.6, 'Fishing Dock\nTournament: 3 min', yaw + Math.PI);
  }
  // Brook: a big flat rounded rock
  {
    const p = FISHING_PLACES[1];
    const rock = new THREE.Mesh(new THREE.SphereGeometry(1.2, 20, 12), mat(0x9a9a8e, 0.95));
    rock.scale.set(1.2, 0.28, 1);
    rock.position.set(p.x + 0.6, getTerrainHeight(p.x + 0.6, p.z) + 0.1, p.z);
    rock.receiveShadow = true;
    root.add(rock);
    addSign(root, p.x - 1.4, p.z + 1.2, 'Bramble River\nFishing Spot', Math.PI / 2);
  }
  // Hidden waterfall pool in the woods, behind a mossy log
  {
    const { x, z } = FALLS_POOL;
    const y = getTerrainHeight(x, z);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), new THREE.MeshStandardMaterial({ color: 0x5fb8b0, roughness: 0.12, metalness: 0.1, emissive: 0x0d3a3a, emissiveIntensity: 0.35, transparent: true, opacity: 0.92 }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, y + 0.12, z);
    root.add(pool);
    const stone = mat(0x8f9488, 0.95);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.45 + (i % 3) * 0.12, 12, 8), i % 4 ? stone : mat(0x6f9a4a, 0.95));
      s.scale.y = 0.55;
      const sx = x + Math.cos(a) * 3.3, sz = z + Math.sin(a) * 3.3;
      s.position.set(sx, getTerrainHeight(sx, sz) + 0.1, sz);
      root.add(s);
    }
    // little waterfall curtain on the far side
    const fallMat = new THREE.MeshStandardMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.6, emissive: 0x6fb8c8, emissiveIntensity: 0.25 });
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), fallMat);
    fall.position.set(x - 3.1, y + 1.6, z - 1.2);
    fall.rotation.y = Math.PI / 3;
    root.add(fall);
    const cliff = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 12), stone);
    cliff.scale.set(1, 1.6, 0.8);
    cliff.position.set(x - 4, y + 1.2, z - 1.9);
    cliff.rotation.y = Math.PI / 3;
    root.add(cliff);
    // mossy log hiding the secret path
    const lx = SECRET_LOG.x, lz = SECRET_LOG.z;
    const log = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 2.6, 6, 14), mat(0x7a5634));
    log.rotation.z = Math.PI / 2;
    log.rotation.y = 0.7;
    log.position.set(lx, getTerrainHeight(lx, lz) + 0.4, lz);
    const moss = new THREE.Mesh(new THREE.CapsuleGeometry(0.44, 2.2, 6, 14, 1), mat(0x6f9a4a, 1));
    moss.scale.set(1, 1, 0.6);
    moss.position.y = 0.12;
    log.add(moss);
    log.castShadow = true;
    root.add(log);
    addSign(root, x + 4.4, z + 3.4, 'Hidden Pool\nShhh…', -Math.PI * 0.75);
  }
  // Pebble Peak placeholder
  addSign(root, FISHING_PLACES[3].x, FISHING_PLACES[3].z, 'Ice fishing\ncoming soon!', Math.PI);

  // ---- rain ----
  const RAIN_N = opts.lowPower ? 350 : 900;
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = new Float32Array(RAIN_N * 3);
  for (let i = 0; i < RAIN_N; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 40;
    rainPos[i * 3 + 1] = Math.random() * 18;
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * 40;
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xcfe6ff, size: 0.09, transparent: true, opacity: 0.55, depthWrite: false }));
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);

  // ---- fireflies (Saturday nights at the pond) ----
  const FF_N = 70;
  const ffGeo = new THREE.BufferGeometry();
  const ffBase = new Float32Array(FF_N * 3);
  const ffPos = new Float32Array(FF_N * 3);
  const wy = getPondWaterY();
  for (let i = 0; i < FF_N; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * (POND_RADIUS + 3);
    ffBase[i * 3] = POND_CENTER.x + Math.cos(a) * r;
    ffBase[i * 3 + 1] = wy + 0.4 + Math.random() * 2.2;
    ffBase[i * 3 + 2] = POND_CENTER.z + Math.sin(a) * r;
  }
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({ color: 0xfff27a, size: 0.22, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  fireflies.frustumCulled = false;
  fireflies.visible = false;
  scene.add(fireflies);

  // ---- day/night palette ----
  type Key = { h: number; sky: THREE.Color; hemi: number; sun: number; sunCol: THREE.Color; env: number };
  const K = (h: number, sky: string, hemi: number, sun: number, sunCol: string, env: number): Key => ({ h, sky: new THREE.Color(sky), hemi, sun, sunCol: new THREE.Color(sunCol), env });
  const keys: Key[] = [
    K(0, '#2c3560', 0.42, 0.45, '#9fb4ff', 0.18),
    K(6, '#3d4478', 0.48, 0.55, '#b4b8ff', 0.2),
    K(6.8, '#f2c7b4', 0.75, 1.5, '#ffc7a0', 0.26),
    K(8, '#d6e6ea', 0.95, 2.35, '#fff1d6', 0.32),
    K(18.2, '#d6e6ea', 0.95, 2.35, '#fff1d6', 0.32),
    K(19, '#f6c98e', 0.85, 1.9, '#ffb86a', 0.3),
    K(19.8, '#c78aa0', 0.6, 0.9, '#ff9a8a', 0.24),
    K(20.6, '#3a3f70', 0.45, 0.5, '#a8b4ff', 0.19),
    K(24, '#2c3560', 0.42, 0.45, '#9fb4ff', 0.18),
  ];
  const tmpSky = new THREE.Color();
  const tmpSun = new THREE.Color();
  const rainTint = new THREE.Color('#9aa7b4');
  let rippleTimer = 0;

  return {
    update(
      dt: number,
      elapsed: number,
      ctx: {
        playerX: number; playerY: number; playerZ: number; outdoors: boolean;
        sky: THREE.Color; fog: THREE.FogExp2; hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight; scene: THREE.Scene;
        ripple?: (x: number, y: number, z: number, s: number) => void;
      },
    ) {
      const t = virtualNow();
      const h = gameHour(t);
      const w = weatherAt(t);
      let i = 0;
      while (i < keys.length - 2 && h >= keys[i + 1].h) i++;
      const a = keys[i], b = keys[i + 1];
      const f = Math.min(1, Math.max(0, (h - a.h) / (b.h - a.h)));
      tmpSky.copy(a.sky).lerp(b.sky, f);
      tmpSun.copy(a.sunCol).lerp(b.sunCol, f);
      let hemiI = a.hemi + (b.hemi - a.hemi) * f;
      let sunI = a.sun + (b.sun - a.sun) * f;
      if (w.raining) {
        tmpSky.lerp(rainTint, 0.45);
        sunI *= 0.55;
        hemiI *= 0.9;
      }
      if (ctx.outdoors) {
        ctx.sky.copy(tmpSky);
        ctx.fog.color.copy(tmpSky);
        ctx.hemi.intensity = hemiI;
        ctx.sun.intensity = sunI;
        ctx.sun.color.copy(tmpSun);
        ctx.scene.environmentIntensity = a.env + (b.env - a.env) * f;
      }
      rain.visible = ctx.outdoors && w.raining;
      if (rain.visible) {
        rain.position.set(ctx.playerX, ctx.playerY - 2, ctx.playerZ);
        const arr = rainGeo.attributes.position.array as Float32Array;
        for (let k = 0; k < RAIN_N; k++) {
          arr[k * 3 + 1] -= dt * 14;
          if (arr[k * 3 + 1] < 0) arr[k * 3 + 1] += 18;
        }
        rainGeo.attributes.position.needsUpdate = true;
        rippleTimer -= dt;
        if (rippleTimer <= 0 && ctx.ripple) {
          rippleTimer = 0.25;
          const ang = Math.random() * Math.PI * 2, r = Math.random() * (POND_RADIUS - 1);
          const rx = POND_CENTER.x + Math.cos(ang) * r, rz = POND_CENTER.z + Math.sin(ang) * r;
          if (Math.hypot(rx - ctx.playerX, rz - ctx.playerZ) < 30) ctx.ripple(rx, getPondWaterY() + 0.02, rz, 0.5);
        }
      }
      const phase = phaseAt(h);
      const sat = new Date().getDay() === 6;
      const near = Math.hypot(ctx.playerX - POND_CENTER.x, ctx.playerZ - POND_CENTER.z) < 45;
      fireflies.visible = ctx.outdoors && near && (phase === 'night' || phase === 'dusk') && sat; // Firefly Nights: real-world Saturdays
      if (fireflies.visible) {
        for (let k = 0; k < FF_N; k++) {
          ffPos[k * 3] = ffBase[k * 3] + Math.sin(elapsed * 0.6 + k) * 0.6;
          ffPos[k * 3 + 1] = ffBase[k * 3 + 1] + Math.sin(elapsed * 1.3 + k * 2) * 0.3;
          ffPos[k * 3 + 2] = ffBase[k * 3 + 2] + Math.cos(elapsed * 0.5 + k) * 0.6;
        }
        ffGeo.attributes.position.needsUpdate = true;
        (fireflies.material as THREE.PointsMaterial).opacity = 0.6 + Math.sin(elapsed * 3) * 0.3;
      }
    },
    dispose() {
      scene.remove(root, rain, fireflies);
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
      });
      rainGeo.dispose();
      ffGeo.dispose();
    },
  };
}
