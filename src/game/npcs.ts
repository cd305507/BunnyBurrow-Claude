import * as THREE from 'three';
import { BunnyRig, createBunnyRig } from './bunnyModel';
import { NpcDef, NpcMapPosition } from './types';
import { NPCS, getWalkableHeight } from './worldData';

interface RuntimeNpc {
  def: NpcDef;
  rig: BunnyRig;
  labelSprite: THREE.Sprite;
  labelMat: THREE.SpriteMaterial;
  labelTex: THREE.CanvasTexture;
  x: number;
  z: number;
  yaw: number;
  waypointIdx: number;
  pauseTimer: number;
  greetedNear: boolean;
  talkTimer: number;
}

export interface NpcSystem {
  group: THREE.Group;
  update: (time: number, dt: number, playerPos: THREE.Vector3) => void;
  resolvePlayerSeparation: (playerPos: THREE.Vector3) => void;
  findNearbyNpc: (
    playerPos: THREE.Vector3,
    maxDist?: number,
    facingYaw?: number,
  ) => { def: NpcDef; x: number; z: number } | null;
  getNpcPosition: (id: string) => { x: number; z: number } | null;
  triggerTalk: (id: string) => void;
  cheerForOrder: (requesterName: string, originX: number, originZ: number) => void;
  getPositions: () => NpcMapPosition[];
  dispose: () => void;
}

