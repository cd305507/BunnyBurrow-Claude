// Real Firebase wiring: Google sign-in, cloud save slots and the live scoreboard.
// Loaded on demand (see account.ts / cloudSync.ts) so the Claude preview never
// downloads or runs it.
import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  onAuthStateChanged as fbOnAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';
import { normalizeSaveData } from './storage';
import type { CloudSaveSlotMeta, LeaderboardEntry, SaveData } from './types';
import type { User } from './account';

// On Firebase Hosting, signing in through the game's own address keeps the
// redirect flow working in browsers that block third-party storage (Safari).
const host = window.location.hostname;
const onHosting = host.endsWith('.web.app') || host.endsWith('.firebaseapp.com');
const app = initializeApp({
  ...firebaseConfig,
  authDomain: onHosting ? host : firebaseConfig.authDomain,
});
const fbAuth = getAuth(app);
const db = getFirestore(app);
void setPersistence(fbAuth, browserLocalPersistence).catch(() => {});

const toUser = (u: FirebaseUser | null): User | null =>
  u ? { uid: u.uid, email: u.email, displayName: u.displayName, photoURL: u.photoURL } : null;

export function currentUser(): User | null {
  return toUser(fbAuth.currentUser);
}

export function watchAuth(cb: (user: User | null) => void): () => void {
  return fbOnAuthStateChanged(fbAuth, (u) => cb(toUser(u)));
}

export async function signIn(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(fbAuth, provider);
    return toUser(cred.user)!;
  } catch (err) {
    const code = (err as { code?: string }).code ?? '';
    // Some phones and in-app browsers can't open pop-ups: fall back to a full-page sign-in.
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(fbAuth, provider);
    }
    throw err instanceof Error ? new Error(`${err.message} ${code}`) : err;
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(fbAuth);
}

// ---------- Save slots: users/{uid} and users/{uid}/slots/{slotId} ----------

const MAX_SAVE_CHARS = 900_000; // Firestore documents top out at 1 MiB

export async function ensureProfile(user: User): Promise<string> {
  const ref = doc(db, 'users', user.uid);
  const snap = await getDoc(ref);
  const active = snap.exists() ? (snap.data().activeSlotId as string | undefined) : undefined;
  if (active) return active;
  await setDoc(ref, { activeSlotId: 'slot_1', createdAtMs: Date.now() }, { merge: true });
  return 'slot_1';
}

export async function setActiveSlot(uid: string, slotId: string): Promise<void> {
  await setDoc(doc(db, 'users', uid), { activeSlotId: slotId }, { merge: true });
}

export async function listSlots(uid: string): Promise<CloudSaveSlotMeta[]> {
  const snap = await getDocs(collection(db, 'users', uid, 'slots'));
  const out: CloudSaveSlotMeta[] = [];
  for (const d of snap.docs) {
    const v = d.data();
    let saveData: SaveData;
    try {
      saveData = normalizeSaveData(JSON.parse(String(v.saveJson ?? '{}')));
    } catch {
      continue;
    }
    out.push({
      slotId: d.id,
      slotName: String(v.slotName ?? saveData.slotName),
      score: Number(v.score ?? saveData.score),
      level: Number(v.level ?? saveData.level),
      xp: Number(v.xp ?? saveData.xp),
      regionName: String(v.regionName ?? ''),
      carrots: Number(v.carrots ?? saveData.carrots),
      clovers: Number(v.clovers ?? saveData.clovers),
      completedQuestsCount: Number(v.completedQuestsCount ?? saveData.completedQuests.length),
      furColor: saveData.appearance.furColor,
      updatedAtMs: Number(v.updatedAtMs ?? 0),
      saveData: { ...saveData, slotId: d.id },
    });
  }
  return out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function saveSlot(uid: string, save: SaveData, regionName: string): Promise<void> {
  const saveJson = JSON.stringify(save);
  if (saveJson.length > MAX_SAVE_CHARS) return; // too big for one document; stays in the browser
  await setDoc(doc(db, 'users', uid, 'slots', save.slotId), {
    slotName: save.slotName.slice(0, 40),
    score: save.score,
    level: save.level,
    xp: save.xp,
    regionName: regionName.slice(0, 60),
    carrots: save.carrots,
    clovers: save.clovers,
    completedQuestsCount: save.completedQuests.length,
    updatedAtMs: Date.now(),
    saveJson,
  });
}

export async function deleteSlot(uid: string, slotId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'slots', slotId));
}

// ---------- Live scoreboard: leaderboard/{uid} ----------

const LEVEL_TITLES = [
  'Sprout', 'Meadow Hopper', 'Clover Scout', 'Trail Bunny', 'Brook Explorer',
  'Village Helper', 'Valley Ranger', 'Burrow Builder', 'Meadow Hero', 'Legend of Cloverfield',
];
const titleFor = (level: number) => LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.max(0, Math.floor((level - 1) / 3)))];

// Public board shows a first name and last initial only: no email, no photo.
function publicName(user: User): string {
  const parts = (user.displayName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Bunny Explorer';
  const first = parts[0].slice(0, 20);
  return parts.length > 1 ? `${first} ${parts[parts.length - 1].charAt(0).toUpperCase()}.` : first;
}

export async function syncLeaderboard(user: User, save: SaveData, online: boolean): Promise<void> {
  await setDoc(doc(db, 'leaderboard', user.uid), {
    displayName: publicName(user),
    score: Math.max(0, Math.round(save.score)),
    level: Math.max(1, Math.round(save.level)),
    levelTitle: titleFor(save.level),
    totalClovers: Math.max(0, Math.round(save.clovers)),
    questsCompleted: save.completedQuests.length,
    trialsCompleted: Object.keys(save.bestTrialTimes ?? {}).length,
    furColor: String(save.appearance.furColor).slice(0, 30),
    activeSlotName: save.slotName.slice(0, 40),
    isOnline: online,
    updatedAtMs: Date.now(),
  });
}

const ONLINE_WINDOW_MS = 3 * 60_000;

export function watchLeaderboard(
  onEntries: (entries: LeaderboardEntry[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(collection(db, 'leaderboard'), orderBy('score', 'desc'), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      onEntries(
        snap.docs.map((d) => {
          const v = d.data();
          const updatedAtMs = Number(v.updatedAtMs ?? 0);
          return {
            uid: d.id,
            displayName: String(v.displayName ?? 'Bunny Explorer'),
            accountHandle: '',
            photoURL: '',
            score: Number(v.score ?? 0),
            level: Number(v.level ?? 1),
            levelTitle: String(v.levelTitle ?? ''),
            totalClovers: Number(v.totalClovers ?? 0),
            questsCompleted: Number(v.questsCompleted ?? 0),
            trialsCompleted: Number(v.trialsCompleted ?? 0),
            furColor: String(v.furColor ?? ''),
            activeSlotName: String(v.activeSlotName ?? ''),
            isOnline: Boolean(v.isOnline) && now - updatedAtMs < ONLINE_WINDOW_MS,
            updatedAtMs,
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}
