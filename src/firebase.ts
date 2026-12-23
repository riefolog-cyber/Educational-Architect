import { initializeApp, getApp, getApps, FirebaseApp } from "firebase/app";
import { getAuth, Auth, GoogleAuthProvider } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let dbFirestore: Firestore | null = null;
let googleProvider: GoogleAuthProvider | null = null;

try {
  if (getApps().length === 0) {
    app = initializeApp(firebaseConfig);
  } else {
    app = getApp();
  }
  
  auth = getAuth(app);
  const initFirestoreWithSettings = (settings: Record<string, any>) =>
    firebaseConfig.firestoreDatabaseId
      ? initializeFirestore(app!, settings, firebaseConfig.firestoreDatabaseId)
      : initializeFirestore(app!, settings);

  try {
    if (typeof window !== "undefined" && typeof indexedDB !== "undefined") {
      dbFirestore = initFirestoreWithSettings({
        experimentalAutoDetectLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } else {
      dbFirestore = initFirestoreWithSettings({ experimentalAutoDetectLongPolling: true });
    }
  } catch {
    try {
      dbFirestore = initFirestoreWithSettings({ experimentalAutoDetectLongPolling: true });
    } catch {
      dbFirestore = firebaseConfig.firestoreDatabaseId
        ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
        : getFirestore(app);
    }
  }
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({
    prompt: "select_account"
  });
} catch (error) {
  console.error("Firebase failing to initialize. App will run in Sandbox mode.", error);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

function maskEmailForLog(raw?: string | null): string | null | undefined {
  if (!raw) return raw;
  const trimmed = raw.trim();
  const at = trimmed.indexOf("@");
  if (at <= 0) return "***";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  return `${local[0]}***@${domain}`;
}

function maskUidForLog(raw?: string | null): string | null | undefined {
  if (!raw) return raw;
  const trimmed = raw.trim();
  if (trimmed.length <= 8) return "***";
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

function buildFirestoreErrorInfo(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: maskUidForLog(auth?.currentUser?.uid),
      email: maskEmailForLog(auth?.currentUser?.email),
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo: auth?.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: maskEmailForLog(provider.email),
      })) || []
    },
    operationType,
    path
  };
}

const CLIENT_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
const CLIENT_QUOTA_STORAGE_KEY = "ea_firestore_quota_cooldown_until";
let clientQuotaCooldownUntilMs = 0;

export function noteClientFirestoreQuotaExceeded(): void {
  const until = Date.now() + CLIENT_QUOTA_COOLDOWN_MS;
  clientQuotaCooldownUntilMs = until;
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(CLIENT_QUOTA_STORAGE_KEY, String(until));
    }
  } catch {}
}

export function clearClientFirestoreQuotaCooldown(): void {
  clientQuotaCooldownUntilMs = 0;
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(CLIENT_QUOTA_STORAGE_KEY);
    }
  } catch {}
}

export function isClientFirestoreQuotaCoolingDown(): boolean {
  const now = Date.now();
  if (now < clientQuotaCooldownUntilMs) return true;
  try {
    if (typeof sessionStorage !== "undefined") {
      const stored = Number(sessionStorage.getItem(CLIENT_QUOTA_STORAGE_KEY) || "0");
      if (Number.isFinite(stored) && now < stored) {
        clientQuotaCooldownUntilMs = stored;
        return true;
      }
    }
  } catch {}
  return false;
}

export function isFirestoreQuotaExceededError(error: unknown): boolean {
  if (!error) return false;
  const code = String((error as any)?.code || "").toLowerCase();
  if (code === "resource-exhausted") return true;
  const msg = String((error as any)?.message || error || "").toLowerCase();
  return (
    msg.includes("quota limit exceeded") ||
    msg.includes("quota exceeded") ||
    msg.includes("resource-exhausted") ||
    msg.includes("free daily read units")
  );
}

export function reportFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  if (isFirestoreQuotaExceededError(error)) {
    noteClientFirestoreQuotaExceeded();
    console.warn('Firestore Quota Notice:', JSON.stringify(errInfo));
  } else {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  return errInfo;
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo = reportFirestoreError(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
}

export const FIRESTORE_QUOTA_UPGRADE_URL =
  firebaseConfig.projectId && firebaseConfig.firestoreDatabaseId
    ? `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`
    : "https://firebase.google.com/pricing#cloud-firestore";

export async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  try {
    const currentUser = auth?.currentUser;
    if (!currentUser) return {};
    const token = await currentUser.getIdToken(forceRefresh);
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch (err) {
    console.warn("Impossibile ottenere token auth Firebase:", err);
    return {};
  }
}

export { auth, dbFirestore, googleProvider };
