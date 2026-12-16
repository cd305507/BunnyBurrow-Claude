// Placeholder player account. Online accounts and cloud saves aren't built yet,
// so nobody is ever signed in; progress saves in the browser (see storage.ts).
export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export const auth = { currentUser: null as User | null };

export function onAuthStateChanged(_auth: unknown, cb: (user: User | null) => void): () => void {
  const t = window.setTimeout(() => cb(null), 0);
  return () => window.clearTimeout(t);
}

export async function signInWithGoogle(): Promise<User> {
  throw new Error('Cloud saves are not available in this version yet.');
}

export async function signOutGoogle(): Promise<void> {}
