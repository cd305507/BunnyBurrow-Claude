import * as THREE from 'three';
import { ProceduralMaterialSet } from './materials';
import { HOUSE_DOORS, HouseDoorDef, QUESTS, StaticCollider } from './worldData';

export interface InteriorActivityDef {
  id: string;
  interiorId: string;
  label: string;
  localX: number;
  localZ: number;
  kind:
    | 'customize'
    | 'map'
    | 'nap'
    | 'tea'
    | 'bake_scone'
    | 'sample_pastry'
    | 'water_sprouts'
    | 'smell_flowers'
    | 'explorer_chest'
    | 'grind_flour'
    | 'taste_jam'
    | 'stargaze'
    | 'spin_orrery';
  cooldownSec: number;
}

export const INTERIOR_ACTIVITIES: InteriorActivityDef[] = [
  // Home Burrow
  { id: 'burrow_mirror', interiorId: 'player_burrow', label: 'Wardrobe Mirror (Customize)', localX: -5.6, localZ: -1.6, kind: 'customize', cooldownSec: 0 },
  { id: 'burrow_bed', interiorId: 'player_burrow', label: 'Take a Cozy Nap (+Speed)', localX: 4.1, localZ: -4.4, kind: 'nap', cooldownSec: 18 },
  { id: 'burrow_tea', interiorId: 'player_burrow', label: 'Sip Warm Carrot Tea', localX: 4.2, localZ: 2.5, kind: 'tea', cooldownSec: 12 },
  // Hazel's Bakery
  { id: 'bakery_oven', interiorId: 'hazel_bakery', label: 'Bake a Warm Carrot Scone', localX: -3.6, localZ: -4.6, kind: 'bake_scone', cooldownSec: 22 },
  { id: 'bakery_case', interiorId: 'hazel_bakery', label: 'Sample Sweet Pastry (+Speed)', localX: 2.2, localZ: -1.1, kind: 'sample_pastry', cooldownSec: 16 },
  // Poppy's Garden Cottage
  { id: 'garden_water', interiorId: 'poppy_cottage', label: 'Water Clover Sprouts (+1 Clover)', localX: -1.35, localZ: -6.1, kind: 'water_sprouts', cooldownSec: 32 },
  { id: 'garden_rack', interiorId: 'poppy_cottage', label: 'Smell Garden Blossoms', localX: -4.8, localZ: -5.2, kind: 'smell_flowers', cooldownSec: 12 },
  // Oliver's Den
  { id: 'explorer_map', interiorId: 'oliver_cottage', label: 'Study Valley Map Table', localX: 0.6, localZ: -4.9, kind: 'map', cooldownSec: 0 },
  { id: 'explorer_chest', interiorId: 'oliver_cottage', label: 'Open Trail Supply Chest', localX: -4.6, localZ: -4.8, kind: 'explorer_chest', cooldownSec: 40 },
  // Windmill Millhouse
  { id: 'mill_stone', interiorId: 'millhouse_loft', label: 'Grind Golden Flour (+XP)', localX: -4.4, localZ: -5.0, kind: 'grind_flour', cooldownSec: 18 },
  { id: 'mill_tea', interiorId: 'millhouse_loft', label: 'Taste Cinnamon Jam (+Speed)', localX: -5.0, localZ: 2.2, kind: 'taste_jam', cooldownSec: 16 },
  // Barnaby's Observatory
  { id: 'obs_telescope', interiorId: 'starlight_observatory', label: 'Stargaze Through Telescope', localX: 4.1, localZ: -4.4, kind: 'stargaze', cooldownSec: 10 },
  { id: 'obs_orrery', interiorId: 'starlight_observatory', label: 'Spin the Golden Orrery', localX: -4.5, localZ: -4.8, kind: 'spin_orrery', cooldownSec: 8 },
];

export interface InteriorWorld {
  group: THREE.Group;
  getColliders: (interiorId: string) => StaticCollider[];
  getRoomHalfSize: () => number;
  triggerSpinBoost: (interiorId: string) => void;
  update: (time: number, completedQuests: string[]) => void;
  dispose: () => void;
}

