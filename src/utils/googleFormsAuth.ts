import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import { auth as mainAppAuth } from "../firebase";

const GOOGLE_FORMS_SCOPES = [
  "https://www.googleapis.com/auth/forms.body.readonly",
] as const;

const FORMS_SECONDARY_APP_NAME = "google-forms-oauth";
// Google OAuth access tokens expire after ~60 min; invalidate proactively at 50 min
// to avoid mid-import 401 errors during long teacher sessions.
const FORMS_TOKEN_TTL_MS = 50 * 60 * 1000;

let formsSecondaryAuth: Auth | null = null;
let cachedFormsAccessToken: string | null = null;
let cachedFormsAccountEmail: string | null = null;
let cachedFormsTokenExpiresAt = 0;
let mainAuthCleanupBound = false;

/**
 * Uses an isolated secondary Firebase Auth instance with in-memory persistence
 * so signing in to grant read-only Google Forms access:
 *  1. NEVER fires onAuthStateChanged on the main app auth (keeps TeacherDashboard
 *     and GoogleFormsImportModal mounted and preserves the teacher's active session);
 *  2. Lets a teacher signed in with a school account pick their personal Google
 *     account specifically for reading a Google Form without logging out.
 */
function getFormsAuthInstance(): Auth {
  if (formsSecondaryAuth) return formsSecondaryAuth;
  const existing = getApps().find((a) => a.name === FORMS_SECONDARY_APP_NAME);
  const formsApp: FirebaseApp = existing || initializeApp(firebaseConfig, FORMS_SECONDARY_APP_NAME);
  try {
    formsSecondaryAuth = initializeAuth(formsApp, {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    formsSecondaryAuth = getAuth(formsApp);
  }
  return formsSecondaryAuth;
}

function ensureMainAuthCleanupListener(): void {
  if (mainAuthCleanupBound || !mainAppAuth) return;
  mainAuthCleanupBound = true;
  onAuthStateChanged(mainAppAuth, (user) => {
    if (!user) {
      clearCachedGoogleFormsSession();
    }
  });
}

function buildGoogleFormsProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_FORMS_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: "select_account consent",
  });
  return provider;
}

export function getCachedGoogleFormsSession(): { accessToken: string; email: string } | null {
  ensureMainAuthCleanupListener();
  if (!cachedFormsAccessToken) return null;
  if (cachedFormsTokenExpiresAt > 0 && Date.now() >= cachedFormsTokenExpiresAt) {
    clearCachedGoogleFormsSession();
    return null;
  }
  return {
    accessToken: cachedFormsAccessToken,
    email: cachedFormsAccountEmail || formsSecondaryAuth?.currentUser?.email || "",
  };
}

export function clearCachedGoogleFormsSession(): void {
  cachedFormsAccessToken = null;
  cachedFormsAccountEmail = null;
  cachedFormsTokenExpiresAt = 0;
  if (formsSecondaryAuth?.currentUser) {
    void signOut(formsSecondaryAuth).catch(() => {});
  }
}

/**
 * Triggers client-side Google sign-in via an isolated in-memory Firebase Auth
 * popup requesting read-only access to Google Forms. The OAuth access token is
 * kept strictly in memory.
 */
export async function connectGoogleFormsAccount(): Promise<{ accessToken: string; email: string }> {
  ensureMainAuthCleanupListener();
  const formsAuth = getFormsAuthInstance();
  const provider = buildGoogleFormsProvider();
  const result = await signInWithPopup(formsAuth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken?.trim() || "";
  if (!accessToken) {
    throw new Error(
      "Google non ha concesso il permesso di lettura dei moduli. Riprova e lascia spuntata la casella Google Forms."
    );
  }
  const email = String(result.user?.email || "").trim();
  cachedFormsAccessToken = accessToken;
  cachedFormsAccountEmail = email;
  cachedFormsTokenExpiresAt = Date.now() + FORMS_TOKEN_TTL_MS;
  return { accessToken, email };
}
