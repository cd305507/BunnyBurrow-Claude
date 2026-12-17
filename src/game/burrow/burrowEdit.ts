// Pure decorate-mode edits on a BurrowSave (mutate a draft, return a result).
import {
  FURNITURE_BY_ID,
  ROOM_BY_ID,
  canPlace,
  cellsOf,
  findFreeSpot,
  footprint,
  itemsOnTopOf,
  type BurrowRoomId,
  type BurrowSave,
  type PlacedItem,
  type RoomState,
} from './burrowData';

export type EditResult = { ok: true; uid?: string; note?: string } | { ok: false; reason: string };

export function roomOf(b: BurrowSave, room: BurrowRoomId): RoomState {
  let rs = b.rooms[room];
  if (!rs) {
    rs = { items: [], wallpaper: 'wall_dirt', flooring: 'floor_dirt' };
    b.rooms[room] = rs;
  }
  return rs;
}

const takeFromInventory = (b: BurrowSave, itemId: string) => {
  if ((b.inventory[itemId] ?? 0) <= 0) return false;
  b.inventory[itemId] -= 1;
  if (b.inventory[itemId] <= 0) delete b.inventory[itemId];
  return true;
};
const setSurface = (it: PlacedItem, on: boolean) => {
  if (on) it.onSurface = true;
  else delete it.onSurface;
};
const giveToInventory = (b: BurrowSave, itemId: string) => (b.inventory[itemId] = (b.inventory[itemId] ?? 0) + 1);

/** Put an inventory item into the room at the best free spot (or at a requested cell). */
export function placeFromInventory(b: BurrowSave, room: BurrowRoomId, itemId: string, at?: { x: number; z: number; rot?: number }): EditResult {
  if (!FURNITURE_BY_ID[itemId]) return { ok: false, reason: 'Unknown item' };
  if ((b.inventory[itemId] ?? 0) <= 0) return { ok: false, reason: 'None left in your storage' };
  const rs = roomOf(b, room);
  let spot: { x: number; z: number; rot: number } | null = null;
  if (at) {
    const cand = { itemId, x: at.x, z: at.z, rot: at.rot ?? 0 };
    if (canPlace(room, rs.items, cand).ok) spot = { x: at.x, z: at.z, rot: at.rot ?? 0 };
  }
  spot ??= findFreeSpot(room, rs.items, itemId);
  if (!spot) return { ok: false, reason: 'No room left in here!' };
  const chk = canPlace(room, rs.items, { itemId, ...spot });
  if (!chk.ok) return { ok: false, reason: chk.reason };
  takeFromInventory(b, itemId);
  const uid = 'p' + b.nextUid++;
  rs.items.push(chk.onSurface ? { uid, itemId, ...spot, onSurface: true } : { uid, itemId, ...spot });
  return { ok: true, uid };
}

/** Move an item; anything sitting on a table/shelf travels with it. */
export function moveItem(b: BurrowSave, room: BurrowRoomId, uid: string, x: number, z: number): EditResult {
  const rs = roomOf(b, room);
  const it = rs.items.find((i) => i.uid === uid);
  if (!it) return { ok: false, reason: 'Missing item' };
  if (it.x === x && it.z === z) return { ok: true, uid };
  const tops = FURNITURE_BY_ID[it.itemId].surface ? itemsOnTopOf(rs.items, it) : [];
  const others = rs.items.filter((i) => i.uid !== uid && !tops.includes(i));
  const chk = canPlace(room, others, { ...it, x, z });
  if (!chk.ok) return { ok: false, reason: chk.reason };
  const dx = x - it.x, dz = z - it.z;
  it.x = x;
  it.z = z;
  setSurface(it, chk.onSurface);
  // lift the small items off, then set them back down on the moved surface
  for (const t of tops) rs.items.splice(rs.items.indexOf(t), 1);
  let bumped = 0;
  for (const t of tops) {
    const cand = { ...t, x: t.x + dx, z: t.z + dz };
    const c = canPlace(room, rs.items, cand);
    if (c.ok && c.onSurface) rs.items.push(cand);
    else {
      giveToInventory(b, t.itemId);
      bumped++;
    }
  }
  return { ok: true, uid, note: bumped ? `${bumped} small item${bumped > 1 ? 's' : ''} went back to storage` : undefined };
}