export function buildHouseInteriors(materials: ProceduralMaterialSet): InteriorWorld {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const collidersByHouse = new Map<string, StaticCollider[]>();
  const stationRings: Array<{ questId: string; ring: THREE.Mesh; baseY: number }> = [];
  const activityRings: Array<{ ring: THREE.Mesh; phase: number }> = [];
  const questVisuals: Array<{ questId: string; visual: THREE.Group; animated?: boolean }> = [];
  const spinningProps: Array<{
    interiorId: string;
    mesh: THREE.Object3D;
    speedY?: number;
    speedZ?: number;
    angleY: number;
    angleZ: number;
  }> = [];
  const spinBoostByHouse = new Map<string, number>();
  let lastUpdateTime = 0;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Extra-spacious 17 x 17 interiors with inward FrontSide walls so camera never flickers or gets blocked
  const roomHalf = 8.5;
  const wallHeight = 5.6;

  const floorWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xa8764a, roughness: 0.78, metalness: 0.02 }),
  );
  const rugColors: Record<HouseDoorDef['theme'], { outer: number; inner: number; wall: number; wainscot: number }> = {
    burrow: { outer: 0x4b8f55, inner: 0xd9a84e, wall: 0xf4efe1, wainscot: 0x7d5333 },
    garden: { outer: 0xd98062, inner: 0x82c474, wall: 0xfaf6e8, wainscot: 0x6b8c61 },
    bakery: { outer: 0xc94a4a, inner: 0xf7cf74, wall: 0xfff3e0, wainscot: 0x8c4f32 },
    explorer: { outer: 0x3b769e, inner: 0xc9964f, wall: 0xe6d6bc, wainscot: 0x5c3c24 },
    millhouse: { outer: 0xd47d3b, inner: 0xf2d18a, wall: 0xf7ead4, wainscot: 0x78502e },
    observatory: { outer: 0x4a59b0, inner: 0xf5cc58, wall: 0x2a335c, wainscot: 0x3c2c4d },
  };

  const emberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: 0xff6b1a,
      emissiveIntensity: 1.45,
      roughness: 0.28,
    }),
  );
  const exitGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff0b3,
      emissive: 0xffcc55,
      emissiveIntensity: 0.72,
      roughness: 0.35,
    }),
  );
  const stationRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    }),
  );
  const goldGlossMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd24a,
      emissive: 0xc27b0a,
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.72,
    }),
  );
  const copperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc96e40,
      roughness: 0.32,
      metalness: 0.72,
    }),
  );
  const ironMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x383d45,
      roughness: 0.45,
      metalness: 0.65,
    }),
  );
  const creamMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfff8eb, roughness: 0.75 }));
  const magicEmeraldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x54f288,
      emissive: 0x16a34a,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    }),
  );
  const berryJamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe63975,
      emissive: 0x7a1236,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    }),
  );
  const starlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8c4ff,
      emissive: 0x6366f1,
      emissiveIntensity: 1.05,
      roughness: 0.18,
    }),
  );
  const tartCrustMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe3a857, roughness: 0.65 }));
  const flowerPinkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xff7da8, roughness: 0.5 }));
  const flowerGoldMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffda47, roughness: 0.5 }));
  const flowerBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7ab8ff, roughness: 0.5 }));
  const potMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc96f4b, roughness: 0.78 }));
  const leafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4fb355, roughness: 0.82 }));
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdff6ff,
      transparent: true,
      opacity: 0.42,
      roughness: 0.1,
      clearcoat: 0.9,
    }),
  );

  const bookColors = [0xc94a4a, 0x3b8ec2, 0x4ca368, 0xe8a825, 0x8b6bc4, 0xd97d42].map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.72 })),
  );

  for (const door of HOUSE_DOORS) {
    const theme = rugColors[door.theme];
    const room = new THREE.Group();
    room.position.set(door.interiorCenterX, 0, door.interiorCenterZ);
    const roomColliders: StaticCollider[] = [];

    const addCollider = (lx: number, lz: number, radius: number) => {
      roomColliders.push({
        x: door.interiorCenterX + lx,
        z: door.interiorCenterZ + lz,
        radius,
      });
    };

    const mainLight = new THREE.PointLight(
      door.theme === 'observatory' ? 0xd9e2ff : 0xffe6ba,
      26,
      32,
      1.3,
    );
    mainLight.position.set(0, 4.9, 0);
    room.add(mainLight);

    // Timber Floor + Braided Two-Tone Rug
    const floor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(roomHalf * 2 + 0.6, 0.3, roomHalf * 2 + 0.6)),
      floorWoodMat,
    );
    floor.position.y = -0.15;
    floor.receiveShadow = true;
    room.add(floor);

    const rugOuterMat = trackMat(
      new THREE.MeshStandardMaterial({ color: theme.outer, roughness: 0.94 }),
    );
    const rugInnerMat = trackMat(
      new THREE.MeshStandardMaterial({ color: theme.inner, roughness: 0.92 }),
    );
    const rugOuter = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(3.9, 3.9, 0.04, 36)),
      rugOuterMat,
    );
    rugOuter.position.y = 0.02;
    rugOuter.receiveShadow = true;
    const rugInner = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(2.4, 2.4, 0.045, 32)),
      rugInnerMat,
    );
    rugInner.position.y = 0.025;
    rugInner.receiveShadow = true;
    room.add(rugOuter, rugInner);

    // Themed inward-facing FrontSide walls + timber wainscoting
    const wallMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: theme.wall,
        roughness: 0.88,
        metalness: 0,
        side: THREE.FrontSide,
      }),
    );
    const wainscotMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: theme.wainscot,
        roughness: 0.82,
        side: THREE.FrontSide,
      }),
    );

    const addWall = (w: number, h: number, x: number, z: number, rotY: number) => {
      const panel = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, h)), wallMat);
      panel.position.set(x, h / 2, z);
      panel.rotation.y = rotY;
      panel.receiveShadow = true;
      room.add(panel);

      const trim = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, 1.25)), wainscotMat);
      trim.position.set(
        x + Math.sin(rotY) * 0.015,
        0.625,
        z + Math.cos(rotY) * 0.015,
      );
      trim.rotation.y = rotY;
      room.add(trim);
    };

    addWall(roomHalf * 2, wallHeight, 0, -roomHalf, 0);
    addWall(roomHalf * 2, wallHeight, -roomHalf, 0, Math.PI / 2);
    addWall(roomHalf * 2, wallHeight, roomHalf, 0, -Math.PI / 2);
    addWall(roomHalf * 2, wallHeight, 0, roomHalf, Math.PI);

    // Corner Timber Posts + High Overhead Ceiling Rafters + Chandelier
    const beamGeo = trackGeo(new THREE.BoxGeometry(0.3, wallHeight, 0.3));
    [
      [-roomHalf, -roomHalf],
      [roomHalf, -roomHalf],
      [-roomHalf, roomHalf],
      [roomHalf, roomHalf],
    ].forEach(([bx, bz]) => {
      const beam = new THREE.Mesh(beamGeo, materials.woodTimber);
      beam.position.set(bx, wallHeight / 2, bz);
      room.add(beam);
    });

    [-4.2, 0, 4.2].forEach((rz) => {
      const rafter = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(roomHalf * 2, 0.24, 0.28)),
        materials.woodTimber,
      );
      rafter.position.set(0, wallHeight - 0.14, rz);
      room.add(rafter);
    });

    // Hanging Chandelier high above center
    const chandelier = new THREE.Group();
    chandelier.position.set(0, wallHeight - 0.2, 0);
    const chain = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.65, 8)), ironMat);
    chain.position.y = -0.32;
    const hoop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.75, 0.05, 8, 20)), ironMat);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = -0.68;
    chandelier.add(chain, hoop);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 10, 8)), exitGlowMat);
      bulb.position.set(Math.cos(a) * 0.75, -0.58, Math.sin(a) * 0.75);
      chandelier.add(bulb);
    }
    room.add(chandelier);

    // Framed Glow Windows + Curtains on Left & Right Walls
    const addWindowWithCurtains = (x: number, y: number, z: number, rotY: number) => {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      wg.rotation.y = rotY;
      const frame = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.1, 1.65, 0.14)),
        materials.woodTimber,
      );
      const pane = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(1.78, 1.32)),
        door.theme === 'observatory' ? starlightMat : exitGlowMat,
      );
      pane.position.z = 0.08;
      const crossV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 1.4, 0.06)), materials.woodTimber);
      crossV.position.z = 0.09;
      const crossH = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.85, 0.08, 0.06)), materials.woodTimber);
      crossH.position.z = 0.09;
      const curtainMat = rugOuterMat;
      [-0.95, 0.95].forEach((cx) => {
        const curt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 1.8, 0.1)), curtainMat);
        curt.position.set(cx, 0, 0.11);
        wg.add(curt);
      });
      wg.add(frame, pane, crossV, crossH);
      room.add(wg);
    };

    addWindowWithCurtains(-roomHalf + 0.08, 3.0, -1.0, Math.PI / 2);
    addWindowWithCurtains(roomHalf - 0.08, 3.0, -1.0, -Math.PI / 2);

    // Wall Sconces & Framed Storybook Paintings
    const addWallArt = (x: number, y: number, z: number, rotY: number, artColor: number) => {
      const ag = new THREE.Group();
      ag.position.set(x, y, z);
      ag.rotation.y = rotY;
      const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 1.05, 0.08)), materials.woodTimber);
      const canvas = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(1.16, 0.82)),
        trackMat(new THREE.MeshStandardMaterial({ color: artColor, roughness: 0.75 })),
      );
      canvas.position.z = 0.05;
      ag.add(frame, canvas);
      room.add(ag);
    };

    addWallArt(-4.5, 3.2, -roomHalf + 0.06, 0, 0xf2c98a);
    addWallArt(4.5, 3.2, -roomHalf + 0.06, 0, 0x8bd19b);

    // Exit Door Mat + Glowing Exit Arch at front threshold (+Z = roomHalf)
    const exitMat = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.4, 0.06, 1.2)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xffe066, roughness: 0.78 })),
    );
    exitMat.position.set(0, 0.03, roomHalf - 0.55);
    const doorLeftPost = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.26, 2.7, 0.26)),
      materials.woodTimber,
    );
    doorLeftPost.position.set(-1.2, 1.35, roomHalf - 0.12);
    const doorRightPost = doorLeftPost.clone();
    doorRightPost.position.set(1.2, 1.35, roomHalf - 0.12);
    const doorHeader = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.7, 0.28, 0.28)),
      materials.woodTimber,
    );
    doorHeader.position.set(0, 2.75, roomHalf - 0.12);
    room.add(exitMat, doorLeftPost, doorRightPost, doorHeader);

    // Helper: Cute potted floor plant
    const addCornerPlant = (px: number, pz: number, flowerMat?: THREE.Material) => {
      const p = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.36, 0.26, 0.52, 12)), potMat);
      p.position.set(px, 0.26, pz);
      const foliage = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.42, 2)), leafMat);
      foliage.position.set(px, 0.72, pz);
      room.add(p, foliage);
      if (flowerMat) {
        const fl = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 10, 8)), flowerMat);
        fl.position.set(px + 0.15, 1.0, pz + 0.12);
        room.add(fl);
      }
      addCollider(px, pz, 0.45);
    };

    // Helper: Filled Bookcase
    const addFilledBookcase = (bx: number, bz: number, rotY = 0) => {
      const bg = new THREE.Group();
      bg.position.set(bx, 0, bz);
      bg.rotation.y = rotY;
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 2.8, 0.75)), materials.woodTimber);
      body.position.y = 1.4;
      bg.add(body);
      [0.65, 1.4, 2.15].forEach((sy, sIdx) => {
        const shelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.02, 0.08, 0.68)), materials.woodPlank);
        shelf.position.set(0, sy, 0.06);
        bg.add(shelf);
        for (let b = 0; b < 6; b++) {
          const bk = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.22, 0.42 + ((b + sIdx) % 3) * 0.06, 0.45)),
            bookColors[(b + sIdx * 2) % bookColors.length],
          );
          bk.position.set(-0.75 + b * 0.28, sy + 0.26, 0.12);
          bg.add(bk);
        }
      });
      room.add(bg);
      addCollider(bx, bz, 1.2);
    };

    // Helper: Cozy Table & Teacup
    const addTeaTable = (tx: number, tz: number) => {
      const top = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.75, 0.75, 0.09, 18)), materials.woodPlank);
      top.position.set(tx, 0.72, tz);
      const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.22, 0.7, 12)), materials.woodTimber);
      leg.position.set(tx, 0.35, tz);
      const pot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 12, 10)), copperMat);
      pot.position.set(tx - 0.15, 0.88, tz);
      const cup = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.07, 0.14, 10)), creamMat);
      cup.position.set(tx + 0.22, 0.83, tz + 0.12);
      room.add(top, leg, pot, cup);
      addCollider(tx, tz, 0.8);
    };

    // -------------------------------------------------------------------------
    // Theme-Specific Detailed Interiors + Permanent Quest Showcases
    // -------------------------------------------------------------------------
    if (door.theme === 'burrow') {
      // Stone Fireplace with Mantel, Brass Clock & Firewood Stack
      const hearth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.7, 2.7, 1.2)), materials.stone);
      hearth.position.set(0, 1.35, -roomHalf + 0.65);
      const mantel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.1, 0.2, 1.35)), materials.woodTimber);
      mantel.position.set(0, 2.15, -roomHalf + 0.75);
      const firebox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 1.1, 0.4)), ironMat);
      firebox.position.set(0, 0.58, -roomHalf + 1.12);
      const fire = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.48, 12, 10)), emberMat);
      fire.position.set(0, 0.55, -roomHalf + 1.22);
      const clock = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 16)), goldGlossMat);
      clock.rotation.x = Math.PI / 2;
      clock.position.set(0, 2.48, -roomHalf + 0.85);
      room.add(hearth, mantel, firebox, fire, clock);
      addCollider(0, -roomHalf + 0.75, 1.4);

      // Cozy Quilted Bed + Nightstand Lantern
      const bedFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.52, 3.0)), materials.woodPlank);
      bedFrame.position.set(5.9, 0.26, -5.0);
      const headboard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 1.3, 0.22)), materials.woodTimber);
      headboard.position.set(5.9, 0.8, -6.45);
      const blanket = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.05, 0.28, 2.0)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x4ca368, roughness: 0.9 })),
      );
      blanket.position.set(5.9, 0.56, -4.45);
      const pillow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 0.24, 0.65)), creamMat);
      pillow.position.set(5.9, 0.64, -5.9);
      const nightStand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.85, 0.75, 0.85)), materials.woodTimber);
      nightStand.position.set(4.1, 0.37, -5.9);
      const bedLamp = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 10, 8)), emberMat);
      bedLamp.position.set(4.1, 0.95, -5.9);
      room.add(bedFrame, headboard, blanket, pillow, nightStand, bedLamp);
      addCollider(5.9, -5.0, 1.55);
      addCollider(4.1, -5.9, 0.55);

      // Plush Reading Armchair + Tea Table
      const chairSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.25, 0.55, 1.2)), rugOuterMat);
      chairSeat.position.set(5.6, 0.32, 1.8);
      const chairBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.25, 1.25, 0.35)), rugOuterMat);
      chairBack.position.set(5.6, 0.82, 2.25);
      room.add(chairSeat, chairBack);
      addCollider(5.6, 1.8, 0.85);
      addTeaTable(4.2, 2.5);

      addFilledBookcase(-6.0, -6.8, 0.25);
      addCornerPlant(-6.6, 2.5, flowerGoldMat);
      addCornerPlant(6.6, 5.2, flowerPinkMat);

      // Standing Gilded Wardrobe Mirror on Left Wall (opens Customize Outfit!)
      const mirrorGroup = new THREE.Group();
      mirrorGroup.position.set(-6.9, 0, -1.6);
      mirrorGroup.rotation.y = Math.PI * 0.5;
      const mirrorFrame = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.5, 2.55, 0.16)),
        goldGlossMat,
      );
      mirrorFrame.position.y = 1.45;
      const mirrorGlass = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(1.22, 2.25)),
        trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xdff6ff,
            emissive: 0x9ad8ff,
            emissiveIntensity: 0.22,
            roughness: 0.08,
            metalness: 0.72,
          }),
        ),
      );
      mirrorGlass.position.set(0, 1.45, 0.09);
      const mirrorStand = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.65, 0.2, 0.6)),
        materials.woodTimber,
      );
      mirrorStand.position.y = 0.1;
      mirrorGroup.add(mirrorFrame, mirrorGlass, mirrorStand);
      room.add(mirrorGroup);
      addCollider(-6.9, -1.6, 0.75);

      // Quest showcase: 'burrow_feast'
      const feastGroup = new THREE.Group();
      const feastTable = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.35, 1.35, 0.68, 20)), materials.woodPlank);
      feastTable.position.set(0, 0.34, -4.1);
      const cloth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.38, 1.38, 0.06, 20)), creamMat);
      cloth.position.set(0, 0.7, -4.1);
      const stewPot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.35, 0.4, 14)), goldGlossMat);
      stewPot.position.set(0, 0.92, -4.1);
      const candle1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 8)), emberMat);
      candle1.position.set(-0.62, 0.9, -4.0);
      const candle2 = candle1.clone();
      candle2.position.set(0.62, 0.9, -4.2);
      feastGroup.add(feastTable, cloth, stewPot, candle1, candle2);
      feastGroup.visible = false;
      room.add(feastGroup);
      questVisuals.push({ questId: 'burrow_feast', visual: feastGroup });
    } else if (door.theme === 'garden') {
      // Potting Bench with Soil Bag, Copper Watering Can & Apothecary Jars
      const bench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 1.05, 1.3)), materials.woodPlank);
      bench.position.set(0, 0.52, -roomHalf + 0.85);
      const wateringCan = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.2, 0.24, 0.38, 12)), copperMat);
      wateringCan.position.set(-1.35, 1.24, -roomHalf + 0.85);
      const soilBag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.32, 0.5)), materials.woodTimber);
      soilBag.position.set(1.35, 1.21, -roomHalf + 0.85);
      room.add(bench, wateringCan, soilBag);
      addCollider(0, -roomHalf + 0.85, 1.65);

      // Multi-Tier Plant Rack in Back-Left Corner
      const rack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 2.2, 0.8)), materials.woodTimber);
      rack.position.set(-5.8, 1.1, -6.2);
      room.add(rack);
      addCollider(-5.8, -6.2, 1.2);
      [-6.3, -5.8, -5.3].forEach((px, idx) => {
        const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.18, 0.36, 10)), potMat);
        pot.position.set(px, 2.38, -6.2);
        const bloom = new THREE.Mesh(
          trackGeo(new THREE.IcosahedronGeometry(0.28, 1)),
          idx === 0 ? flowerPinkMat : idx === 1 ? leafMat : flowerGoldMat,
        );
        bloom.position.set(px, 2.7, -6.2);
        room.add(pot, bloom);
      });

      // Floor Potted Flower Collection & Bistro Garden Table
      addCornerPlant(-6.4, 2.0, flowerPinkMat);
      addCornerPlant(6.2, -5.5, flowerBlueMat);
      addCornerPlant(6.4, -3.6, flowerGoldMat);
      addTeaTable(5.2, 2.2);

      // Quest showcase: 'poppy_bouquet'
      const bouquetGroup = new THREE.Group();
      [-0.8, 0, 0.8].forEach((vx, idx) => {
        const vase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.16, 0.42, 12)), potMat);
        vase.position.set(vx, 1.25, -roomHalf + 0.85);
        const bloom = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(0.32, 12, 10)),
          idx === 1 ? magicEmeraldMat : flowerPinkMat,
        );
        bloom.position.set(vx, 1.62, -roomHalf + 0.85);
        bouquetGroup.add(vase, bloom);
      });
      bouquetGroup.visible = false;
      room.add(bouquetGroup);
      questVisuals.push({ questId: 'poppy_bouquet', visual: bouquetGroup });
    } else if (door.theme === 'bakery') {
      // Grand Brick Dome Bakery Oven + Firewood & Copper Hood
      const oven = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(1.5, 1.6, 2.8, 18)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xb55650, roughness: 0.85 })),
      );
      oven.position.set(-5.2, 1.4, -5.8);
      const ovenDome = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(1.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
        copperMat,
      );
      ovenDome.position.set(-5.2, 2.75, -5.8);
      const ovenGlow = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.55, 12, 10)), emberMat);
      ovenGlow.position.set(-5.2, 0.9, -4.45);
      room.add(oven, ovenDome, ovenGlow);
      addCollider(-5.2, -5.8, 1.65);

      // Pastry Display Counter with Glass Showcase & Assorted Pastries
      const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 1.08, 1.35)), materials.woodPlank);
      counter.position.set(2.8, 0.54, -2.8);
      const glassCase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.65, 0.95)), glassMat);
      glassCase.position.set(2.2, 1.42, -2.8);
      const loafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd99b43, roughness: 0.72 }));
      [-0.7, 0.1, 0.9].forEach((lx) => {
        const loaf = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.19, 0.28, 6, 10)), loafMat);
        loaf.rotation.z = Math.PI / 2;
        loaf.position.set(2.2 + lx, 1.24, -2.8);
        room.add(loaf);
      });
      room.add(counter, glassCase);
      addCollider(2.8, -2.8, 1.65);

      // Baker's Pantry Shelf on Back Wall
      const pantry = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 2.6, 0.8)), materials.woodTimber);
      pantry.position.set(0.6, 1.3, -7.7);
      room.add(pantry);
      addCollider(0.6, -7.7, 1.4);
      [-0.6, 0.2, 1.0, 1.6].forEach((fx, idx) => {
        const jar = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.38, 12)),
          idx % 2 === 0 ? creamMat : berryJamMat,
        );
        jar.position.set(fx, 2.8, -7.7);
        room.add(jar);
      });

      // Cozy Café Table & Stools
      addTeaTable(-5.2, 2.4);
      addCornerPlant(6.4, 4.6, flowerGoldMat);

      // Quest showcase: 'hazel_tart'
      const tartGroup = new THREE.Group();
      const platter = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.58, 0.52, 0.08, 18)), goldGlossMat);
      platter.position.set(3.8, 1.12, -2.6);
      const crust = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.46, 0.42, 0.18, 18)), tartCrustMat);
      crust.position.set(3.8, 1.24, -2.6);
      const filling = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 16)), berryJamMat);
      filling.position.set(3.8, 1.34, -2.6);
      tartGroup.add(platter, crust, filling);
      tartGroup.visible = false;
      room.add(tartGroup);
      questVisuals.push({ questId: 'hazel_tart', visual: tartGroup });
    } else if (door.theme === 'explorer') {
      // Cartographer's Desk with Map Scroll, Brass Compass & Lantern
      const desk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 1.02, 1.35)), materials.woodTimber);
      desk.position.set(0.6, 0.51, -6.4);
      const mapScroll = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.04, 0.9)), creamMat);
      mapScroll.position.set(0.8, 1.05, -6.35);
      mapScroll.rotation.y = 0.15;
      const compass = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 14)), goldGlossMat);
      compass.position.set(-0.3, 1.06, -6.2);
      const lantern = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.35, 0.45, 0.35)), emberMat);
      lantern.position.set(1.75, 1.25, -6.3);
      room.add(desk, mapScroll, compass, lantern);
      addCollider(0.6, -6.4, 1.55);

      // Stacked Explorer Crates + Brass-Bound Treasure Chest
      const crate1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 1.3, 1.3)), materials.woodPlank);
      crate1.position.set(5.8, 0.65, -4.8);
      const crate2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.95, 0.95)), materials.woodPlank);
      crate2.position.set(5.7, 1.75, -4.8);
      crate2.rotation.y = 0.42;
      const chest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.85, 0.95)), materials.woodTimber);
      chest.position.set(-5.8, 0.42, -5.8);
      const chestBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.54, 0.14, 0.99)), goldGlossMat);
      chestBand.position.set(-5.8, 0.72, -5.8);
      room.add(crate1, crate2, chest, chestBand);
      addCollider(5.8, -4.8, 1.1);
      addCollider(-5.8, -5.8, 1.0);

      // Bookshelf & Seating Corner
      addFilledBookcase(-6.4, 0.8, Math.PI / 2);
      addTeaTable(4.8, 2.4);

      // Quest showcase: 'oliver_tonic'
      const tonicGroup = new THREE.Group();
      const pot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.45, 16, 12)), ironMat);
      pot.position.set(0.2, 1.28, -6.3);
      const brewGlow = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 14, 10)), magicEmeraldMat);
      brewGlow.position.set(0.2, 1.5, -6.3);
      tonicGroup.add(pot, brewGlow);
      tonicGroup.visible = false;
      room.add(tonicGroup);
      questVisuals.push({ questId: 'oliver_tonic', visual: tonicGroup, animated: true });
    } else if (door.theme === 'millhouse') {
      // Millstone & Grain Hopper on Back-Left + Stacked Flour Sacks + Preserve Pantry
      const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 1.05, 1.35)), materials.woodPlank);
      counter.position.set(0, 0.52, -6.4);
      room.add(counter);
      addCollider(0, -6.4, 1.65);

      const millstone = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.1, 1.1, 0.42, 20)), materials.stone);
      millstone.rotation.z = Math.PI / 2;
      millstone.position.set(-5.8, 1.2, -5.8);
      const hopper = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.9, 0.35, 1.1, 14)), materials.woodTimber);
      hopper.position.set(-5.8, 2.3, -5.8);
      room.add(millstone, hopper);
      addCollider(-5.8, -5.8, 1.2);
      spinningProps.push({ interiorId: door.id, mesh: millstone, speedZ: 0.65, angleY: 0, angleZ: 0 });

      const sackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe3d6bd, roughness: 0.92 }));
      [5.2, 6.2].forEach((sx, idx) => {
        const sack = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.62, 14, 12)), sackMat);
        sack.scale.set(0.95, 1.22, 0.95);
        sack.position.set(sx, 0.72, -5.4 + idx * 0.7);
        room.add(sack);
        addCollider(sx, -5.4 + idx * 0.7, 0.75);
      });

      // Preserve Shelf on Right Wall + Barrels
      addFilledBookcase(6.8, 0.4, -Math.PI / 2);
      addTeaTable(-5.0, 2.2);

      // Quest showcase: 'orchard_jam'
      const jamGroup = new THREE.Group();
      [-0.9, -0.3, 0.3, 0.9].forEach((jx) => {
        const jar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 0.38, 12)), berryJamMat);
        jar.position.set(jx, 1.25, -6.3);
        const lid = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 12)), goldGlossMat);
        lid.position.set(jx, 1.46, -6.3);
        jamGroup.add(jar, lid);
      });
      jamGroup.visible = false;
      room.add(jamGroup);
      questVisuals.push({ questId: 'orchard_jam', visual: jamGroup });
    } else if (door.theme === 'observatory') {
      // Stargazer's Desk + Brass Telescope + Spinning Gold Orrery + Starry Bookcase
      const desk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 1.0, 1.35)), materials.woodTimber);
      desk.position.set(0, 0.5, -6.4);
      const scroll = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 0.04, 0.85)), creamMat);
      scroll.position.set(-0.5, 1.03, -6.3);
      const crystal = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.24, 0)), starlightMat);
      crystal.position.set(0.95, 1.28, -6.3);
      room.add(desk, scroll, crystal);
      addCollider(0, -6.4, 1.55);

      const scopeBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.58, 1.9, 12)), materials.woodTimber);
      scopeBase.position.set(5.2, 0.95, -5.2);
      const scopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 2.35, 16)), goldGlossMat);
      scopeTube.position.set(5.2, 2.25, -5.2);
      scopeTube.rotation.set(0.65, -0.4, 0.35);
      room.add(scopeBase, scopeTube);
      addCollider(5.2, -5.2, 1.05);

      // Spinning Golden Orrery on Stone Pedestal
      const ped = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.55, 1.25, 14)), materials.stone);
      ped.position.set(-5.6, 0.62, -5.6);
      const orreryGroup = new THREE.Group();
      orreryGroup.position.set(-5.6, 1.75, -5.6);
      const sunOrb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 14, 12)), emberMat);
      const orbitRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.62, 0.03, 8, 24)), goldGlossMat);
      orbitRing.rotation.x = 0.55;
      const planet = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.12, 10, 8)), starlightMat);
      planet.position.set(0.62, 0, 0);
      orreryGroup.add(sunOrb, orbitRing, planet);
      room.add(ped, orreryGroup);
      addCollider(-5.6, -5.6, 0.9);
      spinningProps.push({ interiorId: door.id, mesh: orreryGroup, speedY: 0.9, angleY: 0, angleZ: 0 });

      addFilledBookcase(6.6, 1.0, -Math.PI / 2);
      addTeaTable(-5.2, 2.2);

      // Quest showcase: 'ridge_lanterns'
      const starGroup = new THREE.Group();
      const orb = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.42, 1)), starlightMat);
      orb.position.set(0, 1.65, -6.3);
      const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.68, 0.04, 8, 24)), goldGlossMat);
      ring.position.set(0, 1.65, -6.3);
      ring.rotation.x = 0.6;
      starGroup.add(orb, ring);
      starGroup.visible = false;
      room.add(starGroup);
      questVisuals.push({ questId: 'ridge_lanterns', visual: starGroup, animated: true });
    }

    // Highlight active indoor station ring until quest completes
    const indoorQuest = QUESTS.find((q) => q.interiorId === door.id);
    if (indoorQuest && indoorQuest.stationX !== undefined && indoorQuest.stationZ !== undefined) {
      const ring = new THREE.Mesh(
        trackGeo(new THREE.RingGeometry(1.6, 2.0, 28)),
        stationRingMat,
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(
        indoorQuest.stationX - door.interiorCenterX,
        0.06,
        indoorQuest.stationZ - door.interiorCenterZ,
      );
      room.add(ring);
      stationRings.push({ questId: indoorQuest.id, ring, baseY: 0.06 });
    }

    // Subtle soft sparkle rings under each repeatable indoor interactive activity
    const activityRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x8ef2d4,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    const houseActivities = INTERIOR_ACTIVITIES.filter((a) => a.interiorId === door.id);
    houseActivities.forEach((act, aIdx) => {
      const aRing = new THREE.Mesh(
        trackGeo(new THREE.RingGeometry(0.68, 0.88, 22)),
        activityRingMat,
      );
      aRing.rotation.x = -Math.PI / 2;
      aRing.position.set(act.localX, 0.055, act.localZ);
      room.add(aRing);
      activityRings.push({ ring: aRing, phase: aIdx * 1.1 });
    });

    collidersByHouse.set(door.id, roomColliders);
    group.add(room);
  }

  return {
    group,
    getColliders: (interiorId: string) => collidersByHouse.get(interiorId) ?? [],
    getRoomHalfSize: () => roomHalf - 0.65,
    triggerSpinBoost: (interiorId: string) => {
      spinBoostByHouse.set(interiorId, 3.0);
    },
    update: (time: number, completedQuests: string[]) => {
      const dt = lastUpdateTime > 0 ? Math.min(0.05, Math.max(0.001, time - lastUpdateTime)) : 0.016;
      lastUpdateTime = time;
      for (const [hId, rem] of spinBoostByHouse.entries()) {
        if (rem > 0) spinBoostByHouse.set(hId, Math.max(0, rem - dt));
      }
      for (const sp of spinningProps) {
        const boost = 1 + (spinBoostByHouse.get(sp.interiorId) ?? 0) * 2.6;
        if (sp.speedY) {
          sp.angleY += dt * sp.speedY * boost;
          sp.mesh.rotation.y = sp.angleY;
        }
        if (sp.speedZ) {
          sp.angleZ += dt * sp.speedZ * boost;
          sp.mesh.rotation.z = sp.angleZ;
        }
      }
      for (const ar of activityRings) {
        const pulse = 0.96 + Math.sin(time * 3.1 + ar.phase) * 0.08;
        ar.ring.scale.set(pulse, pulse, 1);
      }
      for (const sr of stationRings) {
        const done = completedQuests.includes(sr.questId);
        sr.ring.visible = !done;
        if (!done) {
          const pulse = 1 + Math.sin(time * 4) * 0.07;
          sr.ring.scale.set(pulse, pulse, 1);
          sr.ring.position.y = sr.baseY + Math.sin(time * 3) * 0.015;
        }
      }
      for (const qv of questVisuals) {
        const done = completedQuests.includes(qv.questId);
        qv.visual.visible = done;
        if (done && qv.animated) {
          qv.visual.rotation.y = time * 1.1;
          qv.visual.position.y = Math.sin(time * 2.4) * 0.06;
        }
      }
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
