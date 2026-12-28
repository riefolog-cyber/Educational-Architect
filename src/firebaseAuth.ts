import { initializeApp, getApp, getApps, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth, GoogleAuthProvider } from "firebase/auth";
import firebaseConfig from "../firebase-applet-config.json";

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;

try {
  if (getApps().length === 0) {
    app = initializeApp(firebaseConfig);
  } else {
    app = getApp();
  }
  auth = getAuth(app);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({
    prompt: "select_account",
  });
} catch (error) {
  console.error("Firebase Auth failing to initialize. App will run in Sandbox mode.", error);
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
    console.warn("Impossibile ottenere token auth Firebase:", err instanceof Error ? err.message : String(err));
    return {};
  }
}

export { app, auth, googleProvider, firebaseConfig };
