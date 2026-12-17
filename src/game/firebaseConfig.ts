// Firebase web config for the "bunnyburrowgame" project.
// These values identify the project; they are not secrets. Access to the
// data is controlled by firestore.rules.
export const firebaseConfig = {
  apiKey: '',
  authDomain: 'bunnyburrowgame.firebaseapp.com',
  projectId: 'bunnyburrowgame',
  storageBucket: 'bunnyburrowgame.firebasestorage.app',
  messagingSenderId: '',
  appId: '',
};

// Google sign-in and the live scoreboard only run where Google allows them:
// the public game on Firebase Hosting, and local development. Anywhere else
// (such as the Claude preview) the game quietly keeps saves in the browser.
export function cloudAvailable(): boolean {
  if (!firebaseConfig.apiKey || !firebaseConfig.appId) return false;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return (
    host === `${firebaseConfig.projectId}.web.app` ||
    host === `${firebaseConfig.projectId}.firebaseapp.com` ||
    host === 'localhost' ||
    host === '127.0.0.1'
  );
}

export const PUBLIC_GAME_URL = `https://${firebaseConfig.projectId}.web.app`;
