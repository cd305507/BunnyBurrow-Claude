// Cloud saves and the shared scoreboard are not connected yet.
// These keep the same shape as before so the UI works unchanged.
import type { User } from './account';
import { CloudSaveSlotMeta, LeaderboardEntry, SaveData } from './types';

export async function ensureUserProfile(_user: User): Promise<string> {
  return 'slot_1';
}

export async function setActiveCloudSlotId(_uid: string, _slotId: string): Promise<void> {}

export async function listCloudSaveSlots(_uid: string): Promise<CloudSaveSlotMeta[]> {
  return [];
}

export async function saveSlotToCloud(_uid: string, _save: SaveData, _regionName: string): Promise<void> {}

export async function deleteCloudSaveSlot(_uid: string, _slotId: string): Promise<void> {}

export async function syncLeaderboardEntry(_user: User, _save: SaveData, _online = true): Promise<void> {}

export function subscribeLeaderboard(
  onEntries: (entries: LeaderboardEntry[]) => void,
  _onError?: (err: unknown) => void,
): () => void {
  onEntries([]);
  return () => {};
}
