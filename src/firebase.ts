import { initializeApp, getApp, getApps, FirebaseApp } from "firebase/app";
import { getAuth, Auth, GoogleAuthProvider } from "firebase/auth";
import { getDatabase, Database } from "firebase/database";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
  doc,
  getDocFromServer,
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Database | null = null;
let dbFirestore: Firestore | null = null;
let googleProvider: GoogleAuthProvider | null = null;

try {
  if (getApps().length === 0) {
    app = initializeApp(firebaseConfig);
  } else {
    app = getApp();
  }
  
  auth = getAuth(app);
  if ((firebaseConfig as any).databaseURL) {
    db = getDatabase(app);
  }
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

function buildFirestoreErrorInfo(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo: auth?.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
}

export function reportFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo = reportFirestoreError(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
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

export const FIRESTORE_QUOTA_UPGRADE_URL =
  firebaseConfig.projectId && firebaseConfig.firestoreDatabaseId
    ? `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`
    : "https://firebase.google.com/pricing#cloud-firestore";

async function testConnection(): Promise<boolean> {
  if (!dbFirestore) return false;
  try {
    await getDocFromServer(doc(dbFirestore, "active_sessions", "__connection_probe__"));
    return true;
  } catch (err: any) {
    const msg = String(err?.message || "");
    if (msg.includes("the client is offline") || err?.code === "unavailable") {
      console.warn("Controlla la configurazione Firebase o la connessione di rete: Firestore risulta offline.");
      return false;
    }
    return true;
  }
}

if (typeof window !== "undefined") {
  void testConnection();
}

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

export { auth, db, dbFirestore, googleProvider };
