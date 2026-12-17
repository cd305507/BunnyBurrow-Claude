// =============================================================================
// Your Underground Burrow — 3D dollhouse scene
// Rooms live in local coords: x ∈ [0, w], z ∈ [0, d], floor at y = 0.
// The back wall is at z = 0; the front (camera side) is open like a dollhouse.
// Only the current room and its neighbours are kept built.
// =============================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createBunnyRig, type BunnyRig } from '../../game/bunnyModel';
import { createContactShadowTexture } from '../../game/materials';
import type { BunnyAppearance } from '../../game/types';
import {
  BURROW_ROOMS,
  FURNITURE_BY_ID,
  RESERVED_CELLS,
  ROOM_BY_ID,
  cellsOf,
  exitsOf,
  neighborsOf,
  type BurrowRoomId,
  type ExitDef,
  type PlacedItem,
  type RoomState,
} from '../../game/burrow/burrowData';
import {
  buildFurniture,
  disposeFurniture,
  drawFinish,
  placementTransform,
  setFurnitureLit,
  type FurnitureModel,
} from '../../game/burrow/furnitureModels';

export const WALL_H = 3.0;

export type BurrowPick =
  | { type: 'item'; uid: string }
  | { type: 'exit'; exit: ExitDef }
  | { type: 'digby'; exit: ExitDef }
  | { type: 'door' }
  | { type: 'mail' }
  | { type: 'mirror' }
  | { type: 'review' }
  | { type: 'npc'; id: string }
  | { type: 'floor'; x: number; z: number };

export type BurrowSceneEvent =
  | { type: 'arrive'; kind: 'exit'; exit: ExitDef }
  | { type: 'arrive'; kind: 'item'; uid: string }
  | { type: 'arrive'; kind: 'fixture'; fixture: 'door' | 'mail' | 'mirror' | 'review' }
  | { type: 'arrive'; kind: 'digby'; exit: ExitDef }
  | { type: 'arrive'; kind: 'npc'; id: string };

export interface VisitorSpec {
  id: string;
  name: string;
  appearance: BunnyAppearance;
  scale: number;
}

export interface BurrowSceneApi {
  showRoom: (room: BurrowRoomId, state: RoomStateMap, dug: Set<BurrowRoomId>, arriveFrom?: BurrowRoomId) => void;
  syncRoom: (state: RoomState) => void;
  setDug: (dug: Set<BurrowRoomId>) => void;
  setMode: (mode: 'walk' | 'decorate') => void;
  setNight: (night: boolean) => void;
  setPlaque: (on: boolean) => void;
  setAppearance: (a: BunnyAppearance) => void;
  pick: (clientX: number, clientY: number) => BurrowPick | null;
  floorAt: (clientX: number, clientY: number) => { x: number; z: number } | null;
  setGhost: (g: { itemId: string; x: number; z: number; rot: number; ok: boolean; y?: number } | null) => void;
  setHidden: (uids: string[]) => void;
  setSelected: (uid: string | null) => void;
  walkTo: (target: BurrowPick) => void;
  keyMove: (x: number, z: number) => void;
  /** item interactions */
  isLampOn: (uid: string) => boolean;
  setLampOn: (uid: string, on: boolean) => void;
  sitOn: (uid: string) => boolean;
  standUp: () => void;
  isSitting: () => boolean;
  setBath: (uid: string | null) => void;
  setMusic: (uid: string | null) => void;
  playDig: (exit: ExitDef, done: () => void) => void;
  setVisitors: (v: VisitorSpec[]) => void;
  visitorAnchors: () => Array<{ id: string; x: number; y: number; visible: boolean }>;
  project: (x: number, y: number, z: number) => { x: number; y: number; visible: boolean };
  itemScreenPos: (uid: string) => { x: number; y: number } | null;
  resize: () => void;
  dispose: () => void;
}

export type RoomStateMap = Partial<Record<BurrowRoomId, RoomState>>;

interface ItemBuild {
  placed: PlacedItem;
  model: FurnitureModel;
}
interface RoomBuild {
  id: BurrowRoomId;
  group: THREE.Group;
  items: Map<string, ItemBuild>;
  floorMat: THREE.MeshStandardMaterial;
  wallMat: THREE.MeshStandardMaterial;
  wallpaper: string;
  flooring: string;
  pickables: THREE.Object3D[];
  plugs: Map<string, THREE.Group>; // exit key -> dirt plug group
  digbys: Map<string, THREE.Group>;
  plaque?: THREE.Object3D;
  windowMats: THREE.ShaderMaterial[];
  animate: Array<(t: number, dt: number) => void>;
  dispose: () => void;
}

// ----------------------------------------------------------------------------
// textures for finishes (shared, keyed by id)
// ----------------------------------------------------------------------------
const finishTexCache = new Map<string, THREE.CanvasTexture>();
function finishTexture(id: string) {
  let t = finishTexCache.get(id);
  if (t) return t;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  drawFinish(cv.getContext('2d')!, id, 256);
  t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  finishTexCache.set(id, t);
  return t;
}
function setFinish(m: THREE.MeshStandardMaterial, id: string, rx: number, ry: number) {
  const base = finishTexture(id);
  const t = base.clone();
  t.needsUpdate = true;
  t.repeat.set(rx, ry);
  m.map?.dispose();
  m.map = t;
  m.needsUpdate = true;
}

