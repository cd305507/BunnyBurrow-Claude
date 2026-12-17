// Cloud save slots and the live scoreboard (Firestore). They do nothing where
// the cloud isn't available, so the Claude preview keeps saving in the browser.
import type { User } from './account';
import { cloudAvailable } from './firebaseConfig';
import { CloudSaveSlotMeta, LeaderboardEntry, SaveData } from './types';

const client = () => import('./firebaseClient');

export async function ensureUserProfile(user: User): Promise<string> {
  if (!cloudAvailable()) return 'slot_1';
  return (await client()).ensureProfile(user);
}

export async function setActiveCloudSlotId(uid: string, slotId: string): Promise<void> {
  if (!cloudAvailable()) return;
  await (await client()).setActiveSlot(uid, slotId);
}

export async function listCloudSaveSlots(uid: string): Promise<CloudSaveSlotMeta[]> {
  if (!cloudAvailable()) return [];
  return (await client()).listSlots(uid);
}

export async function saveSlotToCloud(uid: string, save: SaveData, regionName: string): Promise<void> {
  if (!cloudAvailable()) return;
  await (await client()).saveSlot(uid, save, regionName);
}

export async function deleteCloudSaveSlot(uid: string, slotId: string): Promise<void> {
  if (!cloudAvailable()) return;
  await (await client()).deleteSlot(uid, slotId);
}

export async function syncLeaderboardEntry(user: User, save: SaveData, online = true): Promise<void> {
  if (!cloudAvailable()) return;
  await (await client()).syncLeaderboard(user, save, online);
}

export function subscribeLeaderboard(
  onEntries: (entries: LeaderboardEntry[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  if (!cloudAvailable()) {
    onEntries([]);
    return () => {};
  }
  let unsub: (() => void) | null = null;
  let cancelled = false;
  client()
    .then((c) => {
      if (!cancelled) unsub = c.watchLeaderboard(onEntries, onError);
    })
    .catch((err) => onError?.(err));
  return () => {
    cancelled = true;
    unsub?.();
  };
}