function normalizeAngle(a: number): number {
  let diff = a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function createNpcLabelTexture(name: string, role: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 104;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Soft warm parchment pill
  const padX = 18;
  const padY = 12;
  const w = canvas.width - padX * 2;
  const h = canvas.height - padY * 2;
  const r = 24;

  ctx.beginPath();
  ctx.moveTo(padX + r, padY);
  ctx.lineTo(padX + w - r, padY);
  ctx.quadraticCurveTo(padX + w, padY, padX + w, padY + r);
  ctx.lineTo(padX + w, padY + h - r);
  ctx.quadraticCurveTo(padX + w, padY + h, padX + w - r, padY + h);
  ctx.lineTo(padX + r, padY + h);
  ctx.quadraticCurveTo(padX, padY + h, padX, padY + h - r);
  ctx.lineTo(padX, padY + r);
  ctx.quadraticCurveTo(padX, padY, padX + r, padY);
  ctx.closePath();

  ctx.fillStyle = 'rgba(255, 252, 245, 0.94)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#36b564';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#183322';
  ctx.font = '800 30px "Nunito", "Quicksand", sans-serif';
  ctx.fillText(name, canvas.width / 2, 38);

  ctx.fillStyle = '#267847';
  ctx.font = '700 20px "Nunito", "Quicksand", sans-serif';
  ctx.fillText(role, canvas.width / 2, 69);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createNpcSystem(
  contactShadowMat: THREE.MeshBasicMaterial,
  furTex?: THREE.Texture,
): NpcSystem {
  const group = new THREE.Group();
  const entries: RuntimeNpc[] = [];

  for (const def of NPCS) {
    const startWp = def.waypoints[0] ?? { x: 0, z: 0 };
    const nextWp = def.waypoints[1] ?? startWp;
    const initYaw = Math.atan2(nextWp.x - startWp.x, nextWp.z - startWp.z);

    const rig = createBunnyRig(def.appearance, contactShadowMat, furTex);
    const startY = getWalkableHeight(startWp.x, startWp.z);
    rig.root.position.set(startWp.x, startY, startWp.z);
    rig.root.rotation.y = initYaw;

    const labelTex = createNpcLabelTexture(def.name, def.role);
    const labelMat = new THREE.SpriteMaterial({
      map: labelTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.position.set(0, 2.08, 0);
    labelSprite.scale.set(2.25, 0.65, 1);
    labelSprite.visible = false;
    rig.root.add(labelSprite);

    group.add(rig.root);
    entries.push({
      def,
      rig,
      labelSprite,
      labelMat,
      labelTex,
      x: startWp.x,
      z: startWp.z,
      yaw: initYaw,
      waypointIdx: def.waypoints.length > 1 ? 1 : 0,
      pauseTimer: 0.8,
      greetedNear: false,
      talkTimer: 0,
    });
  }

  const update = (time: number, dt: number, playerPos: THREE.Vector3) => {
    for (const npc of entries) {
      const dxPlayer = playerPos.x - npc.x;
      const dzPlayer = playerPos.z - npc.z;
      const distToPlayer = Math.hypot(dxPlayer, dzPlayer);
      // villagers far away aren't drawn and pause their patrol
      npc.rig.root.visible = distToPlayer < 95;
      if (distToPlayer >= 95) continue;

      if (npc.talkTimer > 0) {
        npc.talkTimer = Math.max(0, npc.talkTimer - dt);
      }

      let speed = 0;

      if (distToPlayer <= 4.35) {
        // Pause patrol, face player warmly, and wave when first approached
        const faceYaw = Math.atan2(dxPlayer, dzPlayer);
        npc.yaw = dampAngle(npc.yaw, faceYaw, 8.5, dt);
        if (!npc.greetedNear) {
          npc.greetedNear = true;
          npc.rig.triggerActionAnim('restock');
        }
      } else {
        if (distToPlayer > 5.8) {
          npc.greetedNear = false;
        }
        const waypoints = npc.def.waypoints;
        if (waypoints.length > 1) {
          if (npc.pauseTimer > 0) {
            npc.pauseTimer = Math.max(0, npc.pauseTimer - dt);
          } else {
            const target = waypoints[npc.waypointIdx];
            const dx = target.x - npc.x;
            const dz = target.z - npc.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.45) {
              npc.waypointIdx = (npc.waypointIdx + 1) % waypoints.length;
              npc.pauseTimer = 1.6;
            } else {
              const walkSpeed = 2.35;
              const step = Math.min(dist, walkSpeed * dt);
              npc.x += (dx / dist) * step;
              npc.z += (dz / dist) * step;
              speed = walkSpeed;
              const targetYaw = Math.atan2(dx, dz);
              npc.yaw = dampAngle(npc.yaw, targetYaw, 6.5, dt);
            }
          }
        }
      }

      const y = getWalkableHeight(npc.x, npc.z);
      npc.rig.root.position.set(npc.x, y, npc.z);
      npc.rig.root.rotation.y = npc.yaw;
      npc.rig.contactShadow.position.y = 0.02;
      npc.rig.contactShadow.scale.setScalar(1);

      npc.rig.updateAnimation({
        time,
        dt,
        speed,
        isSprinting: false,
        isGrounded: true,
        verticalVelocity: 0,
        squeakTimer: npc.talkTimer,
      });

      // Readable distance-faded floating nameplate
      if (distToPlayer < 22) {
        const fade = THREE.MathUtils.clamp(1 - (distToPlayer - 15) / 7, 0, 1);
        npc.labelSprite.visible = fade > 0.02;
        npc.labelMat.opacity = fade;
      } else {
        npc.labelSprite.visible = false;
      }
    }
  };

  const resolvePlayerSeparation = (playerPos: THREE.Vector3) => {
    const minDist = 1.12;
    for (const npc of entries) {
      const dx = playerPos.x - npc.x;
      const dz = playerPos.z - npc.z;
      const dist = Math.hypot(dx, dz);
      if (dist < minDist) {
        if (dist < 0.001) {
          playerPos.x += minDist;
        } else {
          const push = (minDist - dist) / dist;
          playerPos.x += dx * push;
          playerPos.z += dz * push;
        }
      }
    }
  };

  const findNearbyNpc = (
    playerPos: THREE.Vector3,
    maxDist = 3.25,
    facingYaw?: number,
  ): { def: NpcDef; x: number; z: number } | null => {
    let best: RuntimeNpc | null = null;
    let bestScore = Infinity;
    const fx = facingYaw !== undefined ? Math.sin(facingYaw) : 0;
    const fz = facingYaw !== undefined ? Math.cos(facingYaw) : 0;
    for (const npc of entries) {
      const dx = npc.x - playerPos.x;
      const dz = npc.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxDist) continue;
      let score = dist;
      if (facingYaw !== undefined && dist > 0.05) {
        const dot = (dx * fx + dz * fz) / dist;
        score -= Math.max(0, dot) * 1.1;
      }
      if (score < bestScore) {
        bestScore = score;
        best = npc;
      }
    }
    return best ? { def: best.def, x: best.x, z: best.z } : null;
  };

  const getNpcPosition = (id: string) => {
    const found = entries.find((e) => e.def.id === id);
    return found ? { x: found.x, z: found.z } : null;
  };

  const triggerTalk = (id: string) => {
    const found = entries.find((e) => e.def.id === id);
    if (!found) return;
    found.talkTimer = 0.65;
    found.rig.triggerActionAnim('wish');
  };

  const cheerForOrder = (requesterName: string, originX: number, originZ: number) => {
    const lowerReq = requesterName.toLowerCase();
    for (const npc of entries) {
      const dist = Math.hypot(npc.x - originX, npc.z - originZ);
      const isRequester = lowerReq.includes(npc.def.name.toLowerCase());
      if (dist <= 22 && (isRequester || dist <= 13)) {
        npc.yaw = Math.atan2(originX - npc.x, originZ - npc.z);
        npc.rig.root.rotation.y = npc.yaw;
        npc.talkTimer = 1.3;
        npc.rig.triggerActionAnim('wish');
      }
    }
  };

  const getPositions = (): NpcMapPosition[] =>
    entries.map((e) => ({
      id: e.def.id,
      name: e.def.name,
      role: e.def.role,
      x: e.x,
      z: e.z,
      furColor: e.def.appearance.furColor,
    }));

  const dispose = () => {
    for (const npc of entries) {
      npc.rig.dispose();
      npc.labelTex.dispose();
      npc.labelMat.dispose();
    }
  };

  return {
    group,
    update,
    resolvePlayerSeparation,
    findNearbyNpc,
    getNpcPosition,
    triggerTalk,
    cheerForOrder,
    getPositions,
    dispose,
  };
}
