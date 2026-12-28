import React, { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore, Suspense } from "react";
export const __moduleReact = React;
import { 
  collection, 
  doc,
  getDoc,
  setDoc,
  query,
  where,
  limit,
  getDocs,
  updateDoc,
  onSnapshot,
  serverTimestamp
} from "firebase/firestore";
import { 
  Play, 
  Timer, 
  AlertTriangle, 
  CheckCircle, 
  Shield,
  LogOut, 
  RefreshCw,
  ArrowLeft,
  Lock,
  Info,
  History,
  Eye,
  GraduationCap,
  Wifi,
  ArrowRight,
  Volume2,
  Square,
  Loader2,
  Megaphone,
  Bell,
  X,
  Bookmark
} from "lucide-react";

import { lazyWithRetry } from "../utils/lazyWithRetry";
import StudentReadingRuler from "./StudentReadingRuler";
import { useStudentHistory } from "../hooks/useStudentHistory";
import { handleTablistKeyDown } from "../utils/tablistKeyboard";
import STUDENT_DESK_IMG from "../assets/images/student_desk_focus.webp";
const PrintableReportModal = lazyWithRetry(() => import("./PrintableReportModal"), "student_printable_report");
const StudentHistoryTab = lazyWithRetry(() => import("./StudentHistoryTab"), "student_history_tab");
const StudentProgressInsightsCard = lazyWithRetry(
  () => import("./StudentProgressInsightsCard"),
  "student_progress_insights"
);
const GradeCalculationReport = lazyWithRetry(
  () => import("./GradeCalculationReport"),
  "student_grade_calculation_report"
);
const StudentResultsView = lazyWithRetry(
  () => import("./StudentResultsView"),
  "student_results_view"
);
const StudentPreExamSetup = lazyWithRetry(
  () => import("./StudentPreExamSetup"),
  "student_pre_exam_setup"
);
const StudentExamQuestionsBody = lazyWithRetry(
  () => import("./StudentExamQuestionsBody"),
  "student_exam_questions_body"
);
const StudentExamOverlays = lazyWithRetry(
  () => import("./StudentExamOverlays"),
  "student_exam_overlays"
);

const hasMcAnswer = (val: unknown): boolean => val !== undefined && val !== null && val !== "";

import {
  dbFirestore,
  getAuthHeaders,
  isClientFirestoreQuotaCoolingDown,
  isFirestoreQuotaExceededError,
  noteClientFirestoreQuotaExceeded,
} from "../firebase";
import { Answers, Behavior, Evaluation, Infraction, BesOptions } from "../types";
import {
  isZeroPiiSyntheticEmail,
  normalizeZeroPiiCode,
} from "../utils/zeroPiiCore";
import {
  prepareTextForSpeech,
  pickBestItalianSpeechVoice,
  TTS_VOICE_OPTIONS,
  TTS_SPEED_OPTIONS,
  TtsVoiceName,
  TtsSpeedRate,
} from "../utils/speechUtils";
import { primeExamAlertAudio, playExamExpirySound } from "../utils/examSoundAlert";
import {
  computeEarlySubmitGate,
  parseExamExpiryMs,
  resolveEnforceMinSubmitTime,
  EarlySubmitGateStatus,
} from "../utils/examTimeGate";
import { buildDeterministicSubmissionDocId } from "../utils/examExpiryGrading";
import {
  formatItalianDateTime,
  detectGibberish,
  detectSplitScreenStatus,
  isKeyboardViewportShiftActive,
  requestAppFullScreen,
  isAppFullScreen,
  isFibAnswerCorrect,
  mcWeightedScore,
  fibWeightedScore,
  SEVERITY_PRESETS,
  normalizeSeverityPreset,
  isAppleMobile,
  isMobileTouchDevice,
  type SeverityPreset,
  SplitScreenDetection,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  evaluateMcSelection,
  isWorkbookExamData,
  safeParseJson
} from "../utils";
import { normalizeExamStructure } from "../utils/examStructureRepair";
import type { RecoveryProgress } from "../utils/recoveryProgress";
import { deriveStudentPseudonym, scrubAnswersForAi } from "../utils/privacyPseudonym";
import {
  assignDeterministicFila,
  computeDeterministicMcOrder,
  computeDeterministicItemOrder,
  stripExamAnswers,
} from "../utils/examSecurity";
import {
  fetchWithStudentRelayRetry,
  fetchWithTimeout,
  isRequestTimeoutError,
  isTransientProxyStatus,
  withPromiseTimeout,
} from "../utils/networkResilience";
import {
  saveScopedExamLock,
  loadScopedExamLock,
  clearScopedExamLock,
  saveScopedStudentClass,
  loadScopedStudentClass,
  wipeSharedPcStudentStorage,
  normalizeIdentityKey,
  isSharedPcSessionActive,
  saveStudentScopedStorageItem,
  loadStudentScopedStorageItem,
  removeStudentScopedStorageItem,
  saveScopedStudentSessionToken,
  loadScopedStudentSessionToken,
  clearScopedStudentSessionToken
} from "../utils/clientStorage";
import {
  normalizeClassLabel,
  extractClassFromStudentName,
  parseAllowedClassList,
  resolveMatchingAllowedClass,
  resolveSubmissionClass,
  UNSPECIFIED_CLASS_LABEL,
} from "../utils/classGrouping";
import { isDeferredUnlockedForStudent } from "../utils/deferredSolutions";
import {
  parseChoiceAnswerText,
  parseGridAnswerText,
  type ExamChoiceType,
} from "../utils/googleFormsLink";

import {
  isValidRemoteUnlockForCurrentLock,
  isNativeFormPickerElement,
  shouldBlockBeforeInputType,
  isCopyCutStrictlyInsideEditable,
} from "../utils/antiCheat";

function getLiveStudentDocId(email?: string | null, targetPin?: string | null): string {
  return deriveStudentPseudonym(email || "anonimo", String(targetPin || "").trim().toUpperCase());
}

export interface MissingQuestionItem {
  id: string;
  label: string;
  type: "mc" | "oe" | "wbFib" | "wbRq";
  domandaTipoLabel: string;
  domandaText: string;
  sectionTitle?: string;
  anchorId: string;
}

interface StudentViewProps {
  user: any;
  onLogout: () => void;
  onBack?: () => void;
  initialStudentClass?: string;
  initialPin?: string;
  isSharedPc?: boolean;
}

// QuestionMeta moved into lazy StudentExamQuestionsBody.tsx


// requestRecoveryPlan è caricato dinamicamente da ../utils/recoveryPlanApi solo quando richiesto dallo studente.

interface ExamTimerUiSnapshot {
  remainingTimeText: string;
  timerUrgent: boolean;
  earlySubmitGate: EarlySubmitGateStatus;
}

interface ExamTimerUiStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ExamTimerUiSnapshot;
  update: (patch: Partial<ExamTimerUiSnapshot>) => void;
}

function createExamTimerUiStore(): ExamTimerUiStore {
  let snapshot: ExamTimerUiSnapshot = {
    remainingTimeText: "⏱️ Calcolo...",
    timerUrgent: false,
    earlySubmitGate: computeEarlySubmitGate({}),
  };
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return snapshot;
    },
    update(patch: Partial<ExamTimerUiSnapshot>) {
      const nextText = patch.remainingTimeText !== undefined ? patch.remainingTimeText : snapshot.remainingTimeText;
      const nextUrgent = patch.timerUrgent !== undefined ? patch.timerUrgent : snapshot.timerUrgent;
      let nextGate = snapshot.earlySubmitGate;
      if (patch.earlySubmitGate !== undefined) {
        const prevG = snapshot.earlySubmitGate;
        const candG = patch.earlySubmitGate;
        if (
          prevG.locked !== candG.locked ||
          prevG.isExpired !== candG.isExpired ||
          prevG.remainingLockLabel !== candG.remainingLockLabel ||
          prevG.elapsedPercent !== candG.elapsedPercent ||
          prevG.unlockAtTimeLabel !== candG.unlockAtTimeLabel
        ) {
          nextGate = candG;
        }
      }
      if (
        nextText === snapshot.remainingTimeText &&
        nextUrgent === snapshot.timerUrgent &&
        nextGate === snapshot.earlySubmitGate
      ) {
        return;
      }
      snapshot = {
        remainingTimeText: nextText,
        timerUrgent: nextUrgent,
        earlySubmitGate: nextGate,
      };
      listeners.forEach((fn) => fn());
    },
  };
}

const ExamTimerBanner: React.FC<{
  store: ExamTimerUiStore;
  besExtraTimePercent: number;
  isOnline: boolean;
  noticeCount: number;
  onOpenNotices: () => void;
  answeredCount?: number;
  totalQuestions?: number;
  onJumpNextMissing?: () => void;
}> = React.memo(({
  store,
  besExtraTimePercent,
  isOnline,
  noticeCount,
  onOpenNotices,
  answeredCount = 0,
  totalQuestions = 0,
  onJumpNextMissing,
}) => {
  const { remainingTimeText, timerUrgent } = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const missingCount = Math.max(0, totalQuestions - answeredCount);
  return (
    <div
      className={`fixed top-4 left-1/2 -translate-x-1/2 px-3.5 sm:px-4 py-2 rounded-xl border shadow-[0_12px_36px_rgba(0,0,0,0.45)] flex items-center gap-2.5 sm:gap-3 text-xs sm:text-sm tracking-wide z-50 transition-colors max-w-[calc(100vw-1rem)] ${
        timerUrgent
          ? "bg-rose-50/95 dark:bg-rose-950/95 border-rose-500/45 text-rose-900 dark:text-rose-100"
          : "bg-white/95 dark:bg-[#131820]/95 border-[#DCE2EC] dark:border-white/[0.1] text-slate-900 dark:text-[#F3F5F8]"
      }`}
    >
      <div className="flex items-center gap-1.5 font-bold font-mono tabular-nums shrink-0">
        <Timer className={`w-4 h-4 ${timerUrgent ? "text-rose-700 dark:text-rose-400" : "text-blue-700 dark:text-blue-400"}`} />
        <span>{remainingTimeText}</span>
        {besExtraTimePercent > 0 && (
          <span className="ml-1 px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-500/30 text-[10px] font-bold text-blue-700 dark:text-blue-300">
            BES +{besExtraTimePercent}%
          </span>
        )}
      </div>
      {totalQuestions > 0 && (
        <>
          <span className="text-slate-500 dark:text-[#6F7B91]" aria-hidden="true">·</span>
          {missingCount > 0 && onJumpNextMissing ? (
            <button
              type="button"
              onClick={onJumpNextMissing}
              title={`Vai al prossimo quesito senza risposta (${missingCount} rimasti)`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] hover:border-[#818CF8]/45 text-[11px] font-mono font-bold text-slate-900 dark:text-[#F3F5F8] tabular-nums cursor-pointer transition-colors shrink-0"
            >
              <span className="text-[#4338CA] dark:text-[#818CF8]">{answeredCount}/{totalQuestions}</span>
              <span className="hidden md:inline text-slate-600 dark:text-[#8E9AAE] font-sans font-medium">· prossimo</span>
            </button>
          ) : (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-500/12 border border-blue-500/30 text-[11px] font-mono font-bold text-blue-700 dark:text-blue-300 tabular-nums shrink-0"
              title="Tutti i quesiti hanno una risposta"
            >
              {answeredCount}/{totalQuestions} ✓
            </span>
          )}
        </>
      )}
      <span className="text-slate-500 dark:text-[#6F7B91] hidden sm:inline" aria-hidden="true">·</span>
      <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-blue-700 dark:text-blue-400 font-medium shrink-0">
        <span>Bozza salvata</span>
        <span>✓</span>
      </span>
      <span className="text-slate-500 dark:text-[#6F7B91] hidden md:inline" aria-hidden="true">·</span>
      <div
        className="hidden md:flex items-center gap-1.5 text-[11px] font-mono shrink-0"
        title={isOnline ? "Connesso al server d'istituto" : "Connessione scolastica momentaneamente assente: risposte salvate in locale"}
      >
        <Wifi className={`w-3.5 h-3.5 ${isOnline ? "text-blue-600 dark:text-blue-400" : "text-amber-600 dark:text-amber-400"}`} />
        <span className={isOnline ? "text-slate-700 dark:text-[#C6D0DF]" : "text-amber-700 dark:text-amber-300 font-semibold"}>
          {isOnline ? "Online" : "Offline (locale)"}
        </span>
      </div>
      {noticeCount > 0 && (
        <>
          <span className="text-slate-500 dark:text-[#6F7B91]" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onOpenNotices}
            className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#818CF8]/15 hover:bg-[#818CF8]/25 border border-[#818CF8]/35 text-[#4338CA] dark:text-[#818CF8] text-[11px] font-bold cursor-pointer transition-colors shrink-0"
            title="Rileggi gli avvisi ricevuti dal docente durante la prova"
          >
            <Bell className="w-3 h-3" />
            <span>Avvisi ({noticeCount})</span>
          </button>
        </>
      )}
    </div>
  );
});

