import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import {
  app,
  auth,
  googleProvider,
  firebaseConfig,
  noteClientFirestoreQuotaExceeded,
  clearClientFirestoreQuotaCooldown,
  isClientFirestoreQuotaCoolingDown,
  isFirestoreQuotaExceededError,
  FIRESTORE_QUOTA_UPGRADE_URL,
  getAuthHeaders,
} from "./firebaseAuth";

let dbFirestore: Firestore | null = null;

try {
  if (app) {
    const initFirestoreWithSettings = (settings: Record<string, any>) =>
      firebaseConfig.firestoreDatabaseId
        ? initializeFirestore(app, settings, firebaseConfig.firestoreDatabaseId)
        : initializeFirestore(app, settings);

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
  }
} catch (error) {
  console.error("Firebase Firestore failing to initialize. App will run in Sandbox mode.", error);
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

export {
  auth,
  dbFirestore,
  googleProvider,
  noteClientFirestoreQuotaExceeded,
  clearClientFirestoreQuotaCooldown,
  isClientFirestoreQuotaCoolingDown,
  isFirestoreQuotaExceededError,
  FIRESTORE_QUOTA_UPGRADE_URL,
  getAuthHeaders,
};