/** Rotate 90°. If it no longer fits, try nudging it by a cell. */
export function rotateItem(b: BurrowSave, room: BurrowRoomId, uid: string): EditResult {
  const rs = roomOf(b, room);
  const it = rs.items.find((i) => i.uid === uid);
  if (!it) return { ok: false, reason: 'Missing item' };
  const def = FURNITURE_BY_ID[it.itemId];
  const rot = (it.rot + 1) % 4;
  const tops = def.surface ? itemsOnTopOf(rs.items, it) : [];
  const others = rs.items.filter((i) => i.uid !== uid && !tops.includes(i));
  const before = footprint(def, it.rot);
  const after = footprint(def, rot);
  // keep it centred where possible
  const bx = it.x + Math.round((before.w - after.w) / 2);
  const bz = it.z + Math.round((before.d - after.d) / 2);
  const tries: Array<[number, number]> = [[bx, bz], [it.x, it.z]];
  for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) tries.push([bx + dx, bz + dz]);
  for (const [x, z] of tries) {
    const chk = canPlace(room, others, { ...it, x, z, rot });
    if (!chk.ok) continue;
    const squareSame = before.w === after.w && before.d === after.d && x === it.x && z === it.z;
    it.x = x;
    it.z = z;
    it.rot = rot;
    setSurface(it, chk.onSurface);
    let bumped = 0;
    if (!squareSame) {
      for (const t of tops) {
        const c = canPlace(room, rs.items.filter((i) => i !== t), t);
        if (!(c.ok && c.onSurface)) {
          rs.items.splice(rs.items.indexOf(t), 1);
          giveToInventory(b, t.itemId);
          bumped++;
        }
      }
    }
    return { ok: true, uid, note: bumped ? 'Small items on top went back to storage' : undefined };
  }
  return { ok: false, reason: 'Not enough space to turn it' };
}

/** Back to storage (with anything on top of it). */
export function putAway(b: BurrowSave, room: BurrowRoomId, uid: string): EditResult {
  const rs = roomOf(b, room);
  const it = rs.items.find((i) => i.uid === uid);
  if (!it) return { ok: false, reason: 'Missing item' };
  const tops = FURNITURE_BY_ID[it.itemId].surface ? itemsOnTopOf(rs.items, it) : [];
  for (const t of [it, ...tops]) {
    rs.items.splice(rs.items.indexOf(t), 1);
    giveToInventory(b, t.itemId);
  }
  return { ok: true };
}

export function applyFinish(b: BurrowSave, room: BurrowRoomId, kind: 'wallpaper' | 'flooring', id: string): EditResult {
  if (!b.finishes.includes(id)) return { ok: false, reason: "You don't own that yet" };
  const rs = roomOf(b, room);
  rs[kind] = id;
  return { ok: true };
}

/** Drop position for a dragged item so the grab point stays under the finger. */
export function dragCell(itemId: string, rot: number, fx: number, fz: number, grabDx = 0, grabDz = 0) {
  const fp = footprint(FURNITURE_BY_ID[itemId], rot);
  return { x: Math.round(fx - grabDx - fp.w / 2), z: Math.round(fz - grabDz - fp.d / 2) };
}

export function itemsCount(b: BurrowSave) {
  return Object.values(b.rooms).reduce((n, r) => n + (r?.items.length ?? 0), 0);
}

// ----------------------------------------------------------------------------
// undo / redo (snapshots of the editable part)
// ----------------------------------------------------------------------------
type Snap = string;
export class EditHistory {
  private past: Snap[] = [];
  private future: Snap[] = [];
  private limit: number;
  constructor(limit = 60) {
    this.limit = limit;
  }
  static snap(b: BurrowSave): Snap {
    return JSON.stringify({ rooms: b.rooms, inventory: b.inventory, nextUid: b.nextUid });
  }
  static restore(b: BurrowSave, s: Snap) {
    const o = JSON.parse(s);
    b.rooms = o.rooms;
    b.inventory = o.inventory;
    b.nextUid = Math.max(b.nextUid, o.nextUid);
  }
  /** call BEFORE applying an edit */
  push(b: BurrowSave) {
    this.past.push(EditHistory.snap(b));
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }
  /** drop the last pushed snapshot (edit failed) */
  cancel() {
    this.past.pop();
  }
  canUndo() {
    return this.past.length > 0;
  }
  canRedo() {
    return this.future.length > 0;
  }
  undo(b: BurrowSave) {
    const s = this.past.pop();
    if (!s) return false;
    this.future.push(EditHistory.snap(b));
    EditHistory.restore(b, s);
    return true;
  }
  redo(b: BurrowSave) {
    const s = this.future.pop();
    if (!s) return false;
    this.past.push(EditHistory.snap(b));
    EditHistory.restore(b, s);
    return true;
  }
  clear() {
    this.past = [];
    this.future = [];
  }
}

export const _internal = { cellsOf, ROOM_BY_ID };
export type { PlacedItem };
