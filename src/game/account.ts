// Player account. On the public game this is Google sign-in through Firebase
// (loaded only when needed); in the Claude preview nobody is signed in and
// progress saves in the browser (see storage.ts).
import { PUBLIC_GAME_URL, cloudAvailable } from './firebaseConfig';

export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

const loadClient = () => import('./firebaseClient');

export const auth = {
  get currentUser(): User | null {
    return clientCache?.currentUser() ?? null;
  },
};
let clientCache: Awaited<ReturnType<typeof loadClient>> | null = null;

export function onAuthStateChanged(_auth: unknown, cb: (user: User | null) => void): () => void {
  if (!cloudAvailable()) {
    const t = window.setTimeout(() => cb(null), 0);
    return () => window.clearTimeout(t);
  }
  let unsub: (() => void) | null = null;
  let cancelled = false;
  loadClient()
    .then((client) => {
      clientCache = client;
      if (!cancelled) unsub = client.watchAuth(cb);
    })
    .catch(() => {
      if (!cancelled) cb(null);
    });
  return () => {
    cancelled = true;
    unsub?.();
  };
}

export async function signInWithGoogle(): Promise<User> {
  if (!cloudAvailable()) {
    throw new Error(`Cloud saves are not available in this preview. Play at ${PUBLIC_GAME_URL} to sign in.`);
  }
  const client = await loadClient();
  clientCache = client;
  return client.signIn();
}

export async function signOutGoogle(): Promise<void> {
  if (!cloudAvailable()) return;
  const client = await loadClient();
  await client.signOutUser();
}
