// =============================================================================
// Bunny Brigade — full-screen 3D renderer (pure Three.js)
//
// This module ONLY draws. It reads the mini-game's existing simulation state
// (herd position, squad members, gates, enemies, carrot shots) every frame and
// mirrors it in 3D. No gameplay rules live here.
//
// Track mapping: the simulation uses u (-0.82 .. 0.82 across the bridge) and
// z (0 = far horizon, PLAYER_Z = herd line, 1.1 = behind the camera).
// =============================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeBunnyEarGeometry } from '../../game/earShape';

export const TRACK_HALF = 3.5; // metres per unit of u
export const TRACK_LEN = 46; // metres per unit of z
const SCROLL_TO_METRES = 15.9; // keeps scenery speed in step with gates

export interface SceneMember {
  fur: string;
  scarf: string;
  isLeader?: boolean;
  isBaby?: boolean;
  offsetU: number;
  offsetZ: number;
  phase: number;
}
export interface SceneGateOption {
  labelTop: string;
  labelBottom: string;
  positive: boolean;
}
export interface SceneGate {
  id: number;
  z: number;
  sway: number;
  leftTriggered: boolean;
  rightTriggered: boolean;
  left: SceneGateOption;
  right: SceneGateOption;
}
export interface SceneEnemy {
  id: number;
  kind: 'gnome' | 'mole' | 'brute' | 'barrel' | 'badger';
  u: number;
  z: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  phase: number;
  defeated: boolean;
}
export interface SceneShot {
  u: number;
  z: number;
  golden: boolean;
}
export interface SceneFrame {
  time: number;
  dt: number;
  scroll: number;
  herdU: number;
  playerZ: number;
  members: SceneMember[];
  gates: SceneGate[];
  enemies: SceneEnemy[];
  shots: SceneShot[];
  shake: number;
  chapter: number;
  running: boolean;
}
export interface BrigadeScene {
  render: (f: SceneFrame) => void;
  resize: () => void;
  /** world → CSS pixel position inside the container (null when behind camera) */
  project: (x: number, y: number, z: number) => { x: number; y: number; ppm: number } | null;
  toWorld: (u: number, z: number, playerZ: number) => { x: number; z: number };
  enemyHeadHeight: (kind: SceneEnemy['kind']) => number;
  dispose: () => void;
}

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------
let seed = 17;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rr = (a: number, b: number) => a + rnd() * (b - a);
const C = (h: string | number) => new THREE.Color(h);

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, cols: string[], r0: number, r1: number, a = 1) {
  g.globalAlpha = a;
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[(rnd() * cols.length) | 0];
    g.beginPath();
    g.ellipse(rnd() * w, rnd() * h, rr(r0, r1), rr(r0, r1) * rr(0.6, 1), rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}
function blob(r: number, detail = 4, amp = 0.1, s = 1) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).divideScalar(r);
    const k = 1 + amp * (Math.sin(v.x * 4.1 + s) * Math.sin(v.y * 3.7 - s) + 0.6 * Math.sin(v.z * 6.3 + v.x * 2 + s * 2));
    v.multiplyScalar(r * k);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
function tint(g: THREE.BufferGeometry, hex: string | number, y0?: number, y1?: number, lo = 1, hi = 1) {
  const c = C(hex);
  const p = g.attributes.position as THREE.BufferAttribute;
  const a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    let f = 1;
    if (y0 !== undefined && y1 !== undefined) {
      const t = THREE.MathUtils.clamp((p.getY(i) - y0) / (y1 - y0), 0, 1);
      f = THREE.MathUtils.lerp(lo, hi, t);
    }
    a[i * 3] = c.r * f;
    a[i * 3 + 1] = c.g * f;
    a[i * 3 + 2] = c.b * f;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function clean(g: THREE.BufferGeometry) {
  // make parts mergeable: indexed + position/normal/color only
  const out = g.index ? g : mergeVertices(g);
  ['uv', 'uv1', 'uv2'].forEach((k) => out.hasAttribute(k) && out.deleteAttribute(k));
  return out;
}
function rimify<T extends THREE.MeshStandardMaterial>(m: T, col: string, str: number, pow = 2.3): T {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      { float rim = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0., 1.);
        gl_FragColor.rgb += vec3(${col}) * pow(rim, ${pow.toFixed(2)}) * ${str.toFixed(2)}; }`,
    );
  };
  return m;
}
const NOISE_GLSL = `
  float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x), mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=.5; } return s; }
