import React, { useState, useEffect, useRef, Suspense } from "react";
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  signInWithRedirect,
  getRedirectResult,
  signOut
} from "firebase/auth";
import { 
  doc,
  getDoc
} from "firebase/firestore";
import { 
  GraduationCap, 
  BookOpen, 
  UserCheck, 
  Settings, 
  ShieldAlert, 
  LogIn,
  ChevronRight,
  HelpCircle,
  Smartphone,
  Globe,
  AlertCircle,
  ArrowRight,
  ArrowUp,
  X,
  KeyRound,
  Sun,
  Moon
} from "lucide-react";
import { applyAppTheme, readStoredTheme, THEME_STORAGE_KEY, type AppTheme } from "./utils/theme";

import HERO_STUDIO_IMG from "./assets/images/hero_swiss_academy.webp";
import EMBLEM_CREST_IMG from "./assets/images/emblem_cobalt_arch.webp";
import EDITORIAL_PRIVACY_IMG from "./assets/images/student_desk_focus.webp";

import {
  auth,
  googleProvider,
  dbFirestore,
  isClientFirestoreQuotaCoolingDown,
  isFirestoreQuotaExceededError,
  noteClientFirestoreQuotaExceeded,
} from "./firebase";
import { normalizeClassLabel } from "./utils/classGrouping";
import {
  saveScopedStudentClass,
  loadScopedStudentClass,
  loadScopedExamLock,
  isSharedPcSessionActive,
  setSharedPcSessionActive,
  wipeSharedPcStudentStorage,
  validateDirectStudentEmail,
} from "./utils/clientStorage";
import { PrivacyBannerBox } from "./components/PrivacyBannerBox";
import { ZeroPiiGuideCard } from "./components/ZeroPiiGuideCard";
import {
  buildZeroPiiSyntheticEmail,
  clearZeroPiiSessionCache,
  inferClassFromZeroPiiCode,
  isValidZeroPiiCode,
  normalizeZeroPiiCode,
} from "./utils/zeroPiiRoster";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { OfflineBanner } from "./components/OfflineBanner";
import { isAppleMobile } from "./utils";
import { withPromiseTimeout } from "./utils/networkResilience";
import {
  lazyWithRetry,
  isChunkOrModuleFetchError,
  isStaleReactInstanceError,
  triggerGuardedPageReload,
} from "./utils/lazyWithRetry";

// Code splitting: students load only the student bundle, teachers only the (much larger) dashboard bundle.
const StudentView = lazyWithRetry(() => import("./components/StudentView"), "student");
const TeacherDashboard = lazyWithRetry(() => import("./components/TeacherDashboard"), "teacher");
const PrivacyInfoModal = lazyWithRetry(() => import("./components/PrivacyInfoModal"), "privacy-modal");

// Helper to detect if user opened the link inside an in-app browser (WebView like WhatsApp, Classroom, etc.)
function checkIsInAppBrowser(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || navigator.vendor || (window as any).opera || "";
  return (
    /FBAN|FBAV|Instagram|WhatsApp|Line|Twitter|Snapchat|Kakaotalk|GSA|musical_ly|BytedanceWebview/i.test(ua) ||
    (ua.includes("wv") && ua.includes("Android")) ||
    (/iPhone|iPod|iPad/i.test(ua) && ua.includes("Mobile") && !ua.includes("Safari") && !ua.includes("CriOS"))
  );
}

// Fallback shown while the lazy role bundles load
function LoadingScreen() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-400">
      <div className="w-9 h-9 border-2 border-blue-500/25 border-t-blue-400 rounded-full animate-spin" />
      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Caricamento in corso…</p>
    </div>
  );
}

interface LazyBoundaryProps {
  children: React.ReactNode;
  onBack: () => void;
}

interface LazyBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class LazyModuleErrorBoundary extends React.Component<LazyBoundaryProps, LazyBoundaryState> {
  declare readonly props: LazyBoundaryProps;
  declare state: LazyBoundaryState;
  declare setState: (
    updater: Partial<LazyBoundaryState> | ((prev: LazyBoundaryState) => Partial<LazyBoundaryState>)
  ) => void;

