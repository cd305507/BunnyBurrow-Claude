import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSignLabelTexture, ProceduralMaterialSet } from './materials';
import { buildFurniture, setFurnitureLit } from './burrow/furnitureModels';
import { CollectibleType } from './types';
import {
  BABY_HIDING_BUSHES,
  BRIGADE_POST_POS,
  FURNITURE_SHOP_FRONT,
  ORDER_BOARD_POS,
  BRIDGE_X,
  BRIDGE_Z,
  BUILDINGS,
  BuildingPlacement,
  CELEBRATION_CAKE_POS,
  HOLLOW_LOG,
  HOP_ROCKS,
  MEADOW_BARN_POS,
  NORTH_BRIDGE_X,
  NORTH_BRIDGE_Z,
  POND_CENTER,
  POND_ISLAND_RADIUS,
  POND_RADIUS,
  POND_STEPPING_STONES,
  RIDGE_CRYSTAL_ARCH_POS,
  ROCK_PILLAR,
  TRIAL_COURSES,
  WATERFALLS,
  WORLD_LAYOUT,
  WORLD_MESH_SIZE,
  getPathFactor,
  getPondWaterY,
  getRegionAt,
  getRockPillarTopY,
  getStreamCenterX,
  getStreamDepth,
  getTerrainHeight,
} from './worldData';

export interface WorldEnvironment {
  group: THREE.Group;
  /** Shows the gold Home Society plaque on the burrow door. */
  setBurrowPlaque?: (on: boolean) => void;
  triggerMushroomBounce: (index: number) => void;
  triggerRegrowBellSwing: () => void;
  triggerCrystalArchChime: () => void;
  triggerSqueakReaction: (playerPos: THREE.Vector3) => void;
  setOrderBoardReady: (ready: boolean) => void;
  playOrderDeliveryExchange: (fromPos: THREE.Vector3, items: CollectibleType[]) => void;
  setWaypoint: (x: number | null, z: number | null, ready?: boolean) => void;
  setActiveTrial: (courseId: string | null, collectedMask: number) => void;
  setCompletedQuests: (completedQuests: string[]) => void;
  updateShaderUniforms: (camPos: THREE.Vector3, playerPos: THREE.Vector3, time: number) => void;
  setGrassSway: (enabled: boolean) => void;
  /** Light / Balanced / Best grass density */
  setGrassQuality: (q: 'light' | 'balanced' | 'best') => void;
  /** Temporary A/B test between the 3D clump grass and the painterly meadow */
  setGrassMode: (mode: 'old' | 'new') => void;
  update: (
    time: number,
    dt: number,
    playerSpeed?: number,
    onBushRustle?: (x: number, y: number, z: number) => void,
  ) => void;
  dispose: () => void;
}

interface ButterflyActor {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  centerX: number;
  centerZ: number;
  baseY: number;
  radius: number;
  speed: number;
  phase: number;
  exciteTimer: number;
  scatterX: number;
  scatterY: number;
  scatterZ: number;
  scatterTimer: number;
}

interface BouncyMushroomActor {
  group: THREE.Group;
  baseScale: number;
  bouncePhase: number;
}

interface ChimneySmokePuff {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
}

// Smooth, gently lumpy organic blob (foliage puffs, bushes, rocks): welded vertices
// so normals are smooth, with soft noise so repeated puffs never look identical.
// ---------------------------------------------------------------------------
// Smooth value noise shared by the grass blades and the ground under them, so
// lush/thin patches and warm/cool/clover tints line up between the two.
// ---------------------------------------------------------------------------
function hash2(ix: number, iz: number, seed: number) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x: number, z: number, seed: number) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm2(x: number, z: number, seed: number) {
  return valueNoise(x, z, seed) * 0.6 + valueNoise(x * 2.03, z * 2.03, seed + 7) * 0.28 + valueNoise(x * 4.1, z * 4.1, seed + 13) * 0.12;
}
/** 0.25 (thin) … 1 (thick lush patch) */
export function grassDensityAt(x: number, z: number) {
  const n = fbm2(x * 0.055 + 13.1, z * 0.055 - 7.7, 3);
  return Math.min(1, Math.max(0.3, 0.34 + n * 0.95));
}
const _warm = new THREE.Color('#a9c94a');
const _cool = new THREE.Color('#4f9d72');
const _clover = new THREE.Color('#3daa45');
/** Gently shifts a grass colour toward warm, cool or clover-green depending on the patch. */
export function tintGrassPatch(c: THREE.Color, x: number, z: number, strength = 1) {
  const n = fbm2(x * 0.04 - 31.0, z * 0.04 + 17.0, 11);
  if (n > 0.58) c.lerp(_warm, Math.min(0.32, (n - 0.58) * 1.3) * strength);
  else if (n < 0.38) c.lerp(_cool, Math.min(0.3, (0.38 - n) * 1.3) * strength);
  const cl = valueNoise(x * 0.13 + 50.0, z * 0.13 - 20.0, 29);
  if (cl > 0.78) c.lerp(_clover, Math.min(0.35, (cl - 0.78) * 2.2) * strength);
  return c;
}

function organicBlob(radius: number, detail = 4, amp = 0.1, seed = 1): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(radius, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).divideScalar(radius);
    const k = 1 + amp * (Math.sin(v.x * 4.1 + seed) * Math.sin(v.y * 3.7 - seed) + 0.6 * Math.sin(v.z * 6.3 + v.x * 2 + seed * 2));
    v.multiplyScalar(radius * k);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  // keep a simple spherical UV so textured materials still map
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    uv[i * 2] = 0.5 + Math.atan2(v.z, v.x) / (2 * Math.PI);
    uv[i * 2 + 1] = 0.5 + Math.asin(THREE.MathUtils.clamp(v.y, -1, 1)) / Math.PI;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function mergeCleanGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(nonIndexed, false);
  nonIndexed.forEach((g) => g.dispose());
  geos.forEach((g) => g.dispose());
  if (!merged) {
    return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  }
  return merged;
}