`;

// =============================================================================
export function createBrigadeScene(container: HTMLElement, opts: { lowPower: boolean }): BrigadeScene {
  const lowPower = opts.lowPower;
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(o: T) => {
    disposables.push(o);
    return o;
  };

  // ---------------- renderer, camera, post ----------------
  const renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const FOG = C('#ece3cc');
  scene.fog = new THREE.FogExp2(FOG, 0.0058);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);

  const composer = lowPower ? null : new EffectComposer(renderer);
  let bloom: UnrealBloomPass | null = null;
  if (composer) {
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.25, 0.55, 0.85);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }

  const U = { time: { value: 0 }, scroll: { value: 0 } };
  const SUN = new THREE.Vector3(0.45, 0.62, -0.64).normalize();

  // golden-hour light rig
  scene.add(new THREE.HemisphereLight(C('#cfe4ff'), C('#8aa24c'), 1.05));
  const sun = new THREE.DirectionalLight(C('#ffe2b0'), 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 26, bottom: -10, near: 1, far: 120 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  sun.position.copy(SUN).multiplyScalar(60);
  sun.target.position.set(0, 0, -8);
  scene.add(sun, sun.target);

  // ---------------- sky ----------------
  const skyU = { uTop: { value: C('#6fa8e0') }, uMid: { value: C('#a9d0ee') }, uHor: { value: C('#fbe9c8') } };
  const sky = new THREE.Mesh(
    track(new THREE.SphereGeometry(300, 40, 20)),
    track(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uTime: U.time, uSun: { value: SUN }, ...skyU },
        vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }`,
        fragmentShader: `varying vec3 vD; uniform float uTime; uniform vec3 uSun, uTop, uMid, uHor; ${NOISE_GLSL}
          void main(){ vec3 d = normalize(vD); float h = d.y;
            vec3 col = mix(uHor, uMid, smoothstep(-0.02, 0.2, h)); col = mix(col, uTop, smoothstep(0.16, 0.75, h));
            float sd = max(dot(d, uSun), 0.);
            col += vec3(1.,.93,.78) * (pow(sd, 700.)*7. + pow(sd, 14.)*.42 + pow(sd, 3.)*.1);
            vec2 cp = d.xz/(h+.2)*1.2 + vec2(uTime*.008, 0.);
            float c = smoothstep(.5,.78,fbm(cp)) * smoothstep(.02,.28,h);
            col = mix(col, vec3(1.,.985,.95), c*.62);
            gl_FragColor = vec4(col, 1.); }`,
      }),
    ),
  );
  scene.add(sky);

  // ---------------- textures ----------------
  const plankTex = canvasTex(512, 512, (g) => {
    const rows = 8;
    for (let i = 0; i < rows; i++) {
      const v = rr(-14, 14);
      g.fillStyle = `rgb(${158 + v},${108 + v},${64 + v * 0.6})`;
      g.fillRect(0, (i * 512) / rows, 512, 512 / rows);
      g.strokeStyle = 'rgba(84,50,22,0.32)';
      for (let k = 0; k < 14; k++) {
        const y = (i * 512) / rows + rnd() * (512 / rows);
        g.lineWidth = rr(0.6, 1.8);
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(170, y + rr(-3, 3), 340, y + rr(-3, 3), 512, y + rr(-2, 2));
        g.stroke();
      }
      // knots, nail heads, moss on the plank ends
      for (let k = 0; k < 2; k++) {
        g.fillStyle = 'rgba(90,54,26,0.55)';
        g.beginPath();
        g.ellipse(rnd() * 512, (i + 0.5) * (512 / rows), rr(4, 9), rr(2, 4), 0, 0, 7);
        g.fill();
      }
      g.fillStyle = 'rgba(60,40,30,0.8)';
      [18, 494].forEach((x) => [0.3, 0.7].forEach((f) => { g.beginPath(); g.arc(x, (i + f) * (512 / rows), 2.4, 0, 7); g.fill(); }));
      g.fillStyle = 'rgba(46,24,10,0.7)';
      g.fillRect(0, (i * 512) / rows, 512, 3);
    }
    g.globalAlpha = 0.55;
    speckle(g, 40, 512, 120, ['#6f8d3a', '#7d9c44', '#5d7a30'], 2, 7, 0.8);
    g.translate(472, 0);
    speckle(g, 40, 512, 120, ['#6f8d3a', '#7d9c44', '#5d7a30'], 2, 7, 0.8);
    g.globalAlpha = 1;
  });
  track(plankTex);
  const grassTex = canvasTex(512, 512, (g) => {
    g.fillStyle = '#6faa3a';
    g.fillRect(0, 0, 512, 512);
    speckle(g, 512, 512, 260, ['#5f9a2e', '#82be47', '#90c94f'], 12, 40, 0.35);
    const cols = ['#4f8b26', '#5e9d2f', '#78b640', '#8cc84d', '#a3d35b', '#c3e172', '#e0d870'];
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * 512, y = rnd() * 512, l = rr(3, 9), a = rr(-0.5, 0.5);
      g.strokeStyle = cols[(rnd() * cols.length) | 0];
      g.lineWidth = rr(0.8, 2);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l);
      g.stroke();
    }
  });
  grassTex.repeat.set(10, 30);
  track(grassTex);
  const stoneTex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#8c887f';
    g.fillRect(0, 0, 256, 256);
    speckle(g, 256, 256, 300, ['#7a766e', '#a09b91', '#6c6962', '#b0aa9e'], 3, 18, 0.45);
    speckle(g, 256, 256, 60, ['#7f9a4a', '#6d8a3d'], 4, 12, 0.5);
  });
  track(stoneTex);
  const furTex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 7000; i++) {
      const x = rnd() * 256, y = rnd() * 256, v = (90 + rnd() * 90) | 0;
      g.strokeStyle = `rgb(${v},${v},${v})`;
      g.lineWidth = rr(0.5, 1.3);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + rr(-1.5, 1.5), y + rr(2, 5));
      g.stroke();
    }
  }, false);
  furTex.repeat.set(5, 5);
  track(furTex);
  const glowTex = canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
  track(glowTex);
  const capTex = canvasTex(512, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#e8573c');
    gr.addColorStop(1, '#b8331f');
    g.fillStyle = gr;
    g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 22; i++) {
      const x = rnd() * 512, y = rr(25, 190), r = rr(14, 28);
      g.fillStyle = '#fbf3e4';
      g.beginPath();
      g.ellipse(x, y, r * 1.5, r, 0, 0, 7);
      g.fill();
    }
  });
  track(capTex);

  // ---------------- materials ----------------
  const M = {
    plank: track(new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.82, bumpMap: plankTex, bumpScale: 1.2 })),
    wood: track(new THREE.MeshStandardMaterial({ color: '#8d5f36', roughness: 0.85, map: plankTex })),
    darkWood: track(new THREE.MeshStandardMaterial({ color: '#6a4628', roughness: 0.88, map: plankTex })),
    rope: track(new THREE.MeshStandardMaterial({ color: '#c9a468', roughness: 1 })),
    stone: track(new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.92, bumpMap: stoneTex, bumpScale: 2 })),
    grass: track(new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95, vertexColors: true })),
    lantern: track(new THREE.MeshStandardMaterial({ color: '#ffe2a6', emissive: C('#ffb24a'), emissiveIntensity: 2.2, roughness: 0.3 })),
    iron: track(new THREE.MeshStandardMaterial({ color: '#3e3833', roughness: 0.55, metalness: 0.6 })),
    leaf: track(rimify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), '0.55,0.6,0.2', 0.3)),
    flora: track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })),
    bark: track(new THREE.MeshStandardMaterial({ color: '#7a5434', roughness: 1 })),
    plaster: track(new THREE.MeshStandardMaterial({ color: '#f1e4c8', roughness: 0.95 })),
    cap: track(new THREE.MeshStandardMaterial({ map: capTex, roughness: 0.7 })),
    roof: track(new THREE.MeshStandardMaterial({ color: '#8a5a3a', roughness: 0.9 })),
    win: track(new THREE.MeshStandardMaterial({ color: '#ffd889', emissive: C('#ffb84d'), emissiveIntensity: 1.2 })),
  };
  M.plank.map!.repeat.set(1, 1);

  // ===========================================================================
  // World
  // ===========================================================================
  const FAR = -150;
  const NEAR = 16;
  const RANGE = NEAR - FAR;
  type Scroller = { obj: THREE.Object3D; baseZ: number };
  const scrollers: Scroller[] = [];
  const addScroller = (obj: THREE.Object3D, z: number) => {
    scene.add(obj);
    scrollers.push({ obj, baseZ: z });
  };

  // --- bridge deck (plank texture scrolls) + side beams ---
  const DECK_HALF = 3.35;
  const deckGeo = track(new THREE.PlaneGeometry(DECK_HALF * 2, RANGE, 1, 1));
  deckGeo.rotateX(-Math.PI / 2);
  const deckTex = plankTex.clone();
  track(deckTex);
  deckTex.repeat.set(1, RANGE / 4.2);
  deckTex.needsUpdate = true;
  const deckMat = track(new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.82, bumpMap: deckTex, bumpScale: 1.4 }));
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.set(0, 0, (FAR + NEAR) / 2);
  deck.receiveShadow = true;
  scene.add(deck);
  [-1, 1].forEach((s) => {
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.45, RANGE)), M.darkWood);
    beam.position.set(s * (DECK_HALF + 0.12), -0.18, (FAR + NEAR) / 2);
    beam.castShadow = beam.receiveShadow = true;
    scene.add(beam);
    // continuous top rail + twisted rope
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.16, RANGE)), M.wood);
    rail.position.set(s * (DECK_HALF + 0.12), 1.15, (FAR + NEAR) / 2);
    rail.castShadow = true;
    scene.add(rail);
    const rope = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, RANGE, 8)), M.rope);
    rope.rotation.x = Math.PI / 2;
    rope.position.set(s * (DECK_HALF + 0.16), 0.66, (FAR + NEAR) / 2);
    scene.add(rope);
  });
  // posts (every 3 m) with a lantern on every third post; scroll with the world
  const postGeo = track(new RoundedBoxGeometry(0.34, 1.55, 0.34, 2, 0.05));
  const postCapGeo = track(new RoundedBoxGeometry(0.42, 0.14, 0.42, 2, 0.04));
  for (let i = 0; i < Math.ceil(RANGE / 3); i++) {
    [-1, 1].forEach((s) => {
      const g = new THREE.Group();
      const p = new THREE.Mesh(postGeo, M.wood);
      p.position.y = 0.55;
      p.castShadow = true;
      const c = new THREE.Mesh(postCapGeo, M.darkWood);
      c.position.y = 1.36;
      g.add(p, c);
      if (i % 3 === 0) {
        const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.05, 1.0, 8)), M.iron);
        pole.position.y = 1.9;
        const lamp = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.28, 0.2)), M.lantern);
        lamp.position.y = 2.5;
        const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.2, 0.16, 4)), M.iron);
        cap.position.y = 2.72;
        cap.rotation.y = Math.PI / 4;
        const halo = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glowTex, color: '#ffbf66', transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending })));
        halo.scale.set(1.3, 1.3, 1);
        halo.position.y = 2.5;
        g.add(pole, lamp, cap, halo);
      }
      g.position.x = s * (DECK_HALF + 0.12);
      addScroller(g, FAR + i * 3);
    });
  }
  // support pilings into the river
  const pileGeo = track(new THREE.CylinderGeometry(0.28, 0.34, 3.4, 12));
  for (let i = 0; i < Math.ceil(RANGE / 7); i++) {
    [-1, 1].forEach((s) => {
      const p = new THREE.Mesh(pileGeo, M.darkWood);
      p.position.set(s * (DECK_HALF - 0.4), -1.9, 0);
      addScroller(p, FAR + i * 7 + 2);
    });
  }

  // --- the river on both sides (flowing water shader with foam rapids) ---
  const RIVER_HALF = 13.5;
  const waterMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: U.time,
        uScroll: U.scroll,
        uSun: { value: SUN },
        uShallow: { value: C('#3fb5b0') },
        uDeep: { value: C('#1a7590') },
        uSky: { value: C('#bfe0ee') },
        uFog: { value: FOG },
        uFogD: { value: 0.0058 },
        uBank: { value: RIVER_HALF },
        uDeck: { value: DECK_HALF },
      },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float uTime, uScroll, uFogD, uBank, uDeck; uniform vec3 uSun, uShallow, uDeep, uSky, uFog; varying vec3 vW; ${NOISE_GLSL}
        float wave(vec2 p){ return vn(p*.8)*.6 + vn(p*2.1 + vec2(uTime*.3, 0.))*.3 + vn(p*5.)*.1; }
        void main(){
          vec2 p = vec2(vW.x, vW.z - uScroll*1.25 - uTime*1.6);
          float e = .06; float h0 = wave(p), hx = wave(p+vec2(e,0.)), hz = wave(p+vec2(0.,e));
          vec3 N = normalize(vec3((h0-hx)/e*.45, 1., (h0-hz)/e*.45));
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1. - max(dot(N,V),0.), 3.);
          float ax = abs(vW.x);
          float depth = smoothstep(uDeck, uDeck+3.5, ax) * (1. - smoothstep(uBank-3.5, uBank, ax));
          vec3 col = mix(uShallow, uDeep, depth);
          col = mix(col, uSky, fres*.55 + .04);
          vec3 R = reflect(-V, N);
          float sp = pow(max(dot(R, uSun), 0.), 240.);
          float tw = smoothstep(.62,.92, vn(p*7. + vec2(uTime*2.3, uTime*3.)));
          col += vec3(1.,.95,.84) * sp * (2.5 + tw*14.);
          float nz = vn(p*3.2 + vec2(0., uTime*2.));
          float foamBank = 1. - smoothstep(0., 1.6, uBank - ax + (nz-.5)*1.1);
          float foamPile = 1. - smoothstep(0., .9, ax - uDeck + (nz-.5)*.6);
          float rapids = smoothstep(.72,.9, vn(p*vec2(.9,.35) + 3.)) * .7;
          float foam = clamp(max(max(foamBank, foamPile), rapids), 0., 1.);
          foam *= smoothstep(.25,.6, vn(p*5.5 + vec2(uTime*.4, uTime*1.6)) + foam*.45);
          col = mix(col, vec3(1.08), foam);
          float d = length(cameraPosition - vW);
          col = mix(col, uFog, 1. - exp(-uFogD*uFogD*d*d));
          gl_FragColor = vec4(col, .93);
        }`,
    }),
  );
  const water = new THREE.Mesh(track(new THREE.PlaneGeometry(RIVER_HALF * 2 + 2, RANGE + 40)), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.95, (FAR + NEAR) / 2 - 10);
  scene.add(water);

  // --- meadow banks: rolling, mossy-edged, scrolling texture ---
  [-1, 1].forEach((s) => {
    const geo = new THREE.PlaneGeometry(70, RANGE + 40, 70, 80);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + 35; // 0 at the river edge
      const z = p.getZ(i);
      const rise = Math.min(1, x / 3) * 1.1 + Math.max(0, x - 10) * 0.08 + Math.sin(z * 0.06 + s) * Math.min(1, x / 12) * 1.6 + Math.sin(x * 0.2 + z * 0.03) * 0.6 * Math.min(1, x / 8);
      p.setY(i, -1.2 + rise);
      const m = 0.5 + 0.5 * Math.sin(x * 0.3 + Math.cos(z * 0.2) * 2);
      const dirt = 1 - Math.min(1, x / 1.6);
      const c = new THREE.Color(0.86 + m * 0.18, 0.95 + m * 0.08, 0.78).lerp(C('#c19a68'), dirt * 0.85);
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    if (s < 0) {
      geo.scale(-1, 1, 1);
      const idx = geo.index!.array as Uint16Array | Uint32Array;
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; }
      geo.computeVertexNormals();
    }
    track(geo);
    const bank = new THREE.Mesh(geo, M.grass);
    bank.position.set(s * (RIVER_HALF + 35), 0, (FAR + NEAR) / 2 - 10);
    bank.receiveShadow = true;
    scene.add(bank);
  });

  // --- distant rolling hills & Cloverfield village on the horizon (static) ---
  const hillMat = track(new THREE.MeshStandardMaterial({ map: grassTex, color: '#cfe6a8', roughness: 1 }));
  [
    [-70, -26, -210, 90, 55, 60],
    [60, -30, -230, 100, 62, 66],
    [0, -24, -250, 80, 46, 50],
    [120, -20, -170, 60, 44, 70],
    [-130, -22, -170, 60, 42, 66],
  ].forEach(([x, y, z, rx, ry, rz]) => {
    const h = new THREE.Mesh(track(new THREE.SphereGeometry(1, 48, 24)), hillMat);
    h.scale.set(rx, ry, rz);
    h.position.set(x, y, z);
    scene.add(h);
  });
  const smoke: Array<{ s: THREE.Sprite; base: THREE.Vector3; t: number }> = [];
  const smokeMat = track(new THREE.SpriteMaterial({ map: glowTex, color: '#f4f2ee', transparent: true, opacity: 0.4, depthWrite: false }));
  const addChimneySmoke = (base: THREE.Vector3) => {
    for (let i = 0; i < 10; i++) {
      const sp = new THREE.Sprite(smokeMat.clone());
      track(sp.material);
      scene.add(sp);
      smoke.push({ s: sp, base, t: i / 10 });
    }
  };
  const village = new THREE.Group();
  scene.add(village);
  const mushroomHouse = (x: number, z: number, s: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(s);
    const wall = new THREE.Mesh(track(new THREE.CylinderGeometry(2.2, 2.4, 2.8, 32)), M.plaster);
    wall.position.y = 1.4;
    const cap = new THREE.Mesh(track(new THREE.SphereGeometry(3.4, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.56)), M.cap);
    cap.scale.set(1, 0.72, 1);
    cap.position.y = 2.7;
    const door = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 1.4, 0.1)), M.darkWood);
    door.position.set(0, 0.7, 2.32);
    const w1 = new THREE.Mesh(track(new THREE.CircleGeometry(0.32, 16)), M.win);
    w1.position.set(-1.1, 1.6, 2.06);
    w1.rotation.y = -0.45;
    const chim = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 1.4, 0.6)), M.stone);
    chim.position.set(-1.2, 4.8, -0.6);
    g.add(wall, cap, door, w1, chim);
    g.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
    village.add(g);
    addChimneySmoke(new THREE.Vector3(x - 1.2 * s, 5.6 * s, z - 0.6 * s));
  };
  const cottage = (x: number, z: number, s: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(s);
    const w = new THREE.Mesh(track(new THREE.BoxGeometry(4, 2.6, 3)), M.plaster);
    w.position.y = 1.3;
    const sh = new THREE.Shape();
    sh.moveTo(-2.5, 0);
    sh.lineTo(0, 1.9);
    sh.lineTo(2.5, 0);
    sh.lineTo(-2.5, 0);
    const roof = new THREE.Mesh(track(new THREE.ExtrudeGeometry(sh, { depth: 3.6, bevelEnabled: false })), M.roof);
    roof.position.set(0, 2.6, -1.8);
    const win = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 0.6, 0.05)), M.win);
    win.position.set(1.2, 1.5, 1.53);
    const chim = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 1.4, 0.55)), M.stone);
    chim.position.set(1.2, 4.0, -0.4);
    g.add(w, roof, win, chim);
    village.add(g);
    addChimneySmoke(new THREE.Vector3(x + 1.2 * s, 4.8 * s, z - 0.4 * s));
  };
  mushroomHouse(-24, -150, 1.6);
  cottage(26, -158, 1.5);
  mushroomHouse(46, -175, 1.0);
  cottage(-48, -168, 1.1);
  for (const [x, z] of [[-36, -140], [-10, -160], [12, -150], [36, -142], [60, -160], [-60, -150]]) {
    const t = new THREE.Mesh(track(blob(3.2, 3, 0.12, x)), M.leaf);
    tint(t.geometry, '#5aa83c', -3, 3, 0.75, 1.15);
    t.position.set(x, 3.5, z);
    village.add(t);
  }

  // --- scrolling bank decoration: trees, pines, bushes, flowers, sunflowers, rocks, lily pads ---
  const oakGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(0.28, 0.48, 3.0, 10);
    trunk.translate(0, 1.5, 0);
    parts.push(tint(clean(trunk), '#7a5434'));
    const puff = (r: number, x: number, y: number, z: number, s: number) => {
      const g = blob(r, 3, 0.1, s);
      g.translate(x, y, z);
      parts.push(tint(g, '#58a83a', y - r, y + r, 0.72, 1.18));
    };
    puff(1.9, 0, 4.0, 0, 1);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      puff(1.05, Math.cos(a) * 1.4, 3.5 + (k % 3) * 0.3, Math.sin(a) * 1.4, k + 2);
    }
    puff(1.1, 0.3, 5.3, 0.2, 9);
    return track(mergeGeometries(parts)!);
  })();
  const pineGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(0.22, 0.34, 1.6, 8);
    trunk.translate(0, 0.8, 0);
    parts.push(tint(clean(trunk), '#6a4628'));
    [[2.2, 2.6, 2.6], [1.75, 2.3, 3.8], [1.3, 2.0, 4.9], [0.8, 1.5, 5.8]].forEach(([r, h, y]) => {
      const c = new THREE.ConeGeometry(r, h, 18, 2);
      c.translate(0, y, 0);
      parts.push(tint(clean(c), '#2f6e3a', y - h / 2, y + h / 2, 0.75, 1.2));
    });
    return track(mergeGeometries(parts)!);
  })();
  const flowerPatchGeo = (variant: number) => {
    const parts: THREE.BufferGeometry[] = [];
    const cols = ['#ffd23f', '#f7f3ea', '#ffd23f', '#f06d8f', '#ffe066'];
    for (let i = 0; i < 46; i++) {
      const x = rr(-3, 3), z = rr(-3, 3);
      if (i % 2 === 0) {
        const tuft = new THREE.ConeGeometry(0.05, rr(0.35, 0.6), 4);
        tuft.translate(x, 0.2, z);
        parts.push(tint(clean(tuft), '#4f9a2f', -0.1, 0.5, 0.7, 1.25));
      } else {
        const st = new THREE.CylinderGeometry(0.012, 0.016, 0.38, 4);
        st.translate(x, 0.19, z);
        parts.push(tint(clean(st), '#4f8f2e'));
        const h = new THREE.SphereGeometry(0.075, 8, 6);
        h.scale(1, 0.55, 1);
        h.translate(x, 0.4, z);
        parts.push(tint(clean(h), cols[(i + variant) % cols.length]));
      }
    }
    return track(mergeGeometries(parts)!);
  };
  const flowerGeos = [flowerPatchGeo(0), flowerPatchGeo(2), flowerPatchGeo(3)];
  const sunflowerGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const st = new THREE.CylinderGeometry(0.04, 0.06, 2.4, 6);
    st.translate(0, 1.2, 0);
    parts.push(tint(clean(st), '#4f8f2e'));
    for (let k = 0; k < 2; k++) {
      const lf = new THREE.SphereGeometry(1, 8, 6);
      lf.scale(0.28, 0.04, 0.14);
      lf.rotateZ(k ? 0.5 : -0.5);
      lf.translate(k ? 0.25 : -0.25, 0.9 + k * 0.4, 0);
      parts.push(tint(clean(lf), '#5aa034'));
    }
    const disc = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 20);
    disc.rotateX(Math.PI / 2 - 0.35);
    disc.translate(0, 2.45, 0.05);
    parts.push(tint(clean(disc), '#5a3416'));
    for (let k = 0; k < 16; k++) {
      const p = new THREE.SphereGeometry(1, 6, 4);
      p.scale(0.08, 0.3, 0.02);
      p.translate(0, 0.38, 0);
      p.rotateZ((k / 16) * Math.PI * 2);
      p.rotateX(-0.35);
      p.translate(0, 2.45, 0.07);
      parts.push(tint(clean(p), '#f7c21c'));
    }
    return track(mergeGeometries(parts)!);
  })();
  const rockGeo = track(tint(blob(1, 3, 0.08, 4), '#ffffff', -1, 1, 0.85, 1.1));
  const lilyGeo = track(new THREE.CircleGeometry(0.5, 18, 0.3, Math.PI * 1.8));
  const lilyMat = track(new THREE.MeshStandardMaterial({ color: '#4aa858', roughness: 0.7, side: THREE.DoubleSide }));
  const bankY = (x: number) => -1.2 + Math.min(1, (x - RIVER_HALF) / 3) * 1.1 + Math.max(0, x - RIVER_HALF - 10) * 0.08;
  const decoCount = lowPower ? 0.6 : 1;
  for (let i = 0; i < Math.round(26 * decoCount); i++) {
    [-1, 1].forEach((s) => {
      const pine = rnd() < 0.4;
      const m = new THREE.Mesh(pine ? pineGeo : oakGeo, M.leaf);
      const x = RIVER_HALF + rr(6, 34);
      m.position.set(s * x, bankY(x) + 0.4, 0);
      m.scale.setScalar(rr(0.85, 1.35));
      m.rotation.y = rnd() * 6;
      m.castShadow = true;
      addScroller(m, FAR + rnd() * RANGE);
    });
  }
  for (let i = 0; i < Math.round(30 * decoCount); i++) {
    [-1, 1].forEach((s) => {
      const m = new THREE.Mesh(flowerGeos[i % 3], M.flora);
      const x = RIVER_HALF + rr(1.2, 16);
      m.position.set(s * x, bankY(x) + 0.32, 0);
      m.rotation.y = rnd() * 6;
      addScroller(m, FAR + rnd() * RANGE);
    });
  }
  for (let i = 0; i < Math.round(10 * decoCount); i++) {
    [-1, 1].forEach((s) => {
      const g = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const m = new THREE.Mesh(sunflowerGeo, M.flora);
        m.position.set(rr(-0.8, 0.8), 0, rr(-0.8, 0.8));
        m.scale.setScalar(rr(0.8, 1.15));
        m.rotation.y = s > 0 ? -0.8 + rr(-0.3, 0.3) : 0.8 + rr(-0.3, 0.3);
        m.castShadow = true;
        g.add(m);
      }
      const x = RIVER_HALF + rr(2, 8);
      g.position.set(s * x, bankY(x) + 0.35, 0);
      addScroller(g, FAR + rnd() * RANGE);
    });
  }
  for (let i = 0; i < 26; i++) {
    [-1, 1].forEach((s) => {
      const m = new THREE.Mesh(rockGeo, M.stone);
      const x = RIVER_HALF + rr(-1.2, 0.8);
      const sc = rr(0.5, 1.1);
      m.scale.set(sc * 1.3, sc * 0.75, sc);
      m.position.set(s * x, -0.95, 0);
      m.rotation.y = rnd() * 6;
      m.castShadow = true;
      addScroller(m, FAR + rnd() * RANGE);
    });
  }
  for (let i = 0; i < 18; i++) {
    [-1, 1].forEach((s) => {
      const m = new THREE.Mesh(lilyGeo, lilyMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rnd() * 6;
      m.position.set(s * rr(RIVER_HALF - 4.5, RIVER_HALF - 1.8), -0.92, 0);
      addScroller(m, FAR + rnd() * RANGE);
    });
  }

  // golden pollen in the air
  const pollenN = lowPower ? 160 : 320;
  const pollenPos = new Float32Array(pollenN * 3);
  const pollenBase: number[] = [];
  for (let i = 0; i < pollenN; i++) pollenBase.push(rr(-16, 16), rr(0.5, 7), rr(-60, 10), rnd() * 6);
  const pollenGeo = track(new THREE.BufferGeometry());
  pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPos, 3));
  const pollen = new THREE.Points(
    pollenGeo,
    track(new THREE.PointsMaterial({ map: glowTex, size: 0.14, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(3.2, 2.4, 0.8) })),
  );
  scene.add(pollen);

  // ===========================================================================
  // Bunny herd (instanced fluffy bunnies, back view)
  // ===========================================================================
  const MAXB = 48;
  const furMat = track(
    rimify(
      new THREE.MeshPhysicalMaterial({ roughness: 1, sheen: 1, sheenColor: C('#fff3e0'), sheenRoughness: 0.5, bumpMap: furTex, bumpScale: 2 }),
      '1.0,0.88,0.65',
      0.55,
    ),
  );
  const whiteFur = track(new THREE.MeshPhysicalMaterial({ color: '#fbf6ee', roughness: 1, sheen: 1, sheenColor: C('#ffffff'), bumpMap: furTex, bumpScale: 2 }));
  const canvasMat = track(new THREE.MeshStandardMaterial({ color: '#b39467', roughness: 0.95 }));
  const rollMat = track(new THREE.MeshStandardMaterial({ color: '#e2d2ae', roughness: 0.95 }));
  const bandMat = track(new THREE.MeshStandardMaterial({ color: '#3d6fc4', roughness: 0.9 }));
  const clothMat = track(new THREE.MeshStandardMaterial({ roughness: 0.9 }));
  const bodyG = track(new THREE.SphereGeometry(0.3, 20, 14).scale(1.02, 1.08, 0.95).translate(0, 0.36, 0));
  const headG = track(new THREE.SphereGeometry(0.29, 20, 14).scale(1.05, 0.97, 1).translate(0, 0.82, -0.04));
  const earsG = track(
    (() => {
      // leaf-shaped rabbit ears (cupped face toward the front of the bunny, -z)
      const ear = (side: number) => {
        const g = makeBunnyEarGeometry(0.48, 0.105, 0.46, 14);
        g.rotateY(Math.PI);
        g.rotateZ(-side * 0.2);
        g.rotateX(0.16);
        g.translate(side * 0.11, 1.0, 0.01);
        return g;
      };
      return mergeGeometries([ear(-1), ear(1)])!;
    })(),
  );
  const tailG = track(new THREE.SphereGeometry(0.11, 12, 8).translate(0, 0.3, 0.29));
  const packG = track(new RoundedBoxGeometry(0.34, 0.34, 0.18, 3, 0.06).translate(0, 0.46, 0.27));
  const rollG = track(new THREE.CylinderGeometry(0.075, 0.075, 0.4, 12).rotateZ(Math.PI / 2).translate(0, 0.66, 0.28));
  const bandG = track(new THREE.TorusGeometry(0.27, 0.038, 8, 28).rotateX(Math.PI / 2 - 0.25).translate(0, 0.93, -0.04));
  const scarfG = track(new THREE.TorusGeometry(0.22, 0.055, 8, 24).rotateX(Math.PI / 2).translate(0, 0.62, -0.02));
  const mk = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const im = new THREE.InstancedMesh(g, m, MAXB);
    im.castShadow = true;
    im.receiveShadow = true;
    im.count = 0;
    im.frustumCulled = false;
    scene.add(im);
    return im;
  };
  const herd = {
    body: mk(bodyG, furMat),
    head: mk(headG, furMat),
    ears: mk(earsG, furMat),
    tail: mk(tailG, whiteFur),
    pack: mk(packG, canvasMat),
    roll: mk(rollG, rollMat),
    band: mk(bandG, bandMat),
    scarf: mk(scarfG, clothMat),
  };
  const _m4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _c = new THREE.Color();

  // golden dust puffs kicked up by paws
  const dustN = lowPower ? 26 : 50;
  const dustMat = track(new THREE.SpriteMaterial({ map: glowTex, color: '#e8c98a', transparent: true, opacity: 0.5, depthWrite: false }));
  const dust: Array<{ s: THREE.Sprite; life: number; vx: number; vy: number }> = [];
  for (let i = 0; i < dustN; i++) {
    const sp = new THREE.Sprite(dustMat.clone());
    track(sp.material);
    sp.visible = false;
    scene.add(sp);
    dust.push({ s: sp, life: 0, vx: 0, vy: 0 });
  }
  let dustTimer = 0;

  // ===========================================================================
  // Gnomes & friends (pooled per enemy id)
  // ===========================================================================
  const skin = track(new THREE.MeshStandardMaterial({ color: '#f2c6a0', roughness: 0.8 }));
  const beardM = track(new THREE.MeshStandardMaterial({ color: '#f7f3ec', roughness: 1 }));
  const hatM = track(rimify(new THREE.MeshStandardMaterial({ color: '#d63a2f', roughness: 0.75 }), '0.6,0.2,0.15', 0.3));
  const coatM = track(new THREE.MeshStandardMaterial({ color: '#3d64b8', roughness: 0.85 }));
  const beltM = track(new THREE.MeshStandardMaterial({ color: '#5a3a1e', roughness: 0.8 }));
  const shieldM = track(new THREE.MeshStandardMaterial({ color: '#b5482f', roughness: 0.7 }));
  const moleM = track(new THREE.MeshPhysicalMaterial({ color: '#6b4a3a', roughness: 1, sheen: 1, sheenColor: C('#c9a58a') }));
  const pinkM = track(new THREE.MeshStandardMaterial({ color: '#f28794', roughness: 0.5 }));
  const badgerM = track(new THREE.MeshPhysicalMaterial({ color: '#6e7072', roughness: 1, sheen: 1, sheenColor: C('#dddddd') }));
  const stripeM = track(new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 1 }));
  const eyeM = track(new THREE.MeshStandardMaterial({ color: '#1b1410', roughness: 0.2 }));
  const barrelM = track(new THREE.MeshStandardMaterial({ color: '#9a6a3e', roughness: 0.85, map: plankTex }));
  const enemyMatsToFlash = [coatM, hatM, moleM, badgerM, barrelM];
  void enemyMatsToFlash;
  const buildEnemy = (kind: SceneEnemy['kind']) => {
    const g = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(track(geo), mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.castShadow = true;
      g.add(m);
      return m;
    };
    if (kind === 'gnome' || kind === 'brute') {
      const coat = kind === 'brute' ? track(new THREE.MeshStandardMaterial({ color: '#2f4a7e', roughness: 0.85 })) : coatM;
      add(new THREE.LatheGeometry([0.32, 0.36, 0.34, 0.28, 0.18].map((r, i) => new THREE.Vector2(r, i * 0.16)), 18), coat, 0, 0, 0);
      add(new THREE.TorusGeometry(0.33, 0.04, 6, 18).rotateX(Math.PI / 2), beltM, 0, 0.3, 0);
      add(new THREE.SphereGeometry(0.22, 16, 12), skin, 0, 0.82, 0);
      add(blob(0.2, 2, 0.15, 3), beardM, 0, 0.7, 0.12, 1.1, 1.25, 0.8);
      add(new THREE.SphereGeometry(0.06, 10, 8), pinkM, 0, 0.82, 0.21);
      for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.03, 8, 6), eyeM, sx * 0.08, 0.9, 0.18);
      const hat = add(new THREE.ConeGeometry(0.25, 0.62, 18), hatM, 0, 1.22, -0.02);
      hat.rotation.x = -0.15;
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 20).rotateX(Math.PI / 2), shieldM, 0.34, 0.38, 0.12);
      add(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6), beltM, -0.32, 0.5, 0.06).rotation.z = 0.3;
      if (kind === 'brute') g.scale.setScalar(1.45);
    } else if (kind === 'mole') {
      add(blob(0.42, 3, 0.06, 2), moleM, 0, 0.36, 0, 1, 0.9, 1.1);
      add(new THREE.SphereGeometry(0.09, 10, 8), pinkM, 0, 0.45, 0.45);
      for (const sx of [-1, 1]) {
        add(new THREE.SphereGeometry(0.035, 8, 6), eyeM, sx * 0.13, 0.56, 0.36);
        add(new THREE.SphereGeometry(0.11, 10, 8), pinkM, sx * 0.32, 0.2, 0.32, 1.2, 0.5, 1);
      }
      add(new THREE.ConeGeometry(0.2, 0.36, 14), hatM, 0, 0.82, 0);
    } else if (kind === 'barrel') {
      const b = add(new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => new THREE.Vector2(0.4 + 0.07 * Math.sin((Math.PI * i) / 8), (i / 8) * 1.0 - 0.5)), 20), barrelM, 0, 0.45, 0);
      b.rotation.z = Math.PI / 2;
      b.name = 'roll';
    } else {
      // Boss Badger
      add(blob(0.9, 3, 0.07, 6), badgerM, 0, 0.95, 0, 1.1, 1.05, 1);
      add(blob(0.55, 3, 0.06, 7), badgerM, 0, 1.95, 0.25);
      add(new THREE.SphereGeometry(0.2, 12, 10), stripeM, 0, 2.18, 0.58, 1.2, 0.6, 1.3);
      for (const sx of [-1, 1]) {
        add(new THREE.SphereGeometry(0.06, 8, 6), eyeM, sx * 0.2, 2.05, 0.7);
        add(new THREE.SphereGeometry(0.16, 10, 8), badgerM, sx * 0.4, 2.42, 0.1);
      }
      add(new THREE.SphereGeometry(0.1, 10, 8), eyeM, 0, 1.92, 0.78);
      add(new THREE.ConeGeometry(0.42, 0.7, 18), hatM, 0, 2.7, 0.1);
      g.scale.setScalar(1.3);
    }
    scene.add(g);
    return g;
  };
  const templates = new Map<SceneEnemy['kind'], THREE.Group>();
  const spawnEnemy = (kind: SceneEnemy['kind']) => {
    let t = templates.get(kind);
    if (!t) {
      t = buildEnemy(kind);
      scene.remove(t);
      templates.set(kind, t);
    }
    const g = t.clone(true);
    const mats: THREE.Material[] = [];
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material !== eyeM) {
        m.material = (m.material as THREE.Material).clone();
        mats.push(m.material as THREE.Material);
      }
    });
    scene.add(g);
    return { g, mats };
  };
  const enemyPool = new Map<number, { g: THREE.Group; kind: SceneEnemy['kind']; mats: THREE.Material[] }>();
  const enemyHeadHeight = (kind: SceneEnemy['kind']) =>
    kind === 'badger' ? 4.0 : kind === 'brute' ? 2.4 : kind === 'barrel' ? 1.1 : kind === 'mole' ? 1.25 : 1.65;

  // ===========================================================================
  // Translucent glowing gates (pooled per gate id + side)
  // ===========================================================================
  const GATE_W = 2.25;
  const GATE_H = 1.55;
  const gateShape = (() => {
    const s = new THREE.Shape();
    s.moveTo(-GATE_W / 2, 0);
    s.lineTo(-GATE_W / 2, GATE_H);
    s.quadraticCurveTo(0, GATE_H + 0.55, GATE_W / 2, GATE_H);
    s.lineTo(GATE_W / 2, 0);
    s.lineTo(-GATE_W / 2, 0);
    return s;
  })();
  const panelGeo = track(new THREE.ShapeGeometry(gateShape, 24));
  {
    // UVs 0..1 across the panel for the label texture
    const p = panelGeo.attributes.position as THREE.BufferAttribute;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = (p.getX(i) + GATE_W / 2) / GATE_W;
      uv[i * 2 + 1] = p.getY(i) / (GATE_H + 0.3);
    }
    panelGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  const framePath = new THREE.CurvePath<THREE.Vector3>();
  framePath.add(new THREE.LineCurve3(new THREE.Vector3(-GATE_W / 2, -0.05, 0), new THREE.Vector3(-GATE_W / 2, GATE_H, 0)));
  framePath.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-GATE_W / 2, GATE_H, 0), new THREE.Vector3(0, GATE_H + 0.55, 0), new THREE.Vector3(GATE_W / 2, GATE_H, 0)));
  framePath.add(new THREE.LineCurve3(new THREE.Vector3(GATE_W / 2, GATE_H, 0), new THREE.Vector3(GATE_W / 2, -0.05, 0)));
  const frameGeo = track(new THREE.TubeGeometry(framePath, 64, 0.09, 8, false));
  {
    // gnarl the wood
    const p = frameGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const n = Math.sin(y * 9 + x * 7) * 0.025 + Math.sin(y * 23 + x * 3) * 0.012;
      p.setXYZ(i, x + n, y, p.getZ(i) + n);
    }
    frameGeo.computeVertexNormals();
  }
  const thornGeo = track(
    (() => {
      const parts: THREE.BufferGeometry[] = [];
      const vine = new THREE.TubeGeometry(framePath, 80, 0.045, 6, false);
      const vp = vine.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < vp.count; i++) {
        const y = vp.getY(i), x = vp.getX(i);
        vp.setXYZ(i, x + Math.sin(y * 14) * 0.08, y, vp.getZ(i) + Math.cos(y * 14 + x * 9) * 0.1 + 0.05);
      }
      parts.push(clean(vine));
      for (let k = 0; k < 40; k++) {
        const t = k / 40;
        const pt = framePath.getPointAt(t);
        const th = new THREE.ConeGeometry(0.03, 0.14, 4);
        th.rotateZ(rr(-2.5, 2.5));
        th.rotateX(rr(-1, 1));
        th.translate(pt.x + rr(-0.1, 0.1), pt.y + rr(-0.06, 0.06), 0.08);
        parts.push(clean(th));
      }
      parts.forEach((g) => tint(g, '#5a2b1c'));
      return mergeGeometries(parts)!;
    })(),
  );
  const thornMat = track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const gateWoodMat = track(new THREE.MeshStandardMaterial({ color: '#7c5532', roughness: 0.95, map: plankTex }));
  const labelCache = new Map<string, THREE.CanvasTexture>();
  const labelTexture = (o: SceneGateOption) => {
    const key = `${o.labelTop}|${o.labelBottom}|${o.positive}`;
    let t = labelCache.get(key);
    if (t) return t;
    t = canvasTex(512, 384, (g) => {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.font = '900 170px "Fredoka", "Outfit", "Nunito", system-ui, sans-serif';
      g.lineWidth = 16;
      g.strokeStyle = o.positive ? 'rgba(14,70,120,0.85)' : 'rgba(110,16,16,0.85)';
      g.strokeText(o.labelTop, 256, 168);
      g.fillStyle = '#ffffff';
      g.fillText(o.labelTop, 256, 168);
      g.font = '800 64px "Fredoka", "Outfit", "Nunito", system-ui, sans-serif';
      g.lineWidth = 10;
      g.strokeText(o.labelBottom, 256, 290);
      g.fillStyle = o.positive ? '#eafcff' : '#fff0e8';
      g.fillText(o.labelBottom, 256, 290);
    });
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    labelCache.set(key, t);
    track(t);
    return t;
  };
  const makePanelMat = (positive: boolean, label: THREE.Texture) =>
    (
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: U.time,
          uCol: { value: positive ? new THREE.Color(0.35, 0.85, 1.25) : new THREE.Color(1.35, 0.32, 0.25) },
          uEdge: { value: positive ? new THREE.Color(0.8, 1.6, 2.2) : new THREE.Color(2.2, 0.9, 0.35) },
          uLabel: { value: label },
          uFade: { value: 1 },
        },
        vertexShader: `varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `uniform float uTime, uFade; uniform vec3 uCol, uEdge; uniform sampler2D uLabel; varying vec2 vUv; varying vec3 vP; ${NOISE_GLSL}
          void main(){
            float edge = smoothstep(.12, .0, min(min(vUv.x, 1. - vUv.x), vUv.y * .6));
            float top = smoothstep(.0, .12, abs(vUv.y - .95));
            float shimmer = vn(vec2(vUv.x * 6., vUv.y * 4. - uTime * 1.2)) * .35 + .65;
            float scan = .85 + .15 * sin(vUv.y * 60. - uTime * 6.);
            vec3 col = uCol * shimmer * scan;
            float a = .38 + .22 * shimmer;
            col = mix(col, uEdge, edge);
            a = max(a, edge * .9);
            vec4 lab = texture2D(uLabel, vec2(vUv.x, vUv.y * 1.04 - .02));
            col = mix(col, lab.rgb * 1.15, lab.a);
            a = max(a, lab.a);
            gl_FragColor = vec4(col, a * uFade);
          }`,
      })
    );
  type GateVis = { g: THREE.Group; panel: THREE.Mesh; mat: THREE.ShaderMaterial; key: string; sparks: THREE.Sprite[]; sparkMat: THREE.SpriteMaterial };
  const earGeo = track(new THREE.CapsuleGeometry(0.06, 0.22, 4, 8));
  const earMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.2, 2.6) }));
  const gatePool = new Map<string, GateVis>();
  const sparkMat = track(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const buildGate = (o: SceneGateOption): GateVis => {
    const g = new THREE.Group();
    const mat = makePanelMat(o.positive, labelTexture(o));
    const panel = new THREE.Mesh(panelGeo, mat);
    panel.renderOrder = 5;
    const frame = new THREE.Mesh(frameGeo, gateWoodMat);
    frame.castShadow = true;
    g.add(panel, frame);
    const sparks: THREE.Sprite[] = [];
    if (o.positive) {
      // little glowing bunny ears on top
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(earGeo, earMat);
        ear.position.set(sx * 0.09, GATE_H + 0.42, 0);
        ear.rotation.z = -sx * 0.25;
        g.add(ear);
      }
    } else {
      const thorns = new THREE.Mesh(thornGeo, thornMat);
      g.add(thorns);
    }
    const gateSpark = sparkMat.clone();
    gateSpark.color = o.positive ? new THREE.Color(1.2, 2.2, 2.8) : new THREE.Color(2.8, 1.2, 0.4);
    for (let i = 0; i < (lowPower ? 5 : 10); i++) {
      const s = new THREE.Sprite(gateSpark);
      s.scale.setScalar(0.16 + (i % 3) * 0.04);
      g.add(s);
      sparks.push(s);
    }
    scene.add(g);
    return { g, panel, mat, key: '', sparks, sparkMat: gateSpark };
  };

  // ===========================================================================
  // Carrot projectiles (instanced, spinning, glowing trail)
  // ===========================================================================
  const carrotGeo = track(
    (() => {
      const body = new THREE.ConeGeometry(0.07, 0.42, 10);
      body.rotateX(-Math.PI / 2);
      tint(body, '#ff7a1a');
      const leaves: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 3; k++) {
        const l = new THREE.ConeGeometry(0.03, 0.18, 4);
        l.rotateX(Math.PI / 2);
        l.rotateZ((k / 3) * Math.PI * 2);
        l.translate(Math.cos(k * 2.1) * 0.025, Math.sin(k * 2.1) * 0.025, 0.25);
        leaves.push(tint(clean(l), '#4caf50'));
      }
      return mergeGeometries([clean(body), ...leaves])!;
    })(),
  );
  const MAXS = 160;
  const carrotMat = track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, emissive: C('#ff6a00'), emissiveIntensity: 0.6 }));
  const goldMat = track(new THREE.MeshStandardMaterial({ color: '#ffd54f', roughness: 0.3, metalness: 0.4, emissive: C('#ffb300'), emissiveIntensity: 1.4, vertexColors: true }));
  const carrots = new THREE.InstancedMesh(carrotGeo, carrotMat, MAXS);
  const goldCarrots = new THREE.InstancedMesh(carrotGeo, goldMat, MAXS);
  [carrots, goldCarrots].forEach((c) => { c.count = 0; c.frustumCulled = false; scene.add(c); });
  const trailGeo = track(new THREE.PlaneGeometry(0.16, 1.0));
  trailGeo.rotateX(-Math.PI / 2);
  trailGeo.translate(0, 0, 0.6);
  const trailMat = track(new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(2.6, 1.6, 0.5), transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
  const trails = new THREE.InstancedMesh(trailGeo, trailMat, MAXS);
  trails.count = 0;
  trails.frustumCulled = false;
  scene.add(trails);

  // ===========================================================================
  // per-frame update
  // ===========================================================================
  const toWorld = (u: number, z: number, playerZ: number) => ({ x: u * TRACK_HALF, z: (z - playerZ) * TRACK_LEN });
  const chapterSkies = [
    ['#6fa8e0', '#bcdaf0', '#fbe9c8'],
    ['#7fb2ea', '#f1d5e4', '#fde4d6'],
    ['#5ca1c2', '#a9dccf', '#eee6c6'],
    ['#4f5aa8', '#a89ee0', '#f2d2c0'],
  ];
  let lastChapter = -1;
  let portrait = false;
  let worldScroll = 0;

  const render = (f: SceneFrame) => {
    U.time.value = f.time;
    worldScroll = f.scroll * SCROLL_TO_METRES;
    U.scroll.value = worldScroll;
    if (f.chapter !== lastChapter) {
      lastChapter = f.chapter;
      const c = chapterSkies[f.chapter % chapterSkies.length];
      skyU.uTop.value.set(c[0]);
      skyU.uMid.value.set(c[1]);
      skyU.uHor.value.set(c[2]);
    }

    // scenery scroll
    deckTex.offset.y = (worldScroll / 4.2) % 1;
    for (const s of scrollers) {
      let z = (s.baseZ + worldScroll - FAR) % RANGE;
      if (z < 0) z += RANGE;
      s.obj.position.z = FAR + z;
    }
    for (const sm of smoke) {
      sm.t = (sm.t + f.dt * 0.08) % 1;
      sm.s.position.set(sm.base.x + sm.t * 2.5, sm.base.y + sm.t * 7, sm.base.z);
      const sc = 1.2 + sm.t * 4;
      sm.s.scale.set(sc, sc, 1);
      (sm.s.material as THREE.SpriteMaterial).opacity = Math.sin(sm.t * Math.PI) * 0.4;
    }
    for (let i = 0; i < pollenN; i++) {
      const b = i * 4;
      let z = pollenBase[b + 2] + worldScroll * 0.6;
      z = ((z + 60) % 70 + 70) % 70 - 60;
      pollenPos[i * 3] = pollenBase[b] + Math.sin(f.time * 0.3 + pollenBase[b + 3]) * 0.8;
      pollenPos[i * 3 + 1] = pollenBase[b + 1] + Math.sin(f.time * 0.5 + pollenBase[b + 3] * 2) * 0.3;
      pollenPos[i * 3 + 2] = z;
    }
    pollenGeo.attributes.position.needsUpdate = true;

    // herd
    const members = f.members;
    const n = Math.min(MAXB, members.length);
    let leadX = 0;
    for (let i = 0; i < n; i++) {
      const m = members[i];
      const bu = Math.max(-0.82, Math.min(0.82, f.herdU + m.offsetU));
      const x = bu * TRACK_HALF;
      const z = m.offsetZ * TRACK_LEN;
      if (m.isLeader) leadX = x;
      const ph = f.time * 12.5 + m.phase;
      const hop = f.running ? Math.abs(Math.sin(ph)) * 0.32 : Math.abs(Math.sin(f.time * 3 + m.phase)) * 0.06;
      const squash = f.running ? 1 - Math.max(0, Math.cos(ph * 2)) * 0.06 : 1;
      const sc = (m.isLeader ? 1.25 : m.isBaby ? 0.8 : 1.0) * 1.15;
      _e.set(f.running ? -0.12 : 0, 0, Math.sin(ph * 0.5) * 0.06);
      _q.setFromEuler(_e);
      _p.set(x, hop, z);
      _s.set(sc, sc * squash, sc);
      _m4.compose(_p, _q, _s);
      (Object.values(herd) as THREE.InstancedMesh[]).forEach((im) => im.setMatrixAt(i, _m4));
      _c.set(m.fur);
      herd.body.setColorAt(i, _c);
      herd.head.setColorAt(i, _c);
      herd.ears.setColorAt(i, _c);
      _c.set(m.scarf);
      herd.scarf.setColorAt(i, _c);
    }
    (Object.values(herd) as THREE.InstancedMesh[]).forEach((im) => {
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    });
    // dust from the paws
    if (f.running && n > 0) {
      dustTimer -= f.dt;
      while (dustTimer <= 0) {
        dustTimer += lowPower ? 0.06 : 0.03;
        const d = dust.find((q) => q.life <= 0);
        if (!d) break;
        const m = members[(rnd() * n) | 0];
        const bu = Math.max(-0.82, Math.min(0.82, f.herdU + m.offsetU));
        d.life = 1;
        d.vx = rr(-0.4, 0.4);
        d.vy = rr(0.3, 0.7);
        d.s.position.set(bu * TRACK_HALF + rr(-0.15, 0.15), 0.12, m.offsetZ * TRACK_LEN + 0.35);
        d.s.visible = true;
      }
    }
    for (const d of dust) {
      if (d.life <= 0) continue;
      d.life -= f.dt * 1.6;
      d.s.position.x += d.vx * f.dt;
      d.s.position.y += d.vy * f.dt;
      d.s.position.z += f.dt * 5;
      const sc = 0.3 + (1 - d.life) * 0.9;
      d.s.scale.set(sc, sc, 1);
      (d.s.material as THREE.SpriteMaterial).opacity = Math.max(0, d.life) * 0.5;
      if (d.life <= 0) d.s.visible = false;
    }

    // enemies
    const seen = new Set<number>();
    for (const e of f.enemies) {
      if (e.defeated) continue;
      seen.add(e.id);
      let vis = enemyPool.get(e.id);
      if (!vis || vis.kind !== e.kind) {
        if (vis) {
          scene.remove(vis.g);
          vis.mats.forEach((m) => m.dispose());
        }
        const sp = spawnEnemy(e.kind);
        vis = { g: sp.g, kind: e.kind, mats: sp.mats };
        enemyPool.set(e.id, vis);
      }
      const w = toWorld(e.u, e.z, f.playerZ);
      vis.g.position.set(w.x, Math.abs(Math.sin(f.time * 7 + e.phase)) * 0.06, w.z);
      vis.g.rotation.z = e.kind === 'barrel' ? 0 : Math.sin(f.time * 8 + e.phase) * 0.08;
      if (e.kind === 'barrel') {
        const roll = vis.g.getObjectByName('roll');
        if (roll) roll.rotation.x += f.dt * 6;
      }
      const flash = Math.min(1, e.hitFlash * 4);
      for (const mm of vis.mats as THREE.MeshStandardMaterial[]) {
        if ('emissive' in mm) mm.emissive.setScalar(flash * 0.8);
      }
    }
    enemyPool.forEach((v, id) => {
      if (!seen.has(id)) {
        scene.remove(v.g);
        v.mats.forEach((m) => m.dispose());
        enemyPool.delete(id);
      }
    });

    // gates
    const liveGates = new Set<string>();
    for (const gp of f.gates) {
      (['left', 'right'] as const).forEach((side) => {
        const triggered = side === 'left' ? gp.leftTriggered : gp.rightTriggered;
        if (triggered && gp.leftTriggered && gp.rightTriggered) return;
        const opt = gp[side];
        const key = `${gp.id}:${side}`;
        liveGates.add(key);
        let vis = gatePool.get(key);
        if (!vis) {
          vis = buildGate(opt);
          gatePool.set(key, vis);
        }
        const u = (side === 'left' ? -0.5 : 0.5) + gp.sway;
        const w = toWorld(u, gp.z, f.playerZ);
        vis.g.position.set(w.x, 0, w.z);
        vis.mat.uniforms.uFade.value = triggered ? 0.25 : 1;
        vis.sparks.forEach((s, i) => {
          const a = f.time * 1.4 + (i / vis!.sparks.length) * Math.PI * 2;
          s.position.set(Math.cos(a) * (GATE_W / 2 + 0.15), 0.9 + Math.sin(a) * 0.95, 0.12);
          s.scale.setScalar((0.14 + (i % 3) * 0.04) * (0.8 + 0.3 * Math.sin(f.time * 6 + i)));
        });
      });
    }
    gatePool.forEach((v, key) => {
      if (!liveGates.has(key)) {
        scene.remove(v.g);
        v.mat.dispose();
        v.sparkMat.dispose();
        gatePool.delete(key);
      }
    });

    // carrots
    let nc = 0;
    let ng = 0;
    let nt = 0;
    for (const s of f.shots) {
      if (nc >= MAXS || ng >= MAXS) break;
      const w = toWorld(s.u, s.z, f.playerZ);
      _e.set(0, 0, f.time * 14 + s.u * 30);
      _q.setFromEuler(_e);
      _p.set(w.x, 0.95, w.z);
      _s.set(1.25, 1.25, 1.25);
      _m4.compose(_p, _q, _s);
      if (s.golden) goldCarrots.setMatrixAt(ng++, _m4);
      else carrots.setMatrixAt(nc++, _m4);
      _q.identity();
      _m4.compose(_p, _q, _s);
      trails.setMatrixAt(nt++, _m4);
    }
    carrots.count = nc;
    goldCarrots.count = ng;
    trails.count = nt;
    carrots.instanceMatrix.needsUpdate = true;
    goldCarrots.instanceMatrix.needsUpdate = true;
    trails.instanceMatrix.needsUpdate = true;

    // camera: low, over the shoulder, gently following the herd
    const camX = leadX * 0.35;
    const camY = portrait ? 7.4 : 6.6;
    const camZ = portrait ? 8.9 : 9.0;
    camera.position.set(camX + (Math.random() - 0.5) * f.shake * 0.5, camY + (Math.random() - 0.5) * f.shake * 0.4, camZ);
    camera.lookAt(leadX * 0.18, 0, portrait ? -13 : -15);
    sun.position.set(SUN.x * 60 + camX, SUN.y * 60, SUN.z * 60 - 8);
    sun.target.position.set(camX, 0, -8);

    if (composer) composer.render();
    else renderer.render(scene, camera);
  };

  const resize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    camera.aspect = w / h;
    // keep the bridge comfortably framed on wide and tall screens alike
    portrait = w / h < 0.8;
    camera.fov = portrait ? 62 : w / h > 1.6 ? 44 : 50;
    camera.updateProjectionMatrix();
    bloom?.setSize(w, h);
  };
  resize();

  const _v = new THREE.Vector3();
  const project = (x: number, y: number, z: number) => {
    _v.set(x, y, z).project(camera);
    if (_v.z > 1) return null;
    const w = container.clientWidth;
    const h = container.clientHeight;
    const dist = camera.position.distanceTo(new THREE.Vector3(x, y, z));
    const ppm = h / 2 / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(0.5, dist));
    return { x: (_v.x * 0.5 + 0.5) * w, y: (-_v.y * 0.5 + 0.5) * h, ppm };
  };

  const dispose = () => {
    composer?.dispose();
    disposables.forEach((d) => d.dispose());
    labelCache.clear();
    renderer.dispose();
    renderer.domElement.remove();
  };

  return { render, resize, project, toWorld, enemyHeadHeight, dispose };
}
