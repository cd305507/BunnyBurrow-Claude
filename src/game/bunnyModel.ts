import * as THREE from 'three';
import { makeBunnyEarGeometry } from './earShape';
import {
  BunnyActionAnimKind,
  BunnyAppearance,
  EYE_COLORS,
  FUR_PALETTES,
  SCARF_PALETTES,
} from './types';

export interface BunnyRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  nose: THREE.Mesh;
  leftEarPivot: THREE.Group;
  rightEarPivot: THREE.Group;
  tail: THREE.Mesh;
  leftFrontArm: THREE.Group;
  rightFrontArm: THREE.Group;
  leftBackLeg: THREE.Group;
  rightBackLeg: THREE.Group;
  scarfGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  applyAppearance: (appearance: BunnyAppearance) => void;
  triggerActionAnim: (kind: BunnyActionAnimKind) => void;
  triggerLandSquash: (strength: number) => void;
  updateAnimation: (params: {
    time: number;
    dt: number;
    speed: number;
    isSprinting: boolean;
    isGrounded: boolean;
    verticalVelocity: number;
    squeakTimer: number;
  }) => void;
  dispose: () => void;
}

function makeScarfPatternTexture(kind: 'knit_stripe' | 'polka_dot'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  if (kind === 'knit_stripe') {
    const bands = ['#e8685a', '#f7cf54', '#58c97a', '#56b4e8', '#f5ede0'];
    const bandH = canvas.height / bands.length;
    bands.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, i * bandH, canvas.width, bandH + 1);
      // Soft knit stitches
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (let x = 0; x < canvas.width; x += 12) {
        ctx.fillRect(x, i * bandH + 4, 6, 3);
      }
    });
  } else {
    ctx.fillStyle = '#d4487e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff5f8';
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const cx = col * 32 + (row % 2 === 0 ? 10 : 26);
        const cy = row * 32 + 16;
        ctx.beginPath();
        ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.5);
  return tex;
}

function makeWickerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#cfa062';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 16) {
      const off = (y / 8) % 2 === 0 ? 0 : 8;
      ctx.fillStyle = '#b48042';
      ctx.fillRect((x + off) % 64, y, 10, 6);
      ctx.fillStyle = '#e5bd82';
      ctx.fillRect((x + off + 10) % 64, y + 1, 5, 5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function createBunnyRig(
  initialAppearance: BunnyAppearance,
  contactShadowMat: THREE.MeshBasicMaterial,
  furTex?: THREE.Texture,
): BunnyRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Plush animated-film fur materials (soft velvet sheen + micro-fiber grain)
  const furMat = new THREE.MeshPhysicalMaterial({
    color: FUR_PALETTES[initialAppearance.furColor].primary,
    map: furTex ?? null,
    bumpMap: furTex ?? null,
    bumpScale: 1.3,
    roughness: 0.95,
    metalness: 0.0,
    sheen: 1.0,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0xfff4e2),
  });
  // Soft Fresnel rim so the fur reads warm and backlit instead of plastic
  const addFurRim = (mat: THREE.MeshPhysicalMaterial, strength: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        float furRim = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        gl_FragColor.rgb += vec3(1.0, 0.9, 0.72) * pow(furRim, 2.4) * ${strength.toFixed(2)};`,
      );
    };
  };
  addFurRim(furMat, 0.42);

  const bellyMat = new THREE.MeshPhysicalMaterial({
    color: FUR_PALETTES[initialAppearance.furColor].belly,
    map: furTex ?? null,
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.9,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(0xfffaf0),
    bumpMap: furTex ?? null,
    bumpScale: 1.0,
  });
  addFurRim(bellyMat, 0.3);

  const innerEarMat = new THREE.MeshPhysicalMaterial({
    color: FUR_PALETTES[initialAppearance.furColor].innerEar,
    roughness: 0.68,
    metalness: 0.0,
    sheen: 0.65,
    sheenColor: new THREE.Color(0xffdeda),
  });

  const blushMat = new THREE.MeshStandardMaterial({
    color: 0xf49ba4,
    roughness: 0.85,
    metalness: 0.0,
    transparent: true,
    opacity: 0.62,
  });

  const noseMat = new THREE.MeshPhysicalMaterial({
    color: 0xf28794,
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
  });

  const irisMat = new THREE.MeshPhysicalMaterial({
    color: EYE_COLORS[initialAppearance.eyeColor ?? 'espresso'].hex,
    roughness: 0.08,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const eyeHighlightMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });

  const scarfMat = new THREE.MeshPhysicalMaterial({
    color: 0x3d9956,
    roughness: 0.86,
    metalness: 0.0,
    sheen: 0.75,
    sheenColor: new THREE.Color(0xdaf5dd),
  });

  const scarfStripeMat = new THREE.MeshStandardMaterial({
    color: 0xa6e08b,
    roughness: 0.82,
    metalness: 0.0,
  });

  const packCanvasMat = new THREE.MeshStandardMaterial({
    color: 0x7d8858,
    roughness: 0.88,
    metalness: 0.0,
  });

  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x8f5932,
    roughness: 0.62,
    metalness: 0.04,
  });

  const bedrollMat = new THREE.MeshStandardMaterial({
    color: 0xd9cdb3,
    roughness: 0.9,
    metalness: 0.0,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe6be56,
    roughness: 0.26,
    metalness: 0.82,
  });

  const strawMat = new THREE.MeshStandardMaterial({
    color: 0xefd081,
    roughness: 0.86,
  });
  const beretMat = new THREE.MeshStandardMaterial({
    color: 0xcf4a64,
    roughness: 0.84,
  });
  const bandanaMat = new THREE.MeshStandardMaterial({
    color: 0x3c89c9,
    roughness: 0.8,
  });
  const flowerCrownPetalMat1 = new THREE.MeshStandardMaterial({
    color: 0xff9ec2,
    roughness: 0.55,
  });
  const flowerCrownPetalMat2 = new THREE.MeshStandardMaterial({
    color: 0xffe266,
    roughness: 0.5,
  });
  const flowerCrownLeafMat = new THREE.MeshStandardMaterial({
    color: 0x4db85c,
    roughness: 0.75,
  });
  const acornCapMat = new THREE.MeshStandardMaterial({
    color: 0x7e4e2a,
    roughness: 0.88,
  });
  const acornBodyMat = new THREE.MeshStandardMaterial({
    color: 0xb98249,
    roughness: 0.78,
  });

  // New Costume Materials & Procedural Textures
  const knitStripeTex = makeScarfPatternTexture('knit_stripe');
  const polkaDotTex = makeScarfPatternTexture('polka_dot');
  const wickerTex = makeWickerTexture();

  const wizardFabricMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b3582,
    roughness: 0.72,
    sheen: 0.85,
    sheenColor: new THREE.Color(0x9b92f5),
  });
  const wizardGoldMat = new THREE.MeshStandardMaterial({
    color: 0xfad24b,
    emissive: 0xc98a12,
    emissiveIntensity: 0.25,
    roughness: 0.3,
    metalness: 0.65,
  });
  const mushHatRedMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc444c,
    roughness: 0.42,
    clearcoat: 0.35,
  });
  const mushHatGillMat = new THREE.MeshStandardMaterial({
    color: 0xf7ecd7,
    roughness: 0.84,
  });
  const bowRibbonMat = new THREE.MeshPhysicalMaterial({
    color: 0xeb5b85,
    roughness: 0.45,
    sheen: 0.7,
    sheenColor: new THREE.Color(0xffcadb),
  });
  const earmuffFluffMat = new THREE.MeshPhysicalMaterial({
    color: 0xfff7fa,
    roughness: 0.9,
    sheen: 1.0,
    sheenColor: new THREE.Color(0xe6f2ff),
  });
  const earmuffBandMat = new THREE.MeshStandardMaterial({
    color: 0x89a8f0,
    roughness: 0.55,
  });
  const wickerMat = new THREE.MeshStandardMaterial({
    map: wickerTex,
    roughness: 0.82,
  });
  const ginghamMat = new THREE.MeshStandardMaterial({
    color: 0xe6535c,
    roughness: 0.78,
  });
  const leafPackMat = new THREE.MeshPhysicalMaterial({
    color: 0x3da854,
    roughness: 0.55,
    clearcoat: 0.25,
  });
  const leafPackLightMat = new THREE.MeshStandardMaterial({
    color: 0x74d168,
    roughness: 0.6,
  });
  const glassLensClearMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff5ff,
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: 0.42,
    clearcoat: 1.0,
  });
  const starShadeLensMat = new THREE.MeshPhysicalMaterial({
    color: 0x452d80,
    roughness: 0.1,
    metalness: 0.25,
    clearcoat: 1.0,
  });
  const heartLensMat = new THREE.MeshPhysicalMaterial({
    color: 0xff70a6,
    roughness: 0.14,
    metalness: 0.1,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1.0,
  });

  // Ground contact shadow (pinned to root at y=0.02)
  const shadowGeo = new THREE.PlaneGeometry(1.22, 1.22);
  const contactShadow = new THREE.Mesh(shadowGeo, contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  // 1. Primary Silhouette: Smooth Plump Torso
  const torsoGeo = new THREE.SphereGeometry(0.365, 28, 22);
  torsoGeo.scale(1.04, 1.06, 1.02);
  const torso = new THREE.Mesh(torsoGeo, furMat);
  torso.position.set(0, 0.52, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // 2. Plush Belly Fluff Patch
  const bellyGeo = new THREE.SphereGeometry(0.275, 22, 18);
  bellyGeo.scale(0.86, 1.05, 0.66);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.position.set(0, 0.48, 0.225);
  bodyPivot.add(belly);

  // 3. Customizable Explorer / Toadstool / Honeybee Backpack + Hip Satchel
  const packGroup = new THREE.Group();
  packGroup.position.set(0, 0.56, -0.29);
  packGroup.rotation.x = 0.12;

  const packBody = new THREE.Mesh(
    new THREE.SphereGeometry(0.21, 18, 14),
    packCanvasMat,
  );
  packBody.scale.set(1.05, 1.12, 0.72);
  packBody.castShadow = true;
  packGroup.add(packBody);

  const packFlap = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    leatherMat,
  );
  packFlap.scale.set(1.05, 0.85, 0.76);
  packFlap.position.set(0, 0.07, -0.02);
  packGroup.add(packFlap);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.03), brassMat);
  buckle.position.set(0, 0.01, -0.155);
  packGroup.add(buckle);

  const bedroll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.072, 0.36, 14),
    bedrollMat,
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.22, 0.01);
  bedroll.castShadow = true;
  packGroup.add(bedroll);

  const packSpotGeo = new THREE.SphereGeometry(0.04, 10, 8);
  const packSpotsGroup = new THREE.Group();
  [
    [-0.08, 0.12, -0.13],
    [0.09, 0.09, -0.14],
    [0.0, 0.18, -0.09],
  ].forEach(([sx, sy, sz]) => {
    const sp = new THREE.Mesh(packSpotGeo, eyeHighlightMat);
    sp.position.set(sx, sy, sz);
    packSpotsGroup.add(sp);
  });
  packGroup.add(packSpotsGroup);

  [-0.1, 0.1].forEach((sx) => {
    const strap = new THREE.Mesh(
      new THREE.TorusGeometry(0.076, 0.012, 6, 14),
      leatherMat,
    );
    strap.rotation.y = Math.PI / 2;
    strap.position.set(sx, 0.22, 0.01);
    packGroup.add(strap);
  });
  bodyPivot.add(packGroup);

  // Hip leather satchel pouch
  const satchelGroup = new THREE.Group();
  const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.1), leatherMat);
  satchel.position.set(-0.29, 0.42, 0.08);
  satchel.rotation.set(0.08, -0.35, 0.18);
  satchel.castShadow = true;
  const satchelClasp = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), brassMat);
  satchelClasp.position.set(-0.34, 0.42, 0.11);
  satchelGroup.add(satchel, satchelClasp);
  bodyPivot.add(satchelGroup);

  // 3b. Woven Picnic Basket Pack
  const picnicBasketGroup = new THREE.Group();
  picnicBasketGroup.position.set(0, 0.54, -0.31);
  picnicBasketGroup.rotation.x = 0.12;
  const basketBase = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.28), wickerMat);
  basketBase.castShadow = true;
  const basketLid = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.31), wickerMat);
  basketLid.position.set(0, 0.16, 0);
  const basketCloth = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.295), ginghamMat);
  basketCloth.position.set(0, 0.13, 0);
  const basketHandle = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.022, 8, 18, Math.PI),
    leatherMat,
  );
  basketHandle.position.set(0, 0.17, 0);
  picnicBasketGroup.add(basketBase, basketLid, basketCloth, basketHandle);
  bodyPivot.add(picnicBasketGroup);

  // 3c. Clover Leaf Backpack
  const leafPackGroup = new THREE.Group();
  leafPackGroup.position.set(0, 0.56, -0.29);
  leafPackGroup.rotation.x = 0.1;
  const leafGeo = new THREE.SphereGeometry(0.18, 16, 12);
  leafGeo.scale(1.05, 1.35, 0.38);
  const centerLeaf = new THREE.Mesh(leafGeo, leafPackMat);
  centerLeaf.position.set(0, 0.04, -0.04);
  centerLeaf.castShadow = true;
  const leftLeaf = new THREE.Mesh(leafGeo, leafPackLightMat);
  leftLeaf.scale.setScalar(0.8);
  leftLeaf.position.set(-0.14, -0.03, -0.02);
  leftLeaf.rotation.z = 0.48;
  const rightLeaf = new THREE.Mesh(leafGeo, leafPackLightMat);
  rightLeaf.scale.setScalar(0.8);
  rightLeaf.position.set(0.14, -0.03, -0.02);
  rightLeaf.rotation.z = -0.48;
  const leafStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.22, 8), leafPackMat);
  leafStem.position.set(0, 0.24, -0.03);
  leafStem.rotation.z = 0.2;
  const dewDrop = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), glassLensClearMat);
  dewDrop.position.set(0.06, 0.08, -0.11);
  leafPackGroup.add(centerLeaf, leftLeaf, rightLeaf, leafStem, dewDrop);
  bodyPivot.add(leafPackGroup);

  // 4. Cozy Knit Scarf Accessory
  const scarfGroup = new THREE.Group();
  scarfGroup.position.set(0, 0.82, 0.02);
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.068, 14, 28), scarfMat);
  scarfRing.rotation.x = Math.PI / 2 + 0.1;
  scarfRing.castShadow = true;
  scarfGroup.add(scarfRing);

  const scarfWrap = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.032, 10, 24), scarfStripeMat);
  scarfWrap.rotation.x = Math.PI / 2 + 0.14;
  scarfWrap.position.y = -0.02;
  scarfGroup.add(scarfWrap);

  const scarfTail1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.22, 8, 10), scarfMat);
  scarfTail1.scale.set(1.05, 1.0, 0.55);
  scarfTail1.position.set(0.14, -0.14, 0.19);
  scarfTail1.rotation.set(-0.25, 0, -0.22);
  scarfTail1.castShadow = true;
  scarfGroup.add(scarfTail1);

  const scarfAccent = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.045, 0.06), scarfStripeMat);
  scarfAccent.position.set(0.17, -0.23, 0.21);
  scarfAccent.rotation.set(-0.25, 0, -0.22);
  scarfGroup.add(scarfAccent);
  bodyPivot.add(scarfGroup);

  // 5. Head Group (High-Res Smooth Silhouette + Warm Blush)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.02, 0.07);
  headGroup.scale.setScalar(1.14);
  bodyPivot.add(headGroup);

  const headGeo = new THREE.SphereGeometry(0.32, 40, 30);
  headGeo.scale(1.07, 0.96, 1.02);
  const headMesh = new THREE.Mesh(headGeo, furMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Plump cheeks + soft rosy blush
  const cheekGeo = new THREE.SphereGeometry(0.085, 18, 14);
  cheekGeo.scale(1.08, 0.82, 0.72);
  const blushGeo = new THREE.SphereGeometry(0.082, 14, 12);
  blushGeo.scale(1.15, 0.72, 0.45);
  [-1, 1].forEach((side) => {
    const cheek = new THREE.Mesh(cheekGeo, bellyMat);
    cheek.position.set(side * 0.062, -0.105, 0.282);
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.position.set(side * 0.205, -0.075, 0.25);
    blush.rotation.y = side * 0.62;
    headGroup.add(cheek, blush);
  });

  // Soft Muzzle & Twitching Pink Nose
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14), bellyMat);
  snout.scale.set(1.15, 0.84, 0.9);
  snout.position.set(0, -0.055, 0.275);
  snout.visible = false; // retired: the soft whisker pads read cuter
  headGroup.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), noseMat);
  nose.scale.set(1.35, 0.85, 0.8);
  nose.position.set(0, -0.058, 0.318);
  headGroup.add(nose);

  // Large Expressive Animated-Film Eyes + Dual Catchlights
  const eyeGeo = new THREE.SphereGeometry(0.078, 28, 20);
  const mainGlintGeo = new THREE.SphereGeometry(0.023, 12, 10);
  const subGlintGeo = new THREE.SphereGeometry(0.011, 10, 8);
  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(eyeGeo, irisMat);
    eye.scale.set(0.92, 1.12, 0.62);
    eye.position.set(side * 0.14, 0.02, 0.262);
    eye.rotation.y = side * 0.4;
    const mainGlint = new THREE.Mesh(mainGlintGeo, eyeHighlightMat);
    mainGlint.position.set(side * 0.14 + 0.012 - side * 0.01, 0.052, 0.31);
    const subGlint = new THREE.Mesh(subGlintGeo, eyeHighlightMat);
    subGlint.position.set(side * 0.14 - 0.014 + side * 0.016, -0.014, 0.312);
    headGroup.add(eye, mainGlint, subGlint);
  });

  // 5b. Bunny Hats & Headwear Accessories
  const hatStrawGroup = new THREE.Group();
  const strawBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.04, 24), strawMat);
  strawBrim.position.set(0, 0.27, 0);
  const strawCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.16, 20), strawMat);
  strawCrown.position.set(0, 0.36, 0);
  const strawRibbon = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.045, 20), beretMat);
  strawRibbon.position.set(0, 0.3, 0);
  hatStrawGroup.add(strawBrim, strawCrown, strawRibbon);
  hatStrawGroup.rotation.x = -0.1;
  headGroup.add(hatStrawGroup);

  const hatBeretGroup = new THREE.Group();
  const beretMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), beretMat);
  beretMesh.scale.set(1.15, 0.46, 1.12);
  beretMesh.position.set(0.05, 0.31, -0.02);
  beretMesh.rotation.z = -0.24;
  const beretStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.07, 8), beretMat);
  beretStem.position.set(0.08, 0.42, -0.02);
  hatBeretGroup.add(beretMesh, beretStem);
  headGroup.add(hatBeretGroup);

  const hatFlowerCrown = new THREE.Group();
  const crownVine = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.028, 8, 24), flowerCrownLeafMat);
  crownVine.rotation.x = Math.PI / 2 + 0.08;
  crownVine.position.set(0, 0.245, 0.02);
  hatFlowerCrown.add(crownVine);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const fl = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 10, 8),
      i % 2 === 0 ? flowerCrownPetalMat1 : flowerCrownPetalMat2,
    );
    fl.scale.set(1.1, 0.72, 1.1);
    fl.position.set(Math.cos(a) * 0.25, 0.26 - Math.sin(a) * 0.01, Math.sin(a) * 0.24 + 0.02);
    hatFlowerCrown.add(fl);
  }
  headGroup.add(hatFlowerCrown);

  const hatBandana = new THREE.Group();
  // Cute polka-dot kerchief cap: soft cloth over the crown, rolled hem above the eyes,
  // big knot at the back with two flowing tails (ears poke through the cloth)
  const kerchiefTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, 256, 128);
    x.fillStyle = '#fdf6ec';
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 12; col++) {
        x.beginPath();
        x.arc(col * 22 + (row % 2) * 11 + 6, row * 22 + 10, 4.2, 0, Math.PI * 2);
        x.fill();
      }
    }
    // dots read as white because the cloth colour multiplies the white base
    x.globalCompositeOperation = 'source-over';
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 1);
    return t;
  })();
  const kerchiefDots = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#000000';
    x.fillRect(0, 0, 256, 128);
    x.fillStyle = '#ffffff';
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 12; col++) {
        x.beginPath();
        x.arc(col * 22 + (row % 2) * 11 + 6, row * 22 + 10, 4.4, 0, Math.PI * 2);
        x.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 1);
    return t;
  })();
  bandanaMat.map = kerchiefTex;
  bandanaMat.roughness = 0.92;
  bandanaMat.onBeforeCompile = (shader) => {
    shader.uniforms.uDots = { value: kerchiefDots };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDots;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n#ifdef USE_MAP\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.96, 0.92), texture2D(uDots, vMapUv).r * 0.9);\n#endif',
      );
  };
  const capDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.345, 48, 26, 0, Math.PI * 2, 0, Math.PI * 0.62),
    bandanaMat,
  );
  capDome.scale.set(1.1, 0.98, 1.07);
  capDome.rotation.x = -0.75; // hood tilt: front hem just above the eyes, back drapes to the nape
  capDome.position.set(0, 0.01, -0.01);
  capDome.castShadow = true;
  const hemR = 0.345 * Math.sin(Math.PI * 0.62);
  const hemY = 0.345 * Math.cos(Math.PI * 0.62);
  const capHem = new THREE.Mesh(new THREE.TorusGeometry(hemR, 0.032, 10, 44), bandanaMat);
  capHem.rotation.x = Math.PI / 2;
  capHem.position.y = hemY * 0.98;
  capHem.scale.set(1.1, 1.07, 1);
  const hemPivot = new THREE.Group();
  hemPivot.rotation.x = -0.75;
  hemPivot.position.set(0, 0.01, -0.01);
  hemPivot.add(capHem);
  const bandRing = capDome; // kept name for the rest of the rig
  const bandKnot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), bandanaMat);
  bandKnot.scale.set(1.25, 0.9, 0.85);
  bandKnot.position.set(0, -0.2, -0.33);
  const tailGeo = new THREE.CapsuleGeometry(0.05, 0.2, 6, 12);
  tailGeo.scale(1.25, 1, 0.42);
  [-1, 1].forEach((side) => {
    const tail = new THREE.Mesh(tailGeo, bandanaMat);
    tail.position.set(side * 0.09, -0.32, -0.33);
    tail.rotation.set(0.25, 0, side * 0.5);
    tail.castShadow = true;
    hatBandana.add(tail);
  });
  hatBandana.add(bandRing, hemPivot, bandKnot);
  headGroup.add(hatBandana);

  const hatAcornCap = new THREE.Group();
  const acornDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    acornCapMat,
  );
  acornDome.position.set(0, 0.2, 0);
  const acornRim = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.04, 10, 24), acornBodyMat);
  acornRim.rotation.x = Math.PI / 2;
  acornRim.position.set(0, 0.21, 0);
  const acornStem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.1, 8), acornCapMat);
  acornStem.position.set(0.01, 0.48, -0.02);
  acornStem.rotation.z = -0.2;
  const acornLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), flowerCrownLeafMat);
  acornLeaf.scale.set(1.35, 0.28, 0.75);
  acornLeaf.position.set(0.09, 0.44, 0.02);
  acornLeaf.rotation.set(0.15, 0.2, -0.35);
  hatAcornCap.add(acornDome, acornRim, acornStem, acornLeaf);
  hatAcornCap.rotation.x = -0.12;
  headGroup.add(hatAcornCap);

  // Starlight Wizard Hat
  const hatWizardGroup = new THREE.Group();
  const wizBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.43, 0.038, 24), wizardFabricMat);
  wizBrim.position.set(0, 0.27, 0);
  const wizCone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.56, 20), wizardFabricMat);
  wizCone.position.set(0, 0.55, -0.03);
  wizCone.rotation.x = -0.16;
  const wizBand = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.028, 10, 24), wizardGoldMat);
  wizBand.rotation.x = Math.PI / 2;
  wizBand.position.set(0, 0.305, 0);
  const wizStarGeo = new THREE.OctahedronGeometry(0.042, 0);
  [
    [0.0, 0.45, 0.17],
    [-0.14, 0.38, 0.12],
    [0.14, 0.52, 0.08],
  ].forEach(([sx, sy, sz]) => {
    const star = new THREE.Mesh(wizStarGeo, wizardGoldMat);
    star.position.set(sx, sy, sz);
    hatWizardGroup.add(star);
  });
  hatWizardGroup.add(wizBrim, wizCone, wizBand);
  hatWizardGroup.rotation.x = -0.08;
  headGroup.add(hatWizardGroup);

  // Spotted Toadstool Hat
  const hatMushroomGroup = new THREE.Group();
  const mushDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.54),
    mushHatRedMat,
  );
  mushDome.scale.set(1.06, 0.78, 1.06);
  mushDome.position.set(0, 0.23, 0);
  const mushUnder = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.06, 20), mushHatGillMat);
  mushUnder.position.set(0, 0.24, 0);
  const mushSpotGeo = new THREE.SphereGeometry(0.055, 10, 8);
  [
    [0.18, 0.43, 0.16],
    [-0.2, 0.4, 0.14],
    [0.02, 0.51, 0.04],
    [-0.12, 0.44, -0.18],
    [0.16, 0.42, -0.15],
  ].forEach(([sx, sy, sz]) => {
    const sp = new THREE.Mesh(mushSpotGeo, eyeHighlightMat);
    sp.scale.set(1, 0.6, 1);
    sp.position.set(sx, sy, sz);
    hatMushroomGroup.add(sp);
  });
  hatMushroomGroup.add(mushDome, mushUnder);
  hatMushroomGroup.rotation.x = -0.08;
  headGroup.add(hatMushroomGroup);

  // 5c. Ear Accessories (Ribbon Bows, Meadow Daisy, Cozy Earmuffs)
  const earBowsGroup = new THREE.Group();
  [-1, 1].forEach((side) => {
    const bow = new THREE.Group();
    bow.position.set(side * 0.175, 0.31, 0.03);
    bow.rotation.set(0.05, side * 0.2, -side * 0.25);
    const loopL = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), bowRibbonMat);
    loopL.scale.set(1.25, 0.85, 0.55);
    loopL.position.set(-0.052, 0, 0);
    const loopR = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), bowRibbonMat);
    loopR.scale.set(1.25, 0.85, 0.55);
    loopR.position.set(0.052, 0, 0);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), bowRibbonMat);
    bow.add(loopL, loopR, knot);
    earBowsGroup.add(bow);
  });
  headGroup.add(earBowsGroup);

  const earDaisyGroup = new THREE.Group();
  earDaisyGroup.position.set(0.21, 0.26, 0.08);
  earDaisyGroup.rotation.set(0.15, 0.4, -0.25);
  const dCenter = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), flowerCrownPetalMat2);
  dCenter.scale.set(1, 1, 0.6);
  earDaisyGroup.add(dCenter);
  const dPetalGeo = new THREE.SphereGeometry(0.038, 10, 8);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const pet = new THREE.Mesh(dPetalGeo, eyeHighlightMat);
    pet.scale.set(1.35, 0.65, 0.45);
    pet.position.set(Math.cos(a) * 0.068, Math.sin(a) * 0.068, -0.005);
    pet.rotation.z = a;
    earDaisyGroup.add(pet);
  }
  const dLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), flowerCrownLeafMat);
  dLeaf.scale.set(1.5, 0.55, 0.35);
  dLeaf.position.set(-0.05, -0.06, -0.015);
  dLeaf.rotation.z = 0.6;
  earDaisyGroup.add(dLeaf);
  headGroup.add(earDaisyGroup);

  const earmuffsGroup = new THREE.Group();
  const muffBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.335, 0.024, 10, 26, Math.PI),
    earmuffBandMat,
  );
  muffBand.position.set(0, 0.05, -0.01);
  earmuffsGroup.add(muffBand);
  [-1, 1].forEach((side) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), earmuffFluffMat);
    puff.scale.set(0.75, 1.05, 1.05);
    puff.position.set(side * 0.34, 0.06, -0.01);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), earmuffBandMat);
    cap.scale.set(0.55, 0.85, 0.85);
    cap.position.set(side * 0.385, 0.06, -0.01);
    earmuffsGroup.add(puff, cap);
  });
  headGroup.add(earmuffsGroup);

  // 5d. Glasses (Cozy Round Specs, Starlight Sunglasses, Blossom Heart Specs)
  const glassesRoundGroup = new THREE.Group();
  glassesRoundGroup.position.set(0, 0.022, 0.315);
  [-1, 1].forEach((side) => {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.014, 10, 22), brassMat);
    rim.position.set(side * 0.145, 0, 0);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.084, 18), glassLensClearMat);
    lens.position.set(side * 0.145, 0, 0.002);
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.24), brassMat);
    temple.position.set(side * 0.235, 0.01, -0.11);
    glassesRoundGroup.add(rim, lens, temple);
  });
  const roundBridge = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 0.015), brassMat);
  roundBridge.position.set(0, 0.012, 0.005);
  glassesRoundGroup.add(roundBridge);
  headGroup.add(glassesRoundGroup);

  const glassesStarGroup = new THREE.Group();
  glassesStarGroup.position.set(0, 0.025, 0.32);
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.115 : 0.055;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  starShape.closePath();
  const starFrameGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.018, bevelEnabled: false });
  const starLensGeo = new THREE.ShapeGeometry(starShape);
  [-1, 1].forEach((side) => {
    const frame = new THREE.Mesh(starFrameGeo, wizardGoldMat);
    frame.position.set(side * 0.145, 0, -0.006);
    const lens = new THREE.Mesh(starLensGeo, starShadeLensMat);
    lens.scale.setScalar(0.8);
    lens.position.set(side * 0.145, 0, 0.014);
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.24), wizardGoldMat);
    temple.position.set(side * 0.24, 0.01, -0.11);
    glassesStarGroup.add(frame, lens, temple);
  });
  const starBridge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.018, 0.018), wizardGoldMat);
  starBridge.position.set(0, 0.015, 0.004);
  glassesStarGroup.add(starBridge);
  headGroup.add(glassesStarGroup);

  const glassesHeartGroup = new THREE.Group();
  glassesHeartGroup.position.set(0, 0.022, 0.32);
  const heartShape = new THREE.Shape();
  heartShape.moveTo(0, -0.085);
  heartShape.bezierCurveTo(0.095, -0.02, 0.115, 0.075, 0.05, 0.092);
  heartShape.bezierCurveTo(0.018, 0.1, 0, 0.072, 0, 0.052);
  heartShape.bezierCurveTo(0, 0.072, -0.018, 0.1, -0.05, 0.092);
  heartShape.bezierCurveTo(-0.115, 0.075, -0.095, -0.02, 0, -0.085);
  const heartFrameGeo = new THREE.ExtrudeGeometry(heartShape, { depth: 0.016, bevelEnabled: false });
  const heartLensGeo = new THREE.ShapeGeometry(heartShape);
  [-1, 1].forEach((side) => {
    const frame = new THREE.Mesh(heartFrameGeo, bowRibbonMat);
    frame.position.set(side * 0.145, 0, -0.006);
    const lens = new THREE.Mesh(heartLensGeo, heartLensMat);
    lens.scale.setScalar(0.82);
    lens.position.set(side * 0.145, 0, 0.013);
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, 0.24), bowRibbonMat);
    temple.position.set(side * 0.24, 0.02, -0.11);
    glassesHeartGroup.add(frame, lens, temple);
  });
  const heartBridge = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.016), bowRibbonMat);
  heartBridge.position.set(0, 0.022, 0.004);
  glassesHeartGroup.add(heartBridge);
  headGroup.add(glassesHeartGroup);

  // 6. Dual Articulated Smooth Ears
  const buildEar = () => {
    const earPivot = new THREE.Group();
    // Real leaf-shaped rabbit ear with a soft pink cupped inner
    const outerGeo = makeBunnyEarGeometry(0.58, 0.125, 0.46);
    const outer = new THREE.Mesh(outerGeo, furMat);
    outer.position.y = -0.05;
    outer.castShadow = true;

    const innerGeo = makeBunnyEarGeometry(0.44, 0.072, 0.22, 18);
    const inner = new THREE.Mesh(innerGeo, innerEarMat);
    inner.position.set(0, 0.02, 0.022);

    earPivot.add(outer, inner);
    return earPivot;
  };

  const leftEarPivot = buildEar();
  leftEarPivot.position.set(-0.135, 0.245, -0.02);
  const rightEarPivot = buildEar();
  rightEarPivot.position.set(0.135, 0.245, -0.02);
  headGroup.add(leftEarPivot, rightEarPivot);

  // 7. Fluffy Cotton Tail
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 16), bellyMat);
  tail.position.set(0, 0.36, -0.38);
  tail.castShadow = true;
  bodyPivot.add(tail);

  // 8. Front Arms / Paws
  const buildArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.245, 0.66, 0.17);
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.2, 8, 14), furMat);
    limb.position.set(0, -0.11, 0.05);
    limb.rotation.x = -0.35;
    limb.castShadow = true;
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.078, 14, 12), bellyMat);
    paw.position.set(0, -0.22, 0.1);
    arm.add(limb, paw);
    return arm;
  };
  const leftFrontArm = buildArm(-1);
  const rightFrontArm = buildArm(1);
  bodyPivot.add(leftFrontArm, rightFrontArm);

  // 9. Articulated Hind Legs & Big Hopper Feet
  const buildHindLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.21, 0.26, -0.04);

    const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 14), furMat);
    thigh.scale.set(0.86, 1.15, 1.15);
    thigh.position.set(0, 0.03, -0.02);
    thigh.castShadow = true;

    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.23, 10, 14), bellyMat);
    foot.rotation.x = Math.PI / 2;
    foot.scale.set(1.06, 1.0, 0.72);
    foot.position.set(0, -0.18, 0.1);
    foot.castShadow = true;

    leg.add(thigh, foot);
    return leg;
  };
  const leftBackLeg = buildHindLeg(-1);
  const rightBackLeg = buildHindLeg(1);
  bodyPivot.add(leftBackLeg, rightBackLeg);

  let currentAppearance = { ...initialAppearance };

  const applyAppearance = (appearance: BunnyAppearance) => {
    currentAppearance = { ...appearance };
    const fur = FUR_PALETTES[appearance.furColor] ?? FUR_PALETTES.cream;
    furMat.color.set(fur.primary);
    bellyMat.color.set(fur.belly);
    innerEarMat.color.set(fur.innerEar);

    const eyePal = EYE_COLORS[appearance.eyeColor ?? 'espresso'] ?? EYE_COLORS.espresso;
    irisMat.color.set(eyePal.hex);

    if (appearance.scarfColor === 'none') {
      scarfGroup.visible = false;
    } else {
      scarfGroup.visible = true;
      const scarf = SCARF_PALETTES[appearance.scarfColor] ?? SCARF_PALETTES.clover;
      if (appearance.scarfColor === 'knit_stripe') {
        scarfMat.color.set('#ffffff');
        scarfMat.map = knitStripeTex;
        scarfMat.needsUpdate = true;
        scarfStripeMat.color.set(scarf.stripe);
      } else if (appearance.scarfColor === 'polka_dot') {
        scarfMat.color.set('#ffffff');
        scarfMat.map = polkaDotTex;
        scarfMat.needsUpdate = true;
        scarfStripeMat.color.set(scarf.stripe);
      } else {
        if (scarfMat.map !== null) {
          scarfMat.map = null;
          scarfMat.needsUpdate = true;
        }
        scarfMat.color.set(scarf.hex);
        scarfStripeMat.color.set(scarf.stripe);
      }
    }

    const hat = appearance.hatStyle ?? 'none';
    hatStrawGroup.visible = hat === 'straw';
    hatBeretGroup.visible = hat === 'beret';
    hatFlowerCrown.visible = hat === 'flower_crown';
    hatBandana.visible = hat === 'bandana';
    hatAcornCap.visible = hat === 'acorn_cap';
    hatWizardGroup.visible = hat === 'wizard';
    hatMushroomGroup.visible = hat === 'mushroom_cap';

    const earAcc = appearance.earAccessory ?? 'none';
    earBowsGroup.visible = earAcc === 'ribbon_bows';
    earDaisyGroup.visible = earAcc === 'ear_daisy';
    earmuffsGroup.visible = earAcc === 'earmuffs';

    const glasses = appearance.glasses ?? 'none';
    glassesRoundGroup.visible = glasses === 'round_specs';
    glassesStarGroup.visible = glasses === 'star_shades';
    glassesHeartGroup.visible = glasses === 'heart_glasses';

    const pack = appearance.packStyle ?? 'explorer';
    picnicBasketGroup.visible = pack === 'picnic_basket';
    leafPackGroup.visible = pack === 'leaf_backpack';
    if (pack === 'none' || pack === 'picnic_basket' || pack === 'leaf_backpack') {
      packGroup.visible = false;
      satchelGroup.visible = false;
    } else {
      packGroup.visible = true;
      satchelGroup.visible = true;
      if (pack === 'mushroom') {
        packCanvasMat.color.set(0xd94b54);
        packFlap.visible = false;
        bedroll.visible = false;
        packSpotsGroup.visible = true;
      } else if (pack === 'honey') {
        packCanvasMat.color.set(0xe8a825);
        packFlap.visible = true;
        bedroll.visible = false;
        packSpotsGroup.visible = false;
      } else {
        packCanvasMat.color.set(0x7d8858);
        packFlap.visible = true;
        bedroll.visible = true;
        packSpotsGroup.visible = false;
      }
    }
  };

  applyAppearance(initialAppearance);

  let hopPhase = 0;
  let actionTimer = 0;
  const actionDuration = 1.45;
  let activeActionKind: BunnyActionAnimKind = 'bake';
  let landSquash = 0;

  const triggerActionAnim = (kind: BunnyActionAnimKind) => {
    activeActionKind = kind;
    actionTimer = actionDuration;
  };

  const triggerLandSquash = (strength: number) => {
    landSquash = Math.max(landSquash, THREE.MathUtils.clamp(strength, 0.12, 0.42));
  };

  const updateAnimation: BunnyRig['updateAnimation'] = ({
    time,
    dt,
    speed,
    isSprinting,
    isGrounded,
    verticalVelocity,
    squeakTimer,
  }) => {
    const moveFactor = THREE.MathUtils.clamp(speed / 9, 0, 1.3);

    // Nose twitching
    const twitchBurst = Math.max(0, Math.sin(time * 2.1)) * Math.sin(time * 26);
    nose.position.y = -0.058 + twitchBurst * 0.01;
    nose.scale.set(1.25 + Math.abs(twitchBurst) * 0.08, 0.82, 0.85);

    if (speed > 0.3 && isGrounded) {
      hopPhase += dt * (isSprinting ? 14 : 10);
    } else if (isGrounded) {
      hopPhase = THREE.MathUtils.lerp(hopPhase, Math.round(hopPhase / Math.PI) * Math.PI, dt * 8);
    }

    const hopArc = isGrounded ? Math.abs(Math.sin(hopPhase)) * moveFactor * 0.24 : 0;
    const hopTilt = isGrounded ? Math.cos(hopPhase) * moveFactor * 0.16 : -verticalVelocity * 0.04;

    let squeakBounce = 0;
    let squeakSpin = 0;
    if (squeakTimer > 0) {
      const p = 1 - squeakTimer / 0.55;
      squeakBounce = Math.sin(p * Math.PI) * 0.42;
      squeakSpin = p * Math.PI * 2;
    }

    let actionBounce = 0;
    let actionSpin = 0;
    let actionArmLeft = 0;
    let actionArmRight = 0;
    let actionHeadTilt = 0;
    let actionEarWiggle = 0;

    if (actionTimer > 0) {
      actionTimer = Math.max(0, actionTimer - dt);
      const p = 1 - actionTimer / actionDuration;
      const env = Math.sin(p * Math.PI);
      if (activeActionKind === 'bake' || activeActionKind === 'brew' || activeActionKind === 'mill') {
        // Kneading / stirring motion + happy double bounce
        actionBounce = Math.abs(Math.sin(p * Math.PI * 3)) * 0.28 * env;
        actionArmLeft = -1.1 + Math.sin(p * Math.PI * 6) * 0.55;
        actionArmRight = -1.1 - Math.sin(p * Math.PI * 6) * 0.55;
        actionHeadTilt = Math.sin(p * Math.PI * 4) * 0.18;
        actionEarWiggle = Math.sin(p * Math.PI * 6) * 0.25;
      } else if (activeActionKind === 'wish' || activeActionKind === 'ring' || activeActionKind === 'stargaze') {
        // Joyful upward toss / telescope salute + spin
        actionBounce = Math.sin(p * Math.PI * 2) * 0.34 * env;
        actionSpin = Math.sin(p * Math.PI) * Math.PI * 2;
        actionArmLeft = -1.45 * env;
        actionArmRight = -1.55 * env;
        actionHeadTilt = -0.25 * env;
        actionEarWiggle = 0.25 * env;
      } else {
        // Garden / feast / restock cheerful wave & celebratory hop
        actionBounce = Math.abs(Math.sin(p * Math.PI * 2.5)) * 0.32;
        actionArmRight = -1.5 + Math.sin(p * Math.PI * 8) * 0.4;
        actionArmLeft = -0.7 + Math.cos(p * Math.PI * 6) * 0.35;
        actionHeadTilt = Math.sin(p * Math.PI * 3) * 0.14;
        actionEarWiggle = Math.sin(p * Math.PI * 5) * 0.22;
      }
    }

    const idleBreath = Math.sin(time * 2.8) * 0.018;
    bodyPivot.position.y = hopArc + squeakBounce + actionBounce + idleBreath;
    bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, hopTilt, 12, dt);
    bodyPivot.rotation.y = squeakSpin + actionSpin;

    let targetScaleY = 1;
    let targetScaleXZ = 1;
    if (landSquash > 0.005) {
      landSquash = THREE.MathUtils.damp(landSquash, 0, 11, dt);
    } else {
      landSquash = 0;
    }
    if (!isGrounded) {
      targetScaleY = THREE.MathUtils.clamp(1 + verticalVelocity * 0.025, 0.85, 1.2);
      targetScaleXZ = 1 / Math.sqrt(targetScaleY);
    } else if (speed > 0.4) {
      const strideStretch = Math.sin(hopPhase * 2) * 0.06 * Math.min(1, moveFactor);
      targetScaleY = 1 + strideStretch;
      targetScaleXZ = 1 - strideStretch * 0.5;
    }
    targetScaleY = Math.max(0.62, targetScaleY - landSquash);
    targetScaleXZ = targetScaleXZ + landSquash * 0.72;
    bodyPivot.scale.y = THREE.MathUtils.damp(bodyPivot.scale.y, targetScaleY, 16, dt);
    bodyPivot.scale.x = THREE.MathUtils.damp(bodyPivot.scale.x, targetScaleXZ, 16, dt);
    bodyPivot.scale.z = bodyPivot.scale.x;

    headGroup.rotation.x = -hopTilt * 0.55 + Math.sin(time * 2.8 + 0.6) * 0.03 + actionHeadTilt;

    const earBounce = Math.sin(hopPhase - 0.6) * 0.18 * moveFactor + actionEarWiggle;
    const idleEarWiggle = Math.sin(time * 2.2) * 0.04;
    if (currentAppearance.earStyle === 'upright') {
      leftEarPivot.rotation.set(-0.08 + earBounce + idleEarWiggle, 0, 0.14);
      rightEarPivot.rotation.set(-0.08 + earBounce - idleEarWiggle, 0, -0.14);
    } else if (currentAppearance.earStyle === 'perky') {
      leftEarPivot.rotation.set(-0.22 + earBounce * 1.15 + idleEarWiggle, 0, 0.42);
      rightEarPivot.rotation.set(-0.22 + earBounce * 1.15 - idleEarWiggle, 0, -0.42);
    } else if (currentAppearance.earStyle === 'relaxed') {
      leftEarPivot.rotation.set(-0.1 + earBounce + idleEarWiggle, 0, 0.18);
      rightEarPivot.rotation.set(0.18 + earBounce * 0.85, 0, -1.92 - idleEarWiggle);
    } else {
      leftEarPivot.rotation.set(0.15 + earBounce * 0.8, 0, 2.35 + idleEarWiggle);
      rightEarPivot.rotation.set(0.15 + earBounce * 0.8, 0, -2.35 - idleEarWiggle);
    }

    const legSwing = Math.sin(hopPhase) * 0.62 * Math.min(1.1, moveFactor);
    leftBackLeg.rotation.x = isGrounded ? -legSwing : 0.48;
    rightBackLeg.rotation.x = isGrounded ? -legSwing : 0.48;
    leftFrontArm.rotation.x =
      actionTimer > 0 ? actionArmLeft : isGrounded ? legSwing * 0.75 : -0.4;
    rightFrontArm.rotation.x =
      actionTimer > 0 ? actionArmRight : isGrounded ? legSwing * 0.75 : -0.4;

    tail.rotation.y = Math.sin(time * 7) * (speed > 0.5 || actionTimer > 0 ? 0.25 : 0.07);
    tail.position.y = 0.36 + Math.abs(Math.sin(time * 5)) * 0.015;
  };

  return {
    root,
    bodyPivot,
    headGroup,
    nose,
    leftEarPivot,
    rightEarPivot,
    tail,
    leftFrontArm,
    rightFrontArm,
    leftBackLeg,
    rightBackLeg,
    scarfGroup,
    contactShadow,
    applyAppearance,
    triggerActionAnim,
    triggerLandSquash,
    updateAnimation,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj !== contactShadow) {
          obj.geometry.dispose();
        }
      });
      shadowGeo.dispose();
      knitStripeTex.dispose();
      polkaDotTex.dispose();
      wickerTex.dispose();
      [
        furMat,
        bellyMat,
        innerEarMat,
        blushMat,
        noseMat,
        irisMat,
        eyeHighlightMat,
        scarfMat,
        scarfStripeMat,
        packCanvasMat,
        leatherMat,
        bedrollMat,
        brassMat,
        strawMat,
        beretMat,
        bandanaMat,
        flowerCrownPetalMat1,
        flowerCrownPetalMat2,
        flowerCrownLeafMat,
        acornCapMat,
        acornBodyMat,
        wizardFabricMat,
        wizardGoldMat,
        mushHatRedMat,
        mushHatGillMat,
        bowRibbonMat,
        earmuffFluffMat,
        earmuffBandMat,
        wickerMat,
        ginghamMat,
        leafPackMat,
        leafPackLightMat,
        glassLensClearMat,
        starShadeLensMat,
        heartLensMat,
      ].forEach((m) => m.dispose());
    },
  };
}