export function buildWorldEnvironment(
  materials: ProceduralMaterialSet,
  opts: { lowPower?: boolean } = {},
): WorldEnvironment {
  const lowPower = !!opts.lowPower;
  const group = new THREE.Group();
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTexs.push(t);
    return t;
  };

  // Shared shader uniforms for wind, tree occlusion fade, grass/flower bend & clouds
  const uTime = { value: 0 };
  const uCamPos = { value: new THREE.Vector3() };
  const uPlayerPos = { value: new THREE.Vector3() };
  const uBendPos = { value: new THREE.Vector4(0, -100, 0, 1) };
  const uWind = { value: 1 }; // graphics toggle: 0 freezes grass & flower sway

  const applyPlantBend = (mat: THREE.MeshStandardMaterial, heightScale: number, swayAmp = 0.08) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uBendPos = uBendPos;
      shader.uniforms.uWind = uWind;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform float uWind;
          uniform vec4 uBendPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float hFrac = clamp(position.y / ${heightScale.toFixed(2)}, 0.0, 1.0);
          #ifdef USE_INSTANCING
            vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #else
            vec3 instPos = vec3(0.0);
          #endif
          float gustWave = sin(uTime * 0.6 + instPos.x * 0.05 + instPos.z * 0.04) * 0.5 + 0.75;
          float gust = (sin(uTime * 2.1 + instPos.x * 0.22 + instPos.z * 0.18) + 0.35 * sin(uTime * 3.4 + instPos.x * 0.7)) * ${swayAmp.toFixed(3)} * gustWave * uWind;
          transformed.x += gust * hFrac;
          transformed.z += cos(uTime * 1.7 + instPos.z * 0.25) * ${(swayAmp * 0.55).toFixed(3)} * hFrac * uWind;
          vec2 toPlant = instPos.xz - uBendPos.xz;
          float pDist = length(toPlant);
          float yDiff = abs(instPos.y - uBendPos.y);
          if (pDist < 2.25 && yDiff < 1.65) {
            float push = smoothstep(2.25, 0.22, pDist) * smoothstep(1.65, 0.25, yDiff) * uBendPos.w;
            vec2 dir = pDist > 0.001 ? toPlant / pDist : vec2(1.0, 0.0);
            float bendAmt = push * 0.44 * hFrac * hFrac;
            transformed.x += dir.x * bendAmt;
            transformed.z += dir.y * bendAmt;
            transformed.y -= push * 0.14 * hFrac;
          }`,
        );
    };
  };

  // Smooth camera-to-bunny sightline dither fade into tree materials
  const applySightlineFade = (mat: THREE.MeshStandardMaterial) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCamPos = uCamPos;
      shader.uniforms.uPlayerPos = uPlayerPos;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vTreeWorldPos;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          #ifdef USE_INSTANCING
            vTreeWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          #else
            vTreeWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          #endif`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uCamPos;
          uniform vec3 uPlayerPos;
          varying vec3 vTreeWorldPos;`,
        )
        .replace(
          '#include <dithering_fragment>',
          `vec3 seg = uPlayerPos - uCamPos;
          float segLenSq = max(0.001, dot(seg, seg));
          float tProj = clamp(dot(vTreeWorldPos - uCamPos, seg) / segLenSq, 0.0, 1.0);
          if (tProj > 0.04 && tProj < 0.94) {
            vec3 closest = uCamPos + seg * tProj;
            float dLine = length(vTreeWorldPos - closest);
            float visibility = smoothstep(0.9, 2.7, dLine);
            if (visibility < 0.97) {
              float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
              if (visibility < noise) discard;
            }
          }
          #include <dithering_fragment>`,
        );
    };
  };

  // ---------------------------------------------------------------------------
  // 0. Painterly Gradient Sky Dome & Soft Sunlit Clouds
  // ---------------------------------------------------------------------------
  const skyDomeGeo = trackGeo(new THREE.SphereGeometry(265, 36, 24));
  const skyDomeMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(35, 52, 28).normalize() },
        uTime,
        uTop: { value: new THREE.Color('#6fa8e0') },
        uMid: { value: new THREE.Color('#a9d0ef') },
        uHor: { value: new THREE.Color('#f3ecd8') },
        uSunCol: { value: new THREE.Color('#fff2d0') },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir, uTop, uMid, uHor, uSunCol;
        uniform float uTime;
        varying vec3 vWorldDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
        void main() {
          vec3 d = normalize(vWorldDir);
          float h = d.y;
          vec3 col = mix(uHor, uMid, smoothstep(-0.02, 0.22, h));
          col = mix(col, uTop, smoothstep(0.18, 0.8, h));
          float sunDot = max(dot(d, uSunDir), 0.0);
          col += uSunCol * (pow(sunDot, 900.0) * 8.0 + pow(sunDot, 18.0) * 0.35 + pow(sunDot, 3.0) * 0.08);
          vec2 cp = d.xz / (h + 0.18) * 1.3 + vec2(uTime * 0.006, 0.0);
          float c = smoothstep(0.52, 0.78, fbm(cp)) * smoothstep(0.03, 0.3, h);
          col = mix(col, vec3(1.0, 0.985, 0.96), c * 0.5);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  group.add(skyDome);

  const cloudGroups: Array<{ group: THREE.Group; speed: number; baseX: number; baseZ: number }> = [];
  const cloudMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0,
      emissive: 0xeef3ff,
      emissiveIntensity: 0.5,
    }),
  );
  const puffGeo = trackGeo(new THREE.SphereGeometry(2.9, 28, 20));
  for (let i = 0; i < 16; i++) {
    const cg = new THREE.Group();
    const angle = (i / 16) * Math.PI * 2;
    const dist = 62 + (i % 3) * 38;
    const cx = Math.cos(angle) * dist;
    const cz = Math.sin(angle) * dist;
    const puffs = [
      [0, 0, 0, 1.3],
      [2.6, -0.35, 0.4, 0.98],
      [-2.5, -0.4, -0.3, 0.94],
      [1.1, 0.58, -0.5, 0.88],
      [-1.0, 0.45, 0.45, 0.82],
    ];
    puffs.forEach(([px, py, pz, ps]) => {
      const m = new THREE.Mesh(puffGeo, cloudMat);
      m.position.set(px, py, pz);
      m.scale.set(ps * 1.28, ps * 0.72, ps);
      cg.add(m);
    });
    cg.position.set(cx, 40 + (i % 4) * 3.8, cz);
    cg.rotation.y = i * 0.6;
    group.add(cg);
    cloudGroups.push({ group: cg, speed: 0.55 + (i % 3) * 0.22, baseX: cx, baseZ: cz });
  }

  // ---------------------------------------------------------------------------
  // 1. High-Resolution Sculpted Countryside Terrain + 5 Region Tints
  // ---------------------------------------------------------------------------
  const segs = 240;
  const terrainGeo = trackGeo(
    new THREE.PlaneGeometry(WORLD_MESH_SIZE, WORLD_MESH_SIZE, segs, segs),
  );
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const groundMix = new Float32Array(posAttr.count * 2); // x: dirt path/bank, y: cobblestone
  const rockMix = new Float32Array(posAttr.count); // A/B 'New' grass: rocky ground on the grey ridge

  const grassVillage = new THREE.Color('#6ec05b');
  const villageCobble = new THREE.Color('#dfd3be');
  const grassMeadow = new THREE.Color('#b6d64b');
  const meadowGolden = new THREE.Color('#d2da52');
  const grassWoods = new THREE.Color('#2d5f41');
  const woodsMoss = new THREE.Color('#234c34');
  const grassOrchard = new THREE.Color('#77d188');
  const orchardPetal = new THREE.Color('#efb6cc');
  const grassRidge = new THREE.Color('#8084bc');
  const ridgeStone = new THREE.Color('#98a0cb');
  const pathDirt = new THREE.Color('#d4ac76');
  const pathEdge = new THREE.Color('#b69e66');
  const streamSand = new THREE.Color('#c2a57a');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);

    const region = getRegionAt(x, z).id;
    const pathFactor = getPathFactor(x, z);
    const streamDepth = getStreamDepth(x, z);

    const wave = Math.sin(x * 0.13) * Math.cos(z * 0.13) * 0.06;
    const patchNoise = Math.sin(x * 0.19 + 0.7) * Math.cos(z * 0.17 - 0.5) * 0.5 + 0.5;
    if (region === 'woods') {
      tmpColor.copy(grassWoods).lerp(woodsMoss, patchNoise * 0.55);
    } else if (region === 'meadows') {
      tmpColor.copy(grassMeadow).lerp(meadowGolden, patchNoise * 0.42);
    } else if (region === 'orchard') {
      tmpColor.copy(grassOrchard);
      if (patchNoise > 0.62) {
        tmpColor.lerp(orchardPetal, (patchNoise - 0.62) * 1.15);
      }
    } else if (region === 'ridge') {
      tmpColor.copy(grassRidge).lerp(ridgeStone, Math.min(1, Math.max(0, (y - 2.5) * 0.12) + patchNoise * 0.35));
    } else {
      tmpColor.copy(grassVillage);
    }
    if (region !== 'ridge') tintGrassPatch(tmpColor, x, z, region === 'woods' ? 0.5 : 1);
    tmpColor.offsetHSL(wave * 0.12, 0.02, wave * 0.32);

    if (streamDepth > 0.04) {
      tmpColor.lerp(streamSand, Math.min(1, streamDepth * 1.15));
    }
    if (pathFactor > 0.02 && streamDepth < 0.15) {
      const distVillageWell = Math.hypot(x - 0, z - -7);
      const isSquareCobble = distVillageWell < 10.6;
      if (isSquareCobble) {
        tmpColor.lerp(villageCobble, Math.min(1, pathFactor * 0.92));
      } else if (pathFactor < 0.35) {
        tmpColor.lerp(pathEdge, pathFactor / 0.35);
      } else {
        tmpColor.lerp(pathDirt, Math.min(1, (pathFactor - 0.12) * 1.05));
      }
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;

    const bankAmt = THREE.MathUtils.clamp((streamDepth - 0.02) / 0.3, 0, 1);
    let dirtAmt = 0;
    let cobbleAmt = 0;
    if (pathFactor > 0.02 && streamDepth < 0.15) {
      if (Math.hypot(x, z + 7) < 10.6) cobbleAmt = THREE.MathUtils.smoothstep(pathFactor, 0.08, 0.55);
      else dirtAmt = THREE.MathUtils.smoothstep(pathFactor, 0.12, 0.6);
    }
    groundMix[i * 2] = Math.max(dirtAmt, bankAmt);
    groundMix[i * 2 + 1] = cobbleAmt;
    // soft edge: share of ridge ground within ~3 m
    let ridgeN = 0;
    for (let a = 0; a < 8; a++) {
      const ox = Math.cos((a / 8) * Math.PI * 2) * 3, oz = Math.sin((a / 8) * Math.PI * 2) * 3;
      if (getRegionAt(x + ox, z + oz).id === 'ridge') ridgeN++;
    }
    rockMix[i] = (ridgeN + (region === 'ridge' ? 4 : 0)) / 12;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.setAttribute('aGround', new THREE.BufferAttribute(groundMix, 2));
  terrainGeo.setAttribute('aRock', new THREE.BufferAttribute(rockMix, 1));
  terrainGeo.computeVertexNormals();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: materials.grassTurfMap,
      bumpMap: materials.terrainBumpMap,
      bumpScale: 0.065,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  // Blend real dirt-with-pebbles on paths & banks and cobblestones in the square
  // A/B grass test: 0 = Old (clumps + turf map), 1 = New (smooth painterly meadow, rocky ridge)
  const uGrassStyle = { value: 0 };
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uDirtMap = { value: materials.dirtMap };
    shader.uniforms.uCobbleMap = { value: materials.cobbleMap };
    shader.uniforms.uPaintMap = { value: materials.meadowPaintMap };
    shader.uniforms.uRockMap = { value: materials.rockGroundMap };
    shader.uniforms.uGrassStyle = uGrassStyle;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n attribute vec2 aGround;\n varying vec2 vGround;\n attribute float aRock;\n varying float vRock;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vGround = aGround;\n vRock = aRock;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n uniform sampler2D uDirtMap;\n uniform sampler2D uCobbleMap;\n varying vec2 vGround;\n uniform sampler2D uPaintMap;\n uniform sampler2D uRockMap;\n uniform float uGrassStyle;\n varying float vRock;')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vMapUv );
          if (uGrassStyle > 0.5) {
            // two scales of the painted meadow so the soft patches never visibly repeat
            vec3 pa = texture2D(uPaintMap, vMapUv * 0.5).rgb;
            vec3 pb = texture2D(uPaintMap, vMapUv * 0.137 + vec2(0.37, 0.61)).rgb;
            // slightly warmer and softer than the vertex greens alone
            sampledDiffuseColor.rgb = pa * pb * vec3(1.2, 1.16, 1.02);
          }
          diffuseColor *= sampledDiffuseColor;
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uGrassStyle > 0.5) {
          vec3 rockC = texture2D(uRockMap, vMapUv * 0.42).rgb * texture2D(uRockMap, vMapUv * 0.11 + vec2(0.2, 0.7)).rgb * 1.35;
          diffuseColor.rgb = mix(diffuseColor.rgb, rockC, smoothstep(0.25, 0.75, vRock));
        }
        vec3 dirtC = texture2D(uDirtMap, vMapUv).rgb;
        vec3 cobC = texture2D(uCobbleMap, vMapUv * 2.3).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, dirtC, smoothstep(0.08, 0.9, vGround.x));
        diffuseColor.rgb = mix(diffuseColor.rgb, cobC * vec3(0.9, 0.86, 0.8), smoothstep(0.05, 0.8, vGround.y));`,
      );
  };
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // ---------------------------------------------------------------------------
  // 2. Winding Babbling Brook + Smooth Stepping Stones & Lily Pads
  // ---------------------------------------------------------------------------
  const streamSteps = 220;
  const across = 12;
  const halfWidth = 4.4;
  const streamPositions: number[] = [];
  const streamDepths: number[] = [];
  const streamIndices: number[] = [];
  for (let i = 0; i <= streamSteps; i++) {
    const z = -WORLD_MESH_SIZE / 2 + (i / streamSteps) * WORLD_MESH_SIZE;
    const cx = getStreamCenterX(z);
    const waterY = getTerrainHeight(cx - 5.5, z) - 0.35;
    for (let j = 0; j <= across; j++) {
      const x = cx + (j / across - 0.5) * 2 * halfWidth;
      streamPositions.push(x, waterY, z);
      streamDepths.push(waterY - getTerrainHeight(x, z));
    }
    if (i < streamSteps) {
      for (let j = 0; j < across; j++) {
        const p = i * (across + 1) + j;
        const q = p + across + 1;
        streamIndices.push(p, q, p + 1, q, q + 1, p + 1);
      }
    }
  }
  const waterGeo = trackGeo(new THREE.BufferGeometry());
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(streamPositions, 3));
  waterGeo.setAttribute('aDepth', new THREE.Float32BufferAttribute(streamDepths, 1));
  waterGeo.setIndex(streamIndices);

  const crossingZ = 22;
  const crossingCenter = getStreamCenterX(crossingZ);
  const stoneSpots: THREE.Vector4[] = [];
  // Rounded, mossy-topped stepping stones (same footprint and height as before)
  const stoneProfile: THREE.Vector2[] = [];
  for (let k = 0; k <= 10; k++) {
    const t = k / 10;
    const r = t < 0.7 ? 0.72 - t * 0.08 : 0.664 - Math.pow((t - 0.7) / 0.3, 2) * 0.32;
    stoneProfile.push(new THREE.Vector2(Math.max(0.02, r), -0.13 + t * 0.26));
  }
  stoneProfile.push(new THREE.Vector2(0, 0.13));
  const stepStoneGeo = trackGeo(new THREE.LatheGeometry(stoneProfile, 28));
  {
    const sp = stepStoneGeo.attributes.position as THREE.BufferAttribute;
    const mossCols = new Float32Array(sp.count * 3);
    const base = new THREE.Color(1, 1, 1);
    const moss = new THREE.Color('#9fbf6a');
    for (let k = 0; k < sp.count; k++) {
      const yy = sp.getY(k);
      const m = THREE.MathUtils.smoothstep(yy, 0.04, 0.13) * (0.55 + 0.45 * Math.sin(sp.getX(k) * 7 + sp.getZ(k) * 5));
      const c = base.clone().lerp(moss, Math.max(0, m));
      mossCols.set([c.r, c.g, c.b], k * 3);
    }
    stepStoneGeo.setAttribute('color', new THREE.BufferAttribute(mossCols, 3));
  }
  const stepStoneMat = trackMat(materials.stone.clone());
  stepStoneMat.vertexColors = true;
  for (let s = -3; s <= 3; s++) {
    const sx = crossingCenter + s * 1.15;
    const sz = crossingZ + Math.sin(s * 1.4) * 0.55;
    const stoneMesh = new THREE.Mesh(stepStoneGeo, stepStoneMat);
    stoneMesh.position.set(sx, getTerrainHeight(crossingCenter - 5.5, sz) - 0.32, sz);
    stoneMesh.rotation.y = s * 0.7;
    stoneMesh.castShadow = true;
    stoneMesh.receiveShadow = true;
    group.add(stoneMesh);
    stoneSpots.push(new THREE.Vector4(sx, sz, 0.7, 1));
  }
  while (stoneSpots.length < 10) stoneSpots.push(new THREE.Vector4(0, 0, 0, 0));

  // Living brook: teal depth colour, scrolling ripples, sky reflection, sun glints & foam
  const brookMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime,
        uSun: { value: new THREE.Vector3(35, 52, 28).normalize() },
        uSky: { value: new THREE.Color('#a9d4e6') },
        uShallow: { value: new THREE.Color('#30a9a4') },
        uDeep: { value: new THREE.Color('#14708a') },
        uFoam: { value: new THREE.Color('#ffffff') },
        uSunCol: { value: new THREE.Color('#fff3d8') },
        uFog: { value: new THREE.Color('#d6e6ea') },
        uFogD: { value: 0.0026 },
        uStones: { value: stoneSpots },
      },
      vertexShader: `
        attribute float aDepth;
        uniform float uTime;
        varying float vDepth;
        varying vec3 vW;
        void main() {
          vDepth = aDepth;
          vec4 w = modelMatrix * vec4(position, 1.0);
          w.y += sin(w.z * 0.9 - uTime * 2.4) * 0.02;
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: `
        uniform float uTime, uFogD;
        uniform vec3 uSun, uSky, uShallow, uDeep, uFoam, uSunCol, uFog;
        uniform vec4 uStones[10];
        varying float vDepth;
        varying vec3 vW;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float wave(vec2 p) {
          float t = uTime;
          return vnoise(p * 0.9 + vec2(0.2, t * 0.55)) * 0.6 + vnoise(p * 2.3 + vec2(t * 0.25, t * 1.1)) * 0.3 + vnoise(p * 5.1 + vec2(0.0, t * 1.8)) * 0.1;
        }
        void main() {
          vec2 p = vW.xz;
          float e = 0.06;
          float h0 = wave(p), hx = wave(p + vec2(e, 0.0)), hz = wave(p + vec2(0.0, e));
          vec3 N = normalize(vec3((h0 - hx) / e * 0.4, 1.0, (h0 - hz) / e * 0.4));
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          float dF = smoothstep(0.0, 0.9, vDepth);
          vec3 col = mix(uShallow, uDeep, dF);
          col = mix(col, uSky, fres * 0.5 + 0.03);
          vec3 R = reflect(-V, N);
          float sp = pow(max(dot(R, uSun), 0.0), 260.0);
          float tw = smoothstep(0.62, 0.92, vnoise(p * 7.0 + vec2(uTime * 2.3, uTime * 3.1)));
          col += uSunCol * sp * (2.5 + tw * 14.0);
          float edge = 1.0 - smoothstep(0.0, 0.2, vDepth + (vnoise(p * 3.0 + vec2(0.0, uTime)) - 0.5) * 0.18);
          float st = 0.0;
          for (int i = 0; i < 10; i++) {
            if (uStones[i].w < 0.5) continue;
            vec2 d = p - uStones[i].xy;
            float r = length(d) - uStones[i].z;
            st = max(st, 1.0 - smoothstep(0.0, 0.6, r + (vnoise(p * 6.0 + vec2(0.0, uTime * 2.5)) - 0.5) * 0.35));
          }
          float foam = clamp(max(edge, st), 0.0, 1.0);
          foam *= smoothstep(0.25, 0.6, vnoise(p * 5.5 + vec2(uTime * 0.4, uTime * 1.6)) + foam * 0.45);
          col = mix(col, uFoam * 1.15, foam);
          float a = mix(0.5, 0.88, dF);
          a = max(a, foam);
          if (vDepth < -0.02) a = 0.0;
          float dist = length(cameraPosition - vW);
          col = mix(col, uFog, 1.0 - exp(-uFogD * uFogD * dist * dist));
          gl_FragColor = vec4(col, a);
        }
      `,
    }),
  );
  const waterMesh = new THREE.Mesh(waterGeo, brookMat);
  waterMesh.renderOrder = 2;
  group.add(waterMesh);

  const lilyGeo = trackGeo(
    new THREE.CylinderGeometry(0.46, 0.46, 0.04, 18, 1, false, 0.2, Math.PI * 1.85),
  );
  const lilyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3ea859, roughness: 0.72 }));
  const lotusGeo = trackGeo(new THREE.SphereGeometry(0.14, 12, 10));
  lotusGeo.scale(1.15, 0.75, 1.15);
  const lotusMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffa8c8, roughness: 0.45 }));
  const lilyPads: Array<{ mesh: THREE.Group; baseY: number; phase: number }> = [];
  [-70, -56, -30, -18, 10, 36, 54, 72].forEach((lz, i) => {
    const lx = getStreamCenterX(lz) + (i % 2 === 0 ? -1.4 : 1.5);
    const ly = getTerrainHeight(getStreamCenterX(lz) - 5.5, lz) - 0.31;
    const lg = new THREE.Group();
    const pad = new THREE.Mesh(lilyGeo, lilyMat);
    lg.add(pad);
    if (i % 2 === 0) {
      const lotus = new THREE.Mesh(lotusGeo, lotusMat);
      lotus.position.set(0.06, 0.1, 0);
      lg.add(lotus);
    }
    lg.position.set(lx, ly, lz);
    lg.rotation.y = i * 1.1;
    group.add(lg);
    lilyPads.push({ mesh: lg, baseY: ly, phase: i * 0.9 });
  });

  // ---------------------------------------------------------------------------
  // 3. Arched Wooden Footbridges (Main Village-Meadows + North Blossom Orchard)
  // ---------------------------------------------------------------------------
  const plankGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.14, 3.65));
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 1.2, 10));
  const segRailGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 4.8, 10));
  segRailGeo.rotateZ(Math.PI / 2);
  const abutmentGeo = trackGeo(new THREE.BoxGeometry(0.75, 0.9, 4.1));

  const buildBridge = (bx: number, bz: number) => {
    const bg = new THREE.Group();
    const baseY = getTerrainHeight(bx - 5.6, bz) + 0.1;
    bg.position.set(bx, baseY, bz);

    for (let i = -8; i <= 8; i++) {
      const t = i / 8;
      const x = t * 5.4;
      const archY = Math.cos(t * Math.PI * 0.5) * 0.68;
      const plank = new THREE.Mesh(plankGeo, materials.woodPlank);
      plank.position.set(x, archY, 0);
      plank.rotation.z = -Math.sin(t * Math.PI * 0.5) * 0.16;
      plank.castShadow = true;
      plank.receiveShadow = true;
      bg.add(plank);
    }
    [-4.6, 0, 4.6].forEach((px) => {
      const t = px / 5.4;
      const archY = Math.cos(t * Math.PI * 0.5) * 0.68;
      [-1.72, 1.72].forEach((pz) => {
        const post = new THREE.Mesh(postGeo, materials.woodTimber);
        post.position.set(px, archY + 0.54, pz);
        post.castShadow = true;
        bg.add(post);
      });
    });

    [-1.72, 1.72].forEach((rz) => {
      const leftRail = new THREE.Mesh(segRailGeo, materials.woodTimber);
      leftRail.position.set(-2.3, 1.32, rz);
      leftRail.rotation.z = 0.12;
      leftRail.castShadow = true;
      const rightRail = new THREE.Mesh(segRailGeo, materials.woodTimber);
      rightRail.position.set(2.3, 1.32, rz);
      rightRail.rotation.z = -0.12;
      rightRail.castShadow = true;
      bg.add(leftRail, rightRail);
    });

    [-5.55, 5.55].forEach((ax) => {
      const ab = new THREE.Mesh(abutmentGeo, materials.stone);
      ab.position.set(ax, -0.25, 0);
      ab.castShadow = true;
      ab.receiveShadow = true;
      bg.add(ab);
    });
    group.add(bg);
  };

  buildBridge(BRIDGE_X, BRIDGE_Z);
  buildBridge(NORTH_BRIDGE_X, NORTH_BRIDGE_Z);

  // ---------------------------------------------------------------------------
  // 4. Storybook Cottages, Home Burrow, Order Board, Regrow Bell & Windmill
  // ---------------------------------------------------------------------------
  let windmillBlades: THREE.Group | null = null;
  let millhouseWheel: THREE.Group | null = null;
  let observatoryTelescope: THREE.Group | null = null;
  let windmillRibbonsGroup: THREE.Group | null = null;
  let marketBasketVisual: THREE.Group | null = null;
  let brookWishVisual: THREE.Group | null = null;
  let woodsRingVisual: THREE.Group | null = null;
  let regrowBellMesh: THREE.Group | null = null;
  let regrowBellSwingTimer = 0;

  const smokePuffs: ChimneySmokePuff[] = [];
  const smokeGeo = trackGeo(new THREE.SphereGeometry(0.28, 12, 10));
  const smokeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );

  const addChimneySmoke = (wx: number, wy: number, wz: number, seed: number) => {
    for (let k = 0; k < 4; k++) {
      const m = new THREE.Mesh(smokeGeo, smokeMat);
      m.position.set(wx, wy + k * 0.65, wz);
      group.add(m);
      smokePuffs.push({
        mesh: m,
        baseX: wx,
        baseY: wy,
        baseZ: wz,
        phase: seed + k * 0.25,
        speed: 0.36 + (seed % 3) * 0.04,
      });
    }
  };

  const flowerboxWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7b4c28, roughness: 0.85 }),
  );
  const flowerRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf46b78, roughness: 0.65 }),
  );
  const flowerGoldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffd84f, roughness: 0.65 }),
  );
  const flowerLeafMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4ca64a, roughness: 0.85 }),
  );

  const buildBurrow = (b: BuildingPlacement) => {
    const g = new THREE.Group();
    const moundMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5fab4d,
        map: materials.grassTurfMap,
        roughness: 0.92,
        metalness: 0,
      }),
    );
    const doorMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x824e2b, roughness: 0.72, metalness: 0.04 }),
    );
    const brassMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe6b84c, roughness: 0.25, metalness: 0.85 }),
    );
    const glowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe49c,
        emissive: 0xffb347,
        emissiveIntensity: 1.35,
        roughness: 0.28,
      }),
    );

    const mound = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(3.85, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      moundMat,
    );
    mound.scale.set(1.15, 0.85, 1.05);
    mound.castShadow = true;
    mound.receiveShadow = true;
    g.add(mound);

    const frame = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.15, 0.18, 14, 28, Math.PI)),
      materials.woodTimber,
    );
    frame.position.set(0, 0.9, 3.6);
    frame.castShadow = true;
    g.add(frame);

    const door = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.05, 1.05, 0.22, 24)),
      doorMat,
    );
    door.rotation.x = Math.PI / 2;
    door.position.set(0, 1.05, 3.55);
    door.castShadow = true;
    g.add(door);

    const knob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 12, 10)), brassMat);
    knob.position.set(0.55, 1.05, 3.72);
    g.add(knob);

    [-2.1, 2.1].forEach((wx) => {
      const winFrame = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.45, 0.08, 10, 18)),
        materials.woodTimber,
      );
      winFrame.position.set(wx, 1.25, 3.05);
      winFrame.rotation.y = wx < 0 ? -0.42 : 0.42;
      const winGlass = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.42, 16)),
        glowMat,
      );
      winGlass.position.set(wx, 1.25, 3.07);
      winGlass.rotation.y = wx < 0 ? -0.42 : 0.42;
      g.add(winFrame, winGlass);
    });

    const chimney = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.38, 0.46, 1.85, 14)),
      materials.stone,
    );
    chimney.position.set(-1.3, 2.75, -0.4);
    chimney.castShadow = true;
    const chimneyRim = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.46, 0.42, 0.22, 14)),
      materials.stone,
    );
    chimneyRim.position.set(-1.3, 3.65, -0.4);
    g.add(chimney, chimneyRim);

    const post = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 1.7, 10)),
      materials.woodTimber,
    );
    post.position.set(1.75, 0.85, 3.8);
    post.castShadow = true;
    g.add(post);

    const lantern = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.4, 0.32)), glowMat);
    lantern.position.set(1.75, 1.65, 3.8);
    g.add(lantern);

    const roofCap = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.3, 0.25, 6)),
      materials.woodTimber,
    );
    roofCap.position.set(1.75, 1.95, 3.8);
    g.add(roofCap);

    const step = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.4, 1.55, 0.18, 18)),
      materials.stone,
    );
    step.position.set(0, 0.08, 4.15);
    step.receiveShadow = true;
    g.add(step);

    // Cozy bunny mailbox & potted wildflowers flanking the burrow entrance
    const mbPost = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.065, 0.075, 1.05, 8)),
      materials.woodTimber,
    );
    mbPost.position.set(-1.95, 0.52, 3.85);
    mbPost.castShadow = true;
    const mbBox = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.38, 0.28, 0.52)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xff8fa3, roughness: 0.55 })),
    );
    mbBox.position.set(-1.95, 1.12, 3.85);
    mbBox.castShadow = true;
    const mbRoof = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.52, 12)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xffb3c1, roughness: 0.55 })),
    );
    mbRoof.rotation.x = Math.PI / 2;
    mbRoof.position.set(-1.95, 1.26, 3.85);
    const mbFlag = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.04, 0.22, 0.1)),
      brassMat,
    );
    mbFlag.position.set(-1.74, 1.24, 3.92);
    g.add(mbPost, mbBox, mbRoof, mbFlag);

    const potMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc96f4b, roughness: 0.8 }));
    const daisyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfff3c4, roughness: 0.6 }));
    [-1.42, 1.42].forEach((px) => {
      const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.16, 0.28, 12)), potMat);
      pot.position.set(px, 0.16, 3.72);
      pot.castShadow = true;
      const bush = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.25, 10, 8)), flowerLeafMat);
      bush.position.set(px, 0.36, 3.72);
      const b1 = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 8, 6)), daisyMat);
      b1.position.set(px - 0.08, 0.52, 3.76);
      const b2 = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 8, 6)), flowerRedMat);
      b2.position.set(px + 0.09, 0.49, 3.69);
      g.add(pot, bush, b1, b2);
    });

    // Unobstructed freestanding front-yard hanging signpost
    const burrowPost = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.065, 0.08, 2.35, 10)),
      materials.woodTimber,
    );
    burrowPost.position.set(1.98, 1.18, 4.18);
    burrowPost.castShadow = true;
    const burrowArm = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.66, 0.1, 0.1)),
      materials.woodTimber,
    );
    burrowArm.position.set(2.55, 2.28, 4.18);
    burrowArm.castShadow = true;
    const burrowSignTex = trackTex(createSignLabelTexture('Home', 'Burrow'));
    const burrowSign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.48, 0.56, 0.1)),
      trackMat(new THREE.MeshStandardMaterial({ map: burrowSignTex, roughness: 0.65 })),
    );
    burrowSign.position.set(2.65, 1.88, 4.18);
    burrowSign.rotation.y = -0.18;
    burrowSign.castShadow = true;
    g.add(burrowPost, burrowArm, burrowSign);

    const burrowWelcomeMat = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.5, 0.07, 0.85)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xf7c96d,
          emissive: 0xd98a2b,
          emissiveIntensity: 0.42,
          roughness: 0.7,
        }),
      ),
    );
    burrowWelcomeMat.position.set(0, 0.18, 4.35);
    g.add(burrowWelcomeMat);

    const y = getTerrainHeight(b.x, b.z);
    g.position.set(b.x, y - 0.15, b.z);
    g.rotation.y = b.rotation;
    const sc = b.scale ?? 1;
    g.scale.setScalar(sc);
    group.add(g);

    const localChim = new THREE.Vector3(-1.3 * sc, 3.85 * sc, -0.4 * sc).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      b.rotation,
    );
    addChimneySmoke(b.x + localChim.x, y - 0.15 + localChim.y, b.z + localChim.z, 0.15);

    // Cozy rounded flagstone stepping-stone path from Home Burrow to Cloverfield Square + Garden spur
    const stepStoneGeo = trackGeo(new THREE.CylinderGeometry(0.54, 0.62, 0.1, 14));
    const stepStoneMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc9c2b2, roughness: 0.9 }),
    );
    const stepCoords: Array<[number, number, number]> = [
      [0.0, 11.4, 1.05],
      [0.32, 9.8, 0.92],
      [-0.26, 8.2, 1.0],
      [0.24, 6.6, 0.94],
      [-0.22, 5.0, 1.02],
      [0.2, 3.4, 0.95],
      [-0.18, 1.8, 1.0],
      [0.14, 0.2, 0.96],
      [-0.1, -1.4, 1.04],
      // Side spur leading right to Your Burrow Garden archway
      [-1.75, 13.0, 0.88],
      [-3.35, 14.3, 0.92],
      [-4.85, 15.8, 0.95],
      [-6.05, 17.2, 0.96],
    ];
    stepCoords.forEach(([sx, sz, sscale], idx) => {
      const stone = new THREE.Mesh(stepStoneGeo, stepStoneMat);
      stone.scale.set(sscale * 1.15, 1, sscale * 0.88);
      stone.rotation.y = idx * 0.7;
      stone.position.set(sx, getTerrainHeight(sx, sz) + 0.02, sz);
      stone.receiveShadow = true;
      group.add(stone);
    });
  };


  // ===========================================================================
  // Storybook prop kit: timber framing, 3D windows, shutters, lanterns, barrels,
  // flowerbeds & picket fences (purely visual; collisions are unchanged)
  // ===========================================================================
  const kitBox = (w: number, h: number, d: number) => trackGeo(new THREE.BoxGeometry(w, h, d));
  const kitBeam = (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, t: number, mat: THREE.Material) => {
    const dir = b.clone().sub(a);
    const m = new THREE.Mesh(kitBox(t, dir.length(), t * 0.8), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const kitDarkWood = trackMat(new THREE.MeshStandardMaterial({ color: 0x5e4030, roughness: 0.86, map: materials.woodTimber.map }));
  const kitIron = trackMat(new THREE.MeshStandardMaterial({ color: 0x3e3833, roughness: 0.55, metalness: 0.6 }));
  const kitLanternGlass = trackMat(new THREE.MeshStandardMaterial({ color: 0xffe2a6, emissive: 0xffb24a, emissiveIntensity: 1.6, roughness: 0.3 }));
  const kitHaloMat = trackMat(new THREE.SpriteMaterial({ map: materials.particleSprite, color: 0xffc070, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  const kitStaveTex = trackTex((() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const x = c.getContext('2d')!;
    for (let i = 0; i < 16; i++) {
      const v = (i * 37) % 24 - 12;
      x.fillStyle = `rgb(${146 + v},${98 + v},${56 + v * 0.6})`;
      x.fillRect(i * 16, 0, 16, 128);
      x.fillStyle = 'rgba(55,30,12,0.55)';
      x.fillRect(i * 16, 0, 2, 128);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  })());
  const kitStaveMat = trackMat(new THREE.MeshStandardMaterial({ map: kitStaveTex, roughness: 0.85 }));
  const kitSoilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 1 }));
  const kitFenceMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb48a5e, roughness: 0.85, map: materials.woodPlank.map }));
  const kitBloomMats = [0xf06d8f, 0xffd23f, 0xf7f3ea, 0xb98ae0, 0xff8a4c, 0xe84a5f].map((c) =>
    trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: c, emissiveIntensity: 0.12 })),
  );
  const kitBloomGeo = trackGeo(new THREE.SphereGeometry(0.06, 10, 8));
  const kitLeafGeo = trackGeo(organicBlob(0.09, 2, 0.12, 2.2));
  const kitBarrelGeo = trackGeo(new THREE.LatheGeometry(
    Array.from({ length: 11 }, (_, i) => new THREE.Vector2(0.36 + 0.07 * Math.sin((Math.PI * i) / 10), (i / 10) * 1.0)),
    28,
  ));
  const kitHoopGeo = trackGeo(new THREE.TorusGeometry(0.41, 0.025, 6, 28));
  const kitLidGeo = trackGeo(new THREE.CircleGeometry(0.36, 24));
  let kitSeed = 3;
  const kitRnd = () => ((kitSeed = (kitSeed * 16807) % 2147483647) / 2147483647);
  const kitFlowers = (parent: THREE.Object3D, x: number, y: number, z: number, n: number, spreadX: number, spreadZ = spreadX * 0.4) => {
    for (let i = 0; i < n; i++) {
      const fx = x + (kitRnd() - 0.5) * 2 * spreadX;
      const fz = z + (kitRnd() - 0.5) * 2 * spreadZ;
      const leaf = new THREE.Mesh(kitLeafGeo, flowerLeafMat);
      leaf.position.set(fx, y + 0.03, fz);
      const bl = new THREE.Mesh(kitBloomGeo, kitBloomMats[(kitRnd() * kitBloomMats.length) | 0]);
      bl.position.set(fx, y + 0.08 + kitRnd() * 0.08, fz);
      parent.add(leaf, bl);
    }
  };
  const kitWindow = (parent: THREE.Object3D, x: number, y: number, z: number, ry: number, w: number, h: number, shutterHex: number | null) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    const f = 0.1;
    const d = 0.2;
    const top = new THREE.Mesh(kitBox(w + 2 * f, f, d), kitDarkWood);
    top.position.y = h / 2 + f / 2;
    const sill = new THREE.Mesh(kitBox(w + 2 * f + 0.16, f * 1.2, d + 0.12), kitDarkWood);
    sill.position.set(0, -h / 2 - f / 2, 0.05);
    const l = new THREE.Mesh(kitBox(f, h, d), kitDarkWood);
    l.position.x = -(w / 2 + f / 2);
    const r = l.clone();
    r.position.x = w / 2 + f / 2;
    const mv = new THREE.Mesh(kitBox(0.045, h, 0.06), kitDarkWood);
    mv.position.z = 0.02;
    const mh = new THREE.Mesh(kitBox(w, 0.045, 0.06), kitDarkWood);
    mh.position.set(0, h * 0.08, 0.02);
    g.add(top, sill, l, r, mv, mh);
    if (shutterHex !== null) {
      const sm = trackMat(new THREE.MeshStandardMaterial({ color: shutterHex, roughness: 0.8, map: materials.woodPlank.map }));
      [-1, 1].forEach((side) => {
        const sh = new THREE.Mesh(kitBox(w / 2 + 0.04, h + 0.08, 0.05), sm);
        sh.position.set(side * (w / 2 + f + w / 4 + 0.05), 0, 0.03);
        sh.rotation.y = side * 0.28;
        sh.castShadow = true;
        const brace = new THREE.Mesh(kitBox(w / 2 - 0.06, 0.06, 0.03), kitDarkWood);
        brace.position.set(side * (w / 2 + f + w / 4 + 0.05), h * 0.25, 0.07);
        g.add(sh, brace);
      });
    }
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    parent.add(g);
    return g;
  };
  const kitLantern = (parent: THREE.Object3D, x: number, y: number, z: number, withLight: boolean) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const base = new THREE.Mesh(kitBox(0.2, 0.05, 0.2), kitIron);
    base.position.y = -0.14;
    const glass = new THREE.Mesh(kitBox(0.15, 0.22, 0.15), kitLanternGlass);
    const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.17, 0.13, 4)), kitIron);
    cap.position.y = 0.18;
    cap.rotation.y = Math.PI / 4;
    g.add(base, glass, cap);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b2]) => {
      const bar = new THREE.Mesh(kitBox(0.022, 0.24, 0.022), kitIron);
      bar.position.set(a * 0.085, 0, b2 * 0.085);
      g.add(bar);
    });
    if (withLight) {
      // A soft glow halo reads like light without the per-pixel cost of a real lamp
      const halo = new THREE.Sprite(kitHaloMat);
      halo.scale.set(1.1, 1.1, 1);
      g.add(halo);
    }
    parent.add(g);
    return g;
  };
  const kitBarrel = (parent: THREE.Object3D, x: number, y: number, z: number, s = 1) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    g.rotation.y = kitRnd() * 6;
    const body = new THREE.Mesh(kitBarrelGeo, kitStaveMat);
    body.castShadow = true;
    body.receiveShadow = true;
    const lid = new THREE.Mesh(kitLidGeo, materials.woodPlank);
    lid.rotation.x = -Math.PI / 2;
    lid.position.y = 0.99;
    g.add(body, lid);
    [0.18, 0.8].forEach((hy) => {
      const hoop = new THREE.Mesh(kitHoopGeo, kitIron);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      hoop.scale.setScalar(0.98 + 0.06 * Math.sin(Math.PI * hy));
      g.add(hoop);
    });
    parent.add(g);
    return g;
  };
  const kitFlowerbed = (parent: THREE.Object3D, x: number, y: number, z: number, rx: number, rz: number) => {
    const soil = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1, 24, 10)), kitSoilMat);
    soil.scale.set(rx, 0.14, rz);
    soil.position.set(x, y, z);
    soil.receiveShadow = true;
    parent.add(soil);
    const n = Math.round((rx + rz) * 7);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const st = new THREE.Mesh(kitLeafGeo, materials.stone);
      st.scale.set(1.3, 0.9, 1.3);
      st.position.set(x + Math.cos(a) * rx, y + 0.03, z + Math.sin(a) * rz);
      parent.add(st);
    }
    kitFlowers(parent, x, y + 0.08, z, Math.round(n * 2.2), rx * 0.8, rz * 0.8);
  };
  const kitFence = (parent: THREE.Object3D, pts: Array<[number, number]>, y: number) => {
    const picket = kitBox(0.08, 0.62, 0.04);
    const tip = trackGeo(new THREE.ConeGeometry(0.058, 0.1, 4));
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(2, Math.round(len / 0.22));
      const ang = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
      for (let k = 0; k <= n; k++) {
        const px = ax + ((bx - ax) * k) / n;
        const pz = az + ((bz - az) * k) / n;
        const p = new THREE.Mesh(picket, kitFenceMat);
        p.position.set(px, y + 0.31, pz);
        p.rotation.y = ang;
        p.castShadow = true;
        const t = new THREE.Mesh(tip, kitFenceMat);
        t.position.set(px, y + 0.67, pz);
        t.rotation.y = ang + Math.PI / 4;
        parent.add(p, t);
      }
      [0.2, 0.46].forEach((ry) => kitBeam(parent, new THREE.Vector3(ax, y + ry, az), new THREE.Vector3(bx, y + ry, bz), 0.05, kitFenceMat));
    }
  };
  // Red cap with soft cream spots for the mushroom bakery
  const kitCapTex = trackTex((() => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const x = c.getContext('2d')!;
    const gr = x.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#e8573c'); gr.addColorStop(0.7, '#c93f2c'); gr.addColorStop(1, '#a8331f');
    x.fillStyle = gr;
    x.fillRect(0, 0, 512, 256);
    let sd = 9;
    const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 24; i++) {
      const px = r() * 512, py = 25 + r() * 175, rad = (14 + r() * 16) * (1 - py / 256 * 0.3);
      for (const dx of [-512, 0, 512]) {
        const rg = x.createRadialGradient(px + dx, py, rad * 0.6, px + dx, py, rad);
        rg.addColorStop(0, '#fbf3e4'); rg.addColorStop(1, 'rgba(251,243,228,0)');
        x.fillStyle = rg;
        x.beginPath(); x.ellipse(px + dx, py, rad * 1.6, rad, 0, 0, Math.PI * 2); x.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })());

  const buildCottage = (b: BuildingPlacement) => {
    const g = new THREE.Group();
    const id = b.id;
    const isGarden = id === 'poppy_cottage';
    const isBakery = id === 'hazel_bakery';
    const isExplorer = id === 'oliver_cottage';
    const isMillhouse = id === 'millhouse_loft';
    const isObservatory = id === 'starlight_observatory';

    const thatchMat = trackMat(materials.thatchWarm.clone());
    if (isGarden) {
      thatchMat.color.setHex(0x6fa863);
    } else if (isBakery) {
      thatchMat.color.setHex(0xc4584c);
    } else if (isExplorer) {
      thatchMat.color.setHex(0x3f6b4b);
    } else if (isMillhouse) {
      thatchMat.color.setHex(0xd47644);
    } else if (b.roofColor) {
      const tint = new THREE.Color(b.roofColor);
      thatchMat.color.setHex(0xe5b865).lerp(tint, 0.35);
    }

    const wallMat = isExplorer
      ? trackMat(new THREE.MeshStandardMaterial({ color: 0x875633, roughness: 0.88 }))
      : isObservatory
        ? trackMat(new THREE.MeshStandardMaterial({ color: 0xdce4f5, roughness: 0.78 }))
        : isBakery
          ? trackMat(new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.82 }))
          : isGarden
            ? trackMat(new THREE.MeshStandardMaterial({ color: 0xf7f6e6, roughness: 0.82 }))
            : materials.cottageWall;

    const trimMat = isObservatory
      ? trackMat(new THREE.MeshStandardMaterial({ color: 0x35436e, roughness: 0.75 }))
      : isGarden
        ? trackMat(new THREE.MeshStandardMaterial({ color: 0x4b7748, roughness: 0.78 }))
        : materials.woodTimber;

    const windowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isObservatory ? 0xc7d2fe : 0xffe8a3,
        emissive: isObservatory ? 0x6366f1 : 0xffb84d,
        emissiveIntensity: isObservatory ? 1.1 : 0.92,
        roughness: 0.22,
      }),
    );

    // Deep stone retaining foundation skirt + crisp stone sill so hillside cottages sit rock-solid into the earth
    const plinth = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(5.85, 3.4, 4.85)),
      materials.stone,
    );
    plinth.position.y = -1.16;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    const plinthTrim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(6.1, 0.22, 5.1)),
      materials.stone,
    );
    plinthTrim.position.y = 0.44;
    plinthTrim.receiveShadow = true;
    plinthTrim.castShadow = true;
    g.add(plinth, plinthTrim);

    const walls = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(5.2, 3.0, 4.2)),
      wallMat,
    );
    walls.position.y = 2.02;
    walls.castShadow = true;
    walls.receiveShadow = true;
    g.add(walls);

    // Log-cabin horizontal logs for Oliver's Explorer Den (keeping front door & windows clear)
    if (isExplorer) {
      const logMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f4324, roughness: 0.88 }));
      const fullFrontLogGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 5.42, 10));
      fullFrontLogGeo.rotateZ(Math.PI / 2);
      const cornerFrontLogGeo = trackGeo(new THREE.CylinderGeometry(0.15, 0.15, 0.72, 10));
      cornerFrontLogGeo.rotateZ(Math.PI / 2);
      const sideLogGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 4.42, 10));
      sideLogGeo.rotateX(Math.PI / 2);
      for (let row = 0; row < 6; row++) {
        const ly = 0.72 + row * 0.48;
        // Back wall keeps full horizontal logs
        const bl = new THREE.Mesh(fullFrontLogGeo, logMat);
        bl.position.set(0, ly, -2.08);
        bl.castShadow = true;
        g.add(bl);

        // Front wall: top row spans full width above the porch; lower rows trim corners only so doorway & windows stay clear
        if (row === 5) {
          const fl = new THREE.Mesh(fullFrontLogGeo, logMat);
          fl.position.set(0, ly, 2.08);
          fl.castShadow = true;
          g.add(fl);
        } else {
          [-2.32, 2.32].forEach((cx) => {
            const cl = new THREE.Mesh(cornerFrontLogGeo, logMat);
            cl.position.set(cx, ly, 2.08);
            cl.castShadow = true;
            g.add(cl);
          });
        }

        [-2.58, 2.58].forEach((lx) => {
          const sl = new THREE.Mesh(sideLogGeo, logMat);
          sl.position.set(lx, ly, 0);
          sl.castShadow = true;
          g.add(sl);
        });
      }
    }

    const beamGeo = trackGeo(new THREE.BoxGeometry(0.24, 3.05, 0.24));
    [
      [-2.55, -2.05],
      [2.55, -2.05],
      [-2.55, 2.05],
      [2.55, 2.05],
    ].forEach(([bx, bz]) => {
      const beam = new THREE.Mesh(beamGeo, trimMat);
      beam.position.set(bx, 2.02, bz);
      beam.castShadow = true;
      g.add(beam);
    });
    const crossBeam = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(5.32, 0.18, 4.32)),
      trimMat,
    );
    crossBeam.position.y = 3.45;
    crossBeam.castShadow = true;
    g.add(crossBeam);

    if (isObservatory) {
      // Distinctive Deep Indigo Copper Observatory Dome + Gold Collar + Brass Telescope!
      const domeMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x2c3c73,
          metalness: 0.42,
          roughness: 0.36,
        }),
      );
      const goldMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xf0c24b,
          metalness: 0.78,
          roughness: 0.24,
        }),
      );
      const drum = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(2.68, 2.85, 0.95, 24)),
        trimMat,
      );
      drum.position.y = 3.92;
      drum.castShadow = true;
      const goldCollar = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(2.68, 0.13, 10, 28)),
        goldMat,
      );
      goldCollar.rotation.x = Math.PI / 2;
      goldCollar.position.y = 4.38;
      const dome = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(2.66, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.5)),
        domeMat,
      );
      dome.position.y = 4.36;
      dome.castShadow = true;
      const domeSlit = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.68, 1.5, 2.75)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x161f42, roughness: 0.5 })),
      );
      domeSlit.position.set(0, 5.4, 0.85);
      domeSlit.rotation.x = 0.22;
      g.add(drum, goldCollar, dome, domeSlit);

      // Rotating Brass Sky Telescope protruding from the dome!
      const scopePivot = new THREE.Group();
      scopePivot.position.set(0, 5.45, 0.2);
      const tube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.24, 0.32, 2.9, 16)),
        goldMat,
      );
      tube.rotation.x = Math.PI * 0.32;
      tube.position.set(0, 0.62, 1.18);
      tube.castShadow = true;
      const lensRim = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.28, 0.06, 10, 18)),
        goldMat,
      );
      lensRim.position.set(0, 1.38, 2.38);
      lensRim.rotation.x = Math.PI * 0.32;
      const lensGlass = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.25, 16)),
        trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xa5f3fc,
            emissive: 0x38bdf8,
            emissiveIntensity: 0.95,
          }),
        ),
      );
      lensGlass.position.set(0, 1.4, 2.41);
      lensGlass.rotation.x = -Math.PI * 0.18;
      scopePivot.add(tube, lensRim, lensGlass);
      g.add(scopePivot);
      observatoryTelescope = scopePivot;
    } else if (isExplorer) {
      // Steep woodland A-frame pitched cabin roof
      const gableRoof = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(4.2, 2.95, 4)),
        thatchMat,
      );
      gableRoof.rotation.y = Math.PI / 4;
      gableRoof.scale.set(1.06, 1.0, 0.92);
      gableRoof.position.y = 4.9;
      gableRoof.castShadow = true;
      gableRoof.receiveShadow = true;
      g.add(gableRoof);
    } else if (isBakery) {
      // Hazel's Bakery: thick red-and-white spotted mushroom cap (same rooftop height)
      const capMat = trackMat(new THREE.MeshStandardMaterial({ map: kitCapTex, roughness: 0.7 }));
      const cap = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(4.1, 72, 36, 0, Math.PI * 2, 0, Math.PI * 0.56)),
        capMat,
      );
      cap.scale.set(1.06, 0.62, 0.92);
      cap.position.y = 3.95;
      cap.castShadow = true;
      cap.receiveShadow = true;
      const lip = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(3.95, 0.24, 14, 80)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xc8402c, roughness: 0.7 })),
      );
      lip.rotation.x = Math.PI / 2;
      lip.scale.set(1.06, 0.92, 0.8);
      lip.position.y = 3.5;
      lip.castShadow = true;
      const gills = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(3.95, 64)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xefe0c3, roughness: 1, side: THREE.DoubleSide })),
      );
      gills.rotation.x = Math.PI / 2;
      gills.scale.set(1.06, 0.92, 1);
      gills.position.y = 3.52;
      g.add(cap, lip, gills);
    } else {
      // Standard warm rounded thatch / shingle roof
      const mainRoof = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(2.65, 3.65, 2.65, 20, 4)),
        thatchMat,
      );
      mainRoof.scale.set(1.06, 1.0, 0.9);
      mainRoof.position.y = 4.68;
      mainRoof.castShadow = true;
      mainRoof.receiveShadow = true;
      g.add(mainRoof);

      const eaves = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(3.25, 0.36, 12, 28)),
        thatchMat,
      );
      eaves.rotation.x = Math.PI / 2;
      eaves.scale.set(1.06, 0.88, 1.0);
      eaves.position.y = 3.52;
      eaves.castShadow = true;
      g.add(eaves);

      const roofCap = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(2.68, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45)),
        thatchMat,
      );
      roofCap.scale.set(1.06, 0.62, 0.9);
      roofCap.position.y = 5.65;
      roofCap.castShadow = true;
      g.add(roofCap);
    }

    if (!isObservatory && !isBakery) {
      const dormerBody = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.5, 1.35, 1.35)),
        wallMat,
      );
      dormerBody.position.set(0, 4.25, 2.1);
      dormerBody.castShadow = true;
      const dormerRoof = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(1.35, 1.1, 4)),
        thatchMat,
      );
      dormerRoof.rotation.y = Math.PI / 4;
      dormerRoof.scale.set(1.05, 1.0, 1.15);
      dormerRoof.position.set(0, 5.25, 2.15);
      dormerRoof.castShadow = true;
      const atticWin = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.32, 16)),
        windowMat,
      );
      atticWin.position.set(0, 4.35, 2.79);
      const atticTrim = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.33, 0.055, 8, 18)),
        trimMat,
      );
      atticTrim.position.set(0, 4.35, 2.78);
      g.add(dormerBody, dormerRoof, atticWin, atticTrim);
    }

    const doorArch = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.58, 0.58, 0.2, 18)),
      materials.woodTimber,
    );
    doorArch.rotation.x = Math.PI / 2;
    doorArch.position.set(0, 2.05, 2.13);
    const doorRect = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.16, 1.65, 0.2)),
      materials.woodTimber,
    );
    doorRect.position.set(0, 1.25, 2.13);
    const doorFrame = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.62, 0.09, 10, 18, Math.PI)),
      materials.woodPlank,
    );
    doorFrame.position.set(0, 2.05, 2.16);
    const doorKnob = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.08, 10, 8)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xe6b84c, metalness: 0.85, roughness: 0.25 })),
    );
    doorKnob.position.set(0.35, 1.35, 2.26);
    g.add(doorArch, doorRect, doorFrame, doorKnob);

    const doorMat = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.5, 0.08, 0.85)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xf7c96d,
          emissive: 0xd98a2b,
          emissiveIntensity: 0.46,
          roughness: 0.65,
        }),
      ),
    );
    doorMat.position.set(0, 0.05, 3.25);
    g.add(doorMat);

    const winGeo = trackGeo(new THREE.BoxGeometry(0.86, 0.86, 0.14));
    const boxGeo = trackGeo(new THREE.BoxGeometry(1.02, 0.22, 0.34));
    const blossomGeo = trackGeo(new THREE.SphereGeometry(0.11, 8, 6));
    [-1.48, 1.48].forEach((wx) => {
      const win = new THREE.Mesh(winGeo, windowMat);
      win.position.set(wx, 2.15, 2.12);
      const sill = new THREE.Mesh(boxGeo, flowerboxWoodMat);
      sill.position.set(wx, 1.62, 2.26);
      sill.castShadow = true;
      g.add(win, sill);

      [-0.3, 0, 0.3].forEach((ox, idx) => {
        const fl = new THREE.Mesh(
          blossomGeo,
          idx === 1 ? flowerGoldMat : flowerRedMat,
        );
        fl.position.set(wx + ox, 1.79, 2.28);
        const lf = new THREE.Mesh(blossomGeo, flowerLeafMat);
        lf.scale.set(1.2, 0.7, 1.0);
        lf.position.set(wx + ox * 0.7, 1.74, 2.24);
        g.add(fl, lf);
      });
    });

    const chimney = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.82, 2.4, 0.82)),
      materials.stone,
    );
    chimney.position.set(1.6, isBakery ? 5.9 : 5.0, -0.8);
    chimney.castShadow = true;
    const chimneyCap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.98, 0.22, 0.98)),
      materials.stone,
    );
    chimneyCap.position.set(1.6, isBakery ? 7.12 : 6.22, -0.8);
    g.add(chimney, chimneyCap);

    if (!isObservatory) {
      const shutterHex = isGarden ? 0x6f9a5a : isBakery ? 0x5f8fbf : isExplorer ? 0x8a5a3a : isMillhouse ? 0xc95b4a : 0x6f9cc4;
      const fz = 2.16;
      const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      if (!isExplorer) {
        // half-timber framing on front and sides, kept clear of door & windows
        kitBeam(g, V3(-2.55, 1.5, fz), V3(-0.78, 1.5, fz), 0.13, trimMat);
        kitBeam(g, V3(0.78, 1.5, fz), V3(2.55, 1.5, fz), 0.13, trimMat);
        [-1, 1].forEach((sd) => {
          kitBeam(g, V3(sd * 0.78, 0.6, fz), V3(sd * 0.78, 3.4, fz), 0.14, trimMat);
          kitBeam(g, V3(sd * 2.05, 0.62, fz), V3(sd * 2.5, 1.45, fz), 0.1, trimMat);
          kitBeam(g, V3(sd * 0.85, 0.62, fz), V3(sd * 1.3, 1.45, fz), 0.1, trimMat);
          const sx = sd * 2.64;
          kitBeam(g, V3(sx, 1.5, -2.05), V3(sx, 1.5, 2.05), 0.13, trimMat);
          kitBeam(g, V3(sx, 0.6, 0), V3(sx, 3.4, 0), 0.14, trimMat);
          kitBeam(g, V3(sx, 1.5, -2.0), V3(sx, 3.4, -0.1), 0.1, trimMat);
          kitBeam(g, V3(sx, 1.5, 2.0), V3(sx, 3.4, 0.1), 0.1, trimMat);
          kitBeam(g, V3(sx, 0.6, -1.95), V3(sx, 1.45, -0.15), 0.1, trimMat);
          kitBeam(g, V3(sx, 0.6, 1.95), V3(sx, 1.45, 0.15), 0.1, trimMat);
          // side windows
          kitWindow(g, sd * 2.66, 2.2, -1.0, sd * Math.PI / 2, 0.62, 0.7, shutterHex);
          const sp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.7, 0.08)), windowMat);
          sp.position.set(sd * 2.6, 2.2, -1.0);
          sp.rotation.y = sd * Math.PI / 2;
          g.add(sp);
        });
      }
      // 3D frames, mullions & shutters around the two front windows
      [-1.48, 1.48].forEach((wx) => kitWindow(g, wx, 2.15, 2.2, 0, 0.86, 0.86, shutterHex));
      // stone doorstep, wall lantern with warm light, flowers in the existing boxes
      const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.7, 0.16, 0.55)), materials.stone);
      step.position.set(0, 0.5, 2.62);
      step.castShadow = true;
      step.receiveShadow = true;
      g.add(step);
      kitLantern(g, 0.95, 2.2, 2.42, true);
      const bracket = new THREE.Mesh(kitBox(0.05, 0.05, 0.3), kitIron);
      bracket.position.set(0.95, 2.42, 2.28);
      g.add(bracket);
      [-1.48, 1.48].forEach((wx) => kitFlowers(g, wx, 1.68, 2.27, 6, 0.42, 0.06));
      // grounded clutter: barrels, flowerbeds and a little picket fence
      kitBarrel(g, 3.4, 0, 1.45, 0.82);
      kitBarrel(g, 3.5, 0, 0.5, 0.68);
      kitFlowerbed(g, -3.6, 0.04, 1.2, 0.5, 0.9);
      kitFence(g, [[-1.6, 4.0], [-3.4, 3.8], [-4.3, 2.4]], 0);
    }

    // Freestanding timber yard signpost placed clear of awnings, porch roofs, and doorway mat
    const addHangingShopSign = (
      line1: string,
      line2: string,
      side: 'left' | 'right' = 'right',
    ) => {
      const dir = side === 'right' ? 1 : -1;
      const postX = dir * 2.15;
      const postZ = 3.55;
      const post = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.065, 0.085, 3.85, 10)),
        trimMat,
      );
      post.position.set(postX, 0.52, postZ);
      post.castShadow = true;
      const cap = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.1, 8, 8)),
        trimMat,
      );
      cap.position.set(postX, 2.46, postZ);
      const crossArm = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.76, 0.1, 0.1)),
        trimMat,
      );
      crossArm.position.set(postX + dir * 0.68, 2.34, postZ);
      crossArm.castShadow = true;
      const tex = trackTex(createSignLabelTexture(line1, line2));
      const board = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.56, 0.58, 0.1)),
        trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })),
      );
      board.position.set(postX + dir * 0.78, 1.94, postZ);
      board.rotation.y = dir * -0.18;
      board.castShadow = true;
      g.add(post, cap, crossArm, board);
    };

    // -------------------------------------------------------------------------
    // Structure-specific exterior architecture & props (leaving z=3.25 mat open)
    // -------------------------------------------------------------------------
    if (isGarden) {
      // Poppy's Flower Shop: Glass Conservatory Side Wing + Striped Garden Awning + Flower Cart
      addHangingShopSign("Poppy's", 'Flower Shop', 'right');

      const glassMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xd1fae5,
          emissive: 0x6ee7b7,
          emissiveIntensity: 0.22,
          transparent: true,
          opacity: 0.56,
          roughness: 0.15,
        }),
      );
      const wingBase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.9, 2.6, 2.85)),
        materials.stone,
      );
      wingBase.position.set(-3.45, -0.75, -0.2);
      wingBase.castShadow = true;
      const wingGlass = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.68, 1.85, 2.58)),
        glassMat,
      );
      wingGlass.position.set(-3.45, 1.45, -0.2);
      const wingRoof = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(1.75, 1.05, 4)),
        glassMat,
      );
      wingRoof.rotation.y = Math.PI / 4;
      wingRoof.scale.set(0.85, 1.0, 1.18);
      wingRoof.position.set(-3.45, 2.9, -0.2);
      const greenhousePlant = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.55, 10, 8)),
        flowerLeafMat,
      );
      greenhousePlant.position.set(-3.45, 1.15, -0.2);
      g.add(wingBase, wingGlass, wingRoof, greenhousePlant);

      // Green & Cream striped awning
      const awnG = trackMat(new THREE.MeshStandardMaterial({ color: 0x4ca66b, roughness: 0.78 }));
      const awnW = trackMat(new THREE.MeshStandardMaterial({ color: 0xfff8eb, roughness: 0.78 }));
      const awnSlat = trackGeo(new THREE.BoxGeometry(0.52, 0.08, 0.95));
      for (let i = 0; i < 8; i++) {
        const s = new THREE.Mesh(awnSlat, i % 2 === 0 ? awnG : awnW);
        s.position.set(-1.82 + i * 0.52, 2.68, 2.56);
        s.rotation.x = 0.28;
        s.castShadow = true;
        g.add(s);
      }

      // Front flower cart / stand tucked on left (-2.05, 2.65)
      const stand = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.15, 0.62, 0.68)),
        materials.woodPlank,
      );
      stand.position.set(-2.05, 0.52, 2.62);
      stand.castShadow = true;
      g.add(stand);
      const pinkFlowerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.55 }));
      const blueFlowerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.55 }));
      [-2.35, -2.05, -1.75].forEach((fx, idx) => {
        const pot = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.14, 0.11, 0.2, 8)),
          trackMat(new THREE.MeshStandardMaterial({ color: 0xc96f4b, roughness: 0.8 })),
        );
        pot.position.set(fx, 0.93, 2.62);
        const bloom = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(0.17, 8, 6)),
          idx === 0 ? pinkFlowerMat : idx === 1 ? flowerGoldMat : blueFlowerMat,
        );
        bloom.position.set(fx, 1.12, 2.62);
        g.add(pot, bloom);
      });
    } else if (isBakery) {
      // Hazel's Bakery: Striped Berry-Red Awning + Exterior Brick Baker's Oven + Café Bistro Table
      addHangingShopSign("Hazel's", 'Bakery', 'left');

      const awnR = trackMat(new THREE.MeshStandardMaterial({ color: 0xd94e5c, roughness: 0.78 }));
      const awnC = trackMat(new THREE.MeshStandardMaterial({ color: 0xfff3de, roughness: 0.78 }));
      const awnSlat = trackGeo(new THREE.BoxGeometry(0.52, 0.08, 1.0));
      for (let i = 0; i < 8; i++) {
        const s = new THREE.Mesh(awnSlat, i % 2 === 0 ? awnR : awnC);
        s.position.set(-1.82 + i * 0.52, 2.68, 2.58);
        s.rotation.x = 0.28;
        s.castShadow = true;
        g.add(s);
      }

      // Glowing Pastry Display Case under left front window
      const pastryCase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.05, 0.52, 0.45)),
        trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xfef3c7,
            transparent: true,
            opacity: 0.58,
            roughness: 0.15,
          }),
        ),
      );
      pastryCase.position.set(-1.52, 1.15, 2.34);
      const loafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd98a3c, roughness: 0.65 }));
      [-1.72, -1.5, -1.3].forEach((lx) => {
        const loaf = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 8, 6)), loafMat);
        loaf.scale.set(1.3, 0.8, 0.9);
        loaf.position.set(lx, 1.06, 2.34);
        g.add(loaf);
      });
      g.add(pastryCase);

      // Exterior Brick Dome Baker's Oven on +X wall
      const brickMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb4533c, roughness: 0.85 }));
      const ovenBase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.45, 1.1, 1.65)),
        materials.stone,
      );
      ovenBase.position.set(3.25, 0.55, -0.35);
      ovenBase.castShadow = true;
      const ovenDome = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.88, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)),
        brickMat,
      );
      ovenDome.position.set(3.25, 1.08, -0.35);
      ovenDome.castShadow = true;
      const ovenFlue = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 2.6, 12)),
        brickMat,
      );
      ovenFlue.position.set(3.25, 2.85, -0.35);
      ovenFlue.castShadow = true;
      const ember = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.28, 12)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xff9233, emissive: 0xff5a1f, emissiveIntensity: 1.5 })),
      );
      ember.rotation.y = Math.PI / 2;
      ember.position.set(4.02, 1.25, -0.35);
      g.add(ovenBase, ovenDome, ovenFlue, ember);

      // Cozy front bistro table + stools at (2.08, 2.7)
      const bistroTop = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 16)),
        materials.woodPlank,
      );
      bistroTop.position.set(2.08, 0.82, 2.68);
      const bistroLeg = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 0.78, 10)),
        materials.woodTimber,
      );
      bistroLeg.position.set(2.08, 0.42, 2.68);
      const miniTart = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.16, 0.14, 0.08, 12)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 })),
      );
      miniTart.position.set(2.08, 0.9, 2.68);
      g.add(bistroTop, bistroLeg, miniTart);
    } else if (isExplorer) {
      // Oliver's Explorer Den: Timber Porch Canopy + Crates & Trail Barrel + Giant Toadstools
      addHangingShopSign("Oliver's", 'Explorer Den', 'right');

      const porchDeck = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.8, 0.25, 0.95)),
        materials.woodPlank,
      );
      porchDeck.position.set(0, 0.42, 2.52);
      porchDeck.receiveShadow = true;
      const porchRoof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.95, 0.14, 1.15)),
        thatchMat,
      );
      porchRoof.position.set(0, 2.72, 2.62);
      porchRoof.rotation.x = 0.22;
      porchRoof.castShadow = true;
      [-1.72, 1.72].forEach((px) => {
        const post = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 2.35, 10)),
          materials.woodTimber,
        );
        post.position.set(px, 1.62, 2.92);
        post.castShadow = true;
        g.add(post);
      });
      g.add(porchDeck, porchRoof);

      // Stacked explorer crates & trail barrel at right front
      const crate1 = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.68, 0.56, 0.68)),
        materials.woodPlank,
      );
      crate1.position.set(2.1, 0.52, 2.48);
      crate1.rotation.y = 0.18;
      crate1.castShadow = true;
      const barrel = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.32, 0.3, 0.72, 12)),
        materials.woodTimber,
      );
      barrel.position.set(-2.05, 0.58, 2.48);
      barrel.castShadow = true;
      g.add(crate1, barrel);

      // Decorative giant woodland toadstools on left flank
      const capMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6495c, roughness: 0.62 }));
      const stemMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfff3dc, roughness: 0.8 }));
      [
        [-3.05, 0.9, 1.0],
        [-3.45, 0.25, 0.68],
      ].forEach(([mx, mz, ms]) => {
        const st = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.16 * ms, 0.22 * ms, 0.65 * ms, 10)),
          stemMat,
        );
        st.position.set(mx, 0.32 * ms, mz);
        const cp = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(0.55 * ms, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)),
          capMat,
        );
        cp.position.set(mx, 0.64 * ms, mz);
        cp.castShadow = true;
        g.add(st, cp);
      });
    } else if (isMillhouse) {
      // Windmill Millhouse: Turning Side Timber Wheel + Loft Grain Pulley + Burlap Flour Sacks
      addHangingShopSign('Windmill', 'Millhouse', 'left');

      const wheelPivot = new THREE.Group();
      wheelPivot.position.set(2.85, 2.15, 0);
      const rim = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(1.18, 0.1, 10, 24)),
        materials.woodTimber,
      );
      rim.rotation.y = Math.PI / 2;
      wheelPivot.add(rim);
      const spokeGeo = trackGeo(new THREE.BoxGeometry(0.1, 2.32, 0.14));
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.Mesh(spokeGeo, materials.woodPlank);
        sp.rotation.x = (i * Math.PI) / 4;
        wheelPivot.add(sp);
      }
      const hub = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.45, 12)),
        materials.stone,
      );
      hub.rotation.z = Math.PI / 2;
      wheelPivot.add(hub);
      g.add(wheelPivot);
      millhouseWheel = wheelPivot;

      // Overhead loft pulley beam & hanging flour sack
      const pulleyBeam = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.18, 0.18, 1.35)),
        materials.woodTimber,
      );
      pulleyBeam.position.set(0, 5.15, 2.85);
      const sackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6d2ab, roughness: 0.92 }));
      const hangSack = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.28, 10, 8)),
        sackMat,
      );
      hangSack.scale.set(0.9, 1.35, 0.9);
      hangSack.position.set(0, 4.45, 3.32);
      g.add(pulleyBeam, hangSack);

      // Stacked flour sacks & orchard berry crate on front corners
      [
        [1.92, 0.48, 2.52],
        [2.32, 0.44, 2.48],
      ].forEach(([sx, sy, sz]) => {
        const sack = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 10, 8)), sackMat);
        sack.scale.set(1.0, 1.25, 0.85);
        sack.position.set(sx, sy, sz);
        sack.castShadow = true;
        g.add(sack);
      });
    } else if (isObservatory) {
      // Barnaby's Observatory: Stone Stargazing Turret + Starlight Crystal Lantern Posts
      addHangingShopSign("Barnaby's", 'Observatory', 'right');

      const turretMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2c3c73, metalness: 0.38, roughness: 0.4 }));
      const turretBase = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(1.05, 1.22, 6.2, 18)),
        materials.stone,
      );
      turretBase.position.set(-3.05, 0.75, -0.35);
      turretBase.castShadow = true;
      const turretSpire = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(1.22, 1.85, 18)),
        turretMat,
      );
      turretSpire.position.set(-3.05, 4.75, -0.35);
      turretSpire.castShadow = true;
      const finial = new THREE.Mesh(
        trackGeo(new THREE.OctahedronGeometry(0.24, 0)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.2 })),
      );
      finial.position.set(-3.05, 5.85, -0.35);
      g.add(turretBase, turretSpire, finial);

      const starCrystalMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xc4b5fd,
          emissive: 0x8b5cf6,
          emissiveIntensity: 1.35,
          roughness: 0.2,
        }),
      );
      [-1.72, 1.72].forEach((lx) => {
        const post = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 3.15, 10)),
          trimMat,
        );
        post.position.set(lx, 0.2, 2.75);
        post.castShadow = true;
        const orb = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.24, 0)), starCrystalMat);
        orb.position.set(lx, 1.92, 2.75);
        g.add(post, orb);
      });
    }

    const y = getTerrainHeight(b.x, b.z);
    g.position.set(b.x, y - 0.1, b.z);
    g.rotation.y = b.rotation;
    const sc = b.scale ?? 1;
    g.scale.setScalar(sc);
    group.add(g);

    const localChim = new THREE.Vector3(1.6 * sc, 6.45 * sc, -0.8 * sc).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      b.rotation,
    );
    addChimneySmoke(b.x + localChim.x, y - 0.1 + localChim.y, b.z + localChim.z, Math.abs(b.x) * 0.17);
  };

  const buildStall = (b: BuildingPlacement) => {
    const g = new THREE.Group();
    const awningMat1 = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe36b5b, roughness: 0.82 }),
    );
    const awningMat2 = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfff3de, roughness: 0.82 }),
    );

    const counter = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.2, 1.0, 1.3)),
      materials.woodPlank,
    );
    counter.position.y = 0.5;
    counter.castShadow = true;
    counter.receiveShadow = true;
    g.add(counter);

    const poleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 2.5, 10));
    [-1.4, 1.4].forEach((px) => {
      const pole = new THREE.Mesh(poleGeo, materials.woodTimber);
      pole.position.set(px, 1.25, -0.5);
      pole.castShadow = true;
      g.add(pole);
    });

    const slatGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.1, 1.9));
    for (let i = 0; i < 6; i++) {
      const slat = new THREE.Mesh(slatGeo, i % 2 === 0 ? awningMat1 : awningMat2);
      slat.position.set(-1.4 + i * 0.56, 2.45, 0.05);
      slat.rotation.x = 0.25;
      slat.castShadow = true;
      g.add(slat);
    }

    const crate1 = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.85, 0.42, 0.65)),
      materials.woodTimber,
    );
    crate1.position.set(-0.65, 1.21, 0);
    crate1.rotation.y = 0.12;
    crate1.castShadow = true;
    const crate2 = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.75, 0.36, 0.58)),
      materials.woodTimber,
    );
    crate2.position.set(0.55, 1.18, 0.05);
    crate2.rotation.y = -0.18;
    crate2.castShadow = true;
    g.add(crate1, crate2);

    // Quest reward: overflowing crisp carrots in baskets when 'market_restock' completes!
    const restockGroup = new THREE.Group();
    const cMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xff8224, roughness: 0.4 }));
    const cGeo = trackGeo(new THREE.ConeGeometry(0.09, 0.34, 8));
    cGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const c = new THREE.Mesh(cGeo, cMat);
      c.position.set(-0.7 + (i % 3) * 0.15, 1.48, (i > 2 ? 0.1 : -0.1));
      c.rotation.y = i * 0.5;
      restockGroup.add(c);
    }
    for (let i = 0; i < 5; i++) {
      const c = new THREE.Mesh(cGeo, cMat);
      c.position.set(0.45 + (i % 3) * 0.14, 1.42, (i > 2 ? 0.1 : -0.05));
      c.rotation.y = -i * 0.6;
      restockGroup.add(c);
    }
    restockGroup.visible = false;
    g.add(restockGroup);
    marketBasketVisual = restockGroup;

    // Crisp "Oliver's Seeds" hanging sign on the front awning of the market stall
    const seedSignTex = trackTex(createSignLabelTexture("Oliver's", 'Seed Shop'));
    const seedSign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.55, 0.52, 0.09)),
      trackMat(new THREE.MeshStandardMaterial({ map: seedSignTex, roughness: 0.65 })),
    );
    seedSign.position.set(0, 2.75, 0.45);
    seedSign.castShadow = true;
    g.add(seedSign);

    // Storybook dressing: plank front, scalloped awning edge, produce crates & baskets
    {
      const front = new THREE.Mesh(kitBox(3.25, 0.95, 0.06), materials.woodPlank);
      front.position.set(0, 0.5, 0.68);
      front.castShadow = true;
      const topBoard = new THREE.Mesh(kitBox(3.45, 0.09, 1.45), kitDarkWood);
      topBoard.position.set(0, 1.02, 0);
      g.add(front, topBoard);
      for (let i = 0; i < 14; i++) {
        const sc = new THREE.Mesh(
          trackGeo(new THREE.CircleGeometry(0.115, 14, Math.PI, Math.PI)),
          trackMat(new THREE.MeshStandardMaterial({ color: i % 2 ? 0xfdf6ec : 0xd9452f, roughness: 0.9, side: THREE.DoubleSide })),
        );
        sc.position.set(-1.5 + i * 0.23, 2.38, 1.0);
        g.add(sc);
      }
      const produce = [
        { geo: trackGeo(new THREE.SphereGeometry(0.075, 14, 10)), mat: trackMat(new THREE.MeshPhysicalMaterial({ color: 0xd63a2a, roughness: 0.35, clearcoat: 0.6 })) },
        { geo: trackGeo(organicBlob(0.13, 3, 0.1, 5.5)), mat: trackMat(new THREE.MeshStandardMaterial({ color: 0x9ccf6a, roughness: 0.7 })) },
      ];
      const crateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb48552, roughness: 0.85, map: materials.woodPlank.map }));
      [[-1.1, 1.45, 0], [1.2, 1.35, 1]].forEach(([cx, cz, kind]) => {
        const cr = new THREE.Mesh(kitBox(0.6, 0.42, 0.6), crateMat);
        cr.position.set(cx, 0.21, cz);
        cr.castShadow = true;
        g.add(cr);
        for (let k = 0; k < 9; k++) {
          const p = produce[kind];
          const m = new THREE.Mesh(p.geo, p.mat);
          m.position.set(cx + ((k % 3) - 1) * 0.17, 0.46 + (kind ? 0.02 : 0), cz + (((k / 3) | 0) - 1) * 0.17);
          g.add(m);
        }
      });
      const pumpkinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xec8a2a, roughness: 0.6 }));
      [[-1.9, 1.0, 0.26], [-1.75, 1.6, 0.2]].forEach(([px, pz, ps]) => {
        const pk = new THREE.Mesh(trackGeo(organicBlob(1, 3, 0.06, 1.7)), pumpkinMat);
        pk.scale.set(ps, ps * 0.72, ps);
        pk.position.set(px, ps * 0.7, pz);
        pk.castShadow = true;
        g.add(pk);
      });
      kitLantern(g, 1.55, 2.0, 0.75, true);
    }
    const y = getTerrainHeight(b.x, b.z);
    g.position.set(b.x, y, b.z);
    g.rotation.y = b.rotation;
    group.add(g);
  };

  const buildWell = (b: BuildingPlacement) => {
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.15, 1.25, 0.95, 20)),
      materials.stone,
    );
    base.position.y = 0.47;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    const waterDisk = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.92, 20)),
      materials.water,
    );
    waterDisk.rotation.x = -Math.PI / 2;
    waterDisk.position.y = 0.72;
    g.add(waterDisk);

    const postGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 1.8, 10));
    [-0.9, 0.9].forEach((px) => {
      const post = new THREE.Mesh(postGeo, materials.woodTimber);
      post.position.set(px, 1.6, 0);
      post.castShadow = true;
      g.add(post);
    });

    const roof = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(1.48, 1.1, 12)),
      materials.thatchWarm,
    );
    roof.position.y = 2.85;
    roof.castShadow = true;
    g.add(roof);

    // Storybook dressing: stacked stone blocks, rim, crank, rope & bucket, lantern
    {
      const blk = trackGeo(new THREE.BoxGeometry(0.46, 0.28, 0.3));
      for (let c = 0; c < 3; c++) {
        for (let i = 0; i < 16; i++) {
          const a = ((i + (c % 2) * 0.5) / 16) * Math.PI * 2;
          const st = new THREE.Mesh(blk, materials.stone);
          st.position.set(Math.cos(a) * 1.24, 0.16 + c * 0.29, Math.sin(a) * 1.24);
          st.rotation.y = -a + Math.PI / 2;
          st.castShadow = true;
          st.receiveShadow = true;
          g.add(st);
        }
      }
      const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.22, 0.13, 10, 40)), materials.stone);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.98;
      rim.castShadow = true;
      const axle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.07, 2.5, 12)), materials.woodTimber);
      axle.rotation.z = Math.PI / 2;
      axle.position.y = 2.2;
      const handle = new THREE.Mesh(kitBox(0.06, 0.32, 0.06), materials.woodTimber);
      handle.position.set(1.3, 2.05, 0.1);
      const rope = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.9, 5)), trackMat(new THREE.MeshStandardMaterial({ color: 0xc8b088, roughness: 1 })));
      rope.position.y = 1.72;
      const bucket = new THREE.Mesh(
        trackGeo(new THREE.LatheGeometry([0.15, 0.18, 0.2, 0.21].map((r, i) => new THREE.Vector2(r, i * 0.09)), 18)),
        trackMat(new THREE.MeshStandardMaterial({ map: kitStaveTex, roughness: 0.85, side: THREE.DoubleSide })),
      );
      bucket.position.y = 1.08;
      g.add(rim, axle, handle, rope, bucket);
      kitLantern(g, -1.0, 2.0, 0.25, true);
    }
    const y = getTerrainHeight(b.x, b.z);
    g.position.set(b.x, y, b.z);
    group.add(g);
  };

  const buildSignpost = (b: BuildingPlacement) => {
    const g = new THREE.Group();
    const post = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.1, 0.12, 2.3, 12)),
      materials.woodTimber,
    );
    post.position.y = 1.15;
    post.castShadow = true;
    g.add(post);

    const signTex1 = trackTex(createSignLabelTexture('Cloverfield', 'Village'));
    const signMat1 = trackMat(
      new THREE.MeshStandardMaterial({ map: signTex1, roughness: 0.78 }),
    );
    const sign1 = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.42, 0.44, 0.11)),
      signMat1,
    );
    sign1.position.set(0.38, 1.92, 0);
    sign1.rotation.y = 0.18;
    sign1.castShadow = true;
    g.add(sign1);

    const signTex2 = trackTex(createSignLabelTexture('Meadows ->'));
    const signMat2 = trackMat(
      new THREE.MeshStandardMaterial({ map: signTex2, roughness: 0.78 }),
    );
    const sign2 = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.32, 0.38, 0.1)),
      signMat2,
    );
    sign2.position.set(-0.32, 1.44, 0);
    sign2.rotation.y = -0.35;
    sign2.castShadow = true;
    g.add(sign2);

    const y = getTerrainHeight(b.x, b.z);
    g.position.set(b.x, y, b.z);
    g.rotation.y = b.rotation;
    group.add(g);
  };

  // Order Board live state & 3D goods exchange pool
  let orderBoardReady = false;
  let orderBoardReadyRibbon: THREE.Group | null = null;
  let orderBoardRingMat: THREE.MeshBasicMaterial | null = null;
  let orderBoardLanternPivot: THREE.Group | null = null;
  let orderBasketGroup: THREE.Group | null = null;
  let orderBasketBounce = 0;
  const orderBasketWorldPos = new THREE.Vector3(6.5, 0.55, -10.5);

  interface DeliveryArcProp {
    group: THREE.Group;
    carrotMesh: THREE.Group;
    goldenMesh: THREE.Group;
    berryMesh: THREE.Group;
    mushroomMesh: THREE.Group;
    cloverMesh: THREE.Group;
    active: boolean;
    delay: number;
    t: number;
    duration: number;
    settleTimer: number;
    startX: number;
    startY: number;
    startZ: number;
    endX: number;
    endY: number;
    endZ: number;
    arcHeight: number;
    spinSpeed: number;
  }

  interface RewardOrbArc {
    mesh: THREE.Mesh;
    active: boolean;
    delay: number;
    t: number;
    duration: number;
    startX: number;
    startY: number;
    startZ: number;
    endX: number;
    endY: number;
    endZ: number;
    arcHeight: number;
  }

  const deliveryProps: DeliveryArcProp[] = [];
  const rewardOrbs: RewardOrbArc[] = [];

  const createOrderSlipTexture = (
    title: string,
    accentHex: string,
    iconType: 'carrot' | 'berry' | 'clover',
  ): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 300;
    const ctx = c.getContext('2d')!;

    // Warm parchment paper
    ctx.fillStyle = '#fff8e2';
    ctx.fillRect(0, 0, 256, 300);
    ctx.strokeStyle = '#d9be8c';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 292);

    // Top colored header band
    ctx.fillStyle = accentHex;
    ctx.fillRect(14, 16, 228, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 128, 35);

    // Cute hand-drawn harvest illustration
    ctx.save();
    ctx.translate(128, 126);
    if (iconType === 'carrot') {
      ctx.fillStyle = '#ff7e26';
      ctx.beginPath();
      ctx.moveTo(0, 44);
      ctx.lineTo(-24, -22);
      ctx.lineTo(24, -22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#9c4008';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#33b558';
      ctx.beginPath();
      ctx.ellipse(-10, -34, 8, 16, -0.35, 0, Math.PI * 2);
      ctx.ellipse(0, -38, 8, 18, 0, 0, Math.PI * 2);
      ctx.ellipse(10, -34, 8, 16, 0.35, 0, Math.PI * 2);
      ctx.fill();
    } else if (iconType === 'berry') {
      ctx.fillStyle = '#d9386a';
      [
        [-16, 6],
        [16, 6],
        [0, 22],
        [-10, -12],
        [10, -12],
      ].forEach(([bx, by]) => {
        ctx.beginPath();
        ctx.arc(bx, by, 15, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = '#40b359';
      ctx.beginPath();
      ctx.ellipse(-14, -30, 14, 7, -0.4, 0, Math.PI * 2);
      ctx.ellipse(14, -30, 14, 7, 0.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#2db85c';
      [
        [-18, -16],
        [18, -16],
        [-18, 16],
        [18, 16],
      ].forEach(([lx, ly]) => {
        ctx.beginPath();
        ctx.arc(lx, ly, 18, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.strokeStyle = '#1b7a3a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.quadraticCurveTo(4, 34, 14, 44);
      ctx.stroke();
    }
    ctx.restore();

    // Cozy handwritten order lines
    ctx.fillStyle = '#755a3b';
    ctx.fillRect(36, 198, 184, 9);
    ctx.fillStyle = '#a38968';
    ctx.fillRect(36, 220, 148, 8);
    ctx.fillRect(36, 240, 168, 8);

    // Small star reward corner
    ctx.fillStyle = '#f5a623';
    ctx.beginPath();
    ctx.arc(212, 260, 16, 0, Math.PI * 2);
    ctx.fill();

    const tex = trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const createCorkTexture = (): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 160;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ba8550';
    ctx.fillRect(0, 0, 256, 160);
    for (let i = 0; i < 650; i++) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 160;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(92,58,28,0.22)' : 'rgba(235,196,144,0.24)';
      ctx.fillRect(x, y, 3 + (i % 4), 2 + (i % 3));
    }
    const tex = trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const buildOrderBoard = (b: BuildingPlacement) => {
    const g = new THREE.Group();

    // Flagstone cobblestone base pad
    const pad = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.78, 1.92, 0.14, 18)),
      materials.stone,
    );
    pad.position.y = 0.06;
    pad.receiveShadow = true;
    g.add(pad);

    // Sturdy carved timber posts & cross-rails
    [-1.08, 1.08].forEach((px) => {
      const p = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.1, 0.12, 2.75, 12)),
        materials.woodTimber,
      );
      p.position.set(px, 1.38, 0);
      p.castShadow = true;
      g.add(p);

      const foot = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.17, 0.21, 0.26, 10)),
        materials.stone,
      );
      foot.position.set(px, 0.16, 0);
      g.add(foot);
    });

    // Outer wooden bulletin frame + corkboard backing
    const frameBack = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.38, 1.48, 0.14)),
      materials.woodTimber,
    );
    frameBack.position.set(0, 1.62, 0);
    frameBack.castShadow = true;
    g.add(frameBack);

    const corkMat = trackMat(
      new THREE.MeshStandardMaterial({ map: createCorkTexture(), roughness: 0.92 }),
    );
    const corkFront = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.14, 1.24, 0.05)),
      corkMat,
    );
    corkFront.position.set(0, 1.62, 0.065);
    g.add(corkFront);

    // Readable header sign: "VILLAGE ORDERS"
    const headerTex = trackTex(createSignLabelTexture('VILLAGE ORDERS', 'Deliver Harvest Goods'));
    const headerSign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.18, 0.54, 0.12)),
      trackMat(new THREE.MeshStandardMaterial({ map: headerTex, roughness: 0.5 })),
    );
    headerSign.position.set(0, 2.52, 0.08);
    headerSign.castShadow = true;
    g.add(headerSign);

    // Pitched cozy shingle roof over the bulletin board
    const roofSlopeL = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.68, 0.14, 0.68)),
      materials.thatchWarm,
    );
    roofSlopeL.position.set(0, 2.98, 0.22);
    roofSlopeL.rotation.x = 0.44;
    roofSlopeL.castShadow = true;
    const roofSlopeR = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.68, 0.14, 0.68)),
      materials.thatchWarm,
    );
    roofSlopeR.position.set(0, 2.98, -0.22);
    roofSlopeR.rotation.x = -0.44;
    roofSlopeR.castShadow = true;
    const ridgeBeam = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 2.74, 10)),
      materials.woodTimber,
    );
    ridgeBeam.rotation.z = Math.PI / 2;
    ridgeBeam.position.set(0, 3.13, 0);
    g.add(roofSlopeL, roofSlopeR, ridgeBeam);

    // Hanging warm brass lantern on right eaves
    const hookBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.45, 0.06, 0.06)),
      materials.woodTimber,
    );
    hookBar.position.set(1.25, 2.66, 0.18);
    g.add(hookBar);

    const lanternPivot = new THREE.Group();
    lanternPivot.position.set(1.42, 2.64, 0.18);
    const lanternCap = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.15, 0.14, 8)),
      materials.woodTimber,
    );
    lanternCap.position.y = -0.14;
    const lanternGlass = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.11, 0.09, 0.24, 10)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffe49c,
          emissive: 0xffb338,
          emissiveIntensity: 0.9,
          roughness: 0.25,
        }),
      ),
    );
    lanternGlass.position.y = -0.3;
    lanternPivot.add(lanternCap, lanternGlass);
    g.add(lanternPivot);
    orderBoardLanternPivot = lanternPivot;

    // Three illustrated pinned parchment order slips + colored pushpins
    const slipSpecs: Array<{
      x: number;
      y: number;
      rot: number;
      title: string;
      accent: string;
      pinColor: number;
      icon: 'carrot' | 'berry' | 'clover';
    }> = [
      { x: -0.66, y: 1.64, rot: 0.06, title: 'BAKERY', accent: '#e07a22', pinColor: 0xe6455d, icon: 'carrot' },
      { x: 0.0, y: 1.6, rot: -0.03, title: 'GARDEN', accent: '#d64579', pinColor: 0x2fb85d, icon: 'berry' },
      { x: 0.66, y: 1.65, rot: -0.07, title: 'VILLAGE', accent: '#2da05e', pinColor: 0xf5b324, icon: 'clover' },
    ];
    const slipGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.68, 0.025));
    const pinGeo = trackGeo(new THREE.SphereGeometry(0.042, 10, 8));
    slipSpecs.forEach((s) => {
      const slipTex = createOrderSlipTexture(s.title, s.accent, s.icon);
      const slip = new THREE.Mesh(
        slipGeo,
        trackMat(new THREE.MeshStandardMaterial({ map: slipTex, roughness: 0.85 })),
      );
      slip.position.set(s.x, s.y, 0.105);
      slip.rotation.z = s.rot;
      const pin = new THREE.Mesh(
        pinGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: s.pinColor, roughness: 0.35 })),
      );
      pin.position.set(s.x, s.y + 0.28, 0.13);
      g.add(slip, pin);
    });

    // Woven Wicker Delivery Basket sitting right in front-right of the board
    const basketGroup = new THREE.Group();
    basketGroup.position.set(0.68, 0.13, 0.62);
    const wickerMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc98c44, roughness: 0.88 }),
    );
    const wickerDarkMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x996228, roughness: 0.9 }),
    );
    const clothMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe85a68, roughness: 0.8 }),
    );
    const basketBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.46, 0.34, 0.44, 16)),
      wickerMat,
    );
    basketBody.position.y = 0.22;
    basketBody.castShadow = true;
    const basketRim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.46, 0.055, 10, 20)),
      wickerDarkMat,
    );
    basketRim.rotation.x = Math.PI / 2;
    basketRim.position.y = 0.44;
    const basketCloth = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.43, 0.42, 0.08, 16)),
      clothMat,
    );
    basketCloth.position.y = 0.4;
    const basketInterior = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.41, 16)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x7a4a1c, roughness: 0.95 })),
    );
    basketInterior.rotation.x = -Math.PI / 2;
    basketInterior.position.y = 0.445;

    [-0.44, 0.44].forEach((hx) => {
      const handle = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.11, 0.03, 8, 12, Math.PI)),
        wickerDarkMat,
      );
      handle.position.set(hx, 0.44, 0);
      handle.rotation.y = Math.PI / 2;
      basketGroup.add(handle);
    });
    basketGroup.add(basketBody, basketRim, basketCloth, basketInterior);
    g.add(basketGroup);
    orderBasketGroup = basketGroup;

    // Small decorative wooden harvest crate on front-left side
    const crate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.62, 0.44, 0.5)),
      materials.woodPlank,
    );
    crate.position.set(-0.74, 0.34, 0.56);
    crate.rotation.y = 0.26;
    crate.castShadow = true;
    g.add(crate);

    // Golden Ready-to-Deliver Ribbon & Star Badge (glows when player can deliver an order!)
    const readyRibbon = new THREE.Group();
    readyRibbon.position.set(0, 3.45, 0.14);
    const starBadge = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.24, 0)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffd94a,
          emissive: 0xffaa18,
          emissiveIntensity: 0.85,
          roughness: 0.2,
          metalness: 0.35,
        }),
      ),
    );
    const starHalo = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.36, 0.035, 8, 20)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffe478,
          transparent: true,
          opacity: 0.75,
        }),
      ),
    );
    readyRibbon.add(starBadge, starHalo);
    readyRibbon.visible = false;
    g.add(readyRibbon);
    orderBoardReadyRibbon = readyRibbon;

    // Subtle ground highlight ring
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb324,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    orderBoardRingMat = ringMat;
    const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(1.86, 2.08, 28)), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);

    const y = getTerrainHeight(b.x, b.z);
    g.position.set(b.x, y, b.z);
    g.rotation.y = b.rotation;
    group.add(g);

    // Compute world-space coordinates of the woven delivery basket center
    g.updateMatrixWorld(true);
    orderBasketWorldPos.set(0.68, 0.56, 0.62).applyMatrix4(g.matrixWorld);

    // Pre-build zero-GC 3D goods exchange props pool (up to 10 flying goods + 8 golden reward orbs)
    const propCarrotBodyGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.36, 10));
    const propCarrotLeafGeo = trackGeo(new THREE.ConeGeometry(0.08, 0.16, 7));
    const propBerryGeo = trackGeo(new THREE.SphereGeometry(0.09, 10, 8));
    const propMushCapGeo = trackGeo(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const propMushStemGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.07, 0.16, 8));
    const propCloverLeafGeo = trackGeo(new THREE.CircleGeometry(0.09, 10));
    const rewardOrbGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));

    const propCarrotMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xff7b1c, roughness: 0.45 }));
    const propGoldenMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd23f,
        emissive: 0xd98a16,
        emissiveIntensity: 0.45,
        metalness: 0.45,
        roughness: 0.25,
      }),
    );
    const propGreenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x32b858, roughness: 0.55 }));
    const propBerryMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9386a, roughness: 0.4 }));
    const propMushCapMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd94436, roughness: 0.5 }));
    const propMushStemMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf7ecd8, roughness: 0.7 }));
    const propCloverMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3ce072,
        emissive: 0x1a9942,
        emissiveIntensity: 0.35,
        side: THREE.DoubleSide,
      }),
    );
    const rewardOrbMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe46b,
      }),
    );

    const makeCarrotMesh = (mat: THREE.Material) => {
      const cg = new THREE.Group();
      const body = new THREE.Mesh(propCarrotBodyGeo, mat);
      body.rotation.x = Math.PI;
      const leaf = new THREE.Mesh(propCarrotLeafGeo, propGreenMat);
      leaf.position.y = 0.22;
      cg.add(body, leaf);
      return cg;
    };

    const makeBerryMesh = () => {
      const bg = new THREE.Group();
      [
        [-0.07, 0, 0.04],
        [0.07, 0, 0.04],
        [0, 0.06, -0.05],
      ].forEach(([bx, by, bz]) => {
        const s = new THREE.Mesh(propBerryGeo, propBerryMat);
        s.position.set(bx, by, bz);
        bg.add(s);
      });
      return bg;
    };

    const makeMushroomMesh = () => {
      const mg = new THREE.Group();
      const stem = new THREE.Mesh(propMushStemGeo, propMushStemMat);
      stem.position.y = -0.04;
      const cap = new THREE.Mesh(propMushCapGeo, propMushCapMat);
      cap.position.y = 0.02;
      mg.add(stem, cap);
      return mg;
    };

    const makeCloverMesh = () => {
      const clg = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2;
        const leaf = new THREE.Mesh(propCloverLeafGeo, propCloverMat);
        leaf.rotation.x = -Math.PI / 2;
        leaf.position.set(Math.cos(ang) * 0.075, 0, Math.sin(ang) * 0.075);
        clg.add(leaf);
      }
      return clg;
    };

    for (let i = 0; i < 10; i++) {
      const propGroup = new THREE.Group();
      const carrotMesh = makeCarrotMesh(propCarrotMat);
      const goldenMesh = makeCarrotMesh(propGoldenMat);
      const berryMesh = makeBerryMesh();
      const mushroomMesh = makeMushroomMesh();
      const cloverMesh = makeCloverMesh();
      propGroup.add(carrotMesh, goldenMesh, berryMesh, mushroomMesh, cloverMesh);
      propGroup.visible = false;
      group.add(propGroup);
      deliveryProps.push({
        group: propGroup,
        carrotMesh,
        goldenMesh,
        berryMesh,
        mushroomMesh,
        cloverMesh,
        active: false,
        delay: 0,
        t: 0,
        duration: 0.6,
        settleTimer: 0,
        startX: 0,
        startY: 0,
        startZ: 0,
        endX: 0,
        endY: 0,
        endZ: 0,
        arcHeight: 1.8,
        spinSpeed: 5,
      });
    }

    for (let i = 0; i < 8; i++) {
      const orb = new THREE.Mesh(rewardOrbGeo, rewardOrbMat);
      orb.visible = false;
      group.add(orb);
      rewardOrbs.push({
        mesh: orb,
        active: false,
        delay: 0,
        t: 0,
        duration: 0.55,
        startX: 0,
        startY: 0,
        startZ: 0,
        endX: 0,
        endY: 0,
        endZ: 0,
        arcHeight: 1.6,
      });
    }
  };

  const setOrderBoardReady = (ready: boolean) => {
    orderBoardReady = ready;
    if (orderBoardReadyRibbon) {
      orderBoardReadyRibbon.visible = ready;
    }
  };

  const playOrderDeliveryExchange = (fromPos: THREE.Vector3, items: CollectibleType[]) => {
    const count = Math.min(deliveryProps.length, Math.max(1, items.length));
    for (let i = 0; i < deliveryProps.length; i++) {
      const p = deliveryProps[i];
      if (i >= count) {
        p.active = false;
        p.group.visible = false;
        continue;
      }
      const kind = items[i] ?? 'carrot';
      p.carrotMesh.visible = kind === 'carrot';
      p.goldenMesh.visible = kind === 'golden_carrot';
      p.berryMesh.visible = kind === 'berry';
      p.mushroomMesh.visible = kind === 'mushroom';
      p.cloverMesh.visible = kind === 'clover';

      const spreadAngle = (i / count) * Math.PI * 2;
      const spreadR = 0.08 + (i % 3) * 0.08;
      p.active = true;
      p.delay = i * 0.085;
      p.t = 0;
      p.duration = 0.58;
      p.settleTimer = 18.0; // Stay visibly piled inside the woven delivery basket!
      p.startX = fromPos.x;
      p.startY = fromPos.y + 0.85;
      p.startZ = fromPos.z;
      p.endX = orderBasketWorldPos.x + Math.cos(spreadAngle) * spreadR;
      p.endY = orderBasketWorldPos.y + 0.04 + Math.floor(i / 4) * 0.09;
      p.endZ = orderBasketWorldPos.z + Math.sin(spreadAngle) * spreadR;
      p.arcHeight = 1.65 + (i % 3) * 0.26;
      p.spinSpeed = 5.5 + (i % 4) * 1.4;
      p.group.position.set(p.startX, p.startY, p.startZ);
      p.group.scale.setScalar(1.1);
      p.group.visible = false;
    }

    // Golden reward sparkles arc back from the basket toward the player once goods start landing
    const baseReturnDelay = 0.32 + count * 0.065;
    for (let i = 0; i < rewardOrbs.length; i++) {
      const orb = rewardOrbs[i];
      orb.active = true;
      orb.delay = baseReturnDelay + i * 0.055;
      orb.t = 0;
      orb.duration = 0.52;
      orb.startX = orderBasketWorldPos.x + Math.cos(i * 1.3) * 0.16;
      orb.startY = orderBasketWorldPos.y + 0.15;
      orb.startZ = orderBasketWorldPos.z + Math.sin(i * 1.3) * 0.16;
      orb.endX = fromPos.x;
      orb.endY = fromPos.y + 1.05;
      orb.endZ = fromPos.z;
      orb.arcHeight = 1.55 + (i % 3) * 0.35;
      orb.mesh.visible = false;
    }
  };

  const buildRegrowBell = (b: BuildingPlacement) => {
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.75, 0.9, 0.45, 14)),
      materials.stone,
    );
    base.position.y = 0.22;
    base.castShadow = true;
    g.add(base);

    [-0.55, 0.55].forEach((px) => {
      const p = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 2.1, 10)),
        materials.woodTimber,
      );
      p.position.set(px, 1.25, 0);
      p.castShadow = true;
      g.add(p);
    });
    const topBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.45, 0.16, 0.18)),
      materials.woodTimber,
    );
    topBar.position.set(0, 2.32, 0);
    g.add(topBar);

    const bellPivot = new THREE.Group();
    bellPivot.position.set(0, 2.26, 0);
    const bellBody = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.32, 0.48, 16)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x73f297,
          emissive: 0x229c46,
          emissiveIntensity: 0.45,
          metalness: 0.55,
          roughness: 0.25,
        }),
      ),
    );
    bellBody.position.y = -0.32;
    bellPivot.add(bellBody);
    g.add(bellPivot);
    regrowBellMesh = bellPivot;

    const ring = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(1.1, 1.38, 24)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x67e883,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
        }),
      ),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    g.add(ring);

    const y = getTerrainHeight(b.x, b.z);
    g.position.set(b.x, y, b.z);
    g.rotation.y = b.rotation;
    group.add(g);
  };

  const buildWindmill = (b: BuildingPlacement) => {
    const g = new THREE.Group();
    const millFoundation = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(2.65, 3.15, 3.4, 20)),
      materials.stone,
    );
    millFoundation.position.y = -1.25;
    millFoundation.receiveShadow = true;
    millFoundation.castShadow = true;
    const tower = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.7, 2.5, 9.5, 20)),
      materials.cottageWall,
    );
    tower.position.y = 4.75;
    tower.castShadow = true;
    g.add(millFoundation, tower);

    const cap = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(2.18, 2.45, 20)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xb95346, roughness: 0.82 })),
    );
    cap.position.y = 10.7;
    cap.castShadow = true;
    g.add(cap);

    const bladesHub = new THREE.Group();
    bladesHub.position.set(0, 8.6, 1.9);
    const sailMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfbf4e4, roughness: 0.78, side: THREE.DoubleSide }),
    );
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;
      const spar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.18, 4.6, 0.18)),
        materials.woodTimber,
      );
      spar.position.y = 2.3;
      const sail = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.0, 3.6)), sailMat);
      sail.position.set(0.55, 2.6, 0.05);
      arm.add(spar, sail);
      bladesHub.add(arm);
    }
    g.add(bladesHub);
    windmillBlades = bladesHub;

    const ribbons = new THREE.Group();
    const ribMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffc83d,
        emissive: 0xd98a16,
        emissiveIntensity: 0.45,
      }),
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const flag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.7, 0.08)), ribMat);
      flag.position.set(Math.cos(a) * 2.15, 7.6, Math.sin(a) * 2.15);
      flag.rotation.y = -a;
      ribbons.add(flag);
    }
    ribbons.visible = false;
    g.add(ribbons);
    windmillRibbonsGroup = ribbons;

    const y = getTerrainHeight(b.x, b.z);
    g.position.set(b.x, y - 0.3, b.z);
    g.rotation.y = b.rotation;
    g.scale.setScalar(b.scale ?? 1);
    group.add(g);
  };

  const buildBrigadePost = (b: BuildingPlacement) => {
    const g = new THREE.Group();
    const postMat = materials.woodTimber;
    const mintMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2ec486,
        emissive: 0x0f7a4d,
        emissiveIntensity: 0.25,
        roughness: 0.4,
      }),
    );
    const roseMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf46888,
        emissive: 0xb82e52,
        emissiveIntensity: 0.22,
        roughness: 0.45,
      }),
    );

    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 3.05, 12)), postMat);
    pole.position.y = 1.52;
    pole.castShadow = true;
    const baseStone = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.52, 0.32, 12)), materials.stone);
    baseStone.position.y = 0.16;
    const crossBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.12, 0.12)), postMat);
    crossBar.position.set(0.45, 2.65, 0);

    const signTex = trackTex(createSignLabelTexture('BUNNY BRIGADE', 'Herd Mini-Game!'));
    const signBoard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.65, 0.68, 0.1)),
      trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })),
    );
    signBoard.position.set(0.55, 2.22, 0);
    signBoard.castShadow = true;

    const pennant1 = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.24, 0.62, 4)), roseMat);
    pennant1.rotation.z = -Math.PI / 2;
    pennant1.position.set(0.32, 2.95, 0);
    const pennant2 = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.22, 0.56, 4)), mintMat);
    pennant2.rotation.z = -Math.PI / 2;
    pennant2.position.set(0.95, 2.95, 0);

    const padRing = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(1.05, 1.35, 24)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xf46888,
          transparent: true,
          opacity: 0.58,
          side: THREE.DoubleSide,
        }),
      ),
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.y = 0.06;

    // only the glowing ring here; the red banner + flag behind it mark the entrance
    void pole; void baseStone; void crossBar; void signBoard; void pennant1; void pennant2;
    g.add(padRing);
    g.position.set(b.x, getTerrainHeight(b.x, b.z), b.z);
    g.rotation.y = b.rotation;
    group.add(g);
  };

  // ---------------------------------------------------------------- Burrow & Bough
  const buildFurnitureShop = (b: BuildingPlacement) => {
    const g = new THREE.Group();
    const bark = trackMat(new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.95 }));
    const barkDark = trackMat(new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 1 }));
    const ring = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2c79a, roughness: 0.85 }));
    const leaf = trackMat(new THREE.MeshStandardMaterial({ color: 0x5f9b45, roughness: 0.8 }));
    const leafLight = trackMat(new THREE.MeshStandardMaterial({ color: 0x7fb85a, roughness: 0.8 }));
    const plank = materials.woodPlank;
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g) => {
      const me = new THREE.Mesh(trackGeo(geo), m);
      me.position.set(x, y, z);
      me.castShadow = true;
      me.receiveShadow = true;
      parent.add(me);
      return me;
    };
    // the great stump
    const trunk = add(new THREE.CylinderGeometry(2.15, 2.5, 3.4, 28, 3), bark, 0, 1.7, 0);
    void trunk;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const ridge = add(new THREE.BoxGeometry(0.22, 3.3, 0.24), barkDark, Math.sin(a) * 2.32, 1.65, Math.cos(a) * 2.32);
      ridge.rotation.y = a;
    }
    // roots spreading out
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      if (Math.abs(a - Math.PI * 2) < 0.6 || a < 0.6) continue; // keep the door clear
      const root = add(new THREE.CylinderGeometry(0.18, 0.4, 1.6, 8), bark, Math.sin(a) * 2.6, 0.25, Math.cos(a) * 2.6);
      root.rotation.set(Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2);
    }
    // cut top with rings, then a big leafy "bough" canopy
    add(new THREE.CylinderGeometry(2.16, 2.16, 0.08, 28), ring, 0, 3.42, 0);
    const blobs: Array<[number, number, number, number, boolean]> = [
      [0, 4.6, 0, 2.3, false], [-1.5, 4.1, 0.6, 1.4, true], [1.6, 4.2, -0.3, 1.5, false], [0.3, 4.3, 1.5, 1.3, true],
      [-0.6, 5.4, -0.6, 1.4, true], [0.9, 5.2, 0.7, 1.1, false], [-1.2, 4.4, -1.4, 1.2, false],
    ];
    for (const [x, y, z, r, light] of blobs) add(organicBlob(r, 3, 0.12, x * 7 + z), light ? leafLight : leaf, x, y, z);
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7;
      add(new THREE.SphereGeometry(0.11, 8, 6), trackMat(new THREE.MeshStandardMaterial({ color: [0xe88a96, 0xf2c14a, 0xffffff][i % 3], roughness: 0.6 })), Math.cos(a) * 2.1, 4.1 + (i % 3) * 0.5, Math.sin(a) * 2.1);
    }
    // round door (front = +z)
    add(new THREE.CircleGeometry(0.78, 28), trackMat(new THREE.MeshStandardMaterial({ color: 0xd9895b, roughness: 0.6 })), 0, 1.05, 2.46);
    add(new THREE.TorusGeometry(0.8, 0.09, 8, 28), kitDarkWood, 0, 1.05, 2.48);
    add(new THREE.SphereGeometry(0.07, 10, 8), trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a650, metalness: 0.7, roughness: 0.3 })), 0.45, 1.0, 2.52);
    // display windows either side
    kitWindow(g, -1.45, 1.7, 1.9, -0.6, 0.85, 0.9, 0x6fae4a);
    kitWindow(g, 1.45, 1.7, 1.9, 0.6, 0.85, 0.9, 0x6fae4a);
    // porch deck with real furniture on show
    const deck = add(new THREE.CylinderGeometry(3.3, 3.4, 0.16, 32, 1, false, -Math.PI * 0.42, Math.PI * 0.84), plank, 0, 0.08, 0);
    void deck;
    const show = (id: string, x: number, z: number, ry: number, sc = 1) => {
      const m = buildFurniture(id);
      setFurnitureLit(m, true);
      m.group.position.set(x, 0.16, z);
      m.group.rotation.y = ry;
      m.group.scale.setScalar(sc);
      m.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
      g.add(m.group);
    };
    show('rocking_chair', -2.05, 2.15, 0.7);
    show('potted_fern', -1.0, 2.75, 0);
    show('mushroom_lamp', 2.25, 1.8, -0.6, 0.85);
    show('toy_chest', 1.25, 2.6, -0.3, 0.8);
    // Maple's little counter + Maple herself
    add(new THREE.BoxGeometry(1.2, 0.85, 0.5), kitDarkWood, 1.9, 0.58, 2.9).rotation.y = -0.5;
    add(new THREE.BoxGeometry(1.32, 0.08, 0.6), plank, 1.9, 1.04, 2.9).rotation.y = -0.5;
    const maple = buildHedgehog();
    maple.position.set(2.55, 0.16, 3.25);
    maple.rotation.y = -0.35;
    g.add(maple);
    // hanging sign "Burrow & Bough"
    const signTex = trackTex(createSignLabelTexture('Burrow & Bough', 'Furniture · Maple'));
    const arm = add(new THREE.BoxGeometry(0.12, 0.12, 1.4), kitDarkWood, -1.2, 2.95, 2.75);
    void arm;
    const sign = add(new THREE.PlaneGeometry(1.7, 0.64), trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8, side: THREE.DoubleSide })), -1.2, 2.45, 3.35);
    sign.castShadow = false;
    for (const sx of [-0.7, 0.7]) add(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 4), kitIron, -1.2 + sx, 2.75, 3.35);
    kitLantern(g, 0.95, 2.25, 2.62, false);
    kitLantern(g, -0.95, 2.25, 2.62, false);
    kitFlowerbed(g, -2.9, 0.05, 1.1, 0.8, 0.5);
    kitBarrel(g, 2.95, 0.1, 1.0, 0.9);
    g.position.set(b.x, getTerrainHeight(b.x, b.z), b.z);
    g.rotation.y = b.rotation;
    group.add(g);
  };

  // Maple the Hedgehog
  function buildHedgehog(): THREE.Group {
    const h = new THREE.Group();
    const fur = trackMat(new THREE.MeshStandardMaterial({ color: 0xf1d9b8, roughness: 0.9 }));
    const spine = trackMat(new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.85 }));
    const apron = trackMat(new THREE.MeshStandardMaterial({ color: 0x8cc6e3, roughness: 0.8 }));
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const me = new THREE.Mesh(trackGeo(geo), m);
      me.position.set(x, y, z);
      me.castShadow = true;
      h.add(me);
      return me;
    };
    const body = add(new THREE.SphereGeometry(0.42, 18, 14), fur, 0, 0.5, 0);
    body.scale.set(1, 1.1, 0.95);
    add(new THREE.SphereGeometry(0.32, 16, 12), fur, 0, 1.05, 0.05);
    const snout = add(new THREE.ConeGeometry(0.14, 0.3, 12), fur, 0, 1.0, 0.38);
    snout.rotation.x = Math.PI / 2;
    add(new THREE.SphereGeometry(0.06, 10, 8), trackMat(new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.4 })), 0, 1.0, 0.54);
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.045, 10, 8), trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1010, roughness: 0.3 })), sx * 0.12, 1.13, 0.27);
      add(new THREE.SphereGeometry(0.06, 10, 8), trackMat(new THREE.MeshStandardMaterial({ color: 0xf2a0b0, roughness: 0.7 })), sx * 0.2, 0.98, 0.25).scale.z = 0.4;
      add(new THREE.SphereGeometry(0.08, 10, 8), fur, sx * 0.22, 1.32, -0.02);
    }
    // spines on the back and crown
    for (let i = 0; i < 46; i++) {
      const u = (i * 0.618) % 1;
      const v = (i / 46);
      const a = Math.PI * (0.25 + u * 1.5);
      const el = -0.2 + v * 1.3;
      const r = 0.44;
      const x = Math.cos(a) * Math.cos(el) * r;
      const y = 0.55 + Math.sin(el) * r * 1.25 + (v > 0.75 ? 0.25 : 0);
      const z = -Math.abs(Math.sin(a)) * Math.cos(el) * r - 0.05;
      const c = add(new THREE.ConeGeometry(0.06, 0.32, 6), spine, x, y, z);
      c.lookAt(x * 3, y + (y - 0.6) * 2, z * 3 - 0.4);
      c.rotateX(Math.PI / 2);
    }
    // apron + little paws
    const ap = add(new THREE.SphereGeometry(0.36, 16, 12, -Math.PI / 2, Math.PI, 0.6, 1.6), apron, 0, 0.5, 0.06);
    ap.scale.set(1, 1.05, 1);
    for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.08, 10, 8), fur, sx * 0.34, 0.62, 0.22);
    return h;
  }

  for (const b of BUILDINGS) {
    if (b.kind === 'burrow') buildBurrow(b);
    else if (b.kind === 'furniture_shop') buildFurnitureShop(b);
    else if (b.kind === 'cottage') buildCottage(b);
    else if (b.kind === 'stall') buildStall(b);
    else if (b.kind === 'well') buildWell(b);
    else if (b.kind === 'signpost') buildSignpost(b);
    else if (b.kind === 'order_board') buildOrderBoard(b);
    else if (b.kind === 'regrow_bell') buildRegrowBell(b);
    else if (b.kind === 'brigade_post') buildBrigadePost(b);
    else if (b.kind === 'windmill') buildWindmill(b);
  }

  // Hazel's Grand Celebration Cake (unlocked & baked after rescuing 18+ babies!)
  const celebrationCakeVisual = new THREE.Group();
  const cakeTable = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.15, 1.0, 0.72, 18)),
    materials.woodPlank,
  );
  cakeTable.position.y = 0.36;
  cakeTable.castShadow = true;
  const cakeCloth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.22, 1.24, 0.14, 20)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xfff8eb, roughness: 0.7 })),
  );
  cakeCloth.position.y = 0.74;
  const frostingCream = trackMat(new THREE.MeshStandardMaterial({ color: 0xfff5e4, roughness: 0.5 }));
  const frostingBerry = trackMat(new THREE.MeshStandardMaterial({ color: 0xf26b8a, roughness: 0.45 }));
  const frostingGold = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffd147, emissive: 0xff9b1a, emissiveIntensity: 0.45 }),
  );
  const tier1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.84, 0.88, 0.42, 20)), frostingCream);
  tier1.position.y = 1.0;
  tier1.castShadow = true;
  const tier2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.6, 0.64, 0.36, 18)), frostingBerry);
  tier2.position.y = 1.38;
  tier2.castShadow = true;
  const tier3 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.36, 0.4, 0.3, 16)), frostingCream);
  tier3.position.y = 1.7;
  tier3.castShadow = true;
  celebrationCakeVisual.add(cakeTable, cakeCloth, tier1, tier2, tier3);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const candle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.24, 8)), frostingBerry);
    candle.position.set(Math.cos(a) * 0.22, 1.96, Math.sin(a) * 0.22);
    const flame = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.048, 8, 8)), frostingGold);
    flame.position.set(Math.cos(a) * 0.22, 2.12, Math.sin(a) * 0.22);
    celebrationCakeVisual.add(candle, flame);
  }
  celebrationCakeVisual.position.set(
    CELEBRATION_CAKE_POS.x,
    getTerrainHeight(CELEBRATION_CAKE_POS.x, CELEBRATION_CAKE_POS.z),
    CELEBRATION_CAKE_POS.z,
  );
  celebrationCakeVisual.visible = false;
  group.add(celebrationCakeVisual);

  // Tranquil Countryside Pond + Central Island + Stepping Stones
  const pondGroup = new THREE.Group();
  const pondWaterY = getPondWaterY();
  const pondWater = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(POND_RADIUS - 0.55, 36)),
    materials.water,
  );
  pondWater.rotation.x = -Math.PI / 2;
  pondWater.position.set(POND_CENTER.x, pondWaterY, POND_CENTER.z);
  pondGroup.add(pondWater);

  // Decorative smooth rim rocks around pond bank + stepping stones
  const pondRimGeo = trackGeo(organicBlob(0.55, 3, 0.08, 8.8));
  pondRimGeo.scale(1.25, 0.65, 1.0);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const rx = POND_CENTER.x + Math.cos(a) * (POND_RADIUS - 0.45);
    const rz = POND_CENTER.z + Math.sin(a) * (POND_RADIUS - 0.45);
    // Keep stepping-stone approach open on the north rim
    if (Math.hypot(rx - POND_STEPPING_STONES[0].x, rz - POND_STEPPING_STONES[0].z) < 2.4) continue;
    const rimStone = new THREE.Mesh(pondRimGeo, materials.stone);
    rimStone.position.set(rx, getTerrainHeight(rx, rz) + 0.16, rz);
    rimStone.rotation.y = a * 2.1;
    rimStone.castShadow = true;
    pondGroup.add(rimStone);
  }

  for (const st of POND_STEPPING_STONES) {
    const stone = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(st.radius * 0.92, st.radius * 1.05, 0.65, 14)),
      materials.stone,
    );
    stone.position.set(st.x, pondWaterY - 0.12, st.z);
    stone.castShadow = true;
    stone.receiveShadow = true;
    pondGroup.add(stone);
  }

  // Pond lily pads floating gracefully around the island
  const pondPadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3da858, roughness: 0.72 }));
  const pondPadGeo = trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 14));
  [
    [5.8, 39.2],
    [14.4, 38.4],
    [15.2, 44.5],
    [5.6, 46.0],
    [11.4, 48.6],
  ].forEach(([lx, lz], idx) => {
    const pad = new THREE.Mesh(pondPadGeo, pondPadMat);
    pad.position.set(lx, pondWaterY + 0.04, lz);
    pad.rotation.y = idx * 1.1;
    pondGroup.add(pad);
  });

  // Little flower patch on Pond Island
  const islandBlossomMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xff8bb4, roughness: 0.5 }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const fx = POND_CENTER.x + Math.cos(a) * (POND_ISLAND_RADIUS * 0.65);
    const fz = POND_CENTER.z + Math.sin(a) * (POND_ISLAND_RADIUS * 0.65);
    const fl = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 8, 8)), islandBlossomMat);
    fl.position.set(fx, getTerrainHeight(fx, fz) + 0.12, fz);
    pondGroup.add(fl);
  }
  group.add(pondGroup);

  // Whispering Woods Bounce Rock Pillar (reachable via adjacent red toadstool!)
  const pillarBaseY = getTerrainHeight(ROCK_PILLAR.x, ROCK_PILLAR.z);
  const pillarTopY = getRockPillarTopY();
  const pillarHeight = pillarTopY - pillarBaseY + 0.35;
  const pillarGroup = new THREE.Group();
  const pillarBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(ROCK_PILLAR.radius * 0.94, ROCK_PILLAR.radius * 1.15, pillarHeight, 14)),
    materials.stone,
  );
  pillarBody.position.set(ROCK_PILLAR.x, pillarBaseY + pillarHeight * 0.5 - 0.35, ROCK_PILLAR.z);
  pillarBody.castShadow = true;
  pillarBody.receiveShadow = true;
  const pillarMossCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(ROCK_PILLAR.radius * 0.98, ROCK_PILLAR.radius * 1.0, 0.28, 16)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x4f9952, roughness: 0.88 })),
  );
  pillarMossCap.position.set(ROCK_PILLAR.x, pillarTopY - 0.12, ROCK_PILLAR.z);
  pillarMossCap.receiveShadow = true;
  pillarGroup.add(pillarBody, pillarMossCap);
  group.add(pillarGroup);

  // Hoppable Scenic Rocks for medium/hard hidden baby bunnies
  const hopRockGeo = trackGeo(organicBlob(1.0, 3, 0.07, 7.7));
  for (const hr of HOP_ROCKS) {
    const mesh = new THREE.Mesh(hopRockGeo, materials.stone);
    const baseY = getTerrainHeight(hr.x, hr.z);
    mesh.position.set(hr.x, baseY + hr.height * 0.45, hr.z);
    mesh.scale.set(hr.radius * 1.04, hr.height * 0.88, hr.radius * 1.04);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Dedicated Baby Hiding Bushes (lush leafy ring with bright berries + rustle animation!)
  const hidingBushMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b8e4c, roughness: 0.88 }));
  const hidingBerryMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe64566, roughness: 0.4 }));
  const hidingLeafGeo = trackGeo(organicBlob(0.58, 4, 0.1, 6.1));
  const hidingBerryGeo = trackGeo(new THREE.SphereGeometry(0.085, 8, 6));
  const hidingBushActors: Array<{
    group: THREE.Group;
    x: number;
    y: number;
    z: number;
    shake: number;
    cooldown: number;
  }> = [];
  for (const hb of BABY_HIDING_BUSHES) {
    const bg = new THREE.Group();
    const by = getTerrainHeight(hb.x, hb.z);
    bg.position.set(hb.x, by, hb.z);
    // Open horseshoe tuft so the hiding baby peeks out adorably
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const puff = new THREE.Mesh(hidingLeafGeo, hidingBushMat);
      puff.position.set(Math.cos(a) * 0.68 * hb.scale, 0.42 * hb.scale, Math.sin(a) * 0.68 * hb.scale);
      puff.scale.setScalar(0.85 * hb.scale);
      puff.castShadow = true;
      bg.add(puff);
      if (hb.hasBerries && i % 2 === 0) {
        const berry = new THREE.Mesh(hidingBerryGeo, hidingBerryMat);
        berry.position.set(Math.cos(a) * 1.0 * hb.scale, 0.56 * hb.scale, Math.sin(a) * 1.0 * hb.scale);
        bg.add(berry);
      }
    }
    group.add(bg);
    hidingBushActors.push({ group: bg, x: hb.x, y: by, z: hb.z, shake: 0, cooldown: 0 });
  }

  // ===========================================================================
  // Scenic Waterfalls (With Hidden Walk-In Alcoves Behind the Falling Water!)
  // ===========================================================================
  const waterfallCurtainTex = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#a6f0ff');
    grad.addColorStop(0.5, '#59d0f2');
    grad.addColorStop(1, '#e6fbff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 28; i++) {
      const sx = (i * 19) % 128;
      const sy = (i * 37) % 256;
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(sx, sy, 5, 52);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return trackTex(tex);
  })();

  const waterfallCurtainMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: waterfallCurtainTex,
      color: 0xbef4ff,
      roughness: 0.14,
      transparent: true,
      opacity: 0.78,
      clearcoat: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const waterfallFoamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf0fcff,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  const waterfallMossMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4ca15a, roughness: 0.88 }),
  );
  const waterfallMistPuffs: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];

  for (const wf of WATERFALLS) {
    const wg = new THREE.Group();
    const wy = getTerrainHeight(wf.x, wf.z);
    wg.position.set(wf.x, wy - 0.15, wf.z);
    wg.rotation.y = wf.rotation;

    // Rocky arched bluff framing the secret alcove behind the waterfall curtain
    const rockGeo = trackGeo(organicBlob(1.9, 3, 0.07, 9.9));
    const leftPillar = new THREE.Mesh(rockGeo, materials.stone);
    leftPillar.scale.set(0.95, 1.9, 1.15);
    leftPillar.position.set(-2.35, 2.3, 0.25);
    leftPillar.castShadow = true;
    leftPillar.receiveShadow = true;

    const rightPillar = new THREE.Mesh(rockGeo, materials.stone);
    rightPillar.scale.set(0.95, 1.9, 1.15);
    rightPillar.position.set(2.35, 2.3, 0.25);
    rightPillar.castShadow = true;
    rightPillar.receiveShadow = true;

    const backWall = new THREE.Mesh(rockGeo, materials.stone);
    backWall.scale.set(2.05, 1.95, 0.85);
    backWall.position.set(0, 2.4, -2.15);
    backWall.castShadow = true;
    backWall.receiveShadow = true;

    const topLedge = new THREE.Mesh(rockGeo, materials.stone);
    topLedge.scale.set(2.35, 0.85, 1.5);
    topLedge.position.set(0, 4.75, -0.35);
    topLedge.castShadow = true;

    const mossCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(2.6, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45)),
      waterfallMossMat,
    );
    mossCap.scale.set(1.45, 0.48, 0.95);
    mossCap.position.set(0, 5.1, -0.35);

    // Falling translucent water curtain (walk right through to reach the alcove behind!)
    const curtain = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(3.15, 4.95, 8, 12)),
      waterfallCurtainMat,
    );
    curtain.position.set(0, 2.45, 1.72);
    curtain.rotation.x = -0.1;

    // Splash pool & bubbling foam at the waterfall base
    const pool = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(2.75, 24)),
      materials.water,
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.2, 3.1);

    const foamGeo = trackGeo(new THREE.SphereGeometry(0.42, 10, 8));
    for (let f = 0; f < 6; f++) {
      const puff = new THREE.Mesh(foamGeo, waterfallFoamMat);
      const px = -1.25 + f * 0.5;
      puff.position.set(px, 0.32, 2.0 + (f % 2) * 0.25);
      puff.scale.set(1.15, 0.65, 1.0);
      wg.add(puff);
      waterfallMistPuffs.push({ mesh: puff, baseY: 0.32, phase: f * 1.1 });
    }

    wg.add(leftPillar, rightPillar, backWall, topLedge, mossCap, curtain, pool);
    group.add(wg);
  }

  // ===========================================================================
  // Giant Hollow Mossy Log Tunnel in Whispering Woods (Smooth thick-walled arch!)
  // ===========================================================================
  {
    const lg = new THREE.Group();
    const ly = getTerrainHeight(HOLLOW_LOG.x, HOLLOW_LOG.z);
    lg.position.set(HOLLOW_LOG.x, ly, HOLLOW_LOG.z);
    lg.rotation.y = HOLLOW_LOG.rotation;

    const barkOuterMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x614027,
        roughness: 0.9,
        metalness: 0.02,
      }),
    );
    const barkInnerMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x996d44,
        roughness: 0.84,
        metalness: 0.02,
      }),
    );
    const mossyCarpetMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x56a352,
        roughness: 0.92,
      }),
    );
    const shelfCapMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4a842,
        roughness: 0.48,
        emissive: 0x703900,
        emissiveIntensity: 0.14,
      }),
    );
    const shelfUnderMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfff0d4, roughness: 0.72 }),
    );

    // Build a smooth, genuinely thick-walled arched hollow log via ExtrudeGeometry!
    // Cross-section lies in XY (sx = horizontal width, sy = height) and extrudes along +Z,
    // then rotates Y by +PI/2 so the tunnel runs smoothly along local X from -length/2 to +length/2.
    const centerY = 0.56;
    const innerR = HOLLOW_LOG.radius - 0.02; // 1.63m clear inner height/width
    const outerR = HOLLOW_LOG.radius + 0.36; // 2.01m thick solid outer bark
    const aStart = -0.32; // Sunk gently below ground so both walls root into earth
    const aEnd = Math.PI + 0.32;
    const steps = 36;

    const outerShape = new THREE.Shape();
    for (let i = 0; i <= steps; i++) {
      const a = aStart + (i / steps) * (aEnd - aStart);
      // Subtle organic bark ridges without jaggedness
      const barkWave = Math.sin(a * 9) * 0.035 + Math.cos(a * 5) * 0.025;
      const r = outerR + barkWave;
      const sx = Math.cos(a) * r;
      const sy = centerY + Math.sin(a) * r;
      if (i === 0) outerShape.moveTo(sx, sy);
      else outerShape.lineTo(sx, sy);
    }
    for (let i = steps; i >= 0; i--) {
      const a = aStart + (i / steps) * (aEnd - aStart);
      const sx = Math.cos(a) * innerR;
      const sy = centerY + Math.sin(a) * innerR;
      outerShape.lineTo(sx, sy);
    }
    outerShape.closePath();

    const outerGeo = trackGeo(
      new THREE.ExtrudeGeometry(outerShape, {
        depth: HOLLOW_LOG.length - 0.24,
        bevelEnabled: true,
        bevelThickness: 0.14,
        bevelSize: 0.09,
        bevelSegments: 4,
        curveSegments: 24,
      }),
    );
    outerGeo.translate(0, 0, -(HOLLOW_LOG.length - 0.24) / 2);
    outerGeo.rotateY(Math.PI / 2);

    const logBody = new THREE.Mesh(outerGeo, barkOuterMat);
    logBody.castShadow = true;
    logBody.receiveShadow = true;
    lg.add(logBody);

    // Warm lighter heartwood lining hugging the smooth curved inner tunnel ceiling
    const innerShape = new THREE.Shape();
    const liningThick = 0.05;
    for (let i = 0; i <= 28; i++) {
      const a = aStart + 0.06 + (i / 28) * (aEnd - aStart - 0.12);
      const sx = Math.cos(a) * (innerR + 0.02);
      const sy = centerY + Math.sin(a) * (innerR + 0.02);
      if (i === 0) innerShape.moveTo(sx, sy);
      else innerShape.lineTo(sx, sy);
    }
    for (let i = 28; i >= 0; i--) {
      const a = aStart + 0.06 + (i / 28) * (aEnd - aStart - 0.12);
      const sx = Math.cos(a) * (innerR - liningThick);
      const sy = centerY + Math.sin(a) * (innerR - liningThick);
      innerShape.lineTo(sx, sy);
    }
    innerShape.closePath();

    const innerGeo = trackGeo(
      new THREE.ExtrudeGeometry(innerShape, {
        depth: HOLLOW_LOG.length - 0.18,
        bevelEnabled: false,
      }),
    );
    innerGeo.translate(0, 0, -(HOLLOW_LOG.length - 0.18) / 2);
    innerGeo.rotateY(Math.PI / 2);
    const innerLining = new THREE.Mesh(innerGeo, barkInnerMat);
    innerLining.receiveShadow = true;
    lg.add(innerLining);

    // Soft mossy earth carpet tucked inside the tunnel floor
    const floorStrip = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.42, 1.48, 0.12, 20)),
      mossyCarpetMat,
    );
    floorStrip.scale.set(2.55, 1, 1);
    floorStrip.position.set(0, -0.02, 0);
    floorStrip.receiveShadow = true;
    lg.add(floorStrip);

    // Gnarled tapered root buttresses anchoring the thick outer walls into the forest floor
    const rootGeo = trackGeo(new THREE.CapsuleGeometry(0.24, 1.05, 8, 12));
    [
      [-3.1, 0.35, 1.98, 0.45, 0.25],
      [-0.8, 0.32, 2.02, 0.55, -0.15],
      [2.5, 0.35, 1.98, 0.48, -0.32],
      [-2.6, 0.35, -1.98, -0.46, -0.25],
      [0.4, 0.32, -2.02, -0.52, 0.2],
      [3.0, 0.35, -1.98, -0.45, 0.3],
    ].forEach(([rx, ry, rz, rotX, rotY]) => {
      const root = new THREE.Mesh(rootGeo, barkOuterMat);
      root.position.set(rx, ry, rz);
      root.rotation.set(rotX, rotY, 0);
      root.castShadow = true;
      root.receiveShadow = true;
      lg.add(root);
    });

    // Plush velvety moss pillows draped smoothly along the curved top spine of the log
    const mossGeo = trackGeo(new THREE.SphereGeometry(0.82, 16, 12));
    [
      [-2.5, 2.48, 0.12, 1.35, 0.34, 1.05],
      [-0.7, 2.54, -0.14, 1.5, 0.38, 1.15],
      [1.15, 2.5, 0.18, 1.4, 0.36, 1.05],
      [2.65, 2.46, -0.08, 1.2, 0.32, 0.95],
    ].forEach(([mx, my, mz, sx, sy, sz]) => {
      const m = new THREE.Mesh(mossGeo, waterfallMossMat);
      m.position.set(mx, my, mz);
      m.scale.set(sx, sy, sz);
      m.castShadow = true;
      m.receiveShadow = true;
      lg.add(m);
    });

    // Rounded storybook shelf mushrooms nestled snugly into the thick outer bark
    const shelfCapGeo = trackGeo(
      new THREE.SphereGeometry(0.32, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    );
    const shelfRimGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.22, 0.06, 14));
    [
      [-2.1, 1.25, 1.92, 1.05],
      [-1.7, 1.02, 1.98, 0.72],
      [0.8, 1.52, -1.86, 1.1],
      [1.25, 1.28, -1.94, 0.78],
      [2.3, 1.18, 1.95, 0.95],
      [-0.4, 1.65, 1.78, 0.82],
    ].forEach(([sx, sy, sz, sc]) => {
      const sg = new THREE.Group();
      sg.position.set(sx, sy, sz);
      sg.scale.set(sc * 1.15, sc * 0.65, sc * 0.95);
      const cap = new THREE.Mesh(shelfCapGeo, shelfCapMat);
      cap.castShadow = true;
      const under = new THREE.Mesh(shelfRimGeo, shelfUnderMat);
      under.position.y = -0.01;
      sg.add(cap, under);
      lg.add(sg);
    });

    group.add(lg);
  }

  // Deep Mushroom Grove luminous toadstool ring around (-68, -68)
  const groveGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7ef7b2,
      emissive: 0x26b872,
      emissiveIntensity: 0.85,
      roughness: 0.35,
    }),
  );
  const groveStemMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf0ead6, roughness: 0.84 }));
  const groveStemGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.24, 1.35, 10));
  const groveCapGeo = trackGeo(new THREE.SphereGeometry(0.65, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const gx = -68 + Math.cos(a) * 4.4;
    const gz = -68 + Math.sin(a) * 4.4;
    const gy = getTerrainHeight(gx, gz);
    const mg = new THREE.Group();
    const st = new THREE.Mesh(groveStemGeo, groveStemMat);
    st.position.y = 0.65;
    const cap = new THREE.Mesh(groveCapGeo, groveGlowMat);
    cap.position.y = 1.25;
    mg.add(st, cap);
    mg.position.set(gx, gy, gz);
    mg.scale.setScalar(0.95 + (i % 3) * 0.28);
    group.add(mg);
  }

  // Warm Village & Regional Path Lanterns
  const pathLanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffebb0,
      emissive: 0xffb347,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    }),
  );
  const lanternPoleGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 2.3, 10));
  const lanternBulbGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.36, 0.28));
  [
    [-3.2, 4],
    [3.2, -1],
    [14, -7.2],
    [-12, -18],
    [NORTH_BRIDGE_X - 5, NORTH_BRIDGE_Z + 2.5],
    [-32, 38],
  ].forEach(([lx, lz]) => {
    const ly = getTerrainHeight(lx, lz);
    const pole = new THREE.Mesh(lanternPoleGeo, materials.woodTimber);
    pole.position.set(lx, ly + 1.15, lz);
    pole.castShadow = true;
    const bulb = new THREE.Mesh(lanternBulbGeo, pathLanternMat);
    bulb.position.set(lx, ly + 2.35, lz);
    group.add(pole, bulb);
  });

  // ---------------------------------------------------------------------------
  // 5. Carrot Garden Beds, Split-Rail Fences, Sunbell, Crystal Arch & Trial Rings
  // ---------------------------------------------------------------------------
  const soilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.96 }));
  const fenceGroup = new THREE.Group();
  for (let row = -1; row <= 1; row++) {
    const bed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.2, 0.32, 1.4)), soilMat);
    const bx = 46;
    const bz = 10 + row * 2.4;
    bed.position.set(bx, getTerrainHeight(bx, bz) + 0.1, bz);
    bed.receiveShadow = true;
    bed.castShadow = true;
    fenceGroup.add(bed);
  }
  const fPostGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.095, 0.98, 8));

  const addFenceLine = (pts: Array<[number, number]>) => {
    for (let i = 0; i < pts.length; i++) {
      const [fx, fz] = pts[i];
      const fy = getTerrainHeight(fx, fz);
      const post = new THREE.Mesh(fPostGeo, materials.woodTimber);
      post.position.set(fx, fy + 0.46, fz);
      post.castShadow = true;
      fenceGroup.add(post);

      if (i < pts.length - 1) {
        const [nx, nz] = pts[i + 1];
        const ny = getTerrainHeight(nx, nz);
        const dx = nx - fx;
        const dz = nz - fz;
        const len = Math.hypot(dx, dz);
        const yaw = -Math.atan2(dz, dx);
        const railGeo = trackGeo(new THREE.BoxGeometry(len, 0.095, 0.085));
        [0.36, 0.68].forEach((ry) => {
          const rail = new THREE.Mesh(railGeo, materials.woodPlank);
          rail.position.set((fx + nx) * 0.5, (fy + ny) * 0.5 + ry, (fz + nz) * 0.5);
          rail.rotation.y = yaw;
          rail.castShadow = true;
          fenceGroup.add(rail);
        });
      }
    }
  };

  addFenceLine([
    [42.2, 6.2],
    [45.6, 6.2],
    [49.0, 6.2],
  ]);
  addFenceLine([
    [9.0, 2.8],
    [12.5, 2.5],
    [16.0, 2.1],
  ]);
  addFenceLine([
    [39.5, -10.5],
    [43.0, -10.2],
    [46.5, -9.8],
  ]);
  group.add(fenceGroup);

  // Overlook Sunbell at Buttercup Hill Overlook (x=66, z=24)
  const bellPostY = getTerrainHeight(66, 24);
  const bellFrame = new THREE.Group();
  bellFrame.position.set(66, bellPostY, 24);
  const bellPillar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 2.5, 10)),
    materials.woodTimber,
  );
  bellPillar.position.set(-0.7, 1.25, 0);
  const bellArm = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.4, 0.14, 0.14)),
    materials.woodTimber,
  );
  bellArm.position.set(0, 2.45, 0);
  const sunbell = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.32, 0.45, 18)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 0.85, roughness: 0.22 })),
  );
  sunbell.position.set(0.3, 2.1, 0);
  bellFrame.add(bellPillar, bellArm, sunbell);
  group.add(bellFrame);

  // Brook Wish Sparkle Ring visual
  brookWishVisual = new THREE.Group();
  const wishRingMesh = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(1.1, 1.4, 28)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe478,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      }),
    ),
  );
  wishRingMesh.rotation.x = -Math.PI / 2;
  brookWishVisual.add(wishRingMesh);
  brookWishVisual.position.set(BRIDGE_X, getTerrainHeight(BRIDGE_X - 5.5, BRIDGE_Z) - 0.22, BRIDGE_Z);
  brookWishVisual.visible = false;
  group.add(brookWishVisual);

  // Whispering Woods Toadstool Magic Ring visual
  woodsRingVisual = new THREE.Group();
  const woodsMagicRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(2.1, 2.55, 32)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x6ef79c,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      }),
    ),
  );
  woodsMagicRing.rotation.x = -Math.PI / 2;
  woodsRingVisual.add(woodsMagicRing);
  woodsRingVisual.position.set(-36, getTerrainHeight(-36, -50) + 0.08, -50);
  woodsRingVisual.visible = false;
  group.add(woodsRingVisual);

  // ---------------------------------------------------------------------------
  // Sculpted Starlight Ridge Crystal Archway (replaces raw octahedron diamonds!)
  // ---------------------------------------------------------------------------
  const ridgeArchGroup = new THREE.Group();
  const ridgeArchY = getTerrainHeight(RIDGE_CRYSTAL_ARCH_POS.x, RIDGE_CRYSTAL_ARCH_POS.z);
  ridgeArchGroup.position.set(RIDGE_CRYSTAL_ARCH_POS.x, ridgeArchY, RIDGE_CRYSTAL_ARCH_POS.z);
  ridgeArchGroup.rotation.y = 0.6;

  const ridgeStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f94b0,
      map: materials.stone.map,
      roughness: 0.88,
    }),
  );
  const ridgeMossCapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c8f6e,
      roughness: 0.92,
    }),
  );
  const ridgeCrystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2a3ff,
      emissive: 0x7a42e6,
      emissiveIntensity: 0.5,
      roughness: 0.18,
      metalness: 0.15,
    }),
  );
  const ridgeGoldHaloMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffdf78,
      emissive: 0xd99b26,
      emissiveIntensity: 0.45,
      roughness: 0.28,
      metalness: 0.65,
    }),
  );

  // Carved stone plinths + sweeping alpine stone arch frame
  const hexPrismGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.24, 1.0, 6));
  const hexTipGeo = trackGeo(new THREE.ConeGeometry(0.14, 0.34, 6));

  const buildCrystalCluster = (scale = 1) => {
    const cg = new THREE.Group();
    const spires: Array<[number, number, number, number, number]> = [
      [0, 0, 0.95, 0, 0],
      [-0.24, 0.14, 0.68, 0.26, 0.22],
      [0.24, -0.1, 0.64, -0.24, -0.18],
      [0.06, 0.22, 0.52, -0.16, 0.28],
    ];
    for (const [sx, sz, h, rz, rx] of spires) {
      const spire = new THREE.Group();
      const shaft = new THREE.Mesh(hexPrismGeo, ridgeCrystalMat);
      shaft.scale.set(scale, h * scale, scale);
      shaft.position.y = h * scale * 0.5;
      shaft.castShadow = true;
      const tip = new THREE.Mesh(hexTipGeo, ridgeCrystalMat);
      tip.scale.set(scale, scale, scale);
      tip.position.y = h * scale + 0.17 * scale;
      spire.add(shaft, tip);
      spire.position.set(sx * scale, 0, sz * scale);
      spire.rotation.set(rx, 0, rz);
      cg.add(spire);
    }
    return cg;
  };

  [-1.95, 1.95].forEach((px) => {
    const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.82, 1.02, 0.72, 10)), ridgeStoneMat);
    base.position.set(px, 0.36, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.5, 0.62, 2.5, 10)), ridgeStoneMat);
    col.position.set(px, 1.85, 0);
    col.castShadow = true;
    const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.72, 0.56, 0.35, 10)), ridgeMossCapMat);
    cap.position.set(px, 3.15, 0);
    ridgeArchGroup.add(base, col, cap);

    // Lush quartz crystal cluster blooming from each mossy pillar base
    const sideCluster = buildCrystalCluster(1.25);
    sideCluster.position.set(px * 1.18, 0.45, 0.25);
    ridgeArchGroup.add(sideCluster);
  });

  // Sweeping semicircular stone arch connecting the two pillars
  const archRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.95, 0.36, 10, 24, Math.PI)),
    ridgeStoneMat,
  );
  archRing.position.set(0, 3.15, 0);
  archRing.castShadow = true;
  ridgeArchGroup.add(archRing);

  // Floating luminous Starlight Orb + spinning golden astrolabe ring inside the arch
  const ridgeOrbGroup = new THREE.Group();
  ridgeOrbGroup.position.set(0, 3.35, 0);
  const topOrb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.46, 20, 16)), ridgeCrystalMat);
  const goldenHalo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.86, 0.06, 10, 28)), ridgeGoldHaloMat);
  const innerHalo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.66, 0.04, 8, 24)), ridgeGoldHaloMat);
  innerHalo.rotation.x = Math.PI * 0.4;
  ridgeOrbGroup.add(topOrb, goldenHalo, innerHalo);
  ridgeArchGroup.add(ridgeOrbGroup);

  // Cozy trail sign beside the arch so players know it's the Starlight Crystal Arch!
  const archSignPost = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 1.45, 8)),
    materials.woodTimber,
  );
  archSignPost.position.set(2.85, 0.72, 1.15);
  const archPlaque = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.65, 0.58, 0.1)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: createSignLabelTexture('STARLIGHT ARCH', '#4a3285'),
        roughness: 0.7,
      }),
    ),
  );
  archPlaque.position.set(2.85, 1.38, 1.15);
  archPlaque.rotation.y = -0.25;
  ridgeArchGroup.add(archSignPost, archPlaque);
  group.add(ridgeArchGroup);

  let crystalChimePulse = 0;
  let crystalQuestActive = false;

  // ---------------------------------------------------------------------------
  // Signature Regional Landmarks & Props (differentiate every biome visually!)
  // ---------------------------------------------------------------------------
  // 1. BUTTERCUP MEADOWS: Charming Red Barn & Silo + Golden Hay Bales + Giant Sunflowers
  const barnGroup = new THREE.Group();
  const barnY = getTerrainHeight(MEADOW_BARN_POS.x, MEADOW_BARN_POS.z);
  barnGroup.position.set(MEADOW_BARN_POS.x, barnY, MEADOW_BARN_POS.z);
  barnGroup.rotation.y = -0.55;
  const barnRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc24338, roughness: 0.78 }));
  const barnTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf7efe0, roughness: 0.82 }));
  const barnRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x614434, roughness: 0.85 }));
  const hayMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6be53, roughness: 0.92 }));

  const barnFoundation = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(7.25, 2.8, 5.85)),
    materials.stone,
  );
  barnFoundation.position.y = -1.2;
  barnFoundation.receiveShadow = true;
  const barnBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.8, 4.4, 5.4)), barnRedMat);
  barnBody.position.y = 2.2;
  barnBody.castShadow = true;
  barnBody.receiveShadow = true;
  const barnRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(5.5, 2.8, 4)), barnRoofMat);
  barnRoof.position.y = 5.6;
  barnRoof.rotation.y = Math.PI * 0.25;
  barnRoof.scale.set(1.1, 1, 0.92);
  barnRoof.castShadow = true;
  // White cross-brace barn doors
  const barnDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 2.7, 0.16)), barnRedMat);
  barnDoor.position.set(0, 1.35, 2.72);
  const doorFrameTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.65, 0.22, 0.22)), barnTrimMat);
  doorFrameTop.position.set(0, 2.7, 2.74);
  const doorCrossA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 0.18, 0.22)), barnTrimMat);
  doorCrossA.position.set(0, 1.35, 2.76);
  doorCrossA.rotation.z = 0.72;
  const doorCrossB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 0.18, 0.22)), barnTrimMat);
  doorCrossB.position.set(0, 1.35, 2.76);
  doorCrossB.rotation.z = -0.72;
  // Cylindrical wooden farm silo beside barn + deep stone base
  const siloFoundation = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.95, 2.15, 2.8, 16)),
    materials.stone,
  );
  siloFoundation.position.set(5.1, -1.2, -1.6);
  const siloBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.75, 1.85, 7.2, 16)), barnTrimMat);
  siloBody.position.set(5.1, 3.6, -1.6);
  siloBody.castShadow = true;
  const siloDome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(1.8, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    barnRedMat,
  );
  siloDome.position.set(5.1, 7.1, -1.6);
  barnGroup.add(
    barnFoundation,
    barnBody,
    barnRoof,
    barnDoor,
    doorFrameTop,
    doorCrossA,
    doorCrossB,
    siloFoundation,
    siloBody,
    siloDome,
  );
  group.add(barnGroup);

  // Rolled Golden Hay Bales across Buttercup Meadows
  const hayGeo = trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 1.45, 14));
  hayGeo.rotateZ(Math.PI * 0.5);
  const hayCoords: Array<[number, number, number]> = [
    [74, 32, 0.3],
    [77, 45, 1.1],
    [92, 30, -0.5],
    [56, 38, 0.7],
    [68, 52, 0.2],
    [98, 58, -0.8],
    [48, 66, 0.45],
    [82, 74, 1.4],
  ];
  for (const [hx, hz, rot] of hayCoords) {
    const bale = new THREE.Mesh(hayGeo, hayMat);
    bale.position.set(hx, getTerrainHeight(hx, hz) + 0.85, hz);
    bale.rotation.y = rot;
    bale.castShadow = true;
    bale.receiveShadow = true;
    group.add(bale);
  }

  // Tall Golden Sunflowers dotting Buttercup Meadows!
  const sunStemMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b943c, roughness: 0.85 }));
  const sunPetalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffd02b, roughness: 0.6 }));
  const sunCenterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c361a, roughness: 0.9 }));
  const sunStemGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.08, 1.9, 6));
  const sunHeadGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 12));
  sunHeadGeo.rotateX(Math.PI * 0.5);
  const sunCoreGeo = trackGeo(new THREE.SphereGeometry(0.24, 10, 8));
  const sunflowerSpots: Array<[number, number]> = [
    [42, 16], [44, 18], [50, 22], [58, 14], [62, 28], [68, 18], [75, 24],
    [80, 44], [88, 42], [94, 24], [64, 44], [52, 54], [76, 60], [102, 48],
  ];
  for (const [sx, sz] of sunflowerSpots) {
    const sf = new THREE.Group();
    const stem = new THREE.Mesh(sunStemGeo, sunStemMat);
    stem.position.y = 0.95;
    const head = new THREE.Mesh(sunHeadGeo, sunPetalMat);
    head.position.set(0, 1.95, 0.04);
    const core = new THREE.Mesh(sunCoreGeo, sunCenterMat);
    core.position.set(0, 1.95, 0.12);
    sf.add(stem, head, core);
    sf.position.set(sx, getTerrainHeight(sx, sz), sz);
    sf.rotation.y = Math.sin(sx * 0.5) * 1.4;
    group.add(sf);
  }

  // 2. WHISPERING WOODS: Mossy Runestone Monoliths & Glowing Emerald Grove Lanterns
  const runeStoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c6963, map: materials.stone.map, roughness: 0.9 }),
  );
  const runeGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x72ffaa,
      emissive: 0x26d474,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    }),
  );
  const woodRunes: Array<[number, number, number]> = [
    [-44, -64, 0.3],
    [-64, -46, -0.5],
    [-78, -66, 0.8],
    [-62, -84, 0.15],
    [-88, -42, -0.35],
    [-42, -86, 0.6],
  ];
  for (const [rx, rz, rot] of woodRunes) {
    const stoneG = new THREE.Group();
    const slab = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.68, 2.9, 7)), runeStoneMat);
    slab.position.y = 1.4;
    slab.scale.set(1.15, 1, 0.65);
    slab.castShadow = true;
    const runeOrb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.2, 10, 8)), runeGlowMat);
    runeOrb.position.set(0, 2.05, 0.35);
    stoneG.add(slab, runeOrb);
    stoneG.position.set(rx, getTerrainHeight(rx, rz), rz);
    stoneG.rotation.y = rot;
    group.add(stoneG);
  }

  // 3. BLOSSOM ORCHARD: Harvest Apple Baskets & Pink Blossom Lantern Posts
  const appleRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe33a44, roughness: 0.32 }));
  const basketWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb87b44, roughness: 0.85 }));
  const appleGeo = trackGeo(new THREE.SphereGeometry(0.16, 8, 8));
  const basketGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.42, 0.56, 10));
  const orchardBaskets: Array<[number, number]> = [
    [48, -36], [62, -48], [72, -52], [86, -42], [96, -68], [68, -76], [52, -72], [88, -82],
  ];
  for (const [ox, oz] of orchardBaskets) {
    const bg = new THREE.Group();
    const bMesh = new THREE.Mesh(basketGeo, basketWoodMat);
    bMesh.position.y = 0.28;
    bMesh.castShadow = true;
    bg.add(bMesh);
    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2;
      const app = new THREE.Mesh(appleGeo, appleRedMat);
      app.position.set(Math.cos(ang) * 0.22, 0.58 + (k % 2) * 0.08, Math.sin(ang) * 0.22);
      bg.add(app);
    }
    bg.position.set(ox, getTerrainHeight(ox, oz), oz);
    group.add(bg);
  }

  // 4. STARLIGHT RIDGE: Sculpted Glowing Amethyst Crystal Clusters on Alpine Stone Pedestals
  const ridgeClusterSpots: Array<[number, number, number]> = [
    [-34, 48, 0.95],
    [-46, 52, 1.05],
    [-42, 68, 1.1],
    [-68, 56, 1.0],
    [-78, 72, 1.2],
    [-54, 88, 1.15],
    [-86, 48, 1.05],
    [-36, 94, 1.0],
  ];
  for (const [cx, cz, sc] of ridgeClusterSpots) {
    const ped = new THREE.Group();
    const plinth = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.58 * sc, 0.78 * sc, 0.48, 8)),
      ridgeStoneMat,
    );
    plinth.position.y = 0.24;
    const cl = buildCrystalCluster(sc);
    cl.position.y = 0.4;
    ped.add(plinth, cl);
    ped.position.set(cx, getTerrainHeight(cx, cz), cz);
    ped.rotation.y = cx * 0.2;
    group.add(ped);
  }

  // 3 Hop Dash Ring Course Checkered Race Gates + High-Visibility Beacon Rings
  const makeCheckeredFlagTex = () => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 96;
    const ctx = c.getContext('2d')!;
    const cols = 6;
    const rows = 4;
    const cw = c.width / cols;
    const ch = c.height / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#18251c' : '#fffdf7';
        ctx.fillRect(col * cw, r * ch, cw, ch);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return trackTex(tex);
  };

  const makeDashBannerTex = (title: string, subtitle: string) => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 160;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 512, 160);
    grad.addColorStop(0, '#ff6a14');
    grad.addColorStop(0.5, '#ff981a');
    grad.addColorStop(1, '#ff6a14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 160);

    // Checkered race edge bands
    for (let col = 0; col < 16; col++) {
      ctx.fillStyle = col % 2 === 0 ? '#18251c' : '#fffdf7';
      ctx.fillRect(col * 32, 0, 32, 18);
      ctx.fillStyle = col % 2 === 1 ? '#18251c' : '#fffdf7';
      ctx.fillRect(col * 32, 142, 32, 18);
    }

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#6e2800';
    ctx.lineWidth = 6;
    ctx.textAlign = 'center';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.strokeText(title, 256, 78);
    ctx.fillText(title, 256, 78);

    ctx.font = '800 26px system-ui, sans-serif';
    ctx.fillStyle = '#fff5cc';
    ctx.fillText(subtitle, 256, 122);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return trackTex(tex);
  };

  const checkeredMat = trackMat(
    new THREE.MeshStandardMaterial({ map: makeCheckeredFlagTex(), roughness: 0.55 }),
  );
  const raceOrangeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff7b1c,
      emissive: 0xd94e00,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    }),
  );
  const raceWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.45 }),
  );
  const raceGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe042,
      emissive: 0xffaa00,
      emissiveIntensity: 0.65,
      metalness: 0.55,
      roughness: 0.22,
    }),
  );
  const trialStartRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff9d1a,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    }),
  );
  const trialStartInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x52f29c,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
    }),
  );

  const trialRingGeo = trackGeo(new THREE.TorusGeometry(1.9, 0.18, 12, 28));
  const trialInnerRingGeo = trackGeo(new THREE.TorusGeometry(1.56, 0.06, 8, 24));
  const nextRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4bffb0,
      emissive: 0x10d97b,
      emissiveIntensity: 1.35,
      roughness: 0.15,
      metalness: 0.35,
    }),
  );
  const activeRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffdf4d,
      emissive: 0xff9d00,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.45,
    }),
  );
  const ringBeaconGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.68, 20, 12, 1, true));
  const ringBeaconMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x4bffb0,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const ringPointerGeo = trackGeo(new THREE.ConeGeometry(0.45, 0.8, 4));
  ringPointerGeo.rotateX(Math.PI);
  const crumbOrbGeo = trackGeo(new THREE.SphereGeometry(0.24, 10, 8));
  const crumbOrbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7effbf,
      emissive: 0x2de085,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    }),
  );

  interface TrialRingActor {
    group: THREE.Group;
    torus: THREE.Mesh;
    innerTorus: THREE.Mesh;
    beacon: THREE.Mesh;
    pointer: THREE.Mesh;
    crumbsToNext: THREE.Mesh[];
  }

  const trialGateStars: Array<{ mesh: THREE.Mesh; baseY: number }> = [];
  const trialRingGroups = new Map<string, TrialRingActor[]>();

  for (const course of TRIAL_COURSES) {
    const gate = new THREE.Group();
    const gy = getTerrainHeight(course.startX, course.startZ);
    gate.position.set(course.startX, gy, course.startZ);

    // Striped Orange & White Race Pillars + Gold Finials + Checkered Flags
    [-1.45, 1.45].forEach((gx) => {
      for (let seg = 0; seg < 6; seg++) {
        const piece = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 0.52, 12)),
          seg % 2 === 0 ? raceOrangeMat : raceWhiteMat,
        );
        piece.position.set(gx, 0.26 + seg * 0.52, 0);
        piece.castShadow = true;
        gate.add(piece);
      }
      const finial = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.2, 12, 10)), raceGoldMat);
      finial.position.set(gx, 3.3, 0);
      gate.add(finial);

      const pole = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8)),
        raceWhiteMat,
      );
      pole.position.set(gx + Math.sign(gx) * 0.28, 3.55, 0);
      pole.rotation.z = -Math.sign(gx) * 0.42;
      const flag = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.86, 0.54, 0.05)),
        checkeredMat,
      );
      flag.position.set(gx + Math.sign(gx) * 0.68, 3.72, 0);
      flag.rotation.z = -Math.sign(gx) * 0.28;
      flag.castShadow = true;
      gate.add(pole, flag);
    });

    // Bright Double-Sided "HOP DASH!" Overhead Sign
    const bannerTex = makeDashBannerTex('HOP DASH!', `${course.rings.length} Rings · ${course.timeLimitSec}s`);
    const banner = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.25, 0.92, 0.2)),
      trackMat(new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.45 })),
    );
    banner.position.set(0, 2.88, 0);
    banner.castShadow = true;
    gate.add(banner);

    // Floating Spinning Gold Race Star above the Archway
    const gateStar = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.42, 0)), raceGoldMat);
    gateStar.position.set(0, 4.05, 0);
    gate.add(gateStar);
    trialGateStars.push({ mesh: gateStar, baseY: 4.05 });

    // Glowing Race Start Pad Ring
    const padOuter = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(1.55, 2.05, 28)),
      trialStartRingMat,
    );
    padOuter.rotation.x = -Math.PI / 2;
    padOuter.position.y = 0.06;
    const padInner = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(1.05, 1.4, 24)),
      trialStartInnerMat,
    );
    padInner.rotation.x = -Math.PI / 2;
    padInner.position.y = 0.07;
    gate.add(padOuter, padInner);
    group.add(gate);

    const ringActors: TrialRingActor[] = [];
    for (let i = 0; i < course.rings.length; i++) {
      const r = course.rings[i];
      const ry = getTerrainHeight(r.x, r.z) + r.yOffset;
      const rg = new THREE.Group();
      rg.position.set(r.x, ry, r.z);

      const torus = new THREE.Mesh(trialRingGeo, activeRingMat);
      const innerTorus = new THREE.Mesh(trialInnerRingGeo, raceGoldMat);
      const beacon = new THREE.Mesh(ringBeaconGeo, ringBeaconMat);
      beacon.position.y = 10;
      const pointer = new THREE.Mesh(ringPointerGeo, nextRingMat);
      pointer.position.y = 3.0;
      rg.add(torus, innerTorus, beacon, pointer);
      rg.visible = false;
      group.add(rg);

      // Luminous guiding breadcrumb orbs leading from this ring toward the next ring
      const crumbsToNext: THREE.Mesh[] = [];
      if (i < course.rings.length - 1) {
        const nr = course.rings[i + 1];
        const nry = getTerrainHeight(nr.x, nr.z) + nr.yOffset;
        for (let step = 1; step <= 3; step++) {
          const t = step / 4;
          const orb = new THREE.Mesh(crumbOrbGeo, crumbOrbMat);
          const arcLift = Math.sin(t * Math.PI) * 0.75;
          orb.position.set(
            THREE.MathUtils.lerp(r.x, nr.x, t),
            THREE.MathUtils.lerp(ry, nry, t) + arcLift,
            THREE.MathUtils.lerp(r.z, nr.z, t),
          );
          orb.visible = false;
          group.add(orb);
          crumbsToNext.push(orb);
        }
      }

      ringActors.push({
        group: rg,
        torus,
        innerTorus,
        beacon,
        pointer,
        crumbsToNext,
      });
    }
    trialRingGroups.set(course.id, ringActors);
  }

  // ---------------------------------------------------------------------------
  // 6. Lush Multi-Puff Trees (with See-Through Sightline Fade!) & Mossy Rocks
  // ---------------------------------------------------------------------------
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  const treeTrunkMat = trackMat(materials.woodBark.clone());
  applySightlineFade(treeTrunkMat);

  // Per-vertex light & shade baked into tree parts: darker undersides, sunlit tops
  const shadeByHeight = (geo: THREE.BufferGeometry, y0: number, y1: number, lo: number, hi: number, tint = 1) => {
    const p = geo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const t = THREE.MathUtils.clamp((p.getY(i) - y0) / (y1 - y0), 0, 1);
      const f = THREE.MathUtils.lerp(lo, hi, t * t * (3 - 2 * t)) * tint;
      col[i * 3] = f * (0.97 + t * 0.06);
      col[i * 3 + 1] = f;
      col[i * 3 + 2] = f * (0.92 - t * 0.04);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  };
  const leafBump = trackTex(materials.terrainBumpMap.clone());
  leafBump.repeat.set(3, 3);
  leafBump.needsUpdate = true;

  const oakTrees = WORLD_LAYOUT.trees.filter((t) => t.kind !== 'pine');
  if (oakTrees.length > 0) {
    const trunkParts: THREE.BufferGeometry[] = [];
    const trunkProfile: THREE.Vector2[] = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      trunkProfile.push(new THREE.Vector2(0.3 + 0.2 * (1 - t) + 0.32 * Math.pow(1 - t, 6), t * 3.1));
    }
    trunkParts.push(new THREE.LatheGeometry(trunkProfile, 14));
    [[0.9, 2.3, 0.2, 0.75], [-0.75, 2.55, -0.3, 0.65]].forEach(([bx, by, bz, len]) => {
      const br = new THREE.CylinderGeometry(0.07, 0.14, len * 1.6, 8);
      br.translate(0, len * 0.8, 0);
      br.rotateZ(-Math.sign(bx) * 0.95);
      br.rotateY(bz);
      br.translate(0, by, 0);
      trunkParts.push(br);
    });
    const trunkGeo = trackGeo(mergeGeometries(trunkParts)!);

    // ~10 overlapping leaf clusters: big core, a ring of side puffs, sunlit top tufts
    const crownParts: THREE.BufferGeometry[] = [];
    const puff = (r: number, x: number, y: number, z: number, seed: number, tint: number) => {
      const g = organicBlob(r, 4, 0.1, seed);
      g.translate(x, y, z);
      shadeByHeight(g, y - r, y + r, 0.7, 1.16, tint);
      crownParts.push(g);
    };
    puff(1.9, 0, 3.75, 0, 1.3, 1.0);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;
      const rr = 1.35 + (k % 2) * 0.25;
      puff(1.0 + (k % 3) * 0.18, Math.cos(a) * rr, 3.2 + (k % 3) * 0.35, Math.sin(a) * rr, 2 + k * 1.7, 0.94 + (k % 2) * 0.08);
    }
    puff(1.15, 0.5, 4.95, 0.3, 9.1, 1.08);
    puff(0.95, -0.65, 4.75, -0.45, 10.3, 1.1);
    puff(0.7, 0.1, 5.55, -0.1, 11.7, 1.14);
    const crownMainGeo = trackGeo(mergeGeometries(crownParts)!);

    const oakCrownMat = trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.84, metalness: 0, vertexColors: true, bumpMap: leafBump, bumpScale: 1.6 }),
    );
    applySightlineFade(oakCrownMat);

    const trunks = new THREE.InstancedMesh(trunkGeo, treeTrunkMat, oakTrees.length);
    const crownsMain = new THREE.InstancedMesh(crownMainGeo, oakCrownMat, oakTrees.length);
    trunks.castShadow = true;
    crownsMain.castShadow = true;
    crownsMain.receiveShadow = true;

    oakTrees.forEach((t, idx) => {
      const y = getTerrainHeight(t.x, t.z);
      dummy.position.set(t.x, y - 0.1, t.z);
      dummy.rotation.set(0, t.tint * Math.PI * 2, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      crownsMain.setMatrixAt(idx, dummy.matrix);

      if (t.kind === 'blossom') {
        cTmp.setHex(0xf8adbf).offsetHSL(0, 0, (t.tint - 0.5) * 0.08);
      } else {
        cTmp.setHex(0x4ea347).offsetHSL((t.tint - 0.5) * 0.06, 0, (t.tint - 0.5) * 0.08);
      }
      crownsMain.setColorAt(idx, cTmp);
    });
    trunks.instanceMatrix.needsUpdate = true;
    crownsMain.instanceMatrix.needsUpdate = true;
    if (crownsMain.instanceColor) crownsMain.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crownsMain.computeBoundingSphere();
    group.add(trunks, crownsMain);
  }

  const pineTrees = WORLD_LAYOUT.trees.filter((t) => t.kind === 'pine');
  if (pineTrees.length > 0) {
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.48, 2.8, 12));
    trunkGeo.translate(0, 1.4, 0);
    const tierGeo = (r: number, h: number, y: number, seed: number) => {
      const g = new THREE.ConeGeometry(r, h, 28, 5, true);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), yy = p.getY(i), z = p.getZ(i);
        const ang = Math.atan2(z, x);
        const rim = THREE.MathUtils.clamp((h / 2 - yy) / h, 0, 1);
        const k = 1 + 0.07 * Math.sin(ang * 9 + seed) * rim;
        p.setXYZ(i, x * k, yy - rim * rim * 0.28 * (1 + 0.4 * Math.sin(ang * 5 + seed)), z * k);
      }
      g.computeVertexNormals();
      g.translate(0, y, 0);
      return g;
    };
    const tiers = [tierGeo(2.25, 2.6, 2.9, 1), tierGeo(1.8, 2.3, 4.0, 2), tierGeo(1.35, 2.0, 5.0, 3), tierGeo(0.85, 1.6, 5.95, 4)];
    tiers.forEach((g) => shadeByHeight(g, 1.6, 6.8, 0.72, 1.2));
    const cone1Geo = trackGeo(mergeGeometries(tiers.slice(0, 2))!);
    const cone2Geo = trackGeo(mergeGeometries(tiers.slice(2))!);

    const pineCrownMat = trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0, vertexColors: true, side: THREE.DoubleSide, bumpMap: leafBump, bumpScale: 1.2 }),
    );
    applySightlineFade(pineCrownMat);

    const trunks = new THREE.InstancedMesh(trunkGeo, treeTrunkMat, pineTrees.length);
    const cones1 = new THREE.InstancedMesh(cone1Geo, pineCrownMat, pineTrees.length);
    const cones2 = new THREE.InstancedMesh(cone2Geo, pineCrownMat, pineTrees.length);
    trunks.castShadow = true;
    cones1.castShadow = true;
    cones2.castShadow = true;

    pineTrees.forEach((t, idx) => {
      const y = getTerrainHeight(t.x, t.z);
      dummy.position.set(t.x, y - 0.1, t.z);
      dummy.rotation.set(0, t.tint * Math.PI * 2, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      cones1.setMatrixAt(idx, dummy.matrix);
      cones2.setMatrixAt(idx, dummy.matrix);

      cTmp.setHex(0x317049).offsetHSL(0, 0, (t.tint - 0.5) * 0.08);
      cones1.setColorAt(idx, cTmp);
      cones2.setColorAt(idx, cTmp.clone().offsetHSL(0, 0, 0.06));
    });
    trunks.instanceMatrix.needsUpdate = true;
    cones1.instanceMatrix.needsUpdate = true;
    cones2.instanceMatrix.needsUpdate = true;
    if (cones1.instanceColor) cones1.instanceColor.needsUpdate = true;
    if (cones2.instanceColor) cones2.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    cones1.computeBoundingSphere();
    cones2.computeBoundingSphere();
    group.add(trunks, cones1, cones2);
  }

  let shrubsMeshRef: THREE.InstancedMesh | null = null;
  const shrubShakeTimers = new Float32Array(WORLD_LAYOUT.shrubs.length);
  const shrubCooldowns = new Float32Array(WORLD_LAYOUT.shrubs.length);
  const shrubBaseYs = new Float32Array(WORLD_LAYOUT.shrubs.length);

  if (WORLD_LAYOUT.shrubs.length > 0) {
    const shrubGeo = trackGeo(organicBlob(0.7, 4, 0.1, 5.2));
    shrubGeo.scale(1.22, 0.86, 1.18);
    shrubGeo.translate(0, 0.42, 0);
    const shrubMat = trackMat(new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0 }));
    const shrubsMesh = new THREE.InstancedMesh(shrubGeo, shrubMat, WORLD_LAYOUT.shrubs.length);
    shrubsMesh.castShadow = true;
    shrubsMesh.receiveShadow = true;
    WORLD_LAYOUT.shrubs.forEach((s, idx) => {
      const sy = getTerrainHeight(s.x, s.z) - 0.08;
      shrubBaseYs[idx] = sy;
      dummy.position.set(s.x, sy, s.z);
      dummy.rotation.set(0, s.tint * Math.PI * 2, 0);
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      shrubsMesh.setMatrixAt(idx, dummy.matrix);
      cTmp.setHex(s.hasBerries ? 0x3f9650 : 0x57ad58).offsetHSL((s.tint - 0.5) * 0.04, 0, 0);
      shrubsMesh.setColorAt(idx, cTmp);
    });
    shrubsMesh.instanceMatrix.needsUpdate = true;
    if (shrubsMesh.instanceColor) shrubsMesh.instanceColor.needsUpdate = true;
    shrubsMesh.computeBoundingSphere();
    group.add(shrubsMesh);
    shrubsMeshRef = shrubsMesh;
  }

  if (WORLD_LAYOUT.rocks.length > 0) {
    const rockGeo = trackGeo(organicBlob(0.95, 3, 0.07, 3.3));
    rockGeo.scale(1.15, 0.72, 1.0);
    const rocksMesh = new THREE.InstancedMesh(
      rockGeo,
      materials.stone,
      WORLD_LAYOUT.rocks.length,
    );
    rocksMesh.castShadow = true;
    rocksMesh.receiveShadow = true;

    WORLD_LAYOUT.rocks.forEach((r, idx) => {
      const y = getTerrainHeight(r.x, r.z);
      dummy.position.set(r.x, y + 0.25 * r.scale, r.z);
      dummy.rotation.set(0.15, r.rotY, 0.08);
      dummy.scale.setScalar(r.scale);
      dummy.updateMatrix();
      rocksMesh.setMatrixAt(idx, dummy.matrix);
    });
    rocksMesh.instanceMatrix.needsUpdate = true;
    rocksMesh.computeBoundingSphere();
    group.add(rocksMesh);
  }

  // Bouncy Giant Toadstools
  const stemMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf7efe0, roughness: 0.85 }));
  const capMats = {
    red: trackMat(new THREE.MeshStandardMaterial({ color: 0xdc4c4c, roughness: 0.5 })),
    amber: trackMat(new THREE.MeshStandardMaterial({ color: 0xe89f3c, roughness: 0.52 })),
    cream: trackMat(new THREE.MeshStandardMaterial({ color: 0xe8d8ba, roughness: 0.62 })),
  };
  const spotMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.78 }));
  const mStemGeo = trackGeo(new THREE.CylinderGeometry(0.2, 0.27, 0.8, 16));
  const mCapGeo = trackGeo(
    new THREE.SphereGeometry(0.68, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
  );
  const mSpotGeo = trackGeo(new THREE.SphereGeometry(0.095, 10, 8));
  const bouncyMushrooms: BouncyMushroomActor[] = [];

  for (const m of WORLD_LAYOUT.mushrooms) {
    const mg = new THREE.Group();
    const stem = new THREE.Mesh(mStemGeo, stemMat);
    stem.position.y = 0.4;
    stem.castShadow = true;
    const cap = new THREE.Mesh(mCapGeo, capMats[m.color]);
    cap.position.y = 0.72;
    cap.castShadow = true;
    mg.add(stem, cap);

    if (m.color === 'red') {
      [
        [0.25, 1.15, 0.22],
        [-0.28, 1.08, 0.16],
        [0.05, 1.25, -0.25],
      ].forEach(([sx, sy, sz]) => {
        const spot = new THREE.Mesh(mSpotGeo, spotMat);
        spot.position.set(sx, sy, sz);
        mg.add(spot);
      });
    }

    mg.position.set(m.x, getTerrainHeight(m.x, m.z) - 0.05, m.z);
    mg.scale.setScalar(m.scale);
    group.add(mg);
    bouncyMushrooms.push({ group: mg, baseScale: m.scale, bouncePhase: 0 });
  }

  // ---------------------------------------------------------------------------
  // 7. Lush clumped grass (instanced) + flower clusters tucked into clumps
  // ---------------------------------------------------------------------------
  type GrassQ = 'light' | 'balanced' | 'best';
  const GRASS_Q: Record<GrassQ, { radius: number; cell: number; blades: number; farFrac: number }> = {
    light: { radius: 22, cell: 0.54, blades: 11, farFrac: 0.28 },
    balanced: { radius: 30, cell: 0.42, blades: 20, farFrac: 0.75 },
    best: { radius: 40, cell: 0.38, blades: 24, farFrac: 1 },
  };
  let grassQ: GrassQ = lowPower ? 'light' : 'balanced';

  /** One clump: blades sprouting from a small root, leaning outward, gently curved, round-tipped. */
  const makeClumpGeo = (blades: number, seed: number) => {
    let sd = seed;
    const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const SEG = 4;
    for (let b = 0; b < blades; b++) {
      const ang = (b / blades) * Math.PI * 2 + rnd() * 0.9;
      const rootR = Math.sqrt(rnd()) * 0.12;
      const ox = Math.cos(ang) * rootR, oz = Math.sin(ang) * rootR;
      // mostly short blades, a few longer ones in every clump
      const hRoll = rnd();
      const h = 0.075 + (hRoll < 0.7 ? rnd() * 0.04 : 0.04 + rnd() * 0.06);
      const lean = 0.05 + rnd() * 0.22; // gentle outward lean
      const curl = 0.015 + rnd() * 0.035;
      const w0 = 0.012 + rnd() * 0.007;
      const face = ang + Math.PI / 2 + (rnd() - 0.5) * 0.8; // blade faces roughly tangential
      const fx = Math.cos(face), fz = Math.sin(face);
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const bright = 0.92 + rnd() * 0.16;
      const start = pos.length / 3;
      // width profile ends in a soft rounded tip
      const widths = [1, 0.97, 0.88, 0.7, 0.0];
      const ts = [0, 0.34, 0.66, 0.9, 1];
      for (let k = 0; k <= SEG; k++) {
        const t = ts[k];
        const out = Math.sin(lean) * h * t + curl * t * t; // outward + curling over
        const y = Math.cos(lean * 0.6) * h * t - curl * 0.4 * t * t * t;
        const cx = ox + dx * out, cz = oz + dz * out;
        const w = w0 * widths[k];
        const sides = k === SEG ? [0] : [-1, 1];
        for (const sgn of sides) {
          pos.push(cx + fx * w * sgn, y, cz + fz * w * sgn);
          // soft, mostly-up normals give the plush animated-film look
          const nx = dx * 0.35, nz = dz * 0.35;
          const nl = Math.hypot(nx, 0.94, nz);
          nor.push(nx / nl, 0.94 / nl, nz / nl);
          const g = (0.64 + Math.pow(t, 0.85) * 0.42) * bright;
          const yellow = t * t * 0.18;
          col.push(g * (1 + yellow * 0.35), g, g * (1 - yellow));
          uvs.push(sgn * 0.5 + 0.5, t);
        }
      }
      // two verts per ring except the tip (single vert)
      for (let k = 0; k < SEG - 1; k++) {
        const a = start + k * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const last = start + (SEG - 1) * 2;
      idx.push(last, last + 1, last + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  };

  // Wind (rolling waves across the field), bunny push with spring-back, base shading & distance fade
  const uBendTrail = { value: new THREE.Vector4(0, -100, 0, 0) };
  const uGrassFade = { value: new THREE.Vector2(16, 30) };
  const applyGrassShader = (mat: THREE.MeshStandardMaterial, fade: boolean) => {
    if (fade) mat.defines = { ...(mat.defines ?? {}), GRASS_FADE: '' };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uWind = uWind;
      shader.uniforms.uBendPos = uBendPos;
      shader.uniforms.uBendTrail = uBendTrail;
      shader.uniforms.uGrassCenter = uPlayerPos;
      shader.uniforms.uGrassFade = uGrassFade;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime; uniform float uWind; uniform vec4 uBendPos; uniform vec4 uBendTrail;
          uniform vec3 uGrassCenter; uniform vec2 uGrassFade;
          varying float vGrassH;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float hF = uv.y;
          vGrassH = hF;
          vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float rnd = fract(sin(dot(instPos.xz, vec2(12.9898, 78.233))) * 43758.5453);
          #ifdef GRASS_FADE
            float gDist = length(instPos.xz - uGrassCenter.xz);
            float span = uGrassFade.y - uGrassFade.x;
            float fadeK = 1.0 - smoothstep(uGrassFade.x, uGrassFade.y, gDist + (rnd - 0.5) * span * 0.9);
            transformed *= fadeK;
          #endif
          float tipW = hF * hF;
          // slow waves rolling across the whole field + a little per-clump flutter
          vec2 windDir = vec2(0.83, 0.56);
          float roll = sin(dot(instPos.xz, vec2(0.13, 0.09)) - uTime * 1.15) * 0.5 + 0.5;
          float roll2 = sin(dot(instPos.xz, vec2(-0.05, 0.11)) - uTime * 0.6) * 0.5 + 0.5;
          float flutter = sin(uTime * 3.3 + rnd * 6.283 + position.x * 31.0 + position.z * 23.0);
          vec3 wOff = vec3(windDir.x, 0.0, windDir.y) * (0.012 + roll * 0.045 + roll2 * 0.02 + flutter * 0.006) * tipW * uWind;
          // bunny pushes blades away, then they spring back with a little wobble
          vec2 toB = instPos.xz - uBendPos.xz;
          float bd = length(toB);
          float yd = abs(instPos.y - uBendPos.y);
          float pushNow = smoothstep(1.35, 0.15, bd) * smoothstep(1.4, 0.2, yd) * uBendPos.w;
          vec2 bdir = bd > 0.001 ? toB / bd : vec2(1.0, 0.0);
          vec2 toT = instPos.xz - uBendTrail.xz;
          float pushOld = smoothstep(1.35, 0.15, length(toT)) * uBendTrail.w;
          float spring = max(0.0, pushOld - pushNow) * sin(uTime * 13.0 + rnd * 6.283) * 0.35;
          float bendAmt = (pushNow * 0.2 + spring * 0.06) * tipW * 1.8;
          wOff.xz += bdir * bendAmt;
          transformed.y -= pushNow * 0.07 * hF;
          // world-space offset -> clump-local space (instances are rotated & scaled)
          mat3 gIm = mat3(instanceMatrix);
          transformed.x += dot(gIm[0], wOff) / max(1e-4, dot(gIm[0], gIm[0]));
          transformed.z += dot(gIm[2], wOff) / max(1e-4, dot(gIm[2], gIm[2]));`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGrassH;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // soft ambient occlusion at the base so clumps read full and grow out of the ground
          diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.45, vGrassH));`,
        );
    };
  };
  const grassNearMat = trackMat(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, vertexColors: true, side: THREE.DoubleSide }));
  applyGrassShader(grassNearMat, true);
  const grassFarMat = trackMat(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, vertexColors: true, side: THREE.DoubleSide }));
  applyGrassShader(grassFarMat, false);

  let clumpGeo = trackGeo(makeClumpGeo(GRASS_Q[grassQ].blades, 1234));
  // distant clumps are only a few pixels tall, so they get fewer blades
  const farClumpGeo = trackGeo(makeClumpGeo(lowPower ? 7 : 10, 777));

  // tall accent tufts grow around trees, rocks, fences/buildings and along the stream
  const ACC = 6;
  const accentGrid = new Map<string, StaticColliderLite[]>();
  type StaticColliderLite = { x: number; z: number; r: number };
  for (const c of WORLD_LAYOUT.colliders) {
    const k = `${Math.floor(c.x / ACC)},${Math.floor(c.z / ACC)}`;
    let arr = accentGrid.get(k);
    if (!arr) accentGrid.set(k, (arr = []));
    arr.push({ x: c.x, z: c.z, r: c.radius });
  }
  /** 0 = open lawn … 1 = right at the foot of a tree/rock/fence; -1 = inside an obstacle */
  const accentAt = (x: number, z: number) => {
    const cx = Math.floor(x / ACC), cz = Math.floor(z / ACC);
    let best = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const arr = accentGrid.get(`${cx + i},${cz + j}`);
      if (!arr) continue;
      for (const c of arr) {
        const d = Math.hypot(x - c.x, z - c.z) - c.r;
        if (d < -0.15) return -1;
        if (d < 1.6) best = Math.max(best, 1 - Math.max(0, d) / 1.6);
      }
    }
    return best;
  };

  const regionGrassHex: Record<string, number> = {
    woods: 0x3f7448,
    meadows: 0x86cc52,
    orchard: 0x78c866,
    ridge: 0x66a882,
    village: 0x72bc58,
  };
  const grassCol = new THREE.Color();
  const grassDummy = new THREE.Object3D();
  const cellHash = (ix: number, iz: number, k: number) => {
    const v = Math.sin(ix * 127.1 + iz * 311.7 + k * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  /** Places one clump; returns false where grass should not grow. */
  const placeClump = (gx: number, gz: number, r1: number, r2: number, r3: number, out: THREE.Object3D, color: THREE.Color, farMode = false) => {
    const pf = getPathFactor(gx, gz);
    if (pf > 0.2 || getStreamDepth(gx, gz) > 0.04) return false;
    const dens = grassDensityAt(gx, gz) * (pf > 0.08 ? 1 - (pf - 0.08) / 0.12 : 1);
    if (r1 > dens) return false;
    const acc = accentAt(gx, gz);
    if (acc < 0) return false;
    const bank = getStreamDepth(gx + 1.3, gz) > 0 || getStreamDepth(gx - 1.3, gz) > 0 || getStreamDepth(gx, gz + 1.3) > 0 || getStreamDepth(gx, gz - 1.3) > 0;
    // height mix: mostly short, some medium, tall accents near obstacles, the stream and in the lushest spots
    let hs = 0.85 + r2 * 0.35;
    if (r2 > 0.82) hs = 1.3 + (r2 - 0.82) * 2.0;
    const tallBoost = Math.max(acc, bank ? 0.85 : 0, dens > 0.9 ? (dens - 0.9) * 5 : 0);
    if (r3 < tallBoost * 0.75) hs = 2.0 + r3 * 1.6;
    const wide = 1.15 + r3 * 0.4 + (farMode ? 0.5 : 0);
    out.position.set(gx, getTerrainHeight(gx, gz) - 0.015, gz);
    out.rotation.set(0, r2 * 37.7, 0);
    out.scale.set(wide, hs, wide);
    out.updateMatrix();
    color.setHex(regionGrassHex[getRegionAt(gx, gz).id] ?? 0x72bc58);
    tintGrassPatch(color, gx, gz);
    color.offsetHSL((r3 - 0.5) * 0.025, 0, (r1 - 0.5) * 0.08);
    return true;
  };

  // --- distant sparse clumps everywhere (cheap; no fade) ---
  const farMax = 9000;
  const farGrass = new THREE.InstancedMesh(farClumpGeo, grassFarMat, farMax);
  {
    let n = 0;
    for (let i = 0; i < 40000 && n < farMax; i++) {
      const gx = (hash2(i, 1, 91) - 0.5) * 248;
      const gz = (hash2(i, 2, 91) - 0.5) * 248;
      if (!placeClump(gx, gz, hash2(i, 3, 91), hash2(i, 4, 91), hash2(i, 5, 91), grassDummy, grassCol, true)) continue;
      farGrass.setMatrixAt(n, grassDummy.matrix);
      farGrass.setColorAt(n, grassCol);
      n++;
    }
    farGrass.userData.placed = n;
    farGrass.count = Math.floor(n * GRASS_Q[grassQ].farFrac);
    farGrass.instanceMatrix.needsUpdate = true;
    if (farGrass.instanceColor) farGrass.instanceColor.needsUpdate = true;
    farGrass.computeBoundingSphere();
    farGrass.receiveShadow = true;
    group.add(farGrass);
  }

  // --- dense near-field grass in 12 m patches around the bunny, recycled as you move ---
  const CHUNK = 12;
  const nearGrassGroup = new THREE.Group();
  group.add(nearGrassGroup);
  const liveChunks = new Map<string, THREE.InstancedMesh>();
  let chunkPool: THREE.InstancedMesh[] = [];
  const perChunkMax = () => Math.ceil((CHUNK / GRASS_Q[grassQ].cell) ** 2) + 8;
  const fillChunk = (mesh: THREE.InstancedMesh, cx: number, cz: number) => {
    const cell = GRASS_Q[grassQ].cell;
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    const i0 = Math.floor(x0 / cell), i1 = Math.floor((x0 + CHUNK) / cell) - 1;
    const k0 = Math.floor(z0 / cell), k1 = Math.floor((z0 + CHUNK) / cell) - 1;
    const placed: Array<{ m: THREE.Matrix4; c: THREE.Color; key: number }> = [];
    for (let ix = i0; ix <= i1; ix++) {
      for (let iz = k0; iz <= k1; iz++) {
        const gx = (ix + cellHash(ix, iz, 1)) * cell;
        const gz = (iz + cellHash(ix, iz, 2)) * cell;
        if (!placeClump(gx, gz, cellHash(ix, iz, 3), cellHash(ix, iz, 4), cellHash(ix, iz, 5), grassDummy, grassCol)) continue;
        placed.push({ m: grassDummy.matrix.clone(), c: grassCol.clone(), key: cellHash(ix, iz, 9) });
      }
    }
    // random order so drawing only the first N thins the patch evenly (distance LOD)
    placed.sort((a, b) => a.key - b.key);
    const n = Math.min(placed.length, mesh.instanceMatrix.count);
    for (let i = 0; i < n; i++) {
      mesh.setMatrixAt(i, placed[i].m);
      mesh.setColorAt(i, placed[i].c);
    }
    mesh.userData.full = n;
    mesh.userData.center = [x0 + CHUNK / 2, z0 + CHUNK / 2];
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.visible = true;
  };
  let grassClumpsOn = true; // A/B test: false in "New" mode (no clumps at all)
  const updateNearGrass = (px: number, pz: number) => {
    const outside = Math.abs(px) > WORLD_MESH_SIZE / 2 - 2 || Math.abs(pz) > WORLD_MESH_SIZE / 2 - 2;
    nearGrassGroup.visible = !outside && grassClumpsOn;
    if (outside || !grassClumpsOn) return;
    const R = GRASS_Q[grassQ].radius;
    const reach = R + CHUNK * 0.71;
    liveChunks.forEach((mesh, key) => {
      const [ccx, ccz] = mesh.userData.center as [number, number];
      const d = Math.hypot(ccx - px, ccz - pz);
      if (d > reach + CHUNK) {
        mesh.visible = false;
        chunkPool.push(mesh);
        liveChunks.delete(key);
        return;
      }
      // dense up close, thinner toward the edge (the shader fades the last stretch smoothly)
      const full = mesh.userData.full as number;
      const lod = d < R * 0.5 ? 1 : d < R * 0.8 ? 0.7 : 0.45;
      mesh.count = Math.max(0, Math.round(full * lod));
    });
    const need: Array<[number, number, number]> = [];
    const c0x = Math.floor((px - reach) / CHUNK), c1x = Math.floor((px + reach) / CHUNK);
    const c0z = Math.floor((pz - reach) / CHUNK), c1z = Math.floor((pz + reach) / CHUNK);
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const d = Math.hypot((cx + 0.5) * CHUNK - px, (cz + 0.5) * CHUNK - pz);
        if (d <= reach && !liveChunks.has(`${cx},${cz}`)) need.push([d, cx, cz]);
      }
    }
    if (!need.length) return;
    need.sort((p, q) => p[0] - q[0]);
    for (let i = 0; i < Math.min(lowPower ? 1 : 2, need.length); i++) {
      const [, cx, cz] = need[i];
      let mesh = chunkPool.pop();
      if (!mesh) {
        mesh = new THREE.InstancedMesh(clumpGeo, grassNearMat, perChunkMax());
        mesh.receiveShadow = true;
        nearGrassGroup.add(mesh);
      }
      fillChunk(mesh, cx, cz);
      liveChunks.set(`${cx},${cz}`, mesh);
    }
  };
  const setGrassQuality = (q: GrassQ) => {
    if (!GRASS_Q[q] || q === grassQ) return;
    grassQ = q;
    // drop every patch; they regrow at the new density over the next few frames
    liveChunks.forEach((m) => { nearGrassGroup.remove(m); m.dispose(); });
    chunkPool.forEach((m) => { nearGrassGroup.remove(m); m.dispose(); });
    liveChunks.clear();
    chunkPool = [];
    clumpGeo.dispose();
    clumpGeo = trackGeo(makeClumpGeo(GRASS_Q[q].blades, 1234));
    const R = GRASS_Q[q].radius;
    uGrassFade.value.set(R * 0.62, R);
    farGrass.count = Math.floor((farGrass.userData.placed as number) * GRASS_Q[q].farFrac);
  };
  uGrassFade.value.set(GRASS_Q[grassQ].radius * 0.62, GRASS_Q[grassQ].radius);

  const petalParts: THREE.BufferGeometry[] = [];
  for (let p = 0; p < 6; p++) {
    const a = (p / 6) * Math.PI * 2;
    const pet = new THREE.SphereGeometry(0.075, 8, 6);
    pet.scale(1.65, 0.28, 0.72);
    pet.rotateY(a);
    pet.translate(Math.cos(a) * 0.11, 0.34, Math.sin(a) * 0.11);
    petalParts.push(pet);
  }
  const daisyPetalGeo = trackGeo(mergeCleanGeos(petalParts));
  const daisyCenterGeo = trackGeo(new THREE.SphereGeometry(0.07, 10, 8));
  daisyCenterGeo.scale(1, 0.55, 1);
  daisyCenterGeo.translate(0, 0.35, 0);

  const cupParts: THREE.BufferGeometry[] = [];
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    const cup = new THREE.SphereGeometry(0.085, 8, 6);
    cup.scale(1.25, 0.55, 0.95);
    cup.rotateZ(-0.35);
    cup.rotateY(a);
    cup.translate(Math.cos(a) * 0.075, 0.36, Math.sin(a) * 0.075);
    cupParts.push(cup);
  }
  const buttercupGeo = trackGeo(mergeCleanGeos(cupParts));

  const stemGeoParts: THREE.BufferGeometry[] = [];
  const mainStem = new THREE.CylinderGeometry(0.014, 0.02, 0.35, 5);
  mainStem.translate(0, 0.175, 0);
  stemGeoParts.push(mainStem);
  [-1, 1].forEach((side) => {
    const lf = new THREE.SphereGeometry(0.065, 6, 5);
    lf.scale(1.5, 0.25, 0.7);
    lf.rotateZ(side * 0.45);
    lf.translate(side * 0.07, 0.11, 0);
    stemGeoParts.push(lf);
  });
  const flowerStemGeo = trackGeo(mergeCleanGeos(stemGeoParts));

  const daisyCount = 1400;
  const buttercupCount = 1200;

  const daisyPetalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfffaf2, roughness: 0.55 }));
  const daisyCenterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffca3a, roughness: 0.5 }));
  const buttercupMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffdf42, roughness: 0.48 }));
  const flowerStemMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4ca346, roughness: 0.82 }));
  applyPlantBend(daisyPetalMat, 0.38, 0.06);
  applyPlantBend(daisyCenterMat, 0.38, 0.06);
  applyPlantBend(buttercupMat, 0.38, 0.06);
  applyPlantBend(flowerStemMat, 0.38, 0.06);

  const daisyPetalsInst = new THREE.InstancedMesh(daisyPetalGeo, daisyPetalMat, daisyCount);
  const daisyCentersInst = new THREE.InstancedMesh(daisyCenterGeo, daisyCenterMat, daisyCount);
  const daisyStemsInst = new THREE.InstancedMesh(flowerStemGeo, flowerStemMat, daisyCount);

  const buttercupsInst = new THREE.InstancedMesh(buttercupGeo, buttercupMat, buttercupCount);
  const buttercupStemsInst = new THREE.InstancedMesh(flowerStemGeo, flowerStemMat, buttercupCount);

  // flowers grow in little clusters tucked inside grass clumps
  const flowerClumpMax = 900;
  const flowerClumps = new THREE.InstancedMesh(farClumpGeo, grassFarMat, flowerClumpMax);
  let fcPlaced = 0;
  let dPlaced = 0;
  let bPlaced = 0;
  for (let i = 0; i < 9000 && fcPlaced < flowerClumpMax && (dPlaced < daisyCount || bPlaced < buttercupCount); i++) {
    const cx = Math.sin(i * 12.9898) * 116;
    const cz = Math.cos(i * 78.233) * 116;
    if (getPathFactor(cx, cz) > 0.25 || getStreamDepth(cx, cz) > 0.05) continue;
    if (grassDensityAt(cx, cz) < 0.45) continue; // flowers sit in the fuller patches
    if (accentAt(cx, cz) < 0) continue;
    // the clump the flowers grow out of
    grassDummy.position.set(cx, getTerrainHeight(cx, cz) - 0.015, cz);
    grassDummy.rotation.set(0, i * 1.7, 0);
    grassDummy.scale.set(1.5, 1.35, 1.5);
    grassDummy.updateMatrix();
    flowerClumps.setMatrixAt(fcPlaced, grassDummy.matrix);
    grassCol.setHex(regionGrassHex[getRegionAt(cx, cz).id] ?? 0x72bc58);
    tintGrassPatch(grassCol, cx, cz);
    flowerClumps.setColorAt(fcPlaced, grassCol);
    fcPlaced++;
    const daisy = i % 2 === 0;
    const n = 2 + (i % 3);
    for (let k = 0; k < n; k++) {
      const a = k * 2.4 + i;
      const r = 0.06 + (k % 2) * 0.1;
      const fx = cx + Math.cos(a) * r;
      const fz = cz + Math.sin(a) * r;
      dummy.position.set(fx, getTerrainHeight(fx, fz), fz);
      dummy.rotation.set(((k % 3) - 1) * 0.12, a, ((i % 3) - 1) * 0.08);
      dummy.scale.setScalar(0.5 + ((i + k) % 4) * 0.07);
      dummy.updateMatrix();
      if (daisy && dPlaced < daisyCount) {
        daisyPetalsInst.setMatrixAt(dPlaced, dummy.matrix);
        daisyCentersInst.setMatrixAt(dPlaced, dummy.matrix);
        daisyStemsInst.setMatrixAt(dPlaced, dummy.matrix);
        dPlaced++;
      } else if (!daisy && bPlaced < buttercupCount) {
        buttercupsInst.setMatrixAt(bPlaced, dummy.matrix);
        buttercupStemsInst.setMatrixAt(bPlaced, dummy.matrix);
        bPlaced++;
      }
    }
  }
  flowerClumps.count = fcPlaced;
  flowerClumps.instanceMatrix.needsUpdate = true;
  if (flowerClumps.instanceColor) flowerClumps.instanceColor.needsUpdate = true;
  flowerClumps.computeBoundingSphere();
  flowerClumps.receiveShadow = true;
  group.add(flowerClumps);

  /** A/B grass test. 'old' = the existing 3D clump grass (unchanged); 'new' = painterly ground, no clumps. */
  const setGrassMode = (mode: 'old' | 'new') => {
    const isNew = mode === 'new';
    uGrassStyle.value = isNew ? 1 : 0;
    grassClumpsOn = !isNew;
    farGrass.visible = !isNew;
    flowerClumps.visible = !isNew;
    nearGrassGroup.visible = !isNew;
  };
  daisyPetalsInst.count = dPlaced;
  daisyCentersInst.count = dPlaced;
  daisyStemsInst.count = dPlaced;
  buttercupsInst.count = bPlaced;
  buttercupStemsInst.count = bPlaced;

  [
    daisyPetalsInst,
    daisyCentersInst,
    daisyStemsInst,
    buttercupsInst,
    buttercupStemsInst,
  ].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // ---------------------------------------------------------------------------
  // 8. Layered Rolling Valley Hills (Atmospheric Depth Silhouettes)
  // ---------------------------------------------------------------------------
  const innerRidgeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x6f9e85, roughness: 0.95, metalness: 0 }),
  );
  const farRidgeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8cb3b5, roughness: 0.96, metalness: 0 }),
  );
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const dist = 162 + (i % 3) * 14;
    const h = 20 + (i % 4) * 7;
    const hill = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(30, h, 20)), innerRidgeMat);
    hill.position.set(Math.cos(a) * dist, h * 0.34 - 2, Math.sin(a) * dist);
    hill.scale.set(1.3, 1, 0.9);
    hill.rotation.y = a;
    group.add(hill);
  }
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.18;
    const dist = 198 + (i % 2) * 18;
    const h = 30 + (i % 4) * 9;
    const peak = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(36, h, 20)), farRidgeMat);
    peak.position.set(Math.cos(a) * dist, h * 0.35 - 3, Math.sin(a) * dist);
    peak.scale.set(1.4, 1, 1);
    peak.rotation.y = a;
    group.add(peak);
  }

  // ---------------------------------------------------------------------------
  // 9. Soft Drifting Sunbeam Motes & Whispering Woods Fireflies
  // ---------------------------------------------------------------------------
  const moteCount = 300;
  const motePos = new Float32Array(moteCount * 3);
  const motePhase = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const isWoods = i < 90;
    const mx = isWoods ? -16 - ((i * 37) % 72) : ((i * 53) % 210) - 105;
    const mz = isWoods ? -18 - ((i * 43) % 72) : ((i * 71) % 210) - 105;
    const my = getTerrainHeight(mx, mz) + 0.8 + (i % 7) * 0.55;
    motePos[i * 3] = mx;
    motePos[i * 3 + 1] = my;
    motePos[i * 3 + 2] = mz;
    motePhase[i] = i * 0.43;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = trackMat(
    new THREE.PointsMaterial({
      map: materials.particleSprite,
      color: 0xfff3b8,
      size: 0.45,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const motesPoints = new THREE.Points(moteGeo, moteMat);
  group.add(motesPoints);

  // ---------------------------------------------------------------------------
  // 10. Animated Countryside Butterflies (React to Bunny Squeak!)
  // ---------------------------------------------------------------------------
  const butterflies: ButterflyActor[] = [];
  const wingGeo = trackGeo(new THREE.PlaneGeometry(0.18, 0.14));
  const wingColors = [0xffcf48, 0xff94b8, 0x8ad8ff];

  const butterflySpots: Array<[number, number]> = [
    [6, 4],
    [-6, 1],
    [35, 2],
    [47, 10],
    [62, 20],
    [60, -45],
    [-16, -24],
    [-42, 48],
    [12, 20],
  ];

  butterflySpots.forEach(([bx, bz], i) => {
    const bGroup = new THREE.Group();
    const wMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: wingColors[i % wingColors.length],
        roughness: 0.5,
        side: THREE.DoubleSide,
      }),
    );
    const leftWing = new THREE.Mesh(wingGeo, wMat);
    leftWing.position.x = -0.09;
    const rightWing = new THREE.Mesh(wingGeo, wMat);
    rightWing.position.x = 0.09;
    bGroup.add(leftWing, rightWing);
    const baseY = getTerrainHeight(bx, bz) + 1.4;
    bGroup.position.set(bx, baseY, bz);
    group.add(bGroup);

    butterflies.push({
      group: bGroup,
      leftWing,
      rightWing,
      centerX: bx,
      centerZ: bz,
      baseY,
      radius: 2.2 + (i % 3) * 0.8,
      speed: 0.7 + (i % 4) * 0.18,
      phase: i * 1.4,
      exciteTimer: 0,
      scatterX: 0,
      scatterY: 0,
      scatterZ: 0,
      scatterTimer: 0,
    });
  });

  // ---------------------------------------------------------------------------
  // 11. 3D Active Waypoint Sky Beacon (Shows Where to Go Next!)
  // ---------------------------------------------------------------------------
  const waypointGroup = new THREE.Group();
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffe270,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const beamMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.55, 0.95, 28, 16, 1, true)),
    beamMat,
  );
  beamMesh.position.y = 14;
  const waypointRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffe270,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const waypointRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(1.5, 1.95, 28)),
    waypointRingMat,
  );
  waypointRing.rotation.x = -Math.PI / 2;
  waypointRing.position.y = 0.12;
  const beaconDiamond = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.65, 0)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffdf66,
        emissive: 0xffb326,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      }),
    ),
  );
  beaconDiamond.position.y = 4.5;
  waypointGroup.add(beamMesh, waypointRing, beaconDiamond);
  waypointGroup.visible = false;
  group.add(waypointGroup);

  let sunbellActive = false;
  let activeTrialId: string | null = null;
  let activeTrialMask = 0;

  // ---------------------------------------------------------------------------
  // Dynamic Update & Interactive Hooks
  // ---------------------------------------------------------------------------
  const triggerMushroomBounce = (index: number) => {
    const actor = bouncyMushrooms[index];
    if (actor) actor.bouncePhase = 1.0;
  };

  const triggerRegrowBellSwing = () => {
    regrowBellSwingTimer = 2.0;
  };

  const triggerSqueakReaction = (playerPos: THREE.Vector3) => {
    for (const b of butterflies) {
      if (Math.hypot(b.group.position.x - playerPos.x, b.group.position.z - playerPos.z) < 9.5) {
        b.exciteTimer = 2.2;
      }
    }
  };

  const setWaypoint = (x: number | null, z: number | null, ready = false) => {
    if (x === null || z === null) {
      waypointGroup.visible = false;
      return;
    }
    waypointGroup.visible = true;
    waypointGroup.position.set(x, getTerrainHeight(x, z), z);
    beamMat.color.setHex(ready ? 0x67e883 : 0xffe270);
    waypointRingMat.color.setHex(ready ? 0x67e883 : 0xffe270);
  };

  let activeTrialNextIndex = 0;

  const setActiveTrial = (courseId: string | null, collectedMask: number) => {
    activeTrialId = courseId;
    activeTrialMask = collectedMask;

    // Determine next uncollected ring index so it gets a bright beacon & guiding orbs
    activeTrialNextIndex = -1;
    if (courseId) {
      const course = TRIAL_COURSES.find((c) => c.id === courseId);
      if (course) {
        for (let i = 0; i < course.rings.length; i++) {
          if ((collectedMask & (1 << i)) === 0) {
            activeTrialNextIndex = i;
            break;
          }
        }
      }
    }

    trialRingGroups.forEach((actors, id) => {
      actors.forEach((actor, idx) => {
        const isCourseActive = id === courseId;
        const isRemaining = isCourseActive && (collectedMask & (1 << idx)) === 0;
        const isNext = isRemaining && idx === activeTrialNextIndex;
        actor.group.visible = isRemaining;
        actor.torus.material = isNext ? nextRingMat : activeRingMat;
        actor.beacon.visible = isNext;
        actor.pointer.visible = isNext;

        // Show airborne breadcrumb orbs leading toward upcoming rings
        const nextRingRemaining = isCourseActive && (collectedMask & (1 << (idx + 1))) === 0;
        actor.crumbsToNext.forEach((orb) => {
          orb.visible = isCourseActive && nextRingRemaining && idx >= activeTrialNextIndex - 1;
        });
      });
    });
  };

  const setCompletedQuests = (completedQuests: string[]) => {
    if (marketBasketVisual) {
      marketBasketVisual.visible = completedQuests.includes('market_restock');
    }
    if (brookWishVisual) {
      brookWishVisual.visible = completedQuests.includes('brook_wish');
    }
    if (woodsRingVisual) {
      woodsRingVisual.visible = completedQuests.includes('woods_ring');
    }
    if (windmillRibbonsGroup) {
      windmillRibbonsGroup.visible = completedQuests.includes('windmill_sails');
    }
    celebrationCakeVisual.visible = completedQuests.includes('hazel_celebration_cake');
    sunbellActive = completedQuests.includes('hilltop_bell');
    crystalQuestActive = completedQuests.includes('ridge_crystals');
    ridgeCrystalMat.emissiveIntensity = crystalQuestActive ? 1.15 : 0.5;
  };

  const triggerCrystalArchChime = () => {
    crystalChimePulse = 2.4;
  };


  // ===========================================================================
  // Way-finding landmarks: tall waving pennants + floating name labels that stay
  // readable from far away and fade out once you're close (no clutter up close)
  // ===========================================================================
  const landmarkFlags: Array<{ geo: THREE.BufferGeometry; base: Float32Array; phase: number }> = [];
  const landmarkLabels: Array<{ sprite: THREE.Sprite; pos: THREE.Vector3 }> = [];
  const makeLabelTexture = (icon: string, text: string, color: string) => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 160;
    const x = c.getContext('2d')!;
    const r = 70;
    x.fillStyle = 'rgba(255,255,255,0.96)';
    x.strokeStyle = color;
    x.lineWidth = 12;
    x.beginPath();
    x.roundRect(10, 10, 620, 140, r);
    x.fill();
    x.stroke();
    x.font = '84px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    x.textBaseline = 'middle';
    x.fillText(icon, 44, 84);
    x.fillStyle = '#1d3526';
    x.font = '800 64px Outfit, "Plus Jakarta Sans", system-ui, sans-serif';
    x.fillText(text, 150, 86, 460);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return trackTex(t);
  };
  const addLandmark = (x: number, z: number, baseY: number, height: number, flagHex: number, icon: string, label: string, labelColor: string) => {
    const g = new THREE.Group();
    g.position.set(x, baseY, z);
    const stripe = trackMat(new THREE.MeshStandardMaterial({ color: 0xfdf6ec, roughness: 0.6 }));
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.1, height, 12)), stripe);
    pole.position.y = height / 2;
    pole.castShadow = true;
    const finial = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.17, 16, 12)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xf6c453, emissive: 0xd99a1e, emissiveIntensity: 0.8, metalness: 0.5, roughness: 0.3 })),
    );
    finial.position.y = height + 0.12;
    const flagGeo = trackGeo(new THREE.PlaneGeometry(2.6, 1.5, 14, 4));
    flagGeo.translate(1.3, 0, 0);
    const flag = new THREE.Mesh(
      flagGeo,
      trackMat(new THREE.MeshStandardMaterial({ color: flagHex, roughness: 0.75, side: THREE.DoubleSide, emissive: flagHex, emissiveIntensity: 0.18 })),
    );
    flag.position.y = height - 0.95;
    flag.castShadow = true;
    g.add(pole, finial, flag);
    group.add(g);
    landmarkFlags.push({ geo: flagGeo, base: (flagGeo.attributes.position.array as Float32Array).slice(), phase: x * 0.3 + z * 0.2 });
    void icon;
    void label;
    void labelColor;
  };
  // Glowing ground rings at the exact spot you need to stand to play/enter.
  // Always in view behind the bunny, pulse gently, and brighten when you step inside.
  const groundBeacons: Array<{ x: number; z: number; r: number; glow: number; ringMat: THREE.MeshStandardMaterial; fillMat: THREE.MeshBasicMaterial; dots: THREE.Group }> = [];
  const beaconFillTex = trackTex((() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(128, 128, 40, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0.9)');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })());
  const addGroundBeacon = (x: number, z: number, r: number, hex: number) => {
    const y = getTerrainHeight(x, z);
    const ringMat = trackMat(new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.2, transparent: true, opacity: 0.7, depthWrite: false }));
    const fillMat = trackMat(new THREE.MeshBasicMaterial({ map: beaconFillTex, color: hex, transparent: true, opacity: 0.2, depthWrite: false }));
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(r, 0.09, 8, 96)), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.08, z);
    const fill = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(r, 64)), fillMat);
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(x, y + 0.05, z);
    fill.renderOrder = 3;
    const dots = new THREE.Group();
    dots.position.set(x, y + 0.1, z);
    const dotGeo = trackGeo(new THREE.SphereGeometry(0.09, 10, 8));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const d = new THREE.Mesh(dotGeo, ringMat);
      d.position.set(Math.cos(a) * (r + 0.28), 0, Math.sin(a) * (r + 0.28));
      dots.add(d);
    }
    group.add(ring, fill, dots);
    groundBeacons.push({ x, z, r, glow: 0, ringMat, fillMat, dots });
  };
  addGroundBeacon(0, -7, 3.7, 0x2fb85d);
  addGroundBeacon(ORDER_BOARD_POS.x, ORDER_BOARD_POS.z, 3.85, 0xf28c28);
  addGroundBeacon(BRIGADE_POST_POS.x, BRIGADE_POST_POS.z, 3.4, 0xe8455e);
  addGroundBeacon(FURNITURE_SHOP_FRONT.x, FURNITURE_SHOP_FRONT.z, 2.2, 0xd9895b);

  // Eye-level painted Bunny Brigade banner on two posts with carrot bunting,
  // set just outside the ring and turned to face the path from the village
  {
    const toVillage = new THREE.Vector2(0 - BRIGADE_POST_POS.x, -7 - BRIGADE_POST_POS.z).normalize();
    const side = new THREE.Vector2(-toVillage.y, toVillage.x);
    void side;
    // stands just behind the ring, facing the village path
    const bx = BRIGADE_POST_POS.x - toVillage.x * 3.9;
    const bz = BRIGADE_POST_POS.z - toVillage.y * 3.9;
    const g = new THREE.Group();
    g.position.set(bx, getTerrainHeight(bx, bz), bz);
    g.rotation.y = Math.atan2(toVillage.x, toVillage.y);
    const postMat = materials.woodTimber;
    [-1.35, 1.35].forEach((px) => {
      const p = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 2.3, 10)), postMat);
      p.position.set(px, 1.15, 0);
      p.castShadow = true;
      const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.16, 0.3, 10)), trackMat(new THREE.MeshStandardMaterial({ color: 0xf07a1e, roughness: 0.5 })));
      cap.position.set(px, 2.42, 0);
      g.add(p, cap);
    });
    const bannerTex = trackTex((() => {
      const c = document.createElement('canvas');
      c.width = 768;
      c.height = 256;
      const x = c.getContext('2d')!;
      x.fillStyle = '#e8455e';
      x.beginPath();
      x.roundRect(6, 6, 756, 244, 40);
      x.fill();
      x.strokeStyle = '#fff4e2';
      x.lineWidth = 12;
      x.beginPath();
      x.roundRect(22, 22, 724, 212, 30);
      x.stroke();
      // painted carrot
      x.save();
      x.translate(110, 128);
      x.rotate(0.5);
      x.fillStyle = '#ff8c24';
      x.beginPath();
      x.moveTo(-30, -40);
      x.quadraticCurveTo(0, -55, 30, -40);
      x.lineTo(0, 75);
      x.closePath();
      x.fill();
      x.fillStyle = '#4caf50';
      for (const dx of [-14, 0, 14]) {
        x.beginPath();
        x.ellipse(dx, -60, 8, 22, dx * 0.03, 0, Math.PI * 2);
        x.fill();
      }
      x.restore();
      x.fillStyle = '#fff8ec';
      x.font = '800 96px Outfit, "Plus Jakarta Sans", system-ui, sans-serif';
      x.textBaseline = 'middle';
      x.fillText('Bunny Brigade', 190, 120, 540);
      x.font = '700 40px Outfit, system-ui, sans-serif';
      x.fillStyle = '#ffe0c2';
      x.fillText('Step in the red ring to play', 194, 196, 530);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })());
    const face = trackMat(new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.7, emissive: 0x3a0a10, emissiveIntensity: 0.15 }));
    const board = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.87, 0.08)), [materials.woodPlank, materials.woodPlank, materials.woodPlank, materials.woodPlank, face, face]);
    board.position.set(0, 1.55, 0);
    board.castShadow = true;
    g.add(board);
    // carrot-orange & cream bunting along the top
    for (let i = 0; i < 9; i++) {
      const tri = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.11, 0.26, 3)),
        trackMat(new THREE.MeshStandardMaterial({ color: i % 2 ? 0xfff4e2 : 0xff8c24, roughness: 0.8 })),
      );
      tri.rotation.z = Math.PI;
      tri.position.set(-1.2 + i * 0.3, 2.12 - Math.sin((i / 8) * Math.PI) * 0.1, 0.02);
      g.add(tri);
    }
    group.add(g);
  }

  addLandmark(0, -7, getTerrainHeight(0, -7) + 2.9, 7.4, 0x2fb85d, '🏡', 'Cloverfield Square', '#2fb85d');
  addLandmark(ORDER_BOARD_POS.x + 1.7, ORDER_BOARD_POS.z - 0.9, getTerrainHeight(ORDER_BOARD_POS.x + 1.7, ORDER_BOARD_POS.z - 0.9), 9.2, 0xf28c28, '📋', 'Village Orders', '#f28c28');
  {
    const tv = new THREE.Vector2(0 - BRIGADE_POST_POS.x, -7 - BRIGADE_POST_POS.z).normalize();
    const fx = BRIGADE_POST_POS.x - tv.x * 4.1 + tv.y * 2.1;
    const fz = BRIGADE_POST_POS.z - tv.y * 4.1 - tv.x * 2.1;
    addLandmark(fx, fz, getTerrainHeight(fx, fz), 9.6, 0xe8455e, '🥕', 'Bunny Brigade', '#e8455e');
  }
  const updateLandmarks = (camPos: THREE.Vector3, time: number) => {
    for (const f of landmarkFlags) {
      const p = f.geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const bx = f.base[i * 3];
        const by = f.base[i * 3 + 1];
        const k = bx / 2.6;
        p.setZ(i, Math.sin(bx * 2.2 - time * 4 + f.phase) * 0.22 * k + Math.sin(by * 3 + time * 2.6) * 0.05 * k);
      }
      p.needsUpdate = true;
    }
    void camPos;
    for (const b of groundBeacons) {
      const inside = Math.hypot(uPlayerPos.value.x - b.x, uPlayerPos.value.z - b.z) <= b.r;
      b.glow = THREE.MathUtils.lerp(b.glow, inside ? 1 : 0, 0.08);
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.4 + b.x);
      b.ringMat.opacity = 0.55 + pulse * 0.25 + b.glow * 0.2;
      b.ringMat.emissiveIntensity = 0.9 + pulse * 0.5 + b.glow * 1.2;
      b.fillMat.opacity = 0.16 + pulse * 0.08 + b.glow * 0.22;
      b.dots.rotation.y = time * 0.35;
    }
  };

  const updateShaderUniforms = (camPos: THREE.Vector3, playerPos: THREE.Vector3, time: number) => {
    updateLandmarks(camPos, time);
    uCamPos.value.copy(camPos);
    uPlayerPos.value.copy(playerPos);
    uTime.value = time;
    updateNearGrass(playerPos.x, playerPos.z);
  };

  const update: WorldEnvironment['update'] = (time, dt, playerSpeed = 0, onBushRustle) => {
    // Smoothly spring-follow player position for bending grass & flowers
    const bendFollow = 1 - Math.exp(-12 * dt);
    uBendPos.value.x += (uPlayerPos.value.x - uBendPos.value.x) * bendFollow;
    uBendPos.value.y += (uPlayerPos.value.y - uBendPos.value.y) * bendFollow;
    uBendPos.value.z += (uPlayerPos.value.z - uBendPos.value.z) * bendFollow;
    const targetStrength = Math.min(1.25, 0.75 + playerSpeed * 0.08);
    uBendPos.value.w += (targetStrength - uBendPos.value.w) * (1 - Math.exp(-8 * dt));
    // a slower trail of where the bunny was: blades it just left spring back with a wobble
    const trailFollow = 1 - Math.exp(-3 * dt);
    uBendTrail.value.x += (uBendPos.value.x - uBendTrail.value.x) * trailFollow;
    uBendTrail.value.y += (uBendPos.value.y - uBendTrail.value.y) * trailFollow;
    uBendTrail.value.z += (uBendPos.value.z - uBendTrail.value.z) * trailFollow;
    uBendTrail.value.w += (uBendPos.value.w - uBendTrail.value.w) * trailFollow;

    // Animate waterfall flowing curtain & bubbling mist
    waterfallCurtainTex.offset.y = (time * 0.95) % 1;
    for (const mp of waterfallMistPuffs) {
      mp.mesh.position.y = mp.baseY + Math.abs(Math.sin(time * 2.8 + mp.phase)) * 0.34;
      const ms = 0.85 + Math.sin(time * 3.4 + mp.phase) * 0.25;
      mp.mesh.scale.set(ms * 1.15, ms * 0.68, ms);
    }

    // Rustle & shake nearby shrubs + hiding bushes when the bunny brushes past them
    const px = uPlayerPos.value.x;
    const pz = uPlayerPos.value.z;
    if (shrubsMeshRef) {
      let shrubDirty = false;
      for (let i = 0; i < WORLD_LAYOUT.shrubs.length; i++) {
        if (shrubCooldowns[i] > 0) shrubCooldowns[i] = Math.max(0, shrubCooldowns[i] - dt);
        const s = WORLD_LAYOUT.shrubs[i];
        const dx = px - s.x;
        const dz = pz - s.z;
        const hitR = 0.95 * s.scale + 0.55;
        if (playerSpeed > 0.6 && shrubCooldowns[i] <= 0 && dx * dx + dz * dz < hitR * hitR) {
          shrubShakeTimers[i] = 0.72;
          shrubCooldowns[i] = 1.05;
          if (onBushRustle) onBushRustle(s.x, shrubBaseYs[i] + 0.35, s.z);
        }
        if (shrubShakeTimers[i] > 0) {
          shrubDirty = true;
          shrubShakeTimers[i] = Math.max(0, shrubShakeTimers[i] - dt);
          const amp = shrubShakeTimers[i] / 0.72;
          const wiggle = Math.sin(time * 32 + i) * 0.16 * amp;
          dummy.position.set(s.x, shrubBaseYs[i], s.z);
          dummy.rotation.set(wiggle, s.tint * Math.PI * 2, wiggle * 0.8);
          const scPulse = s.scale * (1 + Math.sin(amp * Math.PI) * 0.08);
          dummy.scale.set(scPulse, s.scale * (1 - amp * 0.06), scPulse);
          dummy.updateMatrix();
          shrubsMeshRef.setMatrixAt(i, dummy.matrix);
        }
      }
      if (shrubDirty) {
        shrubsMeshRef.instanceMatrix.needsUpdate = true;
      }
    }

    for (const hb of hidingBushActors) {
      if (hb.cooldown > 0) hb.cooldown = Math.max(0, hb.cooldown - dt);
      const dx = px - hb.x;
      const dz = pz - hb.z;
      if (playerSpeed > 0.6 && hb.cooldown <= 0 && dx * dx + dz * dz < 1.85 * 1.85) {
        hb.shake = 0.75;
        hb.cooldown = 1.1;
        if (onBushRustle) onBushRustle(hb.x, hb.y + 0.45, hb.z);
      }
      if (hb.shake > 0) {
        hb.shake = Math.max(0, hb.shake - dt);
        const amp = hb.shake / 0.75;
        hb.group.rotation.z = Math.sin(time * 30) * 0.12 * amp;
        hb.group.rotation.x = Math.cos(time * 27) * 0.1 * amp;
      } else if (hb.group.rotation.z !== 0 || hb.group.rotation.x !== 0) {
        hb.group.rotation.z = 0;
        hb.group.rotation.x = 0;
      }
    }
    if (windmillBlades) {
      windmillBlades.rotation.z -= dt * 0.45;
    }
    if (millhouseWheel) {
      millhouseWheel.rotation.x -= dt * 0.72;
    }
    if (observatoryTelescope) {
      observatoryTelescope.rotation.y = Math.sin(time * 0.3) * 0.35;
    }

    for (let i = 0; i < trialGateStars.length; i++) {
      const gs = trialGateStars[i];
      gs.mesh.rotation.y = time * 1.9 + i;
      gs.mesh.position.y = gs.baseY + Math.sin(time * 3.0 + i) * 0.22;
    }

    // Order Board hanging lantern sway, ready star glow, & 3D goods exchange animation
    if (orderBoardLanternPivot) {
      orderBoardLanternPivot.rotation.z = Math.sin(time * 1.9) * 0.09;
    }
    if (orderBoardReadyRibbon && orderBoardReady) {
      orderBoardReadyRibbon.rotation.y = time * 1.85;
      orderBoardReadyRibbon.position.y = 3.45 + Math.sin(time * 3.6) * 0.14;
    }
    if (orderBoardRingMat) {
      orderBoardRingMat.opacity = orderBoardReady
        ? 0.62 + Math.sin(time * 4.2) * 0.22
        : 0.32;
      orderBoardRingMat.color.setHex(orderBoardReady ? 0xffc736 : 0xd9a85b);
    }
    if (orderBasketGroup && orderBasketBounce > 0) {
      orderBasketBounce = Math.max(0, orderBasketBounce - dt * 3.2);
      const b = Math.sin(orderBasketBounce * Math.PI * 2.5) * 0.16 * orderBasketBounce;
      orderBasketGroup.scale.set(1 + b, 1 - b * 0.9, 1 + b);
      if (orderBasketBounce === 0) {
        orderBasketGroup.scale.set(1, 1, 1);
      }
    }

    for (const p of deliveryProps) {
      if (!p.active) continue;
      if (p.delay > 0) {
        p.delay -= dt;
        continue;
      }
      if (!p.group.visible) {
        p.group.visible = true;
      }
      if (p.t < p.duration) {
        p.t = Math.min(p.duration, p.t + dt);
        const u = p.t / p.duration;
        const x = THREE.MathUtils.lerp(p.startX, p.endX, u);
        const z = THREE.MathUtils.lerp(p.startZ, p.endZ, u);
        const y = THREE.MathUtils.lerp(p.startY, p.endY, u) + Math.sin(u * Math.PI) * p.arcHeight;
        p.group.position.set(x, y, z);
        p.group.rotation.y += p.spinSpeed * dt;
        p.group.rotation.x += p.spinSpeed * 0.65 * dt;
        if (p.t >= p.duration) {
          orderBasketBounce = 1.0;
          p.group.rotation.set(0.25, p.group.rotation.y, 0.2);
        }
      } else {
        p.settleTimer -= dt;
        if (p.settleTimer <= 0) {
          p.active = false;
          p.group.visible = false;
        } else if (p.settleTimer < 1.2) {
          p.group.scale.setScalar(Math.max(0.05, (p.settleTimer / 1.2) * 1.1));
        }
      }
    }

    for (const orb of rewardOrbs) {
      if (!orb.active) continue;
      if (orb.delay > 0) {
        orb.delay -= dt;
        continue;
      }
      if (!orb.mesh.visible) {
        orb.mesh.visible = true;
      }
      orb.t += dt;
      if (orb.t >= orb.duration) {
        orb.active = false;
        orb.mesh.visible = false;
        continue;
      }
      const u = orb.t / orb.duration;
      const x = THREE.MathUtils.lerp(orb.startX, orb.endX, u);
      const z = THREE.MathUtils.lerp(orb.startZ, orb.endZ, u);
      const y = THREE.MathUtils.lerp(orb.startY, orb.endY, u) + Math.sin(u * Math.PI) * orb.arcHeight;
      orb.mesh.position.set(x, y, z);
      orb.mesh.rotation.y += dt * 7;
      orb.mesh.scale.setScalar(0.85 + Math.sin(u * Math.PI) * 0.55);
    }

    if (regrowBellMesh) {
      if (regrowBellSwingTimer > 0) {
        regrowBellSwingTimer = Math.max(0, regrowBellSwingTimer - dt);
        regrowBellMesh.rotation.z =
          Math.sin(time * 14) * 0.45 * (regrowBellSwingTimer / 2.0);
      } else {
        regrowBellMesh.rotation.z = THREE.MathUtils.damp(regrowBellMesh.rotation.z, 0, 6, dt);
      }
    }

    if (sunbellActive) {
      sunbell.rotation.z = Math.sin(time * 4.5) * 0.16;
    }

    if (activeTrialId) {
      const actors = trialRingGroups.get(activeTrialId);
      if (actors) {
        actors.forEach((actor, idx) => {
          if ((activeTrialMask & (1 << idx)) === 0) {
            const isNext = idx === activeTrialNextIndex;
            actor.torus.rotation.y = time * (isNext ? 1.8 : 1.1) + idx * 0.5;
            actor.innerTorus.rotation.y = -time * 2.1 + idx * 0.5;
            const pulse = isNext
              ? 1.18 + Math.sin(time * 5.2) * 0.1
              : 0.96 + Math.sin(time * 3.5 + idx) * 0.06;
            actor.torus.scale.setScalar(pulse);
            actor.innerTorus.scale.setScalar(pulse);
            if (isNext) {
              actor.pointer.position.y = 3.15 + Math.sin(time * 5.0) * 0.35;
              actor.pointer.rotation.y = time * 2.4;
            }
          }
          actor.crumbsToNext.forEach((orb, ci) => {
            if (orb.visible) {
              orb.scale.setScalar(0.85 + Math.sin(time * 5.5 - ci * 0.9) * 0.32);
            }
          });
        });
      }
    }

    for (const c of cloudGroups) {
      c.group.position.x = c.baseX + Math.sin(time * 0.03 * c.speed) * 14;
      c.group.position.z = c.baseZ + Math.cos(time * 0.025 * c.speed) * 9;
    }

    for (const puff of smokePuffs) {
      const cycle = (time * puff.speed + puff.phase) % 1;
      puff.mesh.position.set(
        puff.baseX + Math.sin(cycle * Math.PI * 2 + puff.phase) * 0.25 + cycle * 0.45,
        puff.baseY + cycle * 2.8,
        puff.baseZ + Math.cos(cycle * Math.PI * 2 + puff.phase) * 0.18,
      );
      const scale = 0.55 + cycle * 1.45;
      puff.mesh.scale.setScalar(scale * (1 - cycle * 0.25));
    }

    for (const lp of lilyPads) {
      lp.mesh.position.y = lp.baseY + Math.sin(time * 2.1 + lp.phase) * 0.03;
    }

    for (const bm of bouncyMushrooms) {
      if (bm.bouncePhase > 0) {
        bm.bouncePhase = Math.max(0, bm.bouncePhase - dt * 2.2);
        const s = bm.baseScale;
        const squash = Math.sin(bm.bouncePhase * Math.PI * 3) * 0.24 * bm.bouncePhase;
        bm.group.scale.set(s * (1 + squash * 0.7), s * (1 - squash), s * (1 + squash * 0.7));
      }
    }

    const pos = moteGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < moteCount; i++) {
      const ph = motePhase[i];
      pos.setY(i, pos.getY(i) + Math.sin(time * 1.4 + ph) * dt * 0.16);
    }
    pos.needsUpdate = true;

    if (waypointGroup.visible) {
      beaconDiamond.rotation.y = time * 1.8;
      beaconDiamond.position.y = 4.4 + Math.sin(time * 2.8) * 0.45;
    }

    // Animate Starlight Crystal Arch floating orb & chime flare
    if (crystalChimePulse > 0) {
      crystalChimePulse = Math.max(0, crystalChimePulse - dt);
    }
    const baseEmissive = crystalQuestActive ? 1.15 : 0.52;
    ridgeCrystalMat.emissiveIntensity =
      baseEmissive + Math.sin(time * 2.4) * 0.14 + crystalChimePulse * 0.65;
    ridgeOrbGroup.position.y = 3.35 + Math.sin(time * 2.2) * 0.16;
    const orbSpin = 0.9 + crystalChimePulse * 3.8;
    goldenHalo.rotation.y += dt * orbSpin;
    goldenHalo.rotation.x = Math.sin(time * 1.1) * 0.35;
    innerHalo.rotation.z -= dt * (orbSpin * 1.35);

    for (const b of butterflies) {
      if (b.exciteTimer > 0) b.exciteTimer = Math.max(0, b.exciteTimer - dt);
      if (b.scatterTimer > 0) b.scatterTimer = Math.max(0, b.scatterTimer - dt);

      // Scatter away when the bunny approaches closely, then gently drift back
      const curDx = b.group.position.x - px;
      const curDz = b.group.position.z - pz;
      const curDistSq = curDx * curDx + curDz * curDz;
      if (curDistSq < 4.4 * 4.4) {
        const d = Math.max(0.25, Math.sqrt(curDistSq));
        const push = (1 - d / 4.4) * 6.5 * dt;
        b.scatterX = THREE.MathUtils.clamp(b.scatterX + (curDx / d) * push, -6.5, 6.5);
        b.scatterZ = THREE.MathUtils.clamp(b.scatterZ + (curDz / d) * push, -6.5, 6.5);
        b.scatterY = THREE.MathUtils.clamp(b.scatterY + 4.0 * dt, 0, 2.8);
        b.scatterTimer = 2.6;
      } else if (b.scatterTimer <= 0) {
        const ret = 1 - Math.exp(-1.15 * dt);
        b.scatterX += (0 - b.scatterX) * ret;
        b.scatterY += (0 - b.scatterY) * ret;
        b.scatterZ += (0 - b.scatterZ) * ret;
      } else {
        // Hover aloft briefly while scattered
        b.scatterY = THREE.MathUtils.damp(b.scatterY, 1.4, 2.2, dt);
      }

      const startled = b.exciteTimer > 0 || b.scatterTimer > 0.4;
      const speedMult = startled ? 2.3 : 1.0;
      const a = time * b.speed * speedMult + b.phase;
      const nx = b.centerX + Math.cos(a) * b.radius + b.scatterX;
      const nz = b.centerZ + Math.sin(a * 1.3) * b.radius + b.scatterZ;
      const exciteLift = b.exciteTimer > 0 ? Math.sin((b.exciteTimer / 2.2) * Math.PI) * 1.6 : 0;
      b.group.position.set(
        nx,
        b.baseY + Math.sin(time * 3.4 + b.phase) * 0.35 + exciteLift + b.scatterY,
        nz,
      );
      b.group.rotation.y = -a;
      const flap = Math.sin(time * (startled ? 28 : 16) + b.phase) * 0.85;
      b.leftWing.rotation.y = flap;
      b.rightWing.rotation.y = -flap;
    }
  };

  // gold Home Society plaque beside your burrow's front door (earned with an A review)
  const burrowB = BUILDINGS.find((x) => x.id === 'player_burrow')!;
  const plaque = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.62, 0.26, 0.05)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xf2c14a, metalness: 0.85, roughness: 0.25, emissive: 0x5a3a08, emissiveIntensity: 0.45 })),
  );
  {
    const fwd = 4.05 * (burrowB.scale ?? 1);
    const px = burrowB.x + Math.sin(burrowB.rotation) * fwd + Math.cos(burrowB.rotation) * 1.05;
    const pz = burrowB.z + Math.cos(burrowB.rotation) * fwd - Math.sin(burrowB.rotation) * 1.05;
    plaque.position.set(px, getTerrainHeight(px, pz) + 1.55, pz);
    plaque.rotation.y = burrowB.rotation;
  }
  plaque.visible = false;
  group.add(plaque);

  return {
    group,
    triggerMushroomBounce,
    triggerRegrowBellSwing,
    triggerCrystalArchChime,
    triggerSqueakReaction,
    setOrderBoardReady,
    playOrderDeliveryExchange,
    setWaypoint,
    setActiveTrial,
    setCompletedQuests,
    updateShaderUniforms,
    setGrassSway: (enabled: boolean) => {
      uWind.value = enabled ? 1 : 0;
    },
    setGrassQuality,
    setGrassMode,
    setBurrowPlaque: (on: boolean) => {
      plaque.visible = on;
    },
    update,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTexs.forEach((t) => t.dispose());
    },
  };
}