  constructor(props: LazyBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): LazyBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "Errore di caricamento del modulo.",
    };
  }

  componentDidCatch(error: Error) {
    if (isStaleReactInstanceError(error) || isChunkOrModuleFetchError(error)) {
      triggerGuardedPageReload("ea_lazy_boundary_reload");
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="max-w-lg mx-auto my-12 bg-white/95 dark:bg-[#131820]/80 border border-amber-500/30 rounded-3xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-700 dark:text-amber-400">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Caricamento modulo interrotto
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Si è verificato un problema temporaneo nel scaricare questa sezione. Ricarica la pagina per ripristinare i file aggiornati.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Ricarica Pagina
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: "" });
                this.props.onBack();
              }}
              className="px-4 py-2.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              Torna alla Home
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  // Authentication states
  const [user, setUser] = useState<any>(null);
  const [role, setRole] = useState<"student" | "admin">("student");
  const [authLoading, setAuthLoading] = useState(true);
  const [roleChecking, setRoleChecking] = useState(false);
  const [authError, setAuthError] = useState("");
  const [roleError, setRoleError] = useState("");
  const [isPopupSigningIn, setIsPopupSigningIn] = useState(false);
  const [isRedirectSigningIn, setIsRedirectSigningIn] = useState(false);

  // Tab & Alternative login states
  const [loginTab, setLoginTab] = useState<"direct" | "zeropii" | "google">("direct");
  const [directName, setDirectName] = useState("");
  const [directSurname, setDirectSurname] = useState("");
  const [directClass, setDirectClass] = useState("");
  const [directEmail, setDirectEmail] = useState("");
  const [sharedPcMode, setSharedPcMode] = useState(() => isSharedPcSessionActive());
  const [directError, setDirectError] = useState("");
  const [zeroPiiCodeInput, setZeroPiiCodeInput] = useState("");
  const [zeroPiiClassInput, setZeroPiiClassInput] = useState("");
  const [zeroPiiPinInput, setZeroPiiPinInput] = useState("");
  const [zeroPiiError, setZeroPiiError] = useState("");
  const loginBoxRef = useRef<HTMLDivElement | null>(null);
  const [googleStudentClass, setGoogleStudentClass] = useState("");
  const [showWorkspaceAccordion, setShowWorkspaceAccordion] = useState(false);
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);
  const roleCheckSeqRef = useRef(0);

  const [activePane, setActivePane] = useState<"home" | "student" | "teacher">("home");
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [theme, setTheme] = useState<AppTheme>(() => readStoredTheme());
  const [inAppBrowserDetected, setInAppBrowserDetected] = useState(false);
  const [appleMobileDetected, setAppleMobileDetected] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [emblemImgFailed, setEmblemImgFailed] = useState(false);
  const [privacyImgFailed, setPrivacyImgFailed] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [urlInitialPin, setUrlInitialPin] = useState<string>("");

  useEffect(() => {
    applyAppTheme(theme, false);
  }, [theme]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && (e.newValue === "light" || e.newValue === "dark")) {
        setTheme(e.newValue);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "t") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        setTheme((prev) => {
          const next: AppTheme = prev === "dark" ? "light" : "dark";
          applyAppTheme(next, true);
          return next;
        });
      }
    };
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 560);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next: AppTheme = prev === "dark" ? "light" : "dark";
      applyAppTheme(next, true);
      return next;
    });
  };

  useEffect(() => {
    setInAppBrowserDetected(checkIsInAppBrowser());
    setAppleMobileDetected(isAppleMobile());

    // Optional classroom deep link (?pin=XYZ): strictly sanitize alphanumeric/dash/underscore PIN
    // and immediately remove it from the address bar so reloads never carry stale query state.
    try {
      const sp = new URLSearchParams(window.location.search);
      const rawPinParam = sp.get("pin");
      if (rawPinParam) {
        const cleanPinParam = rawPinParam.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 32);
        if (cleanPinParam) {
          setUrlInitialPin(cleanPinParam);
          setZeroPiiPinInput((prev) => prev || cleanPinParam);
        }
        sp.delete("pin");
        const nextQuery = sp.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${window.location.hash || ""}`;
        window.history.replaceState({}, "", nextUrl);
      }
    } catch {
      // Ignore URL manipulation restrictions in sandboxed environments
    }

    // Pre-fill student fields from previous session ONLY if not in shared PC mode
    if (!isSharedPcSessionActive()) {
      try {
        const savedName = localStorage.getItem("saved_student_name");
        const savedSurname = localStorage.getItem("saved_student_surname");
        const savedClass = localStorage.getItem("saved_student_class");
        const savedEmail = localStorage.getItem("saved_student_email");
        if (savedName) setDirectName(savedName);
        if (savedSurname) setDirectSurname(savedSurname);
        if (savedClass) setDirectClass(savedClass);
        if (savedEmail) setDirectEmail(savedEmail);
      } catch (e) {
        // Storage access blocked or restricted
      }
    }
  }, []);

  // Verify and Bootstrap user role function (fast & non-blocking for students)
  const checkUserRoleAndBootstrap = async (currentUser: any, forceRefresh = false) => {
    const seq = ++roleCheckSeqRef.current;
    const isStillCurrent = () =>
      roleCheckSeqRef.current === seq &&
      (!currentUser?.uid || !auth?.currentUser || auth.currentUser.uid === currentUser.uid);

    if (!currentUser) {
      setRole("student");
      setRoleChecking(false);
      return;
    }
    
    // 1. Fast check for hardcoded teachers
    const normalizedEmail = (currentUser?.email || "").trim().toLowerCase();
    const isHardcodedTeacher =
      normalizedEmail === "riefolo.giovanni@ferrarisfermiclass.it" ||
      normalizedEmail === "riefolog@gmail.com";

    if (isHardcodedTeacher) {
      if (isStillCurrent()) {
        setRole("admin");
        setRoleError("");
        setRoleChecking(false);
      }
      return;
    }

    // Default to student immediately so UI is responsive
    setRole("student");
    setRoleError("");

    // 2. Background check if teacher is listed in Firestore "docenti" (only for real authenticated Google accounts)
    if (
      dbFirestore &&
      currentUser?.email &&
      !currentUser?.isDirectAccess &&
      !currentUser?.isAnonymous &&
      auth?.currentUser?.uid &&
      auth.currentUser.uid === currentUser.uid
    ) {
      const roleCacheKey = `ea_role_cache_v1_${currentUser.uid}`;
      if (forceRefresh) {
        try {
          sessionStorage.removeItem(roleCacheKey);
        } catch {}
      } else {
        try {
          const cachedRaw = sessionStorage.getItem(roleCacheKey);
          if (cachedRaw) {
            const parsed = JSON.parse(cachedRaw);
            if (
              parsed &&
              parsed.email === normalizedEmail &&
              typeof parsed.ts === "number" &&
              Date.now() - parsed.ts < 60 * 60 * 1000 &&
              (parsed.role === "admin" || parsed.role === "student")
            ) {
              if (isStillCurrent()) {
                setRole(parsed.role);
                setRoleChecking(false);
              }
              return;
            }
          }
        } catch {}
      }

      if (isClientFirestoreQuotaCoolingDown()) {
        if (isStillCurrent()) setRoleChecking(false);
        return;
      }

      setRoleChecking(true);
      try {
        let isAuthorizedTeacher = false;
        let hitQuotaLimit = false;

        // firestore.rules isTeacher() authorizes docenti/{email.lower()} or docenti/{uid}
        const directIds = Array.from(
          new Set([normalizedEmail, String(currentUser.uid || "").trim()].filter(Boolean))
        );
        for (const docId of directIds) {
          if (!isStillCurrent()) return;
          try {
            const snap = await withPromiseTimeout(
              getDoc(doc(dbFirestore, "docenti", docId)),
              8_000,
              "Timeout verifica ruolo docente."
            );
            const snapRole = snap.data()?.role;
            if (snap.exists() && (snapRole === "admin" || snapRole === "teacher")) {
              isAuthorizedTeacher = true;
              break;
            }
          } catch (docErr: any) {
            if (isFirestoreQuotaExceededError(docErr)) {
              hitQuotaLimit = true;
              noteClientFirestoreQuotaExceeded();
              break;
            }
          }
        }

        if (isStillCurrent()) {
          const resolvedRole: "admin" | "student" = isAuthorizedTeacher ? "admin" : "student";
          if (resolvedRole === "admin") {
            setRole("admin");
          }
          if (!hitQuotaLimit) {
            try {
              sessionStorage.setItem(
                roleCacheKey,
                JSON.stringify({ email: normalizedEmail, role: resolvedRole, ts: Date.now() })
              );
            } catch {}
          }
        }
      } catch (e: any) {
        console.warn("Verifica ruolo docente secondario:", e);
        if (isFirestoreQuotaExceededError(e)) {
          noteClientFirestoreQuotaExceeded();
        } else if (isStillCurrent()) {
          setRoleError("Verifica temporaneamente non riuscita: se sei un docente abilitato, ricarica la pagina.");
        }
      } finally {
        if (roleCheckSeqRef.current === seq) {
          setRoleChecking(false);
        }
      }
    }
  };

  // Keep activePane aligned with auth & role (prevents stale teacher/student mounts after sign-out or role change)
  // AND immediately return locked students into StudentView on page reload so F5 can never escape a hard exam lock.
  useEffect(() => {
    if (!user && activePane !== "home") {
      setActivePane("home");
    } else if (activePane === "teacher" && role !== "admin") {
      setActivePane("home");
    } else if (user?.email && role !== "admin" && activePane === "home") {
      const activeLock = loadScopedExamLock(
        user.email,
        undefined,
        undefined,
        undefined,
        Boolean(user?.isSharedPc || isSharedPcSessionActive())
      );
      if (activeLock?.locked && activeLock.pin) {
        setActivePane("student");
      }
    }
  }, [user, role, activePane]);

  // Close Google Workspace troubleshooting modal with Escape key
  useEffect(() => {
    if (!showWorkspaceModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowWorkspaceModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showWorkspaceModal]);

  // Auth changed listener with redirect support & direct session recovery
  useEffect(() => {
    // Safety timeout: Ensure authLoading never blocks indefinitely
    const safetyTimer = setTimeout(() => {
      setAuthLoading(false);
    }, 2200);

    // 1. Check if student previously logged in via Direct Student Access (sessionStorage or localStorage)
    let hasSavedDirect = false;
    try {
      const savedDirect = isSharedPcSessionActive()
        ? sessionStorage.getItem("direct_student_user")
        : (sessionStorage.getItem("direct_student_user") || localStorage.getItem("direct_student_user"));
      if (savedDirect) {
        const parsed = JSON.parse(savedDirect);
        if (parsed?.email) {
          hasSavedDirect = true;
          setUser(parsed);
          setGoogleStudentClass(normalizeClassLabel(parsed.studentClass));
          setRole("student");
          setAuthLoading(false);
          clearTimeout(safetyTimer);
        }
      }
    } catch {
      try { sessionStorage.removeItem("direct_student_user"); } catch {}
      try { localStorage.removeItem("direct_student_user"); } catch {}
    }

    if (!auth) {
      setAuthLoading(false);
      clearTimeout(safetyTimer);
      return;
    }

    // 2. Handle redirect auth result (e.g. for mobile browsers)
    getRedirectResult(auth)
      .then((result) => {
        if (result?.user && !result.user.isAnonymous) {
          try {
            setSharedPcSessionActive(false);
            setSharedPcMode(false);
            sessionStorage.removeItem("direct_student_user");
            localStorage.removeItem("direct_student_user");
            localStorage.removeItem("saved_student_class");
          } catch {}
          setUser(result.user);
          setGoogleStudentClass(normalizeClassLabel(loadScopedStudentClass(result.user.email)));
          checkUserRoleAndBootstrap(result.user);
        }
      })
      .catch((err) => {
        console.error("Redirect Auth error:", err);
        handleAuthErrorMessage(err);
      });

    // 3. Main onAuthStateChanged listener (always registered so Google login works after direct student sign-out)
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      clearTimeout(safetyTimer);
      if (currentUser && !currentUser.isAnonymous) {
        setAuthLoading(true);
        try {
          setSharedPcSessionActive(false);
          setSharedPcMode(false);
          sessionStorage.removeItem("direct_student_user");
          localStorage.removeItem("direct_student_user");
          localStorage.removeItem("saved_student_class");
        } catch {}
        const scopedClass = normalizeClassLabel(loadScopedStudentClass(currentUser.email));
        setGoogleStudentClass(scopedClass);
        setUser(currentUser);
        await checkUserRoleAndBootstrap(currentUser);
      } else {
        // If not logged into Firebase, preserve direct student session if stored
        try {
          const currentDirect = isSharedPcSessionActive()
            ? sessionStorage.getItem("direct_student_user")
            : (sessionStorage.getItem("direct_student_user") || localStorage.getItem("direct_student_user"));
          if (currentDirect) {
            const parsedDirect = JSON.parse(currentDirect);
            if (!hasSavedDirect && parsedDirect?.email) {
              setUser(parsedDirect);
              setGoogleStudentClass(normalizeClassLabel(parsedDirect.studentClass));
              setRole("student");
            }
          } else {
            roleCheckSeqRef.current++;
            setUser(null);
            setGoogleStudentClass("");
            setRole("student");
            setRoleError("");
            setRoleChecking(false);
          }
        } catch {
          roleCheckSeqRef.current++;
          setUser(null);
          setGoogleStudentClass("");
          setRole("student");
          setRoleChecking(false);
        }
      }
      setAuthLoading(false);
    });

    return () => {
      clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, []);

  const handleAuthErrorMessage = (err: any) => {
    console.error("Google Auth failed:", err);
    const code = err.code || "";
    const msg = (err.message || "").toLowerCase();

    if (code === "auth/popup-blocked") {
      setAuthError(
        "Finestra pop-up bloccata dal browser del tuo telefono (Safari o Chrome mobile). Clicca sul pulsante 'Accedi con Reindirizzamento' qui sotto, oppure usa la scheda 'Accesso Diretto Studente'."
      );
    } else if (code === "auth/popup-closed-by-user") {
      setAuthError(
        "Finestra di accesso chiusa prima del termine. Riprova e seleziona il tuo account @ferrarisfermiclass.it."
      );
    } else if (code === "auth/cancelled-popup-request") {
      setAuthError(
        "Richiesta annullata: un'altra finestra di accesso era già aperta. Attendi qualche secondo e riprova."
      );
    } else if (
      code === "auth/admin-restricted-operation" ||
      msg.includes("admin") ||
      msg.includes("restricted") ||
      msg.includes("policy") ||
      msg.includes("blocked")
    ) {
      setAuthError(
        "⚠️ Accesso bloccato dalla policy d'istituto (Google Workspace for Education): l'amministratore della scuola ha restrizioni attive per gli account degli studenti minori di 18 anni. Puoi utilizzare subito la scheda 'Accesso Diretto Studente' inserendo la tua email @ferrarisfermiclass.it per svolgere il test senza blocchi!"
      );
    } else if (code === "auth/unauthorized-domain") {
      setAuthError(
        "Questo host non è inserito tra i domini autorizzati su Firebase. Puoi entrare subito usando la scheda 'Accesso Diretto Studente'."
      );
    } else if (code === "auth/network-request-failed") {
      setAuthError(
        "Errore di rete o Wi-Fi scolastico con restrizioni di rete. Prova con la rete dati cellulare o usa la scheda 'Accesso Diretto Studente'."
      );
    } else {
      setAuthError(err.message || "Errore durante l'autenticazione Google. Prova con l'Accesso Diretto Studente.");
    }
  };

  const handleSignInGoogle = async (useRedirect = false) => {
    setAuthError("");
    if (!auth || !googleProvider) {
      setAuthError("Servizi Firebase non configurati. Impossibile autenticare.");
      return;
    }

    if (inAppBrowserDetected && !useRedirect) {
      setAuthError(
        "Stai aprendo il link dentro WhatsApp o Classroom. Google blocca l'accesso nei browser interni (disallowed_useragent). Tocca i 3 puntini ⋮ in alto a destra e seleziona 'Apri in Chrome' o 'Apri in Safari', oppure usa la scheda 'Accesso Diretto Studente' per entrare subito."
      );
      return;
    }

    try {
      if (useRedirect) {
        setIsRedirectSigningIn(true);
        await signInWithRedirect(auth, googleProvider);
      } else {
        setIsPopupSigningIn(true);
        await signInWithPopup(auth, googleProvider);
      }
    } catch (err: any) {
      handleAuthErrorMessage(err);
    } finally {
      setIsPopupSigningIn(false);
      setIsRedirectSigningIn(false);
    }
  };

  // Direct student access with name, surname and school email
  const handleDirectStudentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setDirectError("");

    const nome = directName.trim().slice(0, 70);
    const cognome = directSurname.trim().slice(0, 70);
    const classe = normalizeClassLabel(directClass);
    let email = directEmail.trim().toLowerCase().replace(/\s+/g, "");

    if (!nome || !cognome) {
      setDirectError("Inserisci sia il nome che il cognome per identificare la prova.");
      return;
    }

    if (!classe || classe.length < 2) {
      setDirectError("Indica e dichiara obbligatoriamente la tua Classe / Sezione di appartenenza (es. 3A, 4B INF) per accedere.");
      return;
    }

    const emailCheck = validateDirectStudentEmail(email);
    if ("error" in emailCheck) {
      setDirectError(emailCheck.error);
      return;
    }
    email = emailCheck.email;

    const studentUser = {
      displayName: `${nome} ${cognome} (${classe})`,
      email: email,
      studentClass: classe,
      isDirectAccess: true,
      isSharedPc: sharedPcMode,
      ...(urlInitialPin ? { initialPin: urlInitialPin } : {}),
    };

    try {
      setSharedPcSessionActive(sharedPcMode);
      sessionStorage.setItem("direct_student_user", JSON.stringify(studentUser));
      if (sharedPcMode) {
        localStorage.removeItem("direct_student_user");
        localStorage.removeItem("saved_student_name");
        localStorage.removeItem("saved_student_surname");
        localStorage.removeItem("saved_student_class");
        localStorage.removeItem("saved_student_email");
        saveScopedStudentClass(email, classe, null, sessionStorage, true);
      } else {
        localStorage.setItem("direct_student_user", JSON.stringify(studentUser));
        localStorage.setItem("saved_student_name", nome);
        localStorage.setItem("saved_student_surname", cognome);
        localStorage.setItem("saved_student_class", classe);
        saveScopedStudentClass(email, classe);
        localStorage.setItem("saved_student_email", email);
      }
    } catch (e) {
      // Storage access blocked or restricted
    }

    // Clear any stale Google Auth session on shared PCs before entering StudentView
    // so request.auth.token.email never conflicts with direct-access writes in Firestore rules.
    if (auth?.currentUser) {
      try {
        await Promise.race([
          signOut(auth),
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]);
      } catch {
        // Non-blocking fallback
      }
    }

    setDirectClass(classe);
    setGoogleStudentClass(classe);
    setUser(studentUser);
    setRole("student");
    setActivePane("student");
  };

  // Optional Zero-PII Two-Domain student access: anonymous code + class only (zero name/email in cloud)
  const handleZeroPiiStudentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setZeroPiiError("");

    const cleanCode = normalizeZeroPiiCode(zeroPiiCodeInput);
    const inferredClass = inferClassFromZeroPiiCode(cleanCode);
    const classe = normalizeClassLabel(zeroPiiClassInput || inferredClass);
    const initialPin = zeroPiiPinInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 40);

    if (!isValidZeroPiiCode(cleanCode)) {
      setZeroPiiError("Inserisci il Codice Anonimo assegnato dal docente (es. 3B-02).");
      return;
    }

    if (!classe || classe.length < 2) {
      setZeroPiiError("Indica la tua Classe / Sezione (es. 3B) per il raggruppamento nel registro.");
      return;
    }

    const syntheticEmail = buildZeroPiiSyntheticEmail(cleanCode);
    const studentUser = {
      displayName: `Studente ${cleanCode}`,
      email: syntheticEmail,
      studentClass: classe,
      isDirectAccess: true,
      isZeroPii: true,
      zeroPiiCode: cleanCode,
      initialPin,
      isSharedPc: true,
    };

    try {
      // Zero-PII sessions never persist PII or identity in localStorage
      setSharedPcSessionActive(true);
      sessionStorage.setItem("direct_student_user", JSON.stringify(studentUser));
      localStorage.removeItem("direct_student_user");
      saveScopedStudentClass(syntheticEmail, classe, null, sessionStorage, true);
    } catch {
      // Storage access restricted
    }

    if (auth?.currentUser) {
      try {
        await Promise.race([
          signOut(auth),
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]);
      } catch {
        // Non-blocking fallback
      }
    }

    setZeroPiiCodeInput(cleanCode);
    setZeroPiiClassInput(classe);
    setGoogleStudentClass(classe);
    setUser(studentUser);
    setRole("student");
    setActivePane("student");
  };

  const handleSignOut = async () => {
    roleCheckSeqRef.current++;
    setRoleChecking(false);
    wipeSharedPcStudentStorage();
    clearZeroPiiSessionCache();
    try {
      const keysToClear: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith("ea_role_cache_v1_")) keysToClear.push(k);
      }
      keysToClear.forEach((k) => sessionStorage.removeItem(k));
    } catch {}
    setSharedPcMode(false);
    setDirectName("");
    setDirectSurname("");
    setDirectClass("");
    setDirectEmail("");
    setDirectError("");
    setZeroPiiCodeInput("");
    setZeroPiiClassInput("");
    setZeroPiiPinInput("");
    setZeroPiiError("");
    setAuthError("");
    setRoleError("");

    if (auth) {
      try {
        await signOut(auth);
      } catch (e) {
        console.warn("SignOut error:", e);
      }
    }
    setUser(null);
    setGoogleStudentClass("");
    setRole("student");
    setActivePane("home");
  };

  const scrollToSection = (sectionId: string) => {
    if (activePane !== "home") {
      setActivePane("home");
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
      return;
    }
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollToAccessPanel = () => {
    if (activePane !== "home") {
      setActivePane("home");
      setTimeout(() => {
        loginBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 80);
      return;
    }
    loginBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="min-h-screen flex flex-col justify-between text-slate-900 dark:text-[#F1F5F9]">
      <a href="#main-content" className="ea-skip-link">
        Salta al contenuto principale
      </a>

      {/* Strict Three-Zone Top Bar Contract */}
      <header className="w-full border-b border-[#DCE2EC] dark:border-slate-400/[0.14] bg-[#F7F8FA]/88 dark:bg-[#0C0F14]/88 backdrop-blur-md sticky top-0 z-40">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActivePane("home")}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer group"
          >
            {!emblemImgFailed ? (
              <img
                src={EMBLEM_CREST_IMG}
                alt="Emblema Educational Architect"
                width={32}
                height={32}
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setEmblemImgFailed(true)}
                className="w-8 h-8 rounded-lg object-cover ring-1 ring-blue-700/25 dark:ring-blue-400/30 shrink-0"
              />
            ) : (
              <span className="w-8 h-8 rounded-lg bg-white dark:bg-[#131820] border border-blue-600/30 flex items-center justify-center text-blue-700 dark:text-blue-400 shrink-0">
                <GraduationCap className="w-4 h-4" />
              </span>
            )}
            <span className="font-display font-semibold text-base sm:text-lg tracking-tight text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-300 transition-colors whitespace-nowrap shrink-0">
              Educational Architect
            </span>
          </button>

          {/* Zone 2: 4 concise single-line text nav links */}
          <nav
            aria-label="Navigazione principale"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            <button
              type="button"
              onClick={() => scrollToSection("piattaforma-hero")}
              className="hover:text-slate-900 dark:hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Piattaforma
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("guida-zeropii")}
              className="hover:text-slate-900 dark:hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Pseudonimizzazione
            </button>
            <button
              type="button"
              onClick={() => setShowPrivacyModal(true)}
              className="hover:text-slate-900 dark:hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => setShowWorkspaceModal(true)}
              className="hover:text-slate-900 dark:hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Assistenza
            </button>
          </nav>

          {/* Zone 3: Compact Theme Toggle + Single Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Passa al tema chiaro (Alt+T)" : "Passa al tema scuro (Alt+T)"}
              title={theme === "dark" ? "Passa al tema chiaro (Alt+T)" : "Passa al tema scuro (Alt+T)"}
              className="w-9 h-9 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07] transition-colors inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-300" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-700" />
              )}
            </button>
            {!user ? (
              <button
                type="button"
                onClick={scrollToAccessPanel}
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-500 dark:hover:bg-blue-400 text-white font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Accedi
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignOut}
                className="px-4 py-2 rounded-lg bg-white dark:bg-[#1B222D] hover:bg-[#EEF1F6] dark:hover:bg-[#242D3B] text-slate-800 dark:text-slate-200 border border-[#DCE2EC] dark:border-slate-400/[0.16] font-medium text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Disconnetti
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Primary Workspace Container */}
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 flex-1 flex flex-col justify-start">
        {authLoading ? (
          <div className="max-w-md mx-auto my-16 p-10 text-center select-none ea-surface rounded-2xl">
            <div className="w-9 h-9 rounded-full border-2 border-[#DCE2EC] dark:border-white/10 border-t-blue-500 animate-spin mx-auto mb-4" />
            <p className="text-sm text-slate-700 dark:text-slate-300">Avvio della piattaforma scolastica…</p>
          </div>
        ) : (
          <main id="main-content" className="w-full flex-1 flex flex-col justify-start outline-none" tabIndex={-1}>
              {/* Context A: Welcome Home & Access Workstation */}
              {activePane === "home" && (
                <div
                  key="home"
                  className="w-full space-y-10 animate-fadeIn"
                >
                  {/* Alerts Stack (Browser / Mobile / Auth Errors) */}
                  {(inAppBrowserDetected || (appleMobileDetected && !inAppBrowserDetected) || authError) && (
                    <div className="space-y-3">
                      {inAppBrowserDetected && (
                        <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-500/35 p-4 rounded-2xl text-left text-xs leading-relaxed text-amber-900 dark:text-amber-100 space-y-2">
                          <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-300">
                            <Smartphone className="w-4 h-4 shrink-0" />
                            <span>Browser interno rilevato (WhatsApp o Classroom)</span>
                          </div>
                          <p className="text-amber-900 dark:text-amber-100/90">
                            Google blocca l&apos;accesso OAuth nei browser interni (errore <i>disallowed_useragent</i>). Tocca i tre puntini <b>⋮</b> in alto a destra e scegli <b>Apri in Chrome</b> o <b>Apri in Safari</b>, oppure usa la scheda <b>Studente</b> qui sotto.
                          </p>
                        </div>
                      )}

                      {appleMobileDetected && !inAppBrowserDetected && (
                        <div className="bg-rose-50/90 dark:bg-rose-950/40 border border-rose-500/30 p-4 rounded-2xl text-left text-xs leading-relaxed text-rose-900 dark:text-rose-100 space-y-2">
                          <div className="flex items-center gap-2 font-semibold text-rose-800 dark:text-rose-200">
                            <Smartphone className="w-4 h-4 shrink-0" />
                            <span>Indicazioni per iPhone e iPad su Safari</span>
                          </div>
                          <p className="text-rose-900 dark:text-rose-100/90">
                            Se Safari blocca l&apos;accesso Google, disattiva <b>Impedisci tracciamento tra siti</b> in <i>Impostazioni &rarr; Safari</i>, usa Chrome per iOS oppure accedi direttamente con la scheda <b>Studente</b>.
                          </p>
                        </div>
                      )}

                      {authError && (
                        <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-500/35 p-4 rounded-2xl text-left text-xs leading-relaxed text-rose-900 dark:text-rose-100 space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <p className="font-semibold flex items-center gap-2 text-rose-700 dark:text-rose-300">
                              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-700 dark:text-rose-400" />
                              <span>Avviso autenticazione Google</span>
                            </p>
                            <button
                              type="button"
                              onClick={() => setAuthError("")}
                              className="text-rose-700 dark:text-rose-300 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
                              aria-label="Chiudi avviso"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <p className="text-rose-900 dark:text-rose-100/90">{authError}</p>
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setAuthError("");
                                setLoginTab("direct");
                              }}
                              className="text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                            >
                              Passa ad Accesso Studente
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Full-Width 2-Column Editorial Hero Split */}
                  <section
                    id="piattaforma-hero"
                    className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch"
                  >
                    {/* Left Column: Editorial Thesis + Contemporary Study Photography */}
                    <div className="lg:col-span-7 flex flex-col justify-between gap-7 text-left">
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                          <span className="text-blue-700 dark:text-blue-300 font-semibold">I.I.S. Ferraris Fermi, Verona</span>
                          <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                          <span>Prof. Giovanni Riefolo</span>
                          <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                          <span>Valutazione scolastica</span>
                        </div>

                        <h1 className="font-display font-semibold tracking-[-0.025em] text-slate-900 dark:text-white text-[clamp(2.2rem,3.8vw,3.45rem)] leading-[1.06] max-w-2xl">
                          Valutazione scolastica, progettata con rigore.
                        </h1>

                        <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed max-w-[60ch]">
                          Un laboratorio didattico pensato per l&apos;aula reale: pianifica e somministra{" "}
                          <strong className="text-slate-900 dark:text-white font-semibold">Quiz</strong> e{" "}
                          <strong className="text-slate-900 dark:text-white font-semibold">Workbook</strong>, accompagna l&apos;autovalutazione
                          metacognitiva degli studenti e mantieni il pieno controllo umano su ogni voto, nel rispetto del{" "}
                          D.M. 215/2026.
                        </p>
                      </div>

                      {/* Bespoke Swiss-Academic Architectural Studio Visual with Measured Scrim */}
                      <div className="relative rounded-2xl overflow-hidden border border-[#DCE2EC] dark:border-slate-400/[0.14] bg-[#131820] min-h-[250px] sm:min-h-[310px] lg:flex-1 shadow-[0_18px_42px_-24px_rgba(15,23,42,0.3)] dark:shadow-[0_22px_50px_-24px_rgba(0,0,0,0.78)]">
                        {!heroImgFailed ? (
                          <img
                            src={HERO_STUDIO_IMG}
                            alt="Scrivania architettonica in pietra e grafite con registro di valutazione, volumi blu cobalto e penna in acciaio spazzolato"
                            width={1280}
                            height={720}
                            decoding="async"
                            fetchPriority="high"
                            referrerPolicy="no-referrer"
                            onError={() => setHeroImgFailed(true)}
                            className="w-full h-full object-cover object-center lg:absolute lg:inset-0"
                          />
                        ) : (
                          <div className="w-full h-full min-h-[260px] flex flex-col items-center justify-center gap-3 bg-[#131820] p-8 text-center">
                            <GraduationCap className="w-10 h-10 text-blue-400/75" />
                            <p className="font-display text-lg font-semibold text-white">
                              Laboratorio di autovalutazione
                            </p>
                          </div>
                        )}
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-[#0C0F14]/90 via-[#0C0F14]/34 to-transparent"
                        />
                        <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-sm font-display font-semibold text-white tracking-tight">
                              Laboratorio di autovalutazione
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-200/90">
                              <span>Quiz e Workbook</span>
                              <span aria-hidden="true" className="text-blue-300/70">·</span>
                              <span>Tutela anti-copia calibrata</span>
                              <span aria-hidden="true" className="text-blue-300/70">·</span>
                              <span>Correzione in cieco &amp; Pseudonimizzazione</span>
                            </div>
                          </div>
                          <div className="shrink-0">
                            <PWAInstallButton />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Right Column: Single-Elevation Access Workstation / Signed-In Switchboard */}
                    <div
                      ref={loginBoxRef}
                      className="lg:col-span-5 ea-surface rounded-2xl p-6 sm:p-7 flex flex-col justify-between text-left"
                    >
                      {!user ? (
                        <div className="space-y-5 flex-1 flex flex-col">
                          <div className="space-y-1.5">
                            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
                              Accesso alla piattaforma
                            </h2>
                            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-slate-400">
                              <span>Istituto Ferraris Fermi</span>
                              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                              <span className="font-mono text-blue-700 dark:text-blue-400">@ferrarisfermiclass.it</span>
                            </div>
                          </div>

                          {/* Segmented Mode Selector */}
                          <div
                            role="tablist"
                            aria-label="Modalità di accesso"
                            className="flex items-center p-1 bg-[#EEF1F6] dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl gap-1"
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={loginTab === "direct"}
                              onClick={() => setLoginTab("direct")}
                              className={`flex-1 py-2 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                loginTab === "direct"
                                  ? "bg-white dark:bg-[#242D3B] text-slate-900 dark:text-white border border-[#DCE2EC] dark:border-white/[0.1] shadow-xs"
                                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent"
                              }`}
                            >
                              <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              <span>Studente</span>
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={loginTab === "zeropii"}
                              onClick={() => setLoginTab("zeropii")}
                              className={`shrink-0 py-2 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                loginTab === "zeropii"
                                  ? "bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/35"
                                  : "text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 border border-transparent"
                              }`}
                              title="Accesso con solo Codice Anonimo (zero nomi/email nel cloud)"
                            >
                              <KeyRound className="w-3.5 h-3.5 shrink-0" />
                              <span>Pseudonimizzazione</span>
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={loginTab === "google"}
                              onClick={() => setLoginTab("google")}
                              className={`flex-1 py-2 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                loginTab === "google"
                                  ? "bg-white dark:bg-[#242D3B] text-slate-900 dark:text-white border border-[#DCE2EC] dark:border-white/[0.1] shadow-xs"
                                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent"
                              }`}
                            >
                              <Globe className="w-3.5 h-3.5 shrink-0" />
                              <span>Docente</span>
                            </button>
                          </div>

                          {/* Tab 1: Direct Student Access */}
                          {loginTab === "direct" && (
                            <form onSubmit={handleDirectStudentLogin} className="space-y-4 flex-1 flex flex-col justify-between">
                              <div className="space-y-3.5">
                                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                  Accesso immediato senza blocchi OAuth per tutti gli studenti: inserisci nome, cognome, classe ed email scolastica.
                                </p>

                                {directError && (
                                  <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-500/30 rounded-xl text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700 dark:text-rose-400" />
                                    <span>{directError}</span>
                                  </div>
                                )}

                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                  <div>
                                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                                      Nome
                                    </label>
                                    <input
                                      type="text"
                                      aria-label="Nome dello studente"
                                      required
                                      maxLength={70}
                                      autoComplete="given-name"
                                      value={directName}
                                      onChange={(e) => {
                                        setDirectName(e.target.value);
                                        if (directError) setDirectError("");
                                      }}
                                      placeholder="Marco"
                                      className="w-full px-3 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400 rounded-xl text-slate-900 dark:text-white text-sm outline-none transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-600"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                                      Cognome
                                    </label>
                                    <input
                                      type="text"
                                      aria-label="Cognome dello studente"
                                      required
                                      maxLength={70}
                                      autoComplete="family-name"
                                      value={directSurname}
                                      onChange={(e) => {
                                        setDirectSurname(e.target.value);
                                        if (directError) setDirectError("");
                                      }}
                                      placeholder="Rossi"
                                      className="w-full px-3 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400 rounded-xl text-slate-900 dark:text-white text-sm outline-none transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-600"
                                    />
                                  </div>
                                  <div className="col-span-2 sm:col-span-1">
                                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                                      Classe
                                    </label>
                                    <input
                                      type="text"
                                      aria-label="Classe dello studente"
                                      required
                                      maxLength={40}
                                      autoCapitalize="characters"
                                      autoCorrect="off"
                                      spellCheck={false}
                                      value={directClass}
                                      onChange={(e) => {
                                        setDirectClass(e.target.value);
                                        if (directError) setDirectError("");
                                      }}
                                      onBlur={() => {
                                        const norm = normalizeClassLabel(directClass);
                                        if (norm) setDirectClass(norm);
                                      }}
                                      placeholder="3B"
                                      className="w-full px-3 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400 rounded-xl text-slate-900 dark:text-white text-sm font-mono uppercase outline-none transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-600"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                      Email scolastica
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const rawPrefix = directEmail.split("@")[0].replace(/\s+/g, "").toLowerCase();
                                        if (rawPrefix) {
                                          setDirectEmail(`${rawPrefix}@ferrarisfermiclass.it`);
                                          if (directError) setDirectError("");
                                          return;
                                        }
                                        const slug = (s: string) =>
                                          s
                                            .normalize("NFD")
                                            .replace(/[\u0300-\u036f]/g, "")
                                            .toLowerCase()
                                            .replace(/[^a-z0-9]/g, "");
                                        const n = slug(directName);
                                        const c = slug(directSurname);
                                        if (n && c) {
                                          setDirectEmail(`${n}.${c}@ferrarisfermiclass.it`);
                                          if (directError) setDirectError("");
                                        } else {
                                          setDirectError("Scrivi prima il nome utente o compila Nome e Cognome, poi completa il dominio.");
                                        }
                                      }}
                                      className="text-[11px] font-mono text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 underline underline-offset-2 transition-colors cursor-pointer"
                                    >
                                      + @ferrarisfermiclass.it
                                    </button>
                                  </div>
                                  <input
                                    type="text"
                                    aria-label="Email scolastica dello studente"
                                    inputMode="email"
                                    autoComplete="email"
                                    autoCapitalize="none"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    required
                                    value={directEmail}
                                    onChange={(e) => {
                                      setDirectEmail(e.target.value);
                                      if (directError) setDirectError("");
                                    }}
                                    placeholder="mario.rossi@ferrarisfermiclass.it"
                                    className="w-full px-3 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400 rounded-xl text-slate-900 dark:text-white text-sm font-mono outline-none transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-600"
                                  />
                                </div>

                                <label className="flex items-start gap-2.5 py-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={sharedPcMode}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      setSharedPcMode(checked);
                                      setSharedPcSessionActive(checked);
                                      if (checked) {
                                        try {
                                          localStorage.removeItem("direct_student_user");
                                          localStorage.removeItem("saved_student_name");
                                          localStorage.removeItem("saved_student_surname");
                                          localStorage.removeItem("saved_student_class");
                                          localStorage.removeItem("saved_student_email");
                                        } catch {}
                                      }
                                    }}
                                    className="mt-0.5 rounded accent-blue-500 cursor-pointer"
                                  />
                                  <span className="leading-relaxed">
                                    <strong className="text-slate-900 dark:text-white font-medium">Computer condiviso:</strong> non ricordare nome, classe o sessione alla chiusura della scheda.
                                  </span>
                                </label>
                              </div>

                              <button
                                type="submit"
                                className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all"
                              >
                                <span>Entra come studente</span>
                                <ArrowRight className="w-4 h-4" />
                              </button>
                            </form>
                          )}

                          {/* Tab 2: Optional Zero-PII Anonymous Code Access */}
                          {loginTab === "zeropii" && (
                            <form onSubmit={handleZeroPiiStudentLogin} className="space-y-4 flex-1 flex flex-col justify-between">
                              <div className="space-y-3.5">
                                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                  Usa il codice del talloncino consegnato dal docente (es.{" "}
                                  <code className="font-mono font-semibold text-blue-700 dark:text-blue-300">3B-02</code>): nessun nome o email viene mai salvato nel cloud.
                                </p>

                                {zeroPiiError && (
                                  <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-500/30 rounded-xl text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700 dark:text-rose-400" />
                                    <span>{zeroPiiError}</span>
                                  </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-xs font-medium text-blue-700 dark:text-blue-300 mb-1.5">
                                      Codice anonimo
                                    </label>
                                    <input
                                      type="text"
                                      aria-label="Codice anonimo studente"
                                      required
                                      maxLength={24}
                                      autoCapitalize="characters"
                                      autoCorrect="off"
                                      spellCheck={false}
                                      value={zeroPiiCodeInput}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        setZeroPiiCodeInput(raw);
                                        const inferred = inferClassFromZeroPiiCode(raw);
                                        if (inferred) setZeroPiiClassInput(inferred);
                                        if (zeroPiiError) setZeroPiiError("");
                                      }}
                                      placeholder="3B-02"
                                      className="w-full px-3 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-blue-500/35 focus:border-blue-400 rounded-xl text-slate-900 dark:text-white text-sm font-mono uppercase tracking-wider outline-none transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-600"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                                      Classe / Sezione
                                    </label>
                                    <input
                                      type="text"
                                      aria-label="Classe o sezione per accesso anonimo"
                                      required
                                      maxLength={40}
                                      autoCapitalize="characters"
                                      autoCorrect="off"
                                      spellCheck={false}
                                      value={zeroPiiClassInput}
                                      onChange={(e) => {
                                        setZeroPiiClassInput(e.target.value);
                                        if (zeroPiiError) setZeroPiiError("");
                                      }}
                                      onBlur={() => {
                                        const norm = normalizeClassLabel(zeroPiiClassInput);
                                        if (norm) setZeroPiiClassInput(norm);
                                      }}
                                      placeholder="3B"
                                      className="w-full px-3 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400 rounded-xl text-slate-900 dark:text-white text-sm font-mono uppercase outline-none transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-600"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                                    PIN verifica alla LIM <span className="text-slate-500 font-normal">(opzionale)</span>
                                  </label>
                                  <input
                                    type="text"
                                    aria-label="PIN verifica alla LIM (opzionale)"
                                    maxLength={40}
                                    autoCapitalize="characters"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    value={zeroPiiPinInput}
                                    onChange={(e) => setZeroPiiPinInput(e.target.value)}
                                    placeholder="K7M2P9"
                                    className="w-full px-3 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400 rounded-xl text-slate-900 dark:text-white text-sm font-mono uppercase tracking-widest outline-none transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-600"
                                  />
                                </div>

                                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                                  La protezione computer condiviso è sempre attiva: alla chiusura della scheda non rimane alcun dato sul dispositivo.
                                </p>
                              </div>

                              <button
                                type="submit"
                                className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all"
                              >
                                <span>Entra con codice anonimo</span>
                                <ArrowRight className="w-4 h-4" />
                              </button>
                            </form>
                          )}

                          {/* Tab 3: Teacher / Google Workspace Access */}
                          {loginTab === "google" && (
                            <div className="space-y-4 flex-1 flex flex-col justify-between">
                              <div className="space-y-3.5">
                                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                  Accedi con il tuo account Google istituzionale per aprire la Dashboard Docente, gestire sessioni live e consultare il registro voti.
                                </p>

                                <button
                                  type="button"
                                  onClick={() => handleSignInGoogle(false)}
                                  disabled={isPopupSigningIn || isRedirectSigningIn}
                                  className="w-full py-3 px-4 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 disabled:opacity-60 active:scale-[0.99] text-white dark:text-[#0C0F14] font-semibold text-sm rounded-xl flex items-center justify-center gap-2.5 cursor-pointer transition-all"
                                >
                                  {isPopupSigningIn ? (
                                    <>
                                      <div className="w-4 h-4 rounded-full border-2 border-slate-200 dark:border-[#0C0F14] border-t-transparent animate-spin" />
                                      <span>Connessione a Google…</span>
                                    </>
                                  ) : (
                                    <>
                                      <LogIn className="w-4 h-4 shrink-0" />
                                      <span>Accedi con Google</span>
                                    </>
                                  )}
                                </button>

                                <div className="pt-3 border-t border-[#DCE2EC] dark:border-white/[0.08] space-y-2">
                                  <p className="text-xs text-slate-600 dark:text-slate-400">
                                    Su smartphone o con pop-up bloccati usa l&apos;accesso diretto:
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => handleSignInGoogle(true)}
                                    disabled={isPopupSigningIn || isRedirectSigningIn}
                                    className="w-full py-2.5 px-4 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-[#242D3B] disabled:opacity-60 text-slate-800 dark:text-slate-200 border border-[#DCE2EC] dark:border-white/[0.1] font-medium text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
                                  >
                                    {isRedirectSigningIn ? (
                                      <>
                                        <div className="w-3.5 h-3.5 rounded-full border-2 border-blue-400 border-t-transparent animate-spin" />
                                        <span>Reindirizzamento…</span>
                                      </>
                                    ) : (
                                      <>
                                        <Smartphone className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                                        <span>Accedi con reindirizzamento (mobile)</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Troubleshooting Footer Links inside Access Workstation */}
                          <div className="pt-4 mt-2 border-t border-[#DCE2EC] dark:border-white/[0.08] space-y-2.5">
                            <button
                              type="button"
                              onClick={() => setShowWorkspaceAccordion((prev) => !prev)}
                              aria-expanded={showWorkspaceAccordion}
                              className="w-full text-left text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                            >
                              <span>Problemi di accesso con Google Workspace?</span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {showWorkspaceAccordion ? "Chiudi" : "Leggi"}
                              </span>
                            </button>

                            {showWorkspaceAccordion && (
                              <div className="pt-2 space-y-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed border-t border-slate-200/80 dark:border-white/[0.06] animate-fadeIn">
                                <p>
                                  <strong className="text-slate-800 dark:text-slate-200">Nessun limite di accessi:</strong> la piattaforma gestisce classi intere in simultanea.
                                </p>
                                <p>
                                  <strong className="text-slate-800 dark:text-slate-200">Policy minori (&lt;18 anni):</strong> Google Workspace blocca spesso l&apos;accesso OAuth agli alunni minorenni; la scheda <strong className="text-blue-700 dark:text-blue-300">Studente</strong> o <strong className="text-blue-700 dark:text-blue-300">Pseudonimizzazione</strong> aggira subito il blocco.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setShowWorkspaceModal(true)}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer pt-1"
                                >
                                  <HelpCircle className="w-3.5 h-3.5" />
                                  <span>Apri la diagnostica completa</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        /* Signed-In Role Switchboard inside Right Column */
                        <div className="space-y-6 flex-1 flex flex-col justify-between">
                          <div className="space-y-4">
                            <div className="pb-4 border-b border-[#DCE2EC] dark:border-white/[0.08] space-y-1">
                              <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                                <UserCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                                <span>Sessione attiva</span>
                              </p>
                              <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white truncate">
                                {user.displayName || "Utente Scolastico"}
                              </h2>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                                <span className="font-mono text-blue-700 dark:text-blue-300 truncate max-w-[260px]">
                                  {user.isZeroPii && user.zeroPiiCode ? `Pseudonimizzazione · ${user.zeroPiiCode}` : user.email}
                                </span>
                                <span aria-hidden="true" className="text-slate-600">·</span>
                                <span>{role === "admin" ? "Docente" : "Studente"}</span>
                              </div>
                            </div>

                            {/* Role 1: Student Workspace */}
                            <div className="space-y-3 pb-4 border-b border-[#DCE2EC] dark:border-white/[0.08]">
                              <div className="flex items-center gap-2.5">
                                <BookOpen className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
                                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">Area Studente</h3>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                Inserisci il PIN della verifica proiettato alla LIM, svolgi la prova protetta e consulta i tuoi esiti.
                              </p>
                              <button
                                type="button"
                                onClick={() => setActivePane("student")}
                                className={`w-full py-2.5 px-4 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                                  role === "admin"
                                    ? "bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-[#242D3B] text-slate-900 dark:text-white border border-[#DCE2EC] dark:border-white/[0.1]"
                                    : "bg-blue-600 hover:bg-blue-500 text-white"
                                }`}
                              >
                                <span>Apri Area Studente</span>
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Role 2: Teacher Dashboard */}
                            <div className="space-y-3">
                              <div className="flex items-center gap-2.5">
                                <Settings className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">Area Docente</h3>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                Configura prove, monitora l&apos;aula live, gestisci i registri di pseudonimizzazione e convalida i voti.
                              </p>

                              {role === "admin" ? (
                                <button
                                  type="button"
                                  onClick={() => setActivePane("teacher")}
                                  className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
                                >
                                  <span>Apri Dashboard Docente</span>
                                  <ChevronRight className="w-4 h-4" />
                                </button>
                              ) : (
                                <div className="space-y-2.5 pt-1">
                                  <p className="text-xs text-slate-600 dark:text-slate-400">
                                    Accesso riservato ai docenti autorizzati dell&apos;istituto.
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => checkUserRoleAndBootstrap(user, true)}
                                    disabled={roleChecking}
                                    className="w-full py-2 px-3 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-[#242D3B] text-blue-700 dark:text-blue-300 border border-blue-500/25 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 transition-colors"
                                  >
                                    {roleChecking ? (
                                      <>
                                        <div className="w-3.5 h-3.5 rounded-full border border-blue-400 border-t-transparent animate-spin" />
                                        <span>Verifica autorizzazione…</span>
                                      </>
                                    ) : (
                                      <span>Verifica profilo docente</span>
                                    )}
                                  </button>
                                  {roleError && (
                                    <p className="text-[11px] text-amber-700 dark:text-amber-300/90 leading-relaxed">
                                      Attendi qualche secondo per la propagazione dei permessi e riprova.
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Full-Width 3-Pillar Editorial Architecture Strip (Hairline-Divided, Zero Nested Cards) */}
                  <section
                    aria-label="Architettura didattica della piattaforma"
                    className="pt-8 border-t border-[#DCE2EC] dark:border-slate-400/[0.14] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#DCE2EC] dark:divide-slate-400/[0.14]"
                  >
                    <div className="pb-5 md:pb-0 md:pr-7 space-y-1.5">
                      <p className="font-mono text-xs text-blue-700 dark:text-blue-300 font-medium">01 · Aula reale e tenuta offline</p>
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Somministrazione protetta e inclusiva
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Fila A/B con domande mescolate, timer con proroghe BES (+25% / +50%), sintesi vocale, bozze locali e consegna resiliente anche con Wi-Fi scolastico instabile.
                      </p>
                    </div>
                    <div className="py-5 md:py-0 md:px-7 space-y-1.5">
                      <p className="font-mono text-xs text-indigo-700 dark:text-indigo-300 font-medium">02 · Trasparenza docimologica</p>
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Voto spiegato e controllo umano
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Ogni prova mostra il calcolo analitico del voto, il confronto con l&apos;autovalutazione dello studente, i piani di recupero e la convalida definitiva del docente.
                      </p>
                    </div>
                    <div className="pt-5 md:pt-0 md:pl-7 space-y-1.5">
                      <p className="font-mono text-xs text-sky-700 dark:text-sky-300 font-medium">03 · Scrutinio e registro elettronico</p>
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Tabelloni A4 ed export immediati
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Esportazione pronta per Argo DidUP, ClasseViva e Axios, tabelloni di scrutinio A4 stampabili con firma docente e archivio ZIP delle verifiche.
                      </p>
                    </div>
                  </section>

                  {/* Full-Width Secondary Reference Strip: Compliance & Zero-PII Classroom Guide + Editorial Privacy Visual */}
                  <section
                    aria-label="Conformità normativa e guida Pseudonimizzazione"
                    className="pt-8 border-t border-[#DCE2EC] dark:border-slate-400/[0.14] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                  >
                    <div className="lg:col-span-8 grid grid-cols-1 gap-5">
                      <div id="privacy-overview">
                        <PrivacyBannerBox onOpenModal={() => setShowPrivacyModal(true)} />
                      </div>
                      <div id="guida-zeropii">
                        <ZeroPiiGuideCard
                          showQuickTryButton={!user}
                          onSelectZeroPiiTab={() => {
                            setLoginTab("zeropii");
                            setTimeout(() => {
                              loginBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                            }, 60);
                          }}
                        />
                      </div>
                    </div>

                    <div className="lg:col-span-4 relative rounded-2xl overflow-hidden border border-[#DCE2EC] dark:border-slate-400/[0.14] bg-[#131820] aspect-[4/3] lg:aspect-auto lg:h-full min-h-[220px] shadow-[0_14px_34px_-22px_rgba(15,23,42,0.24)] dark:shadow-[0_18px_44px_-24px_rgba(0,0,0,0.7)]">
                      {!privacyImgFailed ? (
                        <img
                          src={EDITORIAL_PRIVACY_IMG}
                          alt="Postazione di studio in grafite con blocco in vetro satinato, quaderno a punti e penna blu cobalto"
                          width={960}
                          height={720}
                          decoding="async"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() => setPrivacyImgFailed(true)}
                          className="w-full h-full object-cover object-center lg:absolute lg:inset-0"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-[#131820]">
                          <KeyRound className="w-8 h-8 text-blue-400/80" />
                          <p className="font-display text-sm font-semibold text-white">Tutela dei dati a due domini</p>
                        </div>
                      )}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-[#0C0F14]/88 via-[#0C0F14]/25 to-transparent"
                      />
                      <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 space-y-1 text-left">
                        <p className="font-mono text-[11px] text-blue-300">Principio di minimizzazione</p>
                        <p className="font-display text-sm font-semibold text-white leading-snug">
                          Chiavi di decodifica esclusivamente sul dispositivo del docente.
                        </p>
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* Context B: Active Student test workspace */}
              {activePane === "student" && user && (
                <div
                  key="student"
                  className="w-full animate-fadeIn"
                >
                  <LazyModuleErrorBoundary onBack={() => setActivePane("home")}>
                    <Suspense fallback={<LoadingScreen />}>
                      <StudentView
                        user={user}
                        initialStudentClass={googleStudentClass || user?.studentClass}
                        initialPin={urlInitialPin || user?.initialPin}
                        isSharedPc={Boolean(user?.isSharedPc || sharedPcMode)}
                        onLogout={handleSignOut}
                        onBack={() => setActivePane("home")}
                      />
                    </Suspense>
                  </LazyModuleErrorBoundary>
                </div>
              )}

              {/* Context C: Teacher controls database cockpit */}
              {activePane === "teacher" && user && role === "admin" && (
                <div
                  key="teacher"
                  className="w-full animate-fadeIn"
                >
                  <LazyModuleErrorBoundary onBack={() => setActivePane("home")}>
                    <Suspense fallback={<LoadingScreen />}>
                      <TeacherDashboard
                        user={user}
                        onBack={() => setActivePane("home")}
                      />
                    </Suspense>
                  </LazyModuleErrorBoundary>
                </div>
              )}
          </main>
        )}
      </div>

      {/* Clean Editorial Footer */}
      <footer className="w-full border-t border-[#DCE2EC] dark:border-white/[0.06] mt-12">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-500">
          <span>Educational Architect · I.I.S. Ferraris Fermi, Verona</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={toggleTheme}
              title="Cambia tema (Alt+T)"
              className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              {theme === "dark" ? "Tema chiaro" : "Tema scuro"}
            </button>
            <button
              type="button"
              onClick={() => setShowPrivacyModal(true)}
              className="hover:text-slate-900 dark:hover:text-slate-300 transition-colors cursor-pointer"
            >
              Informativa Privacy &amp; D.M. 215/2026
            </button>
            <button
              type="button"
              onClick={() => setShowWorkspaceModal(true)}
              className="hover:text-slate-900 dark:hover:text-slate-300 transition-colors cursor-pointer"
            >
              Supporto Accesso
            </button>
          </div>
        </div>
      </footer>

      {/* Privacy & Blind Grading Explanatory Modal */}
      {showPrivacyModal && (
        <Suspense fallback={null}>
          <PrivacyInfoModal 
            isOpen={showPrivacyModal} 
            onClose={() => setShowPrivacyModal(false)} 
          />
        </Suspense>
      )}

      {/* Google Workspace & Domain Troubleshooting Modal */}
      {showWorkspaceModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Diagnostica accesso dominio scolastico"
          onClick={() => setShowWorkspaceModal(false)}
          className="fixed inset-0 z-50 bg-slate-900/45 dark:bg-[#0C0F14]/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ea-surface rounded-2xl max-w-xl w-full p-6 sm:p-7 space-y-5 text-left text-slate-800 dark:text-slate-200 text-xs relative my-8"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#DCE2EC] dark:border-white/[0.08] pb-4">
              <div className="space-y-1">
                <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
                  Diagnostica accesso dominio scolastico
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Le tre cause più frequenti con gli account <span className="font-mono text-blue-700 dark:text-blue-400">@ferrarisfermiclass.it</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowWorkspaceModal(false)}
                aria-label="Chiudi"
                className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-5 max-h-[60vh] overflow-y-auto pr-1 leading-relaxed divide-y divide-[#DCE2EC] dark:divide-white/[0.06]">
              {/* Cause 1 */}
              <div className="space-y-1.5">
                <p className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  01. Politiche Google Workspace per minori di 18 anni
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  Negli istituti scolastici, Google blocca per impostazione predefinita l&apos;accesso OAuth esterno agli studenti minorenni (<i>admin_policy_enforced</i>).
                </p>
                <p className="text-xs text-blue-700 dark:text-blue-300/90">
                  <strong>Soluzione immediata:</strong> utilizza la scheda <b>Studente</b> oppure <b>Pseudonimizzazione</b>. Per sbloccare OAuth, l&apos;amministratore Google può autorizzare l&apos;app in <i>admin.google.com &rarr; Sicurezza &rarr; Controlli API</i>.
                </p>
              </div>

              {/* Cause 2 */}
              <div className="pt-4 space-y-1.5">
                <p className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  02. Link aperto nel browser interno di WhatsApp o Classroom
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  Se il link viene aperto dentro WhatsApp o Classroom (WebView), Google rifiuta l&apos;accesso con errore <code className="font-mono text-amber-700 dark:text-amber-300">403: disallowed_useragent</code>.
                </p>
                <p className="text-xs text-blue-700 dark:text-blue-300/90">
                  <strong>Soluzione:</strong> tocca i tre puntini <b>⋮</b> in alto a destra e seleziona <b>Apri in Chrome</b> o <b>Apri in Safari</b>, oppure usa la scheda <b>Studente</b>.
                </p>
              </div>

              {/* Cause 3 */}
              <div className="pt-4 space-y-1.5">
                <p className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  03. Blocco dei pop-up su smartphone
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  Safari su iPhone e alcuni browser Android sopprimono le finestre pop-up di autenticazione.
                </p>
                <p className="text-xs text-blue-700 dark:text-blue-300/90">
                  <strong>Soluzione:</strong> usa il pulsante <b>Accedi con reindirizzamento (mobile)</b> nella scheda Docente oppure la scheda <b>Studente</b>.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-[#DCE2EC] dark:border-white/[0.08] flex justify-end">
              <button
                type="button"
                onClick={() => setShowWorkspaceModal(false)}
                className="px-4 py-2 bg-[#EEF1F6] dark:bg-[#1B222D] hover:bg-[#E2E8F0] dark:hover:bg-[#1E293B] text-slate-900 dark:text-white border border-[#DCE2EC] dark:border-white/[0.1] font-medium text-xs rounded-lg transition-colors cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Scroll-to-Top Control for Long Dashboards & Exams */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Torna in cima alla pagina"
          title="Torna su"
          className="print:hidden fixed bottom-5 right-5 z-30 w-10 h-10 rounded-xl ea-surface text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-300 hover:border-blue-500/40 inline-flex items-center justify-center transition-all cursor-pointer animate-fadeIn"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      )}

      <OfflineBanner />
    </div>
  );
}