const ExamSubmitGateFooter: React.FC<{
  store: ExamTimerUiStore;
  onSubmitPrompt: () => void;
}> = React.memo(({ store, onSubmitPrompt }) => {
  const { earlySubmitGate } = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return (
    <div className="mt-8 pt-6 border-t border-slate-200/80 dark:border-white/5 flex flex-col sm:flex-row justify-between items-center gap-4">
      <div className="flex flex-col gap-1 text-center sm:text-left">
        <span className="text-xs text-slate-600 dark:text-slate-400 flex items-center justify-center sm:justify-start gap-1.5">
          <CheckCircle className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          Auto-salvataggio bozze attivo nel dispositivo
        </span>
        {earlySubmitGate.locked && (
          <span className="text-[11px] text-amber-700 dark:text-amber-300/90 flex items-center justify-center sm:justify-start gap-1.5 font-medium">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>
              Consegna sbloccata al {earlySubmitGate.minPercent}% del tempo ({earlySubmitGate.elapsedPercent}% trascorso
              {earlySubmitGate.unlockAtTimeLabel ? ` · ore ${earlySubmitGate.unlockAtTimeLabel}` : ""})
            </span>
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={onSubmitPrompt}
        className={
          earlySubmitGate.locked
            ? "w-full sm:w-auto px-6 py-4 bg-slate-100 dark:bg-[#1B222D]/90 border border-amber-500/40 text-amber-800 dark:text-amber-200 hover:bg-slate-200/80 dark:hover:bg-[#1B222D] font-semibold rounded-2xl cursor-not-allowed flex items-center justify-center gap-2 shadow-lg transition-all"
            : "w-full sm:w-auto px-8 py-4 bg-blue-500 text-blue-900 font-bold hover:bg-blue-400 rounded-2xl cursor-pointer shadow-lg active:scale-[0.98] transition-all"
        }
        title={
          earlySubmitGate.locked
            ? `Potrai consegnare tra ${earlySubmitGate.remainingLockLabel} (al raggiungimento del ${earlySubmitGate.minPercent}% del tempo previsto)`
            : "Invia la verifica per la valutazione"
        }
      >
        {earlySubmitGate.locked ? (
          <>
            <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>Sblocco consegna tra {earlySubmitGate.remainingLockLabel}</span>
          </>
        ) : (
          <span>Invia e Valuta →</span>
        )}
      </button>
    </div>
  );
});

const SelfAssessmentSubmitButton: React.FC<{
  store: ExamTimerUiStore;
  onFinalSubmit: () => void;
}> = React.memo(({ store, onFinalSubmit }) => {
  const { earlySubmitGate } = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const blocked = earlySubmitGate.locked && !earlySubmitGate.isExpired;
  return (
    <button
      type="button"
      onClick={onFinalSubmit}
      className={
        blocked
          ? "w-full sm:w-auto px-6 py-3 bg-slate-100 dark:bg-[#1B222D] border border-amber-500/40 text-amber-800 dark:text-amber-200 font-semibold rounded-xl transition-all flex items-center justify-center gap-2 cursor-not-allowed"
          : "w-full sm:w-auto px-6 py-3 bg-blue-600 text-white hover:bg-blue-500 font-bold rounded-xl transition-all shadow-lg shadow-blue-500/10 cursor-pointer"
      }
    >
      {blocked ? (
        <>
          <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          <span>Sblocco tra {earlySubmitGate.remainingLockLabel}</span>
        </>
      ) : (
        <span>Consegna Definitivamente</span>
      )}
    </button>
  );
});

export default function StudentView({ user, onLogout, onBack, initialStudentClass, initialPin, isSharedPc }: StudentViewProps) {
  const sharedPcActive = Boolean(isSharedPc || user?.isSharedPc || isSharedPcSessionActive());
  const isZeroPiiUser = Boolean(user?.isZeroPii || isZeroPiiSyntheticEmail(user?.email));
  const zeroPiiCode = normalizeZeroPiiCode(String(user?.zeroPiiCode || ""));
  // State
  const [pin, setPin] = useState(() => String(user?.initialPin || initialPin || "").trim().toUpperCase());
  const [pinError, setPinError] = useState("");
  const [pinLoading, setPinLoading] = useState(false);
  const [studentDeskImgFailed, setStudentDeskImgFailed] = useState(false);
  
  const [activeScreen, setActiveScreen] = useState<"enter-pin" | "warning" | "exam-space" | "self-assessment" | "evaluating" | "results">("enter-pin");
  
  // Student history & recovery plan states (modularized via useStudentHistory)
  const [activeSubTab, setActiveSubTab] = useState<"enter-pin" | "view-history">("enter-pin");
  const {
    historyList,
    setHistoryList,
    historyInsights,
    historyClassFilter,
    setHistoryClassFilter,
    historyTypeFilter,
    setHistoryTypeFilter,
    historySearchQuery,
    setHistorySearchQuery,
    historyLoading,
    historyError,
    selectedPastSub,
    setSelectedPastSub,
    loadHistory,
  } = useStudentHistory({
    userEmail: user?.email,
    isZeroPiiUser,
    zeroPiiCode,
  });
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [recoveryProgress, setRecoveryProgress] = useState<RecoveryProgress | null>(null);
  const mountedRef = useRef<boolean>(true);
  const recoveryAbortRef = useRef<AbortController | null>(null);
  const evalPollAbortRef = useRef<AbortController | null>(null);
  const submittingEvalRef = useRef<boolean>(false);

  const autoSubmitRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (autoSubmitRetryTimerRef.current !== null) {
        window.clearTimeout(autoSubmitRetryTimerRef.current);
        autoSubmitRetryTimerRef.current = null;
      }
      recoveryAbortRef.current?.abort();
      recoveryAbortRef.current = null;
      evalPollAbortRef.current?.abort();
      evalPollAbortRef.current = null;
    };
  }, []);
  
  // Current session definition
  const [sessionPin, setSessionPin] = useState("");
  // Unique run identifier of the live session: two classes sharing the same PIN
  // never get merged into a single exam in the teacher registry.
  const [sessionRunId, setSessionRunId] = useState("");
  const [examType, setExamType] = useState<"quiz" | "workbook">("quiz");
  const [examData, setExamData] = useState<any>(null);
  const [encryptedAnswerKey, setEncryptedAnswerKey] = useState<string>("");
  const mcOptionOrderRef = useRef<Record<string, number[]>>({});
  const [expiryTime, setExpiryTime] = useState<string | null>(null);
  const [teacherEmail, setTeacherEmail] = useState<string>("sconosciuto");
  const [deferSolutionsSession, setDeferSolutionsSession] = useState<boolean>(false);
  const [solutionsReleased, setSolutionsReleased] = useState<boolean>(true);
  const [enforceMinSubmitTimeSession, setEnforceMinSubmitTimeSession] = useState<boolean>(true);
  const enforceMinSubmitTimeSessionRef = useRef<boolean>(true);
  enforceMinSubmitTimeSessionRef.current = enforceMinSubmitTimeSession;
  const [sessionCreatedAt, setSessionCreatedAt] = useState<string | null>(null);
  const [examStartedAtIso, setExamStartedAtIso] = useState<string | null>(null);
  const serverClockOffsetMsRef = useRef<number>(0);
  const expirySoundPlayedForRef = useRef<string | null>(null);
  // Isolated 1Hz timer/gate external store: avoids re-rendering the entire StudentView tree every second
  const timerUiStoreRef = useRef<ExamTimerUiStore | null>(null);
  if (!timerUiStoreRef.current) {
    timerUiStoreRef.current = createExamTimerUiStore();
  }
  const timerUiStore = timerUiStoreRef.current;
  const [sessionAutoRelease, setSessionAutoRelease] = useState<boolean>(false);
  const [sessionReleasedClasses, setSessionReleasedClasses] = useState<string[]>([]);
  const [sessionMaxExtendedExpiry, setSessionMaxExtendedExpiry] = useState<string | null>(null);
  const [unlockSolutionsError, setUnlockSolutionsError] = useState<string>("");
  const [unlockRetryNonce, setUnlockRetryNonce] = useState<number>(0);
  const lastExtendedExpiryIsoRef = useRef<string | null>(null);
  const lastBaseSessionExpiryMsRef = useRef<number>(0);
  // Preserves the originally scheduled deadline so mid-exam teacher extensions (+5m/+10m)
  // never push back the 70% unlock threshold and re-lock students who already finished.
  const initialBaseSessionExpiryMsRef = useRef<number>(0);
  const [besExtraTimePercent, setBesExtraTimePercent] = useState<0 | 25 | 50>(0);
  const [assignedFila, setAssignedFila] = useState<"A" | "B" | undefined>(undefined);
  const assignedFilaRef = useRef<"A" | "B" | undefined>(undefined);
  const besExpiryIsoRef = useRef<string | null>(null);
  const [allowQuestionReadAloudSession, setAllowQuestionReadAloudSession] = useState<boolean>(false);
  const [allowRecoveryPlanSession, setAllowRecoveryPlanSession] = useState<boolean>(false);
  const allowRecoveryPlanSessionRef = useRef<boolean>(false);
  allowRecoveryPlanSessionRef.current = allowRecoveryPlanSession;
  const [disableAiOpenGradingSession, setDisableAiOpenGradingSession] = useState<boolean>(false);
  const disableAiOpenGradingSessionRef = useRef<boolean>(false);
  disableAiOpenGradingSessionRef.current = disableAiOpenGradingSession;
  const [zeroPiiSession, setZeroPiiSession] = useState<boolean>(false);
  const zeroPiiSessionRef = useRef<boolean>(false);
  zeroPiiSessionRef.current = zeroPiiSession;
  const [speechRate, setSpeechRate] = useState<TtsSpeedRate>(1);
  const [speechVoice, setSpeechVoice] = useState<TtsVoiceName>("Kore");
  const speechRateRef = useRef<TtsSpeedRate>(1);
  const [loadingSpeechId, setLoadingSpeechId] = useState<string | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsBlobCacheRef = useRef<Map<string, string>>(new Map());
  const speechVoicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const [pastSessionSolutionsReleased, setPastSessionSolutionsReleased] = useState<Record<string, boolean>>({});
  const [unlockedPastSubmissions, setUnlockedPastSubmissions] = useState<Record<string, { examData?: any; mainErrors?: string }>>({});
  const [pastUnlockingId, setPastUnlockingId] = useState<string | null>(null);
  const [pastUnlockRetryNonce, setPastUnlockRetryNonce] = useState<number>(0);
  const [pastUnlockStatusMsg, setPastUnlockStatusMsg] = useState<string>("");
  const [printPastSub, setPrintPastSub] = useState<any | null>(null);
  const [navFilter, setNavFilter] = useState<"all" | "missing" | "flagged">("all");
  const [flaggedQuestions, setFlaggedQuestions] = useState<Record<string, boolean>>({});

  // Restore session-scoped flagged questions ("Da rivedere") on reload for the active PIN
  useEffect(() => {
    const cleanPin = sessionPin.trim();
    if (!cleanPin) {
      setFlaggedQuestions({});
      return;
    }
    try {
      const raw = sessionStorage.getItem(`ea_flags_${cleanPin}_${examType}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const clean: Record<string, boolean> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (v === true && typeof k === "string" && k.length <= 120) {
              clean[k] = true;
            }
          }
          setFlaggedQuestions(clean);
          return;
        }
      }
    } catch {
      // ignore storage errors on restricted browsers
    }
    setFlaggedQuestions({});
  }, [sessionPin, examType]);

  const toggleQuestionFlag = useCallback(
    (anchorId: string) => {
      setFlaggedQuestions((prev) => {
        const next = { ...prev };
        if (next[anchorId]) {
          delete next[anchorId];
        } else {
          next[anchorId] = true;
        }
        const cleanPin = sessionPin.trim();
        if (cleanPin) {
          try {
            if (Object.keys(next).length > 0) {
              sessionStorage.setItem(`ea_flags_${cleanPin}_${examType}`, JSON.stringify(next));
            } else {
              sessionStorage.removeItem(`ea_flags_${cleanPin}_${examType}`);
            }
          } catch {
            // ignore storage errors
          }
        }
        return next;
      });
    },
    [sessionPin, examType]
  );

  const jumpToQuestionAnchor = useCallback((anchorId: string) => {
    const el = document.getElementById(anchorId);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-blue-400", "transition-all", "duration-300");
    window.setTimeout(() => {
      el.classList.remove("ring-2", "ring-blue-400");
    }, 2000);
    const inputEl = el.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
    if (inputEl) inputEl.focus();
  }, []);

  // Answers State
  const [answers, setAnswers] = useState<Answers>({
    mc: {},
    oe: {},
    wbFib: {},
    wbRq: {}
  });

  // Anti-cheat State
  const [behavior, setBehavior] = useState<Behavior>({
    tabSwitches: 0,
    pasteAttempts: 0,
    rightClicks: 0,
    splitScreenAttempts: 0,
    infractionsLog: []
  });

  const [isExamActive, setIsExamActive] = useState(false);
  const [infractionModalMsg, setInfractionModalMsg] = useState<string | null>(null);
  const [missingQuestionsList, setMissingQuestionsList] = useState<MissingQuestionItem[]>([]);
  const [showMissingQuestionsModal, setShowMissingQuestionsModal] = useState(false);
  const isInteractingWithInAppDialogRef = useRef(false);
  const [appAlert, setAppAlert] = useState<{ msg: string; onOk?: () => void } | null>(null);

  useEffect(() => {
    if (!appAlert) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        const cb = appAlert.onOk;
        setAppAlert(null);
        cb?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [appAlert]);
  
  // Real-time split screen and display integrity state
  const [splitScreenInfo, setSplitScreenInfo] = useState<SplitScreenDetection>(() => detectSplitScreenStatus());
  const [isSplitScreenBlocked, setIsSplitScreenBlocked] = useState(false);
  const [isFullscreenBlocked, setIsFullscreenBlocked] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() => typeof navigator !== "undefined" ? navigator.onLine : true);

  // Hard lock applied when the student leaves the page mid-exam.
  // It cannot be dismissed: it is released only by the teacher directly from the Live Monitor.
  const [examLocked, setExamLocked] = useState(false);
  const [lockReason, setLockReason] = useState("");
  const [checkingUnlockStatus, setCheckingUnlockStatus] = useState(false);
  const [unlockCheckFeedback, setUnlockCheckFeedback] = useState<string | null>(null);
  const lockedRef = useRef(false);
  const lockReasonRef = useRef("");
  const currentLockIdRef = useRef("");
  const lockTimestampIsoRef = useRef("");
  const lockAppliedAtRef = useRef(0);
  const unlockGraceUntilRef = useRef(0);
  const remoteUnlockSeenRef = useRef<string | null>(null);
  const lastUserInteractionAtRef = useRef<number>(Date.now());

  // Self assessment state
  const [studentSelfGrade, setStudentSelfGrade] = useState("");

  // Final Evaluation state
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [savingStatus, setSavingStatus] = useState("");
  const [pendingCloudSave, setPendingCloudSave] = useState<{
    rescue: any;
    finalEval: Evaluation;
    docId?: string;
    submissionData?: Record<string, any>;
  } | null>(null);
  const [retryingCloudSave, setRetryingCloudSave] = useState(false);
  const [activeSubmissionId, setActiveSubmissionId] = useState<string | null>(null);
  const [activePlanHtml, setActivePlanHtml] = useState<string | null>(null);
  const [checkedChecklist, setCheckedChecklist] = useState<Record<string, boolean>>({});

  // Accessibility (BES / DSA) state
  const [showAccessibilityBar, setShowAccessibilityBar] = useState(false);
  const [fontSize, setFontSize] = useState<"normal" | "large" | "xlarge">("normal");
  const [contrastTheme, setContrastTheme] = useState<"dark" | "sepia" | "light">("dark");
  const [readingRuler, setReadingRuler] = useState(false);
  const [wideSpacing, setWideSpacing] = useState(false);

  // Printable Report state
  const [showPrintModal, setShowPrintModal] = useState(false);

  // BES / DSA Text-to-Speech + Teacher Live Notice + Class Broadcast + Timer Warnings
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [teacherNoticeBanner, setTeacherNoticeBanner] = useState<{ text: string; at: string } | null>(null);
  const [classNoticeBanner, setClassNoticeBanner] = useState<{ text: string; at: string; targetClass?: string } | null>(null);
  const [noticeHistory, setNoticeHistory] = useState<Array<{ id: string; kind: "teacher" | "class"; text: string; at: string; targetClass?: string }>>([]);
  const [showNoticeHistory, setShowNoticeHistory] = useState<boolean>(false);

  useEffect(() => {
    if (!showNoticeHistory) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowNoticeHistory(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showNoticeHistory]);
  const lastTeacherNoticeAtRef = useRef<string | null>(null);
  const lastClassNoticeAtRef = useRef<string | null>(null);
  const dismissedTeacherNoticeAtRef = useRef<string | null>(null);
  const dismissedClassNoticeAtRef = useRef<string | null>(null);
  const lastTeacherNoticeAckAtRef = useRef<string | null>(null);
  const lastClassNoticeAckAtRef = useRef<string | null>(null);
  const firestoreLiveQuotaCooldownUntilRef = useRef<number>(0);
  const isFirestoreLiveQuotaCoolingDown = () =>
    Date.now() < firestoreLiveQuotaCooldownUntilRef.current || isClientFirestoreQuotaCoolingDown();
  const markFirestoreLiveQuotaExceeded = () => {
    firestoreLiveQuotaCooldownUntilRef.current = Date.now() + 5 * 60 * 1000;
    noteClientFirestoreQuotaExceeded();
  };
  const [sessionTargetClass, setSessionTargetClass] = useState<string>("");
  const [sessionAllowedClasses, setSessionAllowedClasses] = useState<string[]>([]);
  const [sessionRestrictClasses, setSessionRestrictClasses] = useState<boolean>(false);
  const [latestActiveSessionBroadcast, setLatestActiveSessionBroadcast] = useState<{
    text: string;
    at: string;
    targetClass?: string;
  } | null>(null);
  const [remoteSolutionsReady, setRemoteSolutionsReady] = useState<boolean>(false);
  const [studentClassInput, setStudentClassInput] = useState<string>(() => {
    const fromInitial = normalizeClassLabel(initialStudentClass);
    if (fromInitial) return fromInitial;
    const fromUser = normalizeClassLabel(user?.studentClass);
    if (fromUser) return fromUser;
    const fromName = extractClassFromStudentName(user?.displayName);
    if (fromName) return fromName;
    const fromScoped = normalizeClassLabel(loadScopedStudentClass(user?.email, undefined, undefined, sharedPcActive));
    if (fromScoped) return fromScoped;
    if (user?.isDirectAccess && !sharedPcActive) {
      try {
        return normalizeClassLabel(localStorage.getItem("saved_student_class"));
      } catch {
        return "";
      }
    }
    return "";
  });
  const resolvedStudentClass =
    normalizeClassLabel(studentClassInput) ||
    normalizeClassLabel(initialStudentClass) ||
    normalizeClassLabel(user?.studentClass) ||
    extractClassFromStudentName(user?.displayName) ||
    normalizeClassLabel(loadScopedStudentClass(user?.email, undefined, undefined, sharedPcActive)) ||
    normalizeClassLabel(sessionTargetClass);
  const resolvedStudentClassRef = useRef<string>(resolvedStudentClass);
  useEffect(() => {
    resolvedStudentClassRef.current = resolvedStudentClass;
  }, [resolvedStudentClass]);

  useEffect(() => {
    const nextClass =
      normalizeClassLabel(initialStudentClass) ||
      normalizeClassLabel(user?.studentClass) ||
      extractClassFromStudentName(user?.displayName) ||
      normalizeClassLabel(loadScopedStudentClass(user?.email, undefined, undefined, sharedPcActive)) ||
      "";
    setStudentClassInput(nextClass);
  }, [initialStudentClass, user?.email, user?.studentClass, user?.displayName, sharedPcActive]);

  const warn5MinShownRef = useRef(false);
  const warn1MinShownRef = useRef(false);

  const recordNoticeInHistory = useCallback(
    (entry: { kind: "teacher" | "class"; text: string; at: string; targetClass?: string }) => {
      const id = `${entry.kind}_${entry.at}`;
      setNoticeHistory((prev) => {
        if (prev.some((n) => n.id === id)) return prev;
        return [{ id, ...entry }, ...prev].slice(0, 30);
      });
    },
    []
  );

  const activeScreenRef = useRef(activeScreen);
  useEffect(() => {
    activeScreenRef.current = activeScreen;
  }, [activeScreen]);

  const deferSolutionsSessionRef = useRef(deferSolutionsSession);
  useEffect(() => {
    deferSolutionsSessionRef.current = deferSolutionsSession;
  }, [deferSolutionsSession]);

  const solutionsReleasedRef = useRef(solutionsReleased);
  useEffect(() => {
    solutionsReleasedRef.current = solutionsReleased;
  }, [solutionsReleased]);

  useEffect(() => {
    setTeacherNoticeBanner(null);
    setClassNoticeBanner(null);
    setLatestActiveSessionBroadcast(null);
    setNoticeHistory([]);
    setShowNoticeHistory(false);
    lastTeacherNoticeAtRef.current = null;
    lastClassNoticeAtRef.current = null;
    dismissedTeacherNoticeAtRef.current = null;
    dismissedClassNoticeAtRef.current = null;
    lastTeacherNoticeAckAtRef.current = null;
    lastClassNoticeAckAtRef.current = null;
    lastBaseSessionExpiryMsRef.current = 0;
    initialBaseSessionExpiryMsRef.current = 0;
    setRemoteSolutionsReady(false);
    // Clear cached audio object URLs when switching exam PINs (shared PC hygiene)
    try {
      for (const url of ttsBlobCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      ttsBlobCacheRef.current.clear();
    } catch {}
  }, [sessionPin]);

  const canUseBrowserSpeech = typeof window !== "undefined" && "speechSynthesis" in window;
  const canUseAudioPlayback = typeof window !== "undefined" && typeof Audio !== "undefined";

  // Preload browser speech voices asynchronously so fallback voice selection picks the best Italian voice
  useEffect(() => {
    if (!canUseBrowserSpeech) return;
    const refreshVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list && list.length > 0) {
          speechVoicesRef.current = list;
        }
      } catch {}
    };
    refreshVoices();
    try {
      window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
      return () => {
        window.speechSynthesis.removeEventListener("voiceschanged", refreshVoices);
      };
    } catch {
      return undefined;
    }
  }, [canUseBrowserSpeech]);

  const stopSpeech = useCallback(() => {
    try {
      if (ttsAbortRef.current) {
        ttsAbortRef.current.abort();
        ttsAbortRef.current = null;
      }
    } catch {}
    try {
      if (ttsAudioRef.current) {
        ttsAudioRef.current.onended = null;
        ttsAudioRef.current.onerror = null;
        ttsAudioRef.current.pause();
        ttsAudioRef.current.currentTime = 0;
        ttsAudioRef.current = null;
      }
    } catch {}
    try {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    setLoadingSpeechId(null);
    setSpeakingId(null);
  }, []);

  useEffect(() => {
    speechRateRef.current = speechRate;
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.playbackRate = speechRate;
      } catch {}
    }
  }, [speechRate]);

  const playBrowserSpeechFallback = useCallback((cleanText: string, id: string) => {
    if (!mountedRef.current) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setLoadingSpeechId(null);
      setSpeakingId(null);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = "it-IT";
      utter.rate = Math.max(0.7, Math.min(1.25, 0.94 * speechRateRef.current));
      utter.pitch = 1.0;
      const availableVoices: SpeechSynthesisVoice[] =
        speechVoicesRef.current.length > 0
          ? speechVoicesRef.current
          : window.speechSynthesis.getVoices();
      const bestVoice = pickBestItalianSpeechVoice<SpeechSynthesisVoice>(availableVoices);
      if (bestVoice) {
        utter.voice = bestVoice;
        utter.lang = bestVoice.lang || "it-IT";
      }
      utter.onend = () => {
        if (mountedRef.current) setSpeakingId((curr) => (curr === id ? null : curr));
      };
      utter.onerror = () => {
        if (mountedRef.current) setSpeakingId((curr) => (curr === id ? null : curr));
      };
      setLoadingSpeechId(null);
      setSpeakingId(id);
      window.speechSynthesis.speak(utter);
    } catch {
      if (mountedRef.current) {
        setLoadingSpeechId(null);
        setSpeakingId(null);
      }
    }
  }, []);

  const playCachedOrBlobAudio = useCallback(
    (objectUrl: string, id: string, fallbackText: string) => {
      if (!mountedRef.current) return;
      try {
        const audio = new Audio(objectUrl);
        audio.playbackRate = speechRateRef.current;
        ttsAudioRef.current = audio;
        audio.onended = () => {
          if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
          if (mountedRef.current) setSpeakingId((curr) => (curr === id ? null : curr));
        };
        audio.onerror = () => {
          if (!mountedRef.current || ttsAudioRef.current !== audio) return;
          ttsAudioRef.current = null;
          playBrowserSpeechFallback(fallbackText, id);
        };
        setLoadingSpeechId(null);
        setSpeakingId(id);
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {
            if (!mountedRef.current || ttsAudioRef.current !== audio) return;
            ttsAudioRef.current = null;
            playBrowserSpeechFallback(fallbackText, id);
          });
        }
      } catch {
        playBrowserSpeechFallback(fallbackText, id);
      }
    },
    [playBrowserSpeechFallback]
  );

  const speakText = useCallback(
    async (text: string, id: string) => {
      if (!allowQuestionReadAloudSession) return;
      const wasActive = speakingId === id || loadingSpeechId === id;
      stopSpeech();
      if (wasActive) return;

      const cleanText = prepareTextForSpeech(text);
      if (!cleanText) return;

      const cacheKey = `${speechVoice}|${cleanText}`;

      // Instant replay from client-side ObjectURL cache if already synthesized for this voice
      const cachedUrl = ttsBlobCacheRef.current.get(cacheKey);
      if (cachedUrl && canUseAudioPlayback) {
        ttsBlobCacheRef.current.delete(cacheKey);
        ttsBlobCacheRef.current.set(cacheKey, cachedUrl);
        playCachedOrBlobAudio(cachedUrl, id, cleanText);
        return;
      }

      if (!canUseAudioPlayback) {
        playBrowserSpeechFallback(cleanText, id);
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setLoadingSpeechId(id);

      try {
        const resp = await fetchWithTimeout(
          "/api/tts",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: cleanText,
              pin: sessionPin,
              voice: speechVoice,
            }),
          },
          14_000,
          controller.signal
        );

        if (!mountedRef.current || controller.signal.aborted || ttsAbortRef.current !== controller) return;

        const contentType = String(resp.headers.get("content-type") || "").toLowerCase();
        if (!resp.ok || !contentType.startsWith("audio/")) {
          if (ttsAbortRef.current === controller) ttsAbortRef.current = null;
          playBrowserSpeechFallback(cleanText, id);
          return;
        }

        const audioBlob = await resp.blob();
        if (!mountedRef.current || controller.signal.aborted || ttsAbortRef.current !== controller) return;
        if (!audioBlob || audioBlob.size < 44) {
          if (ttsAbortRef.current === controller) ttsAbortRef.current = null;
          playBrowserSpeechFallback(cleanText, id);
          return;
        }

        const objectUrl = URL.createObjectURL(audioBlob);
        // Keep client blob cache bounded (max 40 clips) to prevent memory growth
        if (ttsBlobCacheRef.current.size >= 40) {
          const oldestKey = ttsBlobCacheRef.current.keys().next().value;
          if (oldestKey) {
            const oldestUrl = ttsBlobCacheRef.current.get(oldestKey);
            ttsBlobCacheRef.current.delete(oldestKey);
            if (oldestUrl) {
              try { URL.revokeObjectURL(oldestUrl); } catch {}
            }
          }
        }
        const prevUrl = ttsBlobCacheRef.current.get(cacheKey);
        if (prevUrl && prevUrl !== objectUrl) {
          try { URL.revokeObjectURL(prevUrl); } catch {}
        }
        ttsBlobCacheRef.current.set(cacheKey, objectUrl);
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
        playCachedOrBlobAudio(objectUrl, id, cleanText);
      } catch (err: any) {
        if (!mountedRef.current || (!isRequestTimeoutError(err) && (err?.name === "AbortError" || controller.signal.aborted))) {
          // Aborted intentionally by unmount, Stop, or switching question
          return;
        }
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
        playBrowserSpeechFallback(cleanText, id);
      }
    },
    [
      allowQuestionReadAloudSession,
      canUseAudioPlayback,
      loadingSpeechId,
      playBrowserSpeechFallback,
      playCachedOrBlobAudio,
      sessionPin,
      speakingId,
      speechVoice,
      stopSpeech,
    ]
  );

  useEffect(() => {
    if (!allowQuestionReadAloudSession || examLocked) {
      stopSpeech();
    }
  }, [allowQuestionReadAloudSession, examLocked, stopSpeech]);

  useEffect(() => {
    if (activeScreen !== "exam-space") {
      stopSpeech();
    }
  }, [activeScreen, stopSpeech]);

  useEffect(() => {
    return () => {
      try {
        if (ttsAbortRef.current) ttsAbortRef.current.abort();
      } catch {}
      try {
        if (ttsAudioRef.current) {
          ttsAudioRef.current.pause();
          ttsAudioRef.current = null;
        }
      } catch {}
      try {
        for (const url of ttsBlobCacheRef.current.values()) {
          URL.revokeObjectURL(url);
        }
        ttsBlobCacheRef.current.clear();
      } catch {}
      try {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
      } catch {}
    };
  }, []);

  const renderSpeakButton = (text: string, id: string) => {
    if (!allowQuestionReadAloudSession || (!canUseAudioPlayback && !canUseBrowserSpeech) || !text.trim()) return null;
    const isSpeaking = speakingId === id;
    const isLoading = loadingSpeechId === id;
    return (
      <button
        type="button"
        onClick={() => void speakText(text, id)}
        className={`ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer align-middle ${
          isSpeaking
            ? "bg-amber-500/20 border-amber-400/50 text-amber-800 dark:text-amber-200"
            : isLoading
            ? "bg-blue-500/20 border-blue-400/50 text-blue-800 dark:text-blue-200"
            : "bg-slate-100 dark:bg-[#1B222D]/80 border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-blue-400/40"
        }`}
        title={
          isLoading
            ? "Generazione voce naturale in corso — clicca per annullare"
            : isSpeaking
            ? "Ferma lettura vocale"
            : "Ascolta domanda con voce naturale ad alta qualità"
        }
      >
        {isLoading ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : isSpeaking ? (
          <Square className="w-3 h-3 fill-current" />
        ) : (
          <Volume2 className="w-3 h-3" />
        )}
        <span>{isLoading ? "Caricamento..." : isSpeaking ? "Stop" : "Ascolta"}</span>
      </button>
    );
  };

  function renderFlagButton(anchorId: string, questionLabel: string) {
    const isFlagged = Boolean(flaggedQuestions[anchorId]);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggleQuestionFlag(anchorId);
        }}
        aria-pressed={isFlagged}
        aria-label={
          isFlagged
            ? `Rimuovi segnalibro da rivedere per ${questionLabel}`
            : `Segna da rivedere ${questionLabel}`
        }
        title={isFlagged ? "Segnata da rivedere (clicca per rimuovere)" : "Segna questa domanda da rivedere prima della consegna"}
        className={`ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold align-middle transition-colors cursor-pointer select-none ${
          isFlagged
            ? "bg-amber-500/20 border-amber-500/50 text-amber-800 dark:text-amber-200 hover:bg-amber-500/30"
            : "bg-slate-100/90 dark:bg-[#131820]/80 border-[#DCE2EC] dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-amber-700 dark:hover:text-amber-300 hover:border-amber-500/40"
        }`}
      >
        <Bookmark className={`w-3 h-3 ${isFlagged ? "fill-current" : ""}`} />
        <span>{isFlagged ? "Da rivedere" : "Segna"}</span>
      </button>
    );
  };

  // BES / DSA wrapper classes actually applied to the exam workspace
  const accessibilityClasses = [
    fontSize === "large" ? "dsa-scale-115" : "",
    fontSize === "xlarge" ? "dsa-scale-130" : "",
    wideSpacing ? "dsa-spacing-wide" : "",
  ].filter(Boolean).join(" ");

  const onlineReconnectCounterRef = useRef(0);
  const lastAutoRetryReconnectRef = useRef(0);

  // Network connection integrity listener for school Wi-Fi
  useEffect(() => {
    const handleOnline = () => {
      onlineReconnectCounterRef.current += 1;
      setIsOnline(true);
      setInfractionToastMsg("🟢 Connessione internet scolastica ripristinata: sincronizzazione attiva.");
      if (activeScreenRef.current === "exam-space" || activeScreenRef.current === "self-assessment") {
        void syncLiveProgressRef.current?.(
          activeScreenRef.current === "self-assessment" ? "self_evaluating" : "in_progress"
        );
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Original join time & monotonic infraction floors per session: heartbeats must
  // preserve existing joinedAt and never regress tabSwitches/pasteAttempts after a reload,
  // otherwise Firestore security rules reject updates with permission-denied.
  const joinedAtBySessionRef = useRef<Record<string, string>>({});
  const infractionFloorBySessionRef = useRef<
    Record<string, { tabSwitches: number; pasteAttempts: number; splitScreenAttempts: number }>
  >({});

  const hydrateCloudLiveTelemetry = useCallback(
    (targetPin: string, cloudData: any) => {
      if (!cloudData || !targetPin || !user?.email) return;
      const cleanPin = targetPin.trim().toUpperCase();
      const joinedKey = `${cleanPin}|${user.email}`;
      const liveDocId = getLiveStudentDocId(user.email, cleanPin);

      const cloudJoinedAt = typeof cloudData.joinedAt === "string" ? cloudData.joinedAt.trim() : "";
      if (cloudJoinedAt) {
        joinedAtBySessionRef.current[joinedKey] = cloudJoinedAt;
        setExamStartedAtIso((prev) => prev || cloudJoinedAt);
        try {
          sessionStorage.setItem(`exam_joined_${cleanPin}_${liveDocId}`, cloudJoinedAt);
        } catch {}
      }

      const cloudTabs = Number.isFinite(Number(cloudData.tabSwitches)) ? Math.max(0, Math.floor(Number(cloudData.tabSwitches))) : 0;
      const cloudPastes = Number.isFinite(Number(cloudData.pasteAttempts)) ? Math.max(0, Math.floor(Number(cloudData.pasteAttempts))) : 0;
      const cloudSplits = Number.isFinite(Number(cloudData.splitScreenAttempts))
        ? Math.max(0, Math.floor(Number(cloudData.splitScreenAttempts)))
        : 0;
      const prevFloor = infractionFloorBySessionRef.current[joinedKey] || {
        tabSwitches: 0,
        pasteAttempts: 0,
        splitScreenAttempts: 0,
      };
      const nextFloor = {
        tabSwitches: Math.max(prevFloor.tabSwitches, cloudTabs),
        pasteAttempts: Math.max(prevFloor.pasteAttempts, cloudPastes),
        splitScreenAttempts: Math.max(prevFloor.splitScreenAttempts, cloudSplits),
      };
      infractionFloorBySessionRef.current[joinedKey] = nextFloor;

      if (nextFloor.tabSwitches > 0 || nextFloor.pasteAttempts > 0 || nextFloor.splitScreenAttempts > 0) {
        setBehavior((prev) => {
          const nextTab = Math.max(prev.tabSwitches, nextFloor.tabSwitches);
          const nextPaste = Math.max(prev.pasteAttempts, nextFloor.pasteAttempts);
          const nextSplit = Math.max(prev.splitScreenAttempts, nextFloor.splitScreenAttempts);
          if (
            nextTab === prev.tabSwitches &&
            nextPaste === prev.pasteAttempts &&
            nextSplit === prev.splitScreenAttempts
          ) {
            return prev;
          }
          return { ...prev, tabSwitches: nextTab, pasteAttempts: nextPaste, splitScreenAttempts: nextSplit };
        });
      }
    },
    [user?.email]
  );

  const lastRelayedDraftByPinRef = useRef<Record<string, string>>({});
  const autoExpiredSubmittedForRef = useRef<string | null>(null);

  const readStudentSessionToken = useCallback((pinVal?: string): string => {
    return loadScopedStudentSessionToken(pinVal || sessionPin, user?.email, sharedPcActive);
  }, [sessionPin, user?.email, sharedPcActive]);

  const saveStudentSessionToken = useCallback((token: unknown, pinVal?: string) => {
    const cleanToken = typeof token === "string" ? token.trim() : "";
    if (!cleanToken) return;
    saveScopedStudentSessionToken(cleanToken, pinVal || sessionPin, user?.email, sharedPcActive);
  }, [sessionPin, user?.email, sharedPcActive]);

  const clearStudentSessionToken = useCallback((pinVal?: string) => {
    clearScopedStudentSessionToken(pinVal || sessionPin, user?.email, sharedPcActive);
  }, [sessionPin, user?.email, sharedPcActive]);

  const getStudentRelayHeaders = useCallback(async (forceRefresh = false, pinOverride?: string): Promise<Record<string, string>> => {
    const base: Record<string, string> = { "Content-Type": "application/json" };
    const sessionToken = readStudentSessionToken(pinOverride);
    if (sessionToken) {
      base["x-student-session-token"] = sessionToken;
    }
    if (user?.isDirectAccess) return base;
    try {
      const auth = await getAuthHeaders(forceRefresh);
      return { ...base, ...auth };
    } catch {
      return base;
    }
  }, [user?.isDirectAccess, readStudentSessionToken]);

  const sendStudentRelayRequest = useCallback(
    (
      url: string,
      init: Omit<RequestInit, "headers">,
      timeoutMs: number,
      pinOverride?: string,
      options?: { forceRefresh?: boolean; signal?: AbortSignal }
    ): Promise<Response> => {
      const cleanPin = String(pinOverride || "").trim().toUpperCase();
      return fetchWithStudentRelayRetry(url, init, {
        getHeaders: (forceRefresh) => getStudentRelayHeaders(forceRefresh, cleanPin || undefined),
        canRefreshAuth: !user?.isDirectAccess,
        hasSessionToken: () => Boolean(cleanPin && readStudentSessionToken(cleanPin)),
        clearSessionToken: () => {
          if (cleanPin) clearStudentSessionToken(cleanPin);
        },
        forceInitialRefresh: Boolean(options?.forceRefresh),
        timeoutMs,
        externalSignal: options?.signal,
      });
    },
    [getStudentRelayHeaders, user?.isDirectAccess, readStudentSessionToken, clearStudentSessionToken]
  );

  const sessionFlagsContextRef = useRef({
    deferSolutionsSession,
    sessionReleasedClasses,
    sessionAutoRelease,
    expiryTime,
    sessionCreatedAt,
    sessionMaxExtendedExpiry,
    besExtraTimePercent,
  });
  sessionFlagsContextRef.current = {
    deferSolutionsSession,
    sessionReleasedClasses,
    sessionAutoRelease,
    expiryTime,
    sessionCreatedAt,
    sessionMaxExtendedExpiry,
    besExtraTimePercent,
  };

  // Shared collective session expiry updater used by both server heartbeat relay and Firestore onSnapshot.
  const applyCollectiveSessionExpiry = useCallback((rawExpiryIso: string) => {
    const parsedNextMs = rawExpiryIso ? parseExamExpiryMs(rawExpiryIso) : null;
    if (parsedNextMs === null) return;
    const prevBaseMs = lastBaseSessionExpiryMsRef.current;
    if (prevBaseMs > 0 && parsedNextMs > prevBaseMs + 30_000) {
      const deltaMs = parsedNextMs - prevBaseMs;
      lastBaseSessionExpiryMsRef.current = parsedNextMs;
      setExpiryTime((prevExpiry) => {
        const prevMs = (prevExpiry ? parseExamExpiryMs(prevExpiry) : null) ?? prevBaseMs;
        const extendedMs = Math.max(parsedNextMs, prevMs + deltaMs);
        const extendedIso = new Date(extendedMs).toISOString();
        if (besExpiryIsoRef.current) {
          const oldBesMs = parseExamExpiryMs(besExpiryIsoRef.current);
          if (oldBesMs !== null) {
            besExpiryIsoRef.current = new Date(oldBesMs + deltaMs).toISOString();
          }
        }
        if (activeScreenRef.current === "exam-space") {
          const endStr = formatItalianDateTime(extendedMs, "time", "");
          setInfractionToastMsg(`⏱️ Il docente ha prorogato la scadenza della prova alle ${endStr}.`);
        }
        return extendedIso;
      });
    } else {
      if (prevBaseMs === 0 || parsedNextMs > prevBaseMs) {
        lastBaseSessionExpiryMsRef.current = parsedNextMs;
      }
      setExpiryTime((prevExpiry) => {
        const prevMs = (prevExpiry ? parseExamExpiryMs(prevExpiry) : null) ?? 0;
        return parsedNextMs > prevMs ? rawExpiryIso : prevExpiry;
      });
    }
  }, []);

  // Shared deferred-solutions release/re-lock state updater used by both heartbeat relay and Firestore onSnapshot.
  const applyDeferredSolutionsUnlockState = useCallback((readyForStudent: boolean, isDeferred: boolean) => {
    setRemoteSolutionsReady(readyForStudent);
    if (!readyForStudent && isDeferred) {
      setSolutionsReleased(false);
      setUnlockSolutionsError("");
      setExamData((prevExam: any) => {
        if (!prevExam || typeof prevExam !== "object") return prevExam;
        return stripExamAnswers(prevExam).sanitizedExam;
      });
      setEvaluation((prevEval) => {
        if (!prevEval) return prevEval;
        const { gradeBreakdown: _omitGb, ...restEval } = prevEval as any;
        return {
          ...restEval,
          deferredSolutionsLocked: true,
          ...(prevEval.mainErrors && !String(prevEval.mainErrors).toLowerCase().includes("nascost")
            ? { mainErrors: "Soluzioni e dettagli degli errori nascosti fino al rilascio da parte del docente." }
            : {}),
        };
      });
    }
  }, []);

  const latestAnswersRef = useRef(answers);
  latestAnswersRef.current = answers;

  // Live progress synchronization to Firestore + same-origin server relay for Teacher Dashboard
  const syncLiveProgress = useCallback(async (
    status: "waiting" | "in_progress" | "self_evaluating" | "submitted" = "in_progress",
    override?: {
      pin?: string;
      runId?: string;
      examType?: "quiz" | "workbook";
      examData?: any;
      answers?: Answers;
    }
  ) => {
    const targetPin = (override?.pin || sessionPin || "").trim().toUpperCase();
    if (!targetPin || !user?.email) return;
    const activeType = override?.examType || examType;
    const activeData = override?.examData || examData;
    const activeAns = override?.answers || latestAnswersRef.current;
    const activeRunId = override?.runId ?? sessionRunId;
    const liveDocId = getLiveStudentDocId(user.email, targetPin);
    const docRef = dbFirestore ? doc(dbFirestore, "active_sessions", targetPin, "live_students", liveDocId) : null;
    const joinedKey = `${targetPin}|${user.email}`;

    const buildPayload = (reconciled?: {
      joinedAt?: string;
      tabSwitches?: number;
      pasteAttempts?: number;
      assignedFila?: "A" | "B";
    }) => {
      let answeredCount = 0;
      let totalQuestions = 1;
      let mcDoneCount = 0;
      let openDoneCount = 0;

      if (activeType === "quiz") {
        const mcList = collectExamMultipleChoice(activeData);
        const oeList = collectQuizOpenEnded(activeData);
        const rqList = Array.isArray(activeData?.reflectionQuestions) ? activeData.reflectionQuestions : [];
        const mcIds = new Set(mcList.map((q: any) => q?.id).filter(Boolean));
        const oeIds = new Set(oeList.map((q: any) => q?.id).filter(Boolean));
        const mcDone = mcIds.size > 0
          ? mcList.filter((q: any) => hasMcAnswer(activeAns.mc?.[q.id])).length
          : Object.values(activeAns.mc || {}).filter(hasMcAnswer).length;
        const oeDone = oeIds.size > 0
          ? oeList.filter((q: any) => String(activeAns.oe?.[q.id] ?? "").trim().length > 0).length
          : Object.keys(activeAns.oe || {}).filter((k) => String(activeAns.oe?.[k] ?? "").trim().length > 0).length;
        const rqDone = rqList.filter((q: any) => String(activeAns.oe?.[q.id] ?? activeAns.wbRq?.[q.id] ?? "").trim().length > 0).length;
        mcDoneCount = Math.min(500, Math.max(0, mcDone));
        openDoneCount = Math.min(500, Math.max(0, oeDone + rqDone));
        totalQuestions = Math.min(500, Math.max(1, mcList.length + oeList.length + rqList.length));
        answeredCount = Math.min(totalQuestions, mcDoneCount + openDoneCount);
      } else {
        const fibList = collectWorkbookFillInTheBlank(activeData);
        const rqList = collectWorkbookReflections(activeData);
        const mcList = collectExamMultipleChoice(activeData);
        const fibDone = fibList.length > 0
          ? fibList.filter((f: any) => String(activeAns.wbFib?.[f.id] ?? "").trim().length > 0).length
          : Object.keys(activeAns.wbFib || {}).filter((k) => String(activeAns.wbFib?.[k] ?? "").trim().length > 0).length;
        const rqDone = rqList.length > 0
          ? rqList.filter((r: any) => String(activeAns.wbRq?.[r.id] ?? activeAns.oe?.[r.id] ?? "").trim().length > 0).length
          : Object.keys(activeAns.wbRq || {}).filter((k) => String(activeAns.wbRq?.[k] ?? "").trim().length > 0).length;
        const mcDone = mcList.length > 0
          ? mcList.filter((q: any) => hasMcAnswer(activeAns.mc?.[q.id])).length
          : Object.values(activeAns.mc || {}).filter(hasMcAnswer).length;
        mcDoneCount = Math.min(500, Math.max(0, mcDone + fibDone));
        openDoneCount = Math.min(500, Math.max(0, rqDone));
        totalQuestions = Math.min(500, Math.max(1, fibList.length + rqList.length + mcList.length));
        answeredCount = Math.min(totalQuestions, mcDoneCount + openDoneCount);
      }

      const progressPercent = Math.min(100, Math.max(0, Math.round((answeredCount / totalQuestions) * 100)));

      // Stable join time: first value wins for the whole session (also across reloads/devices).
      let joinedAt = reconciled?.joinedAt || joinedAtBySessionRef.current[joinedKey];
      if (!joinedAt) {
        try {
          joinedAt = sessionStorage.getItem(`exam_joined_${targetPin}_${liveDocId}`) || "";
        } catch {
          joinedAt = "";
        }
        if (!joinedAt) joinedAt = new Date().toISOString();
      }
      joinedAtBySessionRef.current[joinedKey] = joinedAt;
      try {
        sessionStorage.setItem(`exam_joined_${targetPin}_${liveDocId}`, joinedAt);
      } catch {}

      let draftFields: Record<string, string> = {};
      if (status === "in_progress" || status === "self_evaluating") {
        try {
          const serializedDraft = JSON.stringify(activeAns);
          if (serializedDraft.length <= 180000) {
            draftFields = {
              draftAnswersJson: serializedDraft,
              draftUpdatedAt: new Date().toISOString(),
            };
          }
        } catch {}
      } else if (status === "submitted") {
        draftFields = {
          draftAnswersJson: "",
          draftUpdatedAt: new Date().toISOString(),
        };
      }

      const floor = infractionFloorBySessionRef.current[joinedKey] || {
        tabSwitches: 0,
        pasteAttempts: 0,
        splitScreenAttempts: 0,
      };
      const safeTabSwitches = Math.min(
        10000,
        Math.max(0, Math.floor(behavior.tabSwitches || 0), floor.tabSwitches, reconciled?.tabSwitches || 0)
      );
      const safePasteAttempts = Math.min(
        10000,
        Math.max(0, Math.floor(behavior.pasteAttempts || 0), floor.pasteAttempts, reconciled?.pasteAttempts || 0)
      );
      const safeSplitScreenAttempts = Math.min(
        10000,
        Math.max(0, Math.floor(behavior.splitScreenAttempts || 0), floor.splitScreenAttempts)
      );
      infractionFloorBySessionRef.current[joinedKey] = {
        tabSwitches: safeTabSwitches,
        pasteAttempts: safePasteAttempts,
        splitScreenAttempts: safeSplitScreenAttempts,
      };

      const activeAssignedFila = reconciled?.assignedFila || assignedFilaRef.current || assignedFila;
      const activeBesExpiry = besExpiryIsoRef.current;
      const cleanName = String(user.displayName || "Studente").trim().slice(0, 200) || "Studente";
      const cleanEmail = String(user.email || "").trim().slice(0, 200);
      const cleanClass = String(resolvedStudentClass || "").trim().slice(0, 40);

      return {
        studentName: cleanName,
        studentEmail: cleanEmail,
        ...(cleanClass ? { studentClass: cleanClass } : {}),
        answeredCount,
        totalQuestions,
        mcDoneCount,
        openDoneCount,
        currentProgressPercent: progressPercent,
        tabSwitches: safeTabSwitches,
        pasteAttempts: safePasteAttempts,
        lastHeartbeat: new Date().toISOString(),
        lastHeartbeatServer: serverTimestamp(),
        joinedAt,
        sessionRunId: String(activeRunId || "").slice(0, 128),
        status,
        ...(lockedRef.current
          ? {
              locked: true,
              lockState: "locked",
              lockReason: String(lockReasonRef.current || "").slice(0, 400),
              lockedAt: lockTimestampIsoRef.current || new Date().toISOString(),
              ...(currentLockIdRef.current ? { lockId: currentLockIdRef.current.slice(0, 128) } : {}),
            }
          : {}),
        ...(activeBesExpiry ? { besExpiryIso: String(activeBesExpiry).slice(0, 64) } : {}),
        ...(activeAssignedFila === "A" || activeAssignedFila === "B" ? { assignedFila: activeAssignedFila } : {}),
        ...(lastTeacherNoticeAckAtRef.current ? { teacherNoticeAckAt: lastTeacherNoticeAckAtRef.current } : {}),
        ...(lastClassNoticeAckAtRef.current ? { classNoticeAckAt: lastClassNoticeAckAtRef.current } : {}),
        ...draftFields,
      };
    };

    const initialPayload = buildPayload();

    // Dual-channel same-origin HTTPS relay: guarantees student presence appears in ClassroomLiveMonitor
    // even if school Wi-Fi proxies or mobile browsers block/stall Firestore WebChannel writes.
    const relayPromise = (async () => {
      try {
        const draftJsonToRelay =
          typeof (initialPayload as any).draftAnswersJson === "string" &&
          (initialPayload as any).draftAnswersJson !== lastRelayedDraftByPinRef.current[targetPin]
            ? (initialPayload as any).draftAnswersJson
            : undefined;
        const relayPayload = JSON.stringify({
          pin: targetPin,
          studentId: liveDocId,
          studentName: initialPayload.studentName,
          studentEmail: initialPayload.studentEmail,
          studentClass: (initialPayload as any).studentClass,
          answeredCount: initialPayload.answeredCount,
          totalQuestions: initialPayload.totalQuestions,
          mcDoneCount: initialPayload.mcDoneCount,
          openDoneCount: initialPayload.openDoneCount,
          currentProgressPercent: initialPayload.currentProgressPercent,
          tabSwitches: initialPayload.tabSwitches,
          pasteAttempts: initialPayload.pasteAttempts,
          splitScreenAttempts: infractionFloorBySessionRef.current[joinedKey]?.splitScreenAttempts || 0,
          joinedAt: initialPayload.joinedAt,
          sessionRunId: initialPayload.sessionRunId,
          status: initialPayload.status,
          ...(draftJsonToRelay !== undefined
            ? {
                draftAnswersJson: draftJsonToRelay,
                draftUpdatedAt: (initialPayload as any).draftUpdatedAt || new Date().toISOString(),
              }
            : {}),
          ...(lockedRef.current
            ? {
                locked: true,
                lockReason: String(lockReasonRef.current || "").slice(0, 400),
                lockId: currentLockIdRef.current || undefined,
                lockedAt: lockTimestampIsoRef.current || undefined,
              }
            : {}),
          besExpiryIso: (initialPayload as any).besExpiryIso,
          assignedFila: (initialPayload as any).assignedFila,
          ...(lastTeacherNoticeAckAtRef.current ? { teacherNoticeAckAt: lastTeacherNoticeAckAtRef.current } : {}),
          ...(lastClassNoticeAckAtRef.current ? { classNoticeAckAt: lastClassNoticeAckAtRef.current } : {}),
          enforceSessionToken: true,
        });
        const resp = await sendStudentRelayRequest(
          "/api/live/heartbeat",
          {
            method: "POST",
            body: relayPayload,
          },
          10_000,
          targetPin
        );
        if (!resp.ok) {
          console.warn("Live heartbeat relay rifiutato:", resp.status);
          return;
        }
        if (draftJsonToRelay !== undefined) {
          lastRelayedDraftByPinRef.current[targetPin] = draftJsonToRelay;
        }
        let relayData = await resp.json().catch(() => null);
        const srvMs = Number(relayData?.serverTimeMs);
        if (Number.isFinite(srvMs) && srvMs > 1_700_000_000_000) {
          serverClockOffsetMsRef.current = srvMs - Date.now();
        }
        if (relayData?.studentSessionToken) {
          saveStudentSessionToken(relayData.studentSessionToken, targetPin);
        }
        if (relayData?.firestoreAuthExpired && !user?.isDirectAccess) {
          const retryResp = await sendStudentRelayRequest(
            "/api/live/heartbeat",
            {
              method: "POST",
              body: relayPayload,
            },
            10_000,
            targetPin,
            { forceRefresh: true }
          );
          if (retryResp.ok) {
            relayData = (await retryResp.json().catch(() => null)) || relayData;
          }
        }
        if (!relayData) return;

        // Re-hydrate server-authoritative monotonic anti-cheat counters so a page reload
        // can never zero out tabSwitches, pasteAttempts, or splitScreenAttempts before submission.
        if (
          typeof relayData.tabSwitches === "number" ||
          typeof relayData.pasteAttempts === "number" ||
          typeof relayData.splitScreenAttempts === "number"
        ) {
          hydrateCloudLiveTelemetry(targetPin, relayData);
        }

        // Enforce server-authoritative lock if the student cleared local storage or switched tabs
        if (relayData.locked === true) {
          if (!lockedRef.current && activeScreenRef.current !== "results") {
            applyExamLockRef.current(
              String(relayData.lockReason || "Prova bloccata dal docente o dal sistema di integrità"),
              typeof relayData.lockId === "string" && relayData.lockId ? relayData.lockId : undefined,
              typeof relayData.lockedAt === "string" && relayData.lockedAt ? relayData.lockedAt : undefined
            );
          }
        } else if (lockedRef.current) {
          // Only lift the lock on an explicit teacher unlock matching this lock
          const rUnlockId = typeof relayData.remoteUnlockId === "string" ? relayData.remoteUnlockId.trim() : "";
          if (
            rUnlockId &&
            isValidRemoteUnlockForCurrentLock(
              relayData,
              lockAppliedAtRef.current,
              currentLockIdRef.current,
              remoteUnlockSeenRef.current
            )
          ) {
            remoteUnlockSeenRef.current = rUnlockId;
            releaseExamLockRef.current("remote");
          }
        }
        const rNoticeAt = typeof relayData.teacherNoticeAt === "string" ? relayData.teacherNoticeAt : "";
        const rNoticeText = typeof relayData.teacherNotice === "string" ? relayData.teacherNotice.trim() : "";
        if (rNoticeAt && rNoticeText && rNoticeAt !== lastTeacherNoticeAtRef.current) {
          lastTeacherNoticeAtRef.current = rNoticeAt;
          if (dismissedTeacherNoticeAtRef.current !== rNoticeAt) {
            setTeacherNoticeBanner({ text: rNoticeText, at: rNoticeAt });
            setInfractionToastMsg(`📩 Avviso del docente: ${rNoticeText}`);
          }
        }
        if (typeof relayData.classNotice === "string") {
          const rClassText = relayData.classNotice.trim();
          const rClassAt = typeof relayData.classNoticeAt === "string" ? relayData.classNoticeAt : "";
          const rClassTarget = normalizeClassLabel(relayData.classNoticeTargetClass);
          const rClassClearedAt = typeof relayData.classNoticeClearedAt === "string" ? relayData.classNoticeClearedAt : "";
          if (rClassText && rClassAt) {
            setLatestActiveSessionBroadcast((prev) => {
              const prevMs = prev?.at ? Date.parse(prev.at) : 0;
              const nextMs = Date.parse(rClassAt);
              if (Number.isFinite(prevMs) && Number.isFinite(nextMs) && prevMs > nextMs) return prev;
              if (
                prev &&
                prev.at === rClassAt &&
                prev.text === rClassText &&
                (prev.targetClass || "") === rClassTarget
              ) {
                return prev;
              }
              return { text: rClassText, at: rClassAt, targetClass: rClassTarget || undefined };
            });
          } else if (rClassText === "" && rClassClearedAt) {
            setLatestActiveSessionBroadcast((prev) => {
              if (!prev) return null;
              const prevMs = Date.parse(prev.at);
              const clearMs = Date.parse(rClassClearedAt);
              if (Number.isFinite(prevMs) && Number.isFinite(clearMs) && prevMs > clearMs) return prev;
              return null;
            });
          }
        }
        const rExtIso = typeof relayData.extendedExpiryIso === "string" ? relayData.extendedExpiryIso : "";
        if (rExtIso && !isNaN(new Date(rExtIso).getTime()) && rExtIso !== lastExtendedExpiryIsoRef.current) {
          lastExtendedExpiryIsoRef.current = rExtIso;
          setExpiryTime((prevExpiry) => {
            const prevMs = prevExpiry ? new Date(prevExpiry).getTime() : 0;
            const nextMs = new Date(rExtIso).getTime();
            return nextMs > prevMs ? rExtIso : prevExpiry;
          });
        }
        const rSessionExpIso = typeof relayData.sessionExpiryIso === "string" ? relayData.sessionExpiryIso : "";
        if (rSessionExpIso) {
          applyCollectiveSessionExpiry(rSessionExpIso);
        }
        const rMaxExtIso = typeof relayData.maxExtendedExpiryIso === "string" ? relayData.maxExtendedExpiryIso.trim() : "";
        let effectiveRelayMaxExt = sessionFlagsContextRef.current.sessionMaxExtendedExpiry;
        if (rMaxExtIso && parseExamExpiryMs(rMaxExtIso) !== null) {
          const nextMaxMs = parseExamExpiryMs(rMaxExtIso)!;
          const prevMaxMs = effectiveRelayMaxExt ? parseExamExpiryMs(effectiveRelayMaxExt) : null;
          if (prevMaxMs === null || nextMaxMs > prevMaxMs) {
            effectiveRelayMaxExt = rMaxExtIso;
            setSessionMaxExtendedExpiry(rMaxExtIso);
          }
        }
        if (relayData.sessionFlags && typeof relayData.sessionFlags === "object") {
          const rFlags = relayData.sessionFlags as Record<string, any>;
          if (typeof rFlags.allowQuestionReadAloud === "boolean") {
            setAllowQuestionReadAloudSession(rFlags.allowQuestionReadAloud);
          }
          if (typeof rFlags.allowRecoveryPlan === "boolean") {
            setAllowRecoveryPlanSession(rFlags.allowRecoveryPlan);
          }
          if (typeof rFlags.disableAiOpenGrading === "boolean") {
            setDisableAiOpenGradingSession(rFlags.disableAiOpenGrading);
          }
          if (typeof rFlags.enforceMinSubmitTime === "boolean") {
            enforceMinSubmitTimeSessionRef.current = rFlags.enforceMinSubmitTime;
            setEnforceMinSubmitTimeSession(rFlags.enforceMinSubmitTime);
          }
          const ctx = sessionFlagsContextRef.current;
          let nextAutoRelease = ctx.sessionAutoRelease;
          if (typeof rFlags.autoReleaseSolutions === "boolean") {
            nextAutoRelease = rFlags.autoReleaseSolutions;
            setSessionAutoRelease(nextAutoRelease);
          }
          let nextReleasedClasses = ctx.sessionReleasedClasses;
          if (Array.isArray(rFlags.releasedClasses)) {
            nextReleasedClasses = parseAllowedClassList(rFlags.releasedClasses.join(","));
            setSessionReleasedClasses((prev) =>
              prev.length === nextReleasedClasses.length && prev.every((v, i) => v === nextReleasedClasses[i])
                ? prev
                : nextReleasedClasses
            );
          }
          if (
            typeof rFlags.solutionsReleased === "boolean" ||
            Array.isArray(rFlags.releasedClasses) ||
            typeof rFlags.autoReleaseSolutions === "boolean"
          ) {
            const hasBaseExpiry = lastBaseSessionExpiryMsRef.current > 0;
            const baseExpiryIso = hasBaseExpiry
              ? new Date(lastBaseSessionExpiryMsRef.current).toISOString()
              : rSessionExpIso || ctx.expiryTime;
            const readyForStudent = isDeferredUnlockedForStudent({
              deferSolutions: ctx.deferSolutionsSession,
              solutionsReleased: typeof rFlags.solutionsReleased === "boolean" ? rFlags.solutionsReleased : false,
              releasedClasses: nextReleasedClasses,
              autoReleaseSolutions: nextAutoRelease,
              expiry: baseExpiryIso,
              createdAt: ctx.sessionCreatedAt,
              maxExtendedExpiry: effectiveRelayMaxExt,
              studentClass: resolvedStudentClassRef.current,
              besExtraTimePercent: hasBaseExpiry ? ctx.besExtraTimePercent : 0,
              nowMs: Date.now() + serverClockOffsetMsRef.current,
            });
            applyDeferredSolutionsUnlockState(readyForStudent, ctx.deferSolutionsSession);
          }
        }
        return Boolean(relayData.firestoreSynced);
      } catch {
        // Non-blocking fallback
        return false;
      }
    })();

    const relayMirroredToFirestore = await relayPromise;
    if (docRef && !relayMirroredToFirestore && !isFirestoreLiveQuotaCoolingDown()) {
      try {
        await setDoc(docRef, initialPayload, { merge: true });
      } catch (err: any) {
        if (isFirestoreQuotaExceededError(err)) {
          markFirestoreLiveQuotaExceeded();
          return;
        }
        // Self-heal once on permission-denied (e.g. student switched tab/device and local
        // joinedAt or tabSwitches fell behind the existing cloud document).
        if (err?.code === "permission-denied") {
          try {
            const existingSnap = await getDoc(docRef);
            if (existingSnap.exists()) {
              const ex = existingSnap.data() as any;
              hydrateCloudLiveTelemetry(targetPin, ex);
              const reconciledFila =
                ex?.assignedFila === "A" || ex?.assignedFila === "B" ? ex.assignedFila : undefined;
              if (reconciledFila) {
                assignedFilaRef.current = reconciledFila;
              }
              await setDoc(
                docRef,
                buildPayload({
                  joinedAt: typeof ex?.joinedAt === "string" && ex.joinedAt.trim() ? ex.joinedAt.trim() : undefined,
                  tabSwitches: Number.isFinite(Number(ex?.tabSwitches)) ? Math.floor(Number(ex.tabSwitches)) : 0,
                  pasteAttempts: Number.isFinite(Number(ex?.pasteAttempts)) ? Math.floor(Number(ex.pasteAttempts)) : 0,
                  assignedFila: reconciledFila,
                }),
                { merge: true }
              );
              return;
            }
          } catch (retryErr) {
            if (isFirestoreQuotaExceededError(retryErr)) {
              markFirestoreLiveQuotaExceeded();
              return;
            }
            console.warn("Live progress sync reconciliation failed:", retryErr);
          }
        }
        console.warn("Live progress sync skipped:", err);
      }
    }
  }, [dbFirestore, sessionPin, sessionRunId, user?.email, user?.displayName, resolvedStudentClass, examType, examData, behavior.tabSwitches, behavior.pasteAttempts, behavior.splitScreenAttempts, assignedFila, hydrateCloudLiveTelemetry, sendStudentRelayRequest, applyCollectiveSessionExpiry, applyDeferredSolutionsUnlockState]);

  // Keeps the latest progress data available to the periodic heartbeat without
  // restarting the interval on every keystroke.
  const syncLiveProgressRef = useRef(syncLiveProgress);
  useEffect(() => {
    syncLiveProgressRef.current = syncLiveProgress;
  }, [syncLiveProgress]);

  // Register and keep presence alive while waiting on the pre-exam screen,
  // so students reading instructions for >90s never vanish from ClassroomLiveMonitor.
  useEffect(() => {
    if (!sessionPin || !examData || isExamActive || !user?.email) return;
    if (activeScreen === "results" || activeScreen === "enter-pin") return;
    void syncLiveProgressRef.current("waiting");
    const waitingInterval = setInterval(() => {
      void syncLiveProgressRef.current("waiting");
    }, 45_000);
    return () => clearInterval(waitingInterval);
  }, [sessionPin, examData, isExamActive, user?.email, activeScreen]);

  // Heartbeat syncing during active exam (5s while locked so teacher unlock arrives quickly over relay too;
  // 30s normally — well inside the 90s offline threshold while minimizing Firestore read/write quota usage).
  // When locked, also re-sync immediately on focus/visibility/online transitions so mobile browsers that pause
  // background timers pick up a teacher unlock the instant the student wakes the screen.
  useEffect(() => {
    if (!isExamActive || !sessionPin || !user?.email) return;
    void syncLiveProgressRef.current("in_progress");
    const interval = setInterval(() => {
      void syncLiveProgressRef.current("in_progress");
    }, examLocked ? 5_000 : 30_000);
    if (!examLocked) {
      return () => clearInterval(interval);
    }
    const triggerImmediateUnlockSync = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      void syncLiveProgressRef.current("in_progress");
    };
    window.addEventListener("focus", triggerImmediateUnlockSync);
    window.addEventListener("online", triggerImmediateUnlockSync);
    document.addEventListener("visibilitychange", triggerImmediateUnlockSync);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", triggerImmediateUnlockSync);
      window.removeEventListener("online", triggerImmediateUnlockSync);
      document.removeEventListener("visibilitychange", triggerImmediateUnlockSync);
    };
  }, [isExamActive, sessionPin, user?.email, examLocked]);

  // Fast infraction relay push: notify ClassroomLiveMonitor within ~1.5s when a new
  // tab switch, blocked paste, or split-screen/fullscreen exit happens (instead of waiting up to 30s).
  const lastPushedInfractionSigRef = useRef<string>("");
  useEffect(() => {
    if (!isExamActive || !sessionPin || !user?.email) return;
    const totalInf =
      (behavior.tabSwitches || 0) +
      (behavior.pasteAttempts || 0) +
      (behavior.splitScreenAttempts || 0);
    const sig = `${sessionPin}|${behavior.tabSwitches || 0}|${behavior.pasteAttempts || 0}|${behavior.splitScreenAttempts || 0}`;
    if (totalInf === 0) {
      lastPushedInfractionSigRef.current = sig;
      return;
    }
    if (sig === lastPushedInfractionSigRef.current) return;
    const timer = setTimeout(() => {
      lastPushedInfractionSigRef.current = sig;
      void syncLiveProgressRef.current("in_progress");
    }, 1_500);
    return () => clearTimeout(timer);
  }, [
    isExamActive,
    sessionPin,
    user?.email,
    behavior.tabSwitches,
    behavior.pasteAttempts,
    behavior.splitScreenAttempts,
  ]);

  // Debounced cloud draft sync while the student writes/selects answers during the exam.
  // Uses an 18s debounce + lightweight fingerprint to avoid redundant HTTP/JSON work during continuous typing
  // (the 30s periodic heartbeat already handles routine presence and backup).
  const lastDraftAutosaveSigRef = useRef<string>("");
  useEffect(() => {
    if (!isExamActive || !sessionPin || !user?.email) return;
    if (activeScreen !== "exam-space" && activeScreen !== "self-assessment") return;
    const mcEntries = Object.entries(answers.mc || {});
    const oeVals = Object.values(answers.oe || {});
    const fibVals = Object.values(answers.wbFib || {});
    const rqVals = Object.values(answers.wbRq || {});
    const hasAnyAnswer =
      mcEntries.length > 0 ||
      oeVals.some((v) => String(v || "").trim().length > 0) ||
      fibVals.some((v) => String(v || "").trim().length > 0) ||
      rqVals.some((v) => String(v || "").trim().length > 0);
    if (!hasAnyAnswer) return;
    const textLen =
      oeVals.reduce<number>((acc, v) => acc + String(v || "").length, 0) +
      fibVals.reduce<number>((acc, v) => acc + String(v || "").length, 0) +
      rqVals.reduce<number>((acc, v) => acc + String(v || "").length, 0);
    const sig = `${activeScreen}|mc:${mcEntries.map(([k, v]) => `${k}=${v}`).join(",")}|len:${textLen}`;
    if (sig === lastDraftAutosaveSigRef.current) return;
    const syncStatus = activeScreen === "self-assessment" ? "self_evaluating" : "in_progress";
    const timer = setTimeout(() => {
      lastDraftAutosaveSigRef.current = sig;
      syncLiveProgressRef.current(syncStatus);
    }, 18_000);
    return () => clearTimeout(timer);
  }, [answers, isExamActive, sessionPin, user?.email, activeScreen]);

  // Ref for tracking focus/visibility lifecycle
  const wakeLockRef = useRef<any>(null);
  const lastWakeLockAttemptRef = useRef<number>(0);

  const requestScreenWakeLock = useCallback(() => {
    try {
      const nav: any = navigator as any;
      if (!nav || !("wakeLock" in nav)) return;
      if (wakeLockRef.current && !wakeLockRef.current.released) return;
      if (typeof document !== "undefined" && document.hidden) return;
      lastWakeLockAttemptRef.current = Date.now();
      nav.wakeLock
        .request("screen")
        .then((wl: any) => {
          wakeLockRef.current = wl;
          if (wl && typeof wl.addEventListener === "function") {
            wl.addEventListener("release", () => {
              if (wakeLockRef.current === wl) {
                wakeLockRef.current = null;
              }
            });
          }
        })
        .catch(() => {
          /* WakeLock non supportato o risparmio energetico attivo */
        });
    } catch {}
  }, []);
  // Anti-cheat tuning refs (false-positive guards, see triggerInfraction/checkScreen)
  const lastInfractionAtRef = useRef<Record<string, number>>({});
  const lastModalAtRef = useRef<number>(0);
  const [infractionToastMsg, setInfractionToastMsg] = useState<string | null>(null);
  const splitHitsRef = useRef(0);
  const lastOrientationRef = useRef(0);
  const fullscreenExitTimeRef = useRef<number | null>(null);
  const fullscreenLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTimeRef = useRef<number | null>(null);

  // Anti-cheat strictness chosen by the teacher at session activation
  const [severityPreset, setSeverityPreset] = useState<SeverityPreset>("normale");
  const sev = SEVERITY_PRESETS[severityPreset];
  const sevRef = useRef(sev);
  sevRef.current = sev;

  const closeFullscreenExit = useCallback(() => {
    if (fullscreenLockTimerRef.current) {
      clearTimeout(fullscreenLockTimerRef.current);
      fullscreenLockTimerRef.current = null;
    }
    if (fullscreenExitTimeRef.current) {
      const duration = Math.max(1, Math.round((Date.now() - fullscreenExitTimeRef.current) / 1000));
      const maxFsSec = sevRef.current.avvisoMaxSec;
      fullscreenExitTimeRef.current = null;
      setBehavior(prev => {
        const logs = [...prev.infractionsLog];
        for (let i = logs.length - 1; i >= 0; i--) {
          if (logs[i].type === "uscita_schermo_intero" && logs[i].durationSeconds === undefined) {
            logs[i] = {
              ...logs[i],
              durationSeconds: duration,
              details: `Uscita dalla modalità a schermo intero (${duration}s fuori schermo intero/pagina)`,
            };
            break;
          }
        }
        return {
          ...prev,
          infractionsLog: logs,
        };
      });

      // Se l'uscita raggiunge la soglia del preset su PC desktop, la prova si blocca e serve lo sblocco del docente
      if (duration >= maxFsSec && !isMobileTouchDevice() && !lockedRef.current) {
        applyExamLockRef.current(`Uscita da schermo intero superiore a ${maxFsSec}s (${duration}s)`);
      }
    }
  }, []);
  // First warning of the session gets a didactic (non-punitive) preamble
  const firstInfractionShownRef = useRef(false);

  // Non-blocking repeat warnings auto-dismiss
  useEffect(() => {
    if (!infractionToastMsg) return;
    const t = setTimeout(() => setInfractionToastMsg(null), 4000);
    return () => clearTimeout(t);
  }, [infractionToastMsg]);

  // ---- Hard exam lock (released only by an explicit teacher unlock) --------
  const persistExamLock = (
    locked: boolean,
    reason?: string,
    overridePin?: string,
    lockId?: string,
    timestampIso?: string
  ) => {
    const pinToUse = (overridePin || sessionPin || pin || "").trim().toUpperCase();
    if (locked) {
      saveScopedExamLock(
        user?.email,
        pinToUse,
        true,
        reason || "",
        undefined,
        undefined,
        sharedPcActive,
        lockId,
        timestampIso
      );
    } else {
      clearScopedExamLock(user?.email, pinToUse, undefined, undefined, sharedPcActive);
    }
  };

  const syncLockState = async (
    locked: boolean,
    reason: string,
    overridePin?: string,
    lockId?: string,
    lockedAtIso?: string
  ) => {
    const pinToUse = (overridePin || sessionPin || pin || "").trim().toUpperCase();
    if (!pinToUse || !user?.email) return;
    const liveDocId = getLiveStudentDocId(user.email, pinToUse);
    const nowIso = lockedAtIso || new Date().toISOString();
    const cleanName = String(user.displayName || "Studente").trim().slice(0, 200) || "Studente";
    const cleanEmail = String(user.email || "").trim().slice(0, 200);
    const cleanReason = locked ? String(reason || "").slice(0, 400) : "";

    const effectiveLockId = locked ? (lockId || currentLockIdRef.current || "").slice(0, 128) : "";
    const lockBody = JSON.stringify({
      pin: pinToUse,
      studentId: liveDocId,
      studentName: cleanName,
      studentEmail: cleanEmail,
      locked,
      lockReason: cleanReason,
      lockedAt: locked ? nowIso : "",
      lockId: effectiveLockId || undefined,
    });
    let lockRelaySyncedToFirestore = false;
    try {
      const r = await sendStudentRelayRequest(
        "/api/live/heartbeat",
        {
          method: "POST",
          keepalive: true,
          body: lockBody,
        },
        8_000,
        pinToUse
      );
      if (r.ok) {
        const data = await r.json().catch(() => null);
        const srvMs = Number(data?.serverTimeMs);
        if (Number.isFinite(srvMs) && srvMs > 1_700_000_000_000) {
          serverClockOffsetMsRef.current = srvMs - Date.now();
        }
        if (data?.studentSessionToken) {
          saveStudentSessionToken(data.studentSessionToken, pinToUse);
        }
        if (
          locked &&
          lockedRef.current &&
          isValidRemoteUnlockForCurrentLock(
            data,
            lockAppliedAtRef.current,
            currentLockIdRef.current,
            remoteUnlockSeenRef.current
          )
        ) {
          const rUnlockId = typeof data?.remoteUnlockId === "string" ? data.remoteUnlockId.trim() : "";
          if (rUnlockId) remoteUnlockSeenRef.current = rUnlockId;
          releaseExamLockRef.current("remote");
          return;
        }
        lockRelaySyncedToFirestore = Boolean(data?.firestoreSynced);
      }
    } catch {}

    if (!dbFirestore || lockRelaySyncedToFirestore || isFirestoreLiveQuotaCoolingDown()) return;
    try {
      await setDoc(
        doc(dbFirestore, "active_sessions", pinToUse, "live_students", liveDocId),
        {
          studentName: cleanName,
          studentEmail: cleanEmail,
          locked,
          lockState: locked ? "locked" : "unlocked",
          lockReason: cleanReason,
          lockedAt: locked ? nowIso : "",
          ...(effectiveLockId ? { lockId: effectiveLockId } : {}),
          lastHeartbeat: new Date().toISOString(),
          lastHeartbeatServer: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreLiveQuotaExceeded();
        return;
      }
      console.warn("Stato blocco prova non sincronizzato:", err);
    }
  };

  const applyExamLock = useCallback((reason: string, existingLockId?: string, existingTimestampIso?: string) => {
    if (lockedRef.current) return;
    // Use server-adjusted clock when stamping lockedAt so drifted school PC clocks
    // never reject a real teacher unlock (unlockedAt >= localLockedAtMs - 3000).
    const serverNowMs = Date.now() + serverClockOffsetMsRef.current;
    const tsIso = existingTimestampIso || new Date(serverNowMs).toISOString();
    const parsedMs = Date.parse(tsIso);
    const nextLockId = existingLockId || `lk_${serverNowMs}_${Math.random().toString(36).slice(2, 7)}`;
    lockedRef.current = true;
    lockReasonRef.current = reason;
    currentLockIdRef.current = nextLockId;
    lockTimestampIsoRef.current = tsIso;
    lockAppliedAtRef.current = !isNaN(parsedMs) ? parsedMs : serverNowMs;
    // Blur active element so a locked student cannot keep typing or submit via Enter behind the overlay
    try {
      (document.activeElement as HTMLElement | null)?.blur?.();
    } catch {}
    if (fullscreenLockTimerRef.current) {
      clearTimeout(fullscreenLockTimerRef.current);
      fullscreenLockTimerRef.current = null;
    }
    setIsFullscreenBlocked(false);
    setIsSplitScreenBlocked(false);
    setInfractionModalMsg(null);
    setUnlockCheckFeedback(null);
    setExamLocked(true);
    setLockReason(reason);
    persistExamLock(true, reason, undefined, nextLockId, tsIso);
    void syncLockState(true, reason, undefined, nextLockId, tsIso);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionPin, pin, user?.email]);

  const releaseExamLock = useCallback((via: "remote" | "direct" = "remote", skipCloudUnlock = false) => {
    lockedRef.current = false;
    lockReasonRef.current = "";
    currentLockIdRef.current = "";
    lockTimestampIsoRef.current = "";
    lockAppliedAtRef.current = 0;
    // Clear any in-flight departure timestamp and grant a brief post-unlock grace window so
    // focusing the window or re-entering fullscreen right after teacher unlock never re-locks immediately.
    leaveTimeRef.current = null;
    unlockGraceUntilRef.current = Date.now() + 4_500;
    setExamLocked(false);
    setLockReason("");
    setUnlockCheckFeedback(null);
    setCheckingUnlockStatus(false);
    persistExamLock(false);
    if (!skipCloudUnlock && via !== "remote") {
      void syncLockState(false, "");
    }
    if (fullscreenLockTimerRef.current) {
      clearTimeout(fullscreenLockTimerRef.current);
      fullscreenLockTimerRef.current = null;
    }
    fullscreenExitTimeRef.current = null;
    setIsFullscreenBlocked(false);
    // Back to fullscreen as soon as the block is lifted
    if (!isAppleMobile() && !isMobileTouchDevice()) void requestAppFullScreen();
    setInfractionToastMsg(
      via === "remote"
        ? "🔓 Il docente ha sbloccato la prova dal monitor d'aula."
        : "🔓 Prova sbloccata: puoi riprendere a rispondere."
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionPin, pin, user?.email]);

  // Manual student-triggered unlock verification from the "Prova Bloccata" overlay:
  // queries both the server relay (with forceUnlockProbe) and Firestore so a paused mobile timer
  // or dropped real-time listener can never leave an unlocked student trapped on the lock screen.
  const handleManualUnlockCheck = useCallback(async () => {
    if (checkingUnlockStatus || !lockedRef.current) return;
    const cleanPin = (sessionPin || pin || "").trim().toUpperCase();
    if (!cleanPin || !user?.email) return;
    setCheckingUnlockStatus(true);
    setUnlockCheckFeedback(null);
    let anyChannelReached = false;
    try {
      const liveDocId = getLiveStudentDocId(user.email, cleanPin);
      const relayCheck = (async () => {
        try {
          const resp = await sendStudentRelayRequest(
            "/api/live/heartbeat",
            {
              method: "POST",
              body: JSON.stringify({
                pin: cleanPin,
                studentId: liveDocId,
                studentName: String(user.displayName || "Studente").trim().slice(0, 200) || "Studente",
                studentEmail: String(user.email || "").trim().slice(0, 200),
                locked: true,
                lockReason: String(lockReasonRef.current || "").slice(0, 400),
                lockId: currentLockIdRef.current || undefined,
                lockedAt: lockTimestampIsoRef.current || undefined,
                forceUnlockProbe: true,
              }),
            },
            8_000,
            cleanPin
          );
          if (!resp.ok) return null;
          anyChannelReached = true;
          const data = await resp.json().catch(() => null);
          const srvMs = Number(data?.serverTimeMs);
          if (Number.isFinite(srvMs) && srvMs > 1_700_000_000_000) {
            serverClockOffsetMsRef.current = srvMs - Date.now();
          }
          if (data?.studentSessionToken) {
            saveStudentSessionToken(data.studentSessionToken, cleanPin);
          }
          return data;
        } catch {
          return null;
        }
      })();

      const fsCheck = (async () => {
        if (!dbFirestore || isFirestoreLiveQuotaCoolingDown()) return null;
        try {
          const snap = await getDoc(doc(dbFirestore, "active_sessions", cleanPin, "live_students", liveDocId));
          anyChannelReached = true;
          return snap.exists() ? snap.data() : null;
        } catch (err) {
          if (isFirestoreQuotaExceededError(err)) markFirestoreLiveQuotaExceeded();
          return null;
        }
      })();

      const [relayData, fsData] = await Promise.all([relayCheck, fsCheck]);
      const candidates = [relayData, fsData];
      for (const candidate of candidates) {
        if (
          lockedRef.current &&
          isValidRemoteUnlockForCurrentLock(
            candidate,
            lockAppliedAtRef.current,
            currentLockIdRef.current,
            remoteUnlockSeenRef.current
          )
        ) {
          const rId = typeof candidate?.remoteUnlockId === "string" ? candidate.remoteUnlockId.trim() : "";
          if (rId) remoteUnlockSeenRef.current = rId;
          releaseExamLockRef.current("remote");
          return;
        }
      }
      if (lockedRef.current) {
        setUnlockCheckFeedback(
          anyChannelReached
            ? "Stato verificato: la prova risulta ancora bloccata sul monitor. Chiedi al docente di premere «Sblocca» (o «Forza sblocco»)."
            : "Connessione temporaneamente assente: controlla la rete e riprova tra qualche secondo."
        );
      }
    } finally {
      setCheckingUnlockStatus(false);
    }
  }, [checkingUnlockStatus, sessionPin, pin, user?.email, user?.displayName, sendStudentRelayRequest]);

  // Keep the latest callbacks reachable from effects without re-subscribing.
  const applyExamLockRef = useRef(applyExamLock);
  const releaseExamLockRef = useRef(releaseExamLock);
  useEffect(() => {
    applyExamLockRef.current = applyExamLock;
    releaseExamLockRef.current = releaseExamLock;
  }, [applyExamLock, releaseExamLock]);

  // The lock only protects the active exam: once the prova is officially over and graded (results screen)
  // blocking the student would serve no purpose.
  // CRITICAL: NEVER release on enter-pin, during page reload, or during normal screen transitions!
  useEffect(() => {
    if (!examLocked) return;
    if (activeScreen === "results") {
      releaseExamLockRef.current("direct", true);
    }
  }, [activeScreen, examLocked]);

  // Remote unlock listener ("Zero-Snapshot" while unlocked):
  // Teacher notices, extra time, and routine unlock state are already delivered via /api/live/heartbeat (0 Firestore reads).
  // Attach the Firestore onSnapshot on live_students/{id} ONLY while the student is actively locked, so teacher unlocks
  // arrive in <1s without burning Firestore read units for unlocked students or post-submission screens.
  useEffect(() => {
    if (!dbFirestore || !sessionPin || !user?.email) return;
    if (!examLocked || activeScreen === "results" || activeScreen === "enter-pin") return;
    if (Date.now() < firestoreLiveQuotaCooldownUntilRef.current || isClientFirestoreQuotaCoolingDown()) return;
    const cleanPin = sessionPin.trim().toUpperCase();
    if (!cleanPin) return;
    const liveDocId = getLiveStudentDocId(user.email, cleanPin);
    const studentDocRef = doc(dbFirestore, "active_sessions", cleanPin, "live_students", liveDocId);
    // Track initialization per lock episode so Lock #2, #3, etc. always re-broadcast
    // missing Firestore lock writes and strictly validate teacher unlocks.
    let initializedForThisLock = false;
    const unsubscribe = onSnapshot(
      studentDocRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();

        // Live message from teacher in ClassroomLiveMonitor
        const noticeAt = data?.teacherNoticeAt ? String(data.teacherNoticeAt) : "";
        const noticeText = data?.teacherNotice ? String(data.teacherNotice).trim() : "";
        if (noticeAt && noticeText) {
          recordNoticeInHistory({ kind: "teacher", text: noticeText, at: noticeAt });
          if (noticeAt !== lastTeacherNoticeAtRef.current) {
            lastTeacherNoticeAtRef.current = noticeAt;
            if (dismissedTeacherNoticeAtRef.current !== noticeAt) {
              setTeacherNoticeBanner({ text: noticeText, at: noticeAt });
              setInfractionToastMsg(`📩 Avviso del docente: ${noticeText}`);
            }
          }
        } else if (!noticeText && lastTeacherNoticeAtRef.current !== null) {
          lastTeacherNoticeAtRef.current = null;
          dismissedTeacherNoticeAtRef.current = null;
          setTeacherNoticeBanner(null);
        }

        // Individual extra time granted live by teacher from ClassroomLiveMonitor
        const extIso = data?.extendedExpiryIso ? String(data.extendedExpiryIso) : "";
        if (extIso && !isNaN(new Date(extIso).getTime()) && extIso !== lastExtendedExpiryIsoRef.current) {
          const prevExt = lastExtendedExpiryIsoRef.current;
          lastExtendedExpiryIsoRef.current = extIso;
          setExpiryTime((prevExpiry) => {
            const prevMs = prevExpiry ? new Date(prevExpiry).getTime() : 0;
            const nextMs = new Date(extIso).getTime();
            return nextMs > prevMs ? extIso : prevExpiry;
          });
          if (prevExt !== null || besExpiryIsoRef.current || expiryTime) {
            const endLabel = new Date(extIso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
            setInfractionToastMsg(`⏱️ Il docente ti ha concesso tempo extra: nuova scadenza alle ${endLabel}.`);
          }
        }

        const remoteId = data?.remoteUnlockId;
        const currentId = remoteId ? String(remoteId).trim() : "";
        const isDocLocked = data?.locked === true || data?.lockState === "locked";
        const serverNowMs = Date.now() + serverClockOffsetMsRef.current;

        if (!initializedForThisLock) {
          initializedForThisLock = true;
          const prevSeenUnlockId = remoteUnlockSeenRef.current;
          const freshlyAppliedLocalLock =
            lockAppliedAtRef.current > 0 && Math.abs(serverNowMs - lockAppliedAtRef.current) < 4000;

          if (lockedRef.current) {
            const validUnlockForThisLock = isValidRemoteUnlockForCurrentLock(
              data,
              lockAppliedAtRef.current,
              currentLockIdRef.current,
              prevSeenUnlockId
            );
            const exactLockIdMatch = Boolean(
              currentLockIdRef.current &&
              typeof data?.unlockedLockId === "string" &&
              data.unlockedLockId.trim() === currentLockIdRef.current
            );
            const unlockedAtMs = data?.unlockedAt ? Date.parse(String(data.unlockedAt)) : NaN;
            const strictlyAfterLock =
              !isNaN(unlockedAtMs) && lockAppliedAtRef.current > 0 && unlockedAtMs >= lockAppliedAtRef.current;

            if (validUnlockForThisLock && (!freshlyAppliedLocalLock || exactLockIdMatch || strictlyAfterLock)) {
              remoteUnlockSeenRef.current = currentId;
              releaseExamLockRef.current("remote");
              return;
            }
            // Only record an OLDER/invalid unlock ID as already seen; never poison remoteUnlockSeenRef
            // with a valid fresh teacher unlock that arrived during the initial snapshot window.
            if (currentId && !validUnlockForThisLock) {
              remoteUnlockSeenRef.current = currentId;
            } else if (remoteUnlockSeenRef.current === null && !validUnlockForThisLock) {
              remoteUnlockSeenRef.current = "";
            }
            if (!isDocLocked && !validUnlockForThisLock) {
              // Local lock was not yet written to Firestore (e.g. instant F5 or 2nd lock): re-broadcast it now
              void syncLockState(true, lockReasonRef.current, cleanPin, currentLockIdRef.current, lockTimestampIsoRef.current);
            }
          } else {
            if (remoteUnlockSeenRef.current === null) {
              remoteUnlockSeenRef.current = currentId;
            }
            if (isDocLocked && activeScreenRef.current !== "results") {
              applyExamLockRef.current(
                data?.lockReason || "Prova precedentemente bloccata dal sistema o dal docente",
                typeof data?.lockId === "string" && data.lockId ? data.lockId : undefined,
                typeof data?.lockedAt === "string" && data.lockedAt ? data.lockedAt : undefined
              );
            }
          }
          return;
        }

        if (
          lockedRef.current &&
          isValidRemoteUnlockForCurrentLock(
            data,
            lockAppliedAtRef.current,
            currentLockIdRef.current,
            remoteUnlockSeenRef.current
          )
        ) {
          // Explicit teacher action (new remoteUnlockId matching/newer than current lock) lifts the lock.
          remoteUnlockSeenRef.current = currentId;
          releaseExamLockRef.current("remote");
        } else if (!lockedRef.current && isDocLocked && activeScreenRef.current !== "results") {
          applyExamLockRef.current(
            data?.lockReason || "Prova bloccata dal docente",
            typeof data?.lockId === "string" && data.lockId ? data.lockId : undefined,
            typeof data?.lockedAt === "string" && data.lockedAt ? data.lockedAt : undefined
          );
        }
        // A stale or missing `locked` field must never release the block by itself.
      },
      (err) => {
        if (isFirestoreQuotaExceededError(err)) {
          markFirestoreLiveQuotaExceeded();
          return;
        }
        console.warn("Ascolto sblocco docente non disponibile:", err);
      }
    );
    return () => unsubscribe();
  }, [sessionPin, user?.email, examLocked, activeScreen]);
  const latestPinRef = useRef(sessionPin);
  useEffect(() => {
    latestPinRef.current = sessionPin;
  }, [sessionPin]);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const elapsedRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);

  // Auto-save draft triggers with per-student isolation on shared school PCs
  const getDraftKey = (currPin: string) => {
    const userEmailKey = (user?.email || "anon").toLowerCase().replace(/[^a-z0-9]/g, "_");
    return `draft_${currPin}_${userEmailKey}`;
  };

  const saveDraft = (currPin: string, currAnswers: Answers, runId = sessionRunId) => {
    try {
      saveStudentScopedStorageItem(
        getDraftKey(currPin),
        JSON.stringify({ sessionRunId: runId || "", updatedAt: Date.now(), answers: currAnswers }),
        sharedPcActive
      );
    } catch (e) {
      console.warn("Impossibile salvare la bozza:", e);
    }
  };

  const getLocalDraftUpdatedAt = (currPin: string, expectedRunId?: string): { found: boolean; updatedAt: number } => {
    try {
      const raw =
        loadStudentScopedStorageItem(getDraftKey(currPin), sharedPcActive) ||
        (!sharedPcActive ? loadStudentScopedStorageItem(`draft_${currPin}`, false) : null);
      if (!raw) return { found: false, updatedAt: 0 };
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return { found: false, updatedAt: 0 };
      const draftRunId = typeof parsed.sessionRunId === "string" ? parsed.sessionRunId : "";
      if (draftRunId && expectedRunId && draftRunId !== expectedRunId) {
        return { found: false, updatedAt: 0 };
      }
      const rawAns = parsed.answers && typeof parsed.answers === "object" ? parsed.answers : parsed;
      const hasAny =
        Object.keys(rawAns.mc || {}).length > 0 ||
        Object.values(rawAns.oe || {}).some((v: any) => String(v || "").trim().length > 0) ||
        Object.values(rawAns.wbFib || {}).some((v: any) => String(v || "").trim().length > 0) ||
        Object.values(rawAns.wbRq || {}).some((v: any) => String(v || "").trim().length > 0);
      if (!hasAny) return { found: false, updatedAt: 0 };
      const ts = Number(parsed.updatedAt);
      return { found: true, updatedAt: Number.isFinite(ts) && ts > 0 ? ts : 1 };
    } catch {
      return { found: false, updatedAt: 0 };
    }
  };

  const loadDraft = (currPin: string, expectedRunId?: string): boolean => {
    try {
      // 1. Try student-specific isolated draft
      let draft = loadStudentScopedStorageItem(getDraftKey(currPin), sharedPcActive);
      // 2. Fallback to shared draft only on personal devices (never in Shared-PC lab mode)
      if (!draft && !sharedPcActive) {
        draft = loadStudentScopedStorageItem(`draft_${currPin}`, false);
      }
      if (draft) {
        const parsed = JSON.parse(draft);
        if (!parsed || typeof parsed !== "object") return false;
        const draftRunId = typeof parsed.sessionRunId === "string" ? parsed.sessionRunId : "";
        if (draftRunId && expectedRunId && draftRunId !== expectedRunId) {
          clearDraft(currPin);
          return false;
        }
        const rawAnswers = parsed.answers && typeof parsed.answers === "object" ? parsed.answers : parsed;
        setAnswers({
          mc: rawAnswers.mc && typeof rawAnswers.mc === "object" ? rawAnswers.mc : {},
          oe: rawAnswers.oe && typeof rawAnswers.oe === "object" ? rawAnswers.oe : {},
          wbFib: rawAnswers.wbFib && typeof rawAnswers.wbFib === "object" ? rawAnswers.wbFib : {},
          wbRq: rawAnswers.wbRq && typeof rawAnswers.wbRq === "object" ? rawAnswers.wbRq : {},
        });
        return true;
      }
    } catch (e) {
      console.error("Errore recupero bozza:", e);
    }
    return false;
  };

  const restoreDraftWithCloudFallback = (currPin: string, expectedRunId: string, cloudStudentData: any) => {
    const localLoaded = loadDraft(currPin, expectedRunId);
    const localMeta = localLoaded ? getLocalDraftUpdatedAt(currPin, expectedRunId) : { found: false, updatedAt: 0 };
    if (!cloudStudentData || typeof cloudStudentData.draftAnswersJson !== "string" || !cloudStudentData.draftAnswersJson.trim()) {
      return;
    }
    const cloudRunId = String(cloudStudentData.sessionRunId || "");
    if (cloudRunId && expectedRunId && cloudRunId !== expectedRunId) {
      return;
    }
    const cloudUpdatedAt = cloudStudentData.draftUpdatedAt ? Date.parse(String(cloudStudentData.draftUpdatedAt)) : 0;
    const cloudIsNewer =
      !localMeta.found ||
      (Number.isFinite(cloudUpdatedAt) && cloudUpdatedAt > localMeta.updatedAt);
    if (!cloudIsNewer) return;

    try {
      const parsed = JSON.parse(cloudStudentData.draftAnswersJson);
      if (!parsed || typeof parsed !== "object") return;
      const normalized: Answers = {
        mc: parsed.mc && typeof parsed.mc === "object" ? parsed.mc : {},
        oe: parsed.oe && typeof parsed.oe === "object" ? parsed.oe : {},
        wbFib: parsed.wbFib && typeof parsed.wbFib === "object" ? parsed.wbFib : {},
        wbRq: parsed.wbRq && typeof parsed.wbRq === "object" ? parsed.wbRq : {},
      };
      const cloudHasAnswers =
        Object.keys(normalized.mc).length > 0 ||
        Object.values(normalized.oe).some((v) => String(v || "").trim().length > 0) ||
        Object.values(normalized.wbFib).some((v) => String(v || "").trim().length > 0) ||
        Object.values(normalized.wbRq).some((v) => String(v || "").trim().length > 0);
      if (!cloudHasAnswers) return;

      setAnswers(normalized);
      saveDraft(currPin, normalized, expectedRunId);
      setInfractionToastMsg("☁️ Bozza risposte recuperata automaticamente dal Cloud!");
    } catch (e) {
      console.warn("Errore parsing bozza cloud:", e);
    }
  };

  const clearDraft = (currPin: string) => {
    try {
      removeStudentScopedStorageItem(getDraftKey(currPin), sharedPcActive);
      if (!sharedPcActive) {
        removeStudentScopedStorageItem(`draft_${currPin}`, false);
      }
    } catch {}
  };

  const getMcOrderStorageKey = (currPin: string, runIdVal: string) =>
    `ea_mc_order_${currPin.trim().toUpperCase()}_${runIdVal || "default"}`;

  const applyClientMcRandomization = (
    rawExamContent: any,
    shouldRandomize: boolean,
    currPin: string,
    runIdVal: string
  ) => {
    if (!rawExamContent) return rawExamContent;
    let savedOrder: Record<string, number[]> | null = null;
    try {
      const rawSaved = loadStudentScopedStorageItem(getMcOrderStorageKey(currPin, runIdVal), sharedPcActive);
      if (rawSaved) savedOrder = JSON.parse(rawSaved);
    } catch {}

    const normStudentEmail = String(user?.email || "").trim().toLowerCase();
    const baseSeed = `${normStudentEmail}|${currPin.trim().toUpperCase()}|${runIdVal || "default"}`;
    const nextOrder: Record<string, number[]> = {};
    const processMcList = (list: any[], allowShuffle: boolean, scopeTag: string) => {
      const mappedList = list.map((q: any) => {
        if (!q || !Array.isArray(q.options) || q.options.length < 2) return q;
        const qId = q.id !== undefined && q.id !== null && String(q.id).trim() !== "" ? String(q.id) : "";
        const existingOrder = qId && savedOrder && Array.isArray(savedOrder[qId]) && savedOrder[qId].length === q.options.length
          ? savedOrder[qId]
          : null;

        let chosenOrder: number[];
        if (existingOrder) {
          chosenOrder = existingOrder;
        } else if (allowShuffle) {
          chosenOrder = computeDeterministicMcOrder(`${baseSeed}|mc_opt|${qId || q.question}`, q.options.length);
        } else {
          return q;
        }

        if (qId) {
          nextOrder[qId] = chosenOrder;
        }
        const reorderedOptions = chosenOrder.map((origIdx) => q.options[origIdx]);
        const resolvedOrigCorrect = evaluateMcSelection(q, 0).correctIndex;
        const hasCorrectIdx = resolvedOrigCorrect !== null;
        const newCorrectIndex = hasCorrectIdx
          ? chosenOrder.findIndex((origIdx) => Number(origIdx) === resolvedOrigCorrect)
          : -1;
        const nextQ: any = {
          ...q,
          options: reorderedOptions,
        };
        if (hasCorrectIdx && newCorrectIndex !== -1) {
          nextQ.correctIndex = newCorrectIndex;
          delete nextQ.correctAnswer;
          delete nextQ.answer;
          delete nextQ.solution;
          delete nextQ.correctOption;
        }
        return nextQ;
      });
      return allowShuffle
        ? computeDeterministicItemOrder(mappedList, `${baseSeed}|mc_list|${scopeTag}`)
        : mappedList;
    };

    const result = { ...rawExamContent };
    if (Array.isArray(result.multipleChoice) && (shouldRandomize || savedOrder)) {
      result.multipleChoice = processMcList(result.multipleChoice, shouldRandomize, "root");
    }
    if (Array.isArray(result.sections) && (shouldRandomize || savedOrder)) {
      result.sections = result.sections.map((sec: any, sIdx: number) => {
        if (!sec || !Array.isArray(sec.multipleChoice)) return sec;
        return {
          ...sec,
          multipleChoice: processMcList(sec.multipleChoice, shouldRandomize, `sec_${sIdx}`),
        };
      });
    }

    mcOptionOrderRef.current = nextOrder;
    if (Object.keys(nextOrder).length > 0) {
      try {
        saveStudentScopedStorageItem(getMcOrderStorageKey(currPin, runIdVal), JSON.stringify(nextOrder), sharedPcActive);
      } catch {}
    }
    return result;
  };

  // Automatic recovery of locked exam session across page reloads / app restarts
  const restoreLockedSession = async (savedPin: string) => {
    if (!dbFirestore) return;
    try {
      const sessionDocRef = doc(dbFirestore, "active_sessions", savedPin);
      const sessionSnap = await getDoc(sessionDocRef);
      if (sessionSnap.exists()) {
        let sessionData: any = sessionSnap.data();
        if (sessionData && (sessionData.hasExternalPayload === true || (!sessionData.data && !sessionData.examData && !sessionData.filaBData))) {
          try {
            const payloadSnap = await getDoc(doc(dbFirestore, "active_sessions", savedPin, "payload", "exam"));
            if (payloadSnap.exists()) {
              const p = payloadSnap.data();
              sessionData = {
                ...sessionData,
                ...(p?.data !== undefined ? { data: p.data } : {}),
                ...(p?.filaBData !== undefined ? { filaBData: p.filaBData } : {}),
                ...(p?.encryptedAnswerKey ? { encryptedAnswerKey: p.encryptedAnswerKey } : {}),
                ...(p?.encryptedFilaBAnswerKey ? { encryptedFilaBAnswerKey: p.encryptedFilaBAnswerKey } : {}),
              };
            }
          } catch (payloadErr) {
            console.warn("Ripristino payload esterno sessione non riuscito:", payloadErr);
          }
        }
        const restoredRunId = sessionData.sessionId || sessionData.sessionRunId || "";
        let cloudStudentData: any = null;
        if (user?.email) {
          const liveDocId = getLiveStudentDocId(user.email, savedPin);
          const studentSnap = await getDoc(doc(dbFirestore, "active_sessions", savedPin, "live_students", liveDocId));
          if (studentSnap.exists()) {
            cloudStudentData = studentSnap.data();
            hydrateCloudLiveTelemetry(savedPin, cloudStudentData);
          }
        }

        const hasMixFila = !!(sessionData.mixFilaAB && sessionData.filaBData);
        const studentFila: "A" | "B" | undefined = hasMixFila
          ? (cloudStudentData?.assignedFila === "A" || cloudStudentData?.assignedFila === "B"
              ? cloudStudentData.assignedFila
              : assignDeterministicFila(user?.email, restoredRunId || savedPin))
          : undefined;
        assignedFilaRef.current = studentFila;
        setAssignedFila(studentFila);

        const rawTemplate = studentFila === "B" && sessionData.filaBData
          ? sessionData.filaBData
          : (sessionData.data ?? sessionData.examData);
        const selectedKey = studentFila === "B" && sessionData.encryptedFilaBAnswerKey
          ? sessionData.encryptedFilaBAnswerKey
          : sessionData.encryptedAnswerKey;

        const parsedExam = safeParseJson(rawTemplate);
        let examContent = parsedExam ? normalizeExamStructure(parsedExam) : null;
        if (examContent) {
          examContent = applyClientMcRandomization(examContent, !!sessionData.randomizeQuestions, savedPin, restoredRunId);
          setExamData(examContent);
          setExamType(isWorkbookExamData(examContent) ? "workbook" : "quiz");
        }
        setEncryptedAnswerKey(String(selectedKey || ""));
        const besOpts: BesOptions = sessionData.besOptions || {};
        const extraPct: 0 | 25 | 50 = besOpts.extraTimePercent === 50 ? 50 : besOpts.extraTimePercent === 25 ? 25 : 0;
        setBesExtraTimePercent(extraPct);
        const restoredBesExpiry = cloudStudentData?.besExpiryIso || null;
        const restoredExtExpiry = cloudStudentData?.extendedExpiryIso || null;
        if (restoredExtExpiry) {
          lastExtendedExpiryIsoRef.current = String(restoredExtExpiry);
        }
        const candidateExpiries = [sessionData.expiry, restoredBesExpiry, restoredExtExpiry]
          .filter((v): v is string => typeof v === "string" && !isNaN(new Date(v).getTime()));
        const bestExpiry = candidateExpiries.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] || null;
        besExpiryIsoRef.current = extraPct > 0 ? (restoredBesExpiry || sessionData.expiry || null) : null;
        const rawBaseMs = sessionData.expiry ? new Date(String(sessionData.expiry)).getTime() : NaN;
        if (!isNaN(rawBaseMs)) {
          lastBaseSessionExpiryMsRef.current = rawBaseMs;
          if (initialBaseSessionExpiryMsRef.current === 0) {
            initialBaseSessionExpiryMsRef.current = rawBaseMs;
          }
        }
        setExpiryTime(bestExpiry);
        setSessionCreatedAt(sessionData.createdAt || null);
        setSessionAutoRelease(!!sessionData.autoReleaseSolutions);
        setSessionMaxExtendedExpiry(sessionData.maxExtendedExpiry || null);
        const restoredReleasedClasses = Array.isArray(sessionData.releasedClasses)
          ? parseAllowedClassList(sessionData.releasedClasses.join(","))
          : [];
        setSessionReleasedClasses(restoredReleasedClasses);
        setDeferSolutionsSession(!!sessionData.deferSolutions);
        const restoredEnforceMinSubmit = resolveEnforceMinSubmitTime(sessionData);
        enforceMinSubmitTimeSessionRef.current = restoredEnforceMinSubmit;
        setEnforceMinSubmitTimeSession(restoredEnforceMinSubmit);
        const restoredClsForCheck = normalizeClassLabel(cloudStudentData?.studentClass) || resolvedStudentClassRef.current;
        const restoredUnlocked = isDeferredUnlockedForStudent({
          deferSolutions: sessionData.deferSolutions,
          solutionsReleased: sessionData.solutionsReleased,
          releasedClasses: restoredReleasedClasses,
          autoReleaseSolutions: !!sessionData.autoReleaseSolutions,
          expiry: sessionData.expiry || bestExpiry,
          createdAt: sessionData.createdAt || null,
          maxExtendedExpiry: sessionData.maxExtendedExpiry || null,
          studentClass: restoredClsForCheck,
          besExtraTimePercent: extraPct,
          nowMs: Date.now() + serverClockOffsetMsRef.current,
        });
        setSolutionsReleased(restoredUnlocked);
        setRemoteSolutionsReady(restoredUnlocked);
        setAllowQuestionReadAloudSession(!!sessionData.allowQuestionReadAloud);
        setAllowRecoveryPlanSession(!!sessionData.allowRecoveryPlan);
        setDisableAiOpenGradingSession(!!sessionData.disableAiOpenGrading);
        const restoredNoticeText = typeof sessionData.classNotice === "string" ? sessionData.classNotice.trim() : "";
        const restoredNoticeAt = typeof sessionData.classNoticeAt === "string" ? sessionData.classNoticeAt : "";
        const restoredNoticeTarget = normalizeClassLabel(sessionData.classNoticeTargetClass);
        if (restoredNoticeText && restoredNoticeAt) {
          setLatestActiveSessionBroadcast({
            text: restoredNoticeText,
            at: restoredNoticeAt,
            targetClass: restoredNoticeTarget || undefined,
          });
        }
        setTeacherEmail(sessionData.teacherEmail || "sconosciuto");
        setSeverityPreset(normalizeSeverityPreset(sessionData.severityPreset));
        setSessionRunId(restoredRunId);
        const restoredTargetCls = normalizeClassLabel(sessionData.targetClass);
        const restoredAllowedList = Array.isArray(sessionData.allowedClasses)
          ? parseAllowedClassList(sessionData.allowedClasses.join(","))
          : parseAllowedClassList(restoredTargetCls);
        setSessionTargetClass(restoredTargetCls);
        setSessionAllowedClasses(restoredAllowedList);
        setSessionRestrictClasses(!!sessionData.restrictToAllowedClasses);
        if (!normalizeClassLabel(studentClassInput) && cloudStudentData?.studentClass) {
          const cloudCls = normalizeClassLabel(cloudStudentData.studentClass);
          if (cloudCls) setStudentClassInput(cloudCls);
        }

        restoreDraftWithCloudFallback(savedPin, restoredRunId, cloudStudentData);

        // Verify with BOTH Firestore and the same-origin live relay whether an explicit teacher unlock occurred while reloading
        let relayLockData: any = null;
        if (user?.email) {
          try {
            const liveDocId = getLiveStudentDocId(user.email, savedPin);
            const relayResp = await sendStudentRelayRequest(
              "/api/live/heartbeat",
              {
                method: "POST",
                body: JSON.stringify({
                  pin: savedPin,
                  studentId: liveDocId,
                  studentName: String(user.displayName || "Studente").trim().slice(0, 200) || "Studente",
                  studentEmail: String(user.email || "").trim().slice(0, 200),
                  locked: true,
                  lockReason: lockReasonRef.current || "Prova precedentemente bloccata dal docente o dal sistema",
                  lockId: currentLockIdRef.current || undefined,
                  lockedAt: lockTimestampIsoRef.current || undefined,
                }),
              },
              3500,
              savedPin
            );
            if (relayResp.ok) {
              relayLockData = await relayResp.json().catch(() => null);
              if (relayLockData?.studentSessionToken) {
                saveStudentSessionToken(relayLockData.studentSessionToken, savedPin);
              }
            }
          } catch {}
        }

        if (
          isValidRemoteUnlockForCurrentLock(
            cloudStudentData,
            lockAppliedAtRef.current,
            currentLockIdRef.current,
            remoteUnlockSeenRef.current
          ) ||
          isValidRemoteUnlockForCurrentLock(
            relayLockData,
            lockAppliedAtRef.current,
            currentLockIdRef.current,
            remoteUnlockSeenRef.current
          )
        ) {
          const seenId = String(cloudStudentData?.remoteUnlockId || relayLockData?.remoteUnlockId || "").trim();
          if (seenId) remoteUnlockSeenRef.current = seenId;
          releaseExamLockRef.current("remote");
          return;
        }

        // Still locked: re-broadcast lock state to Firestore if the previous write had not landed before reload
        if (cloudStudentData?.locked !== true && cloudStudentData?.lockState !== "locked") {
          void syncLockState(true, lockReasonRef.current, savedPin, currentLockIdRef.current, lockTimestampIsoRef.current);
        }
      }
    } catch (e) {
      console.warn("Ripristino sessione bloccata:", e);
    }
  };

  // Restore locked session on mount using strictly student-scoped storage
  useEffect(() => {
    const scopedLock = loadScopedExamLock(user?.email, undefined, undefined, undefined, sharedPcActive);
    const savedPin = String(scopedLock?.pin || "").trim().toUpperCase();
    const savedReason = String(scopedLock?.reason || "Prova precedentemente bloccata dal docente o dal sistema");

    if (scopedLock?.locked && savedPin) {
      const savedTsIso = scopedLock.timestamp || new Date().toISOString();
      const parsedTsMs = Date.parse(savedTsIso);
      const savedLockId = scopedLock.lockId || `lk_restored_${!isNaN(parsedTsMs) ? parsedTsMs : Date.now()}`;
      lockedRef.current = true;
      lockReasonRef.current = savedReason;
      currentLockIdRef.current = savedLockId;
      lockTimestampIsoRef.current = savedTsIso;
      lockAppliedAtRef.current = !isNaN(parsedTsMs) ? parsedTsMs : Date.now();
      setExamLocked(true);
      setLockReason(savedReason);
      setSessionPin(savedPin);
      setPin(savedPin);
      setIsExamActive(true);
      setActiveScreen("exam-space");
      void restoreLockedSession(savedPin);
    } else {
      try {
        const rawActive = loadStudentScopedStorageItem("active_student_session", sharedPcActive);
        if (rawActive) {
          const parsed = JSON.parse(rawActive);
          if (parsed?.pin) {
            setPin(String(parsed.pin).trim().toUpperCase());
          }
          if (typeof parsed?.startedAt === "string" && parsed.startedAt.trim()) {
            setExamStartedAtIso((prev) => prev || parsed.startedAt.trim());
          }
        }
      } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Student history loader is provided by useStudentHistory above.

  const persistRecoveryPlanToCloud = async (
    subId: string,
    rawPlanHtml: string,
    meta?: { pin?: string; studentEmail?: string }
  ): Promise<{ saved: boolean; clampedPlan: string }> => {
    const clampedPlan = String(rawPlanHtml || "").slice(0, 39_500);
    if (!subId || !clampedPlan.trim()) return { saved: false, clampedPlan };
    let saved = false;
    if (dbFirestore) {
      try {
        await withPromiseTimeout(
          updateDoc(doc(dbFirestore, "valutazioni", subId), { Piano_Recupero: clampedPlan }),
          10_000,
          "Timeout salvataggio piano di recupero."
        );
        saved = true;
      } catch (fsErr) {
        console.warn("[RecoveryPlan] Salvataggio diretto Firestore fallito, provo fallback server:", fsErr);
      }
    }
    if (!saved) {
      try {
        const cleanPin = String(meta?.pin || sessionPin || "").trim().toUpperCase();
        const emailVal = String(meta?.studentEmail || user?.email || "").trim();
        const resp = await sendStudentRelayRequest(
          `/api/submissions/recovery-plan/${encodeURIComponent(subId)}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              pianoRecupero: clampedPlan,
              pin: cleanPin,
              studentEmail: emailVal,
            }),
          },
          12_000,
          cleanPin
        );
        if (resp.ok) saved = true;
      } catch (relayErr) {
        console.warn("[RecoveryPlan] Fallback server non riuscito:", relayErr);
      }
    }
    return { saved, clampedPlan };
  };

  const handleGenerateRecoveryPlan = async (subId: string, submission: any) => {
    if (generatingPlan) return;
    recoveryAbortRef.current?.abort();
    const controller = new AbortController();
    recoveryAbortRef.current = controller;
    setGeneratingPlan(true);
    setRecoveryProgress(null);
    try {
      const finalEvalObj = safeParseJson(submission.Full_Evaluation) || {};
      const parsedAnswers = safeParseJson(submission.Risposte_Studente) || {};
      const parsedExamData = safeParseJson(submission.Domande_Esame) || {};

      const studentPseudoId = deriveStudentPseudonym(
        user?.email || submission?.Email || user?.displayName || "anonimo",
        submission?.Session_Id || submission?.Pin || ""
      );
      const { scrubbedAnswers: safeRecoveryAnswers } = scrubAnswersForAi(parsedAnswers, {
        fullName: user?.displayName || submission?.Nome,
        email: user?.email || submission?.Email,
      });

      const pastSubCls = resolveSubmissionClass(submission);
      const { requestRecoveryPlan } = await import("../utils/recoveryPlanApi");
      const planHtml = await requestRecoveryPlan(
        {
          tipo: submission.Tipo,
          sessionPin: submission?.Pin || "",
          sessionId: submission?.Session_Id || "",
          studentClass: pastSubCls === UNSPECIFIED_CLASS_LABEL ? "" : pastSubCls,
          studentPseudoId,
          studentName: user?.displayName || submission?.Nome || "",
          studentEmail: user?.email || submission?.Email || "",
          suggestedGrade: submission.Voto_Suggerito,
          studentSelfGrade: submission.Autovalutazione,
          evaluation: finalEvalObj,
          answers: safeRecoveryAnswers,
          examData: parsedExamData
        },
        setRecoveryProgress,
        controller.signal
      );

      if (controller.signal.aborted) return;

      const clampedPlan = String(planHtml || "").slice(0, 39_500);
      // Display generated recovery plan immediately before persisting to Cloud
      const updatedSub = { ...submission, Piano_Recupero: clampedPlan };
      setSelectedPastSub(updatedSub);
      setHistoryList(prev => prev.map(item => item.id === subId ? updatedSub : item));

      const persistRes = await persistRecoveryPlanToCloud(subId, clampedPlan, {
        pin: submission?.Pin,
        studentEmail: user?.email || submission?.Email,
      });
      if (!persistRes.saved && !controller.signal.aborted) {
        setInfractionToastMsg("⚠️ Piano generato e visibile qui, ma il salvataggio sul cloud non è riuscito per rete instabile.");
      }
    } catch (err: any) {
      if (err?.name === "AbortError" || controller.signal.aborted) return;
      console.error("Generazione piano fallita:", err);
      setAppAlert({ msg: `⚠️ Errore durante la generazione del piano di recupero tramite IA: ${err.message}` });
    } finally {
      if (recoveryAbortRef.current === controller) {
        recoveryAbortRef.current = null;
        setGeneratingPlan(false);
        setRecoveryProgress(null);
      }
    }
  };

  useEffect(() => {
    if (activeSubTab === "view-history") {
      loadHistory();
    }
  }, [activeSubTab]);

  // Real-time session listener: class-wide broadcast notices, targetClass, allowedClasses, and deferred solutions release.
  // Automatically detached on enter-pin and once the exam is finished with solutions already released (saves Firestore reads).
  useEffect(() => {
    if (!dbFirestore || !sessionPin) return;
    if (activeScreen === "enter-pin") return;
    if (activeScreen === "results" && (!deferSolutionsSession || solutionsReleased)) return;
    if (Date.now() < firestoreLiveQuotaCooldownUntilRef.current || isClientFirestoreQuotaCoolingDown()) return;
    const cleanPin = sessionPin.trim().toUpperCase();
    if (!cleanPin) return;
    const unsub = onSnapshot(
      doc(dbFirestore, "active_sessions", cleanPin),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();

        const targetCls = normalizeClassLabel(d?.targetClass);
        setSessionTargetClass((prev) => (prev === targetCls ? prev : targetCls));

        const allowedArr = Array.isArray(d?.allowedClasses)
          ? parseAllowedClassList(d.allowedClasses.join(","))
          : targetCls
          ? [targetCls]
          : [];
        setSessionAllowedClasses((prev) =>
          prev.length === allowedArr.length && prev.every((v, i) => v === allowedArr[i])
            ? prev
            : allowedArr
        );
        setSessionRestrictClasses(!!d?.restrictToAllowedClasses);
        setAllowQuestionReadAloudSession(!!d?.allowQuestionReadAloud);
        setAllowRecoveryPlanSession(!!d?.allowRecoveryPlan);
        setDisableAiOpenGradingSession(!!d?.disableAiOpenGrading);

        const cNoticeAt = d?.classNoticeAt ? String(d.classNoticeAt) : "";
        const cNoticeText = d?.classNotice ? String(d.classNotice).trim() : "";
        const cTargetCls = normalizeClassLabel(d?.classNoticeTargetClass);
        if (cNoticeAt && cNoticeText) {
          setLatestActiveSessionBroadcast((prev) =>
            prev && prev.at === cNoticeAt && prev.text === cNoticeText && (prev.targetClass || "") === cTargetCls
              ? prev
              : { text: cNoticeText, at: cNoticeAt, targetClass: cTargetCls || undefined }
          );
        } else {
          setLatestActiveSessionBroadcast(null);
        }

        if (d?.createdAt) setSessionCreatedAt(String(d.createdAt));
        setSessionAutoRelease(!!d?.autoReleaseSolutions);
        const liveEnforceMinSubmit = resolveEnforceMinSubmitTime(d);
        enforceMinSubmitTimeSessionRef.current = liveEnforceMinSubmit;
        setEnforceMinSubmitTimeSession(liveEnforceMinSubmit);
        const nextMaxExt = d?.maxExtendedExpiry ? String(d.maxExtendedExpiry) : null;
        setSessionMaxExtendedExpiry(nextMaxExt);
        if (d?.expiry) {
          applyCollectiveSessionExpiry(String(d.expiry));
        }
        const relCls = Array.isArray(d?.releasedClasses)
          ? parseAllowedClassList(d.releasedClasses.join(","))
          : [];
        setSessionReleasedClasses((prev) =>
          prev.length === relCls.length && prev.every((v, i) => v === relCls[i]) ? prev : relCls
        );

        const isSessionDeferred = d?.deferSolutions === true;
        setDeferSolutionsSession(isSessionDeferred);
        if (!isSessionDeferred) {
          setSolutionsReleased(true);
        }

        const readyForStudent = isDeferredUnlockedForStudent({
          deferSolutions: d?.deferSolutions,
          solutionsReleased: d?.solutionsReleased,
          releasedClasses: relCls,
          autoReleaseSolutions: !!d?.autoReleaseSolutions,
          expiry: d?.expiry || expiryTime,
          createdAt: d?.createdAt || sessionCreatedAt,
          maxExtendedExpiry: nextMaxExt,
          studentClass: resolvedStudentClassRef.current,
          besExtraTimePercent: besExtraTimePercent,
          nowMs: Date.now() + serverClockOffsetMsRef.current,
        });
        applyDeferredSolutionsUnlockState(readyForStudent, isSessionDeferred);
      },
      (err) => {
        if (isFirestoreQuotaExceededError(err)) {
          markFirestoreLiveQuotaExceeded();
          return;
        }
        console.warn("Ascolto sessione live:", err);
      }
    );
    return () => unsub();
  }, [dbFirestore, sessionPin, besExtraTimePercent, activeScreen, deferSolutionsSession, solutionsReleased]);

  // Re-evaluate incoming class broadcast reactively when either the broadcast or resolvedStudentClass updates
  useEffect(() => {
    if (!latestActiveSessionBroadcast) {
      if (lastClassNoticeAtRef.current !== null || classNoticeBanner !== null) {
        lastClassNoticeAtRef.current = null;
        dismissedClassNoticeAtRef.current = null;
        setClassNoticeBanner(null);
      }
      return;
    }

    const { text: cNoticeText, at: cNoticeAt, targetClass: cTargetClsRaw } = latestActiveSessionBroadcast;
    const cTargetCls = normalizeClassLabel(cTargetClsRaw);
    const myCls = normalizeClassLabel(resolvedStudentClass);
    const noticeMatchesMyClass = !cTargetCls || cTargetCls === myCls;

    if (noticeMatchesMyClass) {
      recordNoticeInHistory({
        kind: "class",
        text: cNoticeText,
        at: cNoticeAt,
        targetClass: cTargetCls || undefined,
      });
      if (cNoticeAt !== lastClassNoticeAtRef.current) {
        lastClassNoticeAtRef.current = cNoticeAt;
        if (dismissedClassNoticeAtRef.current !== cNoticeAt) {
          setClassNoticeBanner({ text: cNoticeText, at: cNoticeAt, targetClass: cTargetCls || undefined });
          setInfractionToastMsg(`📢 Avviso ${cTargetCls ? `alla classe ${cTargetCls}` : "alla classe"}: ${cNoticeText}`);
        }
      }
    } else if (lastClassNoticeAtRef.current !== null || classNoticeBanner !== null) {
      lastClassNoticeAtRef.current = null;
      dismissedClassNoticeAtRef.current = null;
      setClassNoticeBanner(null);
    }
  }, [latestActiveSessionBroadcast, resolvedStudentClass, recordNoticeInHistory]);

  // Auto-release timer: when scheduled autoReleaseSolutions is enabled, check every 5s on results screen using server-synced clock
  useEffect(() => {
    if (
      activeScreen !== "results" ||
      !deferSolutionsSession ||
      solutionsReleased ||
      remoteSolutionsReady ||
      !sessionAutoRelease ||
      !expiryTime
    ) {
      return;
    }
    const checkDeadline = () => {
      const hasBaseExpiry = lastBaseSessionExpiryMsRef.current > 0;
      const baseExpiryIso = hasBaseExpiry
        ? new Date(lastBaseSessionExpiryMsRef.current).toISOString()
        : expiryTime;
      const ready = isDeferredUnlockedForStudent({
        deferSolutions: deferSolutionsSession,
        solutionsReleased: false,
        releasedClasses: sessionReleasedClasses,
        autoReleaseSolutions: sessionAutoRelease,
        expiry: baseExpiryIso,
        createdAt: sessionCreatedAt,
        maxExtendedExpiry: sessionMaxExtendedExpiry,
        studentClass: resolvedStudentClass,
        // Avoid double-applying BES extra time when falling back to expiryTime (already BES-adjusted)
        besExtraTimePercent: hasBaseExpiry ? besExtraTimePercent : 0,
        nowMs: Date.now() + serverClockOffsetMsRef.current,
      });
      if (ready) {
        setRemoteSolutionsReady(true);
      }
    };
    checkDeadline();
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      checkDeadline();
    }, 5000);
    const onVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        checkDeadline();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [
    activeScreen,
    deferSolutionsSession,
    solutionsReleased,
    remoteSolutionsReady,
    sessionAutoRelease,
    expiryTime,
    sessionCreatedAt,
    sessionMaxExtendedExpiry,
    sessionReleasedClasses,
    resolvedStudentClass,
    besExtraTimePercent,
  ]);

  // Decrypt deferred solutions on results screen once session signals release
  useEffect(() => {
    if (activeScreen !== "results" || !deferSolutionsSession || solutionsReleased || !remoteSolutionsReady || !sessionPin) {
      return;
    }
    const cleanPin = sessionPin.trim().toUpperCase();
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const unlockCtrl = new AbortController();
    (async () => {
      try {
        setUnlockSolutionsError("");
        const resp = await fetchWithTimeout(
          "/api/session/unlock-solutions",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              pin: cleanPin,
              sessionId: sessionRunId || "",
              studentEmail: user?.email || "",
              studentClass: resolvedStudentClass || "",
              assignedFila: assignedFilaRef.current || "",
              encryptedAnswerKey: encryptedAnswerKey || "",
              examData,
              mcOptionOrder: mcOptionOrderRef.current || {},
              answers,
              tipo: examType === "quiz" ? "Quiz" : "Workbook",
            }),
          },
          20_000,
          unlockCtrl.signal
        );
        const data = await resp.json().catch(() => null);
        if (cancelled) return;
        if (resp.ok && data?.unlocked) {
          if (data.resolvedDomande) setExamData(data.resolvedDomande);
          setEvaluation((prev) =>
            prev
              ? {
                  ...prev,
                  ...(data.mainErrors ? { mainErrors: data.mainErrors } : {}),
                  deferredSolutionsLocked: false,
                }
              : prev
          );
          setUnlockSolutionsError("");
          setSolutionsReleased(true);
        } else if (resp.status === 403 && sessionAutoRelease && !data?.vaultUnavailable) {
          // Slight client/server clock drift or last-second teacher extension: wait calmly and retry automatically
          setUnlockSolutionsError("");
          retryTimer = setTimeout(() => {
            if (!cancelled) {
              setUnlockRetryNonce((n) => n + 1);
            }
          }, 10_000);
        } else {
          setUnlockSolutionsError(
            data?.vaultUnavailable
              ? "Le soluzioni crittografate di questa sessione non sono più recuperabili automaticamente (chiave di sessione scaduta o ruotata). Il docente può condividerle o ricalcolare la prova dal registro."
              : data?.error || "Impossibile recuperare le soluzioni sbloccate in questo momento. Riprova tra poco."
          );
        }
      } catch (unlockErr) {
        if (!cancelled && !unlockCtrl.signal.aborted) {
          console.warn("Errore sblocco soluzioni differite:", unlockErr);
          setUnlockSolutionsError("Connessione assente o instabile durante lo sblocco delle soluzioni. Premi Riprova.");
        }
      }
    })();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      unlockCtrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScreen, deferSolutionsSession, solutionsReleased, remoteSolutionsReady, sessionPin, sessionRunId, encryptedAnswerKey, examType, unlockRetryNonce, sessionAutoRelease]);

  // History view: if a past submission had deferred solutions, verify Session_Id match and unlock via server vault
  useEffect(() => {
    setPastUnlockStatusMsg("");
    if (!selectedPastSub?.Soluzioni_Differite || !selectedPastSub?.Pin || !dbFirestore) return;
    if (pastSessionSolutionsReleased[selectedPastSub.id]) return;
    const cleanPin = String(selectedPastSub.Pin).trim().toUpperCase();
    if (!cleanPin) return;
    let cancelled = false;
    const pastUnlockCtrl = new AbortController();
    setPastUnlockingId(selectedPastSub.id);
    getDoc(doc(dbFirestore, "active_sessions", cleanPin))
      .then(async (snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          if (pastUnlockRetryNonce > 0) {
            setPastUnlockStatusMsg("Sessione d'aula già archiviata o rimossa dal server: chiedi al docente lo sblocco dal Registro.");
          }
          return;
        }
        const sData = snap.data();
        const snapSessionId = String(sData?.sessionId || "").trim();
        const subSessionId = String(selectedPastSub.Session_Id || "").trim();
        if (snapSessionId && subSessionId && snapSessionId !== subSessionId) {
          if (pastUnlockRetryNonce > 0) {
            setPastUnlockStatusMsg("Il PIN è ora associato a una sessione successiva: chiedi al docente lo sblocco dal Registro.");
          }
          return;
        }
        const pastStudentCls = resolveSubmissionClass(selectedPastSub);
        const sBesExtra =
          sData?.besOptions?.extraTimePercent === 50
            ? 50
            : sData?.besOptions?.extraTimePercent === 25
            ? 25
            : 0;
        const isPastUnlocked = isDeferredUnlockedForStudent({
          deferSolutions: sData?.deferSolutions,
          solutionsReleased: sData?.solutionsReleased,
          releasedClasses: sData?.releasedClasses,
          autoReleaseSolutions: !!sData?.autoReleaseSolutions,
          expiry: sData?.expiry,
          createdAt: sData?.createdAt,
          maxExtendedExpiry: sData?.maxExtendedExpiry || null,
          studentClass: pastStudentCls === UNSPECIFIED_CLASS_LABEL ? "" : pastStudentCls,
          besExtraTimePercent: sBesExtra,
          nowMs: Date.now() + serverClockOffsetMsRef.current,
        });
        if (isPastUnlocked) {
          try {
            const parsedExamData = safeParseJson(selectedPastSub.Domande_Esame) || {};
            const parsedAnswers = safeParseJson(selectedPastSub.Risposte_Studente) || {};
            const parsedMcOrder = safeParseJson(selectedPastSub.MC_Order) || undefined;
            const resp = await fetchWithTimeout(
              "/api/session/unlock-solutions",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  pin: cleanPin,
                  sessionId: subSessionId,
                  studentEmail: user?.email || selectedPastSub.Email || "",
                  studentClass: pastStudentCls === UNSPECIFIED_CLASS_LABEL ? "" : pastStudentCls,
                  assignedFila: selectedPastSub.Assigned_Fila || "",
                  mcOptionOrder: parsedMcOrder,
                  examData: parsedExamData,
                  answers: parsedAnswers,
                  tipo: selectedPastSub.Tipo || "Quiz",
                }),
              },
              20_000,
              pastUnlockCtrl.signal
            );
            const data = await resp.json().catch(() => null);
            if (!cancelled && resp.ok && data?.unlocked) {
              setUnlockedPastSubmissions((prev) => ({
                ...prev,
                [selectedPastSub.id]: {
                  examData: data.resolvedDomande || parsedExamData,
                  mainErrors: data.mainErrors,
                },
              }));
              setPastSessionSolutionsReleased((prev) => ({ ...prev, [selectedPastSub.id]: true }));
              setPastUnlockStatusMsg("");
            } else if (!cancelled && pastUnlockRetryNonce > 0) {
              setPastUnlockStatusMsg(data?.error || "Impossibile completare lo sblocco in questo momento.");
            }
          } catch {
            if (!cancelled && !pastUnlockCtrl.signal.aborted && pastUnlockRetryNonce > 0) {
              setPastUnlockStatusMsg("Errore di rete durante il controllo dello sblocco.");
            }
          }
        } else if (pastUnlockRetryNonce > 0) {
          setPastUnlockStatusMsg("Le soluzioni risultano ancora bloccate dal docente per questa sessione.");
        }
      })
      .catch(() => {
        if (!cancelled && pastUnlockRetryNonce > 0) {
          setPastUnlockStatusMsg("Connessione al registro non disponibile. Riprova tra poco.");
        }
      })
      .finally(() => {
        if (!cancelled) setPastUnlockingId(null);
      });
    return () => {
      cancelled = true;
      pastUnlockCtrl.abort();
    };
  }, [selectedPastSub, pastSessionSolutionsReleased, pastUnlockRetryNonce]);

  // Check custom pins (Firebase or Local Templates)
  const handleCheckPin = async () => {
    let declaredClass = normalizeClassLabel(studentClassInput);
    if (!declaredClass || declaredClass.length < 2) {
      setPinError("Indica e dichiara obbligatoriamente la tua Classe / Sezione di appartenenza (es. 3A, 4B INF) prima di accedere alla prova.");
      return;
    }
    setStudentClassInput(declaredClass);
    saveScopedStudentClass(user?.email, declaredClass, undefined, undefined, sharedPcActive);

    const formattedPin = pin
      .replace(/[\u200B-\u200D\uFEFF\s]+/g, "")
      .trim()
      .toUpperCase();
    if (!formattedPin) {
      setPinError("Inserisci un PIN valido.");
      return;
    }
    if (!/^[A-Z0-9_-]{1,40}$/.test(formattedPin)) {
      setPinError("Formato PIN non valido: usa solo lettere, numeri, trattini o underscore (senza spazi o simboli).");
      return;
    }
    if (formattedPin !== pin) {
      setPin(formattedPin);
    }
    setPinError("");
    setPinLoading(true);

    // Try firebase connection
    if (dbFirestore) {
      try {
        let sessionData: any = null;

        // 1. Primary Check: Firestore (lightweight metadata first, then 1x external payload doc if split)
        try {
          const docRef = doc(dbFirestore, "active_sessions", formattedPin);
          const docSnap = await withPromiseTimeout(
            getDoc(docRef),
            10_000,
            "Timeout verifica PIN sessione."
          );
          if (docSnap.exists()) {
            sessionData = docSnap.data();
            if (
              sessionData &&
              sessionData.active &&
              (sessionData.hasExternalPayload === true || (!sessionData.data && !sessionData.examData && !sessionData.filaBData))
            ) {
              const payloadSnap = await withPromiseTimeout(
                getDoc(doc(dbFirestore, "active_sessions", formattedPin, "payload", "exam")),
                10_000,
                "Timeout caricamento traccia verifica."
              );
              if (payloadSnap.exists()) {
                const p = payloadSnap.data();
                sessionData = {
                  ...sessionData,
                  ...(p?.data !== undefined ? { data: p.data } : {}),
                  ...(p?.filaBData !== undefined ? { filaBData: p.filaBData } : {}),
                  ...(p?.encryptedAnswerKey ? { encryptedAnswerKey: p.encryptedAnswerKey } : {}),
                  ...(p?.encryptedFilaBAnswerKey ? { encryptedFilaBAnswerKey: p.encryptedFilaBAnswerKey } : {}),
                };
              }
            }
          }
        } catch (fsErr) {
          console.warn("Firestore pin check failed:", fsErr);
        }

        if (sessionData) {
          if (!sessionData.active) {
            setPinError("Questo PIN appartiene a una sessione chiusa dal docente.");
            setPinLoading(false);
            return;
          }

          if (sessionData.zeroPiiMode && !isZeroPiiUser) {
            setPinError(
              "Questa verifica è attiva in Modalità Pseudonimizzazione (nessun nome/email sul cloud). Torna alla Home, scegli la scheda \"Pseudonimizzazione\" ed entra inserendo solo il codice consegnato dal docente (es. 3B-02) e questo PIN."
            );
            setPinLoading(false);
            return;
          }

          // Note: Pseudonymized (Zero-PII) students are always permitted to join standard sessions
          // (`!sessionData.zeroPiiMode && isZeroPiiUser`) because anonymous codes transmit strictly less PII
          // than Name/Email, mark submissions with `Zero_PII: true`, and decode locally on the teacher monitor.

          const currentRunIdForInit = String(sessionData.sessionId || sessionData.sessionRunId || "");

          // Fetch live_students telemetry BEFORE checking expiry & selecting track, so anchored BES expiry
          // and assigned Fila survive device changes in school labs
          let cloudStudentData: any = null;
          if (dbFirestore && user?.email) {
            try {
              const liveDocId = getLiveStudentDocId(user.email, formattedPin);
              const studentSnap = await withPromiseTimeout(
                getDoc(doc(dbFirestore, "active_sessions", formattedPin, "live_students", liveDocId)),
                8_000,
                "Timeout recupero stato studente."
              );
              if (studentSnap.exists()) {
                cloudStudentData = studentSnap.data();
                hydrateCloudLiveTelemetry(formattedPin, cloudStudentData);
              }
            } catch {}
          }

          // Compute effective BES/DSA expiry FIRST before rejecting late-entry BES students
          const besOpts: BesOptions = sessionData.besOptions || {};
          const extraPct: 0 | 25 | 50 =
            besOpts.extraTimePercent === 50 ? 50 : besOpts.extraTimePercent === 25 ? 25 : 0;

          let effectiveExpiry: string | null = sessionData.expiry || null;
          let anchoredBesIso: string | null = null;
          if (effectiveExpiry && extraPct > 0) {
            const besAnchorKey = `ea_bes_expiry_${normalizeIdentityKey(user?.email)}_${formattedPin}_${currentRunIdForInit || "default"}`;
            const cloudBesIso =
              cloudStudentData?.besExpiryIso &&
              (!cloudStudentData?.sessionRunId || !currentRunIdForInit || cloudStudentData.sessionRunId === currentRunIdForInit) &&
              !isNaN(new Date(String(cloudStudentData.besExpiryIso)).getTime())
                ? String(cloudStudentData.besExpiryIso)
                : null;
            if (cloudBesIso) {
              anchoredBesIso = cloudBesIso;
              effectiveExpiry = cloudBesIso;
              saveStudentScopedStorageItem(besAnchorKey, cloudBesIso, sharedPcActive);
            } else {
              const savedBesExpiry = loadStudentScopedStorageItem(besAnchorKey, sharedPcActive);
              if (savedBesExpiry && !isNaN(new Date(savedBesExpiry).getTime())) {
                anchoredBesIso = savedBesExpiry;
                effectiveExpiry = savedBesExpiry;
              } else {
                const baseMs = parseExamExpiryMs(effectiveExpiry);
                if (baseMs !== null) {
                  const createdMs = sessionData.createdAt ? new Date(sessionData.createdAt).getTime() : NaN;
                  const refDurationMs = !isNaN(createdMs) && baseMs > createdMs
                    ? baseMs - createdMs
                    : Math.max(baseMs - Date.now(), 10 * 60 * 1000);
                  const extraMs = Math.round(Math.max(refDurationMs, 10 * 60 * 1000) * (extraPct / 100));
                  const extendedIso = new Date(baseMs + extraMs).toISOString();
                  anchoredBesIso = extendedIso;
                  effectiveExpiry = extendedIso;
                  saveStudentScopedStorageItem(besAnchorKey, extendedIso, sharedPcActive);
                }
              }
            }
          }

          if (cloudStudentData?.extendedExpiryIso) {
            const extIso = String(cloudStudentData.extendedExpiryIso);
            const extMs = parseExamExpiryMs(extIso);
            const curMs = (effectiveExpiry ? parseExamExpiryMs(effectiveExpiry) : null) ?? 0;
            if (extMs !== null && extMs > curMs) {
              effectiveExpiry = extIso;
              lastExtendedExpiryIsoRef.current = extIso;
            }
          }

          if (effectiveExpiry) {
            const nowMs = Date.now();
            const targetMs = parseExamExpiryMs(effectiveExpiry, nowMs);
            if (targetMs !== null && nowMs > targetMs) {
              setPinError(`Il tempo massimo è scaduto alle ${formatItalianDateTime(targetMs, "time", "")}.`);
              setPinLoading(false);
              return;
            }
          }

          // One attempt only: if this student already submitted for this session,
          // re-entry (and a second attempt) is not allowed.
          // Use an O(1) deterministic doc lookup (1 read) when sessionId is known to avoid
          // scanning multiple historical submissions in `valutazioni`.
          if (!isClientFirestoreQuotaCoolingDown()) {
            try {
              const currentRunId = String(sessionData.sessionId || sessionData.sessionRunId || "");
              let alreadySubmitted = false;
              if (currentRunId) {
                const detPseudoId =
                  isZeroPiiUser && zeroPiiCode
                    ? zeroPiiCode
                    : deriveStudentPseudonym(
                        user?.email || user?.displayName || "anonimo",
                        currentRunId
                      );
                const detDocId = buildDeterministicSubmissionDocId(currentRunId, detPseudoId);
                const detSnap = await withPromiseTimeout(
                  getDoc(doc(dbFirestore, "valutazioni", detDocId)),
                  8_000,
                  "Timeout verifica consegna esistente."
                );
                alreadySubmitted = detSnap.exists();
              } else {
                const attemptsQuery = query(
                  collection(dbFirestore, "valutazioni"),
                  where("Pin", "==", formattedPin),
                  where("Email", "==", user?.email || ""),
                  limit(5)
                );
                const attemptsSnap = await withPromiseTimeout(
                  getDocs(attemptsQuery),
                  8_000,
                  "Timeout verifica tentativi precedenti."
                );
                alreadySubmitted = !attemptsSnap.empty;
              }
              if (alreadySubmitted) {
                setPinError("⛔ Hai già consegnato questa prova: la consegna è una sola. Se il docente vuole concedere un nuovo tentativo, cancella la consegna dal registro e comunica il PIN.");
                setPinLoading(false);
                return;
              }
            } catch (dupErr) {
              if (isFirestoreQuotaExceededError(dupErr)) {
                noteClientFirestoreQuotaExceeded();
              } else {
                console.warn("Verifica consegne precedente non riuscita, prosigo:", dupErr);
              }
            }
          }

          setSessionPin(formattedPin);
          setSessionRunId(currentRunIdForInit);
          setBesExtraTimePercent(extraPct);
          besExpiryIsoRef.current = anchoredBesIso;
          const initBaseMs = sessionData.expiry ? new Date(String(sessionData.expiry)).getTime() : NaN;
          lastBaseSessionExpiryMsRef.current = !isNaN(initBaseMs) ? initBaseMs : 0;
          initialBaseSessionExpiryMsRef.current = !isNaN(initBaseMs) ? initBaseMs : 0;
          if (besOpts.autoOpenAccessibilityBar) {
            setShowAccessibilityBar(true);
          }
          setExpiryTime(effectiveExpiry);
          setAllowQuestionReadAloudSession(!!sessionData.allowQuestionReadAloud);
          setAllowRecoveryPlanSession(!!sessionData.allowRecoveryPlan);
          setDisableAiOpenGradingSession(!!sessionData.disableAiOpenGrading);
          setZeroPiiSession(!!sessionData.zeroPiiMode || isZeroPiiUser);

          // Mixed Fila A / Fila B deterministic selection under a single PIN
          const hasMixFila = !!(sessionData.mixFilaAB && sessionData.filaBData);
          const studentFila: "A" | "B" | undefined = hasMixFila
            ? (cloudStudentData?.assignedFila === "A" || cloudStudentData?.assignedFila === "B"
                ? cloudStudentData.assignedFila
                : assignDeterministicFila(user?.email, currentRunIdForInit || formattedPin))
            : undefined;
          assignedFilaRef.current = studentFila;
          setAssignedFila(studentFila);

          const rawTemplate = studentFila === "B" && sessionData.filaBData
            ? sessionData.filaBData
            : sessionData.data;
          const selectedKey = studentFila === "B" && sessionData.encryptedFilaBAnswerKey
            ? sessionData.encryptedFilaBAnswerKey
            : sessionData.encryptedAnswerKey;

          setEncryptedAnswerKey(String(selectedKey || ""));

          const parsedExam = safeParseJson(rawTemplate);
          let examContent = parsedExam ? normalizeExamStructure(parsedExam) : null;

          // Anti-cheat: Randomize questions and options if enabled by teacher (recording mcOptionOrder for server grading)
          mcOptionOrderRef.current = {};
          if (examContent) {
            examContent = applyClientMcRandomization(
              examContent,
              !!sessionData.randomizeQuestions,
              formattedPin,
              currentRunIdForInit
            );
          }

          setExamData(examContent);
          setExamType(isWorkbookExamData(examContent) ? "workbook" : "quiz");

          const isDeferred = !!sessionData.deferSolutions;
          const initReleasedClasses = Array.isArray(sessionData.releasedClasses)
            ? parseAllowedClassList(sessionData.releasedClasses.join(","))
            : [];
          setSessionCreatedAt(sessionData.createdAt || null);
          setSessionAutoRelease(!!sessionData.autoReleaseSolutions);
          setSessionMaxExtendedExpiry(sessionData.maxExtendedExpiry || null);
          setSessionReleasedClasses(initReleasedClasses);
          const isReleasedNow = isDeferredUnlockedForStudent({
            deferSolutions: isDeferred,
            solutionsReleased: !!sessionData.solutionsReleased,
            releasedClasses: initReleasedClasses,
            autoReleaseSolutions: !!sessionData.autoReleaseSolutions,
            expiry: sessionData.expiry || null,
            createdAt: sessionData.createdAt || null,
            maxExtendedExpiry: sessionData.maxExtendedExpiry || null,
            studentClass: declaredClass,
            besExtraTimePercent: extraPct,
          });
          setDeferSolutionsSession(isDeferred);
          const initEnforceMinSubmit = resolveEnforceMinSubmitTime(sessionData);
          enforceMinSubmitTimeSessionRef.current = initEnforceMinSubmit;
          setEnforceMinSubmitTimeSession(initEnforceMinSubmit);
          setSolutionsReleased(isReleasedNow);
          setRemoteSolutionsReady(isReleasedNow);
          const initNoticeText = typeof sessionData.classNotice === "string" ? sessionData.classNotice.trim() : "";
          const initNoticeAt = typeof sessionData.classNoticeAt === "string" ? sessionData.classNoticeAt : "";
          const initNoticeTarget = normalizeClassLabel(sessionData.classNoticeTargetClass);
          if (initNoticeText && initNoticeAt) {
            setLatestActiveSessionBroadcast({
              text: initNoticeText,
              at: initNoticeAt,
              targetClass: initNoticeTarget || undefined,
            });
          } else {
            setLatestActiveSessionBroadcast(null);
          }

          setTeacherEmail(sessionData.teacherEmail || "sconosciuto");
          setSeverityPreset(normalizeSeverityPreset(sessionData.severityPreset));
          const sessionCls = normalizeClassLabel(sessionData.targetClass);
          const allowedClsList = Array.isArray(sessionData.allowedClasses)
            ? parseAllowedClassList(sessionData.allowedClasses.join(","))
            : parseAllowedClassList(sessionCls);
          const restrictAllowed = !!sessionData.restrictToAllowedClasses;

          const matchedAllowedClass = resolveMatchingAllowedClass(declaredClass, allowedClsList);
          if (restrictAllowed && allowedClsList.length > 0 && !matchedAllowedClass) {
            setPinError(
              `Accesso limitato: questa sessione è riservata alle classi ${allowedClsList.join(", ")}. Hai dichiarato "${declaredClass}".`
            );
            setPinLoading(false);
            return;
          }
          if (matchedAllowedClass && matchedAllowedClass !== declaredClass) {
            declaredClass = matchedAllowedClass;
            setStudentClassInput(matchedAllowedClass);
            saveScopedStudentClass(user?.email, matchedAllowedClass, undefined, undefined, sharedPcActive);
          }

          setSessionTargetClass(sessionCls);
          setSessionAllowedClasses(allowedClsList);
          setSessionRestrictClasses(restrictAllowed);
          if (allowedClsList.length === 1 && !normalizeClassLabel(studentClassInput)) {
            setStudentClassInput(allowedClsList[0]);
          } else if (sessionCls && !normalizeClassLabel(studentClassInput)) {
            setStudentClassInput(sessionCls);
          }

          // Restore a lock applied before a page reload scoped strictly to this student + PIN,
          // checking local storage, Firestore, AND the same-origin live server relay.
          let isLockedNow = false;
          let currentLockReason = "";
          let restoredLockId = "";
          let restoredLockTsIso = "";
          const restoredLock = loadScopedExamLock(user?.email, formattedPin, undefined, undefined, sharedPcActive);
          if (restoredLock?.locked) {
            isLockedNow = true;
            currentLockReason = restoredLock.reason || "Prova precedentemente bloccata per allontanamento";
            restoredLockId = restoredLock.lockId || "";
            restoredLockTsIso = restoredLock.timestamp || "";
          }
          const restoredLockMs = restoredLockTsIso ? Date.parse(restoredLockTsIso) : 0;

          let relayProbe: any = null;
          if (user?.email) {
            try {
              const liveDocId = getLiveStudentDocId(user.email, formattedPin);
              const probeResp = await sendStudentRelayRequest(
                "/api/live/heartbeat",
                {
                  method: "POST",
                  body: JSON.stringify({
                    pin: formattedPin,
                    studentId: liveDocId,
                    studentName: String(user.displayName || "Studente").trim().slice(0, 200) || "Studente",
                    studentEmail: String(user.email || "").trim().slice(0, 200),
                    studentClass: declaredClass || undefined,
                    status: isLockedNow ? "in_progress" : "waiting",
                    enforceSessionToken: true,
                    ...(isLockedNow
                      ? {
                          locked: true,
                          lockReason: currentLockReason,
                          lockId: restoredLockId || undefined,
                          lockedAt: restoredLockTsIso || undefined,
                        }
                      : {}),
                  }),
                },
                3000,
                formattedPin
              );
              if (probeResp.ok) {
                relayProbe = await probeResp.json().catch(() => null);
                const probeSrvMs = Number(relayProbe?.serverTimeMs);
                if (Number.isFinite(probeSrvMs) && probeSrvMs > 1_700_000_000_000) {
                  serverClockOffsetMsRef.current = probeSrvMs - Date.now();
                }
                if (relayProbe?.studentSessionToken) {
                  saveStudentSessionToken(relayProbe.studentSessionToken, formattedPin);
                }
              }
            } catch {}
          }

          if (cloudStudentData) {
            if (cloudStudentData?.locked === true || cloudStudentData?.lockState === "locked") {
              isLockedNow = true;
              currentLockReason = String(cloudStudentData?.lockReason || currentLockReason || "Prova bloccata dal docente o dal sistema di integrità");
              if (!restoredLockId && typeof cloudStudentData?.lockId === "string" && cloudStudentData.lockId) {
                restoredLockId = cloudStudentData.lockId;
              }
              if (!restoredLockTsIso && typeof cloudStudentData?.lockedAt === "string") {
                restoredLockTsIso = cloudStudentData.lockedAt;
              }
            } else if (
              isLockedNow &&
              isValidRemoteUnlockForCurrentLock(
                cloudStudentData,
                restoredLockMs,
                restoredLockId,
                remoteUnlockSeenRef.current
              )
            ) {
              isLockedNow = false;
            }
          }

          if (relayProbe) {
            if (relayProbe.locked === true) {
              isLockedNow = true;
              currentLockReason = String(relayProbe.lockReason || currentLockReason || "Prova bloccata dal docente o dal sistema di integrità");
              if (typeof relayProbe.lockId === "string" && relayProbe.lockId) {
                restoredLockId = relayProbe.lockId;
              }
              if (!restoredLockTsIso && typeof relayProbe.lockedAt === "string") {
                restoredLockTsIso = relayProbe.lockedAt;
              }
            } else if (
              isLockedNow &&
              isValidRemoteUnlockForCurrentLock(
                relayProbe,
                restoredLockMs,
                restoredLockId,
                remoteUnlockSeenRef.current
              )
            ) {
              isLockedNow = false;
            }
          }

          const currentRunId = String(sessionData.sessionId || sessionData.sessionRunId || "");
          if (isLockedNow) {
            const finalTsIso = restoredLockTsIso || new Date().toISOString();
            const finalTsMs = Date.parse(finalTsIso);
            const finalLockId = restoredLockId || `lk_${!isNaN(finalTsMs) ? finalTsMs : Date.now()}`;
            lockedRef.current = true;
            lockReasonRef.current = currentLockReason;
            currentLockIdRef.current = finalLockId;
            lockTimestampIsoRef.current = finalTsIso;
            lockAppliedAtRef.current = !isNaN(finalTsMs) ? finalTsMs : Date.now();
            setExamLocked(true);
            setLockReason(currentLockReason);
            persistExamLock(true, currentLockReason, formattedPin, finalLockId, finalTsIso);
            void syncLockState(true, currentLockReason, formattedPin, finalLockId, finalTsIso);
            setIsExamActive(true);
            restoreDraftWithCloudFallback(formattedPin, currentRunId, cloudStudentData);
            setActiveScreen("exam-space");
          } else {
            lockedRef.current = false;
            lockReasonRef.current = "";
            currentLockIdRef.current = "";
            lockTimestampIsoRef.current = "";
            lockAppliedAtRef.current = 0;
            setExamLocked(false);
            setLockReason("");
            persistExamLock(false, "", formattedPin);
            restoreDraftWithCloudFallback(formattedPin, currentRunId, cloudStudentData);
            setActiveScreen("warning");
          }
        } else {
          setPinError("PIN non trovato nel database d'istituto.");
        }
      } catch (err: any) {
        console.error("Errore lettura database:", err);
        setPinError(`Errore connessione al database: ${err.message}.`);
      }
    } else {
      setPinError(`Piattaforma scolastica non inizializzata. Contatta l'amministratore.`);
    }
    setPinLoading(false);
  };

  // Anti-cheat trigger handler
  const triggerInfraction = (type: Infraction['type'], details?: string) => {
    // Allow logging split screen infractions even right before activating or during start
    if (!isExamActive && type !== "schermo_diviso") return;

    // Time-based dedup: same type within 4s is one episode (ms timestamps,
    // correct across minute boundaries unlike the old seconds-of-minute check).
    const nowMs = Date.now();
    if (nowMs - (lastInfractionAtRef.current[type] || 0) < 4000) return;
    lastInfractionAtRef.current[type] = nowMs;

    const timeStr = new Date().toLocaleTimeString("it-IT");
    // 'abbandono_pagina' is logged pending: severity + counter are decided at
    // return time from the actual absence duration (brief = avviso lieve).
    const newInfraction: Infraction = { time: timeStr, type, details };

    setBehavior(prev => {
      let switches = prev.tabSwitches;
      let pasteVal = prev.pasteAttempts;
      let rightC = prev.rightClicks;
      let splitAttempts = prev.splitScreenAttempts || 0;

      if (type === "copia_incolla") pasteVal++;
      if (type === "tasto_destro") rightC++;
      if (type === "schermo_diviso" || type === "uscita_schermo_intero") splitAttempts++;
      if (type !== "abbandono_pagina") {
        newInfraction.severity = "grave";
      }

      return {
        tabSwitches: switches,
        pasteAttempts: pasteVal,
        rightClicks: rightC,
        splitScreenAttempts: splitAttempts,
        infractionsLog: [...prev.infractionsLog, newInfraction]
      };
    });

    const messages: Record<string, string> = {
      abbandono_pagina: details || "Attenzione! Hai abbandonato la finestra o toccato un'altra applicazione. Questa infrazione è stata inserita nel registro.",
      tasto_vietato: "Scorciatoia vietata! L'uso di tasti funzione o strumenti di ispezione è severamente proibito.",
      copia_incolla: "Il copia/incolla è disattivato. Scrivi le tue risposte manualmente per favorire il nesso logico.",
      tasto_destro: "Il mouse destro è bloccato per motivi di integrità d'esame.",
      schermo_diviso: details || "Attenzione! È stata rilevata la modalità Schermo Diviso (Split Screen / Multi-Finestra). Chiudi le altre app per continuare.",
      uscita_schermo_intero: details || "Attenzione! Sei uscito dalla modalità a schermo intero. La sessione d'esame richiede la visualizzazione a tutto schermo."
    };

    // Invasiveness guard: the full-screen blocking overlay appears at most
    // once every 30s; repeats become a small auto-dismissing toast so the
    // student is warned without breaking concentration mid-exam.
    // The very first warning ever is didactic, not punitive.
    let fullMsg = messages[type] || "Rilevato comportamento non consentito.";
    if (!firstInfractionShownRef.current) {
      firstInfractionShownRef.current = true;
      fullMsg = `📌 Prima segnalazione (promemoria, niente panico): ${fullMsg}`;
    }
    if (Date.now() - (lastModalAtRef.current || 0) > 30000) {
      lastModalAtRef.current = Date.now();
      setInfractionToastMsg(null);
      setInfractionModalMsg(fullMsg);
    } else {
      setInfractionToastMsg(fullMsg);
    }
  };

  // Real-time continuous split-screen and multi-window monitoring
  // False-positive guards: a split must persist ~1.8s (3 consecutive checks)
  // before flagging, and checks are suspended 2s after device rotation.
  // This ignores transient resize frames during rotation animation on iPhone.
  useEffect(() => {
    const onOrientation = () => {
      lastOrientationRef.current = Date.now();
      splitHitsRef.current = 0;
    };
    window.addEventListener("orientationchange", onOrientation);

    const checkScreen = () => {
      const status = detectSplitScreenStatus();
      // Preserve reference identity when geometry hasn't changed so the 600ms anti-cheat
      // check never triggers redundant full-tree re-renders while the student is typing.
      setSplitScreenInfo((prev) =>
        prev.isSplit === status.isSplit &&
        prev.mode === status.mode &&
        prev.reason === status.reason &&
        Math.round(prev.ratio * 100) === Math.round(status.ratio * 100)
          ? prev
          : status
      );

      if (!isExamActive) {
        setIsSplitScreenBlocked(false);
        return;
      }
      // Rotation grace: intermediate animation frames have odd dimensions
      if (Date.now() - lastOrientationRef.current < sev.orientationBlackoutMs) {
        return;
      }
      // Soft keyboard grace (MOBILE ONLY): while typing on a touch screen,
      // the virtual keyboard legitimately shrinks viewport HEIGHT. Never suppress
      // desktop split-screen or tablet horizontal side-by-side splits.
      if (isMobileTouchDevice() && isKeyboardViewportShiftActive() && status.mode !== "horizontal") {
        splitHitsRef.current = 0;
        setIsSplitScreenBlocked(false);
        return;
      }

      if (lockedRef.current) {
        splitHitsRef.current = 0;
        setIsSplitScreenBlocked(false);
        return;
      }

      if (status.isSplit) {
        splitHitsRef.current += 1;
        if (splitHitsRef.current === sev.splitHitsNeeded) {
          // First confirmation of a persistent split: single log per episode
          setIsSplitScreenBlocked(true);
          triggerInfraction("schermo_diviso", status.reason);
        } else if (splitHitsRef.current > sev.splitHitsNeeded) {
          setIsSplitScreenBlocked(true);
        }
      } else {
        splitHitsRef.current = 0;
        setIsSplitScreenBlocked(false);
      }
    };

    checkScreen();

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    const handleResize = () => {
      // Debounced: rotation fires resize bursts; the 600ms interval re-checks anyway
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(checkScreen, 300);
    };

    window.addEventListener("resize", handleResize);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", handleResize);
    }

    // High frequency interval (every 600ms) ONLY during an active exam to catch multi-window splits
    // or divider dragging immediately without burning background CPU on PIN/results screens.
    const intervalId = isExamActive ? setInterval(checkScreen, 600) : null;

    return () => {
      window.removeEventListener("orientationchange", onOrientation);
      window.removeEventListener("resize", handleResize);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", handleResize);
      }
      if (resizeTimer) clearTimeout(resizeTimer);
      if (intervalId) clearInterval(intervalId);
    };
  }, [isExamActive, severityPreset]);

  // Set up listeners for browser-level cheating during active exam
  useEffect(() => {
    if (!isExamActive) return;

    // Visibility & Focus tracking with grace period.
    // iOS/Android fire brief blur/hidden for benign transient UI (notification peek,
    // Control Center, incoming-call banner): only a loss lasting longer than GRACE_MS
    // counts as leaving the exam, while total absence duration is measured from the
    // true departure moment so leaving for >= sev.avvisoMaxSec (e.g. 10s) reliably locks.
    let graceTimer: ReturnType<typeof setTimeout> | null = null;
    let pageLeaveLockTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingLeaveStartedAt: number | null = null;
    let leaveIsAutoSleep = false;
    let lockTimerFiredForCurrentLeave = false;
    const GRACE_MS = sev.graceMs;
    const MOBILE_AUTO_SLEEP_IDLE_MS = 14_000;
    const isMobileDevice = isMobileTouchDevice();
    lastUserInteractionAtRef.current = Date.now();

    const scheduleLeave = (reason: string, source: "visibility" | "blur") => {
      if (lockedRef.current || Date.now() < unlockGraceUntilRef.current) return;
      // Transient in-app modal focus transitions can briefly fire window.blur,
      // but NEVER hide the tab (document.hidden).
      if (source === "blur" && isInteractingWithInAppDialogRef.current) return;
      if (leaveTimeRef.current || graceTimer) return;
      const leaveStartedAt = Date.now();
      const idleMs = leaveStartedAt - lastUserInteractionAtRef.current;
      // On smartphones/tablets, genuine screen auto-off from inactivity happens only after
      // >= 14s without touches (Android min screen timeout is 15s, iOS is 30s) and triggers
      // visibilitychange (document.hidden), NOT a visible window.blur.
      // An active swipe/app-switch/tab-switch happens immediately after a touch (< 14s) and
      // MUST lock the exam after sev.avvisoMaxSec (10s in normale).
      const likelyMobileAutoSleep =
        isMobileDevice && source === "visibility" && idleMs >= MOBILE_AUTO_SLEEP_IDLE_MS;
      pendingLeaveStartedAt = leaveStartedAt;
      leaveIsAutoSleep = likelyMobileAutoSleep;
      lockTimerFiredForCurrentLeave = false;

      graceTimer = setTimeout(() => {
        if (lockedRef.current || (source === "blur" && isInteractingWithInAppDialogRef.current && !document.hidden)) {
          graceTimer = null;
          pendingLeaveStartedAt = null;
          leaveIsAutoSleep = false;
          return;
        }
        graceTimer = null;
        // Preserve the true departure timestamp (including the grace window) so a 10s absence
        // is measured as 10s and triggers lock right at sev.avvisoMaxSec instead of sev.avvisoMaxSec + GRACE_MS.
        leaveTimeRef.current = pendingLeaveStartedAt || (Date.now() - GRACE_MS);
        triggerInfraction(
          "abbandono_pagina",
          leaveIsAutoSleep
            ? "Possibile spegnimento schermo per inattività su dispositivo mobile"
            : reason
        );

        if (!leaveIsAutoSleep) {
          if (pageLeaveLockTimer) clearTimeout(pageLeaveLockTimer);
          const remainingMsToLock = Math.max(1000, sev.avvisoMaxSec * 1000 - GRACE_MS);
          pageLeaveLockTimer = setTimeout(() => {
            if (leaveTimeRef.current && !lockedRef.current) {
              lockTimerFiredForCurrentLeave = true;
              const elapsed = Math.max(sev.avvisoMaxSec, Math.round((Date.now() - leaveTimeRef.current) / 1000));
              setBehavior(prev => {
                const logs = [...prev.infractionsLog];
                for (let i = logs.length - 1; i >= 0; i--) {
                  if (logs[i].type === "abbandono_pagina" && logs[i].durationSeconds === undefined) {
                    logs[i] = {
                      ...logs[i],
                      durationSeconds: elapsed,
                      severity: "grave",
                      details: (logs[i].details || "") + ` (${elapsed}s fuori app)`,
                    };
                    break;
                  }
                }
                return {
                  ...prev,
                  tabSwitches: prev.tabSwitches + 1,
                  infractionsLog: logs,
                };
              });
              applyExamLockRef.current(`Assenza prolungata dalla pagina di ${elapsed}s`);
            }
          }, remainingMsToLock);
        }
      }, GRACE_MS);
    };

    const cancelLeave = () => {
      if (graceTimer) {
        clearTimeout(graceTimer);
        graceTimer = null;
        pendingLeaveStartedAt = null;
        leaveIsAutoSleep = false;
        lockTimerFiredForCurrentLeave = false;
      }
      if (pageLeaveLockTimer) {
        clearTimeout(pageLeaveLockTimer);
        pageLeaveLockTimer = null;
      }
      // Re-acquire screen wake lock on return (mobile OSes drop it on any dim/switch)
      requestScreenWakeLock();
      handleReturn();
    };

    const handleLeave = (reason: string, source: "visibility" | "blur") => {
      scheduleLeave(reason, source);
    };

    const handleReturn = () => {
      if (leaveTimeRef.current) {
        const duration = Math.round((Date.now() - leaveTimeRef.current) / 1000);
        const wasAutoSleep = leaveIsAutoSleep;
        const alreadyLockedByTimer = lockTimerFiredForCurrentLeave;
        leaveTimeRef.current = null;
        pendingLeaveStartedAt = null;
        leaveIsAutoSleep = false;
        lockTimerFiredForCurrentLeave = false;
        if (pageLeaveLockTimer) {
          clearTimeout(pageLeaveLockTimer);
          pageLeaveLockTimer = null;
        }

        // Two-tier severity: brief absences are mild warnings (log only),
        // absences >= sev.avvisoMaxSec (e.g. 10s) are grave violations (counter++ + exam lock),
        // except genuine mobile inactivity screen auto-sleep (>= 14s idle before screen off).
        const isGrave = duration >= sev.avvisoMaxSec;
        if (!alreadyLockedByTimer) {
          const countsAsViolation = isGrave && !wasAutoSleep;
          setBehavior(prev => {
            const logs = [...prev.infractionsLog];
            for (let i = logs.length - 1; i >= 0; i--) {
              if (logs[i].type === "abbandono_pagina" && logs[i].durationSeconds === undefined) {
                logs[i] = {
                  ...logs[i],
                  durationSeconds: duration,
                  severity: countsAsViolation ? "grave" : "lieve",
                  details:
                    (logs[i].details || "") +
                    (wasAutoSleep
                      ? " (schermo spento per inattività su mobile: nessuna penalità contatore)"
                      : isGrave
                      ? ""
                      : " (avviso lieve: assenza breve, senza penalità contatore)"),
                };
                break;
              }
            }
            return {
              ...prev,
              tabSwitches: countsAsViolation ? prev.tabSwitches + 1 : prev.tabSwitches,
              infractionsLog: logs,
            };
          });

          if (isGrave) {
            if (wasAutoSleep) {
              setInfractionToastMsg(
                `📱 Schermo riattivato dopo ${duration}s di inattività: evento annotato nel log docente, puoi continuare la prova.`
              );
            } else if (!lockedRef.current) {
              applyExamLockRef.current(`Assenza dalla pagina di ${duration}s`);
            }
          }
        } else if (duration > sev.avvisoMaxSec) {
          // Update the already-logged grave entry with the actual total away duration without double-counting tabSwitches
          setBehavior(prev => {
            const logs = [...prev.infractionsLog];
            for (let i = logs.length - 1; i >= 0; i--) {
              if (logs[i].type === "abbandono_pagina" && logs[i].severity === "grave") {
                if ((logs[i].durationSeconds || 0) < duration) {
                  logs[i] = {
                    ...logs[i],
                    durationSeconds: duration,
                  };
                }
                break;
              }
            }
            return { ...prev, infractionsLog: logs };
          });
        }
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        handleLeave("Cambio scheda o finestra minimizzata", "visibility");
      } else {
        cancelLeave();
      }
    };

    // Window Blur (Crucial for split-screen or dual monitors on desktop PC!)
    const handleWindowBlur = () => {
      if (lockedRef.current) return;
      // If document still actually has focus (e.g. internal click/focus shift)
      if (typeof document !== "undefined" && document.hasFocus && document.hasFocus()) return;

      const isDualScreenOrTiled = !document.hidden && document.visibilityState === "visible";
      if (isDualScreenOrTiled) {
        // Ignore transient focus loss from in-app dialog transitions or OS-native form pickers
        // (<select> dropdowns, <input type="date|time|datetime-local">) while the tab stays visible.
        if (isInteractingWithInAppDialogRef.current) return;
        if (isNativeFormPickerElement(document.activeElement as any)) return;
        handleLeave("Click su secondo monitor o applicazione affiancata (perdita del focus visivo)", "blur");
      } else {
        handleLeave("Perdita focus finestra (interazione con altra app affiancata o barra di sistema)", "blur");
      }
    };

    const handleWindowFocus = () => {
      cancelLeave();
    };

    // Fullscreen change listener
    const handleFullscreenChange = () => {
      if (lockedRef.current) return;
      if (!isAppFullScreen()) {
        // Mobile browsers exit fullscreen automatically when the phone screen sleeps or keyboard opens:
        // never hard-lock mobile devices on fullscreen exit.
        if (isMobileDevice) {
          setIsFullscreenBlocked(false);
          return;
        }
        setIsFullscreenBlocked(true);
        if (!fullscreenExitTimeRef.current) {
          fullscreenExitTimeRef.current = Date.now();
        }
        triggerInfraction("uscita_schermo_intero", "Uscita dalla modalità a schermo intero su PC o monitor");

        // Arm preset-aligned timer: se l'uscita supera sev.avvisoMaxSec, la prova si blocca e serve lo sblocco del docente
        const maxFsSec = sev.avvisoMaxSec;
        if (fullscreenLockTimerRef.current) {
          clearTimeout(fullscreenLockTimerRef.current);
        }
        fullscreenLockTimerRef.current = setTimeout(() => {
          if (!isAppFullScreen() && fullscreenExitTimeRef.current && !lockedRef.current) {
            const currentDur = Math.max(maxFsSec, Math.round((Date.now() - fullscreenExitTimeRef.current) / 1000));
            setBehavior(prev => {
              const logs = [...prev.infractionsLog];
              for (let i = logs.length - 1; i >= 0; i--) {
                if (logs[i].type === "uscita_schermo_intero" && logs[i].durationSeconds === undefined) {
                  logs[i] = {
                    ...logs[i],
                    durationSeconds: currentDur,
                    details: `Uscita dalla modalità a schermo intero superiore a ${maxFsSec}s (${currentDur}s)`,
                  };
                  break;
                }
              }
              return { ...prev, infractionsLog: logs };
            });
            applyExamLockRef.current(`Uscita da schermo intero superiore a ${maxFsSec}s (${currentDur}s fuori schermo)`);
          }
        }, maxFsSec * 1000);

        // The exam must always go back to fullscreen: try immediately.
        // Chrome allows a programmatic re-entry right after an exit;
        // if refused, the dedicated blocking overlay captures the next user gesture.
        void requestAppFullScreen().then(() => {
          if (isAppFullScreen()) {
            setIsFullscreenBlocked(false);
            closeFullscreenExit();
          }
        });
      } else {
        setIsFullscreenBlocked(false);
        closeFullscreenExit();
      }
    };

    const handlePaste = (e: ClipboardEvent) => {
      e.preventDefault();
      triggerInfraction("copia_incolla", "Tentativo di incollare testo disattivato. Scrivi le tue risposte manualmente.");
    };

    const handleBeforeInput = (e: Event) => {
      const inputEv = e as InputEvent;
      if (shouldBlockBeforeInputType(inputEv?.inputType)) {
        e.preventDefault();
        triggerInfraction(
          "copia_incolla",
          inputEv.inputType === "insertFromDrop"
            ? "Tentativo di trascinamento testo dall'esterno (Drag & Drop)"
            : "Tentativo di incollare testo disattivato. Scrivi le tue risposte manualmente."
        );
      }
    };

    const handleCopy = (e: ClipboardEvent) => {
      const selection = typeof window !== "undefined" && typeof window.getSelection === "function" ? window.getSelection() : null;
      if (!isCopyCutStrictlyInsideEditable(e.target, selection)) {
        e.preventDefault();
        triggerInfraction("copia_incolla", "Tentativo di copiare il testo della prova o delle domande");
      }
    };

    const handleCut = (e: ClipboardEvent) => {
      const selection = typeof window !== "undefined" && typeof window.getSelection === "function" ? window.getSelection() : null;
      if (!isCopyCutStrictlyInsideEditable(e.target, selection)) {
        e.preventDefault();
      }
    };

    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
      triggerInfraction("copia_incolla", "Tentativo di trascinamento testo dall'esterno (Drag & Drop)");
    };

    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
    };

    const handleContextMenu = (e: MouseEvent) => {
      // Block context menu everywhere to prevent right-click Paste/Copy,
      // but only log a right-click infraction outside student answer inputs.
      const target = e.target as HTMLElement | null;
      const inField = !!target?.closest?.('input, textarea, [contenteditable="true"]');
      e.preventDefault();
      if (!inField) {
        triggerInfraction("tasto_destro");
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // While the exam is hard-locked, block all keyboard input so focused fields/buttons behind the overlay cannot be used
      if (lockedRef.current) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      const isCmdOrCtrl = e.ctrlKey || e.metaKey;

      // 1. DevTools & Source inspection
      const isInspector = e.key === "F12" || 
        (isCmdOrCtrl && e.shiftKey && ["I", "J", "C"].includes(e.key.toUpperCase())) ||
        (isCmdOrCtrl && e.key.toLowerCase() === "u");
      
      if (isInspector) {
        e.preventDefault();
        triggerInfraction("tasto_vietato", "Tentativo di apertura strumenti sviluppatore o ispezione codice");
        return;
      }

      // 2. Prevent page reload (F5, Ctrl+R, Cmd+R, Ctrl+Shift+R)
      if (e.key === "F5" || (isCmdOrCtrl && e.key.toLowerCase() === "r")) {
        e.preventDefault();
        setInfractionToastMsg("Ricaricamento pagina bloccato durante la prova. Le tue risposte sono salvate automaticamente.");
        return;
      }

      // 3. Prevent print & save page (Ctrl+P, Ctrl+S, Cmd+P, Cmd+S)
      if (isCmdOrCtrl && (e.key.toLowerCase() === "p" || e.key.toLowerCase() === "s")) {
        e.preventDefault();
        triggerInfraction("tasto_vietato", `Scorciatoia vietata (${e.ctrlKey ? "Ctrl" : "Cmd"}+${e.key.toUpperCase()})`);
        return;
      }

      // 4. Prevent browser history, downloads, bookmarks (Ctrl+H, Ctrl+J, Ctrl+D)
      if (isCmdOrCtrl && ["h", "j", "d"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        triggerInfraction("tasto_vietato", `Scorciatoia browser intercettata (${e.ctrlKey ? "Ctrl" : "Cmd"}+${e.key.toUpperCase()})`);
        return;
      }

      // 5. Fullscreen toggle shortcut F11
      if (e.key === "F11") {
        e.preventDefault();
        void requestAppFullScreen().then(() => {
          if (isAppFullScreen()) setIsFullscreenBlocked(false);
        });
        return;
      }

      // 6. Prevent browser navigation shortcuts (Alt + Left/Right)
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Left" || e.key === "Right")) {
        e.preventDefault();
        return;
      }

      // 7. Prevent accidental Backspace navigation outside text inputs
      if (e.key === "Backspace") {
        const target = e.target as HTMLElement | null;
        const inField = !!target?.closest?.('input, textarea, [contenteditable="true"]');
        if (!inField) {
          e.preventDefault();
        }
      }
    };

    // Prevent accidental tab closure or browser window close
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "La prova d'esame è in corso. Se esci o chiudi la finestra la sessione verrà segnalata e bloccata.";
      return e.returnValue;
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    document.addEventListener("paste", handlePaste);
    document.addEventListener("beforeinput", handleBeforeInput, true);
    document.addEventListener("copy", handleCopy);
    document.addEventListener("cut", handleCut);
    document.addEventListener("drop", handleDrop);
    document.addEventListener("dragover", handleDragOver);
    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("keydown", handleKeyDown);

    // Track active user interaction to distinguish intentional mobile app-switch from
    // prolonged inactivity screen auto-sleep, and keep mobile screen awake via Wake Lock.
    const markUserInteraction = () => {
      lastUserInteractionAtRef.current = Date.now();
    };
    const handleWakeLockGesture = () => {
      lastUserInteractionAtRef.current = Date.now();
      if (wakeLockRef.current && !wakeLockRef.current.released) return;
      if (Date.now() - lastWakeLockAttemptRef.current < 15_000) return;
      requestScreenWakeLock();
    };
    requestScreenWakeLock();
    window.addEventListener("pointerdown", handleWakeLockGesture, { passive: true });
    window.addEventListener("touchstart", handleWakeLockGesture, { passive: true });
    window.addEventListener("scroll", markUserInteraction, { passive: true });
    document.addEventListener("input", markUserInteraction, { passive: true });
    document.addEventListener("keydown", markUserInteraction, { passive: true });

    return () => {
      if (graceTimer) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }
      if (pageLeaveLockTimer) {
        clearTimeout(pageLeaveLockTimer);
        pageLeaveLockTimer = null;
      }
      // Reset transient departure refs so effect re-runs (e.g. severityPreset sync)
      // never leave scheduleLeave permanently stuck.
      leaveTimeRef.current = null;
      fullscreenExitTimeRef.current = null;
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
      document.removeEventListener("paste", handlePaste);
      document.removeEventListener("beforeinput", handleBeforeInput, true);
      document.removeEventListener("copy", handleCopy);
      document.removeEventListener("cut", handleCut);
      document.removeEventListener("drop", handleDrop);
      document.removeEventListener("dragover", handleDragOver);
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handleWakeLockGesture);
      window.removeEventListener("touchstart", handleWakeLockGesture);
      window.removeEventListener("scroll", markUserInteraction);
      document.removeEventListener("input", markUserInteraction);
      document.removeEventListener("keydown", markUserInteraction);
      
      if (fullscreenLockTimerRef.current) {
        clearTimeout(fullscreenLockTimerRef.current);
        fullscreenLockTimerRef.current = null;
      }
      if (wakeLockRef.current) {
        wakeLockRef.current.release()
          .catch(() => {})
          .finally(() => { wakeLockRef.current = null; });
      }
    };
  }, [isExamActive, severityPreset, requestScreenWakeLock]);

  // "Always fullscreen" guard: while the exam is active, the student's first
  // tap or key press brings the exam back to fullscreen. Browsers refuse a
  // programmatic fullscreen request without a user gesture, so if the instant
  // re-entry attempt fails, this gesture-based catch-all guarantees recovery.
  useEffect(() => {
    if (!isExamActive) return;
    const regain = () => {
      if (!isAppFullScreen() && !isAppleMobile()) {
        void requestAppFullScreen().then(() => {
          if (isAppFullScreen()) {
            setIsFullscreenBlocked(false);
          }
        });
      }
    };
    document.addEventListener("pointerdown", regain, true);
    document.addEventListener("keydown", regain, true);
    return () => {
      document.removeEventListener("pointerdown", regain, true);
      document.removeEventListener("keydown", regain, true);
    };
  }, [isExamActive]);

  // Exam Countdown clock setup
  useEffect(() => {
    if (!isExamActive) {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      warn5MinShownRef.current = false;
      warn1MinShownRef.current = false;
      return;
    }

    warn5MinShownRef.current = false;
    warn1MinShownRef.current = false;
    startTimeRef.current = Date.now();

    const unlockAudioOnGesture = () => {
      primeExamAlertAudio();
    };
    window.addEventListener("pointerdown", unlockAudioOnGesture, { passive: true });
    window.addEventListener("keydown", unlockAudioOnGesture, { passive: true });

    const computeCurrentGate = (nowMs: number) => {
      const joinedKey = `${(latestPinRef.current || sessionPin || "").trim().toUpperCase()}|${user?.email || ""}`;
      return computeEarlySubmitGate({
        enabled: enforceMinSubmitTimeSession,
        expiryTime,
        baseSessionExpiryMs: initialBaseSessionExpiryMsRef.current || lastBaseSessionExpiryMsRef.current || null,
        sessionCreatedAt,
        studentStartedAtIso: examStartedAtIso || joinedAtBySessionRef.current[joinedKey] || null,
        nowMs,
      });
    };

    const tickCountdown = () => {
      const now = Date.now() + serverClockOffsetMsRef.current;
      const nextGate = computeCurrentGate(now);

      if (expiryTime) {
        const target = parseExamExpiryMs(expiryTime, now);

        if (target === null) {
          // Fallback to elapsed counter if invalid date
          elapsedRef.current = Math.floor((Date.now() - startTimeRef.current) / 1000);
          const min = String(Math.floor(elapsedRef.current / 60)).padStart(2, "0");
          const sec = String(elapsedRef.current % 60).padStart(2, "0");
          timerUiStore.update({
            earlySubmitGate: nextGate,
            remainingTimeText: `⏱️ In corso: ${min}:${sec}`,
            timerUrgent: false,
          });
          return;
        }

        const diff = target - now;

        if (diff <= 0) {
          if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
          timerUiStore.update({
            earlySubmitGate: nextGate,
            remainingTimeText: "⏱️ Tempo Scaduto!",
            timerUrgent: true,
          });
          setIsExamActive(false);

          const expirySoundKey = `${(latestPinRef.current || sessionPin || "").trim().toUpperCase()}|${expiryTime}`;
          if (expirySoundPlayedForRef.current !== expirySoundKey) {
            expirySoundPlayedForRef.current = expirySoundKey;
            void playExamExpirySound();
          }

          // Persist local & cloud draft immediately before automatic submission
          saveDraft(latestPinRef.current, latestAnswersRef.current);
          void syncLiveProgressRef.current("self_evaluating", {
            pin: latestPinRef.current,
            answers: latestAnswersRef.current,
          });

          // Automatically submit and calculate grade on expiry so no student remains ungraded / N.V.
          if (autoExpiredSubmittedForRef.current !== expirySoundKey) {
            autoExpiredSubmittedForRef.current = expirySoundKey;
            void handleFinalSubmitRef.current?.({ autoExpired: true });
          }
          return;
        }

        const totalSeconds = Math.floor(diff / 1000);
        if (totalSeconds <= 300 && totalSeconds > 60 && !warn5MinShownRef.current) {
          warn5MinShownRef.current = true;
          setInfractionToastMsg("⏳ Attenzione: mancano 5 minuti al termine della sessione.");
        } else if (totalSeconds <= 60 && totalSeconds > 0 && !warn1MinShownRef.current) {
          warn1MinShownRef.current = true;
          setInfractionToastMsg("⚠️ Ultimo minuto rimasto! Controlla le risposte prima dello scadere del tempo.");
        }

        const hours = Math.floor(totalSeconds / 3600);
        const min = Math.floor((totalSeconds % 3600) / 60);
        const sec = totalSeconds % 60;

        let timeStr = "";
        if (hours > 0) timeStr += `${hours}:`;
        timeStr += `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;

        timerUiStore.update({
          earlySubmitGate: nextGate,
          remainingTimeText: `⏳ Fine tra: ${timeStr}`,
          timerUrgent: min < 5 && hours === 0,
        });
      } else {
        elapsedRef.current = Math.floor((Date.now() - startTimeRef.current) / 1000);
        const min = String(Math.floor(elapsedRef.current / 60)).padStart(2, "0");
        const sec = String(elapsedRef.current % 60).padStart(2, "0");
        timerUiStore.update({
          earlySubmitGate: nextGate,
          remainingTimeText: `⏱️ In corso: ${min}:${sec}`,
          timerUrgent: false,
        });
      }
    };

    tickCountdown();
    timerIntervalRef.current = setInterval(tickCountdown, 1000);

    return () => {
      window.removeEventListener("pointerdown", unlockAudioOnGesture);
      window.removeEventListener("keydown", unlockAudioOnGesture);
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [isExamActive, expiryTime, sessionCreatedAt, examStartedAtIso, sessionPin, user?.email, enforceMinSubmitTimeSession]);

  const getCurrentEarlySubmitGate = () => {
    const joinedKey = `${(latestPinRef.current || sessionPin || "").trim().toUpperCase()}|${user?.email || ""}`;
    return computeEarlySubmitGate({
      enabled: enforceMinSubmitTimeSessionRef.current,
      expiryTime,
      baseSessionExpiryMs: initialBaseSessionExpiryMsRef.current || lastBaseSessionExpiryMsRef.current || null,
      sessionCreatedAt,
      studentStartedAtIso: examStartedAtIso || joinedAtBySessionRef.current[joinedKey] || null,
      nowMs: Date.now() + serverClockOffsetMsRef.current,
    });
  };

  // Helper to check if exam is expired
  const isTimeCurrentlyExpired = () => {
    const now = Date.now() + serverClockOffsetMsRef.current;
    const target = parseExamExpiryMs(expiryTime, now);
    if (target === null) return false;
    return now > target;
  };

  const handleStartExam = async () => {
    const declaredClass =
      normalizeClassLabel(studentClassInput) ||
      normalizeClassLabel(initialStudentClass) ||
      normalizeClassLabel(user?.studentClass) ||
      extractClassFromStudentName(user?.displayName);
    if (!declaredClass || declaredClass.length < 2) {
      setAppAlert({
        msg: "⚠️ Devi indicare e dichiarare obbligatoriamente la tua Classe / Sezione di appartenenza (es. 3A, 4B INF) prima di avviare la prova.",
      });
      return;
    }
    if (sessionRestrictClasses && sessionAllowedClasses.length > 0 && !sessionAllowedClasses.includes(declaredClass)) {
      setAppAlert({
        msg: `⛔ Accesso non consentito alla classe "${declaredClass}".\n\nIl docente ha ristretto questa prova alle sole classi: ${sessionAllowedClasses.join(", ")}.\n\nSeleziona o correggi la tua classe di appartenenza prima di iniziare.`,
      });
      return;
    }
    saveScopedStudentClass(user?.email, declaredClass, undefined, undefined, sharedPcActive);

    // 1. Check if screen is split before starting
    const currentStatus = detectSplitScreenStatus();
    setSplitScreenInfo(currentStatus);

    if (currentStatus.isSplit) {
      const timeStr = new Date().toLocaleTimeString("it-IT");
      const infraction: Infraction = {
        time: timeStr,
        type: "schermo_diviso",
        details: currentStatus.reason || "Tentativo di avvio del test con schermo diviso / multi-finestra attivo"
      };

      setBehavior(prev => ({
        ...prev,
        splitScreenAttempts: (prev.splitScreenAttempts || 0) + 1,
        infractionsLog: [...prev.infractionsLog, infraction]
      }));

      setAppAlert({ msg: `⚠️ VIOLAZIONE INTEGRITÀ RILEVATA: SCHERMO DIVISO ATTIVO!\n\n${currentStatus.reason || "È stata rilevata la modalità split-screen / multi-finestra con un'altra app aperta."}\n\nÈ severamente vietato svolgere l'esame affiancando altre applicazioni (es. WhatsApp, app di messaggistica, browser).\n\nPer sbloccare e iniziare la prova devi prima chiudere l'altra applicazione ed espandere questa schermata a tutto schermo.\n\nIl tentativo di inizio con schermo diviso è stato registrato nel log d'esame per il docente.` });
      return;
    }

    // 2. Request browser full screen (best-effort on mobile phones, enforced on desktop PCs)
    const fsOk = await requestAppFullScreen();
    if (!fsOk && !isMobileTouchDevice()) {
      if (!isAppFullScreen()) {
        setIsFullscreenBlocked(true);
      }
    } else {
      setIsFullscreenBlocked(false);
    }

    // 3. Acquire screen wake lock & prime Web Audio expiry chime inside the user click gesture
    requestScreenWakeLock();
    primeExamAlertAudio();

    const startedAtIso = new Date(Date.now() + serverClockOffsetMsRef.current).toISOString();
    setExamStartedAtIso((prev) => prev || startedAtIso);
    expirySoundPlayedForRef.current = null;

    setIsExamActive(true);
    setActiveScreen("exam-space");
    syncLiveProgress("in_progress");
    saveStudentScopedStorageItem(
      "active_student_session",
      JSON.stringify({
        pin: sessionPin,
        sessionRunId,
        startedAt: startedAtIso
      }),
      sharedPcActive
    );
  };

  // MCQ handler
  const handleSelectMC = (qId: string, optIndex: number) => {
    if (!isExamActive || isTimeCurrentlyExpired()) {
      setAppAlert({ msg: "⚠️ Impossibile modificare le risposte: il tempo d'esame è scaduto o inattivo." });
      return;
    }
    const updatedAnswers = {
      ...answers,
      mc: { ...answers.mc, [qId]: optIndex }
    };
    setAnswers(updatedAnswers);
    saveDraft(sessionPin, updatedAnswers);
  };

  // Text inputs handlers
  const handleInputOE = (qId: string, val: string) => {
    if (!isExamActive || isTimeCurrentlyExpired()) return;
    const updatedAnswers = {
      ...answers,
      oe: { ...answers.oe, [qId]: val }
    };
    setAnswers(updatedAnswers);
    saveDraft(sessionPin, updatedAnswers);
  };

  const handleInputFib = (fibId: string, val: string) => {
    if (!isExamActive || isTimeCurrentlyExpired()) return;
    const updatedAnswers = {
      ...answers,
      wbFib: { ...answers.wbFib, [fibId]: val }
    };
    setAnswers(updatedAnswers);
    saveDraft(sessionPin, updatedAnswers);
  };

  const handleInputRq = (rqId: string, val: string) => {
    if (!isExamActive || isTimeCurrentlyExpired()) return;
    const updatedAnswers = {
      ...answers,
      wbRq: { ...answers.wbRq, [rqId]: val }
    };
    setAnswers(updatedAnswers);
    saveDraft(sessionPin, updatedAnswers);
  };

  // Verify that student answered everything and return structured missing items list
  const getMissingQuestions = (): MissingQuestionItem[] => {
    const missing: MissingQuestionItem[] = [];

    if (examType === "quiz") {
      const mcList = collectExamMultipleChoice(examData);
      const oeList = collectQuizOpenEnded(examData);
      const hasExplicitRequiredFlags = [...mcList, ...oeList].some(
        (item: any) => typeof item?.required === "boolean"
      );
      const isOptionalFormQuestion = (item: any) =>
        hasExplicitRequiredFlags && item?.required === false;

      mcList.forEach((q: any, idx: number) => {
        if (isOptionalFormQuestion(q)) return;
        if (!hasMcAnswer(answers.mc?.[q.id])) {
          missing.push({
            id: q.id || `mc_${idx}`,
            label: `Domanda ${idx + 1}`,
            type: "mc",
            domandaTipoLabel: String(q?.choiceType || "").toUpperCase() === "DROP_DOWN" ? "Elenco a discesa" : "Scelta multipla",
            domandaText: q.question || "",
            ...(q.sectionTitle ? { sectionTitle: q.sectionTitle } : {}),
            anchorId: `q_mc_${q.id || idx}`,
          });
        }
      });

      oeList.forEach((q: any, idx: number) => {
        if (isOptionalFormQuestion(q)) return;
        const val = answers.oe[q.id] || "";
        const gridRows: string[] = Array.isArray(q?.grid?.rows) ? q.grid.rows : [];
        const gridCols: string[] = Array.isArray(q?.grid?.columns) ? q.grid.columns : [];
        const choiceOpts: string[] = Array.isArray(q?.choice?.options) ? q.choice.options : [];

        if (gridRows.length > 0 && gridCols.length > 0) {
          const parsedGrid = parseGridAnswerText(val, gridRows, gridCols);
          const answeredCount = Object.keys(parsedGrid).length;
          if (answeredCount < gridRows.length) {
            const missingRows = gridRows.length - answeredCount;
            missing.push({
              id: q.id || `oe_${idx}`,
              label: `Griglia ${mcList.length + idx + 1}`,
              type: "oe",
              domandaTipoLabel:
                answeredCount > 0
                  ? `Griglia (mancano ${missingRows}/${gridRows.length} righe)`
                  : `Griglia (${gridRows.length} righe)`,
              domandaText: q.question || "",
              ...(q.sectionTitle ? { sectionTitle: q.sectionTitle } : {}),
              anchorId: `q_oe_${q.id || idx}`,
            });
          }
          return;
        }

        if (choiceOpts.length > 0) {
          const cType: ExamChoiceType =
            String(q?.choice?.type || "").toUpperCase() === "CHECKBOX"
              ? "CHECKBOX"
              : String(q?.choice?.type || "").toUpperCase() === "DROP_DOWN"
              ? "DROP_DOWN"
              : "RADIO";
          const parsedChoice = parseChoiceAnswerText(val, choiceOpts, cType, q?.choice?.hasOther === true);
          const hasSelection =
            parsedChoice.selected.length > 0 ||
            (parsedChoice.otherSelected && parsedChoice.otherText.trim().length > 0);
          if (!hasSelection) {
            missing.push({
              id: q.id || `oe_${idx}`,
              label: `Domanda ${mcList.length + idx + 1}`,
              type: "oe",
              domandaTipoLabel:
                cType === "CHECKBOX"
                  ? "Caselle di controllo"
                  : cType === "DROP_DOWN"
                  ? "Elenco a discesa"
                  : "Scelta multipla",
              domandaText: q.question || "",
              ...(q.sectionTitle ? { sectionTitle: q.sectionTitle } : {}),
              anchorId: `q_oe_${q.id || idx}`,
            });
          }
          return;
        }

        if (!val.trim()) {
          const tipoLabel =
            q?.scale && Number.isFinite(Number(q.scale.low))
              ? "Scala"
              : q?.inputType === "date" || q?.inputType === "datetime"
              ? "Data"
              : q?.inputType === "time"
              ? "Ora"
              : q?.shortAnswer === true
              ? "Risposta breve"
              : "Domanda aperta";
          missing.push({
            id: q.id || `oe_${idx}`,
            label: `${tipoLabel} ${mcList.length + idx + 1}`,
            type: "oe",
            domandaTipoLabel: tipoLabel,
            domandaText: q.question || "",
            ...(q.sectionTitle ? { sectionTitle: q.sectionTitle } : {}),
            anchorId: `q_oe_${q.id || idx}`,
          });
        }
      });

      const rqList = examData?.reflectionQuestions || [];
      rqList.forEach((q: any, idx: number) => {
        const val = (answers.oe[q.id] || answers.wbRq[q.id] || "").trim();
        if (!val) {
          missing.push({
            id: q.id || `rq_${idx}`,
            label: `Riflessione Critica ${mcList.length + oeList.length + idx + 1}`,
            type: "wbRq",
            domandaTipoLabel: "Riflessione critica",
            domandaText: q.question || "",
            anchorId: `q_rq_${q.id || idx}`,
          });
        }
      });
    } else {
      // Workbook structure
      // 1. Root level items if present
      const rootMc = examData?.multipleChoice || [];
      rootMc.forEach((q: any, idx: number) => {
        if (!hasMcAnswer(answers.mc?.[q.id])) {
          missing.push({
            id: q.id || `root_mc_${idx}`,
            label: `Quesito Generale ${idx + 1}`,
            type: "mc",
            domandaTipoLabel: "Scelta multipla",
            domandaText: q.question || "",
            anchorId: `wb_root_mc_${q.id || idx}`,
          });
        }
      });

      let fibIdx = 1;
      let rqIdx = 1;

      const rootFib = examData?.fillInTheBlank || [];
      rootFib.forEach((f: any, fIdx: number) => {
        if (!(answers.wbFib[f.id] || "").trim()) {
          missing.push({
            id: f.id || `root_fib_${fIdx}`,
            label: `Termine da inserire #${fibIdx}`,
            type: "wbFib",
            domandaTipoLabel: "Completamento testo",
            domandaText: f.clue ? `Indizio: "${f.clue}"` : (f.sentence ? f.sentence.slice(0, 90) + "..." : "Termine mancante"),
            anchorId: `wb_root_fib_${f.id || fIdx}`,
          });
        }
        fibIdx++;
      });

      const rootRq = examData?.reflectionQuestions || [];
      rootRq.forEach((r: any, rIdx: number) => {
        if (!(answers.wbRq[r.id] || answers.oe[r.id] || "").trim()) {
          missing.push({
            id: r.id || `root_rq_${rIdx}`,
            label: `Riflessione critica #${rqIdx}`,
            type: "wbRq",
            domandaTipoLabel: "Riflessione critica",
            domandaText: r.question || "",
            anchorId: `wb_root_rq_${r.id || rIdx}`,
          });
        }
        rqIdx++;
      });

      // 2. Sections
      const sections = examData?.sections || [];

      sections.forEach((sec: any, sIdx: number) => {
        const secTitle = sec.title || `Sezione ${sIdx + 1}`;

        (sec.fillInTheBlank || []).forEach((f: any, fIdx: number) => {
          if (!(answers.wbFib[f.id] || "").trim()) {
            missing.push({
              id: f.id || `fib_${sIdx}_${fIdx}`,
              label: `Termine da inserire #${fibIdx}`,
              type: "wbFib",
              domandaTipoLabel: "Completamento testo",
              domandaText: f.clue ? `Indizio: "${f.clue}"` : (f.sentence ? f.sentence.slice(0, 90) + "..." : "Termine mancante"),
              sectionTitle: secTitle,
              anchorId: `wb_sec_${sIdx}_fib_${f.id || fIdx}`,
            });
          }
          fibIdx++;
        });

        (sec.multipleChoice || []).forEach((q: any, mIdx: number) => {
          if (!hasMcAnswer(answers.mc?.[q.id])) {
            missing.push({
              id: q.id || `mc_${sIdx}_${mIdx}`,
              label: `Quesito a scelta multipla #${mIdx + 1}`,
              type: "mc",
              domandaTipoLabel: "Scelta multipla",
              domandaText: q.question || "",
              sectionTitle: secTitle,
              anchorId: `wb_sec_${sIdx}_mc_${q.id || mIdx}`,
            });
          }
        });

        (sec.reflectionQuestions || []).forEach((r: any, rIdx: number) => {
          if (!(answers.wbRq[r.id] || answers.oe[r.id] || "").trim()) {
            missing.push({
              id: r.id || `rq_${sIdx}_${rIdx}`,
              label: `Riflessione critica #${rqIdx}`,
              type: "wbRq",
              domandaTipoLabel: "Riflessione critica",
              domandaText: r.question || "",
              sectionTitle: secTitle,
              anchorId: `wb_sec_${sIdx}_rq_${r.id || rIdx}`,
            });
          }
          rqIdx++;
        });
      });
    }

    return missing;
  };

  const dialogGraceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (dialogGraceTimerRef.current) clearTimeout(dialogGraceTimerRef.current);
    };
  }, []);

  const scheduleDialogInteractionEnd = (delayMs: number) => {
    if (dialogGraceTimerRef.current) clearTimeout(dialogGraceTimerRef.current);
    dialogGraceTimerRef.current = setTimeout(() => {
      dialogGraceTimerRef.current = null;
      isInteractingWithInAppDialogRef.current = false;
    }, delayMs);
  };

  const handleCloseMissingModal = () => {
    setShowMissingQuestionsModal(false);
    isInteractingWithInAppDialogRef.current = true;
    scheduleDialogInteractionEnd(1000);
  };

  const handleJumpToMissingQuestion = (anchorId: string) => {
    setShowMissingQuestionsModal(false);
    isInteractingWithInAppDialogRef.current = true;
    scheduleDialogInteractionEnd(1200);
    setTimeout(() => {
      const el = document.getElementById(anchorId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("ring-4", "ring-amber-400", "ring-offset-2", "ring-offset-slate-900", "shadow-amber-500/30", "transition-all", "duration-500");
        setTimeout(() => {
          el.classList.remove("ring-4", "ring-amber-400", "ring-offset-2", "ring-offset-slate-900", "shadow-amber-500/30");
        }, 4000);
        const inputEl = el.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
        if (inputEl) {
          inputEl.focus();
        }
      }
    }, 150);
  };

  const handleSubmitQuizPrompt = () => {
    if (lockedRef.current) return;
    const gate = getCurrentEarlySubmitGate();
    timerUiStore.update({ earlySubmitGate: gate });
    if (gate.locked) {
      setAppAlert({
        msg: `🔒 Consegna anticipata non ancora consentita.\n\nPer consegnare la verifica deve essere trascorso almeno il ${gate.minPercent}% del tempo previsto (attualmente ${gate.elapsedPercent}%).\n\nLa consegna si sbloccherà tra ${gate.remainingLockLabel}${gate.unlockAtTimeLabel ? ` (alle ore ${gate.unlockAtTimeLabel})` : ""}. Approfitta di questo tempo per rileggere con attenzione tutte le risposte: la bozza è già salvata automaticamente.`,
      });
      return;
    }
    const missing = getMissingQuestions();
    if (missing.length > 0) {
      // Short focus-transition grace only (1.2s), NEVER disabling anti-cheat while the modal sits open.
      isInteractingWithInAppDialogRef.current = true;
      scheduleDialogInteractionEnd(1200);
      setMissingQuestionsList(missing);
      setShowMissingQuestionsModal(true);
      return;
    }
    isInteractingWithInAppDialogRef.current = false;
    stopSpeech();
    setActiveScreen("self-assessment");
    syncLiveProgress("self_evaluating");
  };

  // Persists an already-evaluated submission to Cloud Firestore with retries and
  // timeout protection. Local draft & rescue data are ONLY cleared after Cloud
  // confirms persistence so a transient Wi-Fi drop never loses a graded exam.
  const persistEvaluatedSubmissionToCloud = async (rescue: any, finalEval: Evaluation): Promise<boolean> => {
    const { persistEvaluatedSubmissionToCloudOnDemand } = await import("../utils/studentEvalSubmit");
    return persistEvaluatedSubmissionToCloudOnDemand({
      rescue,
      finalEval,
      user,
      sharedPcActive,
      isZeroPiiUser,
      zeroPiiCode,
      zeroPiiSessionActive: zeroPiiSessionRef.current,
      assignedFila: assignedFilaRef.current,
      resolvedStudentClass,
      mcOptionOrder: mcOptionOrderRef.current || {},
      deferSolutionsSession: deferSolutionsSessionRef.current,
      solutionsReleased: solutionsReleasedRef.current,
      allowRecoveryPlanSession: allowRecoveryPlanSessionRef.current,
      sessionPin,
      clearDraft,
      getMcOrderStorageKey,
      sendStudentRelayRequest,
      markFirestoreLiveQuotaExceeded,
      onSyncSubmitted: (override) => {
        void syncLiveProgress("submitted", override);
      },
      setDeferSolutionsSession,
      setSolutionsReleased,
      setRetryingCloudSave,
      setSavingStatus,
      setPendingCloudSave,
      setActiveSubmissionId,
    });
  };

  // Restore any un-synced offline submission saved before an accidental tab reload
  const pendingCloudRestoredRef = useRef(false);
  const autoRetryCountRef = useRef(0);

  useEffect(() => {
    if (pendingCloudRestoredRef.current || sharedPcActive) return;
    const emailKey = String(user?.email || "").trim().toLowerCase();
    if (!emailKey) return;
    pendingCloudRestoredRef.current = true;
    try {
      const raw = localStorage.getItem(`ea_pending_cloud_save_${emailKey}`);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      // Ignore entries older than 7 days
      if (parsed?.savedAt && Date.now() - Number(parsed.savedAt) > 7 * 24 * 60 * 60 * 1000) {
        localStorage.removeItem(`ea_pending_cloud_save_${emailKey}`);
        return;
      }
      if (parsed?.rescue && parsed?.finalEval) {
        setPendingCloudSave({
          rescue: parsed.rescue,
          finalEval: parsed.finalEval,
          docId: parsed.docId,
          submissionData: parsed.submissionData,
        });
        if (navigator.onLine && !isClientFirestoreQuotaCoolingDown()) {
          void persistEvaluatedSubmissionToCloud(parsed.rescue, parsed.finalEval);
        }
      }
    } catch {
      // ignore corrupted local storage payload
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.email, isSharedPc]);

  // Automatically flush any pending Cloud submission save the moment school Wi-Fi reconnects
  // and schedule bounded background retries (10s -> 25s -> 60s) when online & not quota-throttled.
  useEffect(() => {
    if (!isOnline || !pendingCloudSave || retryingCloudSave) return;
    if (isClientFirestoreQuotaCoolingDown()) return;

    const reconnectCycle = onlineReconnectCounterRef.current;
    if (reconnectCycle > 0 && reconnectCycle !== lastAutoRetryReconnectRef.current) {
      lastAutoRetryReconnectRef.current = reconnectCycle;
      autoRetryCountRef.current = 0;
      void persistEvaluatedSubmissionToCloud(pendingCloudSave.rescue, pendingCloudSave.finalEval);
      return;
    }

    const backoffDelaysMs = [10_000, 25_000, 60_000];
    if (autoRetryCountRef.current >= backoffDelaysMs.length) return;
    const delayMs = backoffDelaysMs[autoRetryCountRef.current];
    const timer = window.setTimeout(() => {
      if (!navigator.onLine || isClientFirestoreQuotaCoolingDown()) return;
      autoRetryCountRef.current += 1;
      void persistEvaluatedSubmissionToCloud(pendingCloudSave.rescue, pendingCloudSave.finalEval);
    }, delayMs);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, pendingCloudSave, retryingCloudSave]);

  // OPTIMIZATION 3: Poll evaluation queue (or consume inline fast-path result) and save permanently
  const pollJobStatusAndSave = async (
    jobId: string,
    rescue: any,
    isBackgroundResume = false,
    precomputedRawEval?: any
  ) => {
    evalPollAbortRef.current?.abort();
    const pollController = new AbortController();
    evalPollAbortRef.current = pollController;
    const { pollJobStatusAndSaveOnDemand } = await import("../utils/studentEvalSubmit");
    await pollJobStatusAndSaveOnDemand({
      jobId,
      rescue,
      isBackgroundResume,
      precomputedRawEval,
      pollSignal: pollController.signal,
      isMounted: () => mountedRef.current,
      sharedPcActive,
      setExamData,
      setActiveScreen,
      setSavingStatus,
      setEvaluation,
      setAppAlert,
      persistEvaluatedSubmissionToCloud,
    });
  };

  // Auto recovery for interrupted/crashed evaluations (or unsaved completed grades) on mount
  useEffect(() => {
    const rescued = loadStudentScopedStorageItem("active_eval_rescue", sharedPcActive);
    if (rescued) {
      try {
        const data = JSON.parse(rescued);
        if (data && (data.jobId || data.completedEval)) {
          // Discard ancient rescue tokens unless an already-graded exam is waiting for Cloud sync (keep up to 24h)
          const ageMs = Date.now() - (data.savedAt || 0);
          const maxAgeMs = data.completedEval ? 24 * 60 * 60 * 1000 : 30 * 60 * 1000;
          if (!data.savedAt || ageMs > maxAgeMs) {
            removeStudentScopedStorageItem("active_eval_rescue", sharedPcActive);
            return;
          }
          setSessionPin(data.sessionPin || "");
          setSessionRunId(data.sessionRunId || "");
          setExamType(data.examType || "quiz");
          setExamData(data.examData || null);
          setEncryptedAnswerKey(data.encryptedAnswerKey || "");
          mcOptionOrderRef.current = data.mcOptionOrder || {};
          setExpiryTime(data.expiryTime || null);
          setSessionCreatedAt(data.sessionCreatedAt || null);
          setSessionAutoRelease(!!data.autoReleaseSolutions);
          setSessionMaxExtendedExpiry(data.sessionMaxExtendedExpiry || null);
          setDeferSolutionsSession(!!data.deferSolutions);
          setSolutionsReleased(data.deferSolutions ? !!data.solutionsReleased : true);
          assignedFilaRef.current = data.assignedFila || undefined;
          setAssignedFila(data.assignedFila || undefined);
          setTeacherEmail(data.teacherEmail || "");
          setAnswers(data.answers || { mc: {}, oe: {}, wbFib: {}, wbRq: {} });
          setBehavior(data.behavior || { tabSwitches: 0, pasteAttempts: 0, rightClicks: 0, infractionsLog: [] });
          setStudentSelfGrade(data.studentSelfGrade || "");
          if (data.studentClass) {
            const rescuedCls = normalizeClassLabel(data.studentClass);
            if (rescuedCls) setStudentClassInput(rescuedCls);
          }

          if (data.completedEval) {
            // Evaluation already succeeded before refresh/drop: show results immediately
            // and retry Cloud Firestore persistence without calling AI again!
            setEvaluation(data.completedEval);
            setActiveScreen("results");
            void persistEvaluatedSubmissionToCloud(data, data.completedEval);
            return;
          }

          setActiveScreen("evaluating");
          pollJobStatusAndSave(data.jobId, data, true);
        }
      } catch (err) {
        console.error("[Rescue Engine] Failed to restore rescue session:", err);
        removeStudentScopedStorageItem("active_eval_rescue", sharedPcActive);
      }
    }
  }, []);

  // Real submission routine to Backend APIs
  const handleFinalSubmit = async (options?: { autoExpired?: boolean; autoRetryAttempt?: number }) => {
    const isAutoExpired = Boolean(options?.autoExpired);
    const autoRetryAttempt = Number(options?.autoRetryAttempt || 0);
    if (submittingEvalRef.current) return;
    if (lockedRef.current && !isAutoExpired) return;
    const gate = getCurrentEarlySubmitGate();
    timerUiStore.update({ earlySubmitGate: gate });
    if (!isAutoExpired && gate.locked && !gate.isExpired) {
      setAppAlert({
        msg: `🔒 Consegna anticipata non ancora consentita: deve essere trascorso almeno il ${gate.minPercent}% del tempo della verifica (sblocco tra ${gate.remainingLockLabel}${gate.unlockAtTimeLabel ? `, ore ${gate.unlockAtTimeLabel}` : ""}).`,
      });
      return;
    }
    const effectiveSelfGrade =
      studentSelfGrade ||
      (isAutoExpired || gate.isExpired ? "Non espressa (consegna automatica a fine tempo)" : "");
    if (!effectiveSelfGrade) {
      setAppAlert({ msg: "⚠️ Scegli un voto di autovalutazione prima di procedere." });
      return;
    }
    if (!studentSelfGrade && (isAutoExpired || gate.isExpired)) {
      setStudentSelfGrade(effectiveSelfGrade);
    }

    const effectiveAnswers = isAutoExpired ? latestAnswersRef.current : answers;

    submittingEvalRef.current = true;
    stopSpeech();
    if (isAutoExpired) {
      setShowMissingQuestionsModal(false);
      setAppAlert(null);
      setIsFullscreenBlocked(false);
    }
    setIsExamActive(false); // Disable timers & monitoring
    setActiveScreen("evaluating");
    setSavingStatus(
      isAutoExpired
        ? "🔔 Tempo scaduto! Consegna automatica e calcolo del voto in corso..."
        : disableAiOpenGradingSessionRef.current
        ? "Calcolo dei punteggi oggettivi e invio al docente (modalità Senza IA)..."
        : "Generazione della bozza di valutazione e registrazione sessione..."
    );

    if (fullscreenLockTimerRef.current) {
      clearTimeout(fullscreenLockTimerRef.current);
      fullscreenLockTimerRef.current = null;
    }

    // Finalize any ongoing leave or fullscreen exit durations at submit time (without mutating React state)
    const updatedInfractionsLog = behavior.infractionsLog.map((inf) => ({ ...inf }));
    if (fullscreenExitTimeRef.current) {
      const dur = Math.max(1, Math.round((Date.now() - fullscreenExitTimeRef.current) / 1000));
      fullscreenExitTimeRef.current = null;
      for (let i = updatedInfractionsLog.length - 1; i >= 0; i--) {
        if (updatedInfractionsLog[i].type === "uscita_schermo_intero" && updatedInfractionsLog[i].durationSeconds === undefined) {
          updatedInfractionsLog[i].durationSeconds = dur;
          updatedInfractionsLog[i].details = `Uscita dalla modalità a schermo intero (${dur}s fuori schermo intero/pagina fino alla consegna)`;
          break;
        }
      }
    }
    if (leaveTimeRef.current) {
      const dur = Math.max(1, Math.round((Date.now() - leaveTimeRef.current) / 1000));
      leaveTimeRef.current = null;
      for (let i = updatedInfractionsLog.length - 1; i >= 0; i--) {
        if (updatedInfractionsLog[i].type === "abbandono_pagina" && updatedInfractionsLog[i].durationSeconds === undefined) {
          updatedInfractionsLog[i].durationSeconds = dur;
          updatedInfractionsLog[i].details = (updatedInfractionsLog[i].details || "") + ` (${dur}s fuori app fino alla consegna)`;
          break;
        }
      }
    }
    const submitPinKey = `${(sessionPin || "").trim().toUpperCase()}|${user?.email || ""}`;
    const sessionFloor = infractionFloorBySessionRef.current[submitPinKey];
    const finalBehavior = {
      ...behavior,
      tabSwitches: Math.max(behavior.tabSwitches || 0, sessionFloor?.tabSwitches || 0),
      pasteAttempts: Math.max(behavior.pasteAttempts || 0, sessionFloor?.pasteAttempts || 0),
      splitScreenAttempts: Math.max(behavior.splitScreenAttempts || 0, sessionFloor?.splitScreenAttempts || 0),
      infractionsLog: updatedInfractionsLog,
    };
    setBehavior(finalBehavior);

    // Evaluation scores math pre-calculation (count + didactic weights)
    const allExamMC: any[] = [];
    if (examData?.multipleChoice && Array.isArray(examData.multipleChoice)) {
      allExamMC.push(...examData.multipleChoice);
    }
    if (examData?.sections && Array.isArray(examData.sections)) {
      examData.sections.forEach((sec: any) => {
        if (sec.multipleChoice && Array.isArray(sec.multipleChoice)) {
          allExamMC.push(...sec.multipleChoice);
        }
      });
    }

    let calculatedMCScore = 0;
    let mcWeightedCorrect = 0;
    let mcWeightedTotal = 0;
    if (allExamMC.length > 0) {
      const mc = mcWeightedScore(allExamMC, effectiveAnswers.mc);
      calculatedMCScore = mc.correct;
      mcWeightedCorrect = mc.weightedCorrect;
      mcWeightedTotal = mc.weightedTotal;
    }

    // Workbook FIB scores math pre-calculation (count + didactic weights)
    let calculatedFIBScore = 0;
    let totalFIB = 0;
    let fibWeightedCorrect = 0;
    let fibWeightedTotal = 0;
    if (examType === "workbook" && examData) {
      const allFib = collectWorkbookFillInTheBlank(examData);
      const fib = fibWeightedScore(allFib, effectiveAnswers.wbFib, isFibAnswerCorrect);
      calculatedFIBScore = fib.correct;
      totalFIB = fib.total;
      fibWeightedCorrect = fib.weightedCorrect;
      fibWeightedTotal = fib.weightedTotal;
    }

    // Creating sanitized payload filtering out gibberish or empty values
    const sanitizedAnswers = {
      ...effectiveAnswers,
      mc: { ...effectiveAnswers.mc },
      oe: { ...effectiveAnswers.oe },
      wbFib: { ...effectiveAnswers.wbFib },
      wbRq: { ...effectiveAnswers.wbRq },
    };
    if (examType === "quiz") {
      collectQuizOpenEnded(examData).forEach((q: any) => {
        const text = effectiveAnswers.oe[q.id] || "";
        if (detectGibberish(text)) sanitizedAnswers.oe[q.id] = "[VUOTO]";
      });
    } else if (examType === "workbook" && examData) {
      collectWorkbookReflections(examData).forEach((rq: any) => {
        const text = effectiveAnswers.wbRq[rq.id] || "";
        if (detectGibberish(text)) sanitizedAnswers.wbRq[rq.id] = "[VUOTO]";
      });
    }

    // Setup Prompt Guidelines in Italian (loaded on-demand from studentEvalSubmit)
    const { buildStudentEvaluationPrompt } = await import("../utils/studentEvalSubmit");
    const evaluationPrompt = buildStudentEvaluationPrompt(examType);
    const examPayload = examData;

    const studentPseudoId =
      isZeroPiiUser && zeroPiiCode
        ? zeroPiiCode
        : deriveStudentPseudonym(
            user?.email || user?.displayName || "anonimo",
            sessionRunId || sessionPin || ""
          );
    const piiScrubResult = scrubAnswersForAi(sanitizedAnswers, {
      fullName: user?.displayName,
      email: user?.email,
    });
    if (piiScrubResult.redactionsCount > 0) {
      setInfractionToastMsg(
        `🛡️ Privacy by Design: oscurati automaticamente ${piiScrubResult.redactionsCount} dati personali (${piiScrubResult.detectedTypes.join(", ")}) prima dell'invio all'IA.`
      );
    }

    const hasBaseExpiryAtSubmit = lastBaseSessionExpiryMsRef.current > 0;
    const autoUnlockedAtSubmit = isDeferredUnlockedForStudent({
      deferSolutions: deferSolutionsSession,
      solutionsReleased,
      releasedClasses: sessionReleasedClasses,
      autoReleaseSolutions: sessionAutoRelease,
      expiry: hasBaseExpiryAtSubmit
        ? new Date(lastBaseSessionExpiryMsRef.current).toISOString()
        : expiryTime,
      createdAt: sessionCreatedAt,
      maxExtendedExpiry: sessionMaxExtendedExpiry,
      studentClass: resolvedStudentClass,
      besExtraTimePercent: hasBaseExpiryAtSubmit ? besExtraTimePercent : 0,
      nowMs: Date.now() + serverClockOffsetMsRef.current,
    });
    const shouldDeferOnSubmit = deferSolutionsSession && !autoUnlockedAtSubmit;

    const payload = {
      tipo: examType === "quiz" ? "Quiz" : "Workbook",
      prompt: evaluationPrompt,
      studentPseudoId,
      studentEmail: user?.email || "",
      assignedFila: assignedFilaRef.current || assignedFila || "",
      sessionPin: sessionPin || "",
      sessionId: sessionRunId || "",
      studentClass: resolvedStudentClass || "",
      encryptedAnswerKey: encryptedAnswerKey || "",
      mcOptionOrder: mcOptionOrderRef.current || {},
      deferSolutions: shouldDeferOnSubmit,
      disableAiOpenGrading: disableAiOpenGradingSessionRef.current,
      report: {
        domande: examPayload,
        risposte: piiScrubResult.scrubbedAnswers,
        punteggioMC: calculatedMCScore,
        punteggioFIB: calculatedFIBScore,
        totaleFIB: totalFIB,
        autovalutazione: effectiveSelfGrade,
        // Didactic weights (only meaningful when the exam uses them;
        // the server falls back to plain counts otherwise)
        punteggioMCPesato: mcWeightedCorrect,
        pesoMCTotale: mcWeightedTotal,
        punteggioFIBPesato: fibWeightedCorrect,
        pesoFIBTotale: fibWeightedTotal,
      }
    };

    try {
      if (isAutoExpired) {
        // Stagger simultaneous class-wide expiry submissions slightly so Gemini & Cloud Run avoid a burst spike
        const staggerMs = 400 + Math.floor(Math.random() * 4800);
        setSavingStatus("🔔 Tempo scaduto! Preparazione della consegna automatica e calcolo del voto...");
        await new Promise((r) => setTimeout(r, staggerMs));
      } else {
        setSavingStatus("Inizializzazione della sessione sicura...");
      }

      // 0. Client Cookie Warmup (strict 4s timeout so a stalled connection never blocks submit)
      try {
        await fetchWithTimeout("/api/evaluate/warmup", {}, 4_000);
      } catch (warmupErr) {
        console.warn("Warmup fallito (ignorato):", warmupErr);
      }

      setSavingStatus("Invio delle risposte al server per la valutazione...");

      // 1. Accodamento job con fast-path inline (evita 404 multi-istanza Cloud Run) e retry idempotente
      const MAX_ENQUEUE_ATTEMPTS = 3;
      const ENQUEUE_TIMEOUT_MS = 40_000;
      let enqueueResponse: Response | null = null;
      let lastEnqueueErr: any = null;
      const enqueuePayload = { ...payload, preferInline: true };

      for (let attempt = 1; attempt <= MAX_ENQUEUE_ATTEMPTS; attempt++) {
        if (attempt > 1) {
          setSavingStatus(`Rete lenta o occupata: nuovo invio al server (tentativo ${attempt}/${MAX_ENQUEUE_ATTEMPTS})...`);
          await new Promise((r) => setTimeout(r, 1500 * attempt));
        }
        try {
          const resp = await fetchWithTimeout(
            "/api/evaluate/enqueue",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(enqueuePayload),
            },
            ENQUEUE_TIMEOUT_MS
          );
          if (isTransientProxyStatus(resp.status) && attempt < MAX_ENQUEUE_ATTEMPTS) {
            lastEnqueueErr = new Error(`Server temporaneamente occupato (HTTP ${resp.status}).`);
            continue;
          }
          enqueueResponse = resp;
          break;
        } catch (netErr: any) {
          lastEnqueueErr = netErr;
          if (attempt >= MAX_ENQUEUE_ATTEMPTS) {
            throw netErr;
          }
        }
      }

      if (!enqueueResponse) {
        throw lastEnqueueErr || new Error("Impossibile contattare il server per l'invio della prova.");
      }

      if (!enqueueResponse.ok) {
        let errMessage = `Errore di rete (${enqueueResponse.status}). `;
        if (enqueueResponse.status === 404 || enqueueResponse.status === 405) {
          errMessage += "Il browser ha bloccato la richiesta (problema di cookie/sessione). Per favore ricarica la pagina o apri l'applicazione in una nuova scheda.";
        } else {
          const errorData = await enqueueResponse.json().catch(() => ({}));
          errMessage = errorData.error || errMessage;
        }
        throw new Error(errMessage);
      }

      const enqueueRaw = await enqueueResponse.text();
      let enqueueData;
      try {
        enqueueData = JSON.parse(enqueueRaw);
      } catch {
        throw new Error(`Errore JSON in Enqueue. Ricevuto: ${enqueueRaw.substring(0, 200)}`);
      }
      if (enqueueData.status === "failed") {
        throw new Error(enqueueData.error || "La valutazione ha riportato un fallimento interno al server.");
      }
      const jobId = enqueueData.jobId;
      const jobToken = String(enqueueData.jobToken || "");
      if (!jobId) {
        throw new Error("Il server non ha restituito un identificativo di correzione valido. Riprova a consegnare.");
      }

      // Persist the rescue anchor state in case of connection drop or refreshes.
      const rescuePayload = {
        jobId,
        jobToken,
        payload,
        autoExpired: isAutoExpired,
        savedAt: Date.now(),
        sessionPin,
        sessionRunId,
        examTitle: examData?.title || "",
        examType,
        examData,
        encryptedAnswerKey: encryptedAnswerKey || "",
        mcOptionOrder: mcOptionOrderRef.current || {},
        expiryTime,
        sessionCreatedAt,
        autoReleaseSolutions: sessionAutoRelease,
        sessionMaxExtendedExpiry,
        deferSolutions: deferSolutionsSession,
        solutionsReleased: solutionsReleased || autoUnlockedAtSubmit,
        allowRecoveryPlan: allowRecoveryPlanSessionRef.current,
        assignedFila: assignedFilaRef.current || assignedFila,
        teacherEmail,
        answers: effectiveAnswers,
        behavior: finalBehavior,
        studentSelfGrade: effectiveSelfGrade,
        calculatedMCScore,
        calculatedFIBScore,
        totalFIB,
        studentPseudoId,
        studentClass: resolvedStudentClass,
        piiRedactionsCount: piiScrubResult.redactionsCount
      };
      saveStudentScopedStorageItem("active_eval_rescue", JSON.stringify(rescuePayload), sharedPcActive);

      // 2. Consume inline completion directly or start polling if still queued
      const inlineEval = enqueueData.status === "completed" && enqueueData.evaluation ? enqueueData.evaluation : undefined;
      await pollJobStatusAndSave(jobId, rescuePayload, false, inlineEval);

    } catch (err: any) {
      console.error("Submission failed:", err);
      if (isAutoExpired && autoRetryAttempt < 1 && mountedRef.current) {
        // One automatic delayed retry when a class-wide expiry burst causes a transient enqueue failure
        setSavingStatus("Rete temporaneamente congestionata allo scadere del tempo: nuovo invio automatico tra pochi secondi...");
        submittingEvalRef.current = false;
        if (autoSubmitRetryTimerRef.current !== null) {
          window.clearTimeout(autoSubmitRetryTimerRef.current);
        }
        autoSubmitRetryTimerRef.current = window.setTimeout(() => {
          autoSubmitRetryTimerRef.current = null;
          if (mountedRef.current) {
            void handleFinalSubmitRef.current?.({ autoExpired: true, autoRetryAttempt: autoRetryAttempt + 1 });
          }
        }, 4500 + Math.floor(Math.random() * 2500));
        return;
      }
      setAppAlert({ msg: `Errore durante l'invio della consegna: ${err.message}.\n\nLe tue risposte sono al sicuro: riprova subito a cliccare su "Consegna Definitivamente".` });
      if (isTimeCurrentlyExpired()) {
        // When exam time has already expired, stay on self-assessment so the student can immediately retry submit
        setIsExamActive(false);
        setActiveScreen("self-assessment");
      } else {
        setIsExamActive(true);
        setActiveScreen("exam-space");
      }
    } finally {
      submittingEvalRef.current = false;
    }
  };

  const handleFinalSubmitRef = useRef(handleFinalSubmit);
  handleFinalSubmitRef.current = handleFinalSubmit;

  const handleRestart = () => {
    if (autoSubmitRetryTimerRef.current !== null) {
      window.clearTimeout(autoSubmitRetryTimerRef.current);
      autoSubmitRetryTimerRef.current = null;
    }
    recoveryAbortRef.current?.abort();
    recoveryAbortRef.current = null;
    evalPollAbortRef.current?.abort();
    evalPollAbortRef.current = null;
    submittingEvalRef.current = false;
    setGeneratingPlan(false);
    setRecoveryProgress(null);
    stopSpeech();
    persistExamLock(false);
    try {
      removeStudentScopedStorageItem("active_student_session", sharedPcActive);
    } catch {}
    lockedRef.current = false;
    setExamLocked(false);
    setLockReason("");
    setTeacherNoticeBanner(null);
    setClassNoticeBanner(null);
    lastTeacherNoticeAtRef.current = null;
    lastClassNoticeAtRef.current = null;
    dismissedTeacherNoticeAtRef.current = null;
    dismissedClassNoticeAtRef.current = null;
    setSessionTargetClass("");
    setSessionAllowedClasses([]);
    setSessionRestrictClasses(false);
    setLatestActiveSessionBroadcast(null);
    setRemoteSolutionsReady(false);
    setSessionCreatedAt(null);
    setExamStartedAtIso(null);
    expirySoundPlayedForRef.current = null;
    autoExpiredSubmittedForRef.current = null;
    timerUiStore.update({
      earlySubmitGate: computeEarlySubmitGate({}),
      remainingTimeText: "⏱️ Calcolo...",
      timerUrgent: false,
    });
    setSessionAutoRelease(false);
    setSessionMaxExtendedExpiry(null);
    setSessionReleasedClasses([]);
    setUnlockSolutionsError("");
    lastExtendedExpiryIsoRef.current = null;
    warn5MinShownRef.current = false;
    warn1MinShownRef.current = false;
    assignedFilaRef.current = undefined;
    setAssignedFila(undefined);
    besExpiryIsoRef.current = null;
    setAllowQuestionReadAloudSession(false);
    setAllowRecoveryPlanSession(false);
    setDisableAiOpenGradingSession(false);
    setZeroPiiSession(false);
    stopSpeech();
    setDeferSolutionsSession(false);
    setSolutionsReleased(true);
    enforceMinSubmitTimeSessionRef.current = true;
    setEnforceMinSubmitTimeSession(true);
    setRemoteSolutionsReady(false);
    setUnlockSolutionsError("");
    setPastUnlockStatusMsg("");
    lastBaseSessionExpiryMsRef.current = 0;
    initialBaseSessionExpiryMsRef.current = 0;
    setActiveScreen("enter-pin");
    setPin("");
    setSessionPin("");
    setSessionRunId("");
    setExamData(null);
    setEncryptedAnswerKey("");
    mcOptionOrderRef.current = {};
    try {
      const cleanPin = sessionPin.trim();
      if (cleanPin) {
        sessionStorage.removeItem(`ea_flags_${cleanPin}_quiz`);
        sessionStorage.removeItem(`ea_flags_${cleanPin}_workbook`);
      }
    } catch {
      // ignore storage errors
    }
    setFlaggedQuestions({});
    setNavFilter("all");
    setAnswers({ mc: {}, oe: {}, wbFib: {}, wbRq: {} });
    setBehavior({ tabSwitches: 0, pasteAttempts: 0, rightClicks: 0, infractionsLog: [] });
    setStudentSelfGrade("");
    setEvaluation(null);
    setSavingStatus("");
    setPendingCloudSave(null);
    setRetryingCloudSave(false);
    setActiveSubmissionId(null);
    setActivePlanHtml(null);
    loadHistory(); // Also reload student history so their newly finished exam appears instantly!
  };

  return (
    <div className="w-full max-w-3xl mx-auto">
      {/* Timer persistent floating banner during exam taking */}
      {isExamActive && (() => {
        const totalQuestions = (() => {
          if (!examData) return 0;
          if (examType === "quiz") {
            return (
              collectExamMultipleChoice(examData).length +
              collectQuizOpenEnded(examData).length +
              (examData?.reflectionQuestions?.length || 0)
            );
          }
          const sections = Array.isArray(examData?.sections) ? examData.sections : [];
          return (
            (examData?.multipleChoice?.length || 0) +
            (examData?.fillInTheBlank?.length || 0) +
            (examData?.reflectionQuestions?.length || 0) +
            sections.reduce(
              (acc: number, sec: any) =>
                acc +
                (sec?.multipleChoice?.length || 0) +
                (sec?.fillInTheBlank?.length || 0) +
                (sec?.reflectionQuestions?.length || 0),
              0
            )
          );
        })();
        const missingNow = activeScreen === "exam-space" && totalQuestions > 0 ? getMissingQuestions() : [];
        const answeredCount = Math.max(0, totalQuestions - missingNow.length);
        return (
          <ExamTimerBanner
            store={timerUiStore}
            besExtraTimePercent={besExtraTimePercent}
            isOnline={isOnline}
            noticeCount={noticeHistory.length}
            onOpenNotices={() => setShowNoticeHistory(true)}
            answeredCount={activeScreen === "exam-space" ? answeredCount : 0}
            totalQuestions={activeScreen === "exam-space" ? totalQuestions : 0}
            onJumpNextMissing={
              missingNow.length > 0
                ? () => handleJumpToMissingQuestion(missingNow[0].anchorId)
                : undefined
            }
          />
        );
      })()}

      {/* Offline Alert Banner */}
      {isExamActive && !isOnline && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[calc(100%-2rem)] p-3 bg-amber-50/95 dark:bg-amber-950/95 border border-amber-500/60 rounded-2xl text-amber-900 dark:text-amber-100 text-xs shadow-xl flex items-center gap-2.5 animate-fadeIn">
          <Wifi className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
          <span>
            <b>Rete scolastica momentaneamente assente:</b> Niente panico! Le tue risposte continuano ad essere salvate in locale sul computer e verranno sincronizzate non appena la rete torna disponibile.
          </span>
        </div>
      )}

      {/* Screen 1: Enter PIN / View history — 12-Column Swiss-Academic Studio Split */}
      {activeScreen === "enter-pin" && (
        <div className="py-2 sm:py-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* Left Editorial Column: Calm Student Studio Visual & Readiness Cues */}
            <aside className="lg:col-span-5 flex flex-col gap-5 text-left">
              <div className="relative rounded-2xl overflow-hidden border border-[#DCE2EC] dark:border-slate-400/[0.14] bg-[#131820] aspect-[4/3] shadow-[0_16px_38px_-22px_rgba(15,23,42,0.28)] dark:shadow-[0_20px_46px_-24px_rgba(0,0,0,0.75)]">
                {!studentDeskImgFailed ? (
                  <img
                    src={STUDENT_DESK_IMG}
                    alt="Postazione di studio in grafite con quaderno a punti, vetro satinato e penna blu cobalto"
                    width={960}
                    height={720}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setStudentDeskImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 p-8 text-center bg-[#131820]">
                    <GraduationCap className="w-9 h-9 text-blue-400/80" />
                    <p className="font-display text-base font-semibold text-white">Postazione di Verifica</p>
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#0C0F14]/92 via-[#0C0F14]/30 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-5 space-y-1">
                  <p className="font-mono text-[11px] text-blue-300 font-medium">
                    {isZeroPiiUser ? `Pseudonimizzazione · ${zeroPiiCode || user?.displayName}` : "Sessione Studente"}
                  </p>
                  <p className="font-display text-lg font-semibold text-white leading-snug truncate">
                    {user?.displayName || "Studente"}
                  </p>
                  <p className="text-xs text-slate-300/90">
                    {studentClassInput
                      ? `Classe attiva: ${normalizeClassLabel(studentClassInput)}`
                      : "Indica la tua classe e il PIN fornito dal docente."}
                  </p>
                </div>
              </div>

              {/* Unboxed Hairline-Divided Readiness Cues */}
              <div className="ea-surface rounded-2xl p-5 space-y-3">
                <p className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                  Garanzie della prova in aula
                </p>
                <div className="divide-y divide-[#DCE2EC] dark:divide-white/[0.08] text-xs">
                  <div className="pb-2.5 flex items-start gap-2.5">
                    <Shield className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                      <strong className="text-slate-900 dark:text-white font-semibold">Salvataggio automatico locale:</strong> ogni risposta resta al sicuro sul dispositivo anche se il Wi-Fi scolastico si interrompe.
                    </p>
                  </div>
                  <div className="py-2.5 flex items-start gap-2.5">
                    <Volume2 className="w-4 h-4 text-indigo-700 dark:text-indigo-400 shrink-0 mt-0.5" />
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                      <strong className="text-slate-900 dark:text-white font-semibold">Strumenti BES e accessibilità:</strong> sintesi vocale integrata, font ad alta leggibilità e tempi personalizzabili dal docente.
                    </p>
                  </div>
                  <div className="pt-2.5 flex items-start gap-2.5">
                    <History className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                      <strong className="text-slate-900 dark:text-white font-semibold">Trasparenza degli esiti:</strong> consulta voti, spiegazioni e piani di recupero nella scheda &ldquo;I tuoi esiti&rdquo;.
                    </p>
                  </div>
                </div>
              </div>
            </aside>

            {/* Right Primary Column: PIN Entry & History Workstation */}
            <div className="lg:col-span-7 bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-6 sm:p-8 rounded-2xl text-center">
            <div className="flex justify-between items-center gap-3 mb-6 pb-4 border-b border-slate-200/90 dark:border-white/[0.07] text-left text-xs">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE]">Studente attivo</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-[#F3F5F8] truncate max-w-[160px] sm:max-w-xs">
                  {user?.displayName || "Studente"}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {onBack && (
                  <button
                    type="button"
                    onClick={onBack}
                    className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white transition-colors bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] px-3 py-1.5 rounded-xl border border-[#DCE2EC] dark:border-white/[0.08] cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    Home
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    wipeSharedPcStudentStorage();
                    onLogout();
                  }}
                  title="Pulisce i dati salvati su questo PC scolastico e cambia studente"
                  className="flex items-center gap-1.5 text-xs text-rose-700 dark:text-rose-300 hover:text-rose-800 dark:hover:text-rose-200 transition-colors bg-rose-500/10 hover:bg-rose-500/15 px-3 py-1.5 rounded-xl border border-rose-500/20 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  Cambia alunno
                </button>
              </div>
            </div>

            {/* Navigation sub-tabs inside the student terminal page (WAI-ARIA ArrowLeft / ArrowRight / Home / End) */}
            <div
              role="tablist"
              aria-label="Modalità area studente"
              onKeyDown={handleTablistKeyDown}
              className="flex gap-1 p-1 bg-slate-100 dark:bg-[#0C0F14] rounded-xl mb-6 border border-[#DCE2EC] dark:border-white/[0.08]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeSubTab === "enter-pin"}
                tabIndex={activeSubTab === "enter-pin" ? 0 : -1}
                onClick={() => { setActiveSubTab("enter-pin"); setSelectedPastSub(null); }}
                className={`flex-1 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeSubTab === "enter-pin"
                    ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border border-blue-500/30"
                    : "text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-transparent"
                }`}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                Svolgi esame
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSubTab === "view-history"}
                tabIndex={activeSubTab === "view-history" ? 0 : -1}
                onClick={() => { setActiveSubTab("view-history"); setSelectedPastSub(null); }}
                className={`flex-1 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  activeSubTab === "view-history"
                    ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border border-blue-500/30"
                    : "text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-transparent"
                }`}
              >
                <History className="w-3.5 h-3.5 shrink-0" />
                I tuoi esiti ({historyList.length})
              </button>
            </div>

            {activeSubTab === "enter-pin" && (
              <>
                <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-[#F3F5F8] mb-2">
                  Inserisci PIN sessione
                </h2>
                <p className="text-sm text-slate-600 dark:text-[#A3AFBF] mb-6">
                  Indica la tua classe e inserisci il codice d'esame fornito dal docente.
                </p>

                <div className="space-y-4">
                  <div className="text-left p-4 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <label htmlFor="pin-entry-class" className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
                        <GraduationCap className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                        <span>La tua classe o sezione *</span>
                      </label>
                      <span className="text-xs text-[#4338CA] dark:text-[#818CF8] font-medium">
                        Obbligatoria
                      </span>
                    </div>
                    <input
                      id="pin-entry-class"
                      type="text"
                      required
                      maxLength={40}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="ES. 3A, 4B INF"
                      value={studentClassInput}
                      onChange={(e) => {
                        const raw = e.target.value.slice(0, 40);
                        setStudentClassInput(raw);
                        if (pinError) setPinError("");
                        const norm = normalizeClassLabel(raw);
                        saveScopedStudentClass(user?.email, norm, undefined, undefined, sharedPcActive);
                        if (user?.isDirectAccess && !sharedPcActive) {
                          try {
                            if (norm) localStorage.setItem("saved_student_class", norm);
                            else localStorage.removeItem("saved_student_class");
                          } catch {}
                        }
                      }}
                      onBlur={() => {
                        const norm = normalizeClassLabel(studentClassInput);
                        if (norm) setStudentClassInput(norm);
                      }}
                      className={`w-full text-center py-3 px-4 text-base font-mono font-bold tracking-widest uppercase bg-white dark:bg-[#131820] border rounded-xl text-slate-900 dark:text-[#F3F5F8] placeholder-[#5F6C82] focus:outline-none transition-colors ${
                        normalizeClassLabel(studentClassInput)
                          ? "border-blue-500/40 focus:border-blue-400"
                          : "border-amber-500/45 focus:border-amber-400"
                      }`}
                    />
                    <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE]">
                      Dichiaro di appartenere alla classe indicata sopra ai fini del raggruppamento nel registro docente.
                    </p>
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      aria-label="PIN sessione d'esame"
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="PIN SESSIONE (ES. COMPITO123)"
                      value={pin}
                      onChange={(e) => {
                        setPin(e.target.value);
                        if (pinError) setPinError("");
                      }}
                      onKeyDown={(e) => e.key === "Enter" && handleCheckPin()}
                      className="w-full text-center py-4 pl-5 pr-11 text-xl font-mono font-bold tracking-widest uppercase bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] rounded-xl text-slate-900 dark:text-[#F3F5F8] placeholder-[#5F6C82] focus:outline-none focus:border-blue-400 transition-colors"
                    />
                    {pin && (
                      <button
                        type="button"
                        onClick={() => {
                          setPin("");
                          if (pinError) setPinError("");
                        }}
                        aria-label="Cancella PIN inserito"
                        title="Cancella PIN"
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-500 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {isZeroPiiUser && (
                    <div className="p-3.5 rounded-xl bg-blue-500/[0.07] border border-blue-500/25 text-left text-xs text-blue-900 dark:text-blue-100/90 leading-relaxed">
                      <strong className="text-blue-700 dark:text-blue-300 font-semibold">Modalità Pseudonimizzazione attiva:</strong>{" "}
                      stai operando solo con il codice anonimo{" "}
                      <code className="font-mono font-bold text-blue-700 dark:text-blue-300">{zeroPiiCode || user?.displayName}</code>{" "}
                      (nessun nome o email salvato nel cloud).
                    </div>
                  )}

                  {pinError && (
                    <p
                      role="alert"
                      aria-live="polite"
                      className="text-sm text-rose-700 dark:text-rose-300 bg-rose-500/10 p-3 rounded-xl border border-rose-500/25 text-left flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                      <span>{pinError}</span>
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={handleCheckPin}
                    disabled={pinLoading}
                    className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 text-white font-bold disabled:bg-slate-200 dark:disabled:bg-[#242D3B] disabled:text-slate-400 dark:disabled:text-[#6F7B91] rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {pinLoading ? (
                      <RefreshCw className="w-5 h-5 animate-spin" />
                    ) : (
                      <>
                        <span>Accedi alla prova</span>
                        <Play className="w-4 h-4 fill-current" />
                      </>
                    )}
                  </button>
                </div>
              </>
            )}

            {activeSubTab === "view-history" && (
              <div className="text-left space-y-4">
                <Suspense
                  fallback={
                    <div className="py-10 text-center text-slate-500 text-xs flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="w-5 h-5 animate-spin text-blue-700 dark:text-blue-400" />
                      <span>Caricamento storico valutazioni...</span>
                    </div>
                  }
                >
                  <StudentHistoryTab
                    progressInsightsNode={
                      <Suspense fallback={null}>
                        <StudentProgressInsightsCard
                          gradeSamples={historyInsights.gradeSamples}
                          calibrationSamples={historyInsights.calibrationSamples}
                        />
                      </Suspense>
                    }
                    historyList={historyList}
                    historyLoading={historyLoading}
                    historyError={historyError}
                    historyInsights={historyInsights}
                    selectedPastSub={selectedPastSub}
                    setSelectedPastSub={setSelectedPastSub}
                    setPrintPastSub={setPrintPastSub}
                    unlockedPastSubmissions={unlockedPastSubmissions}
                    pastSessionSolutionsReleased={pastSessionSolutionsReleased}
                    pastUnlockingId={pastUnlockingId}
                    pastUnlockStatusMsg={pastUnlockStatusMsg}
                    onRetryPastUnlock={() => setPastUnlockRetryNonce((n) => n + 1)}
                    generatingPlan={generatingPlan}
                    recoveryProgress={recoveryProgress}
                    onGenerateRecoveryPlan={handleGenerateRecoveryPlan}
                    historyClassFilter={historyClassFilter}
                    setHistoryClassFilter={setHistoryClassFilter}
                    historyTypeFilter={historyTypeFilter}
                    setHistoryTypeFilter={setHistoryTypeFilter}
                    historySearchQuery={historySearchQuery}
                    setHistorySearchQuery={setHistorySearchQuery}
                  />
                </Suspense>
              </div>
            )}
            </div>
          </div>
        </div>
      )}

      {/* Screen 2: Pre-exam Monitoring setup warning (Lazy code-split) */}
      {activeScreen === "warning" && (
        <Suspense
          fallback={
            <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-8 rounded-2xl text-center text-sm text-slate-600 dark:text-slate-400">
              Preparazione schermata di verifica integrità...
            </div>
          }
        >
          <StudentPreExamSetup
            sessionPin={sessionPin}
            splitScreenInfo={splitScreenInfo}
            onSplitScreenInfoChange={setSplitScreenInfo}
            sessionTargetClass={sessionTargetClass}
            sessionAllowedClasses={sessionAllowedClasses}
            sessionRestrictClasses={sessionRestrictClasses}
            studentClassInput={studentClassInput}
            onStudentClassInputChange={setStudentClassInput}
            userEmail={user?.email}
            sharedPcActive={sharedPcActive}
            onBack={() => setActiveScreen("enter-pin")}
            onStartExam={handleStartExam}
          />
        </Suspense>
      )}

      {/* Screen 3: Exam workspace space (Quiz OR Workbook) */}
      {activeScreen === "exam-space" && (
        <div className="space-y-6">
          {/* Zero-rerender pointer + touch reading ruler overlay for BES/DSA students */}
          <StudentReadingRuler active={readingRuler} contrastTheme={contrastTheme} />

          <div className={`${accessibilityClasses} p-5 sm:p-8 rounded-2xl border transition-colors select-none ${
            contrastTheme === "sepia"
              ? "bg-[#faf6eb] text-[#2b251a] border-amber-900/20"
              : contrastTheme === "light"
              ? "bg-[#ffffff] text-[#0f172a] border-slate-300"
              : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] text-slate-900 dark:text-[#F3F5F8]"
          }`}>
            {/* Accessibility and Inclusive Tools Bar (BES / DSA) */}
            <div className={`mb-6 p-3 rounded-xl border transition-colors ${
              contrastTheme === "sepia"
                ? "bg-amber-100/60 border-amber-300 text-amber-950"
                : contrastTheme === "light"
                ? "bg-slate-100 border-slate-200 text-slate-900"
                : "bg-slate-100 dark:bg-[#0C0F14] border-[#DCE2EC] dark:border-white/[0.08] text-slate-900 dark:text-[#F3F5F8]"
            }`}>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowAccessibilityBar(!showAccessibilityBar)}
                  className="flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>Strumenti di Accessibilità & Inclusione (BES / DSA)</span>
                  <span className="text-[10px] text-slate-600 dark:text-slate-400 font-normal">
                    {showAccessibilityBar ? "▲ Nascondi" : "▼ Personalizza"}
                  </span>
                </button>
                
                {/* Fast shortcuts if bar collapsed */}
                <div className="flex items-center gap-1.5 text-[11px]">
                  {allowQuestionReadAloudSession && (
                    <button
                      type="button"
                      onClick={() => {
                        const order: TtsSpeedRate[] = [0.85, 1, 1.15];
                        const idx = order.indexOf(speechRate);
                        setSpeechRate(order[(idx + 1) % order.length]);
                      }}
                      className="px-2 py-0.5 rounded-lg border text-[10px] font-bold cursor-pointer transition-all bg-blue-500/15 text-blue-800 dark:text-blue-200 border-blue-500/35 hover:bg-blue-500/25 inline-flex items-center gap-1"
                      title="Cambia velocemente la velocità della lettura vocale (0.85× Lenta, 1× Normale, 1.15× Rapida)"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>{speechRate}×</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-pressed={wideSpacing}
                    onClick={() => setWideSpacing((v) => !v)}
                    className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold cursor-pointer transition-all ${
                      wideSpacing
                        ? "bg-blue-500/20 text-blue-800 dark:text-blue-200 border-blue-500/40"
                        : "bg-white dark:bg-[#131820] text-slate-600 dark:text-slate-400 border-slate-200/80 dark:border-white/5 hover:text-slate-900 dark:hover:text-white"
                    }`}
                    title="Aumenta spaziatura tra lettere, parole e righe (alta leggibilità BES/DSA)"
                  >
                    Spaziatura DSA {wideSpacing ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    aria-pressed={readingRuler}
                    onClick={() => setReadingRuler(!readingRuler)}
                    className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold cursor-pointer transition-all ${
                      readingRuler
                        ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40"
                        : "bg-white dark:bg-[#131820] text-slate-600 dark:text-slate-400 border-slate-200/80 dark:border-white/5 hover:text-slate-900 dark:hover:text-white"
                    }`}
                    title="Attiva la riga guida di lettura che segue cursore o tocco"
                  >
                    Guida Riga {readingRuler ? "✓" : ""}
                  </button>
                </div>
              </div>

              {showAccessibilityBar && (
                <div className="pt-2 border-t border-slate-200/80 dark:border-white/5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs animate-fadeIn mt-2">
                  {/* Font size */}
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-slate-600 dark:text-slate-400 block">Dimensione Testo</span>
                    <div className="flex items-center gap-1">
                      {(["normal", "large", "xlarge"] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setFontSize(sz)}
                          className={`flex-1 py-1 px-2 rounded-lg font-bold text-[10px] cursor-pointer transition-colors border ${
                            fontSize === sz
                              ? "bg-slate-100 dark:bg-[#1B222D] text-slate-900 dark:text-[#F3F5F8] border-blue-500/40"
                              : "bg-slate-100 dark:bg-[#0C0F14] text-slate-600 dark:text-[#8E9AAE] border-[#DCE2EC] dark:border-white/[0.08] hover:text-slate-900 dark:hover:text-[#F3F5F8]"
                          }`}
                        >
                          {sz === "normal" && "Normale"}
                          {sz === "large" && "Medio (+15%)"}
                          {sz === "xlarge" && "Grande (+30%)"}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Contrast Theme */}
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-slate-600 dark:text-[#8E9AAE] block">Contrasto Visivo</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setContrastTheme("dark")}
                        className={`flex-1 py-1 px-2 rounded-lg font-bold text-[10px] cursor-pointer transition-colors border ${
                          contrastTheme === "dark"
                            ? "bg-slate-100 dark:bg-[#1B222D] text-slate-900 dark:text-[#F3F5F8] border-blue-500/40"
                            : "bg-slate-100 dark:bg-[#0C0F14] text-slate-600 dark:text-[#8E9AAE] border-[#DCE2EC] dark:border-white/[0.08] hover:text-slate-900 dark:hover:text-[#F3F5F8]"
                        }`}
                      >
                        Notte
                      </button>
                      <button
                        type="button"
                        onClick={() => setContrastTheme("sepia")}
                        className={`flex-1 py-1 px-2 rounded-lg font-bold text-[10px] cursor-pointer transition-all ${
                          contrastTheme === "sepia"
                            ? "bg-amber-600 text-white"
                            : "bg-white dark:bg-[#131820] text-slate-600 dark:text-slate-400 border border-slate-200/80 dark:border-white/5 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        Carta / Seppia
                      </button>
                      <button
                        type="button"
                        onClick={() => setContrastTheme("light")}
                        className={`flex-1 py-1 px-2 rounded-lg font-bold text-[10px] cursor-pointer transition-all ${
                          contrastTheme === "light"
                            ? "bg-white text-slate-900 font-extrabold"
                            : "bg-white dark:bg-[#131820] text-slate-600 dark:text-slate-400 border border-slate-200/80 dark:border-white/5 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        Giorno
                      </button>
                    </div>
                  </div>

                  {/* Reading aids */}
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-slate-600 dark:text-slate-400 block">Supporti di Lettura</span>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        aria-pressed={readingRuler}
                        onClick={() => setReadingRuler(!readingRuler)}
                        className={`py-1 px-2 rounded-lg font-bold text-[10px] cursor-pointer transition-all border ${
                          readingRuler
                            ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40"
                            : "bg-white dark:bg-[#131820] text-slate-600 dark:text-slate-400 border-slate-200/80 dark:border-white/5 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        Guida Riga {readingRuler ? "✓" : ""}
                      </button>
                      <button
                        type="button"
                        aria-pressed={wideSpacing}
                        onClick={() => setWideSpacing((v) => !v)}
                        className={`py-1 px-2 rounded-lg font-bold text-[10px] cursor-pointer transition-all border ${
                          wideSpacing
                            ? "bg-blue-500/20 text-blue-800 dark:text-blue-200 border-blue-500/40"
                            : "bg-white dark:bg-[#131820] text-slate-600 dark:text-slate-400 border-slate-200/80 dark:border-white/5 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        Spaziatura {wideSpacing ? "✓" : ""}
                      </button>
                    </div>
                  </div>

                  {/* Voice speed & timbre controls when Question Read-Aloud is enabled */}
                  {allowQuestionReadAloudSession && (
                    <div className="sm:col-span-3 pt-2 mt-0.5 border-t border-slate-200/80 dark:border-white/5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1">
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Velocità Voce:</span>
                        </span>
                        {TTS_SPEED_OPTIONS.map((opt) => (
                          <button
                            key={opt.rate}
                            type="button"
                            onClick={() => setSpeechRate(opt.rate)}
                            className={`px-2 py-0.5 rounded-lg font-bold text-[10px] border cursor-pointer transition-all ${
                              speechRate === opt.rate
                                ? "bg-blue-500/25 border-blue-400 text-blue-800 dark:text-blue-200"
                                : "bg-white dark:bg-[#131820] text-slate-600 dark:text-slate-400 border-[#DCE2EC] dark:border-white/10 hover:text-slate-900 dark:hover:text-white"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] uppercase font-bold text-slate-600 dark:text-slate-400">Timbro:</span>
                        {TTS_VOICE_OPTIONS.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              setSpeechVoice(v.id);
                              stopSpeech();
                            }}
                            className={`px-2 py-0.5 rounded-lg font-bold text-[10px] border cursor-pointer transition-all ${
                              speechVoice === v.id
                                ? "bg-blue-500/25 border-blue-400 text-blue-800 dark:text-blue-200"
                                : "bg-white dark:bg-[#131820] text-slate-600 dark:text-slate-400 border-[#DCE2EC] dark:border-white/10 hover:text-slate-900 dark:hover:text-white"
                            }`}
                          >
                            {v.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="border-b border-slate-200/80 dark:border-white/5 pb-4 mb-6 text-center">
              <div className="flex items-center justify-center gap-2 mb-1 flex-wrap">
                <p className="text-xs uppercase font-mono tracking-wider text-blue-700 dark:text-blue-400 font-semibold">
                  {examType === "quiz" ? "Quiz dell'Istituto" : "Quaderno Workbook"}
                </p>
                {assignedFila && (
                  <span className="px-2 py-0.5 rounded-md bg-[#818CF8]/18 border border-[#818CF8]/35 text-[#4338CA] dark:text-[#C7D2FE] text-[10px] font-bold uppercase tracking-wider">
                    Traccia Fila {assignedFila}
                  </span>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white whitespace-pre-line">
                {examType === "quiz" ? (examData?.title || "Test Valutativo") : (examData?.title || "Workbook Inattivo")}
              </h2>
              {typeof examData?.description === "string" && examData.description.trim() && (
                <p className="mt-2.5 max-w-2xl mx-auto text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line text-left bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-slate-200/80 dark:border-white/5 rounded-xl px-4 py-3">
                  {examData.description}
                </p>
              )}
            </div>

            {(() => {
              const navItems: Array<{ num: number; anchorId: string; answered: boolean; shortType: string }> = [];
              if (examType === "quiz") {
                const isOpenItemAnswered = (q: any): boolean => {
                  const val = answers.oe[q.id] || "";
                  const gridRows: string[] = Array.isArray(q?.grid?.rows) ? q.grid.rows : [];
                  const gridCols: string[] = Array.isArray(q?.grid?.columns) ? q.grid.columns : [];
                  if (gridRows.length > 0 && gridCols.length > 0) {
                    const parsed = parseGridAnswerText(val, gridRows, gridCols);
                    return Object.keys(parsed).length >= gridRows.length;
                  }
                  const choiceOpts: string[] = Array.isArray(q?.choice?.options) ? q.choice.options : [];
                  if (choiceOpts.length > 0) {
                    const cType: ExamChoiceType =
                      String(q?.choice?.type || "").toUpperCase() === "CHECKBOX"
                        ? "CHECKBOX"
                        : String(q?.choice?.type || "").toUpperCase() === "DROP_DOWN"
                        ? "DROP_DOWN"
                        : "RADIO";
                    const parsed = parseChoiceAnswerText(val, choiceOpts, cType, q?.choice?.hasOther === true);
                    return parsed.selected.length > 0 || (parsed.otherSelected && parsed.otherText.trim().length > 0);
                  }
                  return Boolean(val.trim());
                };
                const openShortType = (q: any): string => {
                  if (Array.isArray(q?.choice?.options) && q.choice.options.length > 0) {
                    const ct = String(q?.choice?.type || "").toUpperCase();
                    if (ct === "CHECKBOX") return "Caselle di controllo";
                    if (ct === "DROP_DOWN") return "Elenco a discesa";
                    return "Scelta multipla";
                  }
                  if (Array.isArray(q?.grid?.rows) && q.grid.rows.length > 0) return "Griglia";
                  if (q?.scale && Number.isFinite(Number(q.scale.low))) return "Scala";
                  if (q?.inputType === "date" || q?.inputType === "datetime") return "Data";
                  if (q?.inputType === "time") return "Ora";
                  if (q?.shortAnswer === true) return "Risposta breve";
                  return "Domanda aperta";
                };
                const quizSections = Array.isArray(examData?.sections) ? examData.sections : [];
                const useStructuredQuiz = quizSections.length > 0 || examData?.preserveOrder === true;
                if (useStructuredQuiz) {
                  const pushOrderedBucket = (mcList: any[], oeList: any[]) => {
                    const combined = [
                      ...mcList.map((q: any, idx: number) => ({
                        type: "mc" as const,
                        q,
                        idx,
                        order: Number.isFinite(Number(q?.order)) ? Number(q.order) : idx,
                        tie: idx,
                      })),
                      ...oeList.map((q: any, idx: number) => ({
                        type: "oe" as const,
                        q,
                        idx,
                        order: Number.isFinite(Number(q?.order)) ? Number(q.order) : mcList.length + idx,
                        tie: mcList.length + idx,
                      })),
                    ].sort((a, b) => a.order - b.order || a.tie - b.tie);
                    combined.forEach((entry) => {
                      if (entry.type === "mc") {
                        navItems.push({
                          num: navItems.length + 1,
                          anchorId: `q_mc_${entry.q.id || entry.idx}`,
                          answered: hasMcAnswer(answers.mc?.[entry.q.id]),
                          shortType: "Scelta multipla",
                        });
                      } else {
                        navItems.push({
                          num: navItems.length + 1,
                          anchorId: `q_oe_${entry.q.id || entry.idx}`,
                          answered: isOpenItemAnswered(entry.q),
                          shortType: openShortType(entry.q),
                        });
                      }
                    });
                  };
                  if (quizSections.length > 0) {
                    const rootMc = Array.isArray(examData?.multipleChoice) ? examData.multipleChoice : [];
                    const rootOe = Array.isArray(examData?.openEnded) ? examData.openEnded : [];
                    if (rootMc.length > 0 || rootOe.length > 0) pushOrderedBucket(rootMc, rootOe);
                    quizSections.forEach((sec: any) => {
                      pushOrderedBucket(
                        Array.isArray(sec?.multipleChoice) ? sec.multipleChoice : [],
                        Array.isArray(sec?.openEnded) ? sec.openEnded : []
                      );
                    });
                  } else {
                    pushOrderedBucket(
                      Array.isArray(examData?.multipleChoice) ? examData.multipleChoice : [],
                      Array.isArray(examData?.openEnded) ? examData.openEnded : []
                    );
                  }
                } else {
                  const navMc = collectExamMultipleChoice(examData);
                  const navOe = collectQuizOpenEnded(examData);
                  navMc.forEach((q: any, idx: number) => {
                    navItems.push({
                      num: navItems.length + 1,
                      anchorId: `q_mc_${q.id || idx}`,
                      answered: hasMcAnswer(answers.mc?.[q.id]),
                      shortType: "Scelta multipla",
                    });
                  });
                  navOe.forEach((q: any, idx: number) => {
                    navItems.push({
                      num: navItems.length + 1,
                      anchorId: `q_oe_${q.id || idx}`,
                      answered: isOpenItemAnswered(q),
                      shortType: openShortType(q),
                    });
                  });
                }
                const navRq = Array.isArray(examData?.reflectionQuestions) ? examData.reflectionQuestions : [];
                navRq.forEach((q: any, idx: number) => {
                  navItems.push({
                    num: navItems.length + 1,
                    anchorId: `q_rq_${q.id || idx}`,
                    answered: Boolean((answers.oe[q.id] || answers.wbRq[q.id] || "").trim()),
                    shortType: "Riflessione",
                  });
                });
              } else {
                const rootMc = Array.isArray(examData?.multipleChoice) ? examData.multipleChoice : [];
                rootMc.forEach((q: any, idx: number) => {
                  navItems.push({
                    num: navItems.length + 1,
                    anchorId: `wb_root_mc_${q.id || idx}`,
                    answered: hasMcAnswer(answers.mc?.[q.id]),
                    shortType: "Scelta multipla",
                  });
                });
                const rootFibNav = Array.isArray(examData?.fillInTheBlank) ? examData.fillInTheBlank : [];
                rootFibNav.forEach((f: any, fIdx: number) => {
                  navItems.push({
                    num: navItems.length + 1,
                    anchorId: `wb_root_fib_${f.id || fIdx}`,
                    answered: Boolean((answers.wbFib[f.id] || "").trim()),
                    shortType: "Completamento",
                  });
                });
                const rootRqNav = Array.isArray(examData?.reflectionQuestions) ? examData.reflectionQuestions : [];
                rootRqNav.forEach((rq: any, rIdx: number) => {
                  navItems.push({
                    num: navItems.length + 1,
                    anchorId: `wb_root_rq_${rq.id || rIdx}`,
                    answered: Boolean((answers.wbRq[rq.id] || answers.oe[rq.id] || "").trim()),
                    shortType: "Riflessione",
                  });
                });
                const wbSections = Array.isArray(examData?.sections) ? examData.sections : [];
                wbSections.forEach((sec: any, sIdx: number) => {
                  (sec.fillInTheBlank || []).forEach((f: any, fIdx: number) => {
                    navItems.push({
                      num: navItems.length + 1,
                      anchorId: `wb_sec_${sIdx}_fib_${f.id || fIdx}`,
                      answered: Boolean((answers.wbFib[f.id] || "").trim()),
                      shortType: "Completamento",
                    });
                  });
                  (sec.multipleChoice || []).forEach((q: any, mIdx: number) => {
                    navItems.push({
                      num: navItems.length + 1,
                      anchorId: `wb_sec_${sIdx}_mc_${q.id || mIdx}`,
                      answered: hasMcAnswer(answers.mc?.[q.id]),
                      shortType: "Scelta multipla",
                    });
                  });
                  (sec.reflectionQuestions || []).forEach((rq: any, rIdx: number) => {
                    navItems.push({
                      num: navItems.length + 1,
                      anchorId: `wb_sec_${sIdx}_rq_${rq.id || rIdx}`,
                      answered: Boolean((answers.wbRq[rq.id] || answers.oe[rq.id] || "").trim()),
                      shortType: "Riflessione",
                    });
                  });
                });
              }
              if (navItems.length === 0) return null;
              const doneCount = navItems.filter((it) => it.answered).length;
              const missingCount = navItems.length - doneCount;
              const flaggedItems = navItems.filter((it) => Boolean(flaggedQuestions[it.anchorId]));
              const flaggedCount = flaggedItems.length;
              const pct = Math.round((doneCount / navItems.length) * 100);
              const effectiveFilter =
                navFilter === "missing" && missingCount > 0
                  ? "missing"
                  : navFilter === "flagged" && flaggedCount > 0
                  ? "flagged"
                  : "all";
              const visibleNavItems =
                effectiveFilter === "missing"
                  ? navItems.filter((it) => !it.answered)
                  : effectiveFilter === "flagged"
                  ? flaggedItems
                  : navItems;
              return (
                <div className="mb-6 p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#0C0F14]/55 border border-[#DCE2EC] dark:border-white/10 space-y-2.5 text-left">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Progresso Prova: <span className="font-mono text-blue-700 dark:text-blue-300">{doneCount}/{navItems.length}</span>
                      </span>
                      <span className={`text-[11px] font-semibold ${missingCount === 0 ? "text-blue-700 dark:text-blue-300" : "text-amber-700 dark:text-amber-300"}`}>
                        {missingCount === 0 ? "Tutte completate ✓" : `${missingCount} da completare`}
                      </span>
                      {flaggedCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                          <Bookmark className="w-3 h-3 fill-current" />
                          <span>{flaggedCount} da rivedere</span>
                        </span>
                      )}
                    </div>
                    {(missingCount > 0 || flaggedCount > 0) && navItems.length > 2 && (
                      <div className="flex items-center gap-1.5 flex-wrap self-start sm:self-auto">
                        {effectiveFilter !== "all" && (
                          <button
                            type="button"
                            onClick={() => setNavFilter("all")}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors bg-white dark:bg-[#131820]/70 border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                          >
                            Mostra tutti
                          </button>
                        )}
                        {missingCount > 0 && (
                          <button
                            type="button"
                            aria-pressed={effectiveFilter === "missing"}
                            onClick={() => setNavFilter((prev) => (prev === "missing" ? "all" : "missing"))}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                              effectiveFilter === "missing"
                                ? "bg-amber-500/20 border-amber-400/50 text-amber-800 dark:text-amber-200"
                                : "bg-white dark:bg-[#131820]/70 border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                            }`}
                          >
                            Solo mancanti ({missingCount})
                          </button>
                        )}
                        {flaggedCount > 0 && (
                          <button
                            type="button"
                            aria-pressed={effectiveFilter === "flagged"}
                            onClick={() => setNavFilter((prev) => (prev === "flagged" ? "all" : "flagged"))}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                              effectiveFilter === "flagged"
                                ? "bg-amber-500/25 border-amber-500/60 text-amber-900 dark:text-amber-100"
                                : "bg-white dark:bg-[#131820]/70 border-amber-500/35 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10"
                            }`}
                          >
                            <Bookmark className="w-3 h-3 fill-current" />
                            <span>Da rivedere ({flaggedCount})</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="h-1.5 w-full bg-white dark:bg-[#131820] rounded-full overflow-hidden border border-slate-200/80 dark:border-white/5">
                    <div
                      className="h-full transition-all duration-300 bg-blue-500 dark:bg-blue-400"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    {visibleNavItems.map((it) => {
                      const isFlagged = Boolean(flaggedQuestions[it.anchorId]);
                      return (
                        <button
                          key={it.anchorId}
                          type="button"
                          onClick={() => jumpToQuestionAnchor(it.anchorId)}
                          title={`Vai al quesito ${it.num} (${it.shortType})${isFlagged ? " · Segnato da rivedere" : ""}`}
                          aria-label={`Vai al quesito ${it.num}, ${it.shortType}${it.answered ? ", completato" : ", da completare"}${isFlagged ? ", segnato da rivedere" : ""}`}
                          className={`relative w-7 h-7 rounded-lg text-xs font-mono font-bold border transition-all cursor-pointer flex items-center justify-center ${
                            isFlagged
                              ? "bg-amber-500/20 border-amber-500/65 text-amber-900 dark:text-amber-200 hover:bg-amber-500/30"
                              : it.answered
                              ? "bg-blue-500/20 border-blue-500/45 text-blue-800 dark:text-blue-200 hover:bg-blue-500/30"
                              : "bg-white/95 dark:bg-[#131820]/80 border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:border-amber-400/60 hover:text-amber-800 dark:hover:text-amber-200"
                          }`}
                        >
                          {it.num}
                          {isFlagged && (
                            <span
                              aria-hidden="true"
                              className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border border-white dark:border-[#0C0F14]"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <Suspense
              fallback={
                <div className="py-10 text-center text-slate-500 text-xs flex flex-col items-center justify-center gap-2">
                  <RefreshCw className="w-5 h-5 animate-spin text-blue-700 dark:text-blue-400" />
                  <span>Caricamento quesiti della prova...</span>
                </div>
              }
            >
              <StudentExamQuestionsBody
                examType={examType}
                examData={examData}
                answers={answers}
                checkedChecklist={checkedChecklist}
                onToggleChecklistItem={(itemKey, nextChecked) =>
                  setCheckedChecklist((prev) => ({ ...prev, [itemKey]: nextChecked }))
                }
                onSelectMC={handleSelectMC}
                onInputOE={handleInputOE}
                onInputFib={handleInputFib}
                onInputRq={handleInputRq}
                renderSpeakButton={renderSpeakButton}
                renderFlagButton={renderFlagButton}
              />
            </Suspense>

            {(() => {
              const flaggedKeys = Object.keys(flaggedQuestions).filter((k) => flaggedQuestions[k]);
              if (flaggedKeys.length === 0) return null;
              return (
                <div className="mt-6 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-left">
                  <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200 font-semibold">
                    <Bookmark className="w-4 h-4 fill-current shrink-0 text-amber-700 dark:text-amber-300" />
                    <span>
                      Hai {flaggedKeys.length} {flaggedKeys.length === 1 ? "quesito segnato" : "quesiti segnati"} da rivedere prima della consegna.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const target = flaggedKeys.find((k) => Boolean(document.getElementById(k))) || flaggedKeys[0];
                      if (target) jumpToQuestionAnchor(target);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-colors cursor-pointer self-start sm:self-auto shrink-0"
                  >
                    Vai al primo segnato
                  </button>
                </div>
              );
            })()}

            <ExamSubmitGateFooter
              store={timerUiStore}
              onSubmitPrompt={handleSubmitQuizPrompt}
            />
          </div>
        </div>
      )}

      {/* Screen 4: Metacognitive self-assessment dialogue window */}
      {activeScreen === "self-assessment" && (
        <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-6 sm:p-10 rounded-2xl max-w-lg mx-auto text-center">
          <div className="w-12 h-12 bg-blue-500/10 border border-blue-500/25 rounded-xl flex items-center justify-center text-blue-700 dark:text-blue-400 mx-auto mb-5">
            <CheckCircle className="w-6 h-6" />
          </div>

          <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-[#F3F5F8] mb-3 tracking-tight">
            Autovalutazione metacognitiva
          </h2>
          <p className="text-sm text-slate-600 dark:text-[#A3AFBF] leading-relaxed mb-8">
            Prima della correzione, rifletti brevemente sul tuo lavoro: che voto complessivo (da 2 a 10) ritieni di meritare?
          </p>

          <div className="space-y-6">
            <select
              aria-label="Seleziona il voto di autovalutazione"
              value={studentSelfGrade}
              onChange={(e) => setStudentSelfGrade(e.target.value)}
              className="w-full max-w-xs mx-auto py-3 px-4 bg-slate-100 dark:bg-[#0C0F14] border border-slate-300/80 dark:border-white/[0.12] rounded-xl text-slate-900 dark:text-[#F3F5F8] font-semibold text-center focus:outline-none focus:border-blue-400 transition-colors"
            >
              <option value="">Seleziona un voto complessivo...</option>
              <option value="10">10 (Eccellente, approfondito, privo di errori)</option>
              <option value="9">9 (Ottimo, argomentazioni ricche e complete)</option>
              <option value="8">8 (Buono, concetti chiari e ben argomentati)</option>
              <option value="7">7 (Discreto, ho capito e risposto a tutto)</option>
              <option value="6">6 (Sufficiente, ho fatto il minimo indispensabile)</option>
              <option value="5">5 (Quasi sufficiente, ho avuto alcune difficoltà)</option>
              <option value="4">4 (Insufficiente, risposte telegrafiche o lacunose)</option>
              <option value="3">3 (Gravemente insufficiente)</option>
              <option value="2">2 (Scena muta / Difficoltà totali)</option>
            </select>

            <div className="pt-4 flex flex-col sm:flex-row justify-center items-center gap-3">
              {!isTimeCurrentlyExpired() ? (
                <button
                  type="button"
                  onClick={() => setActiveScreen("exam-space")}
                  className="w-full sm:w-auto px-5 py-3 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white rounded-xl font-semibold text-xs transition-colors cursor-pointer"
                >
                  Torna al foglio
                </button>
              ) : (
                <div className="text-xs text-rose-700 dark:text-rose-300 font-medium py-2.5 px-4 bg-rose-500/10 border border-rose-500/25 rounded-xl">
                  Tempo scaduto: modifiche disabilitate.
                </div>
              )}
              <SelfAssessmentSubmitButton
                store={timerUiStore}
                onFinalSubmit={() => void handleFinalSubmit()}
              />
            </div>
          </div>
        </div>
      )}

      {/* Screen 5: Evaluating screen loading animation */}
      {activeScreen === "evaluating" && (
        <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-10 sm:p-12 rounded-2xl text-center flex flex-col items-center justify-center min-h-[340px]">
          <div className="relative mb-6">
            <div className="w-14 h-14 rounded-full border-4 border-slate-200 dark:border-[#242D3B] border-t-blue-400 animate-spin" />
            <GraduationCap className="w-5 h-5 text-[#4338CA] dark:text-[#818CF8] absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
          </div>
          <h3 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-[#F3F5F8] mb-2">
            Valutazione in corso...
          </h3>
          <p className="text-sm text-slate-600 dark:text-[#A3AFBF] max-w-sm mb-4">
            Analisi delle risposte, dei nessi argomentativi e calcolo del prospetto finale.
          </p>
          <div className="text-xs bg-slate-100 dark:bg-[#0C0F14] py-1.5 px-4 rounded-xl border border-[#DCE2EC] dark:border-white/[0.08] font-mono text-blue-700 dark:text-blue-300 max-w-md">
            {savingStatus}
          </div>
        </div>
      )}

      {/* Screen 6: Final Results with detailed layout (Lazy code-split) */}
      {activeScreen === "results" && (
        <Suspense
          fallback={
            <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-8 rounded-2xl text-center text-sm text-slate-600 dark:text-slate-400">
              Caricamento scheda risultati...
            </div>
          }
        >
          <StudentResultsView
            user={user}
            assignedFila={assignedFila}
            examType={examType}
            examData={examData}
            answers={answers}
            evaluation={evaluation}
            studentSelfGrade={studentSelfGrade}
            behavior={behavior}
            deferSolutionsSession={deferSolutionsSession}
            solutionsReleased={solutionsReleased}
            sessionAutoRelease={sessionAutoRelease}
            lastBaseSessionExpiryMs={lastBaseSessionExpiryMsRef.current}
            expiryTime={expiryTime}
            sessionCreatedAt={sessionCreatedAt}
            sessionMaxExtendedExpiry={sessionMaxExtendedExpiry}
            besExtraTimePercent={besExtraTimePercent}
            unlockSolutionsError={unlockSolutionsError}
            onRetryUnlockSolutions={() => {
              setUnlockSolutionsError("");
              setRemoteSolutionsReady(true);
              setUnlockRetryNonce((n) => n + 1);
            }}
            allowRecoveryPlanSession={allowRecoveryPlanSession}
            activePlanHtml={activePlanHtml}
            setActivePlanHtml={setActivePlanHtml}
            generatingPlan={generatingPlan}
            setGeneratingPlan={setGeneratingPlan}
            recoveryProgress={recoveryProgress}
            setRecoveryProgress={setRecoveryProgress}
            recoveryAbortRef={recoveryAbortRef}
            sessionRunId={sessionRunId}
            sessionPin={sessionPin}
            resolvedStudentClass={resolvedStudentClass}
            activeSubmissionId={activeSubmissionId}
            persistRecoveryPlanToCloud={persistRecoveryPlanToCloud}
            onInfractionToast={setInfractionToastMsg}
            onReloadHistory={loadHistory}
            onAppAlert={(msg) => setAppAlert({ msg })}
            savingStatus={savingStatus}
            pendingCloudSave={pendingCloudSave}
            retryingCloudSave={retryingCloudSave}
            onRetryCloudSave={() => {
              if (pendingCloudSave) {
                void persistEvaluatedSubmissionToCloud(pendingCloudSave.rescue, pendingCloudSave.finalEval);
              }
            }}
            onOpenPrintModal={() => setShowPrintModal(true)}
            onRestart={handleRestart}
            GradeCalculationReportComponent={GradeCalculationReport}
          />
        </Suspense>
      )}

      {/* On-demand overlays (Fullscreen, Split-Screen, Infraction, Missing Questions, Notice History) */}
      {(isFullscreenBlocked || isSplitScreenBlocked || Boolean(infractionModalMsg) || showMissingQuestionsModal || showNoticeHistory) && (
        <Suspense fallback={null}>
          <StudentExamOverlays
            isFullscreenBlocked={isFullscreenBlocked}
            isExamActive={isExamActive}
            avvisoMaxSec={sev.avvisoMaxSec}
            onRestoreFullscreen={() => {
              setIsFullscreenBlocked(false);
              closeFullscreenExit();
            }}
            isSplitScreenBlocked={isSplitScreenBlocked}
            onSplitScreenRecheck={(next) => {
              setSplitScreenInfo(next);
              if (!next.isSplit) {
                setIsSplitScreenBlocked(false);
              }
            }}
            infractionModalMsg={infractionModalMsg}
            onDismissInfractionModal={() => setInfractionModalMsg(null)}
            showMissingQuestionsModal={showMissingQuestionsModal}
            missingQuestionsList={missingQuestionsList}
            onCloseMissingModal={handleCloseMissingModal}
            onJumpToMissingQuestion={handleJumpToMissingQuestion}
            showNoticeHistory={showNoticeHistory}
            noticeHistory={noticeHistory}
            onCloseNoticeHistory={() => setShowNoticeHistory(false)}
          />
        </Suspense>
      )}

      {/* Hard exam lock: leaving the page freezes the exam until the teacher unlocks it directly from the live monitor */}
      {examLocked && activeScreen !== "evaluating" && activeScreen !== "results" && (
        <div className="fixed inset-0 bg-[#F7F8FA]/95 dark:bg-[#080A0E]/95 z-[100000] flex flex-col justify-center items-center p-6 text-center leading-relaxed backdrop-blur-sm animate-fadeIn">
          <div className="p-4 bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-400 rounded-2xl mb-5">
            <Lock className="w-10 h-10" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-[#F3F5F8] mb-2 uppercase tracking-wide">
            Prova Bloccata
          </h2>
          <p className="text-sm text-rose-900 dark:text-rose-100/90 max-w-lg mb-2 leading-relaxed">
            La pagina o la modalità a schermo intero è stata abbandonata durante lo svolgimento della prova
            {lockReason ? ` (${lockReason})` : ""}. Le risposte salvate finora sono al sicuro.
          </p>

          <div className="w-full max-w-md bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-2xl p-5 my-3 space-y-3 text-left shadow-2xl">
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <p className="text-xs font-bold text-blue-700 dark:text-blue-300">
                In attesa dello sblocco da parte del docente...
              </p>
            </div>
            <p className="text-xs text-slate-700 dark:text-[#C6D0DF] leading-relaxed">
              Avvisa il docente: sbloccherà la tua prova <b>con 1 click direttamente dal Monitor d'Aula</b> della sua postazione, senza bisogno di codici.
            </p>
            <div className="flex items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-white/[0.06] text-[11px] text-slate-600 dark:text-[#8E9AAE] font-mono">
              <Wifi className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>Sincronizzazione real-time attiva: la schermata ripartirà automaticamente.</span>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => void handleManualUnlockCheck()}
                disabled={checkingUnlockStatus}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUnlockStatus ? "animate-spin" : ""}`} />
                <span>{checkingUnlockStatus ? "Verifica sblocco in corso..." : "Il docente mi ha sbloccato: verifica ora"}</span>
              </button>
              {unlockCheckFeedback && (
                <p className="mt-2 text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2 leading-relaxed">
                  {unlockCheckFeedback}
                </p>
              )}
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-[#6F7B91] max-w-sm leading-relaxed">
            Non chiudere la pagina: se il docente ha già premuto «Sblocca» e lo schermo non si aggiorna subito, premi il pulsante qui sopra.
          </p>
        </div>
      )}

      {/* Infraction & Missing Questions overlays moved to lazy StudentExamOverlays */}
      {appAlert && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Avviso applicazione"
          className="fixed inset-0 bg-slate-900/50 dark:bg-[#080A0E]/85 backdrop-blur-sm z-[9999] flex flex-col justify-center items-center p-6 text-center leading-relaxed"
        >
          <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-2xl p-6 max-w-md w-full shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
            <p className="text-sm text-slate-900 dark:text-[#F3F5F8] max-w-md mb-6 whitespace-pre-line text-left leading-relaxed">
              {appAlert.msg}
            </p>
            <button
              type="button"
              onClick={() => { appAlert.onOk?.(); setAppAlert(null); }}
              className="px-8 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl max-w-xs transition-colors active:scale-95 cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}
      {/* Always-on floating live notices (individual + class broadcast), visible above all overlays */}
      {(teacherNoticeBanner || classNoticeBanner) && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[100010] w-[calc(100%-2rem)] max-w-xl space-y-2 pointer-events-none">
          {teacherNoticeBanner && (
            <div
              role="alert"
              aria-live="assertive"
              className="pointer-events-auto p-3.5 rounded-xl bg-white dark:bg-[#131820] border border-[#818CF8]/50 text-slate-900 dark:text-[#F3F5F8] flex items-start justify-between gap-3 shadow-[0_16px_48px_rgba(0,0,0,0.6)] animate-fadeIn"
            >
              <div className="flex items-start gap-2.5 text-left">
                <Info className="w-5 h-5 text-[#4338CA] dark:text-[#818CF8] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#4338CA] dark:text-[#818CF8]">
                    Avviso Personale del Docente
                  </p>
                  <p className="text-sm text-slate-900 dark:text-[#F3F5F8] leading-relaxed mt-0.5">
                    {teacherNoticeBanner.text}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissedTeacherNoticeAtRef.current = teacherNoticeBanner.at;
                  lastTeacherNoticeAckAtRef.current = new Date().toISOString();
                  setTeacherNoticeBanner(null);
                  const currentStatus =
                    activeScreen === "self-assessment"
                      ? "self_evaluating"
                      : isExamActive
                      ? "in_progress"
                      : "waiting";
                  void syncLiveProgressRef.current(currentStatus);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] text-slate-900 dark:text-[#F3F5F8] text-xs font-semibold shrink-0 cursor-pointer flex items-center gap-1"
                title="Chiudi e conferma lettura avviso"
              >
                <X className="w-3.5 h-3.5" />
                <span>Ho capito</span>
              </button>
            </div>
          )}

          {classNoticeBanner && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-auto p-3.5 rounded-xl bg-white dark:bg-[#131820] border border-blue-500/45 text-slate-900 dark:text-[#F3F5F8] flex items-start justify-between gap-3 shadow-[0_16px_48px_rgba(0,0,0,0.6)] animate-fadeIn"
            >
              <div className="flex items-start gap-2.5 text-left">
                <Megaphone className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                    {classNoticeBanner.targetClass
                      ? `Avviso alla Classe ${classNoticeBanner.targetClass}`
                      : "Avviso a Tutta la Classe"}
                  </p>
                  <p className="text-sm text-slate-900 dark:text-[#F3F5F8] leading-relaxed mt-0.5">
                    {classNoticeBanner.text}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissedClassNoticeAtRef.current = classNoticeBanner.at;
                  lastClassNoticeAckAtRef.current = new Date().toISOString();
                  setClassNoticeBanner(null);
                  const currentStatus =
                    activeScreen === "self-assessment"
                      ? "self_evaluating"
                      : isExamActive
                      ? "in_progress"
                      : "waiting";
                  void syncLiveProgressRef.current(currentStatus);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] text-slate-900 dark:text-[#F3F5F8] text-xs font-semibold shrink-0 cursor-pointer flex items-center gap-1"
                title="Chiudi e conferma lettura avviso di classe"
              >
                <X className="w-3.5 h-3.5" />
                <span>Ho capito</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Persistent Notice History Modal moved to lazy StudentExamOverlays */}

      {infractionToastMsg && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100015] max-w-md w-[calc(100%-2rem)] px-4 py-2.5 bg-white dark:bg-[#131820] border border-amber-500/45 rounded-xl text-amber-900 dark:text-amber-100 text-xs text-center shadow-[0_16px_48px_rgba(0,0,0,0.6)] animate-fadeIn">
          {/^[🟢🛡️✅⚠️🔓📩⏳📌📢⏱]/u.test(infractionToastMsg) ? infractionToastMsg : `⚠️ ${infractionToastMsg}`}
        </div>
      )}

      {/* Official Printable Report Modal */}
      {showPrintModal && (() => {
        const printFloorKey = sessionPin ? `${sessionPin}_${sessionRunId || "default"}` : "";
        const printFloor = printFloorKey ? infractionFloorBySessionRef.current[printFloorKey] : undefined;
        return (
          <Suspense fallback={null}>
            <PrintableReportModal
              isOpen={showPrintModal}
              onClose={() => setShowPrintModal(false)}
              deferredSolutionsLocked={deferSolutionsSession && !solutionsReleased}
              submission={{
                Nome: user?.displayName || "Studente",
                Email: user?.email || "",
                Tipo: examType === "quiz" ? "Quiz" : "Workbook",
                Pin: sessionPin,
                ...(resolvedStudentClass ? { Classe: resolvedStudentClass } : {}),
                Timestamp: new Date().toISOString(),
                Voto_Suggerito: evaluation?.suggestedGrade || "",
                Autovalutazione: studentSelfGrade,
                AntiCopia_TabSwitch: Math.max(behavior.tabSwitches || 0, printFloor?.tabSwitches || 0),
                AntiCopia_IncollaBloccato: Math.max(behavior.pasteAttempts || 0, printFloor?.pasteAttempts || 0),
                AntiCopia_SchermoDiviso: Math.max(behavior.splitScreenAttempts || 0, printFloor?.splitScreenAttempts || 0),
                Full_Evaluation: evaluation,
                Risposte_Studente: answers,
                Domande_Esame: examData,
                ...(activePlanHtml ? { Piano_Recupero: activePlanHtml } : {}),
                Soluzioni_Differite: deferSolutionsSession && !solutionsReleased,
                ...(assignedFilaRef.current ? { Assigned_Fila: assignedFilaRef.current } : {}),
              }}
              examTitle={examData?.title}
              examImages={examData?.images}
            />
          </Suspense>
        );
      })()}

      {/* Official Printable Report Modal for History Submissions */}
      {Boolean(printPastSub) && (() => {
        const unlockedPrintExam = printPastSub ? unlockedPastSubmissions[printPastSub.id]?.examData : null;
        const parsedPrintExam =
          !printPastSub?.Session_Titolo || !unlockedPrintExam?.images
            ? safeParseJson(printPastSub?.Domande_Esame)
            : null;
        return (
        <Suspense fallback={null}>
          <PrintableReportModal
            isOpen={!!printPastSub}
            onClose={() => setPrintPastSub(null)}
            deferredSolutionsLocked={Boolean(printPastSub?.Soluzioni_Differite) && !pastSessionSolutionsReleased[printPastSub?.id]}
            submission={
              printPastSub
                ? {
                    ...printPastSub,
                    ...(unlockedPrintExam
                      ? { Domande_Esame: unlockedPrintExam }
                      : {}),
                    ...(unlockedPastSubmissions[printPastSub.id]?.mainErrors
                      ? { Errori_Principali: unlockedPastSubmissions[printPastSub.id].mainErrors }
                      : {}),
                  }
                : null
            }
            examTitle={printPastSub?.Session_Titolo || parsedPrintExam?.title}
            examImages={unlockedPrintExam?.images || parsedPrintExam?.images}
          />
        </Suspense>
        );
      })()}
    </div>
  );
}