// ----------------------------------------------------------------------------
// window shader: rainy day / firefly night
// ----------------------------------------------------------------------------
const windowShared = { uTime: { value: 0 }, uNight: { value: 0 } };
function windowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: windowShared,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      uniform float uTime; uniform float uNight; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        vec2 uv = vUv;
        // day: soft grey-blue rain sky with grass line
        vec3 day = mix(vec3(0.55,0.68,0.74), vec3(0.78,0.84,0.86), uv.y);
        float grass = smoothstep(0.24,0.2,uv.y + sin(uv.x*30.)*0.01);
        day = mix(day, vec3(0.36,0.55,0.3), grass);
        float rain = 0.;
        for(int i=0;i<3;i++){
          float fi = float(i);
          vec2 q = vec2(uv.x*(24.+fi*9.), uv.y*3. + uTime*(1.6+fi*0.5) + fi*7.);
          vec2 id = floor(q); vec2 f = fract(q);
          float r = h(id);
          rain += step(0.72, r) * smoothstep(0.08,0.0,abs(f.x-0.5)) * smoothstep(0.0,0.4,f.y) * smoothstep(1.,0.6,f.y);
        }
        day += rain*0.25;
        // night: deep blue, stars, drifting fireflies
        vec3 night = mix(vec3(0.05,0.07,0.18), vec3(0.12,0.16,0.32), uv.y);
        night = mix(night, vec3(0.05,0.12,0.08), grass);
        float stars = step(0.996, h(floor(uv*90.))) * (0.6+0.4*sin(uTime*3.+uv.x*40.));
        night += stars*0.9;
        for(int i=0;i<7;i++){
          float fi = float(i);
          vec2 c = vec2(fract(0.13+fi*0.23 + sin(uTime*0.3+fi)*0.08), 0.22+0.5*fract(fi*0.37) + sin(uTime*0.7+fi*2.)*0.06);
          float d = length(uv-c);
          float blink = 0.5+0.5*sin(uTime*2.3+fi*1.7);
          night += vec3(0.95,1.0,0.45) * smoothstep(0.05,0.0,d) * blink;
        }
        vec3 col = mix(day, night, uNight);
        // glass sheen & round vignette
        float r = length(uv-0.5);
        col *= 1.0 - smoothstep(0.38,0.5,r)*0.35;
        col += smoothstep(0.2,0.0,abs(uv.x-uv.y-0.25))*0.08;
        gl_FragColor = vec4(col,1.);
      }`,
  });
}

// ----------------------------------------------------------------------------
// helpers
// ----------------------------------------------------------------------------
const cellKey = (x: number, z: number) => `${x},${z}`;
const exitKey = (e: ExitDef) => `${e.room}>${e.to}`;
const inwardOf = (e: ExitDef): [number, number] => (e.side === 'w' ? [1, 0] : e.side === 'e' ? [-1, 0] : [0, 1]);
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function std(color: number, rough = 0.85, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
}

// ----------------------------------------------------------------------------
// Digby the Mole
// ----------------------------------------------------------------------------
function buildDigby(): THREE.Group {
  const g = new THREE.Group();
  const fur = std(0x5b4a44, 0.95);
  const pink = std(0xf2a0b0, 0.6);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 16), fur);
  body.scale.set(1, 1.15, 0.95);
  body.position.y = 0.4;
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), std(0x8a7468, 0.95));
  belly.position.set(0, 0.36, 0.14);
  belly.scale.set(1, 1.1, 0.6);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), fur);
  head.position.set(0, 0.82, 0.04);
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), std(0x6a5650, 0.9));
  snout.position.set(0, 0.76, 0.24);
  snout.scale.set(1, 0.8, 1.2);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), pink);
  nose.position.set(0, 0.78, 0.36);
  g.add(body, belly, head, snout, nose);
  // round glasses (he's a bit near-sighted)
  for (const sx of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 8, 20), std(0x3a2a20, 0.4));
    rim.position.set(sx * 0.085, 0.88, 0.2);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), std(0x111111, 0.3));
    eye.position.set(sx * 0.085, 0.88, 0.205);
    g.add(rim, eye);
  }
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 6), std(0x3a2a20, 0.4));
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, 0.89, 0.21);
  g.add(bridge);
  // miner's hard hat + lamp
  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.25, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0xf2c14a, 0.45));
  hat.position.set(0, 0.95, 0.02);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 20), std(0xf2c14a, 0.45));
  brim.position.set(0, 0.95, 0.04);
  const lampM = new THREE.MeshStandardMaterial({ color: 0xfff4c2, emissive: 0xffe08a, emissiveIntensity: 1.8 });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12), lampM);
  lamp.rotation.x = Math.PI / 2;
  lamp.position.set(0, 1.07, 0.21);
  g.add(hat, brim, lamp);
  // big digging paws
  for (const sx of [-1, 1]) {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), pink);
    paw.scale.set(1.2, 0.5, 1);
    paw.position.set(sx * 0.3, 0.45, 0.2);
    paw.rotation.z = sx * 0.5;
    paw.name = sx < 0 ? 'pawL' : 'pawR';
    g.add(paw);
  }
  // little shovel
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.8, 8), std(0x9a6a40, 0.8));
  shaft.position.set(0.42, 0.45, 0.05);
  shaft.rotation.z = -0.15;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.02), std(0x9aa0a8, 0.35, { metalness: 0.6 }));
  blade.position.set(0.47, 0.06, 0.05);
  g.add(shaft, blade);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
  return g;
}

// ----------------------------------------------------------------------------
// scene factory
// ----------------------------------------------------------------------------
export type BurrowScene = BurrowSceneApi & { onEvent: (fn: (e: BurrowSceneEvent) => void) => void; debugState: () => Record<string, unknown> };

export function createBurrowScene(container: HTMLElement, opts: { lowPower: boolean; appearance: BunnyAppearance }): BurrowScene {
  const { lowPower } = opts;
  const renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.4 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2a1c12);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);

  // lights — fixed count so materials never recompile
  const hemi = new THREE.HemisphereLight(0xfff2dc, 0x6b4a30, 0.9);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffe7c4, 1.4);
  key.castShadow = true;
  key.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  scene.add(key, key.target);
  const lanterns = [0, 1].map(() => {
    const l = new THREE.PointLight(0xffc477, 0, 0, 1.6);
    scene.add(l);
    return l;
  });
  const lampLights = [0, 1, 2, 3].map(() => {
    const l = new THREE.PointLight(0xffc46a, 0, 0, 1.8);
    scene.add(l);
    return l;
  });

  // post
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // player bunny
  const shadowMat = new THREE.MeshBasicMaterial({ map: createContactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.6 });
  let bunny: BunnyRig = createBunnyRig(opts.appearance, shadowMat);
  const BUNNY_SCALE = 0.62;
  bunny.root.scale.setScalar(BUNNY_SCALE);
  bunny.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  scene.add(bunny.root);

  // ghost + selection + grid
  const ghostGroup = new THREE.Group();
  scene.add(ghostGroup);
  let ghostKey = '';
  let ghostModel: FurnitureModel | null = null;
  const ghostPlate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x5fd07a, transparent: true, opacity: 0.38, depthWrite: false }));
  ghostPlate.rotation.x = -Math.PI / 2;
  ghostPlate.renderOrder = 2;
  ghostGroup.add(ghostPlate);
  ghostGroup.visible = false;
  const selRing = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.45, depthWrite: false }));
  selRing.rotation.x = -Math.PI / 2;
  selRing.position.y = 0.03;
  selRing.visible = false;
  selRing.renderOrder = 2;
  scene.add(selRing);
  let gridLines: THREE.LineSegments | null = null;

  // tap marker
  const tapMarker = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.26, 24), new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0, depthWrite: false }));
  tapMarker.rotation.x = -Math.PI / 2;
  tapMarker.position.y = 0.035;
  scene.add(tapMarker);

  // dust particles for digging
  const dustGeo = new THREE.BufferGeometry();
  const DUST = 90;
  const dustPos = new Float32Array(DUST * 3);
  const dustVel = new Float32Array(DUST * 3);
  const dustLife = new Float32Array(DUST);
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xc9a27a, size: 0.16, transparent: true, opacity: 0.85, depthWrite: false }));
  dust.frustumCulled = false;
  dust.visible = false;
  scene.add(dust);

  // state
  const builds = new Map<BurrowRoomId, RoomBuild>();
  let roomId: BurrowRoomId = 'entry';
  let room = ROOM_BY_ID.entry;
  let dug = new Set<BurrowRoomId>(['entry', 'living']);
  let states: RoomStateMap = {};
  let mode: 'walk' | 'decorate' = 'walk';
  let night = false;
  let plaqueOn = false;
  const hidden = new Set<string>();
  const lampOff = new Set<string>();
  let bathUid: string | null = null;
  let musicUid: string | null = null;
  const pos = new THREE.Vector3(1, 0, 2);
  let yaw = 0;
  let path: Array<[number, number]> = [];
  let pendingArrive: BurrowSceneEvent | null = null;
  let sitting: { uid: string; lie: boolean } | null = null;
  let keyDir = new THREE.Vector2();
  let onEvent: (e: BurrowSceneEvent) => void = () => {};
  let digAnim: { t: number; exit: ExitDef; done: () => void; from: THREE.Vector3 } | null = null;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camInit = false;

  // visitors
  interface Visitor {
    spec: VisitorSpec;
    rig: BunnyRig;
    pos: THREE.Vector3;
    yaw: number;
    path: Array<[number, number]>;
    seatUid: string | null;
    sitting: boolean;
    wait: number;
  }
  let visitors: Visitor[] = [];

  // ------------------------------------------------------------------------
  // room shell
  // ------------------------------------------------------------------------
  function buildRoom(id: BurrowRoomId): RoomBuild {
    const def = ROOM_BY_ID[id];
    const { w, d } = def;
    const group = new THREE.Group();
    group.name = 'room_' + id;
    const pickables: THREE.Object3D[] = [];
    const disposables: Array<{ dispose: () => void }> = [];
    const animate: RoomBuild['animate'] = [];
    const windowMats: THREE.ShaderMaterial[] = [];
    const track = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group, shadow = true) => {
      track(geo);
      const me = new THREE.Mesh(geo, m);
      me.position.set(x, y, z);
      me.castShadow = shadow;
      me.receiveShadow = true;
      parent.add(me);
      return me;
    };
    const special = def.special;
    const dirtM = track(std(special === 'crystal' ? 0x4a3a5a : special === 'grotto' ? 0x3a4a3a : 0x6e4c32, 0.98));
    const dirtDark = track(std(special === 'crystal' ? 0x2a2038 : 0x3a281a, 1));
    const wood = track(std(0x8a5a34, 0.85));
    const woodDark = track(std(0x5e3b22, 0.9));

    // --- floor (with holes for stairs/ladders going down) ---
    const shape = new THREE.Shape();
    // built in (x, -z) so rotating -90° about X lands it on z ∈ [0, d] facing up
    shape.moveTo(0, 0);
    shape.lineTo(0, -d);
    shape.lineTo(w, -d);
    shape.lineTo(w, 0);
    shape.lineTo(0, 0);
    const downExits = exitsOf(id).filter((e) => e.kind === 'stairs_down' || e.kind === 'ladder_down');
    for (const e of downExits) {
      const hole = new THREE.Path();
      hole.absarc(e.cx + 0.5, -(e.cz + 0.5), 0.46, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
    const floorGeo = new THREE.ShapeGeometry(shape, 24);
    // map uv to metres / 2
    floorGeo.rotateX(-Math.PI / 2);
    const uv = floorGeo.attributes.uv as THREE.BufferAttribute;
    const p = floorGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 2, p.getZ(i) / 2);
    const floorMat = track(std(0xffffff, 0.92));
    const floor = add(floorGeo, floorMat, 0, 0, 0, group, false);
    floor.name = 'floor';
    // earthen slab under the floor (front cut-away lip, like an ant farm)
    const slab = add(new THREE.BoxGeometry(w + 1.2, 0.9, 0.6), dirtM, w / 2, -0.45, d + 0.3);
    slab.name = 'slab';
    add(new THREE.BoxGeometry(w + 1.2, 0.12, 0.62), track(std(0x4f7a3a, 0.95)), w / 2, -0.95, d + 0.3); // moss strata
    const below = add(new THREE.BoxGeometry(w + 1.2, 0.02, d + 0.6), dirtDark, w / 2, -0.9, d / 2 - 0.3);
    void below;

    // --- walls (wallpaper over dirt), front edges as earth cross-section ---
    const wallMat = track(std(0xffffff, 0.9));
    const backGeo = new THREE.PlaneGeometry(w, WALL_H * 0.86);
    const back = add(backGeo, wallMat, w / 2, (WALL_H * 0.86) / 2, 0, group, false);
    back.name = 'wall';
    for (const side of [-1, 1]) {
      const sg = new THREE.PlaneGeometry(d, WALL_H * 0.86);
      const sw = add(sg, wallMat, side < 0 ? 0 : w, (WALL_H * 0.86) / 2, d / 2, group, false);
      sw.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      sw.name = 'wall';
    }
    // dirt band above wallpaper + rough "ceiling" edge
    const bandH = WALL_H * 0.14;
    add(new THREE.BoxGeometry(w + 0.6, bandH + 0.3, 0.3), dirtM, w / 2, WALL_H * 0.86 + bandH / 2, -0.15, group, false);
    for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.3, bandH + 0.3, d + 0.3), dirtM, side < 0 ? -0.15 : w + 0.15, WALL_H * 0.86 + bandH / 2, d / 2, group, false);
    // thick earthen surround (outside the room)
    add(new THREE.BoxGeometry(w + 4, WALL_H + 2.5, 0.6), dirtDark, w / 2, WALL_H / 2, -0.62, group, false);
    for (const side of [-1, 1]) {
      const s = add(new THREE.BoxGeometry(1.8, WALL_H + 1.4, d + 1.2), dirtM, side < 0 ? -0.96 : w + 0.96, WALL_H / 2 - 0.2, d / 2 + 0.3, group, false);
      void s;
    }
    // front cross-section edge strips (lighter earth with pebbles)
    const edge = track(std(0x8a6444, 1));
    for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.34, WALL_H + 0.3, 0.12), edge, side < 0 ? -0.17 : w + 0.17, WALL_H / 2, d + 0.06, group, false);
    for (let i = 0; i < Math.round(w * 2.2); i++) {
      const peb = add(new THREE.SphereGeometry(0.05 + (i % 3) * 0.03, 8, 6), track(std([0xa59c90, 0x8a8378, 0xc2b9aa][i % 3], 0.9)), ((i * 0.618) % 1) * (w + 1) - 0.5, -0.15 - ((i * 0.37) % 1) * 0.65, d + 0.61, group, false);
      peb.scale.z = 0.5;
    }
    // wainscot rail where wallpaper meets dirt
    add(new THREE.BoxGeometry(w, 0.08, 0.06), wood, w / 2, WALL_H * 0.86, 0.03);
    for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.08, d), wood, side < 0 ? 0.03 : w - 0.03, WALL_H * 0.86, d / 2);
    // skirting
    add(new THREE.BoxGeometry(w, 0.12, 0.04), woodDark, w / 2, 0.06, 0.02, group, false);
    for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.12, d), woodDark, side < 0 ? 0.02 : w - 0.02, 0.06, d / 2, group, false);

    // --- root beams ---
    // posts only where they won't cover the door, windows or a back-wall exit
    const winXs = special ? [] : id === 'entry' ? [0.95] : w >= 8 ? [w * 0.34, w * 0.66] : [w * 0.5];
    const keepClear = [...winXs.map((x) => [x, 0.75]), ...exitsOf(id).filter((e) => e.side === 'n').map((e) => [e.cx + 0.5, 0.8])];
    if (id === 'entry') keepClear.push([3, 1.2]);
    if (special === 'grotto') keepClear.push([w / 2, 1.2]);
    const beamXs = [0.08, w - 0.08];
    for (let x = 2.5; x < w - 1.5; x += 3) {
      const cand = [x, x - 0.6, x + 0.6].find((c) => keepClear.every(([kx, r]) => Math.abs(c - kx) > r));
      if (cand !== undefined) beamXs.push(cand);
    }
    for (const bx of beamXs) {
      const post = add(new THREE.CylinderGeometry(0.11, 0.14, WALL_H, 8), wood, bx, WALL_H / 2, 0.12);
      post.rotation.z = Math.sin(bx * 3.1) * 0.04;
      // short curved brace into the ceiling (kept near the back so it never blocks the view)
      const arch = add(new THREE.TorusGeometry(0.5, 0.075, 6, 12, Math.PI / 2), wood, bx, WALL_H - 0.55, 0.62);
      arch.rotation.y = Math.PI / 2;
      arch.rotation.z = Math.PI / 2;
      // gnarled knots
      add(new THREE.SphereGeometry(0.15, 8, 6), woodDark, bx, WALL_H * 0.55, 0.16);
    }
    add(new THREE.CylinderGeometry(0.1, 0.1, w, 8), wood, w / 2, WALL_H - 0.08, 0.15).rotation.z = Math.PI / 2;
    // dangling roots
    const rootM = track(std(0xa07a52, 0.9));
    for (let i = 0; i < Math.round(w * 1.4); i++) {
      const x = 0.4 + ((i * 0.618034) % 1) * (w - 0.8);
      const z = 0.3 + ((i * 0.414) % 1) * 0.6;
      const len = 0.3 + ((i * 0.77) % 1) * 0.7;
      const pts = [] as THREE.Vector3[];
      for (let k = 0; k <= 5; k++) pts.push(new THREE.Vector3(x + Math.sin(k * 1.3 + i) * 0.06, WALL_H - (k / 5) * len, z + Math.cos(k + i) * 0.04));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.018 * (1.2 - (i % 3) * 0.2), 5, false), rootM, 0, 0, 0, group, false).userData.ceiling = true;
    }

    // --- hanging lanterns ---
    const lanternGlow = track(new THREE.MeshStandardMaterial({ color: 0xffe3a0, emissive: 0xffb04a, emissiveIntensity: 2.0 }));
    const lanternPos: THREE.Vector3[] = special ? [] : w >= 8 ? [new THREE.Vector3(w * 0.3, WALL_H - 0.75, d * 0.5), new THREE.Vector3(w * 0.72, WALL_H - 0.75, d * 0.5)] : [new THREE.Vector3(id === 'entry' ? w * 0.36 : w * 0.5, WALL_H - 0.75, d * 0.62)];
    for (const lp of lanternPos) {
      const lg = new THREE.Group();
      lg.userData.ceiling = true;
      group.add(lg);
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.65, 4), woodDark, lp.x, lp.y + 0.52, lp.z, lg, false);
      add(new THREE.CylinderGeometry(0.12, 0.14, 0.05, 6), track(std(0x3a3a40, 0.5, { metalness: 0.4 })), lp.x, lp.y + 0.2, lp.z, lg);
      add(new THREE.ConeGeometry(0.14, 0.12, 6), track(std(0x3a3a40, 0.5, { metalness: 0.4 })), lp.x, lp.y + 0.28, lp.z, lg);
      add(new THREE.CylinderGeometry(0.11, 0.11, 0.3, 6), lanternGlow, lp.x, lp.y, lp.z, lg, false);
    }
    group.userData.lanterns = lanternPos;

    // --- round windows (light wells) ---
    if (!special) {
      for (const x of winXs) {
        const wm = windowMaterial();
        windowMats.push(wm);
        track(wm);
        add(new THREE.CircleGeometry(0.42, 28), wm, x, 1.85, 0.02, group, false);
        const frame = add(new THREE.TorusGeometry(0.45, 0.06, 8, 28), wood, x, 1.85, 0.05);
        void frame;
        const bar1 = add(new THREE.BoxGeometry(0.9, 0.035, 0.03), wood, x, 1.85, 0.06);
        void bar1;
        add(new THREE.BoxGeometry(0.035, 0.9, 0.03), wood, x, 1.85, 0.06);
        add(new THREE.BoxGeometry(0.7, 0.06, 0.16), wood, x, 1.36, 0.08); // sill
        // little plant on the sill
        add(new THREE.SphereGeometry(0.08, 8, 6), track(std(0x6fa15a, 0.8)), x + 0.2, 1.45, 0.08);
      }
    }

    // --- special rooms ---
    if (special === 'grotto') {
      const capCols = [0x5fe0b0, 0x7fb0ff, 0xff9ad0, 0xc8ff7a];
      for (let i = 0; i < 26; i++) {
        const along = (i * 0.618) % 1;
        const onSide = i % 3;
        const x = onSide === 0 ? along * w : onSide === 1 ? 0.12 : w - 0.12;
        const z = onSide === 0 ? 0.12 : 0.3 + along * (d - 0.6);
        const y = 0.05 + ((i * 0.37) % 1) * 2.2;
        const s = 0.12 + ((i * 0.53) % 1) * 0.18;
        const col = capCols[i % capCols.length];
        const gm = track(new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.4, roughness: 0.4 }));
        add(new THREE.CylinderGeometry(s * 0.18, s * 0.25, s * 0.8, 6), track(std(0xeae0c8)), x, y + s * 0.4, z, group, false);
        const cap = add(new THREE.SphereGeometry(s, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), gm, x, y + s * 0.8, z, group, false);
        cap.scale.y = 0.6;
      }
      // underground spring: a trickle down the back wall into a stone basin set into the wall
      const water = track(new THREE.ShaderMaterial({
        uniforms: windowShared,
        transparent: true,
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `uniform float uTime; varying vec2 vUv; void main(){ float s = 0.5+0.5*sin(vUv.y*40.+uTime*9.+sin(vUv.x*20.)*2.); vec3 c = mix(vec3(0.35,0.75,0.85), vec3(0.85,0.98,1.0), s*0.6); gl_FragColor=vec4(c, 0.8); }`,
      }));
      const fall = add(new THREE.PlaneGeometry(0.6, 2.4), water, w * 0.5, 1.4, 0.04, group, false);
      fall.renderOrder = 1;
      const basin = add(new THREE.CylinderGeometry(1.0, 1.1, 0.35, 24, 1, false, 0, Math.PI), track(std(0x8a8378, 0.9)), w * 0.5, 0.17, 0.0);
      basin.rotation.y = Math.PI / 2;
      const pool = add(new THREE.CircleGeometry(0.9, 24, 0, Math.PI), track(new THREE.MeshStandardMaterial({ color: 0x4fb0c8, emissive: 0x1a6a80, emissiveIntensity: 0.6, roughness: 0.05 })), w * 0.5, 0.3, 0.0, group, false);
      pool.rotation.x = -Math.PI / 2;
      pool.rotation.z = Math.PI;
      // the pool sits on cells (4..5, 0); those are reserved visually by the basin edge
      const glow = new THREE.PointLight(0x7fe0d0, 3, 0, 1.6);
      glow.position.set(w * 0.5, 0.8, 0.7);
      group.add(glow);
      const gl2 = new THREE.PointLight(0xb0a0ff, 2.2, 0, 1.6);
      gl2.position.set(w * 0.15, 1.8, d * 0.5);
      group.add(gl2);
      const gl3 = gl2.clone();
      gl3.color.set(0xff9ad0);
      gl3.position.set(w * 0.85, 1.8, d * 0.5);
      group.add(gl3);
    }
    if (special === 'crystal') {
      const cm = [0xb79be8, 0x8fd0ff, 0xff9ad8];
      for (let i = 0; i < 22; i++) {
        const along = (i * 0.618) % 1;
        const side = i % 3;
        const x = side === 0 ? along * w : side === 1 ? 0.1 : w - 0.1;
        const z = side === 0 ? 0.1 : 0.4 + along * (d - 0.8);
        const y = ((i * 0.41) % 1) * 2.4;
        const col = cm[i % 3];
        const m = track(new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.1 }));
        const c = add(new THREE.OctahedronGeometry(0.22, 0), m, x, y + 0.3, z, group, false);
        c.scale.set(0.5, 1.6 + (i % 3) * 0.6, 0.5);
        c.rotation.set(Math.sin(i) * 0.5, i, Math.cos(i) * 0.5);
      }
      for (const [x, col] of [[0.15, 0xb79be8], [0.5, 0x8fd0ff], [0.85, 0xff9ad8]] as const) {
        const l = new THREE.PointLight(col, 2.6, 0, 1.6);
        l.position.set(w * x, 1.8, d * 0.4);
        group.add(l);
      }
    }
    if (id === 'treasure') {
      const gold = track(std(0xf2c14a, 0.3, { metalness: 0.8, emissive: 0x6a4a10, emissiveIntensity: 0.3 }));
      for (let i = 0; i < 40; i++) {
        const c = add(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 12), gold, 0.6 + ((i * 0.618) % 1) * (w - 1.2), 0.02 + (i % 4) * 0.02, 0.15 + ((i * 0.37) % 1) * 0.3, group, false);
        c.rotation.set(Math.sin(i) * 0.4, 0, Math.cos(i) * 0.4);
      }
      const l = new THREE.PointLight(0xffd27a, 3, 0, 1.6);
      l.position.set(w / 2, 1.6, d * 0.5);
      group.add(l);
    }

    // --- entry fixtures: round front door, mail basket, mirror, review frame ---
    if (id === 'entry') {
      const dx = 3;
      const doorG = new THREE.Group();
      doorG.position.set(dx, 0, 0.03);
      group.add(doorG);
      const doorM = track(std(0x5f9b45, 0.6));
      const door = add(new THREE.CircleGeometry(0.85, 32), doorM, 0, 0.95, 0.02, doorG);
      door.name = 'door';
      pickables.push(door);
      add(new THREE.TorusGeometry(0.88, 0.09, 10, 32), wood, 0, 0.95, 0.04, doorG);
      for (let i = -2; i <= 2; i++) add(new THREE.BoxGeometry(0.02, 1.5, 0.01), track(std(0x4f8a3a, 0.7)), i * 0.3, 0.95, 0.03, doorG, false);
      add(new THREE.SphereGeometry(0.07, 12, 10), track(std(0xd4a650, 0.3, { metalness: 0.7 })), 0, 0.95, 0.06, doorG);
      const plaque = add(new THREE.BoxGeometry(0.4, 0.16, 0.03), track(std(0xf2c14a, 0.25, { metalness: 0.85, emissive: 0x5a3a08, emissiveIntensity: 0.4 })), 0, 1.6, 0.06, doorG);
      plaque.visible = false;
      group.userData.plaque = plaque;
      // doormat
      add(new THREE.BoxGeometry(1.4, 0.02, 0.6), track(std(0xc9a06a, 1)), 0, 0.01, 0.5, doorG, false);
      // mail basket on the wall
      const mail = new THREE.Group();
      mail.position.set(1.0, 0.95, 0.08);
      group.add(mail);
      const mb = add(new THREE.BoxGeometry(0.42, 0.3, 0.14), track(std(0xc9a06a, 0.95)), 0, 0, 0, mail);
      mb.name = 'mail';
      pickables.push(mb);
      add(new THREE.BoxGeometry(0.3, 0.2, 0.02), track(std(0xfbf2e2, 0.9)), 0.03, 0.12, 0.02, mail, false).rotation.z = 0.15;
      const flag = add(new THREE.BoxGeometry(0.04, 0.18, 0.02), track(std(0xd6453a, 0.6)), 0.23, 0.1, 0.0, mail);
      flag.name = 'mailFlag';
      group.userData.mailFlag = flag;
      // mirror
      const mir = new THREE.Group();
      mir.position.set(4.95, 1.3, 0.05);
      group.add(mir);
      const glass = add(new THREE.CircleGeometry(0.34, 28), track(std(0xcfe8f2, 0.05, { metalness: 0.8 })), 0, 0, 0.02, mir, false);
      glass.scale.y = 1.35;
      glass.name = 'mirror';
      pickables.push(glass);
      const fr = add(new THREE.TorusGeometry(0.36, 0.05, 8, 28), wood, 0, 0, 0.03, mir);
      fr.scale.y = 1.35;
      // review frame
      const rv = new THREE.Group();
      rv.position.set(0.25, 1.55, 3.2);
      rv.rotation.y = Math.PI / 2;
      group.add(rv);
      const rvb = add(new THREE.BoxGeometry(0.62, 0.48, 0.04), track(std(0xfbf2e2, 0.9)), 0, 0, 0, rv);
      rvb.name = 'review';
      pickables.push(rvb);
      add(new THREE.BoxGeometry(0.7, 0.56, 0.03), wood, 0, 0, -0.02, rv);
      add(new THREE.CircleGeometry(0.08, 16), track(std(0xd6453a, 0.5)), 0.18, -0.12, 0.025, rv, false);
    }

    // --- exits ---
    const plugs = new Map<string, THREE.Group>();
    const digbys = new Map<string, THREE.Group>();
    for (const e of exitsOf(id)) {
      const eg = new THREE.Group();
      eg.name = 'exit';
      eg.userData.exit = e;
      group.add(eg);
      const cx = e.cx + 0.5;
      const cz = e.cz + 0.5;
      const archM = track(new THREE.MeshBasicMaterial({ color: 0x120a06 }));
      if (e.kind === 'tunnel' || e.kind === 'secret') {
        const wx = e.side === 'w' ? 0.02 : w - 0.02;
        const ag = new THREE.Group();
        ag.position.set(wx, 0, cz);
        ag.rotation.y = e.side === 'w' ? Math.PI / 2 : -Math.PI / 2;
        eg.add(ag);
        const hole = add(new THREE.CircleGeometry(0.62, 24, 0, Math.PI), archM, 0, 1.25, 0.01, ag, false);
        add(new THREE.PlaneGeometry(1.24, 1.25), archM, 0, 0.625, 0.01, ag, false);
        hole.name = 'exitHole';
        const frameM = e.kind === 'secret' ? track(new THREE.MeshStandardMaterial({ color: 0xb79be8, emissive: 0x7a4ad0, emissiveIntensity: 0.8, roughness: 0.2 })) : wood;
        add(new THREE.TorusGeometry(0.66, 0.08, 8, 24, Math.PI), frameM, 0, 1.25, 0.04, ag);
        for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.14, 1.25, 0.12), frameM, s * 0.66, 0.625, 0.04, ag);
        // little hanging sign with the destination
        const sg = makeSign(ROOM_BY_ID[e.to].name);
        track(sg.material as THREE.Material);
        sg.position.set(0, 2.15, 0.08);
        ag.add(sg);
        // dirt plug for undug destinations
        const plug = new THREE.Group();
        const pm = add(new THREE.SphereGeometry(0.7, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), dirtM, 0, 0, 0.05, plug);
        pm.scale.set(0.95, 1.85, 0.35);
        for (let i = 0; i < 6; i++) add(new THREE.SphereGeometry(0.1 + (i % 3) * 0.05, 8, 6), dirtDark, Math.sin(i * 2) * 0.5, 0.08, 0.25 + (i % 2) * 0.1, plug);
        ag.add(plug);
        plugs.set(exitKey(e), plug);
      } else {
        // vertical exits sit in a back-wall cell
        if (e.kind === 'stairs_down' || e.kind === 'ladder_down') {
          const well = add(new THREE.CylinderGeometry(0.46, 0.46, 1.6, 24, 1, true), track(std(0x2a1c12, 1, { side: THREE.BackSide })), cx, -0.8, cz, eg, false);
          void well;
          add(new THREE.CircleGeometry(0.46, 24), archM, cx, -1.55, cz, eg, false).rotation.x = -Math.PI / 2;
          add(new THREE.TorusGeometry(0.48, 0.06, 8, 24), wood, cx, 0.02, cz, eg).rotation.x = Math.PI / 2;
          if (e.kind === 'stairs_down') {
            for (let i = 0; i < 6; i++) {
              const st = add(new THREE.BoxGeometry(0.4, 0.06, 0.18), wood, cx, -0.15 - i * 0.22, cz, eg);
              const a = i * 0.9;
              st.position.x = cx + Math.cos(a) * 0.22;
              st.position.z = cz + Math.sin(a) * 0.22;
              st.rotation.y = -a;
            }
            add(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 8), woodDark, cx, -0.4, cz, eg);
          } else {
            for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 1.6, 0.05), wood, cx + s * 0.2, -0.1, cz - 0.3, eg);
            for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.4, 0.04, 0.04), wood, cx, -0.6 + i * 0.28, cz - 0.3, eg);
          }
          // railing posts
          for (let i = 0; i < 5; i++) {
            const a = Math.PI + (i / 4) * Math.PI;
            add(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), wood, cx + Math.cos(a) * 0.5, 0.28, cz + Math.sin(a) * 0.5 * -1, eg);
          }
          add(new THREE.TorusGeometry(0.5, 0.03, 6, 20, Math.PI), wood, cx, 0.55, cz, eg).rotation.x = Math.PI / 2;
          const plug = new THREE.Group();
          const pm = add(new THREE.SphereGeometry(0.52, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), dirtM, cx, 0, cz, plug);
          pm.scale.y = 0.45;
          for (let i = 0; i < 5; i++) add(new THREE.SphereGeometry(0.08, 8, 6), dirtDark, cx + Math.cos(i * 1.3) * 0.4, 0.08, cz + Math.sin(i * 1.3) * 0.4, plug);
          eg.add(plug);
          plugs.set(exitKey(e), plug);
        } else {
          // stairs/ladder going up into a dark hatch in the ceiling
          const hatch = add(new THREE.CircleGeometry(0.48, 24), archM, cx, WALL_H * 0.86 - 0.02, cz, eg, false);
          hatch.rotation.x = Math.PI / 2;
          if (e.kind === 'stairs_up') {
            add(new THREE.CylinderGeometry(0.05, 0.05, WALL_H, 8), woodDark, cx, WALL_H / 2, cz, eg);
            for (let i = 0; i < 10; i++) {
              const a = i * 0.75;
              const st = add(new THREE.BoxGeometry(0.42, 0.06, 0.2), wood, cx + Math.cos(a) * 0.24, 0.2 + i * 0.25, cz + Math.sin(a) * 0.24, eg);
              st.rotation.y = -a;
            }
          } else {
            for (const s of [-1, 1]) {
              const rail = add(new THREE.BoxGeometry(0.05, WALL_H, 0.05), wood, cx + s * 0.2, WALL_H / 2, cz - 0.2, eg);
              rail.rotation.x = -0.12;
            }
            for (let i = 0; i < 8; i++) add(new THREE.BoxGeometry(0.4, 0.04, 0.04), wood, cx, 0.3 + i * 0.32, cz - 0.2 + i * 0.04, eg);
          }
        }
        const sg = makeSign(ROOM_BY_ID[e.to].name + (e.kind.endsWith('down') ? ' ↓' : ' ↑'));
        track(sg.material as THREE.Material);
        sg.position.set(cx + (cx > w / 2 ? -0.7 : 0.7), 1.35, 0.06);
        eg.add(sg);
      }
      // Digby waits by undug exits
      const dg = buildDigby();
      dg.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          disposables.push(m.geometry);
          disposables.push(m.material as THREE.Material);
        }
      });
      const [ix, iz] = inwardOf(e);
      dg.position.set(cx + ix * 0.9 + (e.side === 'n' ? (cx > w / 2 ? -0.8 : 0.8) : 0), 0, cz + iz * 0.9 + (e.side !== 'n' ? 0.55 : 0));
      dg.lookAt(dg.position.x + 0.3, 0, dg.position.z + 1);
      dg.name = 'digby';
      dg.userData.exit = e;
      group.add(dg);
      digbys.set(exitKey(e), dg);
      pickables.push(eg, dg);
    }

    group.visible = false;
    scene.add(group);
    const build: RoomBuild = {
      id,
      group,
      items: new Map(),
      floorMat,
      wallMat,
      wallpaper: '',
      flooring: '',
      pickables,
      plugs,
      digbys,
      plaque: group.userData.plaque,
      windowMats,
      animate,
      dispose: () => {
        scene.remove(group);
        for (const it of build.items.values()) disposeFurniture(it.model);
        floorMat.map?.dispose();
        wallMat.map?.dispose();
        disposables.forEach((x) => x.dispose());
      },
    };
    return build;
  }

  function makeSign(text: string): THREE.Mesh {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 64;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#c99a62';
    c.beginPath();
    c.roundRect(4, 4, 248, 56, 14);
    c.fill();
    c.strokeStyle = '#7a4e2c';
    c.lineWidth = 5;
    c.stroke();
    c.fillStyle = '#4a2c14';
    c.font = 'bold 26px "Trebuchet MS", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 128, 34, 230);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.225), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
    return m;
  }

  // ------------------------------------------------------------------------
  // items
  // ------------------------------------------------------------------------
  function hostSurfaceY(b: RoomBuild, it: PlacedItem) {
    if (!it.onSurface) return 0;
    const cells = new Set(cellsOf(it).map(([x, z]) => cellKey(x, z)));
    for (const o of b.items.values()) {
      const d = FURNITURE_BY_ID[o.placed.itemId];
      if (!d?.surface || o.placed.uid === it.uid) continue;
      if (cellsOf(o.placed).some(([x, z]) => cells.has(cellKey(x, z)))) return d.surfaceY ?? 0.75;
    }
    return 0;
  }
  function placeModel(b: RoomBuild, ib: ItemBuild) {
    const def = FURNITURE_BY_ID[ib.placed.itemId];
    const t = placementTransform(def, ib.placed.x, ib.placed.z, ib.placed.rot);
    ib.model.group.position.set(t.cx, hostSurfaceY(b, ib.placed), t.cz);
    ib.model.group.rotation.y = t.yaw;
  }
  function syncItems(b: RoomBuild, st: RoomState) {
    const seen = new Set<string>();
    for (const it of st.items) {
      seen.add(it.uid);
      let ib = b.items.get(it.uid);
      if (ib && ib.placed.itemId !== it.itemId) {
        b.group.remove(ib.model.group);
        disposeFurniture(ib.model);
        ib = undefined;
      }
      if (!ib) {
        const model = buildFurniture(it.itemId);
        model.group.userData.uid = it.uid;
        model.group.traverse((o) => (o.userData.uid = it.uid));
        ib = { placed: { ...it }, model };
        b.items.set(it.uid, ib);
        b.group.add(model.group);
      }
      ib.placed = { ...it };
    }
    for (const [uid, ib] of b.items) {
      if (!seen.has(uid)) {
        b.group.remove(ib.model.group);
        disposeFurniture(ib.model);
        b.items.delete(uid);
        lampOff.delete(uid);
      }
    }
    for (const ib of b.items.values()) placeModel(b, ib);
    // finishes
    const def = ROOM_BY_ID[b.id];
    if (b.wallpaper !== st.wallpaper) {
      setFinish(b.wallMat, st.wallpaper, def.w / 2, (WALL_H * 0.86) / 2);
      b.wallpaper = st.wallpaper;
    }
    if (b.flooring !== st.flooring) {
      setFinish(b.floorMat, st.flooring, 1, 1);
      b.flooring = st.flooring;
    }
  }

  // ------------------------------------------------------------------------
  // occupancy & paths
  // ------------------------------------------------------------------------
  function blockedCells(b: RoomBuild) {
    const blocked = new Set<string>();
    for (const ib of b.items.values()) {
      const d = FURNITURE_BY_ID[ib.placed.itemId];
      if (!d || d.rug || ib.placed.onSurface || hidden.has(ib.placed.uid)) continue;
      for (const [x, z] of cellsOf(ib.placed)) blocked.add(cellKey(x, z));
    }
    for (const e of exitsOf(b.id)) if (!dug.has(e.to)) blocked.add(cellKey(e.cx, e.cz));
    // digby cells
    for (const dg of b.digbys.values()) if (dg.visible) blocked.add(cellKey(Math.floor(dg.position.x), Math.floor(dg.position.z)));
    if (ROOM_BY_ID[b.id].special === 'grotto') {
      // spring basin against the back wall
      const w = ROOM_BY_ID[b.id].w;
      for (let x = Math.floor(w * 0.5 - 1); x < Math.ceil(w * 0.5 + 1); x++) blocked.add(cellKey(x, 0));
    }
    return blocked;
  }
  function findPath(from: [number, number], goals: Array<[number, number]>, blocked: Set<string>): Array<[number, number]> | null {
    const { w, d } = room;
    const goalSet = new Set(goals.map(([x, z]) => cellKey(x, z)));
    if (goalSet.has(cellKey(...from))) return [from];
    const prev = new Map<string, string | null>();
    const q: Array<[number, number]> = [from];
    prev.set(cellKey(...from), null);
    while (q.length) {
      const [x, z] = q.shift()!;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const nx = x + dx, nz = z + dz;
        const k = cellKey(nx, nz);
        if (nx < 0 || nz < 0 || nx >= w || nz >= d || prev.has(k)) continue;
        if (blocked.has(k) && !goalSet.has(k)) continue;
        if (dx && dz && (blocked.has(cellKey(x + dx, z)) || blocked.has(cellKey(x, z + dz)))) continue;
        prev.set(k, cellKey(x, z));
        if (goalSet.has(k)) {
          const out: Array<[number, number]> = [];
          let cur: string | null = k;
          while (cur) {
            const [a, c] = cur.split(',').map(Number);
            out.unshift([a, c]);
            cur = prev.get(cur) ?? null;
          }
          return out;
        }
        q.push([nx, nz]);
      }
    }
    return null;
  }
  const cellOfPos = (v: THREE.Vector3): [number, number] => [
    Math.min(room.w - 1, Math.max(0, Math.floor(v.x))),
    Math.min(room.d - 1, Math.max(0, Math.floor(v.z))),
  ];
  function neighborsFree(cells: Array<[number, number]>, blocked: Set<string>) {
    const inside = new Set(cells.map(([x, z]) => cellKey(x, z)));
    const out: Array<[number, number]> = [];
    for (const [x, z] of cells) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      const k = cellKey(nx, nz);
      if (nx < 0 || nz < 0 || nx >= room.w || nz >= room.d || inside.has(k) || blocked.has(k)) continue;
      out.push([nx, nz]);
    }
    return out;
  }

  // ------------------------------------------------------------------------
  // room switching (current + neighbours kept)
  // ------------------------------------------------------------------------
  function ensureBuild(id: BurrowRoomId) {
    let b = builds.get(id);
    if (!b) {
      b = buildRoom(id);
      builds.set(id, b);
    }
    const st = states[id];
    if (st) syncItems(b, st);
    refreshPlugs(b);
    return b;
  }
  function refreshPlugs(b: RoomBuild) {
    for (const e of exitsOf(b.id)) {
      const open = dug.has(e.to);
      const plug = b.plugs.get(exitKey(e));
      if (plug) plug.visible = !open;
      const dg = b.digbys.get(exitKey(e));
      if (dg) dg.visible = !open;
    }
    if (b.plaque) b.plaque.visible = plaqueOn;
  }
  function showRoom(id: BurrowRoomId, st: RoomStateMap, dugSet: Set<BurrowRoomId>, from?: BurrowRoomId) {
    states = st;
    dug = dugSet;
    roomId = id;
    room = ROOM_BY_ID[id];
    const keep = new Set<BurrowRoomId>([id, ...neighborsOf(id).filter((n) => dug.has(n))]);
    for (const [rid, b] of builds) {
      if (!keep.has(rid)) {
        b.dispose();
        builds.delete(rid);
      }
    }
    for (const rid of keep) ensureBuild(rid);
    for (const [rid, b] of builds) b.group.visible = rid === id;
    // spawn
    sitting = null;
    path = [];
    pendingArrive = null;
    keyDir.set(0, 0);
    const b = builds.get(id)!;
    const entryExit = from ? exitsOf(id).find((e) => e.to === from) : undefined;
    if (entryExit) {
      const [ix, iz] = inwardOf(entryExit);
      pos.set(entryExit.cx + 0.5 + ix, 0, entryExit.cz + 0.5 + iz);
      yaw = Math.atan2(ix, iz);
    } else if (id === 'entry') {
      pos.set(3, 0, 2.2);
      yaw = 0;
    } else {
      pos.set(room.w / 2, 0, room.d / 2);
      yaw = 0;
    }
    const blocked = blockedCells(b);
    const c = cellOfPos(pos);
    if (blocked.has(cellKey(...c))) {
      const p = findPath(c, allFreeCells(blocked), new Set());
      if (p) pos.set(p[p.length - 1][0] + 0.5, 0, p[p.length - 1][1] + 0.5);
    }
    // grid & shadow camera for this room
    rebuildGrid();
    const sc = key.shadow.camera;
    key.position.set(room.w * 0.25, 9, room.d + 5);
    key.target.position.set(room.w / 2, 0, room.d / 2);
    const ext = Math.max(room.w, room.d) * 0.85 + 1;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
    sc.near = 0.5; sc.far = 30;
    sc.updateProjectionMatrix();
    camInit = false;
    clearVisitors();
    updateLights();
  }
  function allFreeCells(blocked: Set<string>) {
    const out: Array<[number, number]> = [];
    for (let x = 0; x < room.w; x++) for (let z = 0; z < room.d; z++) if (!blocked.has(cellKey(x, z))) out.push([x, z]);
    return out;
  }
  function rebuildGrid() {
    if (gridLines) {
      scene.remove(gridLines);
      gridLines.geometry.dispose();
      (gridLines.material as THREE.Material).dispose();
    }
    const pts: number[] = [];
    for (let x = 0; x <= room.w; x++) pts.push(x, 0.02, 0, x, 0.02, room.d);
    for (let z = 0; z <= room.d; z++) pts.push(0, 0.02, z, room.w, 0.02, z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    gridLines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xfff6dc, transparent: true, opacity: 0.45, depthWrite: false }));
    gridLines.renderOrder = 1;
    gridLines.visible = mode === 'decorate';
    scene.add(gridLines);
  }

  // ------------------------------------------------------------------------
  // lighting
  // ------------------------------------------------------------------------
  function updateLights() {
    const b = builds.get(roomId);
    const special = room.special;
    const dark = night || !!special;
    hemi.intensity = special ? 0.4 : night ? 0.5 : 0.95;
    hemi.color.set(night ? 0xbfc8ff : 0xfff2dc);
    key.intensity = special ? 0.35 : night ? 0.45 : 1.35;
    key.color.set(night ? 0xa8b4ff : 0xffe7c4);
    scene.background = new THREE.Color(special === 'crystal' ? 0x1a1228 : 0x22160e);
    windowShared.uNight.value = night ? 1 : 0;
    const lp: THREE.Vector3[] = b?.group.userData.lanterns ?? [];
    lanterns.forEach((l, i) => {
      const p = lp[i];
      l.intensity = p ? (dark ? 10 : 4.5) : 0;
      if (p) l.position.copy(p).add(new THREE.Vector3(0, -0.1, 0.1));
    });
    // lamps: on unless toggled off; brightest at night
    const lamps: Array<{ ib: ItemBuild }> = [];
    if (b) for (const ib of b.items.values()) {
      const d = FURNITURE_BY_ID[ib.placed.itemId];
      if (!d?.light) continue;
      const on = !lampOff.has(ib.placed.uid);
      setFurnitureLit(ib.model, on);
      if (on && ib.model.lightPos && !hidden.has(ib.placed.uid)) lamps.push({ ib });
    }
    lampLights.forEach((l, i) => {
      const it = lamps[i];
      if (!it) { l.intensity = 0; return; }
      const wp = it.ib.model.lightPos!.clone();
      it.ib.model.group.localToWorld(wp);
      l.position.copy(wp);
      l.color.setHex(it.ib.model.glowColor);
      l.intensity = dark ? 3.2 : 1.6;
    });
  }

  // ------------------------------------------------------------------------
  // picking
  // ------------------------------------------------------------------------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function setRay(cx: number, cy: number) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  function floorAt(cx: number, cy: number) {
    setRay(cx, cy);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(floorPlane, hit)) return null;
    return { x: hit.x, z: hit.z };
  }
  function pick(cx: number, cy: number): BurrowPick | null {
    const b = builds.get(roomId);
    if (!b) return null;
    setRay(cx, cy);
    const targets: THREE.Object3D[] = [...b.pickables];
    for (const ib of b.items.values()) if (!hidden.has(ib.placed.uid)) targets.push(ib.model.group);
    for (const v of visitors) targets.push(v.rig.root);
    const hits = ray.intersectObjects(targets, true);
    // in decorate mode prefer small items on top & non-rug furniture over rugs
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o) {
        if (o.userData.uid) {
          if (mode === 'decorate') {
            const def = FURNITURE_BY_ID[b.items.get(o.userData.uid)?.placed.itemId ?? ''];
            if (def?.rug) {
              // only pick the rug if nothing else is above it in the hit list
              const other = hits.find((hh) => hh !== h && hh.object.userData.uid && !FURNITURE_BY_ID[b.items.get(hh.object.userData.uid)?.placed.itemId ?? '']?.rug);
              if (other) break;
            }
          }
          return { type: 'item', uid: o.userData.uid };
        }
        if (o.userData.visitorId) return { type: 'npc', id: o.userData.visitorId };
        if (o.name === 'digby' && o.visible) return { type: 'digby', exit: o.userData.exit };
        if (o.name === 'exit') return dug.has(o.userData.exit.to) ? { type: 'exit', exit: o.userData.exit } : { type: 'digby', exit: o.userData.exit };
        if (o.name === 'door' || o.name === 'mail' || o.name === 'mirror' || o.name === 'review') return { type: o.name } as BurrowPick;
        o = o.parent;
      }
    }
    const f = floorAt(cx, cy);
    if (f && f.x >= 0 && f.z >= 0 && f.x < room.w && f.z < room.d) return { type: 'floor', x: f.x, z: f.z };
    return null;
  }

  // ------------------------------------------------------------------------
  // walking
  // ------------------------------------------------------------------------
  function walkTo(target: BurrowPick) {
    const b = builds.get(roomId);
    if (!b || mode !== 'walk') return;
    if (sitting) standUp();
    const blocked = blockedCells(b);
    const from = cellOfPos(pos);
    let goals: Array<[number, number]> = [];
    let arrive: BurrowSceneEvent | null = null;
    if (target.type === 'floor') {
      const c: [number, number] = [Math.floor(target.x), Math.floor(target.z)];
      if (!blocked.has(cellKey(...c))) goals = [c];
      else goals = neighborsFree([c], blocked);
      tapMarker.position.set(c[0] + 0.5, 0.035, c[1] + 0.5);
      (tapMarker.material as THREE.MeshBasicMaterial).opacity = 0.9;
    } else if (target.type === 'item') {
      const ib = b.items.get(target.uid);
      if (!ib) return;
      const def = FURNITURE_BY_ID[ib.placed.itemId];
      const cells = cellsOf(ib.placed);
      if (def.rug) goals = cells.filter(([x, z]) => !blocked.has(cellKey(x, z)));
      if (!goals.length) goals = neighborsFree(cells, blocked);
      if (ib.placed.onSurface) {
        // small item on a table: stand next to the table
        const host = [...b.items.values()].find((o) => FURNITURE_BY_ID[o.placed.itemId]?.surface && cellsOf(o.placed).some(([x, z]) => cells.some(([a, c]) => a === x && c === z)));
        if (host) goals = neighborsFree(cellsOf(host.placed), blocked);
      }
      arrive = { type: 'arrive', kind: 'item', uid: target.uid };
    } else if (target.type === 'exit') {
      goals = [[target.exit.cx, target.exit.cz]];
      arrive = { type: 'arrive', kind: 'exit', exit: target.exit };
    } else if (target.type === 'digby') {
      const dg = b.digbys.get(exitKey(target.exit));
      const c: [number, number] = dg ? [Math.floor(dg.position.x), Math.floor(dg.position.z)] : [target.exit.cx, target.exit.cz];
      goals = neighborsFree([c], blocked);
      arrive = { type: 'arrive', kind: 'digby', exit: target.exit };
    } else if (target.type === 'npc') {
      const v = visitors.find((x) => x.spec.id === target.id);
      if (v) goals = neighborsFree([cellOfPos(v.pos)], blocked);
      arrive = { type: 'arrive', kind: 'npc', id: target.id };
    } else {
      // wall fixtures in the entry
      const fx = target.type === 'door' ? [[2, 0], [3, 0]] : target.type === 'mail' ? [[1, 0], [0, 0]] : target.type === 'mirror' ? [[4, 0], [5, 0]] : [[0, 3], [0, 2], [0, 4]];
      goals = (fx as Array<[number, number]>).filter(([x, z]) => !blocked.has(cellKey(x, z)));
      if (!goals.length) goals = neighborsFree(fx as Array<[number, number]>, blocked);
      arrive = { type: 'arrive', kind: 'fixture', fixture: target.type };
    }
    if (!goals.length) {
      if (arrive) onEvent(arrive);
      return;
    }
    const p = findPath(from, goals, blocked);
    if (!p) {
      if (arrive) onEvent(arrive);
      return;
    }
    path = p.slice(1);
    pendingArrive = arrive;
    if (!path.length && arrive) {
      faceArrive(arrive);
      pendingArrive = null;
      onEvent(arrive);
    }
  }
  function faceArrive(a: BurrowSceneEvent) {
    const b = builds.get(roomId);
    let tx = pos.x, tz = pos.z - 1;
    if (a.kind === 'item') {
      const ib = b?.items.get(a.uid);
      if (ib) { tx = ib.model.group.position.x; tz = ib.model.group.position.z; }
    } else if (a.kind === 'exit' || a.kind === 'digby') {
      tx = a.exit.cx + 0.5; tz = a.exit.cz + 0.5;
    }
    if (Math.hypot(tx - pos.x, tz - pos.z) > 0.05) yaw = Math.atan2(tx - pos.x, tz - pos.z);
  }
  function sitOn(uid: string) {
    const b = builds.get(roomId);
    const ib = b?.items.get(uid);
    if (!ib?.model.seat) return false;
    sitting = { uid, lie: !!ib.model.seat.lie };
    path = [];
    return true;
  }
  function standUp() {
    if (!sitting) return;
    const b = builds.get(roomId);
    const ib = b?.items.get(sitting.uid);
    sitting = null;
    if (b && ib) {
      const blocked = blockedCells(b);
      const free = neighborsFree(cellsOf(ib.placed), blocked);
      if (free.length) pos.set(free[0][0] + 0.5, 0, free[0][1] + 0.5);
    }
    bunny.root.rotation.set(0, yaw, 0);
  }

  // ------------------------------------------------------------------------
  // visitors
  // ------------------------------------------------------------------------
  function clearVisitors() {
    for (const v of visitors) {
      scene.remove(v.rig.root);
      v.rig.dispose();
    }
    visitors = [];
  }
  function setVisitors(list: VisitorSpec[]) {
    clearVisitors();
    const b = builds.get(roomId);
    if (!b) return;
    const blocked = blockedCells(b);
    const seats = [...b.items.values()].filter((ib) => ib.model.seat && !ib.model.seat.lie && FURNITURE_BY_ID[ib.placed.itemId].interact === 'sit');
    const free = allFreeCells(blocked);
    list.forEach((spec, i) => {
      const rig = createBunnyRig(spec.appearance, shadowMat);
      rig.root.scale.setScalar(BUNNY_SCALE * spec.scale);
      rig.root.traverse((o) => { o.userData.visitorId = spec.id; if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
      const start = free[(i * 7 + 3) % Math.max(1, free.length)] ?? [1, 1];
      const v: Visitor = { spec, rig, pos: new THREE.Vector3(start[0] + 0.5, 0, start[1] + 0.5), yaw: Math.PI, path: [], seatUid: null, sitting: false, wait: 1 + i * 1.5 };
      const seat = seats[i];
      if (seat) {
        v.seatUid = seat.placed.uid;
        const goals = neighborsFree(cellsOf(seat.placed), blocked);
        const p = findPath(start as [number, number], goals.length ? goals : [start as [number, number]], blocked);
        v.path = p ? p.slice(1) : [];
      }
      scene.add(rig.root);
      visitors.push(v);
    });
  }

  // ------------------------------------------------------------------------
  // camera
  // ------------------------------------------------------------------------
  function cameraTarget(outPos: THREE.Vector3, outLook: THREE.Vector3) {
    const aspect = Math.max(0.3, camera.aspect);
    const { w, d } = room;
    if (mode === 'decorate') {
      // top-down dollhouse view with a little tilt, fitted to the room
      const vfov = (camera.fov * Math.PI) / 180;
      const fitH = (d + 1.4) / 2 / Math.tan(vfov / 2);
      const fitW = (w + 1.2) / 2 / (Math.tan(vfov / 2) * aspect);
      const dist = Math.max(fitH, fitW) * 1.02;
      outLook.set(w / 2, 0, d / 2 + 0.2);
      outPos.set(w / 2, dist * 0.97, d / 2 + dist * 0.26);
      return;
    }
    const vfov = (camera.fov * Math.PI) / 180;
    const hTan = Math.tan(vfov / 2) * aspect;
    const portrait = aspect < 0.8;
    // phones: show ~5.5 m across and follow the bunny; wider screens fit the whole room
    const fitW = portrait ? Math.min(w + 0.6, 5.6) : w + 1.4;
    const dist = portrait ? Math.max(6.5, fitW / 2 / hTan) : Math.max(8.5, fitW / 2 / hTan + d * 0.35);
    const span = Math.max(0, w + (portrait ? 0.6 : 1.4) - fitW);
    const lookX = span > 0 ? THREE.MathUtils.clamp(pos.x, fitW / 2 - 0.3, w - fitW / 2 + 0.3) : w / 2;
    const lookZ = portrait ? THREE.MathUtils.clamp(pos.z, d * 0.35, d * 0.6) : d * 0.46;
    outLook.set(lookX, 0.7, lookZ);
    outPos.set(lookX, 0.7 + dist * (portrait ? 0.8 : 0.62), lookZ + dist * (portrait ? 0.6 : 0.78));
  }

  // ------------------------------------------------------------------------
  // dig animation
  // ------------------------------------------------------------------------
  function playDig(exit: ExitDef, done: () => void) {
    const b = builds.get(roomId);
    const dg = b?.digbys.get(exitKey(exit));
    const plug = b?.plugs.get(exitKey(exit));
    const at = new THREE.Vector3(exit.cx + 0.5, 0.6, exit.cz + 0.5);
    if (exit.side === 'w') at.x = 0.3;
    if (exit.side === 'e') at.x = room.w - 0.3;
    digAnim = { t: 0, exit, done, from: dg?.position.clone() ?? at.clone() };
    dust.visible = true;
    for (let i = 0; i < DUST; i++) {
      dustPos[i * 3] = at.x;
      dustPos[i * 3 + 1] = at.y;
      dustPos[i * 3 + 2] = at.z;
      dustLife[i] = -Math.random() * 1.6;
      dustVel[i * 3] = (Math.random() - 0.5) * 2.4;
      dustVel[i * 3 + 1] = Math.random() * 2.4 + 0.6;
      dustVel[i * 3 + 2] = Math.random() * 1.8 + 0.2;
    }
    if (plug) plug.userData.base = plug.scale.clone();
  }

  // ------------------------------------------------------------------------
  // loop
  // ------------------------------------------------------------------------
  let raf = 0;
  let last = performance.now();
  let time = 0;
  const tmpV = new THREE.Vector3();
  function frame() {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    windowShared.uTime.value = time;
    const b = builds.get(roomId);

    // movement
    let speed = 0;
    if (mode === 'walk' && !sitting && !digAnim && b) {
      const blocked = blockedCells(b);
      if (keyDir.lengthSq() > 0.01) {
        path = [];
        pendingArrive = null;
        const v = new THREE.Vector2(keyDir.x, keyDir.y).normalize().multiplyScalar(2.6 * dt);
        const tryMove = (nx: number, nz: number) => {
          const r = 0.26;
          for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
            const cx = Math.floor(nx + ox), cz = Math.floor(nz + oz);
            if (cx < 0 || cz < 0 || cx >= room.w || cz >= room.d) return false;
            if (blocked.has(cellKey(cx, cz))) return false;
          }
          return true;
        };
        if (tryMove(pos.x + v.x, pos.z)) pos.x += v.x;
        if (tryMove(pos.x, pos.z + v.y)) pos.z += v.y;
        yaw = Math.atan2(keyDir.x, keyDir.y);
        speed = 2.6;
        // stepping onto an open exit
        const c = cellOfPos(pos);
        const ex = exitsOf(roomId).find((e) => e.cx === c[0] && e.cz === c[1] && dug.has(e.to));
        const into = ex && Math.hypot(pos.x - (ex.cx + 0.5), pos.z - (ex.cz + 0.5)) < 0.3;
        if (ex && into) {
          keyDir.set(0, 0);
          onEvent({ type: 'arrive', kind: 'exit', exit: ex });
        }
      } else if (path.length) {
        const [tx, tz] = path[0];
        const gx = tx + 0.5, gz = tz + 0.5;
        const dx = gx - pos.x, dz = gz - pos.z;
        const dist = Math.hypot(dx, dz);
        const step = 2.7 * dt;
        if (dist <= step) {
          pos.set(gx, 0, gz);
          path.shift();
          if (!path.length && pendingArrive) {
            const a = pendingArrive;
            pendingArrive = null;
            faceArrive(a);
            onEvent(a);
          }
        } else {
          pos.x += (dx / dist) * step;
          pos.z += (dz / dist) * step;
          const want = Math.atan2(dx, dz);
          let dy = want - yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          yaw += dy * Math.min(1, dt * 12);
        }
        speed = 2.7;
      }
    }
    // bunny pose
    bunny.root.visible = mode === 'walk';
    if (sitting && b) {
      const ib = b.items.get(sitting.uid);
      if (ib?.model.seat) {
        const g = ib.model.group;
        tmpV.set(0, ib.model.seat.y, ib.model.seat.z);
        g.localToWorld(tmpV);
        bunny.root.position.set(tmpV.x, tmpV.y - 0.05, tmpV.z);
        if (sitting.lie) bunny.root.rotation.set(-Math.PI / 2 + 0.25, g.rotation.y + Math.PI, 0, 'YXZ');
        else bunny.root.rotation.set(0, g.rotation.y, 0);
      }
    } else {
      bunny.root.position.copy(pos);
      bunny.root.rotation.set(0, yaw, 0);
    }
    bunny.updateAnimation({ time, dt, speed, isSprinting: false, isGrounded: true, verticalVelocity: 0, squeakTimer: 0 });

    // tap marker fade
    const tm = tapMarker.material as THREE.MeshBasicMaterial;
    tm.opacity = Math.max(0, tm.opacity - dt * 1.4);
    tapMarker.scale.setScalar(1 + (0.9 - tm.opacity) * 0.4);

    // visitors
    for (const v of visitors) {
      let vs = 0;
      v.wait -= dt;
      if (v.wait <= 0 && v.path.length) {
        const [tx, tz] = v.path[0];
        const dx = tx + 0.5 - v.pos.x, dz = tz + 0.5 - v.pos.z;
        const dist = Math.hypot(dx, dz);
        const step = 1.9 * dt;
        if (dist <= step) {
          v.pos.set(tx + 0.5, 0, tz + 0.5);
          v.path.shift();
          if (!v.path.length && v.seatUid) v.sitting = true;
        } else {
          v.pos.x += (dx / dist) * step;
          v.pos.z += (dz / dist) * step;
          v.yaw = Math.atan2(dx, dz);
          vs = 1.9;
        }
      }
      const seat = v.sitting && b ? b.items.get(v.seatUid!) : undefined;
      if (seat?.model.seat) {
        tmpV.set(0, seat.model.seat.y, seat.model.seat.z);
        seat.model.group.localToWorld(tmpV);
        v.rig.root.position.set(tmpV.x, tmpV.y - 0.05, tmpV.z);
        v.rig.root.rotation.set(0, seat.model.group.rotation.y, 0);
      } else {
        v.rig.root.position.copy(v.pos);
        v.rig.root.rotation.set(0, v.yaw, 0);
      }
      v.rig.updateAnimation({ time: time + v.spec.id.length, dt, speed: vs, isSprinting: false, isGrounded: true, verticalVelocity: 0, squeakTimer: 0 });
    }

    // furniture animation
    if (b) for (const ib of b.items.values()) {
      if (!ib.model.animate) continue;
      const id = ib.placed.uid;
      const d = FURNITURE_BY_ID[ib.placed.itemId];
      const on = d.interact === 'bath' ? bathUid === id : d.interact === 'music' ? musicUid === id : d.light ? !lampOff.has(id) : true;
      ib.model.animate(time, on);
    }
    // keep lamp lights glued to lamps (decorate drags)
    // digby idle bob
    if (b) for (const dg of b.digbys.values()) if (dg.visible) dg.position.y = Math.abs(Math.sin(time * 2.2)) * 0.03;

    // dig animation
    if (digAnim && b) {
      digAnim.t += dt;
      const t = digAnim.t;
      const dg = b.digbys.get(exitKey(digAnim.exit));
      const plug = b.plugs.get(exitKey(digAnim.exit));
      if (dg) {
        dg.rotation.z = Math.sin(t * 22) * 0.12;
        dg.position.y = Math.abs(Math.sin(t * 11)) * 0.12;
      }
      if (plug) {
        const k = 1 - smoothstep(0.4, 2.0, t);
        plug.scale.set(k, k, k);
        plug.visible = k > 0.02;
      }
      const pa = dustGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < DUST; i++) {
        dustLife[i] += dt;
        if (dustLife[i] < 0) continue;
        dustVel[i * 3 + 1] -= 4.5 * dt;
        dustPos[i * 3] += dustVel[i * 3] * dt;
        dustPos[i * 3 + 1] = Math.max(0.02, dustPos[i * 3 + 1] + dustVel[i * 3 + 1] * dt);
        dustPos[i * 3 + 2] += dustVel[i * 3 + 2] * dt;
      }
      pa.needsUpdate = true;
      (dust.material as THREE.PointsMaterial).opacity = 0.85 * (1 - smoothstep(1.8, 2.6, t));
      if (t > 2.6) {
        dust.visible = false;
        if (dg) dg.visible = false;
        const done = digAnim.done;
        digAnim = null;
        done();
      }
    }

    // ghost pulse
    if (ghostGroup.visible) (ghostPlate.material as THREE.MeshBasicMaterial).opacity = 0.3 + Math.sin(time * 6) * 0.08;
    if (selRing.visible) (selRing.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(time * 5) * 0.12;

    // camera
    cameraTarget(tmpV, camLook);
    if (!camInit) {
      camPos.copy(tmpV);
      camInit = true;
    } else camPos.lerp(tmpV, 1 - Math.exp(-dt * 4));
    camera.position.copy(camPos);
    const lk = camera.userData.look as THREE.Vector3 | undefined;
    if (!lk) camera.userData.look = camLook.clone();
    else lk.lerp(camLook, 1 - Math.exp(-dt * 4));
    camera.lookAt(camera.userData.look);

    composer.render();
  }

  function resize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 60 : 40;
    camera.updateProjectionMatrix();
  }
  resize();
  raf = requestAnimationFrame(frame);

  // ------------------------------------------------------------------------
  // public API
  // ------------------------------------------------------------------------
  const api: BurrowScene = {
    onEvent: (fn) => (onEvent = fn),
    debugState: () => ({ x: pos.x, z: pos.z, path: path.length, sitting: !!sitting, mode, key: [keyDir.x, keyDir.y], dig: !!digAnim }),
    showRoom,
    syncRoom: (st) => {
      states = { ...states, [roomId]: st };
      const b = builds.get(roomId);
      if (b) syncItems(b, st);
      updateLights();
    },
    setDug: (d) => {
      dug = d;
      for (const b of builds.values()) refreshPlugs(b);
      for (const n of neighborsOf(roomId)) if (dug.has(n) && !builds.has(n)) ensureBuild(n).group.visible = false;
    },
    setMode: (m) => {
      mode = m;
      for (const b of builds.values()) b.group.traverse((o) => { if (o.userData.ceiling) o.visible = m === 'walk'; });
      if (gridLines) gridLines.visible = m === 'decorate';
      if (m === 'decorate') {
        if (sitting) standUp();
        path = [];
      }
      for (const v of visitors) v.rig.root.visible = m === 'walk';
    },
    setNight: (n) => {
      night = n;
      updateLights();
    },
    setPlaque: (on) => {
      plaqueOn = on;
      for (const b of builds.values()) if (b.plaque) b.plaque.visible = on;
    },
    setAppearance: (a) => bunny.applyAppearance(a),
    pick,
    floorAt,
    setGhost: (gh) => {
      if (!gh) {
        ghostGroup.visible = false;
        return;
      }
      const def = FURNITURE_BY_ID[gh.itemId];
      if (ghostKey !== gh.itemId) {
        if (ghostModel) {
          ghostGroup.remove(ghostModel.group);
          disposeFurniture(ghostModel);
        }
        ghostModel = buildFurniture(gh.itemId);
        ghostModel.group.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.castShadow = false;
            const src = m.material as THREE.MeshStandardMaterial;
            const clone = src.clone();
            clone.transparent = true;
            clone.opacity = 0.72;
            m.material = clone;
            ghostModel!.glowMats.push(clone);
          }
        });
        ghostGroup.add(ghostModel.group);
        ghostKey = gh.itemId;
      }
      const t = placementTransform(def, gh.x, gh.z, gh.rot);
      ghostModel!.group.position.set(t.cx, (gh.y ?? 0) + 0.06, t.cz);
      ghostModel!.group.rotation.y = t.yaw;
      const fp = gh.rot % 2 === 0 ? { w: def.w, d: def.d } : { w: def.d, d: def.w };
      ghostPlate.scale.set(fp.w * 0.96, fp.d * 0.96, 1);
      ghostPlate.position.set(t.cx, (gh.y ?? 0) + 0.04, t.cz);
      (ghostPlate.material as THREE.MeshBasicMaterial).color.set(gh.ok ? 0x5fd07a : 0xe4574a);
      ghostGroup.visible = true;
    },
    setHidden: (uids) => {
      hidden.clear();
      uids.forEach((u) => hidden.add(u));
      const b = builds.get(roomId);
      if (b) for (const ib of b.items.values()) ib.model.group.visible = !hidden.has(ib.placed.uid);
      updateLights();
    },
    setSelected: (uid) => {
      const b = builds.get(roomId);
      const ib = uid ? b?.items.get(uid) : undefined;
      if (!ib) {
        selRing.visible = false;
        return;
      }
      const def = FURNITURE_BY_ID[ib.placed.itemId];
      const fp = ib.placed.rot % 2 === 0 ? { w: def.w, d: def.d } : { w: def.d, d: def.w };
      selRing.scale.set(fp.w, fp.d, 1);
      selRing.position.set(ib.model.group.position.x, ib.model.group.position.y + 0.03, ib.model.group.position.z);
      selRing.visible = true;
    },
    walkTo,
    keyMove: (x, z) => keyDir.set(x, z),
    isLampOn: (uid) => !lampOff.has(uid),
    setLampOn: (uid, on) => {
      if (on) lampOff.delete(uid);
      else lampOff.add(uid);
      updateLights();
    },
    sitOn,
    standUp,
    isSitting: () => !!sitting,
    setBath: (uid) => (bathUid = uid),
    setMusic: (uid) => (musicUid = uid),
    playDig,
    setVisitors,
    visitorAnchors: () =>
      visitors.map((v) => {
        tmpV.copy(v.rig.root.position).add(new THREE.Vector3(0, 1.25 * v.spec.scale, 0));
        const p = api.project(tmpV.x, tmpV.y, tmpV.z);
        return { id: v.spec.id, x: p.x, y: p.y, visible: p.visible && mode === 'walk' };
      }),
    project: (x, y, z) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      const r = renderer.domElement.getBoundingClientRect();
      return { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height, visible: v.z < 1 };
    },
    itemScreenPos: (uid) => {
      const ib = builds.get(roomId)?.items.get(uid);
      if (!ib) return null;
      const p = ib.model.group.position;
      const pr = api.project(p.x, p.y + 0.4, p.z);
      return { x: pr.x, y: pr.y };
    },
    resize,
    dispose: () => {
      cancelAnimationFrame(raf);
      clearVisitors();
      for (const b of builds.values()) b.dispose();
      builds.clear();
      if (ghostModel) disposeFurniture(ghostModel);
      bunny.dispose();
      gridLines?.geometry.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
  void BURROW_ROOMS;
  void RESERVED_CELLS;
  return api;
}
