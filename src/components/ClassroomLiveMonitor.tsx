import React, { useEffect, useMemo, useRef, useState } from "react";
import { 
  Users, 
  Activity, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  Search, 
  ShieldAlert,
  RefreshCw,
  Wifi,
  Lock,
  Unlock,
  AlertCircle,
  Check,
  Trash2,
  X,
  StopCircle,
  MessageSquare,
  Send,
  Eye,
  EyeOff,
  Download,
  Volume2,
  VolumeX,
  Bell,
  BellOff,
  Copy,
  Link2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { collection, onSnapshot, deleteDoc, doc, updateDoc, getDocs, writeBatch, query, limit } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import {
  auth,
  dbFirestore,
  getAuthHeaders,
  isClientFirestoreQuotaCoolingDown,
  isFirestoreQuotaExceededError,
  noteClientFirestoreQuotaExceeded,
} from "../firebase";
import type { LiveSessionSummary } from "../types";
import { deriveStudentPseudonym } from "../utils/privacyPseudonym";
import { compareClassLabels, normalizeClassLabel } from "../utils/classGrouping";
import { addMinutesToExpiryIso, getEffectiveAutoReleaseDeadlineMs } from "../utils/deferredSolutions";
import { resolveEnforceMinSubmitTime } from "../utils/examTimeGate";
import { sanitizeCsvCell } from "../utils/gradebookExport";
import { fetchWithAuthRetry, fetchWithTimeout, withPromiseTimeout } from "../utils/networkResilience";
import {
  computeZeroPiiRollCall,
  extractZeroPiiCodeFromEntity,
  formatSubmissionEmailOrCode,
  isZeroPiiSyntheticEmail,
  resolveZeroPiiDisplayName,
  type ZeroPiiResolvedEntry,
} from "../utils/zeroPiiRoster";
import { copyTextToClipboard, downloadBlobFile } from "../utils";
import { primeExamAlertAudio, playExamExpirySound } from "../utils/examSoundAlert";
import { parseExamExpiryMs } from "../utils/examTimeGate";
import { collectExtendedSessionDeadlines } from "../utils/examExpiryGrading";
import ClassroomPacingStrip from "./ClassroomPacingStrip";
import type { LivePacingSessionWindow, LivePacingStudentInput } from "../utils/liveClassroomPacing";

interface LiveStudentData {
  id: string;
  studentName: string;
  studentEmail: string;
  studentClass?: string;
  answeredCount: number;
  totalQuestions: number;
  mcDoneCount?: number;
  openDoneCount?: number;
  currentProgressPercent: number;
  tabSwitches: number;
  pasteAttempts: number;
  splitScreenAttempts?: number;
  lastHeartbeat: string;
  lastHeartbeatServerMs?: number;
  status: "waiting" | "in_progress" | "self_evaluating" | "submitted" | "offline";
  joinedAt?: string;
  sessionRunId?: string;
  /** True while the student is stuck on the "prova bloccata" screen. */
  locked?: boolean;
  lockReason?: string;
  lockedAt?: string;
  lockId?: string;
  unlockedAt?: string;
  teacherNotice?: string;
  teacherNoticeAt?: string;
  teacherNoticeAckAt?: string;
  classNoticeAckAt?: string;
  assignedFila?: "A" | "B";
  besExpiryIso?: string;
  extendedExpiryIso?: string;
}

interface ClassroomLiveMonitorProps {
  pin: string;
  examTitle?: string;
  sessions?: LiveSessionSummary[];
  isSessionLive?: (s: LiveSessionSummary) => boolean;
  loadingSessions?: boolean;
  onSelectPin?: (pin: string) => void;
  onRefreshSessions?: () => void;
  onTerminateSession?: (pin: string) => void;
  onTerminateAllSessions?: () => void;
  onToggleSolutionsReleased?: (pin: string, nextReleased: boolean, targetClass?: string) => Promise<boolean | void>;
  onToggleAutoReleaseSolutions?: (pin: string, nextEnabled: boolean) => Promise<void>;
  onToggleEnforceMinSubmitTime?: (pin: string, nextEnabled: boolean) => Promise<void>;
  onToggleQuestionReadAloud?: (pin: string, nextEnabled: boolean) => Promise<void>;
  onToggleRecoveryPlan?: (pin: string, nextEnabled: boolean) => Promise<void>;
  onToggleDisableAiOpenGrading?: (pin: string, nextDisabled: boolean) => Promise<void>;
  onToggleZeroPiiMode?: (pin: string, nextEnabled: boolean) => Promise<void>;
  onExtendSessionTime?: (pin: string, minutesToAdd: number) => Promise<void>;
  onSessionMaxExtended?: (pin: string, nextMaxIso: string) => void;
  terminatingPin?: string | null;
  terminatingAll?: boolean;
  togglingSolutionsPin?: string | null;
  togglingAutoReleasePin?: string | null;
  togglingMinSubmitPin?: string | null;
  togglingReadAloudPin?: string | null;
  togglingRecoveryPlanPin?: string | null;
  togglingDisableAiOpenPin?: string | null;
  togglingZeroPiiPin?: string | null;
  extendingSessionPin?: string | null;
  onFinalizeExpiredSession?: (
    pin: string,
    options?: { autoTriggered?: boolean; isFollowUpSweep?: boolean }
  ) => Promise<{ deferredCount?: number; failedCount?: number; savedNvCount?: number } | void>;
  finalizingExpiredPin?: string | null;
  finalizingExpiredProgress?: { current: number; total: number; label?: string } | null;
  zeroPiiLookupMap?: Map<string, ZeroPiiResolvedEntry>;
  onOpenZeroPiiModal?: () => void;
}

// A student is considered truly "in exam" while heartbeats flow within 2 minutes
const HEARTBEAT_STALE_SEC = 120;

export default function ClassroomLiveMonitor({
  pin,
  examTitle,
  sessions = [],
  isSessionLive,
  loadingSessions = false,
  onSelectPin,
  onRefreshSessions,
  onTerminateSession,
  onTerminateAllSessions,
  onToggleSolutionsReleased,
  onToggleAutoReleaseSolutions,
  onToggleEnforceMinSubmitTime,
  onToggleQuestionReadAloud,
  onToggleRecoveryPlan,
  onToggleDisableAiOpenGrading,
  onToggleZeroPiiMode,
  onExtendSessionTime,
  onSessionMaxExtended,
  terminatingPin = null,
  terminatingAll = false,
  togglingSolutionsPin = null,
  togglingAutoReleasePin = null,
  togglingMinSubmitPin = null,
  togglingReadAloudPin = null,
  togglingRecoveryPlanPin = null,
  togglingDisableAiOpenPin = null,
  togglingZeroPiiPin = null,
  extendingSessionPin = null,
  onFinalizeExpiredSession,
  finalizingExpiredPin = null,
  finalizingExpiredProgress = null,
  zeroPiiLookupMap,
  onOpenZeroPiiModal,
}: ClassroomLiveMonitorProps) {
  const cleanPin = (pin || "").trim().toUpperCase();
  const [students, setStudents] = useState<LiveStudentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingLive, setRefreshingLive] = useState(false);
  const [snapshotError, setSnapshotError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "in_progress" | "submitted" | "alerts" | "locked" | "stuck" | "offline">("all");
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearSuccess, setClearSuccess] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [unlockSuccessId, setUnlockSuccessId] = useState<string | null>(null);
  const [unlockingAll, setUnlockingAll] = useState(false);
  const [unlockAllSuccess, setUnlockAllSuccess] = useState(false);
  const [confirmingPin, setConfirmingPin] = useState<string | null>(null);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [noticeTargetId, setNoticeTargetId] = useState<string | null>(null);
  const [noticeText, setNoticeText] = useState("");
  const [sendingNotice, setSendingNotice] = useState(false);
  const [clearingNoticeId, setClearingNoticeId] = useState<string | null>(null);
  const [noticeSentId, setNoticeSentId] = useState<string | null>(null);
  const [noticeError, setNoticeError] = useState<string | null>(null);
  const [activeClassNotice, setActiveClassNotice] = useState<{ text: string; at: string; targetClass?: string } | null>(null);
  const [classNoticeInput, setClassNoticeInput] = useState("");
  const [classNoticeTargetClass, setClassNoticeTargetClass] = useState<string>("ALL");
  const [classFilter, setClassFilter] = useState<string>("ALL");
  const [sendingClassNotice, setSendingClassNotice] = useState(false);
  const [classNoticeFeedback, setClassNoticeFeedback] = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const [blindLimMode, setBlindLimMode] = useState(false);
  const [expirySoundEnabled, setExpirySoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("ea_live_expiry_sound_enabled");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [expiryBannerMsg, setExpiryBannerMsg] = useState<string | null>(null);
  const expirySoundFiredKeyRef = useRef<string | null>(null);
  const sawFutureExpiryKeyRef = useRef<Record<string, boolean>>({});
  const [authGeneration, setAuthGeneration] = useState(0);
  const [snapshotRetryTick, setSnapshotRetryTick] = useState(0);
  const [extendingId, setExtendingId] = useState<string | null>(null);
  const [extendedOk, setExtendedOk] = useState<{ id: string; minutes: number } | null>(null);
  const progressChangedAtRef = useRef<Record<string, { answered: number; changedAt: number }>>({});
  // Local monotonic touch timestamps whenever Firestore emits a live doc modification,
  // making heartbeat freshness immune to teacher/student clock skew (even on cached clients).
  const lastLiveTouchLocalRef = useRef<Record<string, number>>({});
  const hasInitialSnapshotRef = useRef(false);
  const firestoreStudentsRef = useRef<LiveStudentData[]>([]);
  const relayStudentsRef = useRef<LiveStudentData[]>([]);
  const lastRelaySeenHbRef = useRef<Record<string, number>>({});
  const firestoreQuotaCooldownUntilRef = useRef<number>(0);
  const isFsQuotaCoolingDown = () =>
    Date.now() < firestoreQuotaCooldownUntilRef.current || isClientFirestoreQuotaCoolingDown();
  const markFsQuotaExceeded = () => {
    firestoreQuotaCooldownUntilRef.current = Date.now() + 5 * 60 * 1000;
    noteClientFirestoreQuotaExceeded();
  };

  const CLASS_NOTICE_PRESETS = [
    "Ultimi 5 minuti prima della chiusura!",
    "Ricontrollate le risposte aperte prima di consegnare.",
    "Consegna consentita una volta sbloccato il timer (70% del tempo).",
    "Silenzio e massima concentrazione.",
  ];
  const INDIVIDUAL_NOTICE_PRESETS = [
    "Controlla le risposte rimaste vuote.",
    "Mancano 5 minuti al termine della prova.",
    "Torna subito a schermo intero.",
    "Approfondisci meglio la risposta aperta.",
  ];

  const getMonitorCode = (s: Pick<LiveStudentData, "id" | "studentEmail">) =>
    deriveStudentPseudonym(s.studentEmail || s.id || "anonimo", cleanPin || "");
  const getMonitorName = (s: Pick<LiveStudentData, "id" | "studentName" | "studentEmail">) => {
    if (blindLimMode) return `Studente ${getMonitorCode(s)}`;
    if (zeroPiiLookupMap && zeroPiiLookupMap.size > 0) {
      const resolved = resolveZeroPiiDisplayName(s, zeroPiiLookupMap);
      if (resolved.isDecoded && resolved.code) {
        return `${resolved.displayName} (${resolved.code})`;
      }
    }
    return s.studentName;
  };

  const [copiedPin, setCopiedPin] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [showMissingRollCall, setShowMissingRollCall] = useState(false);
  const [copiedRollCallCode, setCopiedRollCallCode] = useState<string | null>(null);
  const [copiedMissingList, setCopiedMissingList] = useState<boolean>(false);
  const mountedRef = useRef(true);
  const activePinRef = useRef(cleanPin);
  activePinRef.current = cleanPin;
  const timersRef = useRef<Set<number>>(new Set());
  const scheduleTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      if (!mountedRef.current) return;
      fn();
    }, ms);
    timersRef.current.add(id);
  };

  useEffect(() => {
    mountedRef.current = true;
    const unsubAuth = auth
      ? onAuthStateChanged(auth, () => {
          if (mountedRef.current) {
            setAuthGeneration((g) => g + 1);
          }
        })
      : null;
    return () => {
      mountedRef.current = false;
      if (unsubAuth) unsubAuth();
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current.clear();
    };
  }, []);

  // Reset any pending confirmation when a termination actually starts.
  useEffect(() => {
    if (terminatingPin) setConfirmingPin(null);
    if (terminatingAll) setConfirmingAll(false);
  }, [terminatingPin, terminatingAll]);

  // Update clock every 5s to refresh relative time ("10s fa"), pausing while the tab is hidden
  useEffect(() => {
    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      setCurrentTime(Date.now());
    };
    const onVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        setCurrentTime(Date.now());
      }
    };
    const timer = setInterval(tick, 5000);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      clearInterval(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, []);

  // Calibrate local clock offset against server UTC so a skewed teacher PC clock
  // (e.g. wrong date/time on a school lab computer) never hides connected students.
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const reqStartedAt = Date.now();
        const resp = await fetchWithTimeout("/api/evaluate/warmup", { method: "GET" }, 5_000, ctrl.signal);
        if (!resp.ok) return;
        const data = await resp.json().catch(() => null);
        const serverMs = Number(data?.serverTimeMs);
        if (Number.isFinite(serverMs) && serverMs > 1_700_000_000_000) {
          const midLocalMs = Math.round((reqStartedAt + Date.now()) / 2);
          setServerClockOffsetMs(serverMs - midLocalMs);
        }
      } catch {
        // Fallback to local clock + docChanges live touch tracking
      }
    })();
    return () => ctrl.abort();
  }, []);

  // Listen to active session document (for live classNotice broadcast state)
  useEffect(() => {
    setNoticeTargetId(null);
    setNoticeText("");
    setNoticeError(null);
    setClassNoticeFeedback(null);
    setClassNoticeTargetClass("ALL");
    setClassFilter("ALL");
    setConfirmClear(false);
    setConfirmingPin(null);
    setSearch("");
    setFilter("all");
    if (!dbFirestore || !cleanPin || isFsQuotaCoolingDown()) {
      if (!cleanPin) {
        setActiveClassNotice(null);
        setClassNoticeInput("");
      }
      return;
    }
    const unsubSession = onSnapshot(
      doc(dbFirestore, "active_sessions", cleanPin),
      (snap) => {
        if (!snap.exists()) {
          setActiveClassNotice(null);
          return;
        }
        const d = snap.data();
        const text = typeof d?.classNotice === "string" ? d.classNotice.trim() : "";
        const at = typeof d?.classNoticeAt === "string" ? d.classNoticeAt : "";
        const targetClass = normalizeClassLabel(d?.classNoticeTargetClass) || undefined;
        if (text && at) {
          setActiveClassNotice({ text, at, targetClass });
        } else {
          setActiveClassNotice(null);
        }
      },
      (err) => {
        if (isFirestoreQuotaExceededError(err)) {
          markFsQuotaExceeded();
        }
        console.warn("Session broadcast snapshot error:", err);
      }
    );
    return () => unsubSession();
  }, [cleanPin]);

  const mapLiveSnapshotDocs = (snapshot: any, trackDocChanges: boolean) => {
    const list: LiveStudentData[] = [];
    const now = Date.now();
    if (trackDocChanges) {
      const isSubsequentSnapshot = hasInitialSnapshotRef.current;
      if (typeof snapshot.docChanges === "function") {
        for (const change of snapshot.docChanges()) {
          if (change.type === "removed") {
            delete lastLiveTouchLocalRef.current[change.doc.id];
          } else if (change.type === "modified" || (isSubsequentSnapshot && change.type === "added")) {
            lastLiveTouchLocalRef.current[change.doc.id] = now;
          }
        }
      }
      hasInitialSnapshotRef.current = true;
    }

    snapshot.forEach((docSnap: any) => {
      const data = docSnap.data();
      const ansCount = Number(data.answeredCount) || 0;
      const prevTrack = progressChangedAtRef.current[docSnap.id];
      if (!prevTrack || prevTrack.answered !== ansCount) {
        progressChangedAtRef.current[docSnap.id] = { answered: ansCount, changedAt: now };
      }
      const rawServerTs = data.lastHeartbeatServer;
      const lastHeartbeatServerMs =
        rawServerTs && typeof rawServerTs.toMillis === "function"
          ? rawServerTs.toMillis()
          : rawServerTs && typeof rawServerTs.seconds === "number"
          ? rawServerTs.seconds * 1000
          : undefined;

      list.push({
        id: docSnap.id,
        studentName: data.studentName || "Studente",
        studentEmail: data.studentEmail || "",
        studentClass: typeof data.studentClass === "string" ? data.studentClass : undefined,
        answeredCount: ansCount,
        totalQuestions: Number(data.totalQuestions) || 1,
        mcDoneCount: typeof data.mcDoneCount === "number" ? data.mcDoneCount : undefined,
        openDoneCount: typeof data.openDoneCount === "number" ? data.openDoneCount : undefined,
        currentProgressPercent: Number(data.currentProgressPercent) || 0,
        tabSwitches: Number(data.tabSwitches) || 0,
        pasteAttempts: Number(data.pasteAttempts) || 0,
        splitScreenAttempts: Number(data.splitScreenAttempts) || 0,
        lastHeartbeat: data.lastHeartbeat || new Date().toISOString(),
        lastHeartbeatServerMs,
        status: data.status || "in_progress",
        joinedAt: data.joinedAt,
        sessionRunId: typeof data.sessionRunId === "string" ? data.sessionRunId : undefined,
        locked: !!data.locked,
        lockReason: data.lockReason || "",
        lockedAt: data.lockedAt || "",
        lockId: typeof data.lockId === "string" ? data.lockId : undefined,
        unlockedAt: typeof data.unlockedAt === "string" ? data.unlockedAt : undefined,
        teacherNotice: typeof data.teacherNotice === "string" ? data.teacherNotice : undefined,
        teacherNoticeAt: typeof data.teacherNoticeAt === "string" ? data.teacherNoticeAt : undefined,
        teacherNoticeAckAt: typeof data.teacherNoticeAckAt === "string" ? data.teacherNoticeAckAt : undefined,
        classNoticeAckAt: typeof data.classNoticeAckAt === "string" ? data.classNoticeAckAt : undefined,
        assignedFila: data.assignedFila === "A" || data.assignedFila === "B" ? data.assignedFila : undefined,
        besExpiryIso: typeof data.besExpiryIso === "string" ? data.besExpiryIso : undefined,
        extendedExpiryIso: typeof data.extendedExpiryIso === "string" ? data.extendedExpiryIso : undefined,
      });
    });

    list.sort((a, b) => {
      const aAlerts = a.tabSwitches + a.pasteAttempts + (a.splitScreenAttempts || 0);
      const bAlerts = b.tabSwitches + b.pasteAttempts + (b.splitScreenAttempts || 0);
      if (bAlerts !== aAlerts) return bAlerts - aAlerts;
      return a.studentName.localeCompare(b.studentName);
    });

    return list;
  };

  const mergeLiveSources = (fsList: LiveStudentData[], relayList: LiveStudentData[]): LiveStudentData[] => {
    const byId = new Map<string, LiveStudentData>();
    const omitUndefined = (obj: LiveStudentData): Partial<LiveStudentData> => {
      const out: Partial<LiveStudentData> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined) (out as any)[k] = v;
      }
      return out;
    };
    const getTs = (s: LiveStudentData) => {
      if (typeof s.lastHeartbeatServerMs === "number" && Number.isFinite(s.lastHeartbeatServerMs)) {
        return s.lastHeartbeatServerMs;
      }
      const parsed = Date.parse(s.lastHeartbeat || "");
      return Number.isFinite(parsed) ? parsed : 0;
    };
    for (const s of fsList) {
      byId.set(s.id, s);
    }
    for (const r of relayList) {
      const prev = byId.get(r.id);
      if (!prev) {
        byId.set(r.id, r);
      } else {
        const rTs = getTs(r);
        const pTs = getTs(prev);
        const newer = rTs >= pTs ? r : prev;
        const older = rTs >= pTs ? prev : r;

        // Never merge state across different session runs reusing the same PIN
        const runPrev = String(prev.sessionRunId || "").trim();
        const runR = String(r.sessionRunId || "").trim();
        if (runPrev && runR && runPrev !== runR) {
          byId.set(r.id, newer);
          continue;
        }

        // Resolve lock state via timestamps (unlockedAt vs lockedAt) to prevent lock/unlock flicker
        const unlockPrev = prev.unlockedAt ? Date.parse(prev.unlockedAt) : 0;
        const unlockR = r.unlockedAt ? Date.parse(r.unlockedAt) : 0;
        const lockPrev = prev.lockedAt ? Date.parse(prev.lockedAt) : 0;
        const lockR = r.lockedAt ? Date.parse(r.lockedAt) : 0;
        const maxUnlock = Math.max(unlockPrev || 0, unlockR || 0);
        const maxLock = Math.max(lockPrev || 0, lockR || 0);
        let mergedLocked = Boolean(newer.locked);
        if (prev.locked !== r.locked) {
          if (maxUnlock > 0 && maxUnlock >= maxLock) {
            mergedLocked = false;
          } else if (maxLock > maxUnlock) {
            mergedLocked = true;
          }
        }

        // Resolve teacherNotice using teacherNoticeAt so an explicit clear ("") cannot be resurrected
        const noticeAtPrev = prev.teacherNoticeAt ? Date.parse(prev.teacherNoticeAt) : 0;
        const noticeAtR = r.teacherNoticeAt ? Date.parse(r.teacherNoticeAt) : 0;
        let mergedNotice: string | undefined;
        let mergedNoticeAt: string | undefined;
        if ((noticeAtR || 0) > (noticeAtPrev || 0)) {
          mergedNotice = r.teacherNotice;
          mergedNoticeAt = r.teacherNoticeAt;
        } else if ((noticeAtPrev || 0) > (noticeAtR || 0)) {
          mergedNotice = prev.teacherNotice;
          mergedNoticeAt = prev.teacherNoticeAt;
        } else {
          mergedNotice = newer.teacherNotice !== undefined ? newer.teacherNotice : older.teacherNotice;
          mergedNoticeAt = newer.teacherNoticeAt !== undefined ? newer.teacherNoticeAt : older.teacherNoticeAt;
        }

        byId.set(r.id, {
          ...older,
          ...omitUndefined(newer),
          studentName: newer.studentName || older.studentName || "Studente",
          studentEmail: newer.studentEmail || older.studentEmail,
          studentClass: newer.studentClass || older.studentClass,
          tabSwitches: Math.max(prev.tabSwitches || 0, r.tabSwitches || 0),
          pasteAttempts: Math.max(prev.pasteAttempts || 0, r.pasteAttempts || 0),
          splitScreenAttempts: Math.max(prev.splitScreenAttempts || 0, r.splitScreenAttempts || 0),
          answeredCount: Math.max(prev.answeredCount || 0, r.answeredCount || 0),
          status: prev.status === "submitted" || r.status === "submitted" ? "submitted" : newer.status,
          locked: mergedLocked,
          lockReason: mergedLocked ? (newer.lockReason || older.lockReason || "") : "",
          lockedAt: mergedLocked ? (newer.lockedAt || older.lockedAt || "") : "",
          lockId: mergedLocked ? (newer.lockId || older.lockId || undefined) : undefined,
          unlockedAt: mergedLocked ? "" : (newer.unlockedAt || older.unlockedAt || ""),
          teacherNotice: mergedNotice,
          teacherNoticeAt: mergedNoticeAt,
          extendedExpiryIso: newer.extendedExpiryIso || older.extendedExpiryIso,
          lastHeartbeatServerMs: Math.max(prev.lastHeartbeatServerMs || 0, r.lastHeartbeatServerMs || 0) || undefined,
        });
      }
    }
    const merged = Array.from(byId.values());
    merged.sort((a, b) => {
      const aAlerts = a.tabSwitches + a.pasteAttempts + (a.splitScreenAttempts || 0);
      const bAlerts = b.tabSwitches + b.pasteAttempts + (b.splitScreenAttempts || 0);
      if (bAlerts !== aAlerts) return bAlerts - aAlerts;
      return a.studentName.localeCompare(b.studentName);
    });
    return merged;
  };

  const applyMergedLiveStudents = () => {
    setStudents(mergeLiveSources(firestoreStudentsRef.current, relayStudentsRef.current));
  };

  const firestoreLiveHealthyRef = useRef<boolean>(false);

  const fetchRelayStudents = async (opPin: string, options?: { ramOnly?: boolean }) => {
    try {
      const qs = options?.ramOnly ? "?ramOnly=1" : "";
      const resp = await fetchWithAuthRetry(
        `/api/live/students/${encodeURIComponent(opPin)}${qs}`,
        { method: "GET" },
        getAuthHeaders,
        6_000
      );
      if (!resp.ok) {
        console.warn("[LiveMonitor] Relay /api/live/students HTTP", resp.status);
        return false;
      }
      const data = await resp.json().catch(() => null);
      if (!mountedRef.current || activePinRef.current !== opPin) return false;
      const serverMs = Number(data?.serverTimeMs);
      const validServerMs = Number.isFinite(serverMs) && serverMs > 1_700_000_000_000;
      if (validServerMs) {
        setServerClockOffsetMs(serverMs - Date.now());
      }
      const rawList = Array.isArray(data?.students) ? data.students : [];
      const now = Date.now();
      const seenIds = new Set<string>();
      const mapped: LiveStudentData[] = rawList.map((row: any) => {
        const rowId = String(row.id || "");
        seenIds.add(rowId);
        const ansCount = Number(row.answeredCount) || 0;
        const prevTrack = progressChangedAtRef.current[rowId];
        if (!prevTrack || prevTrack.answered !== ansCount) {
          progressChangedAtRef.current[rowId] = { answered: ansCount, changedAt: now };
        }
        const rowServerHbMs =
          typeof row.lastHeartbeatServerMs === "number" && Number.isFinite(row.lastHeartbeatServerMs)
            ? row.lastHeartbeatServerMs
            : undefined;
        const parsedHbMs = Date.parse(row.lastHeartbeat || "");
        const effectiveHbMs = rowServerHbMs ?? (Number.isFinite(parsedHbMs) ? parsedHbMs : 0);
        const prevSeenHb = lastRelaySeenHbRef.current[rowId] || 0;
        if (effectiveHbMs > prevSeenHb) {
          if (prevSeenHb > 0 || (validServerMs && serverMs - effectiveHbMs < 90_000)) {
            lastLiveTouchLocalRef.current[rowId] = now;
          }
          lastRelaySeenHbRef.current[rowId] = effectiveHbMs;
        }
        return {
          id: rowId,
          studentName: row.studentName || "Studente",
          studentEmail: row.studentEmail || "",
          studentClass: typeof row.studentClass === "string" ? row.studentClass : undefined,
          answeredCount: ansCount,
          totalQuestions: Number(row.totalQuestions) || 1,
          mcDoneCount: typeof row.mcDoneCount === "number" ? row.mcDoneCount : undefined,
          openDoneCount: typeof row.openDoneCount === "number" ? row.openDoneCount : undefined,
          currentProgressPercent: Number(row.currentProgressPercent) || 0,
          tabSwitches: Number(row.tabSwitches) || 0,
          pasteAttempts: Number(row.pasteAttempts) || 0,
          splitScreenAttempts: Number(row.splitScreenAttempts) || 0,
          lastHeartbeat: row.lastHeartbeat || new Date().toISOString(),
          lastHeartbeatServerMs: rowServerHbMs,
          status: row.status || "in_progress",
          joinedAt: row.joinedAt,
          sessionRunId: typeof row.sessionRunId === "string" ? row.sessionRunId : undefined,
          locked: !!row.locked,
          lockReason: row.lockReason || "",
          lockedAt: row.lockedAt || "",
          lockId: typeof row.lockId === "string" ? row.lockId : undefined,
          unlockedAt: typeof row.unlockedAt === "string" ? row.unlockedAt : undefined,
          teacherNotice: typeof row.teacherNotice === "string" ? row.teacherNotice : undefined,
          teacherNoticeAt: typeof row.teacherNoticeAt === "string" ? row.teacherNoticeAt : undefined,
          teacherNoticeAckAt: typeof row.teacherNoticeAckAt === "string" ? row.teacherNoticeAckAt : undefined,
          classNoticeAckAt: typeof row.classNoticeAckAt === "string" ? row.classNoticeAckAt : undefined,
          assignedFila: row.assignedFila === "A" || row.assignedFila === "B" ? row.assignedFila : undefined,
          besExpiryIso: typeof row.besExpiryIso === "string" ? row.besExpiryIso : undefined,
          extendedExpiryIso: typeof row.extendedExpiryIso === "string" ? row.extendedExpiryIso : undefined,
        };
      });
      for (const existingId of Object.keys(lastRelaySeenHbRef.current)) {
        if (!seenIds.has(existingId)) {
          delete lastRelaySeenHbRef.current[existingId];
        }
      }
      relayStudentsRef.current = mapped;
      applyMergedLiveStudents();
      if (data?.classNotice && typeof data.classNotice === "object" && !firestoreLiveHealthyRef.current) {
        const rText = typeof data.classNotice.text === "string" ? data.classNotice.text.trim() : "";
        const rAt = typeof data.classNotice.at === "string" ? data.classNotice.at : "";
        const rTarget = normalizeClassLabel(data.classNotice.targetClass) || undefined;
        if (rText && rAt) {
          setActiveClassNotice((prev) =>
            prev && prev.at === rAt && prev.text === rText && prev.targetClass === rTarget
              ? prev
              : { text: rText, at: rAt, targetClass: rTarget }
          );
        } else if (rText === "" && typeof data.classNotice.clearedAt === "string") {
          setActiveClassNotice(null);
        }
      }
      if (data?.firestoreReadStatus === 429) {
        markFsQuotaExceeded();
      }
      if (mapped.length > 0) {
        setSnapshotError("");
      } else if (data?.firestoreReadOk === false && firestoreStudentsRef.current.length === 0) {
        console.warn("[LiveMonitor] Server relay could not read Firestore live_students (HTTP", data?.firestoreReadStatus, ")");
      }
      setLoading(false);
      return true;
    } catch {
      return false;
    }
  };

  const mirrorRelayAction = async (
    opPin: string,
    payload: Record<string, any>
  ): Promise<{ ok: boolean; firestoreSynced: boolean }> => {
    try {
      const resp = await fetchWithAuthRetry(
        `/api/live/action/${encodeURIComponent(opPin)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        getAuthHeaders,
        12_000
      );
      if (!resp.ok) {
        console.warn("[LiveMonitor] Relay action HTTP", resp.status, payload.action);
        return { ok: false, firestoreSynced: false };
      }
      const data = await resp.json().catch(() => null);
      return { ok: true, firestoreSynced: Boolean(data?.firestoreSynced) };
    } catch {
      return { ok: false, firestoreSynced: false };
    }
  };

  const refreshLiveStudentsNow = async (silent = false) => {
    if (!cleanPin) return;
    const opPin = cleanPin;
    if (!silent) setRefreshingLive(true);
    if (isFsQuotaCoolingDown()) {
      try {
        await fetchRelayStudents(opPin, { ramOnly: true });
      } finally {
        if (!silent && mountedRef.current) setRefreshingLive(false);
      }
      return;
    }
    try {
      const relayOkPromise = fetchRelayStudents(opPin, { ramOnly: firestoreLiveHealthyRef.current });
      if (dbFirestore) {
        const liveColRef = query(collection(dbFirestore, "active_sessions", opPin, "live_students"), limit(150));
        const snap = await withPromiseTimeout(
          getDocs(liveColRef),
          6_000,
          "Timeout aggiornamento presenze Firestore."
        );
        if (!mountedRef.current || activePinRef.current !== opPin) return;
        firestoreStudentsRef.current = mapLiveSnapshotDocs(snap, false);
        applyMergedLiveStudents();
        setSnapshotError("");
        setLoading(false);
      }
      await relayOkPromise;
    } catch (err: any) {
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      console.warn("Ricaricamento manuale presenze non riuscito:", err);
      if (isFirestoreQuotaExceededError(err)) {
        markFsQuotaExceeded();
        await fetchRelayStudents(opPin, { ramOnly: true });
        if (relayStudentsRef.current.length === 0) {
          setSnapshotError(
            "Quota giornaliera Firestore esaurita: monitoraggio attivo in modalità RAM del server (0 letture Firestore)."
          );
        }
        return;
      }
      const relayOk = await fetchRelayStudents(opPin);
      if (!silent && !relayOk && relayStudentsRef.current.length === 0) {
        setSnapshotError(
          err?.code === "permission-denied"
            ? "Permessi Firestore insufficienti per la lettura del canale d'aula. Verifica le regole active_sessions."
            : `Impossibile leggere le presenze d'aula: ${err?.message || "errore di rete"}`
        );
      }
    } finally {
      if (!silent && mountedRef.current) setRefreshingLive(false);
    }
  };

  // Listen to Firestore real-time collection + same-origin server relay of live students in this session
  useEffect(() => {
    progressChangedAtRef.current = {};
    lastLiveTouchLocalRef.current = {};
    lastRelaySeenHbRef.current = {};
    hasInitialSnapshotRef.current = false;
    firestoreLiveHealthyRef.current = false;
    firestoreStudentsRef.current = [];
    relayStudentsRef.current = [];
    if (!cleanPin) {
      setStudents([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setSnapshotError("");
    // On mount, query server RAM relay only (0 Firestore reads) since onSnapshot subscribes directly below;
    // if WebChannel fails to connect within 4.5s (and quota is not cooling down), fallback kicks in.
    void fetchRelayStudents(cleanPin, { ramOnly: Boolean(dbFirestore) || isFsQuotaCoolingDown() });
    const relayPollTimer = window.setInterval(() => {
      if (!mountedRef.current || activePinRef.current !== cleanPin) return;
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchRelayStudents(cleanPin, { ramOnly: firestoreLiveHealthyRef.current || isFsQuotaCoolingDown() });
    }, 12_000);

    let unsubscribe: (() => void) | null = null;
    let resubscribeTimer: number | null = null;
    if (dbFirestore && !isFsQuotaCoolingDown()) {
      const liveColRef = query(collection(dbFirestore, "active_sessions", cleanPin, "live_students"), limit(150));
      unsubscribe = onSnapshot(
        liveColRef,
        (snapshot) => {
          firestoreLiveHealthyRef.current = true;
          firestoreStudentsRef.current = mapLiveSnapshotDocs(snapshot, true);
          applyMergedLiveStudents();
          setSnapshotError("");
          setLoading(false);
        },
        (err) => {
          firestoreLiveHealthyRef.current = false;
          console.warn("Classroom live monitor snapshot error:", err);
          if (isFirestoreQuotaExceededError(err)) {
            markFsQuotaExceeded();
            void fetchRelayStudents(cleanPin, { ramOnly: true });
            if (relayStudentsRef.current.length === 0) {
              setSnapshotError(
                "Quota giornaliera Firestore esaurita: monitoraggio attivo in modalità RAM del server (0 letture Firestore)."
              );
            }
            setLoading(false);
            return;
          }
          if (relayStudentsRef.current.length === 0) {
            setSnapshotError(
              err?.code === "permission-denied"
                ? "Permessi Firestore insufficienti per la lettura del canale d'aula. Riconnessione automatica in corso..."
                : `Impossibile sincronizzare il flusso live: ${err?.message || "errore sconosciuto"}`
            );
          }
          setLoading(false);
          // Firestore permanently detaches errored onSnapshot listeners; self-heal after 10s
          if (mountedRef.current && activePinRef.current === cleanPin && resubscribeTimer === null) {
            resubscribeTimer = window.setTimeout(() => {
              resubscribeTimer = null;
              if (mountedRef.current && activePinRef.current === cleanPin && !isFsQuotaCoolingDown()) {
                setSnapshotRetryTick((t) => t + 1);
              }
            }, 10_000);
          }
        }
      );
    } else if (isFsQuotaCoolingDown()) {
      setLoading(false);
    }

    // Fallback direct fetch ONLY if WebChannel streaming has not delivered within 4.5s and quota is available
    const initialFallbackTimer = window.setTimeout(() => {
      if (mountedRef.current && activePinRef.current === cleanPin && !firestoreLiveHealthyRef.current) {
        if (isFsQuotaCoolingDown()) {
          void fetchRelayStudents(cleanPin, { ramOnly: true });
        } else {
          void refreshLiveStudentsNow(true);
        }
      }
    }, 4_500);

    return () => {
      window.clearInterval(relayPollTimer);
      window.clearTimeout(initialFallbackTimer);
      if (resubscribeTimer !== null) window.clearTimeout(resubscribeTimer);
      if (unsubscribe) unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanPin, authGeneration, snapshotRetryTick]);

  // Safety net: while no students are visible in an active PIN, re-check every 60s
  // (using 0-read RAM relay when Firestore onSnapshot is already connected or quota is cooling down).
  useEffect(() => {
    if (!cleanPin || students.length > 0) return;
    const poll = window.setInterval(() => {
      if (!mountedRef.current || activePinRef.current !== cleanPin) return;
      if (typeof document !== "undefined" && document.hidden) return;
      if (firestoreLiveHealthyRef.current || isFsQuotaCoolingDown()) {
        void fetchRelayStudents(cleanPin, { ramOnly: true });
      } else {
        void refreshLiveStudentsNow(true);
      }
    }, 60_000);
    return () => window.clearInterval(poll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanPin, students.length]);

  const calibratedNowMs = currentTime + serverClockOffsetMs;

  const secondsSince = (isoString: string) => {
    const ts = Date.parse(isoString);
    return Number.isFinite(ts)
      ? Math.max(0, Math.floor((calibratedNowMs - ts) / 1000))
      : Number.MAX_SAFE_INTEGER;
  };

  const secondsSinceStudent = (s: Pick<LiveStudentData, "id" | "lastHeartbeat" | "lastHeartbeatServerMs">) => {
    const localTouchMs = lastLiveTouchLocalRef.current[s.id];
    if (typeof localTouchMs === "number" && Number.isFinite(localTouchMs)) {
      return Math.max(0, Math.floor((currentTime - localTouchMs) / 1000));
    }
    if (typeof s.lastHeartbeatServerMs === "number" && Number.isFinite(s.lastHeartbeatServerMs)) {
      return Math.max(0, Math.floor((calibratedNowMs - s.lastHeartbeatServerMs) / 1000));
    }
    return secondsSince(s.lastHeartbeat);
  };

  const isSendingSignal = (s: Pick<LiveStudentData, "id" | "lastHeartbeat" | "lastHeartbeatServerMs">) =>
    secondsSinceStudent(s) < HEARTBEAT_STALE_SEC;

  // Derive the live status of each student from the heartbeat, so a closed tab
  // or a crashed device stops being counted as "in progress".
  const effectiveStatus = (s: LiveStudentData): LiveStudentData["status"] => {
    if (s.status === "submitted") return "submitted";
    if (!isSendingSignal(s)) return "offline";
    return s.status;
  };

  const resolvedStudents = useMemo(
    () => students.map((s) => ({ ...s, status: effectiveStatus(s) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, currentTime, serverClockOffsetMs]
  );

  const inProgressCount = resolvedStudents.filter(
    s => s.status === "in_progress" || s.status === "self_evaluating"
  ).length;
  const submittedStudents = resolvedStudents.filter(s => s.status === "submitted");
  const submittedCount = submittedStudents.length;
  const waitingCount = resolvedStudents.filter(s => s.status === "waiting").length;
  const lockedCount = resolvedStudents.filter(s => s.locked).length;
  const offlineCount = resolvedStudents.filter(s => s.status === "offline" && !s.locked).length;
  const alertsCount = resolvedStudents.filter(
    s =>
      (s.status !== "offline" || s.locked) &&
      (s.locked || s.tabSwitches > 0 || s.pasteAttempts > 0 || (s.splitScreenAttempts || 0) > 0)
  ).length;
  const isStudentStuck = (s: LiveStudentData) => {
    if (s.status === "offline" || s.status === "submitted" || s.locked) return false;
    if (s.answeredCount >= s.totalQuestions) return false;
    const track = progressChangedAtRef.current[s.id];
    const stagnantMs = track ? currentTime - track.changedAt : 0;
    return stagnantMs >= 3 * 60 * 1000;
  };
  const stuckCount = resolvedStudents.filter(isStudentStuck).length;
  const connectedCount = inProgressCount + submittedCount + waitingCount;
  const submittedNamesSummary = submittedStudents.length === 1
    ? getMonitorName(submittedStudents[0])
    : submittedStudents.length === 2
    ? `${getMonitorName(submittedStudents[0])}, ${getMonitorName(submittedStudents[1])}`
    : submittedStudents.length > 2
    ? `${getMonitorName(submittedStudents[0])} + ${submittedStudents.length - 1} altri`
    : "";

  const formatRelativeSeconds = (diffSec: number) => {
    if (!Number.isFinite(diffSec) || diffSec > 86400 * 7) return "—";
    if (diffSec < 10) return "adesso";
    if (diffSec < 60) return `${diffSec}s fa`;
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m fa`;
    return `${Math.floor(diffSec / 3600)}h fa`;
  };

  const getRelativeTime = (isoString: string) => formatRelativeSeconds(secondsSince(isoString));
  const getStudentRelativeTime = (s: Pick<LiveStudentData, "id" | "lastHeartbeat" | "lastHeartbeatServerMs">) =>
    formatRelativeSeconds(secondsSinceStudent(s));

  const distinctClasses = useMemo(() => {
    const clsSet = new Set<string>();
    for (const s of students) {
      const c = normalizeClassLabel(s.studentClass);
      if (c) clsSet.add(c);
    }
    return Array.from(clsSet).sort(compareClassLabels);
  }, [students]);

  const activeMonitoredSession = sessions.find((s) => (s.pin || "").trim().toUpperCase() === cleanPin);

  const pacingNowMs = currentTime + serverClockOffsetMs;

  const pacingStudents = useMemo<LivePacingStudentInput[]>(() => {
    const out: LivePacingStudentInput[] = [];
    for (const s of resolvedStudents) {
      if (s.status === "offline") continue;
      out.push({
        id: s.id,
        displayLabel: getMonitorName(s),
        status: s.status,
        locked: Boolean(s.locked),
        progressPercent: Number.isFinite(s.currentProgressPercent) ? s.currentProgressPercent : 0,
        answeredCount: Number.isFinite(s.answeredCount) ? s.answeredCount : 0,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedStudents, blindLimMode, zeroPiiLookupMap, cleanPin]);

  const pacingSessionWindow = useMemo<LivePacingSessionWindow>(() => {
    const expiryMs = parseExamExpiryMs(activeMonitoredSession?.expiry);
    let startMs: number | null = null;
    if (activeMonitoredSession?.createdAt) {
      const parsedCreated = Date.parse(activeMonitoredSession.createdAt);
      if (Number.isFinite(parsedCreated)) startMs = parsedCreated;
    }
    if (startMs === null) {
      for (const s of resolvedStudents) {
        if (!s.joinedAt) continue;
        const joined = Date.parse(s.joinedAt);
        if (Number.isFinite(joined) && (startMs === null || joined < startMs)) {
          startMs = joined;
        }
      }
    }
    return { startMs, expiryMs };
  }, [activeMonitoredSession?.createdAt, activeMonitoredSession?.expiry, resolvedStudents]);

  const handleSelectStalledStudentForNotice = React.useCallback(
    (studentId: string) => {
      const target = resolvedStudents.find((s) => s.id === studentId);
      setFilter("all");
      setSearch("");
      setNoticeError(null);
      setNoticeTargetId(studentId);
      setNoticeText(target?.teacherNotice || "Hai bisogno di aiuto o chiarimenti su una domanda?");
    },
    [resolvedStudents]
  );

  const handleExtendPacingTenMinutes = React.useCallback(() => {
    if (!onExtendSessionTime || !cleanPin) return;
    void onExtendSessionTime(cleanPin, 10);
  }, [onExtendSessionTime, cleanPin]);

  const noticeTargetClasses = useMemo(() => {
    const clsSet = new Set<string>(distinctClasses);
    if (Array.isArray(activeMonitoredSession?.allowedClasses)) {
      for (const rawCls of activeMonitoredSession.allowedClasses) {
        const c = normalizeClassLabel(rawCls);
        if (c) clsSet.add(c);
      }
    }
    return Array.from(clsSet).sort(compareClassLabels);
  }, [distinctClasses, activeMonitoredSession?.allowedClasses]);

  // Ensure stale class targets/filters never remain stuck when switching sessions or after room changes
  useEffect(() => {
    if (noticeTargetClasses.length <= 1 || (classNoticeTargetClass !== "ALL" && !noticeTargetClasses.includes(classNoticeTargetClass))) {
      setClassNoticeTargetClass("ALL");
    }
    if (classFilter !== "ALL" && !distinctClasses.includes(classFilter)) {
      setClassFilter("ALL");
    }
  }, [distinctClasses, noticeTargetClasses, classNoticeTargetClass, classFilter]);

  const classBreakdown = useMemo(() => {
    return distinctClasses.map((cls) => {
      const members = resolvedStudents.filter((s) => normalizeClassLabel(s.studentClass) === cls);
      const activeOrSubmitted = members.filter((s) => s.status !== "offline" || s.locked);
      const submitted = members.filter((s) => s.status === "submitted").length;
      const locked = members.filter((s) => s.locked).length;
      return {
        className: cls,
        connected: activeOrSubmitted.length,
        submitted,
        locked,
      };
    });
  }, [distinctClasses, resolvedStudents]);

  const isIsoAtOrAfter = (ackIso?: string, noticeIso?: string): boolean => {
    if (!ackIso || !noticeIso) return false;
    const ackMs = Date.parse(ackIso);
    const noticeMs = Date.parse(noticeIso);
    if (Number.isFinite(ackMs) && Number.isFinite(noticeMs)) {
      return ackMs >= noticeMs;
    }
    return ackIso >= noticeIso;
  };

  const classNoticeAckStats = useMemo(() => {
    if (!activeClassNotice) return null;
    const targetCls = normalizeClassLabel(activeClassNotice.targetClass);
    const recipients = resolvedStudents.filter((s) => {
      if (s.status === "offline" && !s.locked) return false;
      if (!targetCls) return true;
      return normalizeClassLabel(s.studentClass) === targetCls;
    });
    const acked = recipients.filter(
      (s) => isIsoAtOrAfter(s.classNoticeAckAt, activeClassNotice.at)
    ).length;
    return { acked, total: recipients.length };
  }, [activeClassNotice, resolvedStudents]);

  // Filter and prioritize students (locked students first so teacher sees them immediately)
  const filteredStudents = resolvedStudents
    .filter((s) => {
      if (classFilter !== "ALL" && normalizeClassLabel(s.studentClass) !== classFilter) {
        return false;
      }
      const q = search.toLowerCase().trim();
      const zeroPiiCode = (extractZeroPiiCodeFromEntity(s) || "").toLowerCase();
      const matchesSearch = !q || (blindLimMode
        ? getMonitorCode(s).toLowerCase().includes(q)
        : s.studentName.toLowerCase().includes(q) ||
          getMonitorName(s).toLowerCase().includes(q) ||
          (zeroPiiCode ? zeroPiiCode.includes(q) : s.studentEmail.toLowerCase().includes(q)) ||
          (s.studentClass || "").toLowerCase().includes(q) ||
          getMonitorCode(s).toLowerCase().includes(q));

      if (!matchesSearch) return false;

      if (filter === "locked") return s.locked;
      if (filter === "stuck") return isStudentStuck(s);
      if (filter === "in_progress") return s.status === "in_progress" || s.status === "self_evaluating";
      if (filter === "submitted") return s.status === "submitted";
      if (filter === "alerts") {
        return (
          (s.status !== "offline" || s.locked) &&
          (s.locked || s.tabSwitches > 0 || s.pasteAttempts > 0 || (s.splitScreenAttempts || 0) > 0)
        );
      }
      if (filter === "offline") return s.status === "offline" && !s.locked;
      return s.status !== "offline" || s.locked || s.id === noticeTargetId || (connectedCount === 0 && offlineCount > 0);
    })
    .sort((a, b) => {
      // 1. Locked students always float to the top
      if (a.locked && !b.locked) return -1;
      if (!a.locked && b.locked) return 1;
      // 2. Active alerts
      const aAlerts = a.tabSwitches > 0 || a.pasteAttempts > 0 || (a.splitScreenAttempts || 0) > 0 ? 1 : 0;
      const bAlerts = b.tabSwitches > 0 || b.pasteAttempts > 0 || (b.splitScreenAttempts || 0) > 0 ? 1 : 0;
      if (bAlerts !== aAlerts) return bAlerts - aAlerts;
      // 3. Alphabetical (respect blind LIM mode so order doesn't reveal surname)
      return getMonitorName(a).localeCompare(getMonitorName(b));
    });

  const handleExportLiveCsv = () => {
    const absentEntries = activeRollCall?.missingEntries || [];
    if (!cleanPin || (filteredStudents.length === 0 && absentEntries.length === 0)) return;
    const headers = [
      "Studente",
      "Email / Codice",
      "Classe",
      "Fila",
      "Stato",
      "Risposte Date",
      "Totale Domande",
      "Progresso %",
      "Uscite Pagina",
      "Incolla Bloccati",
      "Split / Schermo Intero",
      "Bloccato",
      "Motivo Blocco",
      "Ingresso Aula",
      "Ultimo Segnale",
    ].map(sanitizeCsvCell);
    const presentRows = filteredStudents.map((s) => {
      const safeTotal = Math.max(0, Number(s.totalQuestions) || 0);
      const safeAnswered = Math.max(0, Math.min(Number(s.answeredCount) || 0, safeTotal));
      return [
        sanitizeCsvCell(getMonitorName(s)),
        sanitizeCsvCell(blindLimMode ? getMonitorCode(s) : formatSubmissionEmailOrCode(s)),
        sanitizeCsvCell(s.studentClass || ""),
        sanitizeCsvCell(s.assignedFila || ""),
        sanitizeCsvCell(
          s.status === "submitted"
            ? "Consegnato"
            : s.locked
            ? "Bloccato"
            : s.status === "offline"
            ? "Non connesso"
            : s.status === "waiting"
            ? "In attesa"
            : s.status === "self_evaluating"
            ? "Autovalutazione"
            : isStudentStuck(s)
            ? "Fermo >3m"
            : "In prova"
        ),
        String(safeAnswered),
        String(safeTotal),
        `${Math.min(100, Math.max(0, s.currentProgressPercent || 0))}%`,
        String(Math.max(0, Number(s.tabSwitches) || 0)),
        String(Math.max(0, Number(s.pasteAttempts) || 0)),
        String(Math.max(0, Number(s.splitScreenAttempts) || 0)),
        s.locked ? "SI" : "NO",
        sanitizeCsvCell(blindLimMode ? (s.locked ? "Modalita LIM cieca" : "") : s.lockReason || ""),
        sanitizeCsvCell(s.joinedAt && Number.isFinite(Date.parse(s.joinedAt)) ? new Date(s.joinedAt).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : ""),
        sanitizeCsvCell(s.lastHeartbeat && Number.isFinite(Date.parse(s.lastHeartbeat)) ? new Date(s.lastHeartbeat).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : ""),
      ];
    });
    const absentRows = absentEntries.map((entry) => [
      sanitizeCsvCell(blindLimMode ? `Codice ${entry.code}` : `${entry.fullName} (${entry.code})`),
      sanitizeCsvCell(entry.code),
      sanitizeCsvCell(entry.className || ""),
      sanitizeCsvCell(""),
      sanitizeCsvCell("Assente (non connesso)"),
      "0",
      "0",
      "0%",
      "0",
      "0",
      "0",
      "NO",
      sanitizeCsvCell(""),
      sanitizeCsvCell(""),
      sanitizeCsvCell(""),
    ]);
    const rows = [headers, ...presentRows, ...absentRows];
    const csvContent = "\uFEFF" + rows.map((r) => r.join(";")).join("\r\n");
    const safePinSlug = cleanPin.replace(/[^A-Za-z0-9_-]+/g, "_") || "sessione";
    const blindSuffix = blindLimMode ? "_cieco" : "";
    downloadBlobFile(
      csvContent,
      `monitor_aula_${safePinSlug}${blindSuffix}_${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv;charset=utf-8;",
      1000
    );
  };

  const handleClearRoom = async () => {
    if (!cleanPin || clearing) return;
    const opPin = cleanPin;

    setClearing(true);
    setClearError(null);
    try {
      const relayClear = await mirrorRelayAction(opPin, { action: "clear_room" });
      let clearedAny = relayClear.ok;
      if (dbFirestore && !relayClear.firestoreSynced && !isFsQuotaCoolingDown()) {
        try {
          const liveColRef = query(collection(dbFirestore, "active_sessions", opPin, "live_students"), limit(150));
          const snap = await withPromiseTimeout(
            getDocs(liveColRef),
            12_000,
            "Timeout lettura elenco aula durante lo svuotamento."
          );

          if (!snap.empty) {
            // Delete in batches of 400 to respect Firestore batch limit of 500
            const docs = snap.docs;
            const chunkSize = 400;
            for (let i = 0; i < docs.length; i += chunkSize) {
              const chunk = docs.slice(i, i + chunkSize);
              const batch = writeBatch(dbFirestore);
              chunk.forEach((d) => batch.delete(d.ref));
              await withPromiseTimeout(
                batch.commit(),
                12_000,
                "Timeout svuotamento aula su Firestore."
              );
            }
          }
          clearedAny = true;
        } catch (fsErr) {
          if (isFirestoreQuotaExceededError(fsErr)) {
            markFsQuotaExceeded();
          }
          if (!clearedAny) throw fsErr;
        }
      }

      if (!clearedAny) {
        throw new Error("Impossibile svuotare l'aula. Verifica i permessi o la connessione.");
      }

      if (!mountedRef.current || activePinRef.current !== opPin) return;
      // Also ensure local state is immediately cleared without waiting for listener
      progressChangedAtRef.current = {};
      lastRelaySeenHbRef.current = {};
      firestoreStudentsRef.current = [];
      relayStudentsRef.current = [];
      setStudents([]);
      setClearSuccess(true);
      setConfirmClear(false);
      scheduleTimer(() => setClearSuccess(false), 3500);
    } catch (err: any) {
      console.warn("Svuotamento aula non riuscito:", err);
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      setClearError(err?.message || "Impossibile svuotare l'aula. Verifica i permessi o la connessione.");
      scheduleTimer(() => setClearError(null), 5000);
    } finally {
      if (mountedRef.current) setClearing(false);
    }
  };

  // Remote unlock: the student app listens for a new remoteUnlockId on its own
  // live_students document and drops the blocking overlay as soon as it changes.
  const handleRemoteUnlock = async (studentId: string) => {
    if (!cleanPin || unlockingId) return;
    const opPin = cleanPin;
    setUnlockingId(studentId);
    const unlockId = `u_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      const relayUnlock = await mirrorRelayAction(opPin, { action: "unlock", studentId, remoteUnlockId: unlockId });
      let unlockedAny = relayUnlock.ok;
      if (dbFirestore && !relayUnlock.firestoreSynced && !isFsQuotaCoolingDown()) {
        try {
          const targetStudent = resolvedStudents.find((s) => s.id === studentId);
          await updateDoc(doc(dbFirestore, "active_sessions", opPin, "live_students", studentId), {
            remoteUnlockId: unlockId,
            lockState: "unlocked",
            locked: false,
            unlockedAt: new Date().toISOString(),
            unlockedLockId: targetStudent?.locked && targetStudent?.lockId ? targetStudent.lockId.slice(0, 128) : "",
          });
          unlockedAny = true;
        } catch (fsErr) {
          if (isFirestoreQuotaExceededError(fsErr)) {
            markFsQuotaExceeded();
          }
          if (!unlockedAny) throw fsErr;
        }
      }
      if (!unlockedAny) {
        throw new Error("Impossibile sbloccare la postazione dello studente: verifica la connessione.");
      }
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      void fetchRelayStudents(opPin, { ramOnly: firestoreLiveHealthyRef.current || isFsQuotaCoolingDown() });
      setUnlockSuccessId(studentId);
      scheduleTimer(() => setUnlockSuccessId(null), 3500);
    } catch (err: any) {
      console.warn("Sblocco remoto non riuscito:", err);
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      setNoticeError(err?.message || "Impossibile sbloccare la postazione dello studente. Riprova tra poco.");
      scheduleTimer(() => setNoticeError(null), 5000);
    } finally {
      if (mountedRef.current) setUnlockingId(null);
    }
  };

  // Batch remote unlock: unlocks locked students in the active class filter (or entire room when classFilter === "ALL")
  const handleUnlockAll = async () => {
    if (!cleanPin || unlockingAll) return;
    const opPin = cleanPin;
    const lockedStudents = resolvedStudents.filter((s) => {
      if (!s.locked) return false;
      if (classFilter !== "ALL" && normalizeClassLabel(s.studentClass) !== classFilter) {
        return false;
      }
      return true;
    });
    if (lockedStudents.length === 0) return;

    setUnlockingAll(true);
    setNoticeError(null);
    try {
      const nowIso = new Date().toISOString();
      const baseUnlockId = `u_all_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const targetIds = lockedStudents.map((s) => s.id);
      const relayUnlockAll = await mirrorRelayAction(opPin, {
        action: "unlock_all",
        remoteUnlockId: baseUnlockId,
        ...(classFilter !== "ALL" ? { studentIds: targetIds } : {}),
      });
      let unlockedAny = relayUnlockAll.ok;
      if (dbFirestore && !relayUnlockAll.firestoreSynced && !isFsQuotaCoolingDown()) {
        const results = await Promise.allSettled(
          lockedStudents.map((s) =>
            updateDoc(doc(dbFirestore, "active_sessions", opPin, "live_students", s.id), {
              remoteUnlockId: `${baseUnlockId}_${s.id}`,
              lockState: "unlocked",
              locked: false,
              unlockedAt: nowIso,
              unlockedLockId: s.lockId ? s.lockId.slice(0, 128) : "",
            })
          )
        );
        if (results.some((r) => r.status === "fulfilled")) {
          unlockedAny = true;
        }
      }
      if (!unlockedAny) {
        throw new Error("Impossibile completare lo sblocco cumulativo: verifica la connessione.");
      }
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      void fetchRelayStudents(opPin, { ramOnly: firestoreLiveHealthyRef.current || isFsQuotaCoolingDown() });
      setUnlockAllSuccess(true);
      scheduleTimer(() => setUnlockAllSuccess(false), 3500);
    } catch (err: any) {
      console.warn("Sblocco cumulativo aula non riuscito:", err);
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      setNoticeError(err?.message || "Impossibile completare lo sblocco cumulativo.");
      scheduleTimer(() => setNoticeError(null), 5000);
    } finally {
      if (mountedRef.current) setUnlockingAll(false);
    }
  };

  const [removingId, setRemovingId] = useState<string | null>(null);

  const handleRemoveStudent = async (studentId: string) => {
    if (!cleanPin || removingId) return;
    const opPin = cleanPin;
    setRemovingId(studentId);
    try {
      const relayRemove = await mirrorRelayAction(opPin, { action: "remove", studentId });
      let removedAny = relayRemove.ok;
      if (dbFirestore && !relayRemove.firestoreSynced && !isFsQuotaCoolingDown()) {
        try {
          await deleteDoc(doc(dbFirestore, "active_sessions", opPin, "live_students", studentId));
          removedAny = true;
        } catch (fsErr) {
          if (isFirestoreQuotaExceededError(fsErr)) {
            markFsQuotaExceeded();
          }
          if (!removedAny) throw fsErr;
        }
      }
      if (!removedAny) {
        throw new Error("Impossibile rimuovere la postazione dall'aula live: verifica la connessione.");
      }
      delete lastRelaySeenHbRef.current[studentId];
      relayStudentsRef.current = relayStudentsRef.current.filter((s) => s.id !== studentId);
      firestoreStudentsRef.current = firestoreStudentsRef.current.filter((s) => s.id !== studentId);
      applyMergedLiveStudents();
    } catch (err: any) {
      console.warn("Rimozione studente non riuscita:", err);
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      setNoticeError(err?.message || "Impossibile rimuovere la postazione dall'aula live.");
      scheduleTimer(() => setNoticeError(null), 5000);
    } finally {
      if (mountedRef.current) setRemovingId(null);
    }
  };

  const zeroPiiLiveCount = useMemo(
    () => resolvedStudents.reduce((acc, s) => acc + (isZeroPiiSyntheticEmail(s.studentEmail) ? 1 : 0), 0),
    [resolvedStudents]
  );
  const hasAnyZeroPiiLiveStudent = zeroPiiLiveCount > 0;

  const activeRollCall =
    (activeMonitoredSession?.zeroPiiMode || hasAnyZeroPiiLiveStudent) &&
    zeroPiiLookupMap &&
    zeroPiiLookupMap.size > 0
      ? computeZeroPiiRollCall(zeroPiiLookupMap, resolvedStudents, {
          allowedClasses: activeMonitoredSession?.allowedClasses,
          targetClass: activeMonitoredSession?.targetClass,
          activeClassFilter: classFilter,
        })
      : null;

  // Play an audible classroom chime on the teacher monitor right when the active exam expires.
  // Only fires on live transition (>0 -> <=0) so opening an already-expired session never chimes.
  useEffect(() => {
    const unlockAudio = () => {
      primeExamAlertAudio();
    };
    window.addEventListener("pointerdown", unlockAudio, { passive: true });
    window.addEventListener("keydown", unlockAudio, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);

  useEffect(() => {
    setExpiryBannerMsg(null);
  }, [cleanPin, activeMonitoredSession?.expiry]);

  const onFinalizeExpiredSessionRef = useRef(onFinalizeExpiredSession);
  onFinalizeExpiredSessionRef.current = onFinalizeExpiredSession;
  const studentsForExpiryRef = useRef(students);
  studentsForExpiryRef.current = students;
  const extendedAutoFinalizeKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!cleanPin || !activeMonitoredSession?.active || !activeMonitoredSession?.expiry) return;
    const expiryIso = String(activeMonitoredSession.expiry);
    const expiryKey = `${cleanPin}|${expiryIso}`;

    const triggerAutoFinalizeWithFollowUp = (
      opPin: string,
      initialDelayMs: number,
      onCancelled?: () => void
    ) => {
      scheduleTimer(async () => {
        if (activePinRef.current !== opPin) {
          // Do not burn the fired key if the teacher switched PIN during the grace window
          onCancelled?.();
          return;
        }
        const result = await onFinalizeExpiredSessionRef.current?.(opPin, { autoTriggered: true, isFollowUpSweep: false });
        const needsFollowUp =
          result &&
          ((typeof result.deferredCount === "number" && result.deferredCount > 0) ||
            (typeof result.failedCount === "number" && result.failedCount > 0) ||
            (typeof result.savedNvCount === "number" && result.savedNvCount > 0));
        if (needsFollowUp) {
          scheduleTimer(() => {
            if (activePinRef.current === opPin) {
              void onFinalizeExpiredSessionRef.current?.(opPin, { autoTriggered: true, isFollowUpSweep: true });
            }
          }, 50_000);
        }
      }, initialDelayMs);
    };

    const checkExpiry = () => {
      const nowMs = Date.now() + serverClockOffsetMs;
      const targetMs = parseExamExpiryMs(expiryIso, nowMs);
      if (targetMs === null) return;
      const diff = targetMs - nowMs;
      if (diff > 0) {
        sawFutureExpiryKeyRef.current[expiryKey] = true;
      } else if (sawFutureExpiryKeyRef.current[expiryKey] && expirySoundFiredKeyRef.current !== expiryKey) {
        expirySoundFiredKeyRef.current = expiryKey;
        if (expirySoundEnabled) {
          void playExamExpirySound();
        }
        setExpiryBannerMsg(
          `Tempo scaduto per la verifica PIN ${cleanPin}! Calcolo automatico dei voti per tutti gli studenti in corso...`
        );
      }

      // Base expiry and `maxExtendedExpiry` are finalized dashboard-wide by TeacherDashboard.
      // Here we additionally watch intermediate per-student BES / individual extension deadlines
      // so each student cohort is finalized promptly when its own deadline expires.
      const maxExtMs = parseExamExpiryMs(activeMonitoredSession.maxExtendedExpiry, nowMs);
      const extDeadlines = collectExtendedSessionDeadlines(
        expiryIso,
        null,
        studentsForExpiryRef.current,
        nowMs
      );
      const extPrefix = `${cleanPin}|EXT|`;
      const candidateExtKeys = new Set<string>(extDeadlines.map((iso) => `${extPrefix}${iso}`));
      for (const seenKey of Object.keys(sawFutureExpiryKeyRef.current)) {
        if (seenKey.startsWith(extPrefix)) {
          candidateExtKeys.add(seenKey);
        }
      }
      let hasFutureDeadline = diff > 0;
      let triggeredExtSweepThisTick = false;
      for (const extKey of candidateExtKeys) {
        const extIso = extKey.slice(extPrefix.length);
        const extMs = parseExamExpiryMs(extIso, nowMs);
        if (extMs === null) continue;
        // Skip maxExtendedExpiry itself (already coordinated by TeacherDashboard)
        if (maxExtMs !== null && Math.abs(extMs - maxExtMs) < 1500) continue;
        if (extMs > nowMs) {
          hasFutureDeadline = true;
          sawFutureExpiryKeyRef.current[extKey] = true;
        } else if (
          sawFutureExpiryKeyRef.current[extKey] &&
          onFinalizeExpiredSessionRef.current &&
          !extendedAutoFinalizeKeysRef.current.has(extKey)
        ) {
          extendedAutoFinalizeKeysRef.current.add(extKey);
          if (!triggeredExtSweepThisTick) {
            triggeredExtSweepThisTick = true;
            triggerAutoFinalizeWithFollowUp(cleanPin, 22_000, () => {
              extendedAutoFinalizeKeysRef.current.delete(extKey);
            });
          }
        }
      }
      return hasFutureDeadline;
    };

    let disposed = false;
    let nextTickTimer: number | null = null;
    const scheduleLoop = () => {
      if (disposed) return;
      const hasFuture = checkExpiry();
      const delayMs = hasFuture ? 1000 : 10_000;
      nextTickTimer = window.setTimeout(scheduleLoop, delayMs);
    };
    scheduleLoop();
    return () => {
      disposed = true;
      if (nextTickTimer !== null) window.clearTimeout(nextTickTimer);
    };
  }, [cleanPin, activeMonitoredSession?.active, activeMonitoredSession?.expiry, activeMonitoredSession?.maxExtendedExpiry, serverClockOffsetMs, expirySoundEnabled]);

  const handleExtendStudentTime = async (student: LiveStudentData, minutesToAdd: number) => {
    if (!cleanPin || extendingId) return;
    const opPin = cleanPin;
    setExtendingId(student.id);
    setNoticeError(null);
    try {
      const currentAnchor = student.extendedExpiryIso || student.besExpiryIso || activeMonitoredSession?.expiry || null;
      const nextIso = addMinutesToExpiryIso(currentAnchor, minutesToAdd, Date.now() + serverClockOffsetMs);
      const relayExtend = await mirrorRelayAction(opPin, { action: "extend", studentId: student.id, extendedExpiryIso: nextIso });
      let extendedOkAny = relayExtend.ok;
      if (dbFirestore && !relayExtend.firestoreSynced && !isFsQuotaCoolingDown()) {
        try {
          await updateDoc(doc(dbFirestore, "active_sessions", opPin, "live_students", student.id), {
            extendedExpiryIso: nextIso,
          });
          extendedOkAny = true;
        } catch (fsErr) {
          if (isFirestoreQuotaExceededError(fsErr)) {
            markFsQuotaExceeded();
          }
          if (!extendedOkAny) throw fsErr;
        }
      }
      if (!extendedOkAny) {
        throw new Error("errore di rete");
      }
      // Keep session-level maxExtendedExpiry up to date so autoReleaseSolutions waits for this extension
      const nowForMaxMs = Date.now() + serverClockOffsetMs;
      const currentMaxMs = parseExamExpiryMs(activeMonitoredSession?.maxExtendedExpiry, nowForMaxMs);
      const nextMs = parseExamExpiryMs(nextIso, nowForMaxMs);
      if (nextMs !== null && (currentMaxMs === null || nextMs > currentMaxMs)) {
        let maxUpdated = relayExtend.ok;
        if (dbFirestore && !relayExtend.firestoreSynced && !isFsQuotaCoolingDown()) {
          try {
            await updateDoc(doc(dbFirestore, "active_sessions", opPin), {
              maxExtendedExpiry: nextIso,
            });
            maxUpdated = true;
          } catch (syncMaxErr) {
            if (isFirestoreQuotaExceededError(syncMaxErr)) {
              markFsQuotaExceeded();
            }
            console.warn("Aggiornamento maxExtendedExpiry sessione non riuscito (non bloccante):", syncMaxErr);
          }
        }
        if (maxUpdated) {
          onSessionMaxExtended?.(opPin, nextIso);
        }
      }
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      void fetchRelayStudents(opPin, { ramOnly: firestoreLiveHealthyRef.current || isFsQuotaCoolingDown() });
      setExtendedOk({ id: student.id, minutes: minutesToAdd });
      scheduleTimer(
        () =>
          setExtendedOk((prev) =>
            prev && prev.id === student.id && prev.minutes === minutesToAdd ? null : prev
          ),
        3500
      );
    } catch (err: any) {
      console.warn("Estensione tempo studente non riuscita:", err);
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      const errMsg = `Impossibile concedere +${minutesToAdd} min: ${err?.message || "errore"}`;
      setNoticeError(errMsg);
      scheduleTimer(() => setNoticeError((prev) => (prev === errMsg ? null : prev)), 5000);
    } finally {
      if (mountedRef.current) setExtendingId(null);
    }
  };

  const handleSendNotice = async (studentId: string) => {
    const clean = noticeText.trim().slice(0, 280);
    if (!cleanPin || !clean || sendingNotice) return;
    const opPin = cleanPin;
    setSendingNotice(true);
    setNoticeError(null);
    try {
      const nowIso = new Date().toISOString();
      const relayNotice = await mirrorRelayAction(opPin, { action: "notice", studentId, teacherNotice: clean, teacherNoticeAt: nowIso });
      let sentAny = relayNotice.ok;
      if (dbFirestore && !relayNotice.firestoreSynced && !isFsQuotaCoolingDown()) {
        try {
          await updateDoc(doc(dbFirestore, "active_sessions", opPin, "live_students", studentId), {
            teacherNotice: clean,
            teacherNoticeAt: nowIso,
          });
          sentAny = true;
        } catch (fsErr) {
          if (isFirestoreQuotaExceededError(fsErr)) {
            markFsQuotaExceeded();
          }
          if (!sentAny) throw fsErr;
        }
      }
      if (!sentAny) {
        throw new Error("errore di rete o sessione scaduta");
      }
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      void fetchRelayStudents(opPin, { ramOnly: firestoreLiveHealthyRef.current || isFsQuotaCoolingDown() });
      setNoticeTargetId(null);
      setNoticeText("");
      setNoticeSentId(studentId);
      scheduleTimer(() => setNoticeSentId((prev) => (prev === studentId ? null : prev)), 4000);
    } catch (err: any) {
      console.warn("Invio avviso studente non riuscito:", err);
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      const errMsg = err?.code === "permission-denied"
        ? "Invio messaggio bloccato dalle regole Firestore (permessi insufficienti o campo non consentito)."
        : `Impossibile inviare l'avviso allo studente: ${err?.message || "errore di rete"}`;
      setNoticeError(errMsg);
      scheduleTimer(() => setNoticeError((prev) => (prev === errMsg ? null : prev)), 6000);
    } finally {
      if (mountedRef.current) setSendingNotice(false);
    }
  };

  const handleClearNotice = async (studentId: string) => {
    if (!cleanPin || clearingNoticeId) return;
    const opPin = cleanPin;
    setClearingNoticeId(studentId);
    setNoticeError(null);
    try {
      const relayClearNotice = await mirrorRelayAction(opPin, { action: "clear_notice", studentId });
      let clearedAny = relayClearNotice.ok;
      if (dbFirestore && !relayClearNotice.firestoreSynced && !isFsQuotaCoolingDown()) {
        try {
          await updateDoc(doc(dbFirestore, "active_sessions", opPin, "live_students", studentId), {
            teacherNotice: "",
            teacherNoticeAt: "",
          });
          clearedAny = true;
        } catch (fsErr) {
          if (isFirestoreQuotaExceededError(fsErr)) {
            markFsQuotaExceeded();
          }
          if (!clearedAny) throw fsErr;
        }
      }
      if (!clearedAny) {
        throw new Error("errore di rete o sessione scaduta");
      }
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      void fetchRelayStudents(opPin, { ramOnly: firestoreLiveHealthyRef.current || isFsQuotaCoolingDown() });
      if (noticeTargetId === studentId) {
        setNoticeTargetId(null);
        setNoticeText("");
      }
    } catch (err: any) {
      console.warn("Rimozione avviso studente non riuscita:", err);
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      const errMsg = `Impossibile rimuovere l'avviso: ${err?.message || "errore"}`;
      setNoticeError(errMsg);
      scheduleTimer(() => setNoticeError((prev) => (prev === errMsg ? null : prev)), 5000);
    } finally {
      if (mountedRef.current) setClearingNoticeId(null);
    }
  };

  const persistMonitorSessionDocAction = async (
    opPin: string,
    relayPayload: Record<string, any>,
    firestorePatch: Record<string, any>
  ) => {
    const relayRes = await mirrorRelayAction(opPin, relayPayload);
    let persistedAny = relayRes.ok;
    if (dbFirestore && !relayRes.firestoreSynced && !isFsQuotaCoolingDown()) {
      try {
        await updateDoc(doc(dbFirestore, "active_sessions", opPin), firestorePatch);
        persistedAny = true;
      } catch (fsErr) {
        if (isFirestoreQuotaExceededError(fsErr)) {
          markFsQuotaExceeded();
        }
        if (!persistedAny) throw fsErr;
      }
    }
    if (!persistedAny) {
      throw new Error("errore di rete o sessione scaduta");
    }
  };

  const handleSendClassNotice = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = classNoticeInput.trim().slice(0, 280);
    if (!cleanPin || !clean || sendingClassNotice) return;
    const opPin = cleanPin;
    setSendingClassNotice(true);
    setClassNoticeFeedback(null);
    const effectiveTarget = noticeTargetClasses.length > 1 ? classNoticeTargetClass : "ALL";
    const targetCls = effectiveTarget === "ALL" ? "" : normalizeClassLabel(effectiveTarget).slice(0, 40);
    try {
      const nowIso = new Date().toISOString();
      await persistMonitorSessionDocAction(
        opPin,
        {
          action: "class_notice",
          classNotice: clean,
          classNoticeAt: nowIso,
          classNoticeTargetClass: targetCls,
        },
        {
          classNotice: clean,
          classNoticeAt: nowIso,
          classNoticeTargetClass: targetCls,
        }
      );
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      setActiveClassNotice({ text: clean, at: nowIso, targetClass: targetCls || undefined });
      setClassNoticeInput("");
      setClassNoticeFeedback({
        type: "success",
        msg: targetCls
          ? `Avviso trasmesso in tempo reale alla classe ${targetCls} ✓`
          : "Avviso trasmesso in tempo reale a tutta la classe ✓",
      });
      scheduleTimer(() => setClassNoticeFeedback(null), 4000);
    } catch (err: any) {
      console.warn("Invio avviso alla classe non riuscito:", err);
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      setClassNoticeFeedback({
        type: "error",
        msg:
          err?.code === "permission-denied"
            ? "Invio bloccato dalle regole Firestore (verifica permessi sessione)."
            : `Impossibile inviare l'avviso alla classe: ${err?.message || "errore"}`,
      });
      scheduleTimer(() => setClassNoticeFeedback(null), 6000);
    } finally {
      if (mountedRef.current) setSendingClassNotice(false);
    }
  };

  const handleClearClassNotice = async () => {
    if (!cleanPin || sendingClassNotice) return;
    const opPin = cleanPin;
    setSendingClassNotice(true);
    setClassNoticeFeedback(null);
    try {
      await persistMonitorSessionDocAction(
        opPin,
        { action: "clear_class_notice" },
        {
          classNotice: "",
          classNoticeAt: "",
          classNoticeTargetClass: "",
        }
      );
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      setActiveClassNotice(null);
      setClassNoticeFeedback({
        type: "success",
        msg: "Avviso di classe rimosso ✓",
      });
      scheduleTimer(() => setClassNoticeFeedback(null), 3500);
    } catch (err: any) {
      console.warn("Rimozione avviso classe non riuscita:", err);
      if (!mountedRef.current || activePinRef.current !== opPin) return;
      setClassNoticeFeedback({
        type: "error",
        msg: `Impossibile rimuovere l'avviso: ${err?.message || "errore"}`,
      });
    } finally {
      if (mountedRef.current) setSendingClassNotice(false);
    }
  };

  const liveSessions = sessions.filter((s) => (isSessionLive ? isSessionLive(s) : s.active));

  // Defense in depth: if monitor opens with no PIN selected while live sessions exist, select the latest one.
  useEffect(() => {
    if (!cleanPin && liveSessions.length > 0 && onSelectPin) {
      onSelectPin(liveSessions[0].pin);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanPin, liveSessions.length]);

  return (
    <div className="space-y-5 animate-fadeIn text-left">
      {/* Session selector: each PIN is a separate classroom */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] space-y-3">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-2.5 flex-wrap">
              <span>Sessioni d&apos;aula attive</span>
              <span className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-300 tabular-nums">
                · {liveSessions.length} in corso
              </span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#8E9AAE] mt-1">
              Ogni PIN rappresenta un&apos;aula separata: seleziona la classe da monitorare.
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {liveSessions.length > 0 && onTerminateAllSessions && (
              confirmingAll ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setConfirmingAll(false); onTerminateAllSessions(); }}
                    disabled={terminatingAll}
                    className="px-2.5 py-1.5 rounded-xl bg-red-600 border border-red-500 text-white hover:bg-red-500 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                    title="Conferma terminazione di tutte le sessioni"
                  >
                    {terminatingAll ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <StopCircle className="w-3.5 h-3.5" />}
                    <span>{terminatingAll ? "Terminazione..." : "Conferma tutte"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingAll(false)}
                    disabled={terminatingAll}
                    className="px-2 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                    title="Annulla"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingAll(true)}
                  disabled={terminatingAll}
                  className="px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/70 border border-red-500/35 text-red-700 dark:text-red-300 hover:text-white hover:bg-red-600 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                  title="Termina e annulla tutte le sessioni d'aula attive"
                >
                  {terminatingAll ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <StopCircle className="w-3.5 h-3.5" />
                  )}
                  <span>{terminatingAll ? "Terminazione..." : "Termina e annulla tutte"}</span>
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => {
                onRefreshSessions?.();
                void refreshLiveStudentsNow(false);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Ricarica l'elenco delle sessioni e delle presenze in aula"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSessions || refreshingLive ? "animate-spin" : ""}`} />
              <span>Aggiorna</span>
            </button>
          </div>
        </div>

        {loadingSessions && liveSessions.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            Caricamento delle sessioni del docente...
          </p>
        ) : liveSessions.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Nessuna sessione attiva. Attiva una prova dal pannello &quot;Attivazione Sessione Live&quot; per comparire qui.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {liveSessions.map((s) => {
              const selected = (s.pin || "").trim().toUpperCase() === cleanPin;
              const isTerminating = terminatingPin === s.pin;
              return (
                <div key={s.pin} className="relative group">
                  <button
                    type="button"
                    onClick={() => onSelectPin?.(s.pin)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer ${
                      selected
                        ? "bg-blue-50/90 dark:bg-blue-950/35 border-blue-500/45 ring-1 ring-blue-500/25"
                        : "bg-slate-100 dark:bg-[#0C0F14] border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.2]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pr-7">
                      <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">PIN {s.pin}</span>
                      <div className="flex items-center gap-1">
                        {s.targetClass && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-800 dark:text-blue-200 border border-blue-500/30 font-bold uppercase">
                            {s.targetClass}
                          </span>
                        )}
                        {selected && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-bold uppercase">
                            In monitoraggio
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 truncate">{s.title}</p>
                    {(() => {
                      const expMs = parseExamExpiryMs(s.expiry, currentTime);
                      const maxExtMs = parseExamExpiryMs(s.maxExtendedExpiry, currentTime);
                      return (
                        <>
                          {expMs !== null && (
                            <p className="text-[10px] text-slate-500 font-mono">
                              Scadenza: {new Date(expMs).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                            </p>
                          )}
                          {maxExtMs !== null &&
                            maxExtMs > currentTime &&
                            (expMs === null || maxExtMs > expMs + 30_000) && (
                              <p className="text-[10px] text-sky-700 dark:text-sky-300 font-mono font-semibold">
                                ⏱️ Estesa fino alle{" "}
                                {new Date(maxExtMs).toLocaleTimeString("it-IT", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </p>
                            )}
                        </>
                      );
                    })()}
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      {s.deferSolutions && (
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-bold border ${
                            s.solutionsReleased
                              ? "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30"
                              : Array.isArray(s.releasedClasses) && s.releasedClasses.length > 0
                              ? "bg-blue-500/15 text-blue-800 dark:text-blue-200 border-blue-500/30"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {s.solutionsReleased
                            ? "🔓 Soluzioni Pubblicate"
                            : Array.isArray(s.releasedClasses) && s.releasedClasses.length > 0
                            ? `🔓 Pubbliche: ${s.releasedClasses.join(", ")}`
                            : "🔒 Soluzioni Differite"}
                        </span>
                      )}
                      {s.deferSolutions && s.autoReleaseSolutions && !s.solutionsReleased && (() => {
                        const autoMs = getEffectiveAutoReleaseDeadlineMs({
                          expiry: s.expiry,
                          createdAt: s.createdAt,
                          maxExtendedExpiry: s.maxExtendedExpiry,
                          besExtraTimePercent: s.besOptions?.extraTimePercent,
                          nowMs: currentTime,
                        });
                        const timeLabel = autoMs
                          ? new Date(autoMs).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })
                          : "";
                        return (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-800 dark:text-sky-200 border border-sky-500/30 font-bold">
                            ⏰ Auto-rilascio{timeLabel ? ` ${timeLabel}` : ""}
                          </span>
                        );
                      })()}
                      {!resolveEnforceMinSubmitTime(s) && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-bold">
                          ⚡ Consegna libera
                        </span>
                      )}
                      {!!s.besOptions?.extraTimePercent && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-bold">
                          ♿ BES +{s.besOptions.extraTimePercent}% tempo
                        </span>
                      )}
                      {s.besOptions?.reduceDistractors && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-bold">
                          3 opzioni
                        </span>
                      )}
                      {s.mixFilaAB && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#818CF8]/15 text-[#4338CA] dark:text-[#A5B4FC] border border-[#818CF8]/30 font-bold">
                          Fila A/B
                        </span>
                      )}
                      {s.allowQuestionReadAloud && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/25 font-mono font-bold">
                          Lettura vocale
                        </span>
                      )}
                      {s.allowRecoveryPlan && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/30 font-mono font-bold">
                          Piano Recupero IA
                        </span>
                      )}
                      {s.disableAiOpenGrading && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-800 dark:text-amber-200 border border-amber-500/30 font-mono font-bold">
                          Aperte Solo Docente
                        </span>
                      )}
                      {s.zeroPiiMode && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-mono font-bold">
                          Pseudonimizzazione
                        </span>
                      )}
                    </div>
                  </button>
                  {onTerminateSession && (
                    confirmingPin === s.pin ? (
                      <div className="absolute top-2 right-2 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTerminateSession(s.pin);
                            setConfirmingPin(null);
                          }}
                          disabled={isTerminating || terminatingAll}
                          className="px-2 py-1 rounded-lg bg-red-600 border border-red-500 text-white hover:bg-red-500 text-[10px] font-bold cursor-pointer transition-colors disabled:opacity-50"
                          title="Conferma terminazione"
                        >
                          {isTerminating ? <RefreshCw className="w-3 h-3 animate-spin" /> : "Conferma"}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmingPin(null);
                          }}
                          disabled={isTerminating || terminatingAll}
                          className="px-1.5 py-1 rounded-lg bg-slate-50/95 dark:bg-[#0C0F14]/80 border border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-[10px] font-bold cursor-pointer transition-colors disabled:opacity-50"
                          title="Annulla"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmingPin(s.pin);
                        }}
                        disabled={isTerminating || terminatingAll}
                        className="absolute top-2 right-2 p-1 rounded-lg bg-slate-50/95 dark:bg-[#0C0F14]/80 border border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 hover:border-red-500/40 hover:bg-red-100/80 dark:hover:bg-red-950/60 transition-colors cursor-pointer disabled:opacity-50"
                        title="Termina e annulla questa sessione d'aula"
                      >
                        {isTerminating ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <StopCircle className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {snapshotError && (
        <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-800 dark:text-red-200 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-700 dark:text-red-400" />
          <span>{snapshotError}</span>
        </div>
      )}

      {clearError && (
        <div className="p-3 rounded-2xl bg-red-500/15 border border-red-500/40 text-red-800 dark:text-red-200 text-xs flex items-start gap-2 animate-fadeIn">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-700 dark:text-red-400" />
          <span>⚠️ {clearError}</span>
        </div>
      )}

      {expiryBannerMsg && (
        <div className="p-3.5 rounded-2xl bg-amber-500/20 border border-amber-400/50 text-amber-900 dark:text-amber-100 text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-3 shadow-lg animate-fadeIn">
          <div className="flex items-center gap-2.5">
            <Bell className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <span>{expiryBannerMsg}</span>
          </div>
          <div className="flex items-center gap-2">
            {cleanPin && onFinalizeExpiredSession && (
              <button
                type="button"
                disabled={finalizingExpiredPin === cleanPin}
                onClick={() => void onFinalizeExpiredSession(cleanPin, { autoTriggered: false })}
                className="px-3 py-1.5 rounded-xl bg-blue-500/25 hover:bg-blue-500/35 border border-blue-400/50 text-blue-900 dark:text-blue-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                {finalizingExpiredPin === cleanPin ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      {finalizingExpiredProgress
                        ? `${finalizingExpiredProgress.label || "Calcolo"} (${finalizingExpiredProgress.current}/${finalizingExpiredProgress.total})`
                        : "Calcolo voti..."}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-300" />
                    <span>Calcola voti mancanti / N.V.</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpiryBannerMsg(null)}
              className="p-1 text-amber-800 dark:text-amber-200 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              aria-label="Chiudi avviso scadenza"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {noticeError && (
        <div className="p-3 rounded-2xl bg-red-500/15 border border-red-500/40 text-red-800 dark:text-red-200 text-xs flex items-center justify-between gap-2 animate-fadeIn">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-700 dark:text-red-400 mt-0.5" />
            <span>{noticeError}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeError(null)}
            className="p-1 text-red-700 dark:text-red-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Banner with PIN & Status */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex rounded-full h-2.5 w-2.5 bg-blue-400 shrink-0" />
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-2 flex-wrap tracking-tight">
              <span>Monitoraggio Live dell'Aula</span>
              {cleanPin ? (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(cleanPin);
                      if (ok) {
                        setCopiedPin(true);
                        scheduleTimer(() => setCopiedPin(false), 1800);
                      }
                    }}
                    title="Copia PIN negli appunti per condividerlo con la classe"
                    className="inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-[#0C0F14] hover:bg-slate-200/80 dark:hover:bg-[#1B222D] text-[#4338CA] dark:text-[#818CF8] font-mono font-bold border border-[#DCE2EC] dark:border-white/[0.08] hover:border-[#818CF8]/45 tabular-nums cursor-pointer transition-colors"
                  >
                    <span>PIN: {cleanPin}</span>
                    {copiedPin ? (
                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3 text-slate-600 dark:text-[#8E9AAE]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const shareUrl = `${window.location.origin}/?pin=${encodeURIComponent(cleanPin)}`;
                      const ok = await copyTextToClipboard(shareUrl);
                      if (ok) {
                        setCopiedShareLink(true);
                        scheduleTimer(() => setCopiedShareLink(false), 2000);
                      }
                    }}
                    title="Copia il link diretto con PIN precompilato da incollare su Google Classroom"
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold border border-blue-500/25 cursor-pointer transition-colors"
                  >
                    {copiedShareLink ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span>Link copiato</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3 h-3" />
                        <span>Copia link classe</span>
                      </>
                    )}
                  </button>
                </>
              ) : (
                <span className="text-xs px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-[#0C0F14] text-[#4338CA] dark:text-[#818CF8] font-mono font-bold border border-[#DCE2EC] dark:border-white/[0.08] tabular-nums">
                  PIN: —
                </span>
              )}
              {(() => {
                const maxExtMs = parseExamExpiryMs(activeMonitoredSession?.maxExtendedExpiry, currentTime);
                const baseExpMs = parseExamExpiryMs(activeMonitoredSession?.expiry, currentTime);
                if (maxExtMs === null || maxExtMs <= currentTime) return null;
                if (baseExpMs !== null && maxExtMs <= baseExpMs + 30_000) return null;
                return (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg bg-sky-500/12 text-sky-800 dark:text-sky-200 border border-sky-500/30 font-mono font-bold tabular-nums"
                    title="Scadenza effettiva più estesa considerando proroghe individuali/collettive attive"
                  >
                    <Clock className="w-3 h-3 text-sky-700 dark:text-sky-300" />
                    <span>
                      Estesa fino alle{" "}
                      {new Date(maxExtMs).toLocaleTimeString("it-IT", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </span>
                );
              })()}
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {examTitle ? `Verifica: "${examTitle}". ` : ""}Sincronizzazione in tempo reale con i tablet e computer degli alunni.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(() => {
            if (!activeMonitoredSession?.deferSolutions || !onToggleSolutionsReleased) return null;
            const released = !!activeMonitoredSession.solutionsReleased;
            const isBusy = togglingSolutionsPin === activeMonitoredSession.pin;
            const sessionClasses = Array.from(
              new Set(
                [
                  ...(Array.isArray(activeMonitoredSession.allowedClasses) ? activeMonitoredSession.allowedClasses : []),
                  ...(activeMonitoredSession.targetClass ? [activeMonitoredSession.targetClass] : []),
                  ...distinctClasses,
                ]
                  .map((c) => normalizeClassLabel(c))
                  .filter(Boolean)
              )
            ).sort(compareClassLabels);
            const releasedClsList = Array.isArray(activeMonitoredSession.releasedClasses)
              ? activeMonitoredSession.releasedClasses.map((c) => normalizeClassLabel(c))
              : [];

            return (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onToggleSolutionsReleased(activeMonitoredSession.pin, !released)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    released
                      ? "bg-blue-500/20 border-blue-500/40 text-blue-800 dark:text-blue-200 hover:bg-blue-500/30"
                      : "bg-amber-500/20 border-amber-500/40 text-amber-800 dark:text-amber-200 hover:bg-amber-500/30"
                  }`}
                  title={
                    released
                      ? "Nascondi nuovamente le risposte esatte e le spiegazioni agli studenti"
                      : "Sblocca in tempo reale risposte esatte e spiegazioni per tutta la sessione"
                  }
                >
                  {isBusy ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : released ? (
                    <Eye className="w-3.5 h-3.5 text-blue-700 dark:text-blue-300" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                  )}
                  <span>{released ? "Soluzioni Pubbliche (Nascondi)" : "Pubblica Soluzioni alla Classe"}</span>
                </button>
                {!released && onToggleAutoReleaseSolutions && (() => {
                  const autoOn = !!activeMonitoredSession.autoReleaseSolutions;
                  const isAutoBusy = togglingAutoReleasePin === activeMonitoredSession.pin;
                  const autoDeadlineMs = getEffectiveAutoReleaseDeadlineMs({
                    expiry: activeMonitoredSession.expiry,
                    createdAt: activeMonitoredSession.createdAt,
                    maxExtendedExpiry: activeMonitoredSession.maxExtendedExpiry,
                    besExtraTimePercent: activeMonitoredSession.besOptions?.extraTimePercent,
                    nowMs: currentTime,
                  });
                  const autoTimeStr = autoDeadlineMs
                    ? new Date(autoDeadlineMs).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })
                    : "";
                  return (
                    <button
                      type="button"
                      disabled={isAutoBusy}
                      onClick={() => onToggleAutoReleaseSolutions(activeMonitoredSession.pin, !autoOn)}
                      className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                        autoOn
                          ? "bg-sky-500/20 border-sky-400/50 text-sky-800 dark:text-sky-200 hover:bg-sky-500/30"
                          : "bg-slate-100 dark:bg-[#0C0F14] border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-sky-800 dark:hover:text-sky-200 hover:border-sky-400/40"
                      }`}
                      title={
                        autoOn
                          ? "Pubblicazione automatica allo scadere del tempo ATTIVA (attende eventuali proroghe e tempo extra BES). Clicca per passare allo sblocco solo manuale."
                          : "Attiva la pubblicazione automatica delle soluzioni alla classe allo scadere del tempo della prova."
                      }
                    >
                      {isAutoBusy ? (
                        <RefreshCw className="w-3 h-3 animate-spin" />
                      ) : (
                        <span>⏰</span>
                      )}
                      <span>
                        {autoOn
                          ? `Auto a scadenza: ON${autoTimeStr ? ` (${autoTimeStr})` : ""}`
                          : "Auto a scadenza: OFF"}
                      </span>
                    </button>
                  );
                })()}
                {sessionClasses.length > 1 && !released && sessionClasses.map((cls) => {
                  const clsReleased = releasedClsList.includes(cls);
                  return (
                    <button
                      key={`rel_${cls}`}
                      type="button"
                      disabled={isBusy}
                      onClick={() => onToggleSolutionsReleased(activeMonitoredSession.pin, !clsReleased, cls)}
                      className={`px-2 py-1.5 rounded-xl border text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                        clsReleased
                          ? "bg-blue-500/20 border-blue-400/50 text-blue-800 dark:text-blue-200 hover:bg-blue-500/30"
                          : "bg-slate-50 dark:bg-[#0C0F14]/70 border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-amber-800 dark:hover:text-amber-200 hover:border-amber-500/40"
                      }`}
                      title={
                        clsReleased
                          ? `Nascondi soluzioni solo per la classe ${cls}`
                          : `Pubblica le soluzioni solo per la classe ${cls}`
                      }
                    >
                      <span>{clsReleased ? `🔓 ${cls}` : `🔒 Solo ${cls}`}</span>
                    </button>
                  );
                })}
              </div>
            );
          })()}
          {activeMonitoredSession && onExtendSessionTime && (isSessionLive ? isSessionLive(activeMonitoredSession) : activeMonitoredSession.active) && (
            <div className="flex items-center gap-1 bg-slate-50 dark:bg-[#0C0F14]/70 border border-sky-500/30 rounded-xl px-1.5 py-1">
              <span className="text-[10px] font-bold text-sky-700 dark:text-sky-300 px-1 uppercase tracking-wider hidden md:inline">
                Proroga Classe:
              </span>
              <button
                type="button"
                disabled={extendingSessionPin === activeMonitoredSession.pin}
                onClick={() => onExtendSessionTime(activeMonitoredSession.pin, 5)}
                className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/30 border border-sky-500/30 text-sky-800 dark:text-sky-200 text-[11px] font-mono font-bold cursor-pointer disabled:opacity-50 transition-colors"
                title="Aggiungi 5 minuti alla scadenza di tutta la classe e all'eventuale auto-rilascio"
              >
                +5m
              </button>
              <button
                type="button"
                disabled={extendingSessionPin === activeMonitoredSession.pin}
                onClick={() => onExtendSessionTime(activeMonitoredSession.pin, 10)}
                className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/30 border border-sky-500/30 text-sky-800 dark:text-sky-200 text-[11px] font-mono font-bold cursor-pointer disabled:opacity-50 transition-colors"
                title="Aggiungi 10 minuti alla scadenza di tutta la classe e all'eventuale auto-rilascio"
              >
                +10m
              </button>
            </div>
          )}
          {activeMonitoredSession &&
            onToggleEnforceMinSubmitTime &&
            (isSessionLive ? isSessionLive(activeMonitoredSession) : activeMonitoredSession.active) && (() => {
              const minGateOn = resolveEnforceMinSubmitTime(activeMonitoredSession);
              const isBusyMinGate = togglingMinSubmitPin === activeMonitoredSession.pin;
              return (
                <button
                  type="button"
                  disabled={isBusyMinGate}
                  onClick={() => onToggleEnforceMinSubmitTime(activeMonitoredSession.pin, !minGateOn)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    minGateOn
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-200 hover:bg-amber-500/25"
                      : "bg-blue-500/15 border-blue-500/40 text-blue-800 dark:text-blue-200 hover:bg-blue-500/25"
                  }`}
                  title={
                    minGateOn
                      ? "Blocco consegna anticipata al 70% del tempo ATTIVO. Clicca per consentire subito la consegna libera a tutta la classe."
                      : "Consegna libera attiva (nessuna attesa del 70%). Clicca per riattivare il vincolo del 70% del tempo."
                  }
                >
                  {isBusyMinGate ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : minGateOn ? (
                    <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-300" />
                  )}
                  <span>{minGateOn ? "Blocco 70%: ON" : "Consegna libera"}</span>
                </button>
              );
            })()}
          {activeMonitoredSession &&
            onToggleQuestionReadAloud &&
            (isSessionLive ? isSessionLive(activeMonitoredSession) : activeMonitoredSession.active) && (() => {
              const readAloudOn = !!activeMonitoredSession.allowQuestionReadAloud;
              const isBusyReadAloud = togglingReadAloudPin === activeMonitoredSession.pin;
              return (
                <button
                  type="button"
                  disabled={isBusyReadAloud}
                  onClick={() => onToggleQuestionReadAloud(activeMonitoredSession.pin, !readAloudOn)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    readAloudOn
                      ? "bg-blue-500/20 border-blue-500/40 text-blue-800 dark:text-blue-200 hover:bg-blue-500/30"
                      : "bg-slate-50 dark:bg-[#0C0F14]/70 border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-blue-400/40"
                  }`}
                  title={
                    readAloudOn
                      ? "Disattiva in tempo reale il pulsante Ascolta sui dispositivi degli studenti"
                      : "Attiva in tempo reale il pulsante Ascolta con voce naturale HD sui dispositivi degli studenti"
                  }
                >
                  {isBusyReadAloud ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : readAloudOn ? (
                    <Volume2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-300" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                  )}
                  <span>{readAloudOn ? "Lettura Vocale: ON" : "Lettura Vocale: OFF"}</span>
                </button>
              );
            })()}
          {activeMonitoredSession &&
            onToggleRecoveryPlan &&
            (isSessionLive ? isSessionLive(activeMonitoredSession) : activeMonitoredSession.active) && (() => {
              const recoveryOn = !!activeMonitoredSession.allowRecoveryPlan;
              const isBusyRecovery = togglingRecoveryPlanPin === activeMonitoredSession.pin;
              return (
                <button
                  type="button"
                  disabled={isBusyRecovery}
                  onClick={() => onToggleRecoveryPlan(activeMonitoredSession.pin, !recoveryOn)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    recoveryOn
                      ? "bg-[#818CF8]/15 border-[#818CF8]/45 text-[#4338CA] dark:text-[#A5B4FC] hover:bg-[#818CF8]/25"
                      : "bg-slate-100 dark:bg-[#0C0F14] border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-[#818CF8]/40"
                  }`}
                  title={
                    recoveryOn
                      ? "Disattiva Docenza Tutor: Piano di Recupero IA per questa sessione"
                      : "Attiva Docenza Tutor: Piano di Recupero IA per gli studenti di questa sessione"
                  }
                >
                  {isBusyRecovery ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className={`w-3.5 h-3.5 ${recoveryOn ? "text-blue-700 dark:text-blue-300" : "text-slate-600 dark:text-[#8E9AAE]"}`} />
                  )}
                  <span>{recoveryOn ? "Piano recupero IA: ON" : "Piano recupero IA: OFF"}</span>
                </button>
              );
            })()}
          {activeMonitoredSession &&
            onToggleDisableAiOpenGrading &&
            (isSessionLive ? isSessionLive(activeMonitoredSession) : activeMonitoredSession.active) && (() => {
              const noAiOn = !!activeMonitoredSession.disableAiOpenGrading;
              const isBusyNoAi = togglingDisableAiOpenPin === activeMonitoredSession.pin;
              return (
                <button
                  type="button"
                  disabled={isBusyNoAi}
                  onClick={() => onToggleDisableAiOpenGrading(activeMonitoredSession.pin, !noAiOn)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    noAiOn
                      ? "bg-amber-500/20 border-amber-500/45 text-amber-800 dark:text-amber-200 hover:bg-amber-500/30"
                      : "bg-slate-50 dark:bg-[#0C0F14]/70 border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-amber-400/40"
                  }`}
                  title={
                    noAiOn
                      ? "Modalità Senza IA attiva (D.M. 215/2026): le risposte aperte restano interamente al docente. Clicca per riabilitare la bozza IA."
                      : "Attiva Modalità Senza IA (D.M. 215/2026): calcola solo i quesiti oggettivi e riserva le domande aperte al docente."
                  }
                >
                  {isBusyNoAi ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldAlert className={`w-3.5 h-3.5 ${noAiOn ? "text-amber-700 dark:text-amber-300" : "text-slate-600 dark:text-slate-400"}`} />
                  )}
                  <span>{noAiOn ? "Aperte: Solo Docente (No IA)" : "Aperte: Bozza IA"}</span>
                </button>
              );
            })()}
          {activeMonitoredSession &&
            onToggleZeroPiiMode &&
            (isSessionLive ? isSessionLive(activeMonitoredSession) : activeMonitoredSession.active) && (() => {
              const zeroPiiOn = !!activeMonitoredSession.zeroPiiMode;
              const isBusyZeroPii = togglingZeroPiiPin === activeMonitoredSession.pin;
              return (
                <button
                  type="button"
                  disabled={isBusyZeroPii}
                  onClick={() => onToggleZeroPiiMode(activeMonitoredSession.pin, !zeroPiiOn)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    zeroPiiOn
                      ? "bg-blue-500/20 border-blue-500/45 text-blue-800 dark:text-blue-200 hover:bg-blue-500/30"
                      : "bg-slate-50 dark:bg-[#0C0F14]/70 border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-blue-400/40"
                  }`}
                  title={
                    zeroPiiOn
                      ? "Pseudonimizzazione obbligatoria (D.M. 215/2026): i nuovi accessi accettano solo codici anonimi. Clicca per consentire anche Nome/Email."
                      : "Accesso Standard + Codici anonimi: gli studenti possono accedere sia con email sia con codice di pseudonimizzazione. Clicca per rendere obbligatori solo i codici anonimi."
                  }
                >
                  {isBusyZeroPii ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : zeroPiiOn ? (
                    <Lock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-300" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                  )}
                  <span>{zeroPiiOn ? "Pseudonimizzazione: Obbligatoria" : "Accesso: Standard + Codici"}</span>
                </button>
              );
            })()}
          {(activeMonitoredSession?.zeroPiiMode || hasAnyZeroPiiLiveStudent) && onOpenZeroPiiModal && (
            <button
              type="button"
              onClick={onOpenZeroPiiModal}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                zeroPiiLookupMap && zeroPiiLookupMap.size > 0
                  ? "bg-blue-500/20 border-blue-500/45 text-blue-800 dark:text-blue-200 hover:bg-blue-500/30"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-200 hover:bg-amber-500/25"
              }`}
              title="Gestisci o carica il file chiave locale .zeropii.json per decodificare i nomi solo sul tuo browser"
            >
              {zeroPiiLookupMap && zeroPiiLookupMap.size > 0 ? (
                <Unlock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-300" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
              )}
              <span>
                {zeroPiiLookupMap && zeroPiiLookupMap.size > 0
                  ? `Pseudonimizzazione: Decodifica Locale (${zeroPiiLookupMap.size}${!activeMonitoredSession?.zeroPiiMode && zeroPiiLiveCount > 0 ? ` · ${zeroPiiLiveCount} in aula` : ""})`
                  : !activeMonitoredSession?.zeroPiiMode && zeroPiiLiveCount > 0
                  ? `Decodifica ${zeroPiiLiveCount} ${zeroPiiLiveCount === 1 ? "alunno anonimo" : "alunni anonimi"} (Chiave Locale)`
                  : "Pseudonimizzazione: Carica Chiave Locale"}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setBlindLimMode((prev) => !prev)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              blindLimMode
                ? "bg-amber-500/20 border-amber-500/40 text-amber-800 dark:text-amber-200 hover:bg-amber-500/30"
                : "bg-slate-100 dark:bg-[#0C0F14] border-[#DCE2EC] dark:border-white/[0.08] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] hover:border-slate-300 dark:hover:border-white/20"
            }`}
            title="Oscura nomi, email e dettagli infrazioni quando proietti il monitor sulla LIM in classe"
          >
            {blindLimMode ? <EyeOff className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" /> : <Eye className="w-3.5 h-3.5 text-slate-600 dark:text-[#8E9AAE]" />}
            <span>{blindLimMode ? "Modalità LIM: Cieca" : "Modalità LIM (Cieca)"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              primeExamAlertAudio();
              const next = !expirySoundEnabled;
              setExpirySoundEnabled(next);
              try {
                localStorage.setItem("ea_live_expiry_sound_enabled", String(next));
              } catch {}
              if (next) {
                void playExamExpirySound({ preview: true });
              }
            }}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              expirySoundEnabled
                ? "bg-amber-500/15 border-amber-500/35 text-amber-800 dark:text-amber-200 hover:bg-amber-500/25"
                : "bg-slate-100 dark:bg-[#0C0F14] border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] hover:border-slate-300 dark:hover:border-white/20"
            }`}
            title={
              expirySoundEnabled
                ? "Avviso sonoro alla scadenza del tempo attivo (clicca per silenziare)"
                : "Avviso sonoro alla scadenza disattivato (clicca per attivare e ascoltare il suono di prova)"
            }
          >
            {expirySoundEnabled ? <Bell className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" /> : <BellOff className="w-3.5 h-3.5 text-slate-600 dark:text-[#8E9AAE]" />}
            <span>{expirySoundEnabled ? "Suono Scadenza: ON" : "Suono Scadenza: OFF"}</span>
          </button>
          {cleanPin && onFinalizeExpiredSession && (() => {
            const expiryMs = parseExamExpiryMs(activeMonitoredSession?.expiry, calibratedNowMs);
            const isSessionExpiredNow = expiryMs !== null && expiryMs <= calibratedNowMs;
            const isFinalizingThis = finalizingExpiredPin === cleanPin;
            if (!isSessionExpiredNow && !isFinalizingThis) return null;
            return (
              <button
                type="button"
                disabled={Boolean(finalizingExpiredPin)}
                onClick={() => void onFinalizeExpiredSession(cleanPin, { autoTriggered: false })}
                className="px-3 py-1.5 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/45 text-blue-800 dark:text-blue-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                title="Calcola automaticamente il voto per eventuali studenti disconnessi/non consegnati a tempo scaduto e ricalcola eventuali N.V."
              >
                {isFinalizingThis ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-700 dark:text-blue-300" />
                    <span>
                      {finalizingExpiredProgress
                        ? `${finalizingExpiredProgress.label || "Calcolo"} ${finalizingExpiredProgress.current}/${finalizingExpiredProgress.total}`
                        : "Calcolo voti..."}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-300" />
                    <span>Calcola voti mancanti / N.V.</span>
                  </>
                )}
              </button>
            );
          })()}
          <div
            className="px-3 py-1.5 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs font-semibold text-blue-800 dark:text-blue-200 flex items-center gap-1.5"
            title="Sblocco diretto: puoi sbloccare qualsiasi alunno bloccato cliccando direttamente 'Sblocca' accanto al suo nome nell'elenco sottostante"
          >
            <Unlock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Sblocco Docente Diretto 1-Click</span>
          </div>
          <button
            type="button"
            onClick={handleExportLiveCsv}
            disabled={!cleanPin || (filteredStudents.length === 0 && (activeRollCall?.missingEntries.length ?? 0) === 0)}
            className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-blue-400/40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40"
            title="Esporta in CSV presenze, assenti pseudonimizzati, avanzamento e segnalazioni (rispetta Modalità LIM Cieca)"
          >
            <Download className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Esporta CSV</span>
          </button>
          <div className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/10 text-xs font-mono text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Wifi className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Feed Real-time Attivo</span>
          </div>

          {cleanPin && onTerminateSession && (() => {
            const normConfirm = (confirmingPin || "").trim().toUpperCase();
            const normTerm = (terminatingPin || "").trim().toUpperCase();
            const isTerminatingThis = normTerm === cleanPin;
            return normConfirm === cleanPin ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => { onTerminateSession(cleanPin); setConfirmingPin(null); }}
                  disabled={isTerminatingThis || terminatingAll}
                  className="px-3 py-1.5 rounded-xl bg-red-600 border border-red-500 text-white hover:bg-red-500 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                  title="Conferma terminazione"
                >
                  {isTerminatingThis ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <StopCircle className="w-3.5 h-3.5" />}
                  <span>{isTerminatingThis ? "Terminazione..." : "Conferma termina"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingPin(null)}
                  disabled={isTerminatingThis || terminatingAll}
                  className="px-2 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                  title="Annulla"
                >
                  ✕
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingPin(cleanPin)}
                disabled={isTerminatingThis || terminatingAll}
                className="px-3 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/70 border border-red-500/35 text-red-700 dark:text-red-300 hover:text-white hover:bg-red-600 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                title="Termina e annulla la sessione d'aula selezionata"
              >
                {isTerminatingThis ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <StopCircle className="w-3.5 h-3.5" />
                )}
                <span>{isTerminatingThis ? "Terminazione..." : "Termina sessione"}</span>
              </button>
            );
          })()}

          {confirmClear ? (
            <div className="flex items-center gap-1.5 animate-fadeIn bg-red-50 dark:bg-red-950/90 border border-red-500/50 p-1 rounded-xl shadow-lg">
              <span className="text-[11px] text-red-800 dark:text-red-200 font-semibold px-1.5 whitespace-nowrap">
                Svuotare l'aula {cleanPin ? `(PIN ${cleanPin})` : ""}?
              </span>
              <button
                type="button"
                onClick={handleClearRoom}
                disabled={clearing}
                className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded-lg cursor-pointer transition-colors shadow-sm flex items-center gap-1 disabled:opacity-50"
                title="Conferma eliminazione di tutti gli alunni dal monitoraggio live di quest'aula"
              >
                {clearing ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Sì, svuota ({students.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                disabled={clearing}
                className="p-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/[0.07] dark:hover:bg-white/10 rounded-lg cursor-pointer transition-colors"
                title="Annulla"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : clearSuccess ? (
            <div className="px-3 py-1.5 rounded-xl bg-blue-500/20 border border-blue-500/40 text-xs font-semibold text-blue-800 dark:text-blue-200 flex items-center gap-1.5 animate-fadeIn">
              <Check className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>Aula svuotata ✓</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!cleanPin) {
                  setClearError("Seleziona prima una sessione d'aula dal riquadro sopra per svuotarla.");
                  scheduleTimer(() => setClearError(null), 4000);
                  return;
                }
                setConfirmClear(true);
              }}
              disabled={clearing}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] text-slate-700 dark:text-[#C6D0DF] hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-500/40 text-xs font-mono flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40"
              title="Svuota la lista live di tutti gli alunni del PIN selezionato"
            >
              <Trash2 className="w-3.5 h-3.5 text-slate-600 dark:text-[#8E9AAE]" />
              <span>Svuota aula</span>
            </button>
          )}
        </div>
      </div>

      {/* Broadcast Live Message to Whole Class */}
      {cleanPin && (
        <div className="p-4 rounded-2xl bg-white dark:bg-[#131820] border border-[#818CF8]/25 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">Avviso in Tempo Reale a Tutta la Classe</p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Il messaggio appare istantaneamente in sovrimpressione sui dispositivi di tutti gli alunni connessi al PIN {cleanPin}.
                </p>
              </div>
            </div>
            {activeClassNotice && (
              <button
                type="button"
                onClick={handleClearClassNotice}
                disabled={sendingClassNotice}
                className="px-2.5 py-1 rounded-lg bg-slate-900/[0.03] dark:bg-white/5 hover:bg-red-500/20 border border-[#DCE2EC] dark:border-white/10 hover:border-red-500/40 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:text-red-800 dark:hover:text-red-200 cursor-pointer transition-colors shrink-0 self-start sm:self-auto"
              >
                Rimuovi avviso classe
              </button>
            )}
          </div>

          {activeClassNotice && (
            <div className="p-2.5 rounded-xl bg-[#818CF8]/12 border border-[#818CF8]/35 text-xs text-slate-900 dark:text-[#F3F5F8] flex items-center justify-between gap-2 flex-wrap">
              <span className="truncate flex-1 min-w-[200px]">
                <b className="text-[#4338CA] dark:text-[#A5B4FC]">
                  {activeClassNotice.targetClass ? `Attivo (${activeClassNotice.targetClass}):` : "Attivo ora:"}
                </b>{" "}
                {blindLimMode ? "Avviso alla classe attivo (nascosto in LIM Cieca)" : activeClassNotice.text}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {classNoticeAckStats && classNoticeAckStats.total > 0 && (
                  <span
                    className="px-2 py-0.5 rounded-md bg-blue-500/20 border border-blue-500/35 text-blue-800 dark:text-blue-200 font-mono text-[10px] font-bold"
                    title="Studenti che hanno confermato la lettura dell'avviso collettivo"
                  >
                    ✓ Letto da {classNoticeAckStats.acked}/{classNoticeAckStats.total}
                  </span>
                )}
                <span className="text-[10px] text-[#4338CA] dark:text-[#A5B4FC] font-mono">
                  {getRelativeTime(activeClassNotice.at)}
                </span>
              </div>
            </div>
          )}

          {/* 1-click quick notice presets */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-mono uppercase font-bold text-slate-600 dark:text-[#8E9AAE] mr-1">Rapidi:</span>
            {CLASS_NOTICE_PRESETS.map((presetText) => (
              <button
                key={presetText}
                type="button"
                onClick={() => setClassNoticeInput(presetText)}
                className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#0C0F14] hover:bg-slate-100 dark:hover:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] hover:border-blue-500/35 text-[10px] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] transition-colors cursor-pointer"
              >
                {presetText}
              </button>
            ))}
          </div>

          <form onSubmit={handleSendClassNotice} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {noticeTargetClasses.length > 1 && (
              <select
                aria-label="Destinatari avviso di classe"
                value={classNoticeTargetClass}
                onChange={(e) => setClassNoticeTargetClass(e.target.value)}
                className="px-2.5 py-2 text-xs bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl text-blue-700 dark:text-blue-300 font-mono font-bold outline-none shrink-0 cursor-pointer"
                title="Invia a tutti o solo a una classe specifica"
              >
                <option value="ALL">Tutte le classi</option>
                {noticeTargetClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    Solo {cls}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              aria-label="Testo avviso di classe"
              value={classNoticeInput}
              onChange={(e) => setClassNoticeInput(e.target.value)}
              placeholder="Es. 'Ultimi 10 minuti prima della consegna automatica!' oppure 'Attenzione al quesito 4...'"
              maxLength={280}
              className="flex-1 px-3 py-2 text-xs bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] focus:border-blue-500/50 rounded-xl text-slate-900 dark:text-[#F3F5F8] outline-none"
            />
            <button
              type="submit"
              disabled={sendingClassNotice || !classNoticeInput.trim()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
            >
              {sendingClassNotice ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{sendingClassNotice ? "Invio..." : classNoticeTargetClass !== "ALL" && noticeTargetClasses.length > 1 ? `Invia a ${classNoticeTargetClass}` : "Invia a tutta la classe"}</span>
            </button>
          </form>

          {classNoticeFeedback && (
            <p
              className={`text-[11px] font-semibold ${
                classNoticeFeedback.type === "success" ? "text-blue-700 dark:text-blue-300" : "text-red-700 dark:text-red-300"
              }`}
            >
              {classNoticeFeedback.msg}
            </p>
          )}
        </div>
      )}

      {/* Banner if any student is currently locked */}
      {resolvedStudents.some((s) => s.locked) && (() => {
        const allLockedList = resolvedStudents.filter((s) => s.locked);
        const lockedList =
          classFilter === "ALL"
            ? allLockedList
            : allLockedList.filter((s) => normalizeClassLabel(s.studentClass) === classFilter);
        const otherClassesLockedCount = allLockedList.length - lockedList.length;
        if (lockedList.length === 0) {
          return (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-500/40 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-amber-900 dark:text-amber-100 text-xs">
              <span className="flex items-center gap-2 font-medium">
                <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>
                  {otherClassesLockedCount === 1
                    ? "1 studente è bloccato in un'altra classe di questa sessione."
                    : `${otherClassesLockedCount} studenti sono bloccati in altre classi di questa sessione.`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setClassFilter("ALL");
                  setFilter("locked");
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-900 dark:text-amber-100 font-bold text-[11px] cursor-pointer transition-colors"
              >
                Mostra tutte le classi ({allLockedList.length})
              </button>
            </div>
          );
        }
        return (
          <div className="p-4 bg-red-50 dark:bg-red-950/60 border-2 border-red-500/60 rounded-2xl flex flex-col gap-3 text-red-900 dark:text-red-100 animate-fadeIn shadow-xl shadow-red-950/40">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-red-500/20 border border-red-500/40 text-red-700 dark:text-red-400">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                    <span>
                      {lockedList.length === 1
                        ? `1 studente bloccato: ${getMonitorName(lockedList[0])}`
                        : classFilter !== "ALL"
                        ? `${lockedList.length} studenti bloccati nella classe ${classFilter}`
                        : `${lockedList.length} studenti hanno la prova attualmente bloccata`}
                    </span>
                    <span className="text-[11px] uppercase font-mono font-bold text-red-700 dark:text-red-300 tracking-wider">
                      [Intervento Richiesto]
                    </span>
                  </p>
                  <p className="text-[11px] text-red-800 dark:text-red-200/90 mt-0.5">
                    {lockedList.length === 1
                      ? `La prova di ${getMonitorName(lockedList[0])} è in attesa del tuo sblocco. Clicca su "Sblocca" per farlo ripartire istantaneamente.`
                      : "Gli studenti bloccati visualizzano la schermata di attesa e possono riprendere solo con il tuo sblocco."}
                    {otherClassesLockedCount > 0 && (
                      <span className="ml-1.5 text-amber-800 dark:text-amber-200 font-semibold">
                        (+{otherClassesLockedCount} in altre classi)
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                {lockedList.length === 1 ? (
                  <button
                    type="button"
                    onClick={() => handleRemoteUnlock(lockedList[0].id)}
                    disabled={Boolean(unlockingId) || unlockingAll}
                    className="flex-1 sm:flex-initial px-4 py-2 bg-blue-500 hover:bg-blue-400 text-slate-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-lg shadow-blue-500/20 cursor-pointer disabled:opacity-50"
                    title={`Sblocca immediatamente la prova di ${getMonitorName(lockedList[0])}`}
                  >
                    {unlockSuccessId === lockedList[0].id ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>{getMonitorName(lockedList[0])} Sbloccato ✓</span>
                      </>
                    ) : unlockingId === lockedList[0].id ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Sblocco in corso...</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="w-4 h-4" />
                        <span>Sblocca {getMonitorName(lockedList[0])}</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleUnlockAll}
                    disabled={unlockingAll || Boolean(unlockingId)}
                    className="flex-1 sm:flex-initial px-4 py-2 bg-blue-500 hover:bg-blue-400 text-slate-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-lg shadow-blue-500/20 cursor-pointer disabled:opacity-50"
                    title={
                      classFilter !== "ALL"
                        ? `Sblocca simultaneamente gli studenti bloccati della classe ${classFilter}`
                        : "Sblocca simultaneamente tutti gli studenti bloccati di questa sessione"
                    }
                  >
                    {unlockAllSuccess ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>{classFilter !== "ALL" ? `Classe ${classFilter} Sbloccata ✓` : "Tutta l'Aula Sbloccata ✓"}</span>
                      </>
                    ) : unlockingAll ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Sblocco in corso...</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="w-4 h-4" />
                        <span>
                          {classFilter !== "ALL"
                            ? `Sblocca Classe ${classFilter} (${lockedList.length})`
                            : `Sblocca Tutta l'Aula (${lockedList.length})`}
                        </span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFilter("locked")}
                  className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer border ${
                    filter === "locked"
                      ? "bg-white text-slate-950 border-white"
                      : "bg-red-500/20 hover:bg-red-500/30 border-red-500/40 text-red-900 dark:text-red-100"
                  }`}
                >
                  Filtra Bloccati ({lockedList.length})
                </button>
              </div>
            </div>

            {/* Quick individual unlock buttons if multiple students are locked */}
            {lockedList.length > 1 && (
              <div className="pt-2 border-t border-red-500/30 flex items-center gap-2 flex-wrap">
                <span className="text-[11px] text-red-800 dark:text-red-200/90 font-medium">Sblocca singolo:</span>
                {lockedList.map((ls) => (
                  <button
                    key={ls.id}
                    type="button"
                    onClick={() => handleRemoteUnlock(ls.id)}
                    disabled={Boolean(unlockingId) || unlockingAll}
                    className="px-2.5 py-1 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/50 text-blue-800 dark:text-blue-200 hover:text-slate-900 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-50"
                    title={`Sblocca solo ${getMonitorName(ls)}`}
                  >
                    {unlockSuccessId === ls.id ? (
                      <>
                        <Check className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                        <span>{getMonitorName(ls)} ✓</span>
                      </>
                    ) : unlockingId === ls.id ? (
                      <>
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        <span>{getMonitorName(ls)}...</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                        <span>Sblocca {getMonitorName(ls)}</span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer group ${
            filter === "all"
              ? "bg-slate-100 dark:bg-[#1B222D] border-[#818CF8]/45 ring-1 ring-[#818CF8]/25"
              : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] hover:border-[#818CF8]/30 hover:bg-slate-100/90 dark:hover:bg-[#1B222D]/80"
          }`}
        >
          <div className="flex items-center justify-between text-slate-600 dark:text-[#8E9AAE] mb-1.5">
            <span className="text-[10px] uppercase font-mono font-bold tracking-[0.12em] group-hover:text-[#4338CA] dark:group-hover:text-[#818CF8] transition-colors">Connessi</span>
            <Users className="w-4 h-4 text-[#4338CA] dark:text-[#818CF8]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-[#F3F5F8]">{connectedCount}</p>
          <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] mt-1">Dispositivi in aula</p>
        </button>

        <button
          type="button"
          onClick={() => setFilter(filter === "in_progress" ? "all" : "in_progress")}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer group ${
            filter === "in_progress"
              ? "bg-slate-100 dark:bg-[#1B222D] border-amber-500/45 ring-1 ring-amber-500/25"
              : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] hover:border-amber-500/30 hover:bg-slate-100/90 dark:hover:bg-[#1B222D]/80"
          }`}
        >
          <div className="flex items-center justify-between text-slate-600 dark:text-[#8E9AAE] mb-1.5">
            <span className="text-[10px] uppercase font-mono font-bold tracking-[0.12em] group-hover:text-amber-300 transition-colors">In Prova</span>
            <Activity className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">{inProgressCount}</p>
          <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] mt-1">Stanno compilando</p>
        </button>

        <button
          type="button"
          onClick={() => setFilter(filter === "submitted" ? "all" : "submitted")}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer group ${
            filter === "submitted"
              ? "bg-slate-100 dark:bg-[#1B222D] border-blue-500/45 ring-1 ring-blue-500/25"
              : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] hover:border-blue-500/30 hover:bg-slate-100/90 dark:hover:bg-[#1B222D]/80"
          }`}
        >
          <div className="flex items-center justify-between text-slate-600 dark:text-[#8E9AAE] mb-1.5">
            <span className="text-[10px] uppercase font-mono font-bold tracking-[0.12em] group-hover:text-blue-700 dark:group-hover:text-blue-300 transition-colors">Consegnati</span>
            <CheckCircle2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-300">{submittedCount}</p>
            {submittedCount > 0 && (
              <span className="text-[11px] text-blue-700 dark:text-blue-400/90 font-medium truncate max-w-[130px]" title={submittedNamesSummary}>
                {submittedNamesSummary}
              </span>
            )}
          </div>
          <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] mt-1">
            {submittedCount === 0 ? "Nessuna consegna" : submittedCount === 1 ? "1 prova completata" : `${submittedCount} prove completate`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter(filter === "locked" || filter === "alerts" ? "all" : lockedCount > 0 ? "locked" : "alerts")}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer group ${
            filter === "locked" || filter === "alerts"
              ? "bg-slate-100 dark:bg-[#1B222D] border-rose-500/45 ring-1 ring-rose-500/25"
              : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] hover:border-rose-500/30 hover:bg-slate-100/90 dark:hover:bg-[#1B222D]/80"
          }`}
        >
          <div className="flex items-center justify-between text-slate-600 dark:text-[#8E9AAE] mb-1.5">
            <span className="text-[10px] uppercase font-mono font-bold tracking-[0.12em] group-hover:text-rose-300 transition-colors">Allarmi &amp; Blocchi</span>
            {lockedCount > 0 ? (
              <Lock className="w-4 h-4 text-rose-700 dark:text-rose-400" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-rose-700 dark:text-rose-400" />
            )}
          </div>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">{alertsCount}</p>
            {lockedCount > 0 && (
              <span className="text-xs font-mono font-bold text-rose-700 dark:text-rose-300">
                ({lockedCount} con blocco attivo)
              </span>
            )}
          </div>
          <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] mt-1">
            {lockedCount > 0 ? "Richiedono sblocco 1-click" : "Uscite / Copia-incolla"}
          </p>
        </button>
      </div>

      {/* Zero-PII Client-Side Live Roll Call (Domain 1 only — respects LIM Blind Mode) */}
      {activeRollCall && (() => {
        const rollCall = activeRollCall;
        const missingCount = rollCall.missingEntries.length;
        return (
          <div className="p-3.5 rounded-2xl bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] space-y-2.5 animate-fadeIn">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs flex-wrap">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] px-2 py-0.5 rounded-md bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/25">
                  Appello Pseudonimizzazione · {rollCall.targetClasses.join(", ")}
                </span>
                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-[#F3F5F8]">
                  {rollCall.presentCount}/{rollCall.expectedTotal} presenti
                </span>
                {missingCount === 0 ? (
                  <span className="text-blue-700 dark:text-blue-300 font-medium">Tutti gli alunni della classe risultano connessi.</span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-300 font-medium">
                    · {missingCount} {missingCount === 1 ? "non ancora connesso" : "non ancora connessi"}
                  </span>
                )}
              </div>
              {missingCount > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={async () => {
                      const items = rollCall.missingEntries.map((e) =>
                        blindLimMode ? e.code : `${e.fullName} (${e.code})`
                      );
                      const summaryText = `Assenti verifica ${rollCall.targetClasses.join(", ")} (${missingCount}/${rollCall.expectedTotal}): ${items.join(", ")}`;
                      const ok = await copyTextToClipboard(summaryText);
                      if (ok) {
                        setCopiedMissingList(true);
                        scheduleTimer(() => setCopiedMissingList(false), 1800);
                      }
                    }}
                    title="Copia l'elenco degli assenti pronto da incollare sul registro di classe"
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0C0F14] hover:bg-slate-200/80 dark:hover:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] hover:border-blue-500/35 text-xs font-semibold text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {copiedMissingList ? (
                      <Check className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                    )}
                    <span>{copiedMissingList ? "Elenco copiato!" : `Copia assenti (${missingCount})`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMissingRollCall((prev) => !prev)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] text-xs font-semibold text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <span>{showMissingRollCall ? "Nascondi mancanti" : "Mostra mancanti"}</span>
                    {showMissingRollCall ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </div>
            {showMissingRollCall && missingCount > 0 && (
              <div className="pt-2 border-t border-slate-200/90 dark:border-white/[0.07] flex flex-wrap gap-1.5">
                {rollCall.missingEntries.map((entry) => {
                  const isCopied = copiedRollCallCode === entry.code;
                  return (
                    <button
                      key={entry.code}
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextToClipboard(entry.code);
                        if (ok) {
                          setCopiedRollCallCode(entry.code);
                          scheduleTimer(() => setCopiedRollCallCode((prev) => (prev === entry.code ? null : prev)), 1600);
                        }
                      }}
                      title="Clicca per copiare il codice anonimo dell'alunno (utile se ha smarrito il talloncino)"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0C0F14] hover:bg-slate-200/80 dark:hover:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] hover:border-blue-500/35 text-xs transition-colors cursor-pointer"
                    >
                      <span className="font-mono font-bold text-blue-700 dark:text-blue-300 tabular-nums">{entry.code}</span>
                      {!blindLimMode && (
                        <span className="text-slate-700 dark:text-[#C6D0DF] font-medium max-w-[160px] truncate">{entry.fullName}</span>
                      )}
                      {isCopied ? (
                        <Check className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" />
                      ) : (
                        <Copy className="w-2.5 h-2.5 text-slate-500 dark:text-[#6F7B91] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Proactive Live Classroom Pacing & Silent-Stall Strip */}
      <ClassroomPacingStrip
        students={pacingStudents}
        sessionWindow={pacingSessionWindow}
        nowMs={pacingNowMs}
        onExtendTenMinutes={
          onExtendSessionTime && activeMonitoredSession?.active !== false
            ? handleExtendPacingTenMinutes
            : undefined
        }
        extending={extendingSessionPin === cleanPin}
        onSelectStudentForNotice={handleSelectStalledStudentForNotice}
      />

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 dark:text-[#6F7B91] absolute left-3 top-2.5" />
          <input
            type="text"
            aria-label="Cerca alunno nel monitoraggio live"
            placeholder={
              blindLimMode
                ? "Cerca codice anonimo (es. STU-7K4M9P)..."
                : "Cerca alunno per nome, cognome, codice o classe..."
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl text-slate-900 dark:text-[#F3F5F8] placeholder:text-slate-400 dark:placeholder:text-[#6F7B91] text-xs outline-none focus:border-blue-500/50"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto">
          <span className="text-[10px] text-slate-500 uppercase font-bold mr-1">Filtra:</span>
          {lockedCount > 0 && (
            <button
              type="button"
              onClick={() => setFilter(filter === "locked" ? "all" : "locked")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all flex items-center gap-1.5 ${
                filter === "locked"
                  ? "bg-red-600 text-white shadow-md ring-2 ring-red-400"
                  : "bg-red-50 dark:bg-red-950/70 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/70 border border-red-500/50"
              }`}
            >
              <Lock className="w-3.5 h-3.5 text-red-700 dark:text-red-400" />
              <span>Bloccati ({lockedCount})</span>
            </button>
          )}
          {stuckCount > 0 && (
            <button
              type="button"
              onClick={() => setFilter(filter === "stuck" ? "all" : "stuck")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all flex items-center gap-1.5 ${
                filter === "stuck"
                  ? "bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-300"
                  : "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 hover:text-slate-900 dark:hover:text-white border border-amber-500/40"
              }`}
              title="Studenti connessi senza avanzamento da oltre 3 minuti"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Fermi &gt;3m ({stuckCount})</span>
            </button>
          )}
          {[
            { id: "all", label: "Tutti in aula", count: connectedCount },
            { id: "in_progress", label: "In prova", count: inProgressCount },
            { id: "submitted", label: "Consegnati", count: submittedCount },
            { id: "alerts", label: "Segnalazioni", count: alertsCount },
            ...(offlineCount > 0 ? [{ id: "offline", label: "Segnale fermo", count: offlineCount }] : []),
          ].map(({ id, label, count }) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id as any)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5 border ${
                filter === id
                  ? "bg-slate-100 dark:bg-[#1B222D] text-slate-900 dark:text-[#F3F5F8] border-blue-500/40 font-bold"
                  : "bg-slate-100 dark:bg-[#0C0F14] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] border-[#DCE2EC] dark:border-white/[0.08]"
              }`}
            >
              <span>{label}</span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md tabular-nums ${
                filter === id ? "bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold" : "bg-slate-900/[0.03] dark:bg-white/[0.04] text-slate-600 dark:text-[#8E9AAE]"
              }`}>
                {count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {offlineCount > 0 && filter !== "offline" && (
        <div className="p-3 rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-500/30 text-amber-900 dark:text-amber-100 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>
              {connectedCount === 0
                ? `${offlineCount} ${offlineCount === 1 ? "studente registrato" : "studenti registrati"} in sessione senza segnale recente (mostrati comunque qui sotto).`
                : `${offlineCount} ${offlineCount === 1 ? "studente" : "studenti"} con segnale fermo da oltre 2 minuti.`}
            </span>
          </span>
          {connectedCount > 0 && (
            <button
              type="button"
              onClick={() => setFilter("offline")}
              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-900 dark:text-amber-100 text-[11px] font-bold cursor-pointer transition-colors"
            >
              Mostra segnale fermo ({offlineCount})
            </button>
          )}
        </div>
      )}

      {/* Multi-class quick filter & per-class delivery progress bar */}
      {distinctClasses.length > 1 && (
        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-blue-500/20 flex items-center gap-2 flex-wrap">
          <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-300 tracking-wider mr-1">
            Classi in aula ({distinctClasses.length}):
          </span>
          <button
            type="button"
            onClick={() => setClassFilter("ALL")}
            className={`px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer transition-all ${
              classFilter === "ALL"
                ? "bg-blue-500 text-slate-950 shadow-sm"
                : "bg-white dark:bg-[#131820] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-[#DCE2EC] dark:border-white/10"
            }`}
          >
            Tutte ({connectedCount})
          </button>
          {classBreakdown.map((cb) => (
            <button
              key={cb.className}
              type="button"
              onClick={() => setClassFilter(classFilter === cb.className ? "ALL" : cb.className)}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-mono font-bold cursor-pointer transition-all flex items-center gap-1.5 ${
                classFilter === cb.className
                  ? "bg-blue-500 text-slate-950 shadow-sm"
                  : "bg-white dark:bg-[#131820] text-blue-800 dark:text-blue-200 hover:text-slate-900 dark:hover:text-white border border-blue-500/25"
              }`}
              title={`Filtra monitor su ${cb.className} • Consegnati: ${cb.submitted}/${cb.connected}`}
            >
              <span>{cb.className}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded ${
                classFilter === cb.className ? "bg-white/25 text-slate-950" : "bg-slate-900/[0.03] dark:bg-white/5 text-slate-700 dark:text-slate-300"
              }`}>
                {cb.submitted}/{cb.connected} cons.
              </span>
              {cb.locked > 0 && (
                <span className="text-[9px] px-1 rounded bg-red-500 text-white font-bold">
                  {cb.locked} 🔒
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Students Live List */}
      <div className="bg-slate-50/90 dark:bg-[#131820]/50 border border-[#DCE2EC] dark:border-white/10 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-600 dark:text-slate-400 space-y-2">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-700 dark:text-blue-400" />
            <p className="text-xs">Connessione al canale d'aula in corso...</p>
          </div>
        ) : !cleanPin ? (
          <div className="p-8 text-center text-slate-500 space-y-2">
            <Clock className="w-8 h-8 mx-auto text-slate-600 opacity-60" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">Nessuna sessione selezionata.</p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Attiva una sessione Live oppure scegli una classe dall'elenco qui sopra.
            </p>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-slate-500 space-y-2">
            <Users className="w-8 h-8 mx-auto text-slate-600 opacity-60" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
              {resolvedStudents.length === 0
                ? "Nessun alunno ha ancora iniziato questa sessione."
                : filter === "locked"
                ? "Nessun alunno ha attualmente la prova bloccata."
                : filter === "in_progress"
                ? "Nessun alunno sta attualmente compilando."
                : "Nessun alunno corrisponde ai filtri selezionati."}
            </p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Gli studenti appariranno qui automaticamente appena inseriscono il PIN {cleanPin} ed entrano nella prova.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => void refreshLiveStudentsNow(false)}
                disabled={refreshingLive}
                className="px-3.5 py-1.5 rounded-xl bg-blue-500/12 hover:bg-blue-500/20 border border-blue-500/35 text-blue-800 dark:text-blue-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingLive ? "animate-spin" : ""}`} />
                <span>{refreshingLive ? "Verifica presenze..." : "Ricarica presenze"}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-white/5">
            {filteredStudents.map((student) => {
              const isOffline = student.status === "offline";
              const splitAttempts = student.splitScreenAttempts || 0;
              const hasAlerts = !isOffline && (student.tabSwitches > 0 || student.pasteAttempts > 0 || splitAttempts > 0);
              const percent = Math.min(100, Math.max(0, student.currentProgressPercent || 0));
              const track = progressChangedAtRef.current[student.id];
              const stagnantMs = track ? currentTime - track.changedAt : 0;
              const isStuck =
                !isOffline &&
                !student.locked &&
                student.status !== "submitted" &&
                student.answeredCount < student.totalQuestions &&
                stagnantMs >= 3 * 60 * 1000;
              const hasBreakdown =
                typeof student.mcDoneCount === "number" || typeof student.openDoneCount === "number";

              return (
                <div
                  key={student.id}
                  className={`p-4 transition-all flex flex-col gap-3 rounded-2xl mx-2 my-2 border ${
                    student.locked
                      ? "bg-red-50 dark:bg-red-950/50 border-red-500/70 ring-2 ring-red-500/40 shadow-lg shadow-red-950/50 hover:bg-red-100/80 dark:hover:bg-red-950/60"
                      : student.status === "submitted"
                      ? "bg-blue-50/80 dark:bg-blue-950/25 border-blue-500/40 shadow-sm shadow-blue-950/30 hover:bg-blue-100/80 dark:hover:bg-blue-950/35 hover:border-blue-500/60"
                      : hasAlerts
                      ? "bg-red-500/5 border-red-500/20 hover:bg-red-500/10"
                      : isStuck
                      ? "bg-amber-50/80 dark:bg-amber-950/25 border-amber-500/35 hover:bg-amber-100/80 dark:hover:bg-amber-950/35"
                      : "bg-white/80 dark:bg-[#131820]/40 border-slate-200/80 dark:border-white/5 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04] hover:border-slate-300 dark:hover:border-white/15"
                  } ${isOffline && !student.locked ? "opacity-55" : ""}`}
                >
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 w-full">
                    {/* Student identity */}
                    <div className="min-w-[220px] max-w-md">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            student.status === "submitted"
                              ? "bg-blue-400"
                              : student.locked
                              ? "bg-rose-500"
                              : isOffline
                              ? "bg-slate-600"
                              : isStuck
                              ? "bg-amber-400"
                              : "bg-blue-400/80"
                          }`}
                          title={student.locked ? "Prova bloccata" : student.status === "submitted" ? "Prova consegnata con successo" : isOffline ? "Segnale perso: alunno non connesso" : isStuck ? "Nessun avanzamento negli ultimi 3 minuti" : "Connesso e attivo"}
                        />
                        <div>
                          <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                            <span className={blindLimMode ? "font-mono text-amber-700 dark:text-amber-300" : ""}>
                              {getMonitorName(student)}
                            </span>
                            {student.studentClass && (
                              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-800 dark:text-blue-200 border border-blue-500/30">
                                {student.studentClass}
                              </span>
                            )}
                            {student.assignedFila && (
                              <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                                student.assignedFila === "B"
                                  ? "bg-[#818CF8]/15 text-[#4338CA] dark:text-[#A5B4FC] border-[#818CF8]/35"
                                  : "bg-sky-500/20 text-sky-800 dark:text-sky-200 border-sky-500/35"
                              }`}>
                                Fila {student.assignedFila}
                              </span>
                            )}
                            {student.extendedExpiryIso && (() => {
                              const extMs = parseExamExpiryMs(student.extendedExpiryIso, currentTime);
                              if (extMs === null) return null;
                              const baseRef = student.besExpiryIso || activeMonitoredSession?.expiry || "";
                              const baseMs = baseRef ? parseExamExpiryMs(baseRef, currentTime) : null;
                              const extraMins = baseMs !== null && extMs > baseMs
                                ? Math.max(1, Math.round((extMs - baseMs) / 60000))
                                : null;
                              return (
                                <span
                                  className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-800 dark:text-sky-200 border border-sky-400/35"
                                  title={`Scadenza individuale estesa alle ${new Date(extMs).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`}
                                >
                                  {extraMins ? `+${extraMins}m extra` : "Tempo extra"}
                                </span>
                              );
                            })()}
                            {student.status === "submitted" && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-blue-500/25 text-blue-800 dark:text-blue-200 border border-blue-500/40 flex items-center gap-1 shadow-xs">
                                <CheckCircle2 className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                                Consegnato ✓
                              </span>
                            )}
                            {student.status === "self_evaluating" && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                Autovalutazione
                              </span>
                            )}
                            {student.status === "waiting" && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                                In attesa di inizio
                              </span>
                            )}
                            {isStuck && (
                              <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/40"
                                title="Lo studente è fermo sullo stesso numero di risposte da oltre 3 minuti"
                              >
                                Fermo &gt;3m
                              </span>
                            )}
                            {student.locked && (
                              <span
                                className="text-[10px] font-bold px-2.5 py-0.5 rounded-lg bg-red-500/20 text-red-800 dark:text-red-100 border border-red-500/50 flex items-center gap-1"
                                title={blindLimMode ? "Prova bloccata" : (student.lockReason || "Prova bloccata: lo studente ha lasciato la pagina")}
                              >
                                <Lock className="w-3 h-3 text-red-700 dark:text-red-300" />
                                PROVA BLOCCATA
                              </span>
                            )}
                            {isOffline && (
                              <span className="text-[10px] font-normal px-2 py-0.5 rounded-lg bg-slate-500/20 text-slate-700 dark:text-slate-300 border border-slate-500/30">
                                {student.locked ? "Riconnessione..." : "Non connesso"}
                              </span>
                            )}
                          </h4>
                          <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] font-mono mt-0.5">
                            {blindLimMode
                              ? "Identità nascosta (Modalità LIM)"
                              : formatSubmissionEmailOrCode(student, { prefix: "Pseudonimizzazione · " })}
                          </p>
                          {student.teacherNotice && (
                            <p
                              className="text-[10px] text-[#4338CA] dark:text-[#A5B4FC] mt-1 flex items-center gap-1.5 truncate max-w-xs"
                              title={blindLimMode ? "Avviso personale inviato" : student.teacherNotice}
                            >
                              <MessageSquare className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {blindLimMode
                                  ? "Avviso docente attivo (LIM Cieca)"
                                  : `Avviso inviato: “${student.teacherNotice}”`}
                              </span>
                              {isIsoAtOrAfter(student.teacherNoticeAckAt, student.teacherNoticeAt) && (
                                  <span className="px-1.5 py-0.5 rounded bg-blue-500/20 border border-blue-500/35 text-blue-700 dark:text-blue-300 font-mono text-[9px] font-bold shrink-0">
                                    ✓ Letto
                                  </span>
                                )}
                            </p>
                          )}
                          {activeClassNotice &&
                            isIsoAtOrAfter(student.classNoticeAckAt, activeClassNotice.at) &&
                            (!activeClassNotice.targetClass ||
                              normalizeClassLabel(student.studentClass) === activeClassNotice.targetClass) && (
                              <p className="text-[10px] text-blue-700 dark:text-blue-300 mt-0.5 flex items-center gap-1">
                                <span className="px-1.5 py-0.5 rounded bg-blue-500/20 border border-blue-500/35 text-blue-800 dark:text-blue-200 font-mono text-[9px] font-bold">
                                  ✓ Letto avviso classe
                                </span>
                              </p>
                            )}
                        </div>
                      </div>

                      {/* Prominent lock details banner if student is locked */}
                      {student.locked && (
                        <div className="mt-2.5 p-2 rounded-xl bg-red-50 dark:bg-red-950/80 border border-red-500/40 text-[11px] text-red-900 dark:text-red-100 flex items-start gap-2">
                          <AlertCircle className="w-3.5 h-3.5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-bold text-red-700 dark:text-red-300">Motivo del blocco: </span>
                            <span className="text-red-900 dark:text-red-100">
                              {blindLimMode
                                ? "Dettaglio nascosto (Modalità LIM Cieca attiva)"
                                : (student.lockReason || "Perdita di focus dalla finestra o uscita schermo intero")}
                            </span>
                            {student.lockedAt && (
                              <span className="text-[10px] text-red-700/90 dark:text-red-300/80 font-mono ml-2">
                                (bloccato da {getRelativeTime(student.lockedAt)})
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Progress bar */}
                    <div className="w-full sm:w-56 space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-400">
                        <span className="font-medium">Avanzamento:</span>
                        <span className="font-mono text-slate-900 dark:text-white font-bold">
                          {Math.min(student.answeredCount, student.totalQuestions)}/{student.totalQuestions} ({percent}%)
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-100 dark:bg-[#0C0F14] rounded-full overflow-hidden border border-[#DCE2EC] dark:border-white/[0.08]">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            student.status === "submitted"
                              ? "bg-blue-400"
                              : percent > 75
                              ? "bg-blue-400/90"
                              : percent > 40
                              ? "bg-blue-500/80"
                              : "bg-[#818CF8]"
                          }`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                      {hasBreakdown && (
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-600 dark:text-slate-400">
                          <span>Chiuse: <b className="text-slate-800 dark:text-slate-200">{student.mcDoneCount ?? 0}</b></span>
                          <span>Aperte: <b className="text-slate-800 dark:text-slate-200">{student.openDoneCount ?? 0}</b></span>
                        </div>
                      )}
                    </div>

                    {/* Anti-cheat report & Actions */}
                    <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-between sm:justify-end w-full sm:w-auto">
                      {student.locked && (
                        <button
                          type="button"
                          onClick={() => handleRemoteUnlock(student.id)}
                          disabled={Boolean(unlockingId) || unlockingAll}
                          className="px-3.5 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md shadow-blue-500/25 transition-all hover:scale-105 active:scale-95 disabled:opacity-50 shrink-0"
                          title={`Sblocca la prova di ${getMonitorName(student)} con 1 click`}
                        >
                          {unlockSuccessId === student.id ? (
                            <>
                              <Check className="w-4 h-4 text-blue-950" />
                              <span>Sbloccato ✓</span>
                            </>
                          ) : unlockingId === student.id ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Sblocco...</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              <span>Sblocca Alunno</span>
                            </>
                          )}
                        </button>
                      )}
                      {student.status === "submitted" ? (
                        <div className="px-2.5 py-1 rounded-xl bg-blue-500/20 border border-blue-500/40 text-blue-700 dark:text-blue-300 text-[11px] font-semibold flex items-center gap-1.5 shadow-xs">
                          <CheckCircle2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                          <span>Consegna Registrata</span>
                        </div>
                      ) : hasAlerts ? (
                        blindLimMode ? (
                          <div className="px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-[11px] font-semibold flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
                            <span>Nota monitor (LIM Cieca)</span>
                          </div>
                        ) : (
                          <div className="px-2.5 py-1 rounded-xl bg-red-500/15 border border-red-500/30 text-red-700 dark:text-red-300 text-[11px] font-semibold flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-red-700 dark:text-red-400 shrink-0" />
                            <span>
                              {[
                                student.tabSwitches > 0 ? `${student.tabSwitches} uscite` : "",
                                student.pasteAttempts > 0 ? `${student.pasteAttempts} incolla bloccati` : "",
                                splitAttempts > 0 ? `${splitAttempts} split/schermo intero` : "",
                              ]
                                .filter(Boolean)
                                .join(", ")}
                            </span>
                          </div>
                        )
                      ) : isOffline ? (
                        <div className="px-2.5 py-1 rounded-xl bg-slate-500/10 border border-slate-500/20 text-slate-600 dark:text-slate-400 text-[10px] font-medium flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>Segnale perso</span>
                        </div>
                      ) : (
                        <div className="px-2.5 py-1 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-700 dark:text-blue-300 text-[10px] font-medium flex items-center gap-1.5">
                          <Activity className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                          <span>In prova regolare</span>
                        </div>
                      )}

                      {student.status !== "submitted" && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleExtendStudentTime(student, 5)}
                            disabled={Boolean(extendingId)}
                            title={`Concedi +5 minuti extra individuali a ${getMonitorName(student)}`}
                            className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold cursor-pointer transition-colors border disabled:opacity-50 ${
                              extendedOk?.id === student.id && extendedOk.minutes === 5
                                ? "bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-500/30"
                                : "bg-slate-900/[0.03] dark:bg-white/5 hover:bg-blue-500/20 text-slate-700 dark:text-slate-300 hover:text-blue-800 dark:hover:text-blue-200 border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/40"
                            }`}
                          >
                            {extendedOk?.id === student.id && extendedOk.minutes === 5 ? "+5m ✓" : "+5m"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExtendStudentTime(student, 10)}
                            disabled={Boolean(extendingId)}
                            title={`Concedi +10 minuti extra individuali a ${getMonitorName(student)}`}
                            className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold cursor-pointer transition-colors border disabled:opacity-50 ${
                              extendedOk?.id === student.id && extendedOk.minutes === 10
                                ? "bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-500/30"
                                : "bg-slate-900/[0.03] dark:bg-white/5 hover:bg-blue-500/20 text-slate-700 dark:text-slate-300 hover:text-blue-800 dark:hover:text-blue-200 border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/40"
                            }`}
                          >
                            {extendedOk?.id === student.id && extendedOk.minutes === 10 ? "+10m ✓" : "+10m"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (noticeTargetId === student.id) {
                                setNoticeTargetId(null);
                                setNoticeText("");
                              } else {
                                setNoticeTargetId(student.id);
                                setNoticeText(student.teacherNotice || "");
                              }
                            }}
                            title={`Invia un messaggio mirato a ${getMonitorName(student)}`}
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                              noticeSentId === student.id
                                ? "bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/30"
                                : noticeTargetId === student.id
                                ? "bg-[#818CF8]/20 text-[#4338CA] dark:text-[#A5B4FC] border border-[#818CF8]/45"
                                : "bg-slate-900/[0.03] dark:bg-white/5 hover:bg-[#818CF8]/15 text-slate-700 dark:text-slate-300 hover:text-[#4338CA] dark:hover:text-[#A5B4FC] border border-[#DCE2EC] dark:border-white/10"
                            }`}
                          >
                            {noticeSentId === student.id ? <Check className="w-3 h-3" /> : <MessageSquare className="w-3 h-3" />}
                            <span>{noticeSentId === student.id ? "Inviato" : "Avviso"}</span>
                          </button>
                          {!student.locked && (
                            <button
                              type="button"
                              onClick={() => handleRemoteUnlock(student.id)}
                              disabled={Boolean(unlockingId) || unlockingAll}
                              title={`Re-invia segnale di sblocco a ${getMonitorName(student)} se il dispositivo risulta ancora bloccato`}
                              className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors shrink-0 disabled:opacity-50 ${
                                unlockSuccessId === student.id
                                  ? "bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/35"
                                  : "bg-slate-900/[0.03] dark:bg-white/5 hover:bg-blue-500/15 text-slate-600 dark:text-slate-300 hover:text-blue-800 dark:hover:text-blue-200 border border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/35"
                              }`}
                            >
                              {unlockSuccessId === student.id ? (
                                <Check className="w-3 h-3" />
                              ) : unlockingId === student.id ? (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              ) : (
                                <Unlock className="w-3 h-3" />
                              )}
                              <span>{unlockSuccessId === student.id ? "Re-inviato" : "Forza sblocco"}</span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Relative heartbeat */}
                      <span className="text-[10px] text-slate-500 font-mono w-16 text-right shrink-0">
                        {getStudentRelativeTime(student)}
                      </span>

                      {/* Remove single student button (for offline, finished or ghost entries) */}
                      {(isOffline || student.status === "submitted") && (
                        <button
                          type="button"
                          onClick={() => handleRemoveStudent(student.id)}
                          disabled={removingId === student.id}
                          title={`Rimuovi ${getMonitorName(student)} da questo monitor d'aula`}
                          className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {noticeTargetId === student.id && (
                    <div className="space-y-2 pt-2 border-t border-[#DCE2EC] dark:border-white/10">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[9px] font-mono uppercase font-bold text-slate-600 dark:text-[#8E9AAE]">Rapidi:</span>
                        {INDIVIDUAL_NOTICE_PRESETS.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setNoticeText(p)}
                            className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#0C0F14] hover:bg-slate-100 dark:hover:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] text-[10px] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] cursor-pointer"
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSendNotice(student.id);
                        }}
                        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                      >
                        <input
                          type="text"
                          aria-label="Messaggio di avviso rapido per lo studente"
                          value={noticeText}
                          onChange={(e) => setNoticeText(e.target.value)}
                          placeholder={`Scrivi un avviso rapido a ${getMonitorName(student)} (es. 'Mancano 5 minuti, procedi alla consegna')...`}
                          maxLength={280}
                          autoFocus
                          className="flex-1 px-3 py-1.5 text-xs bg-slate-100 dark:bg-[#0C0F14] border border-[#818CF8]/40 focus:border-[#818CF8] rounded-lg text-slate-900 dark:text-white outline-none"
                        />
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="submit"
                            disabled={sendingNotice || !noticeText.trim()}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3 h-3" />
                            <span>{sendingNotice ? "Invio..." : "Invia"}</span>
                          </button>
                          {student.teacherNotice && (
                            <button
                              type="button"
                              onClick={() => handleClearNotice(student.id)}
                              disabled={clearingNoticeId === student.id || sendingNotice}
                              title="Rimuovi l'avviso dallo schermo dello studente"
                              className="px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-700 dark:text-red-300 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {clearingNoticeId === student.id ? "..." : "Rimuovi"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setNoticeTargetId(null);
                              setNoticeText("");
                            }}
                            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/[0.04] dark:hover:bg-white/5 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
