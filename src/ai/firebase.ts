/*
  firebase.ts: one place that starts every Firebase service Kalima uses.

  Order matters:
    1. initializeApp       creates the app from the .env config.
    2. initializeAppCheck  must come BEFORE getAI: Firebase AI Logic attaches an App Check
                           token to every cloud request, and the project enforces it. Without
                           App Check, anyone who copied our API key could spend our quota.
    3. Auth (anonymous)    every visitor gets a random uid; teachers "own" the classes they
                           create with that uid. No email, no password.
    4. Firestore           with a persistent local cache, so data read once stays readable
                           offline.
    5. getAI               Firebase AI Logic with the Gemini Developer API backend
                           (GoogleAIBackend: free tier, no billing account).

  The App Check token is only requested when a request actually goes to the cloud. The
  on-device path (Gemini Nano in Chrome) never waits for it, so the tutor keeps working
  with the network off (checked in node_modules/@firebase/ai: the token is fetched while
  building cloud request headers only).
*/
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
} from 'firebase/app-check';
import { getAuth, onAuthStateChanged, signInAnonymously, type Auth } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';

// Each variable is read as `import.meta.import.meta.env.VITE_X` on purpose: Vite replaces these exact
// expressions at build time. Aliasing `import.meta.env` to a variable would inline EVERY
// VITE_ variable into the bundle, including the development-only App Check debug token.

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const cloudModels = {
  tutor: (import.meta.env.VITE_CLOUD_MODEL_TUTOR as string) || 'gemini-3.5-flash-lite',
  author: (import.meta.env.VITE_CLOUD_MODEL_AUTHOR as string) || 'gemini-3.8-flash',
  fallback: 'gemini-3.5-flash-lite',
};

export const firebaseStatus = {
  configured: Boolean(config.apiKey && config.projectId && config.appId),
  appCheck: 'off' as 'off' | 'recaptcha-enterprise' | 'recaptcha-v3' | 'debug',
  error: '' as string,
};

let auth: Auth | null = null;
let db: Firestore | null = null;
let ai: AI | null = null;

if (firebaseStatus.configured) {
  try {
    const app: FirebaseApp = initializeApp(config);

    // --- App Check -------------------------------------------------------------
    const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined;
    const type = ((import.meta.env.VITE_RECAPTCHA_TYPE as string) || 'enterprise').toLowerCase();
    if (siteKey) {
      // On localhost reCAPTCHA cannot vouch for the page, so in development we use a
      // fixed debug token registered in the console. `import.meta.env.DEV` is false in
      // production builds, so this branch (and the token) is removed from the bundle.
      if (import.meta.env.DEV) {
        (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN =
          (import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string) || true;
        firebaseStatus.appCheck = 'debug';
      } else {
        firebaseStatus.appCheck = type === 'v3' ? 'recaptcha-v3' : 'recaptcha-enterprise';
      }
      const provider =
        type === 'v3' ? new ReCaptchaV3Provider(siteKey) : new ReCaptchaEnterpriseProvider(siteKey);
      initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
    }

    auth = getAuth(app);

    // A persistent cache keeps Firestore documents in IndexedDB. Multi-tab manager so a
    // teacher can keep the report and the pack editor open side by side.
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });

    ai = getAI(app, { backend: new GoogleAIBackend() });
  } catch (e) {
    firebaseStatus.error = (e as Error).message;
    console.error('[kalima] Firebase init failed', e);
  }
}

export function getAIService(): AI {
  if (!ai) throw new Error(firebaseStatus.error || 'Firebase is not configured (.env missing).');
  return ai;
}
export function getDb(): Firestore | null {
  return db;
}
export function getAuthService(): Auth | null {
  return auth;
}

let signInPromise: Promise<string | null> | null = null;

/**
 * Returns the anonymous uid, signing in if needed. Resolves to null when offline and
 * never signed in before: callers then work from local data only.
 */
export function ensureSignedIn(): Promise<string | null> {
  if (!auth) return Promise.resolve(null);
  const a = auth;
  if (!signInPromise) {
    signInPromise = new Promise<string | null>((resolve) => {
      const off = onAuthStateChanged(a, async (user) => {
        off();
        if (user) return resolve(user.uid);
        try {
          const cred = await signInAnonymously(a);
          resolve(cred.user.uid);
        } catch (e) {
          console.warn('[kalima] anonymous sign-in failed (offline?)', e);
          signInPromise = null; // retry next time
          resolve(null);
        }
      });
    });
  }
  return signInPromise;
}
