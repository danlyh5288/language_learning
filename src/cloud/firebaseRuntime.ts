import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  signOut as firebaseSignOut,
  type Auth,
  type User,
} from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentSingleTabManager,
  type Firestore,
} from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import type { CloudUser } from "../../shared/types";
import { getFirebaseWebConfig } from "../firebaseConfig";

export const CLOUD_MODE_KEY = "pronunciation-vault-cloud-mode";
const MAX_AUTH_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export type FirebaseRuntime = {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
  functionsBaseUrl: string;
};

let runtimePromise: Promise<FirebaseRuntime> | null = null;
let authPersistencePromise: Promise<void> | null = null;

export const isCloudModeEnabled = (): boolean => localStorage.getItem(CLOUD_MODE_KEY) === "cloud";

export const setCloudMode = (mode: "cloud" | "local"): void => {
  localStorage.setItem(CLOUD_MODE_KEY, mode);
};

export const getRuntime = (): Promise<FirebaseRuntime> =>
  (runtimePromise ??= Promise.resolve().then(() => {
    const config = getFirebaseWebConfig();
    const app = initializeApp(config);
    const configuredUrl = import.meta.env.VITE_FIREBASE_FUNCTIONS_BASE_URL?.trim();
    return {
      app,
      auth: getAuth(app),
      storage: getStorage(app),
      db: initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentSingleTabManager(undefined) }),
      }),
      functionsBaseUrl: configuredUrl
        ? configuredUrl.replace(/\/+$/, "")
        : `https://us-central1-${config.projectId}.cloudfunctions.net`,
    };
  }));

export const ensureAuthPersistence = (auth: Auth): Promise<void> =>
  (authPersistencePromise ??= setPersistence(auth, browserLocalPersistence));

export async function getActiveAuthUser(auth: Auth): Promise<User | null> {
  await ensureAuthPersistence(auth);
  const user = auth.currentUser;
  if (!user) return null;
  const lastMs = user.metadata?.lastSignInTime ? Date.parse(user.metadata.lastSignInTime) : NaN;
  if (Number.isFinite(lastMs) && Date.now() - lastMs > MAX_AUTH_AGE_MS) {
    setCloudMode("local");
    await firebaseSignOut(auth);
    return null;
  }
  return user;
}

export const mapUser = (user: User | null): CloudUser | null =>
  user ? { uid: user.uid, email: user.email, emailVerified: user.emailVerified } : null;

export function requireUid(user: User | null): string {
  if (!user) throw new Error("请先登录后再使用云同步");
  return user.uid;
}
