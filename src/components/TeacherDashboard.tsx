import React, { useState, useEffect, useRef, Suspense } from "react";
export const __moduleReact = React;
// jspdf è caricato dinamicamente in handleExportPDF per non pesare il bundle iniziale

import { 
  collection, 
  getDocs, 
  getDocsFromCache,
  doc, 
  setDoc, 
  addDoc,
  getDoc,
  query, 
  where,
  orderBy,
  limit,
  startAfter,
  type QueryDocumentSnapshot,
  type DocumentData,
  deleteDoc,
  updateDoc,
  writeBatch
} from "firebase/firestore";
import {
  FileCode,
  AlertCircle,
  CheckCircle, 
  Search, 
  Trash2, 
  Download, 
  Clock, 
  ArrowLeft,
  X,
  FileText,
  ShieldCheck,
  RefreshCw,
  Eye,
  Wand2,
  Printer,
  Shuffle,
  Users,
  ChevronDown,
  ChevronUp,
  Award,
  BarChart2,
  HelpCircle,
  Layers,
  Copy,
  Check,
  PlusCircle,
  Undo2,
  FileUp,
  Archive,
  Volume2,
  Square,
  GraduationCap,
  Unlock,
  KeyRound,
  Monitor,
  Link2
} from "lucide-react";

import {
  dbFirestore,
  reportFirestoreError,
  isFirestoreQuotaExceededError,
  isClientFirestoreQuotaCoolingDown,
  noteClientFirestoreQuotaExceeded,
  clearClientFirestoreQuotaCooldown,
  FIRESTORE_QUOTA_UPGRADE_URL,
  OperationType,
  getAuthHeaders,
} from "../firebase";
import { SavedSubmission, LiveSessionSummary, ExamSummary, StudentSummary, ClassSummary, AiModalPrefill, BesOptions } from "../types";
import { TTS_VOICE_OPTIONS, TtsVoiceName, pickBestItalianSpeechVoice } from "../utils/speechUtils";
import { serializeExamForSubmission, serializeBoundedJson } from "../utils/submissionSerialization";
import { MAX_OFFLINE_RECEIPT_JSON_BYTES, parseOfflineSubmissionReceipts } from "../utils/offlineReceipt";
import {
  normalizeClassLabel,
  parseAllowedClassList,
  resolveSubmissionClass,
  compareClassLabels,
  buildClassSummaries,
  UNSPECIFIED_CLASS_LABEL
} from "../utils/classGrouping";
import { formatItalianDateTime, formatItalianScholasticGrade, formatObjectiveScoreLabel, formatSelfAssessmentDisplay, isFibAnswerCorrect, extractFibExpected, mcWeightedScore, fibWeightedScore, detectGibberish, detectGradeDiscrepancy, parseFlexibleTimestampMs, parseItalianGrade, computeGradeBreakdown, extractBreakdownFromSubmission, auditSubjectiveEvaluation, applySubjectiveRetouchToDetails, isEvaluationPending, isSubmissionPendingGrade, getPendingSubjectiveCount, safeParseJson, sanitizeAiHtml, isWorkbookExamData, collectExamMultipleChoice, collectQuizOpenEnded, collectWorkbookFillInTheBlank, collectWorkbookReflections, evaluateMcSelection, copyTextToClipboard, downloadBlobFile } from "../utils";
import {
  deriveStudentPseudonym,
  getSubmissionBlindCode,
  getStudentRosterBlindCode,
  scrubAnswersForAi,
} from "../utils/privacyPseudonym";
import {
  autoCorrectExamJSON,
  canAutoCorrectStructure,
  tolerantJsonParse,
  normalizeExamStructure,
  ExamCorrectionResult
} from "../utils/examStructureRepair";
import {
  listLibraryExams,
  readLocalLibraryExams,
  loadLibraryExamBody,
  hasPendingLocalLibrarySync,
  saveLibraryExam,
  deleteLibraryExam,
  renameLibraryExam,
  belongsToTeacherEmail,
  countLibraryQuestions,
  downloadTextFile,
  buildLibraryBackup,
  parseLibraryBackup,
  MAX_LIBRARY_BACKUP_BYTES,
  sanitizeWorkbookExamJson,
  libraryFilename,
  ExamLibraryItem
} from "../utils/examLibrary";
import { TeacherActionSummaryBar } from "./TeacherActionSummaryBar";
import { TeacherSubmissionsFilterBar } from "./TeacherSubmissionsFilterBar";
import { TeacherChronologicalTable } from "./TeacherChronologicalTable";
import StudentProgressSparkline from "./StudentProgressSparkline";
import { computeStudentProgressTrend, StudentGradeSample } from "../utils/studentTrend";
import { chunkArray, countTodaySubmissions } from "../utils/archiveCleanup";
import { lazyWithRetry } from "../utils/lazyWithRetry";
const ExamLibraryPanel = lazyWithRetry(() => import("./ExamLibraryPanel"), "exam_library");
const AiExamGeneratorModal = lazyWithRetry(() => import("./AiExamGeneratorModal"), "ai_exam_gen");
const ClassroomLiveMonitor = lazyWithRetry(() => import("./ClassroomLiveMonitor"), "live_monitor");
const PrintableReportModal = lazyWithRetry(() => import("./PrintableReportModal"), "printable_report");
const PrintableLedgerModal = lazyWithRetry(() => import("./PrintableLedgerModal"), "printable_ledger");
const ExamItemAnalysisPanel = lazyWithRetry(() => import("./ExamItemAnalysisPanel"), "item_analysis");
const SubmissionDetailModal = lazyWithRetry(() => import("./SubmissionDetailModal"), "submission_detail");
const ExamPreviewModal = lazyWithRetry(() => import("./ExamPreviewModal"), "exam_preview");
const GoogleFormsImportModal = lazyWithRetry(() => import("./GoogleFormsImportModal"), "google_forms_import");
const ZeroPiiRosterModal = lazyWithRetry(
  () => import("./ZeroPiiRosterModal").then((m) => ({ default: m.ZeroPiiRosterModal })),
  "zero_pii_roster"
);
const ElectronicRegisterExportModal = lazyWithRetry(
  () => import("./ElectronicRegisterExportModal").then((m) => ({ default: m.ElectronicRegisterExportModal })),
  "electronic_register_export"
);
const TeacherArchiveModal = lazyWithRetry(
  () => import("./TeacherArchiveModal").then((m) => ({ default: m.TeacherArchiveModal })),
  "teacher_archive"
);
const TeacherAccessHelpModal = lazyWithRetry(
  () => import("./TeacherAccessHelpModal").then((m) => ({ default: m.TeacherAccessHelpModal })),
  "teacher_access_help"
);
import { isDeferredUnlockedForStudent, addMinutesToExpiryIso } from "../utils/deferredSolutions";
import { parseExamExpiryMs, resolveEnforceMinSubmitTime } from "../utils/examTimeGate";
import {
  stripExamAnswers,
  restoreExamFromTeacherSources,
  validateExamKeysForLaunch,
  reconstructExamMcOrder,
  applyMcOptionOrderToExam,
} from "../utils/examSecurity";
import { extractReusableExamFromSubmissions } from "../utils/examPreview";
import { sanitizeCsvCell, formatPlainRegisterNote } from "../utils/gradebookExport";
import { fetchWithAuthRetry, fetchWithTimeout, isTransientProxyStatus, parseRetryAfterMs, withPromiseTimeout, sleepAbortable } from "../utils/networkResilience";
import {
  buildDeterministicSubmissionDocId,
  countDeferredSelfEvaluatingLiveStudents,
  mergeLiveExpirySnapshots,
  partitionPendingNvSubmissions,
  selectAutoRecoverableExpiredNvSubmissions,
  selectDueSessionExpiryFinalizations,
  selectOrphanedArchivedSessionsToPurge,
  selectPendingNvSubmissionsForSession,
  selectUnsubmittedExpiredLiveStudents,
  type LiveStudentExpirySnapshot,
} from "../utils/examExpiryGrading";
import {
  ZeroPiiClassRoster,
  buildZeroPiiLookupMap,
  clearZeroPiiSessionCache,
  extractZeroPiiCodeFromEntity,
  formatSubmissionEmailOrCode,
  getSubmissionStudentGroupKey,
  inferClassFromZeroPiiCode,
  isValidZeroPiiCode,
  isZeroPiiSubmission,
  isZeroPiiSyntheticEmail,
  loadZeroPiiSessionCache,
  normalizeZeroPiiCode,
  resolveZeroPiiDisplayName,
  saveZeroPiiSessionCache,
  sortZeroPiiRostersByClass,
} from "../utils/zeroPiiRoster";

interface TeacherDashboardProps {
  user: any;
  onBack: () => void;
}

/**
 * Backwards-compatible wrapper around the shared Italian grade parser.
 * Sorting code expects -1 for "not assessable", while the shared parser
 * returns NaN to stay honest about the absence of a numeric grade.
 */
function parseSubmissionNumericGrade(val: any): number {
  const n = parseItalianGrade(val);
  return Number.isFinite(n) ? n : -1;
}

function parseInfractionClock(t: any): number | null {
  const m = String(t || "").match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0));
}

// Structured-part accuracy (MC or FIB, weight-aware) for borderline detection
function submissionStructuredAccuracy(sub: SavedSubmission): number | null {
  try {
    const domande = safeParseJson(sub.Domande_Esame);
    const ans = safeParseJson(sub.Risposte_Studente);
    if (sub.Tipo === "Quiz") {
      const mcList = collectExamMultipleChoice(domande);
      if (mcList.length === 0) return null;
      const mcs = mcWeightedScore(mcList, ans?.mc || {});
      return mcs.weightedTotal > 0 ? mcs.weightedCorrect / mcs.weightedTotal : null;
    }
    const fibList = collectWorkbookFillInTheBlank(domande);
    const wbMcList = collectExamMultipleChoice(domande);
    if (fibList.length === 0 && wbMcList.length === 0) return null;
    const fibAnswers = ans?.wbFib || ans?.fib || {};
    const fibs = fibWeightedScore(fibList, fibAnswers, isFibAnswerCorrect);
    const mcs = mcWeightedScore(wbMcList, ans?.mc || {});
    const total = fibs.weightedTotal + mcs.weightedTotal;
    return total > 0 ? (fibs.weightedCorrect + mcs.weightedCorrect) / total : null;
  } catch {
    return null;
  }
}

function safeTimeMs(value?: string | number | null): number {
  return parseFlexibleTimestampMs(value);
}

// Borderline case: math grade in [5.5, 6) but solid structured part (>=70%).
// Never flag pending (N.V.) submissions that hold a stale numeric grade.
// The final call belongs to the teacher, never to an automatic bump.
function isBorderlineSubmission(sub: SavedSubmission): boolean {
  if (isSubmissionPendingGrade(sub)) return false;
  const n = parseSubmissionNumericGrade(sub.Voto_Suggerito);
  if (isNaN(n) || n < 5.5 || n >= 6) return false;
  const acc = submissionStructuredAccuracy(sub);
  return acc !== null && acc >= 0.7;
}

/**
 * Grade to show in the registry, in the exports and in the header.
 *
 * A submission whose written open answers were never scored must read "N.V."
 * everywhere until a teacher explicitly validates a concrete manual grade.
 */
function displaySubmissionGrade(sub: any): string {
  if (isSubmissionPendingGrade(sub)) return "N.V.";
  return sub?.Voto_Suggerito || "N/A";
}

// Suspicious-pattern hint: bursts of 3+ episodes within 2 minutes suggest// real external consultation; isolated brief episodes are physiological
// (notifications, rotation, shake). Returns a hint string or null.
function clusterInfractionsHint(log: any[]): string | null {
  const times = (log || [])
    .map((inf) => parseInfractionClock(inf?.time))
    .filter((t): t is number => t !== null)
    .sort((a, b) => a - b);
  if (times.length < 3) return null;
  let bursts = 0;
  let maxBurst = 1;
  let cur = 1;
  for (let i = 1; i < times.length; i++) {
    let gap = times[i] - times[i - 1];
    if (gap < 0) gap += 86400; // midnight wrap
    if (gap <= 120) {
      cur++;
    } else {
      if (cur >= 3) bursts++;
      maxBurst = Math.max(maxBurst, cur);
      cur = 1;
    }
  }
  if (cur >= 3) bursts++;
  maxBurst = Math.max(maxBurst, cur);
  if (bursts === 0) return null;
  return `⚠️ ${maxBurst} episodi ravvicinati${bursts > 1 ? ` in ${bursts} raffiche` : ""}: schema compatibile con consultazione esterna. Episodi isolati e brevi restano fisiologici (notifiche, rotazione schermo).`;
}

/**
 * Re-runs the real AI evaluation through the same queue used by students.
 * Teacher recalculation must never invent a grade: it waits for the AI verdict
 * and returns the evaluation object produced by the server.
 */
async function requestAiReevaluation(
  payload: any,
  onQueueProgress?: (info: { status: "pending" | "processing"; position?: number }) => void,
  signal?: AbortSignal
): Promise<any> {
  const throwIfAborted = () => {
    if (signal?.aborted) {
      const err = new Error("Ricalcolo interrotto.");
      err.name = "AbortError";
      throw err;
    }
  };
  const sleepWithSignal = (ms: number) => sleepAbortable(ms, signal);

  throwIfAborted();

  const ENQUEUE_TIMEOUT_MS = 40_000;
  const MAX_ENQUEUE_ATTEMPTS = 3;
  const MAX_REENQUEUES = 4;

  const enqueueOnce = async () => {
    throwIfAborted();

    let enqueueResp: Response | null = null;
    let lastEnqueueErr: any = null;
    const enqueueBody = JSON.stringify({ ...payload, preferInline: true });

    for (let attempt = 1; attempt <= MAX_ENQUEUE_ATTEMPTS; attempt++) {
      throwIfAborted();
      if (attempt > 1) {
        await sleepWithSignal(1200 * attempt);
      }
      try {
        const resp = await fetchWithAuthRetry(
          "/api/evaluate/enqueue",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: enqueueBody,
          },
          getAuthHeaders,
          ENQUEUE_TIMEOUT_MS,
          signal
        );
        if (isTransientProxyStatus(resp.status) && attempt < MAX_ENQUEUE_ATTEMPTS) {
          lastEnqueueErr = new Error(`Server temporaneamente occupato (HTTP ${resp.status}).`);
          continue;
        }
        enqueueResp = resp;
        break;
      } catch (err: any) {
        if (err?.name === "AbortError" || signal?.aborted) throw err;
        lastEnqueueErr = err;
        if (attempt >= MAX_ENQUEUE_ATTEMPTS) throw err;
      }
    }
    if (!enqueueResp) {
      throw lastEnqueueErr || new Error("Impossibile accodare il ricalcolo sul server.");
    }

    const enqueueRaw = await enqueueResp.text();
    let enqueueData: any = {};
    try {
      enqueueData = enqueueRaw ? JSON.parse(enqueueRaw) : {};
    } catch {}

    if (!enqueueResp.ok) {
      throw new Error(enqueueData?.error || `Errore di rete durante l'accodamento (HTTP ${enqueueResp.status}).`);
    }
    if (enqueueData?.status === "failed") {
      throw new Error(enqueueData?.error || "La correzione IA è fallita sul server.");
    }
    return enqueueData;
  };

  let enqueueData = await enqueueOnce();
  if (enqueueData?.status === "completed") {
    if (!enqueueData.evaluation) {
      throw new Error("Il server non ha restituito la valutazione IA.");
    }
    return enqueueData.evaluation;
  }

  let jobId = enqueueData?.jobId;
  let jobToken = String(enqueueData?.jobToken || "");
  if (!jobId) {
    throw new Error("Il server non ha restituito un identificativo della correzione IA.");
  }

  onQueueProgress?.({
    status: enqueueData?.status === "processing" ? "processing" : "pending",
    position: Number(enqueueData?.position) || undefined,
  });

  const maxWaitMs = 10 * 60 * 1000;
  const POLL_TIMEOUT_MS = 15_000;
  const MAX_CONSECUTIVE_NET_ERRORS = 8;
  const startedAt = Date.now();
  let attempt = 0;
  let consecutiveNetErrors = 0;
  let reenqueues = 0;

  while (Date.now() - startedAt < maxWaitMs) {
    throwIfAborted();
    if (attempt > 0) {
      const baseDelay =
        consecutiveNetErrors > 0
          ? Math.min(1500 * consecutiveNetErrors, 4500)
          : Math.min(800 + attempt * 150, 3000);
      await sleepWithSignal(baseDelay + Math.random() * 300);
    }
    attempt++;

    const statusUrl = `/api/evaluate/status/${encodeURIComponent(jobId)}`;

    let statusResp: Response;
    try {
      statusResp = await fetchWithTimeout(
        statusUrl,
        { headers: jobToken ? { "x-job-token": jobToken } : undefined },
        POLL_TIMEOUT_MS,
        signal
      );
    } catch (err: any) {
      if (err?.name === "AbortError" || signal?.aborted) throw err;
      consecutiveNetErrors++;
      if (consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
        throw err || new Error("Errore di rete prolungato durante la verifica della correzione IA.");
      }
      continue;
    }

    if (isTransientProxyStatus(statusResp.status)) {
      consecutiveNetErrors++;
      if (consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
        throw new Error(`Servizio temporaneamente non raggiungibile (HTTP ${statusResp.status}). Riprova tra qualche istante.`);
      }
      const retryAfter = statusResp.status === 429 ? parseRetryAfterMs(statusResp) : null;
      if (retryAfter) {
        await sleepWithSignal(retryAfter);
      }
      continue;
    }

    consecutiveNetErrors = 0;

    if (statusResp.status === 404) {
      if (reenqueues < MAX_REENQUEUES) {
        reenqueues++;
        await sleepWithSignal(1000 * reenqueues);
        enqueueData = await enqueueOnce();
        if (enqueueData?.status === "completed") {
          if (!enqueueData.evaluation) {
            throw new Error("Il server non ha restituito la valutazione IA.");
          }
          return enqueueData.evaluation;
        }
        if (enqueueData?.jobId) {
          jobId = enqueueData.jobId;
          jobToken = String(enqueueData.jobToken || "");
          attempt = 0;
          continue;
        }
      }
      throw new Error("La sessione di correzione IA è scaduta o il server è stato riavviato. Riprova.");
    }
    if (!statusResp.ok) {
      throw new Error(`Errore di rete durante la verifica della correzione (HTTP ${statusResp.status}).`);
    }

    let statusData: any;
    try {
      statusData = await statusResp.json();
    } catch {
      consecutiveNetErrors++;
      if (consecutiveNetErrors > MAX_CONSECUTIVE_NET_ERRORS) {
        throw new Error("Risposta non valida dal server durante il ricalcolo. Riprova.");
      }
      continue;
    }

    if (statusData.status === "pending" || statusData.status === "processing") {
      onQueueProgress?.({
        status: statusData.status,
        position: typeof statusData.position === "number" ? statusData.position : undefined,
      });
    }
    if (statusData.status === "completed") {
      if (!statusData.evaluation) {
        throw new Error("Il server non ha restituito la valutazione IA.");
      }
      return statusData.evaluation;
    }
    if (statusData.status === "failed") {
      throw new Error(statusData.error || "La correzione IA è fallita sul server.");
    }
  }

  throw new Error("Tempo di attesa per la correzione IA scaduto. Riprova tra qualche minuto.");
}

const getCurrentTimeHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export default function TeacherDashboard({ user, onBack }: TeacherDashboardProps) {
  // Session config state
  const [materia, setMateria] = useState("");
  const [pin, setPin] = useState("");
  const [targetClass, setTargetClass] = useState("");
  const [restrictToAllowedClasses, setRestrictToAllowedClasses] = useState(false);
  const [expiryTime, setExpiryTime] = useState(getCurrentTimeHHMM);
  const [isExpiryCustom, setIsExpiryCustom] = useState(false);
  const timeInputRef = useRef<HTMLInputElement>(null);
  const reevalAbortRef = useRef<AbortController | null>(null);
  const gradeMutationInFlightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const controller = new AbortController();
    reevalAbortRef.current = controller;
    return () => {
      controller.abort();
      if (reevalAbortRef.current === controller) {
        reevalAbortRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (isExpiryCustom) return;
    const syncNow = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const next = getCurrentTimeHHMM();
      setExpiryTime((prev) => (prev === next ? prev : next));
    };
    const onVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) syncNow();
    };
    syncNow();
    const timer = setInterval(syncNow, 15000);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      clearInterval(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, [isExpiryCustom]);
  const [jsonText, setJsonText] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [validationOk, setValidationOk] = useState(false);
  const [pinStatus, setPinStatus] = useState("");
  const [autoCorrectionNotice, setAutoCorrectionNotice] = useState<ExamCorrectionResult | null>(null);
  const [canAutoRepair, setCanAutoRepair] = useState<boolean>(false);

  // Exam library (saved exams reusable across classes/sessions)
  const [library, setLibrary] = useState<ExamLibraryItem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [librarySaving, setLibrarySaving] = useState(false);
  const [libraryMsg, setLibraryMsg] = useState<string | null>(null);
  const [loadedLibraryItemId, setLoadedLibraryItemId] = useState<string | null>(null);
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryTypeFilter, setLibraryTypeFilter] = useState<"all" | "Quiz" | "Workbook">("all");
  const libraryImportRef = useRef<HTMLInputElement | null>(null);
  const [renamingLibraryId, setRenamingLibraryId] = useState<string | null>(null);
  const [renamingTitle, setRenamingTitle] = useState("");
  const [isSavingRename, setIsSavingRename] = useState(false);
  const [generatingVariantId, setGeneratingVariantId] = useState<string | null>(null);

  // AI analysis of criteria state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiCustomInstruction, setAiCustomInstruction] = useState("");
  const [showAiCustomInput, setShowAiCustomInput] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<{
    reviewHtml: string;
    suggestions: string[];
    proposedAdditions?: Array<{
      type: string;
      title: string;
      description: string;
      preview: string;
    }>;
    optimizedJson: string;
  } | null>(null);

  // Extend / Add content to exam state ("Aggiungi altro all'esame con l'IA")
  const [showExtendCard, setShowExtendCard] = useState(false);
  const [extendPrompt, setExtendPrompt] = useState("");
  const [isExtending, setIsExtending] = useState(false);
  const [lastExtensionResult, setLastExtensionResult] = useState<{
    summary: string;
    addedItems: Array<{ type: string; title: string; previewText: string }>;
  } | null>(null);

  // Backup for easy undo of AI optimizations and additions
  const [previousJsonBackup, setPreviousJsonBackup] = useState<{
    json: string;
    title: string;
    reason: string;
  } | null>(null);

  // Submissions state
  const [submissions, setSubmissions] = useState<SavedSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<"All" | "Quiz" | "Workbook">("All");
  const [filterClass, setFilterClass] = useState<string>("All");
  const [filterStatus, setFilterStatus] = useState<"all" | "unvalidated" | "pending_nv" | "violations" | "attention">("all");

  // View mode: "chronological", "by_student", "by_exam", or "by_class" (grouped by scholastic class)
  const [submissionViewMode, setSubmissionViewMode] = useState<"chronological" | "by_student" | "by_exam" | "by_class">("by_exam");
  const [studentSortBy, setStudentSortBy] = useState<"highest_avg" | "lowest_avg" | "most_tests" | "name_asc" | "recent">("recent");
  const [examSortBy, setExamSortBy] = useState<"highest_avg" | "recent" | "most_students" | "pin_asc" | "highest_pass_rate">("recent");
  const [classSortBy, setClassSortBy] = useState<"name_asc" | "highest_avg" | "lowest_avg" | "most_students" | "most_submissions">("name_asc");
  const [chronologicalSortBy, setChronologicalSortBy] = useState<"grade_desc" | "grade_asc" | "recent" | "name_asc" | "violations_desc">("recent");
  const [examRosterSort, setExamRosterSort] = useState<"grade_desc" | "grade_asc" | "name_asc" | "recent">("recent");
  const [classRosterSort, setClassRosterSort] = useState<"grade_desc" | "grade_asc" | "name_asc" | "recent">("recent");
  const [expandedStudentKey, setExpandedStudentKey] = useState<string | null>(null);
  const [expandedExamKeys, setExpandedExamKeys] = useState<Set<string>>(new Set());
  const [expandedClassKeys, setExpandedClassKeys] = useState<Set<string>>(new Set());
  const [bulkClassEditingKey, setBulkClassEditingKey] = useState<string | null>(null);
  const [bulkClassInputValue, setBulkClassInputValue] = useState<string>("");
  const [savingBulkClass, setSavingBulkClass] = useState<boolean>(false);
  const [showClassCompare, setShowClassCompare] = useState<boolean>(true);
  const [copiedExamPin, setCopiedExamPin] = useState<string | null>(null);
  const [showAccessHelpModal, setShowAccessHelpModal] = useState<boolean>(false);
  const [appAlert, setAppAlert] = useState<{ msg: string } | null>(null);

  const [selectedSub, setSelectedSub] = useState<SavedSubmission | null>(null);
  const [speedGraderScopeIds, setSpeedGraderScopeIds] = useState<string[] | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteExamKey, setConfirmDeleteExamKey] = useState<string | null>(null);
  const [isDeletingExamGroup, setIsDeletingExamGroup] = useState<string | null>(null);
  const [deleteNotify, setDeleteNotify] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const notifyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (notifyTimerRef.current) clearTimeout(notifyTimerRef.current);
    };
  }, []);
  const showNotify = (type: "success" | "error", message: string, durationMs = 4500) => {
    if (notifyTimerRef.current) clearTimeout(notifyTimerRef.current);
    setDeleteNotify({ type, message });
    notifyTimerRef.current = setTimeout(() => {
      notifyTimerRef.current = null;
      setDeleteNotify(null);
    }, durationMs);
  };
  const [blindGradingMode, setBlindGradingMode] = useState(true);
  const [validatingId, setValidatingId] = useState<string | null>(null);

  // New features state
  const [randomizeQuestions, setRandomizeQuestions] = useState<boolean>(true);
  const [deferSolutions, setDeferSolutions] = useState<boolean>(true);
  const [autoReleaseSolutions, setAutoReleaseSolutions] = useState<boolean>(true);
  const [enforceMinSubmitTime, setEnforceMinSubmitTime] = useState<boolean>(true);
  const [besExtraTimePercent, setBesExtraTimePercent] = useState<0 | 25 | 50>(0);
  const [besReduceDistractors, setBesReduceDistractors] = useState<boolean>(false);
  const [besAutoOpenBar, setBesAutoOpenBar] = useState<boolean>(false);
  const [mixFilaAB, setMixFilaAB] = useState<boolean>(false);
  const [filaBExamJson, setFilaBExamJson] = useState<string>("");
  const [filaBTitle, setFilaBTitle] = useState<string>("");
  const [generatingFilaB, setGeneratingFilaB] = useState<boolean>(false);
  const [allowQuestionReadAloud, setAllowQuestionReadAloud] = useState<boolean>(false);
  const [allowRecoveryPlan, setAllowRecoveryPlan] = useState<boolean>(false);
  const [disableAiOpenGrading, setDisableAiOpenGrading] = useState<boolean>(false);
  const [zeroPiiMode, setZeroPiiMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("ea_teacher_zero_pii_pref") === "true";
    } catch {
      return false;
    }
  });
  const [zeroPiiRosters, setZeroPiiRosters] = useState<ZeroPiiClassRoster[]>(() => loadZeroPiiSessionCache());
  const [showZeroPiiModal, setShowZeroPiiModal] = useState<boolean>(false);
  const [zeroPiiModalClassHint, setZeroPiiModalClassHint] = useState<string>("");
  const [previewVoiceName, setPreviewVoiceName] = useState<TtsVoiceName>("Kore");
  const [previewVoiceState, setPreviewVoiceState] = useState<"idle" | "loading" | "playing">("idle");
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewAudioUrlRef = useRef<string | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const [togglingReadAloudPin, setTogglingReadAloudPin] = useState<string | null>(null);
  const [togglingRecoveryPlanPin, setTogglingRecoveryPlanPin] = useState<string | null>(null);
  const [togglingDisableAiOpenPin, setTogglingDisableAiOpenPin] = useState<string | null>(null);
  const [togglingZeroPiiPin, setTogglingZeroPiiPin] = useState<string | null>(null);
  const [togglingSolutionsPin, setTogglingSolutionsPin] = useState<string | null>(null);
  const [togglingAutoReleasePin, setTogglingAutoReleasePin] = useState<string | null>(null);
  const [togglingMinSubmitPin, setTogglingMinSubmitPin] = useState<string | null>(null);
  const [showAiModal, setShowAiModal] = useState<boolean>(false);
  const [aiModalPrefill, setAiModalPrefill] = useState<AiModalPrefill | null>(null);
  const [showFormsModal, setShowFormsModal] = useState<boolean>(false);
  const [dashboardTab, setDashboardTab] = useState<"submissions" | "grouped_exams" | "grouped_classes" | "live_monitor">("grouped_exams");
  const [printableSub, setPrintableSub] = useState<SavedSubmission | null>(null);
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [printableLedgerScope, setPrintableLedgerScope] = useState<{
    submissions: SavedSubmission[];
    examTitle: string;
    pin: string;
    filterLabel?: string;
  } | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState<boolean>(false);
  const [showArchiveModal, setShowArchiveModal] = useState<boolean>(false);
  const [registerExportScope, setRegisterExportScope] = useState<{
    submissions: SavedSubmission[];
    scopeLabel: string;
    filenameBase: string;
  } | null>(null);
  const submissionsSectionRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Productivity shortcuts: Ctrl+K / Cmd+K focuses Registro search when no modal is open;
  // Escape in capture phase closes appAlert alone without bleeding into underlying modals.
  useEffect(() => {
    const anyModalOpen =
      Boolean(appAlert) ||
      Boolean(selectedSub) ||
      showAiModal ||
      showFormsModal ||
      showPreviewModal ||
      showArchiveModal ||
      showPrintModal ||
      Boolean(printableLedgerScope) ||
      showAccessHelpModal ||
      showZeroPiiModal ||
      Boolean(registerExportScope);

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        if (anyModalOpen) return;
        e.preventDefault();
        if (dashboardTab === "live_monitor") {
          setDashboardTab("grouped_exams");
          setSubmissionViewMode("by_exam");
        }
        submissionsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 60);
        return;
      }
      if (e.key === "Escape" && appAlert) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setAppAlert(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    dashboardTab,
    appAlert,
    selectedSub,
    showAiModal,
    showFormsModal,
    showPreviewModal,
    showArchiveModal,
    showPrintModal,
    showAccessHelpModal,
    showZeroPiiModal,
    registerExportScope,
  ]);

  // Cumulative ZIP export state
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [zipProgress, setZipProgress] = useState<{ current: number; total: number } | null>(null);

  // Live sessions opened by this teacher (used by the real-time classroom monitor)
  const [activeSessions, setActiveSessions] = useState<LiveSessionSummary[]>([]);
  const [monitorPin, setMonitorPin] = useState<string>("");
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [extendingSessionPin, setExtendingSessionPin] = useState<string | null>(null);
  const [bulkUnlockingDeferred, setBulkUnlockingDeferred] = useState(false);
  const [bulkRecalculatingProgress, setBulkRecalculatingProgress] = useState<{ current: number; total: number; mode?: "auto" | "manual" } | null>(null);
  const [recalculatingId, setRecalculatingId] = useState<string | null>(null);
  const [finalizingExpiredPin, setFinalizingExpiredPin] = useState<string | null>(null);
  const [finalizingExpiredProgress, setFinalizingExpiredProgress] = useState<{ current: number; total: number; label?: string } | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const bulkRecalculatingRef = useRef<boolean>(false);
  const finalizingExpiredPinRef = useRef<string | null>(null);
  const pendingAutoFinalizeQueueRef = useRef<Array<{ pin: string; isFollowUpSweep: boolean }>>([]);
  const autoFinalizedExpiryKeysRef = useRef<Set<string>>(new Set());
  const seenFutureSessionExpiryKeysRef = useRef<Set<string>>(new Set());
  const autoFinalizeTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const autoNvRetryCountsRef = useRef<Map<string, number>>(new Map());
  const autoNvRecoveringRef = useRef<boolean>(false);
  const handleFinalizeExpiredSessionGradesRef = useRef<
    ((
      targetPin: string,
      options?: { autoTriggered?: boolean; isFollowUpSweep?: boolean }
    ) => Promise<{
      deferredCount: number;
      autoGradedCount: number;
      resolvedNvCount: number;
      savedNvCount: number;
      failedCount: number;
    } | void>) | null
  >(null);
  const recalculateSingleSubmissionRef = useRef<
    ((sub: SavedSubmission, options?: { silent?: boolean }) => Promise<{ grade: string }>) | null
  >(null);

  // Helper toggle for exam cards
  const toggleExamExpanded = (key: string) => {
    setExpandedExamKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Helper toggle for class cards
  const toggleClassExpanded = (className: string) => {
    setExpandedClassKeys(prev => {
      const next = new Set(prev);
      if (next.has(className)) next.delete(className);
      else next.add(className);
      return next;
    });
  };

  const copyPinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopVoicePreview = () => {
    try {
      if (previewAbortRef.current) {
        previewAbortRef.current.abort();
        previewAbortRef.current = null;
      }
    } catch {}
    try {
      if (previewAudioRef.current) {
        previewAudioRef.current.onended = null;
        previewAudioRef.current.onerror = null;
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
    } catch {}
    try {
      if (previewAudioUrlRef.current) {
        URL.revokeObjectURL(previewAudioUrlRef.current);
        previewAudioUrlRef.current = null;
      }
    } catch {}
    try {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    setPreviewVoiceState("idle");
  };

  const handlePreviewReadAloudVoice = async (voiceToPlay: TtsVoiceName = previewVoiceName) => {
    if (previewVoiceState !== "idle") {
      stopVoicePreview();
      return;
    }
    const sampleText =
      "Domanda di prova: spiega brevemente quali fattori storici hanno favorito la nascita dei Comuni medievali in Italia.";
    const controller = new AbortController();
    previewAbortRef.current = controller;
    setPreviewVoiceState("loading");

    const playFallback = () => {
      if (!mountedRef.current) return;
      try {
        if (typeof window === "undefined" || !("speechSynthesis" in window)) {
          setPreviewVoiceState("idle");
          return;
        }
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(sampleText);
        utter.lang = "it-IT";
        utter.rate = 0.94;
        const bestVoice = pickBestItalianSpeechVoice<SpeechSynthesisVoice>(window.speechSynthesis.getVoices());
        if (bestVoice) {
          utter.voice = bestVoice;
          utter.lang = bestVoice.lang || "it-IT";
        }
        utter.onend = () => {
          if (mountedRef.current) setPreviewVoiceState("idle");
        };
        utter.onerror = () => {
          if (mountedRef.current) setPreviewVoiceState("idle");
        };
        setPreviewVoiceState("playing");
        window.speechSynthesis.speak(utter);
      } catch {
        if (mountedRef.current) setPreviewVoiceState("idle");
      }
    };

    try {
      const resp = await fetchWithAuthRetry(
        "/api/tts",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: sampleText, voice: voiceToPlay }),
        },
        getAuthHeaders,
        14_000,
        controller.signal
      );

      if (!mountedRef.current || controller.signal.aborted || previewAbortRef.current !== controller) return;
      const contentType = String(resp.headers.get("content-type") || "").toLowerCase();
      if (!resp.ok || !contentType.startsWith("audio/")) {
        playFallback();
        return;
      }
      const blob = await resp.blob();
      if (!mountedRef.current || controller.signal.aborted || previewAbortRef.current !== controller) return;
      const url = URL.createObjectURL(blob);
      if (previewAudioUrlRef.current) {
        try {
          URL.revokeObjectURL(previewAudioUrlRef.current);
        } catch {}
      }
      previewAudioUrlRef.current = url;
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => {
        if (!mountedRef.current || previewAudioRef.current !== audio) return;
        stopVoicePreview();
      };
      audio.onerror = () => {
        if (!mountedRef.current || previewAbortRef.current !== controller || previewAudioRef.current !== audio) return;
        stopVoicePreview();
        playFallback();
      };
      setPreviewVoiceState("playing");
      await audio.play();
    } catch {
      if (!mountedRef.current || previewAbortRef.current !== controller) return;
      previewAbortRef.current = null;
      playFallback();
    }
  };

  useEffect(() => {
    if (!appAlert) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAppAlert(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [appAlert]);

  const [copiedExamPinLink, setCopiedExamPinLink] = useState<string | null>(null);
  const copyPinLinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyPinTimerRef.current) clearTimeout(copyPinTimerRef.current);
      if (copyPinLinkTimerRef.current) clearTimeout(copyPinLinkTimerRef.current);
      stopVoicePreview();
    };
  }, []);

  const handleCopyPin = (pinValue: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!pinValue || pinValue === "—") return;
    void copyTextToClipboard(pinValue).then((ok) => {
      if (!ok || !mountedRef.current) return;
      setCopiedExamPin(pinValue);
      if (copyPinTimerRef.current) clearTimeout(copyPinTimerRef.current);
      copyPinTimerRef.current = setTimeout(() => {
        copyPinTimerRef.current = null;
        if (mountedRef.current) setCopiedExamPin(prev => prev === pinValue ? null : prev);
      }, 2000);
    });
  };

  const handleCopyPinLink = (pinValue: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const clean = String(pinValue || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 32);
    if (!clean || typeof window === "undefined") return;
    const shareUrl = `${window.location.origin}/?pin=${encodeURIComponent(clean)}`;
    void copyTextToClipboard(shareUrl).then((ok) => {
      if (!ok || !mountedRef.current) return;
      setCopiedExamPinLink(clean);
      if (copyPinLinkTimerRef.current) clearTimeout(copyPinLinkTimerRef.current);
      copyPinLinkTimerRef.current = setTimeout(() => {
        copyPinLinkTimerRef.current = null;
        if (mountedRef.current) setCopiedExamPinLink(prev => prev === clean ? null : prev);
      }, 2200);
    });
  };



  const lastSubmissionsLoadedAtRef = useRef<number>(0);
  const lastSessionsLoadedAtRef = useRef<number>(0);
  const lastSubmissionCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const offlineReceiptInputRef = useRef<HTMLInputElement | null>(null);
  const [hasMoreSubmissions, setHasMoreSubmissions] = useState(false);
  const [loadingMoreSubmissions, setLoadingMoreSubmissions] = useState(false);
  const [cloudPinLookup, setCloudPinLookup] = useState("");
  const [importingReceipts, setImportingReceipts] = useState(false);
  const [firestoreQuotaBanner, setFirestoreQuotaBanner] = useState<string | null>(null);
  const DEFAULT_RECENT_SUBMISSIONS_LIMIT = 250;
  const DEFAULT_RECENT_SESSIONS_LIMIT = 25;
  const ISO_TIMESTAMP_UPPER_BOUND = "2099-12-31T23:59:59.999Z";

  // Load submissions database from Cloud Firestore using bounded cursor pagination (250 per page)
  // or a targeted single-PIN query (~20 reads) to minimize Read Units, with HTTPS server fallback.
  const handleLoadSubmissions = async (
    forceOrEvent?: boolean | unknown,
    options?: { loadMore?: boolean; pinFilter?: string }
  ) => {
    const loadMore = Boolean(options?.loadMore);
    const cleanPinFilter = String(options?.pinFilter || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "")
      .slice(0, 32);
    const force = forceOrEvent !== false || loadMore || Boolean(cleanPinFilter);
    if (!force && lastSubmissionsLoadedAtRef.current > 0 && Date.now() - lastSubmissionsLoadedAtRef.current < 45_000) {
      return;
    }
    if (loadMore) {
      setLoadingMoreSubmissions(true);
    } else {
      setLoadingSubmissions(true);
    }

    const mergeSubmissionLists = (existing: SavedSubmission[], incoming: SavedSubmission[]): SavedSubmission[] => {
      const byId = new Map<string, SavedSubmission>();
      for (const item of existing) byId.set(item.id, item);
      for (const item of incoming) byId.set(item.id, item);
      return Array.from(byId.values()).sort((a, b) => safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp));
    };

    const loadViaServerFallback = async (loadAll = false): Promise<SavedSubmission[] | null> => {
      try {
        const qs = cleanPinFilter
          ? `?pin=${encodeURIComponent(cleanPinFilter)}`
          : loadAll
          ? "?all=1"
          : `?limit=${DEFAULT_RECENT_SUBMISSIONS_LIMIT}`;
        const resp = await fetchWithAuthRetry(
          `/api/submissions/list${qs}`,
          { method: "GET" },
          getAuthHeaders,
          15_000
        );
        if (resp.status === 429) {
          noteClientFirestoreQuotaExceeded();
          setFirestoreQuotaBanner(
            "Quota giornaliera gratuita Firestore esaurita: le letture Cloud sono sospese fino al reset automatico di domani (puoi comunque usare editor, generatore IA e libreria locale, oppure effettuare l'upgrade del database)."
          );
          return null;
        }
        if (!resp.ok) return null;
        const data = await resp.json().catch(() => null);
        const rows = Array.isArray(data?.submissions) ? data.submissions : [];
        const list = rows
          .filter((r: any) => r && typeof r === "object" && r.id)
          .map((r: any) => ({ ...r } as SavedSubmission));
        list.sort((a, b) => safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp));
        return list;
      } catch {
        return null;
      }
    };

    const isSuperAdmin = belongsToTeacherEmail(user?.email, "riefolog@gmail.com");

    const buildSubmissionsQuery = (useOrderedSecondary = true) => {
      if (!dbFirestore) return null;
      if (cleanPinFilter) {
        return isSuperAdmin
          ? query(collection(dbFirestore, "valutazioni"), where("Pin", "==", cleanPinFilter), limit(200))
          : query(
              collection(dbFirestore, "valutazioni"),
              where("Pin", "==", cleanPinFilter),
              where("Docente_Email", "==", user?.email || ""),
              limit(200)
            );
      }
      const cursor = loadMore ? lastSubmissionCursorRef.current : null;
      if (isSuperAdmin) {
        // Upper bound "2099-..." uses the single-field Timestamp index and prevents legacy
        // non-ISO dates (e.g. "28/10/2026...") from sorting lexicographically above "2026-...".
        return cursor
          ? query(
              collection(dbFirestore, "valutazioni"),
              where("Timestamp", "<=", ISO_TIMESTAMP_UPPER_BOUND),
              orderBy("Timestamp", "desc"),
              startAfter(cursor),
              limit(DEFAULT_RECENT_SUBMISSIONS_LIMIT)
            )
          : query(
              collection(dbFirestore, "valutazioni"),
              where("Timestamp", "<=", ISO_TIMESTAMP_UPPER_BOUND),
              orderBy("Timestamp", "desc"),
              limit(DEFAULT_RECENT_SUBMISSIONS_LIMIT)
            );
      }
      if (useOrderedSecondary) {
        return cursor
          ? query(
              collection(dbFirestore, "valutazioni"),
              where("Docente_Email", "==", user?.email || ""),
              where("Timestamp", "<=", ISO_TIMESTAMP_UPPER_BOUND),
              orderBy("Timestamp", "desc"),
              startAfter(cursor),
              limit(DEFAULT_RECENT_SUBMISSIONS_LIMIT)
            )
          : query(
              collection(dbFirestore, "valutazioni"),
              where("Docente_Email", "==", user?.email || ""),
              where("Timestamp", "<=", ISO_TIMESTAMP_UPPER_BOUND),
              orderBy("Timestamp", "desc"),
              limit(DEFAULT_RECENT_SUBMISSIONS_LIMIT)
            );
      }
      // Unordered fallback when composite index (Docente_Email + Timestamp) is not created:
      // fetch a wider window (500) so recent/yesterday submissions are not dropped by arbitrary doc-ID order.
      const fallbackLimit = Math.max(DEFAULT_RECENT_SUBMISSIONS_LIMIT, 500);
      return cursor
        ? query(
            collection(dbFirestore, "valutazioni"),
            where("Docente_Email", "==", user?.email || ""),
            startAfter(cursor),
            limit(fallbackLimit)
          )
        : query(
            collection(dbFirestore, "valutazioni"),
            where("Docente_Email", "==", user?.email || ""),
            limit(fallbackLimit)
          );
    };

    const useServerForLoadMore = loadMore && !lastSubmissionCursorRef.current;
    let targetQuery = useServerForLoadMore ? null : buildSubmissionsQuery(true);
    const isExplicitUserRetry =
      Boolean(loadMore || cleanPinFilter) ||
      (typeof forceOrEvent === "object" && forceOrEvent !== null);

    try {
      if (dbFirestore && targetQuery) {
        if (!isExplicitUserRetry && isClientFirestoreQuotaCoolingDown()) {
          let cachedCount = 0;
          try {
            const cacheSnap = await getDocsFromCache(targetQuery);
            const cachedList: SavedSubmission[] = [];
            cacheSnap.forEach((docSnap) => {
              cachedList.push({ id: docSnap.id, ...docSnap.data() } as SavedSubmission);
            });
            cachedList.sort((a, b) => safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp));
            if (cachedList.length > 0) {
              setSubmissions(cachedList);
              cachedCount = cachedList.length;
            }
          } catch {}
          setFirestoreQuotaBanner(
            cachedCount > 0
              ? `Quota giornaliera gratuita Firestore esaurita: stai visualizzando ${cachedCount} consegne dalla cache locale. La quota si azzererà automaticamente domani oppure puoi effettuare l'upgrade del database.`
              : "Quota giornaliera gratuita Firestore esaurita: le letture Cloud sono sospese fino al reset automatico di domani (puoi comunque usare editor, generatore IA e libreria locale, oppure effettuare l'upgrade del database)."
          );
          return;
        }
        let qSnap;
        let usedUnorderedFallback = false;
        try {
          qSnap = await withPromiseTimeout(
            getDocs(targetQuery),
            12_000,
            "Timeout lettura consegne Firestore."
          );
        } catch (idxErr: any) {
          // If composite index (Docente_Email + Timestamp) is not yet created, fall back gracefully
          if (!isSuperAdmin && !cleanPinFilter && String(idxErr?.code || "") === "failed-precondition") {
            usedUnorderedFallback = true;
            targetQuery = buildSubmissionsQuery(false);
            if (!targetQuery) throw idxErr;
            qSnap = await withPromiseTimeout(
              getDocs(targetQuery),
              12_000,
              "Timeout lettura consegne Firestore."
            );
          } else {
            throw idxErr;
          }
        }
        const list: SavedSubmission[] = [];
        qSnap.forEach(docSnap => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            ...data
          } as SavedSubmission);
        });
        list.sort((a, b) => safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp));

        const pageLimit = usedUnorderedFallback ? Math.max(DEFAULT_RECENT_SUBMISSIONS_LIMIT, 500) : DEFAULT_RECENT_SUBMISSIONS_LIMIT;
        if (cleanPinFilter) {
          setSubmissions((prev) => mergeSubmissionLists(prev, list));
          setSearchQuery(cleanPinFilter);
          showNotify(
            list.length > 0 ? "success" : "error",
            list.length > 0
              ? `Trovate ${list.length} consegne nel Cloud per il PIN ${cleanPinFilter}.`
              : `Nessuna consegna trovata nel Cloud per il PIN ${cleanPinFilter}.`,
            4000
          );
        } else if (loadMore) {
          setSubmissions((prev) => mergeSubmissionLists(prev, list));
          lastSubmissionCursorRef.current = qSnap.docs.length > 0 ? qSnap.docs[qSnap.docs.length - 1] : null;
          setHasMoreSubmissions(qSnap.docs.length >= pageLimit);
        } else {
          setSubmissions(list);
          lastSubmissionCursorRef.current = qSnap.docs.length > 0 ? qSnap.docs[qSnap.docs.length - 1] : null;
          setHasMoreSubmissions(qSnap.docs.length >= pageLimit);
        }
        clearClientFirestoreQuotaCooldown();
        setFirestoreQuotaBanner(null);
        lastSubmissionsLoadedAtRef.current = Date.now();
      } else {
        const fallbackList = await loadViaServerFallback(loadMore);
        if (fallbackList !== null) {
          if (cleanPinFilter) {
            setSubmissions((prev) => mergeSubmissionLists(prev, fallbackList));
            setSearchQuery(cleanPinFilter);
          } else if (loadMore) {
            setSubmissions((prev) => mergeSubmissionLists(prev, fallbackList));
          } else {
            setSubmissions(fallbackList);
          }
          lastSubmissionCursorRef.current = null;
          setHasMoreSubmissions(!loadMore && !cleanPinFilter && fallbackList.length >= DEFAULT_RECENT_SUBMISSIONS_LIMIT);
          setFirestoreQuotaBanner(null);
          lastSubmissionsLoadedAtRef.current = Date.now();
        }
      }
    } catch (e: any) {
      if (isFirestoreQuotaExceededError(e)) {
        reportFirestoreError(e, OperationType.LIST, "valutazioni");
        let cachedCount = 0;
        if (targetQuery && !loadMore) {
          try {
            const cacheSnap = await getDocsFromCache(targetQuery);
            const cachedList: SavedSubmission[] = [];
            cacheSnap.forEach((docSnap) => {
              cachedList.push({ id: docSnap.id, ...docSnap.data() } as SavedSubmission);
            });
            cachedList.sort((a, b) => safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp));
            if (cachedList.length > 0) {
              setSubmissions((prev) => (cleanPinFilter ? mergeSubmissionLists(prev, cachedList) : cachedList));
              cachedCount = cachedList.length;
            }
          } catch {}
        }
        setFirestoreQuotaBanner(
          cachedCount > 0
            ? `Quota giornaliera gratuita Firestore esaurita: stai visualizzando ${cachedCount} consegne dalla cache locale. La quota si azzererà automaticamente domani oppure puoi effettuare l'upgrade del database.`
            : "Quota giornaliera gratuita Firestore esaurita: le letture Cloud sono sospese fino al reset automatico di domani (puoi comunque usare editor, generatore IA e libreria locale, oppure effettuare l'upgrade del database)."
        );
      } else {
        console.warn("Errore lettura consegne via Firestore SDK, provo canale server:", e);
        const fallbackList = await loadViaServerFallback(loadMore);
        if (fallbackList !== null) {
          if (cleanPinFilter || loadMore) {
            setSubmissions((prev) => mergeSubmissionLists(prev, fallbackList));
          } else {
            setSubmissions(fallbackList);
          }
          lastSubmissionCursorRef.current = null;
          setHasMoreSubmissions(!loadMore && !cleanPinFilter && fallbackList.length >= DEFAULT_RECENT_SUBMISSIONS_LIMIT);
          lastSubmissionsLoadedAtRef.current = Date.now();
        } else {
          reportFirestoreError(e, OperationType.LIST, "valutazioni");
          showNotify("error", `Impossibile caricare il registro consegne: ${e?.message || "errore di connessione"}.`, 5000);
        }
      }
    } finally {
      setLoadingSubmissions(false);
      setLoadingMoreSubmissions(false);
    }
  };

  // Bulk import of student offline delivery receipts (.json) exported during quota or network outages
  const handleImportOfflineReceipts = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setImportingReceipts(true);
    let importedCount = 0;
    let alreadyPresentCount = 0;
    let invalidCount = 0;
    let quotaStopped = false;
    const newlyMerged: SavedSubmission[] = [];

    try {
      const fileList: File[] = Array.from<File>(files).slice(0, 50);
      for (const file of fileList) {
        if (quotaStopped) break;
        if (file.size > MAX_OFFLINE_RECEIPT_JSON_BYTES) {
          invalidCount += 1;
          continue;
        }
        const text = await file.text().catch(() => "");
        const parsed = parseOfflineSubmissionReceipts(text);
        invalidCount += parsed.invalidCount;

        for (const receipt of parsed.receipts) {
          const payload: Record<string, any> = {
            ...receipt.submissionData,
            Docente_Email: String(receipt.submissionData.Docente_Email || user?.email || "").trim(),
          };
          let savedOk = false;
          let existed = false;

          if (dbFirestore) {
            try {
              const ref = doc(dbFirestore, "valutazioni", receipt.docId);
              await withPromiseTimeout(setDoc(ref, payload), 10_000, "Timeout importazione ricevuta.");
              savedOk = true;
            } catch (fsErr: any) {
              if (isFirestoreQuotaExceededError(fsErr)) {
                quotaStopped = true;
                noteClientFirestoreQuotaExceeded();
                setFirestoreQuotaBanner(
                  "Quota giornaliera gratuita Firestore esaurita: impossibile importare le ricevute sul Cloud oggi. Riprova domani dopo il reset della quota."
                );
                break;
              }
              // Do not blindly treat permission-denied as "already exists":
              // fall through to /api/submissions/save which authoritatively distinguishes HTTP 409 (alreadyExists) vs real save/validation error.
            }
          }

          if (!savedOk && !existed && !quotaStopped) {
            try {
              const resp = await fetchWithAuthRetry(
                "/api/submissions/save",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ docId: receipt.docId, submissionData: payload }),
                },
                getAuthHeaders,
                12_000
              );
              if (resp.status === 429) {
                quotaStopped = true;
                noteClientFirestoreQuotaExceeded();
                setFirestoreQuotaBanner(
                  "Quota giornaliera gratuita Firestore esaurita: impossibile importare le ricevute sul Cloud oggi. Riprova domani dopo il reset della quota."
                );
                break;
              }
              if (resp.ok) {
                const body = await resp.json().catch(() => ({}));
                if (body?.alreadyExists) existed = true;
                else savedOk = true;
              }
            } catch {}
          }

          if (savedOk) {
            importedCount += 1;
            newlyMerged.push({ id: receipt.docId, ...payload } as SavedSubmission);
          } else if (existed) {
            alreadyPresentCount += 1;
            newlyMerged.push({ id: receipt.docId, ...payload } as SavedSubmission);
          } else if (!quotaStopped) {
            invalidCount += 1;
          }
        }
      }

      if (newlyMerged.length > 0) {
        setSubmissions((prev) => {
          const byId = new Map<string, SavedSubmission>();
          for (const item of prev) byId.set(item.id, item);
          for (const item of newlyMerged) byId.set(item.id, item);
          return Array.from(byId.values()).sort((a, b) => safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp));
        });
      }

      if (quotaStopped) {
        showNotify(
          "error",
          importedCount > 0
            ? `Importate ${importedCount} ricevute prima del blocco quota giornaliera Firestore. Riprova domani per le restanti.`
            : "Quota giornaliera Firestore esaurita: conserva i file .json delle ricevute e importali domani dopo il reset.",
          6500
        );
      } else if (importedCount > 0 || alreadyPresentCount > 0) {
        const parts: string[] = [];
        if (importedCount > 0) parts.push(`${importedCount} importate nel registro`);
        if (alreadyPresentCount > 0) parts.push(`${alreadyPresentCount} già presenti`);
        if (invalidCount > 0) parts.push(`${invalidCount} non valide`);
        showNotify("success", `Ricevute offline: ${parts.join(", ")}.`, 5500);
      } else {
        showNotify(
          "error",
          "Nessuna ricevuta consegna valida trovata nei file selezionati.",
          4500
        );
      }
    } finally {
      setImportingReceipts(false);
      if (offlineReceiptInputRef.current) {
        offlineReceiptInputRef.current.value = "";
      }
    }
  };

  useEffect(() => {
    handleLoadSubmissions(true);
  }, [user?.email]);

  // Load the recent live sessions owned by this teacher (bounded to 25 newest to minimize Read Units)
  const handleLoadActiveSessions = async (forceOrEvent?: boolean | unknown) => {
    if (!user?.email) return;
    const force = forceOrEvent !== false;
    if (!force && lastSessionsLoadedAtRef.current > 0 && Date.now() - lastSessionsLoadedAtRef.current < 45_000) {
      return;
    }
    setLoadingSessions(true);
    const mapSessionRow = (pinId: string, d: any): LiveSessionSummary | null => {
      if (!belongsToTeacherEmail(d?.teacherEmail, user.email)) return null;
      return {
        pin: pinId,
        title: d.title || "Esame attivato",
        expiry: d.expiry || null,
        maxExtendedExpiry: d.maxExtendedExpiry || null,
        createdAt: d.createdAt || null,
        sessionId: d.sessionId || "",
        active: !!d.active,
        archived: !!d.archived,
        archivedAt: d.archivedAt || null,
        teacherEmail: d.teacherEmail || user.email,
        deferSolutions: !!d.deferSolutions,
        solutionsReleased: d.deferSolutions ? !!d.solutionsReleased : true,
        releasedClasses: Array.isArray(d.releasedClasses)
          ? d.releasedClasses.map((c: any) => normalizeClassLabel(c)).filter(Boolean)
          : undefined,
        autoReleaseSolutions: !!d.autoReleaseSolutions,
        enforceMinSubmitTime: resolveEnforceMinSubmitTime(d),
        solutionsReleasedAt: d.solutionsReleasedAt || null,
        besOptions: d.besOptions || undefined,
        mixFilaAB: !!d.mixFilaAB,
        filaBTitle: d.filaBTitle || undefined,
        allowQuestionReadAloud: !!d.allowQuestionReadAloud,
        allowRecoveryPlan: !!d.allowRecoveryPlan,
        disableAiOpenGrading: !!d.disableAiOpenGrading,
        zeroPiiMode: !!d.zeroPiiMode,
        targetClass: d.targetClass || undefined,
        allowedClasses: Array.isArray(d.allowedClasses) ? d.allowedClasses : undefined,
        restrictToAllowedClasses: !!d.restrictToAllowedClasses,
        classNotice: d.classNotice || undefined,
        classNoticeAt: d.classNoticeAt || undefined,
      };
    };

    const loadViaServerFallback = async (): Promise<LiveSessionSummary[] | null> => {
      try {
        const endpoint = force ? "/api/live/sessions?force=1" : "/api/live/sessions";
        const resp = await fetchWithAuthRetry(endpoint, { method: "GET" }, getAuthHeaders, 12_000);
        if (resp.status === 429) {
          noteClientFirestoreQuotaExceeded();
          setFirestoreQuotaBanner(
            (prev) =>
              prev ||
              "Quota giornaliera gratuita Firestore esaurita: le letture Cloud sono sospese fino al reset automatico di domani (puoi comunque usare editor, generatore IA e libreria locale, oppure effettuare l'upgrade del database)."
          );
          return null;
        }
        if (!resp.ok) return null;
        const data = await resp.json().catch(() => null);
        const rows = Array.isArray(data?.sessions) ? data.sessions : [];
        const mapped: LiveSessionSummary[] = [];
        for (const row of rows) {
          const item = mapSessionRow(String(row?.pin || "").trim().toUpperCase(), row);
          if (item && item.pin) mapped.push(item);
        }
        mapped.sort((a, b) => safeTimeMs(b.createdAt) - safeTimeMs(a.createdAt));
        return mapped;
      } catch {
        return null;
      }
    };

    const sessionsQuery = dbFirestore
      ? query(
          collection(dbFirestore, "active_sessions"),
          orderBy("createdAt", "desc"),
          limit(DEFAULT_RECENT_SESSIONS_LIMIT)
        )
      : null;

    const isExplicitSessionRetry = typeof forceOrEvent === "object" && forceOrEvent !== null;

    try {
      if (dbFirestore && sessionsQuery) {
        if (!isExplicitSessionRetry && isClientFirestoreQuotaCoolingDown()) {
          try {
            const cacheSnap = await getDocsFromCache(sessionsQuery);
            const cachedList: LiveSessionSummary[] = [];
            cacheSnap.forEach((docSnap) => {
              const item = mapSessionRow(docSnap.id, docSnap.data());
              if (item) cachedList.push(item);
            });
            cachedList.sort((a, b) => safeTimeMs(b.createdAt) - safeTimeMs(a.createdAt));
            if (cachedList.length > 0) setActiveSessions(cachedList);
          } catch {}
          setFirestoreQuotaBanner(
            (prev) =>
              prev ||
              "Quota giornaliera gratuita Firestore esaurita: le letture Cloud sono sospese fino al reset automatico di domani (puoi comunque usare editor, generatore IA e libreria locale, oppure effettuare l'upgrade del database)."
          );
          return;
        }
        const qSnap = await withPromiseTimeout(
          getDocs(sessionsQuery),
          12_000,
          "Timeout lettura sessioni Firestore."
        );
        const list: LiveSessionSummary[] = [];
        qSnap.forEach((docSnap) => {
          const item = mapSessionRow(docSnap.id, docSnap.data());
          if (item) list.push(item);
        });
        list.sort((a, b) => safeTimeMs(b.createdAt) - safeTimeMs(a.createdAt));
        setActiveSessions(list);
        clearClientFirestoreQuotaCooldown();
        lastSessionsLoadedAtRef.current = Date.now();
      } else {
        const fallbackList = await loadViaServerFallback();
        setActiveSessions(fallbackList || []);
        if (fallbackList !== null) lastSessionsLoadedAtRef.current = Date.now();
      }
    } catch (e) {
      if (isFirestoreQuotaExceededError(e)) {
        reportFirestoreError(e, OperationType.LIST, "active_sessions");
        if (sessionsQuery) {
          try {
            const cacheSnap = await getDocsFromCache(sessionsQuery);
            const cachedList: LiveSessionSummary[] = [];
            cacheSnap.forEach((docSnap) => {
              const item = mapSessionRow(docSnap.id, docSnap.data());
              if (item) cachedList.push(item);
            });
            cachedList.sort((a, b) => safeTimeMs(b.createdAt) - safeTimeMs(a.createdAt));
            if (cachedList.length > 0) setActiveSessions(cachedList);
          } catch {}
        }
        setFirestoreQuotaBanner(
          (prev) =>
            prev ||
            "Quota giornaliera gratuita Firestore esaurita: le letture Cloud sono sospese fino al reset automatico di domani (puoi comunque usare editor, generatore IA e libreria locale, oppure effettuare l'upgrade del database)."
        );
      } else {
        console.warn("Impossibile leggere le sessioni attive via Firestore SDK, provo canale server:", e);
        const fallbackList = await loadViaServerFallback();
        if (fallbackList !== null) {
          setActiveSessions(fallbackList);
          lastSessionsLoadedAtRef.current = Date.now();
        } else {
          setActiveSessions([]);
        }
      }
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    handleLoadActiveSessions(true);
  }, [user?.email]);

  // Keep active_sessions list fresh across devices while monitoring live aula (low-frequency + hidden-tab & quota pause)
  useEffect(() => {
    if (dashboardTab !== "live_monitor" || !user?.email || firestoreQuotaBanner) return;
    const interval = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void handleLoadActiveSessions(false);
    }, 120_000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboardTab, user?.email, firestoreQuotaBanner]);

  const isSessionLive = (s: LiveSessionSummary) => {
    if (!s.active || s.archived) return false;
    const nowMs = Date.now();
    const expiryMs = parseExamExpiryMs(s.expiry, nowMs);
    const maxExtMs = parseExamExpiryMs(s.maxExtendedExpiry, nowMs);
    const effectiveEndMs =
      expiryMs !== null && maxExtMs !== null
        ? Math.max(expiryMs, maxExtMs)
        : maxExtMs !== null
        ? maxExtMs
        : expiryMs;
    if (effectiveEndMs === null) return true;
    return effectiveEndMs > nowMs;
  };

  const manualMonitorPinRef = useRef<string | null>(null);

  // Auto-select the most recent live session for ClassroomLiveMonitor whenever
  // no live PIN is selected yet (unless the teacher explicitly clicked a specific session).
  useEffect(() => {
    const live = activeSessions.filter((s) => isSessionLive(s));
    if (live.length === 0) return;
    const currentClean = (monitorPin || "").trim().toUpperCase();
    const matchesLive = currentClean && live.some((s) => (s.pin || "").trim().toUpperCase() === currentClean);
    const manuallySelectedStillExists =
      manualMonitorPinRef.current &&
      manualMonitorPinRef.current === currentClean &&
      activeSessions.some((s) => (s.pin || "").trim().toUpperCase() === currentClean);
    if (!matchesLive && !manuallySelectedStillExists) {
      manualMonitorPinRef.current = null;
      setMonitorPin(live[0].pin);
    }
  }, [activeSessions, monitorPin]);

  const [terminatingPin, setTerminatingPin] = useState<string | null>(null);
  const [terminatingAll, setTerminatingAll] = useState(false);

  const purgeLiveStudents = async (cleanPin: string, options?: { skipFirestorePurge?: boolean }) => {
    if (!cleanPin) return;
    try {
      await fetchWithAuthRetry(
        `/api/live/action/${encodeURIComponent(cleanPin)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "clear_room",
            ...(options?.skipFirestorePurge ? { ramOnly: true } : {}),
          }),
        },
        getAuthHeaders,
        12_000
      );
    } catch {
      // Non-blocking relay clear
    }
    if (!dbFirestore || options?.skipFirestorePurge || isClientFirestoreQuotaCoolingDown()) return;
    try {
      const liveColRef = query(
        collection(dbFirestore, "active_sessions", cleanPin, "live_students"),
        limit(150)
      );
      const snap = await withPromiseTimeout(
        getDocs(liveColRef),
        10_000,
        "Timeout lettura alunni live."
      );
      if (snap.empty) return;
      const docs = snap.docs;
      const chunkSize = 400;
      for (let i = 0; i < docs.length; i += chunkSize) {
        const chunk = docs.slice(i, i + chunkSize);
        const batch = writeBatch(dbFirestore);
        chunk.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (purgeErr) {
      if (isFirestoreQuotaExceededError(purgeErr)) {
        noteClientFirestoreQuotaExceeded();
      }
      console.warn("Pulizia alunni live non riuscita (continuo):", purgeErr);
    }
  };

  // Shared termination routine for a single active classroom session:
  // finalizes expired grades, purges live students, flushes matured auto-release solutions,
  // deletes/archives the session doc, and clears server RAM caches AFTER Firestore is updated
  // so no mid-close heartbeat or matured auto-release toggle leaves stale relay metadata behind.
  const terminateSingleSession = async (
    existingSession: LiveSessionSummary | undefined,
    cleanPin: string,
    options?: { updateStateImmediately?: boolean; logTag?: string }
  ) => {
    if (!cleanPin || !dbFirestore) return;
    const tag = options?.logTag || "TerminateSession";
    const nowMs = Date.now();
    const existingExpiryMs = parseExamExpiryMs(existingSession?.expiry, nowMs);
    if (existingExpiryMs !== null && existingExpiryMs <= nowMs && !finalizingExpiredPinRef.current) {
      await handleFinalizeExpiredSessionGrades(cleanPin, {
        autoTriggered: true,
        isFollowUpSweep: true,
      }).catch((finErr) => {
        console.warn(`[${tag}] Finalizzazione voti pre-chiusura non bloccante per PIN`, cleanPin, finErr);
      });
    }
    await purgeLiveStudents(cleanPin);
    if (existingSession?.deferSolutions) {
      const isMaturedAuto =
        !existingSession.solutionsReleased &&
        !!existingSession.autoReleaseSolutions &&
        isDeferredUnlockedForStudent({
          deferSolutions: true,
          solutionsReleased: false,
          autoReleaseSolutions: true,
          expiry: existingSession.expiry,
          createdAt: existingSession.createdAt,
          maxExtendedExpiry: existingSession.maxExtendedExpiry,
          besExtraTimePercent: existingSession.besOptions?.extraTimePercent,
        });
      let solutionsNowReleased = !!existingSession.solutionsReleased;
      if (isMaturedAuto) {
        const releasedOk = await handleToggleSolutionsReleased(cleanPin, true);
        if (releasedOk) solutionsNowReleased = true;
      }

      if (solutionsNowReleased) {
        // Solutions are already public: delete session doc cleanly instead of leaving a zombie archive
        await deleteDoc(doc(dbFirestore, "active_sessions", cleanPin, "payload", "exam")).catch(() => {});
        await deleteDoc(doc(dbFirestore, "active_sessions", cleanPin));
        if (options?.updateStateImmediately) {
          setActiveSessions((prev) => prev.filter((s) => s.pin !== cleanPin));
        }
      } else {
        // Solutions are still intentionally deferred: archive so "Sblocca differite" in the Register can decrypt them later
        const archivedAt = new Date().toISOString();
        await updateDoc(doc(dbFirestore, "active_sessions", cleanPin), {
          active: false,
          archived: true,
          archivedAt,
        });
        if (options?.updateStateImmediately) {
          setActiveSessions((prev) =>
            prev.map((s) =>
              s.pin === cleanPin ? { ...s, active: false, archived: true, archivedAt } : s
            )
          );
        }
      }
    } else {
      await deleteDoc(doc(dbFirestore, "active_sessions", cleanPin, "payload", "exam")).catch(() => {});
      await deleteDoc(doc(dbFirestore, "active_sessions", cleanPin));
      if (options?.updateStateImmediately) {
        setActiveSessions((prev) => prev.filter((s) => s.pin !== cleanPin));
      }
    }
    // Post-close RAM-only cache wipe guarantees no stale liveRoomStore / PIN cache survives termination
    await purgeLiveStudents(cleanPin, { skipFirestorePurge: true });
  };

  // Terminates a single active classroom session.
  const handleTerminateSession = async (targetPin: string) => {
    const cleanPin = (targetPin || "").trim().toUpperCase();
    if (!cleanPin || !dbFirestore) return;

    setTerminatingPin(cleanPin);
    try {
      const existingSession = activeSessions.find((s) => s.pin === cleanPin);
      await terminateSingleSession(existingSession, cleanPin, {
        updateStateImmediately: true,
        logTag: "TerminateSession",
      });

      if (monitorPin === cleanPin) {
        setMonitorPin("");
        setPin("");
      }
    } catch (err: any) {
      console.error("Terminazione sessione fallita:", err);
      setAppAlert({ msg: `❌ Impossibile terminare la sessione ${cleanPin}: ${err?.message || "errore sconosciuto"}` });
      if (!isFirestoreQuotaExceededError(err)) {
        await handleLoadActiveSessions();
      }
    } finally {
      setTerminatingPin(null);
    }
  };

  // Terminates ALL active classroom sessions owned by this teacher.
  const handleTerminateAllSessions = async () => {
    const live = activeSessions.filter((s) => isSessionLive(s));
    if (live.length === 0) return;

    setTerminatingAll(true);
    try {
      for (const s of live) {
        const cleanPin = s.pin.trim().toUpperCase();
        try {
          await terminateSingleSession(s, cleanPin, {
            updateStateImmediately: true,
            logTag: "TerminateAll",
          });
        } catch (delErr) {
          console.warn("Chiusura sessione fallita:", delErr);
        }
      }
      setMonitorPin("");
      setPin("");
    } catch (err: any) {
      console.error("Terminazione massiva fallita:", err);
      setAppAlert({ msg: `❌ Errore durante la terminazione delle sessioni: ${err?.message || "errore sconosciuto"}` });
    } finally {
      setTerminatingAll(false);
      if (!isClientFirestoreQuotaCoolingDown()) {
        await handleLoadActiveSessions();
      }
    }
  };

  // Shared resilient submission patch helper: tries Firestore SDK first, then falls back
  // to teacher-authenticated REST relay (/api/submissions/update/:docId) behind school firewalls.
  const persistSubmissionPatch = async (
    subId: string,
    updatePayload: Record<string, any>,
    timeoutMessage = "Timeout durante il salvataggio della consegna."
  ): Promise<void> => {
    let updatedViaCloud = false;
    let lastUpdateErr: any = null;
    if (dbFirestore) {
      try {
        await withPromiseTimeout(
          updateDoc(doc(dbFirestore, "valutazioni", subId), updatePayload),
          12_000,
          timeoutMessage
        );
        updatedViaCloud = true;
      } catch (uErr: any) {
        lastUpdateErr = uErr;
      }
    }
    if (!updatedViaCloud) {
      const patchResp = await fetchWithAuthRetry(
        `/api/submissions/update/${encodeURIComponent(subId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updatePayload }),
        },
        getAuthHeaders,
        15_000
      );
      if (!patchResp.ok) {
        const errData = await patchResp.json().catch(() => ({}));
        throw new Error(
          errData?.error ||
            lastUpdateErr?.message ||
            `Impossibile salvare la modifica nel registro (HTTP ${patchResp.status}).`
        );
      }
    }
  };

  // Helper that unlocks a single deferred submission doc via /api/session/unlock-solutions
  // (or force-unlocks Soluzioni_Differite when forced by teacher bulk action)
  const syncUnlockedSubmissionDoc = async (
    sub: SavedSubmission,
    authHeaders: Record<string, string>,
    fallbackPin = "",
    fallbackRun = "",
    forceUnlock = false
  ): Promise<Partial<SavedSubmission> | null> => {
    const cleanPin = (sub.Pin || fallbackPin || "").trim().toUpperCase();
    const parsedExam = safeParseJson(sub.Domande_Esame) || {};
    const parsedAns = safeParseJson(sub.Risposte_Studente) || {};
    const parsedMcOrder = safeParseJson(sub.MC_Order) || undefined;
    let resolvedDomandeJson: string | undefined;
    let mainErrorsVal: string | undefined;
    let serverUnlocked = false;

    if (cleanPin && parsedExam && typeof parsedExam === "object") {
      try {
        const unlockBody = JSON.stringify({
          pin: cleanPin,
          sessionId: sub.Session_Id || fallbackRun || "",
          studentEmail: sub.Email || "",
          studentClass: resolveSubmissionClass(sub),
          assignedFila: sub.Assigned_Fila || "",
          mcOptionOrder: parsedMcOrder,
          examData: parsedExam,
          answers: parsedAns,
          tipo: sub.Tipo || "Quiz",
        });
        const resp = await fetchWithAuthRetry(
          "/api/session/unlock-solutions",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: unlockBody,
          },
          (forceRefresh) => (forceRefresh ? getAuthHeaders(true) : Promise.resolve(authHeaders)),
          15_000
        );
        const data = await resp.json().catch(() => null);
        if (resp.ok && data?.unlocked && data?.keyRestored !== false) {
          serverUnlocked = true;
          if (data.resolvedDomande) {
            const serialized = JSON.stringify(data.resolvedDomande);
            if (serialized.length <= 580000) {
              resolvedDomandeJson = serialized;
            }
          }
          if (typeof data.mainErrors === "string" && data.mainErrors) {
            mainErrorsVal = data.mainErrors;
          }
        }
      } catch (fetchErr) {
        console.warn("unlock-solutions fetch warning (continuo):", sub.id, fetchErr);
      }
    }

    if (!serverUnlocked && parsedExam && typeof parsedExam === "object") {
      const siblingObjs = submissions
        .filter((s) => s.id !== sub.id)
        .map((s) => safeParseJson(s.Domande_Esame))
        .filter((o) => o && typeof o === "object");
      const libRes = restoreExamFromTeacherSources(parsedExam, {
        titleHint: sub.Session_Titolo || parsedExam?.title,
        libraryItems: library,
        fallbackExamObjects: siblingObjs,
        mcOptionOrder: parsedMcOrder,
      });
      if (libRes.restored) {
        serverUnlocked = true;
        const serialized = JSON.stringify(libRes.restoredExam);
        if (serialized.length <= 580000) {
          resolvedDomandeJson = serialized;
        }
      }
    }

    if (!serverUnlocked && !forceUnlock) {
      return null;
    }

    let updatedFullEvalJson: string | undefined;
    const parsedEval = safeParseJson(sub.Full_Evaluation);
    if (parsedEval && typeof parsedEval === "object" && parsedEval.deferredSolutionsLocked) {
      const nextEval = { ...parsedEval, deferredSolutionsLocked: false };
      if (mainErrorsVal && !nextEval.mainErrors) {
        nextEval.mainErrors = mainErrorsVal;
      }
      const serializedEval = JSON.stringify(nextEval);
      if (serializedEval.length <= 290_000) {
        updatedFullEvalJson = serializedEval;
      }
    }

    const patch: Record<string, any> = {
      Soluzioni_Differite: false,
      ...(resolvedDomandeJson ? { Domande_Esame: resolvedDomandeJson } : {}),
      ...(mainErrorsVal ? { Errori_Principali: mainErrorsVal } : {}),
      ...(updatedFullEvalJson ? { Full_Evaluation: updatedFullEvalJson } : {}),
    };
    await persistSubmissionPatch(sub.id, patch, "Timeout sblocco soluzioni consegna.");
    return patch;
  };

  // Shared persistence helper for live session mutations: tries same-origin server relay first
  // (updating RAM relay immediately for firewalled students and PATCHing Firestore server-side),
  // falling back to direct Firestore client updateDoc only if server Firestore sync didn't succeed.
  const persistActiveSessionAction = async (
    cleanPin: string,
    relayPayload: Record<string, any>,
    firestorePatch: Record<string, any>
  ) => {
    let relayOk = false;
    let relayFirestoreSynced = false;
    try {
      const resp = await fetchWithAuthRetry(
        `/api/live/action/${encodeURIComponent(cleanPin)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(relayPayload),
        },
        getAuthHeaders,
        10_000
      );
      if (resp.ok) {
        const rData = await resp.json().catch(() => null);
        relayOk = true;
        relayFirestoreSynced = Boolean(rData?.firestoreSynced);
      }
    } catch {
      // Fallback to direct Firestore client SDK below
    }

    let persistedAny = relayOk;
    if (dbFirestore && !relayFirestoreSynced && !isClientFirestoreQuotaCoolingDown()) {
      try {
        await updateDoc(doc(dbFirestore, "active_sessions", cleanPin), firestorePatch);
        persistedAny = true;
      } catch (fsErr) {
        if (isFirestoreQuotaExceededError(fsErr)) {
          noteClientFirestoreQuotaExceeded();
        }
        if (!persistedAny) throw fsErr;
      }
    }
    if (!persistedAny) {
      throw new Error("errore di rete o sessione scaduta");
    }
  };

  // Deferred Solutions Release: publish or re-hide exact solutions live (globally or per-class)
  // and persist unlocked/re-stripped solutions directly on matching submissions in Firestore.
  const handleToggleSolutionsReleased = async (
    targetPin: string,
    nextReleased: boolean,
    targetClass?: string,
    options?: { autoTriggered?: boolean }
  ): Promise<boolean> => {
    const cleanPin = (targetPin || "").trim().toUpperCase();
    const cleanClass = targetClass ? normalizeClassLabel(targetClass) : "";
    if (!cleanPin) return false;
    setTogglingSolutionsPin(cleanPin);
    try {
      const nowIso = new Date().toISOString();
      const existingSession = activeSessions.find((s) => s.pin === cleanPin);
      const sessionRun = existingSession?.sessionId || "";

      let nextReleasedClasses: string[] = Array.isArray(existingSession?.releasedClasses)
        ? existingSession.releasedClasses.map((c) => normalizeClassLabel(c)).filter(Boolean)
        : [];

      if (cleanClass) {
        if (nextReleased) {
          nextReleasedClasses = Array.from(new Set([...nextReleasedClasses, cleanClass]));
        } else {
          nextReleasedClasses = nextReleasedClasses.filter((c) => c !== cleanClass);
        }
        const classPatch: Record<string, any> = {
          releasedClasses: nextReleasedClasses,
          ...(nextReleased ? {} : { solutionsReleased: false }),
        };
        await persistActiveSessionAction(
          cleanPin,
          { action: "update_session_flags", flags: classPatch },
          classPatch
        );
        setActiveSessions((prev) =>
          prev.map((s) =>
            s.pin === cleanPin
              ? {
                  ...s,
                  releasedClasses: nextReleasedClasses,
                  ...(nextReleased ? {} : { solutionsReleased: false }),
                }
              : s
          )
        );
      } else {
        const resetClasses = !nextReleased ? [] : nextReleasedClasses;
        if (!nextReleased) {
          autoReleasedPinsRef.current.delete(`${cleanPin}_${sessionRun}`);
        }
        const globalPatch: Record<string, any> = {
          solutionsReleased: nextReleased,
          solutionsReleasedAt: nextReleased ? nowIso : "",
          ...(!nextReleased ? { releasedClasses: [], autoReleaseSolutions: false } : {}),
        };
        await persistActiveSessionAction(
          cleanPin,
          { action: "update_session_flags", flags: globalPatch },
          globalPatch
        );
        setActiveSessions((prev) =>
          prev.map((s) =>
            s.pin === cleanPin
              ? {
                  ...s,
                  solutionsReleased: nextReleased,
                  solutionsReleasedAt: nextReleased ? nowIso : null,
                  releasedClasses: resetClasses,
                  ...(!nextReleased ? { autoReleaseSolutions: false } : {}),
                }
              : s
          )
        );
      }

      // Sync unlock / re-strip state onto matching saved submissions in `valutazioni`
      try {
        const matchingSubs = submissions.filter((s) => {
          if ((s.Pin || "").trim().toUpperCase() !== cleanPin) return false;
          if (sessionRun && s.Session_Id && s.Session_Id !== sessionRun) return false;
          if (cleanClass && resolveSubmissionClass(s) !== cleanClass) return false;
          return nextReleased ? !!s.Soluzioni_Differite : !s.Soluzioni_Differite;
        });

        if (matchingSubs.length > 0) {
          const authHeaders = await getAuthHeaders();
          const updatedMap = new Map<string, Partial<SavedSubmission>>();
          const chunkSize = 8;

          for (let i = 0; i < matchingSubs.length; i += chunkSize) {
            const chunk = matchingSubs.slice(i, i + chunkSize);
            await Promise.all(
              chunk.map(async (sub) => {
                try {
                  if (nextReleased) {
                    const patch = await syncUnlockedSubmissionDoc(sub, authHeaders, cleanPin, sessionRun, true);
                    if (patch) {
                      updatedMap.set(sub.id, patch);
                    }
                  } else {
                    const parsedExam = safeParseJson(sub.Domande_Esame);
                    let strippedJson: string | undefined;
                    if (parsedExam && typeof parsedExam === "object") {
                      const { sanitizedExam } = stripExamAnswers(parsedExam);
                      const serialized = JSON.stringify(sanitizedExam);
                      if (serialized.length <= 580000) {
                        strippedJson = serialized;
                      }
                    }
                    let lockedEvalJson: string | undefined;
                    const parsedEval = safeParseJson(sub.Full_Evaluation);
                    if (parsedEval && typeof parsedEval === "object") {
                      const nextEval = { ...parsedEval, deferredSolutionsLocked: true };
                      delete nextEval.gradeBreakdown;
                      delete nextEval.mainErrors;
                      const serializedEval = JSON.stringify(nextEval);
                      if (serializedEval.length <= 290_000) {
                        lockedEvalJson = serializedEval;
                      }
                    }
                    const patch: Record<string, any> = {
                      Soluzioni_Differite: true,
                      Errori_Principali: "",
                      ...(strippedJson ? { Domande_Esame: strippedJson } : {}),
                      ...(lockedEvalJson ? { Full_Evaluation: lockedEvalJson } : {}),
                    };
                    await persistSubmissionPatch(sub.id, patch, "Timeout blocco soluzioni consegna.");
                    reconciledDeferredIdsRef.current.delete(sub.id);
                    updatedMap.set(sub.id, patch);
                  }
                } catch (subErr) {
                  console.warn("Sincronizzazione consegna posticipata fallita (continuo):", sub.id, subErr);
                }
              })
            );
          }

          if (updatedMap.size > 0) {
            setSubmissions((prev) =>
              prev.map((s) => (updatedMap.has(s.id) ? { ...s, ...updatedMap.get(s.id)! } : s))
            );
          }
        }
      } catch (syncErr) {
        console.warn("Aggiornamento archivio valutazioni differite:", syncErr);
      }

      const scopeLabel = cleanClass ? `classe ${cleanClass} (PIN ${cleanPin})` : `sessione ${cleanPin}`;
      showNotify(
        "success",
        nextReleased
          ? options?.autoTriggered
            ? `⏰ Tempo scaduto: soluzioni pubblicate automaticamente per ${scopeLabel}.`
            : `Soluzioni sbloccate in tempo reale per ${scopeLabel}.`
          : `Soluzioni nuovamente nascoste per ${scopeLabel}.`
      );
      return true;
    } catch (err: any) {
      if (!options?.autoTriggered) {
        showNotify("error", `Impossibile aggiornare il rilascio soluzioni: ${err?.message || "errore"}`);
      } else {
        console.warn("Auto-rilascio soluzioni non riuscito, riproverò automaticamente:", err);
      }
      return false;
    } finally {
      setTogglingSolutionsPin(null);
    }
  };

  // Live toggle of automatic solutions publication at exam expiry during an active session
  const handleToggleAutoReleaseSolutions = async (targetPin: string, nextEnabled: boolean) => {
    const cleanPin = (targetPin || "").trim().toUpperCase();
    if (!cleanPin || togglingAutoReleasePin === cleanPin) return;
    setTogglingAutoReleasePin(cleanPin);
    try {
      const existingSession = activeSessions.find((s) => s.pin === cleanPin);
      const sessionRun = existingSession?.sessionId || "";
      if (nextEnabled) {
        autoReleasedPinsRef.current.delete(`${cleanPin}_${sessionRun}`);
      }
      const patch = { autoReleaseSolutions: nextEnabled };
      await persistActiveSessionAction(cleanPin, { action: "update_session_flags", flags: patch }, patch);
      setActiveSessions((prev) =>
        prev.map((s) => (s.pin === cleanPin ? { ...s, autoReleaseSolutions: nextEnabled } : s))
      );
      showNotify(
        "success",
        nextEnabled
          ? `⏰ Pubblicazione automatica soluzioni allo scadere attivata per PIN ${cleanPin}.`
          : `Pubblicazione automatica soluzioni disattivata per PIN ${cleanPin} (sblocco solo manuale).`
      );
    } catch (err: any) {
      showNotify("error", `Impossibile aggiornare l'auto-rilascio soluzioni: ${err?.message || "errore"}`);
    } finally {
      setTogglingAutoReleasePin(null);
    }
  };

  // Live toggle of the 70% minimum exam-time submission gate during an active session
  const handleToggleEnforceMinSubmitTime = async (targetPin: string, nextEnabled: boolean) => {
    const cleanPin = (targetPin || "").trim().toUpperCase();
    if (!cleanPin || togglingMinSubmitPin === cleanPin) return;
    setTogglingMinSubmitPin(cleanPin);
    try {
      const patch = { enforceMinSubmitTime: nextEnabled };
      await persistActiveSessionAction(cleanPin, { action: "update_session_flags", flags: patch }, patch);
      setActiveSessions((prev) =>
        prev.map((s) => (s.pin === cleanPin ? { ...s, enforceMinSubmitTime: nextEnabled } : s))
      );
      showNotify(
        "success",
        nextEnabled
          ? `🔒 Blocco consegna anticipata (70% del tempo) riattivato per PIN ${cleanPin}.`
          : `⚡ Consegna libera attivata per PIN ${cleanPin}: gli studenti possono consegnare subito senza attendere il 70% del tempo.`
      );
    } catch (err: any) {
      showNotify("error", `Impossibile aggiornare il blocco consegna al 70%: ${err?.message || "errore"}`);
    } finally {
      setTogglingMinSubmitPin(null);
    }
  };

  // Live toggle of optional question read-aloud during an active exam session
  const handleToggleQuestionReadAloud = async (targetPin: string, nextEnabled: boolean) => {
    const cleanPin = (targetPin || "").trim().toUpperCase();
    if (!cleanPin || togglingReadAloudPin === cleanPin) return;
    setTogglingReadAloudPin(cleanPin);
    try {
      const patch = { allowQuestionReadAloud: nextEnabled };
      await persistActiveSessionAction(cleanPin, { action: "update_session_flags", flags: patch }, patch);
      setActiveSessions((prev) =>
        prev.map((s) => (s.pin === cleanPin ? { ...s, allowQuestionReadAloud: nextEnabled } : s))
      );
      showNotify(
        "success",
        nextEnabled
          ? `Lettura vocale HD attivata in tempo reale per la sessione ${cleanPin}.`
          : `Lettura vocale disattivata in tempo reale per la sessione ${cleanPin}.`
      );
    } catch (err: any) {
      showNotify("error", `Impossibile aggiornare la lettura vocale: ${err?.message || "errore"}`);
    } finally {
      setTogglingReadAloudPin(null);
    }
  };

  // Live toggle of AI Recovery Plan ("Docenza Tutor") during an active exam session
  const handleToggleRecoveryPlan = async (targetPin: string, nextEnabled: boolean) => {
    const cleanPin = (targetPin || "").trim().toUpperCase();
    if (!cleanPin || togglingRecoveryPlanPin === cleanPin) return;
    setTogglingRecoveryPlanPin(cleanPin);
    try {
      const patch = { allowRecoveryPlan: nextEnabled };
      await persistActiveSessionAction(cleanPin, { action: "update_session_flags", flags: patch }, patch);
      setActiveSessions((prev) =>
        prev.map((s) => (s.pin === cleanPin ? { ...s, allowRecoveryPlan: nextEnabled } : s))
      );
      showNotify(
        "success",
        nextEnabled
          ? `Piano di Recupero IA attivato in tempo reale per la sessione ${cleanPin}.`
          : `Piano di Recupero IA disattivato in tempo reale per la sessione ${cleanPin}.`
      );
    } catch (err: any) {
      showNotify("error", `Impossibile aggiornare il Piano di Recupero IA: ${err?.message || "errore"}`);
    } finally {
      setTogglingRecoveryPlanPin(null);
    }
  };

  // Live toggle of D.M. 215/2026 No-AI open-ended grading mode (manual-only teacher grading)
  const handleToggleDisableAiOpenGrading = async (targetPin: string, nextDisabled: boolean) => {
    const cleanPin = (targetPin || "").trim().toUpperCase();
    if (!cleanPin || togglingDisableAiOpenPin === cleanPin) return;
    setTogglingDisableAiOpenPin(cleanPin);
    try {
      const patch = { disableAiOpenGrading: nextDisabled };
      await persistActiveSessionAction(cleanPin, { action: "update_session_flags", flags: patch }, patch);
      setActiveSessions((prev) =>
        prev.map((s) => (s.pin === cleanPin ? { ...s, disableAiOpenGrading: nextDisabled } : s))
      );
      showNotify(
        "success",
        nextDisabled
          ? `Modalità Senza IA (D.M. 215/2026) attivata per ${cleanPin}: le risposte aperte restano interamente al docente.`
          : `Bozza IA sulle risposte aperte riattivata per la sessione ${cleanPin} (sempre con convalida docente obbligatoria).`
      );
    } catch (err: any) {
      showNotify("error", `Impossibile aggiornare la modalità valutazione IA: ${err?.message || "errore"}`);
    } finally {
      setTogglingDisableAiOpenPin(null);
    }
  };

  // Live toggle of strict Zero-PII mode for an active session (D.M. 215/2026)
  const handleToggleZeroPiiMode = async (targetPin: string, nextEnabled: boolean) => {
    const cleanPin = (targetPin || "").trim().toUpperCase();
    if (!cleanPin || togglingZeroPiiPin === cleanPin) return;
    setTogglingZeroPiiPin(cleanPin);
    try {
      const patch = { zeroPiiMode: nextEnabled };
      await persistActiveSessionAction(cleanPin, { action: "update_session_flags", flags: patch }, patch);
      setActiveSessions((prev) =>
        prev.map((s) => (s.pin === cleanPin ? { ...s, zeroPiiMode: nextEnabled } : s))
      );
      showNotify(
        "success",
        nextEnabled
          ? `Pseudonimizzazione obbligatoria attivata per ${cleanPin}: i nuovi accessi richiedono solo il codice anonimo.`
          : `Accesso misto (Standard + Codici anonimi) attivo per ${cleanPin}: gli alunni possono entrare sia con codice sia con email.`
      );
    } catch (err: any) {
      showNotify("error", `Impossibile aggiornare la modalità Pseudonimizzazione: ${err?.message || "errore"}`);
    } finally {
      setTogglingZeroPiiPin(null);
    }
  };

  // Collective classroom time extension (+5m / +10m): advances session `expiry` & `maxExtendedExpiry`
  // via server relay + Firestore and local state, clearing auto-release lock guard so delayed auto-release waits cleanly.
  const handleExtendSessionTime = async (targetPin: string, minutesToAdd: number) => {
    const cleanPin = (targetPin || "").trim().toUpperCase();
    if (!cleanPin || minutesToAdd <= 0) return;
    setExtendingSessionPin(cleanPin);
    try {
      const existing = activeSessions.find((s) => s.pin === cleanPin);
      const nowMs = Date.now();
      const nextExpiry = addMinutesToExpiryIso(existing?.expiry, minutesToAdd);
      const existingExpMs = parseExamExpiryMs(existing?.expiry, nowMs);
      const existingMaxMs = parseExamExpiryMs(existing?.maxExtendedExpiry, nowMs);
      const maxAnchorIso =
        existing?.maxExtendedExpiry &&
        (existingExpMs === null || (existingMaxMs !== null && existingMaxMs > existingExpMs))
          ? existing.maxExtendedExpiry
          : existing?.expiry;
      const nextMaxExtendedExpiry = addMinutesToExpiryIso(maxAnchorIso, minutesToAdd);

      await persistActiveSessionAction(
        cleanPin,
        {
          action: "extend_session",
          expiry: nextExpiry,
          maxExtendedExpiry: nextMaxExtendedExpiry,
        },
        {
          expiry: nextExpiry,
          maxExtendedExpiry: nextMaxExtendedExpiry,
        }
      );

      autoReleasedPinsRef.current.delete(`${cleanPin}_${existing?.sessionId || ""}`);

      setActiveSessions((prev) =>
        prev.map((s) =>
          s.pin === cleanPin
            ? { ...s, expiry: nextExpiry, maxExtendedExpiry: nextMaxExtendedExpiry }
            : s
        )
      );

      const clockStr = new Date(nextExpiry).toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
      });
      showNotify(
        "success",
        `+${minutesToAdd} minuti assegnati all'intera aula (PIN ${cleanPin}). Nuova scadenza: ${clockStr}.`
      );
    } catch (err: any) {
      showNotify("error", `Impossibile prorogare la sessione ${cleanPin}: ${err?.message || "errore"}`);
    } finally {
      setExtendingSessionPin(null);
    }
  };

  // Syncs individual student time extensions done in ClassroomLiveMonitor with TeacherDashboard state
  const handleSessionMaxExtended = async (targetPin: string, nextMaxIso: string) => {
    const cleanPin = (targetPin || "").trim().toUpperCase();
    const nowMs = Date.now();
    const nextMs = parseExamExpiryMs(nextMaxIso, nowMs);
    if (!cleanPin || nextMs === null) return;
    const existing = activeSessions.find((s) => s.pin === cleanPin);
    autoReleasedPinsRef.current.delete(`${cleanPin}_${existing?.sessionId || ""}`);
    setActiveSessions((prev) =>
      prev.map((s) => {
        if (s.pin !== cleanPin) return s;
        const curMaxMs = parseExamExpiryMs(s.maxExtendedExpiry, nowMs);
        return curMaxMs === null || nextMs > curMaxMs
          ? { ...s, maxExtendedExpiry: nextMaxIso }
          : s;
      })
    );
  };

  // Bulk-unlock all visible deferred submissions directly from the Submissions Registry
  const handleBulkUnlockDeferredSubmissions = async (targetSubs: SavedSubmission[]) => {
    const deferredList = targetSubs.filter((s) => !!s.Soluzioni_Differite);
    if (!dbFirestore || deferredList.length === 0) return;
    setBulkUnlockingDeferred(true);
    try {
      const authHeaders = await getAuthHeaders();
      const updatedMap = new Map<string, Partial<SavedSubmission>>();
      const chunkSize = 8;

      for (let i = 0; i < deferredList.length; i += chunkSize) {
        const chunk = deferredList.slice(i, i + chunkSize);
        await Promise.all(
          chunk.map(async (sub) => {
            try {
              const patch = await syncUnlockedSubmissionDoc(sub, authHeaders, sub.Pin || "", sub.Session_Id || "", true);
              if (patch) {
                updatedMap.set(sub.id, patch);
              }
            } catch (err) {
              console.warn("Sblocco massivo differita fallito:", sub.id, err);
            }
          })
        );
      }

      if (updatedMap.size > 0) {
        const nextSubmissions = submissions.map((s) =>
          updatedMap.has(s.id) ? { ...s, ...updatedMap.get(s.id)! } : s
        );
        setSubmissions(nextSubmissions);
        setSelectedSub((prev) =>
          prev && updatedMap.has(prev.id) ? { ...prev, ...updatedMap.get(prev.id)! } : prev
        );

        // Auto-clean archived (closed) session docs whose deferred submissions are now all unlocked
        const touchedPins = new Set(
          deferredList
            .filter((s) => updatedMap.has(s.id))
            .map((s) => String(s.Pin || "").trim().toUpperCase())
            .filter(Boolean)
        );
        const archivedPinsToDelete: string[] = [];
        for (const tPin of touchedPins) {
          const sess = activeSessions.find((s) => s.pin === tPin);
          if (!sess || sess.active || !sess.archived) continue;
          const stillLockedForPin = nextSubmissions.some(
            (sub) =>
              String(sub.Pin || "").trim().toUpperCase() === tPin &&
              (!sess.sessionId || !sub.Session_Id || sub.Session_Id === sess.sessionId) &&
              !!sub.Soluzioni_Differite
          );
          if (!stillLockedForPin) archivedPinsToDelete.push(tPin);
        }
        if (archivedPinsToDelete.length > 0) {
          await Promise.all(
            archivedPinsToDelete.map(async (p) => {
              await deleteDoc(doc(dbFirestore, "active_sessions", p, "payload", "exam")).catch(() => {});
              await deleteDoc(doc(dbFirestore, "active_sessions", p)).catch(() => {});
            })
          );
          const delSet = new Set(archivedPinsToDelete);
          setActiveSessions((prev) => prev.filter((s) => !delSet.has(s.pin)));
        }
      }
      const failedCount = deferredList.length - updatedMap.size;
      if (updatedMap.size === 0) {
        showNotify("error", "Nessuna consegna sbloccata: verifica la connessione o riprova.");
      } else if (failedCount > 0) {
        showNotify(
          "error",
          `Sbloccate ${updatedMap.size} consegne su ${deferredList.length} (${failedCount} da riprovare).`
        );
      } else {
        showNotify(
          "success",
          `Sbloccate ${updatedMap.size} consegne con soluzioni differite nel registro.`
        );
      }
    } catch (err: any) {
      showNotify("error", `Errore durante lo sblocco massivo: ${err?.message || "errore"}`);
    } finally {
      setBulkUnlockingDeferred(false);
    }
  };

  // Automatic deferred solutions release when expiry (+ any BES tolerance + individual/class extensions) elapses
  const autoReleasedPinsRef = useRef<Set<string>>(new Set());
  const reconciledDeferredIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const checkAutoRelease = () => {
      const nowMs = Date.now();
      for (const s of activeSessions) {
        if (!s.deferSolutions || !s.autoReleaseSolutions || s.solutionsReleased || !s.expiry) continue;
        const guardKey = `${s.pin}_${s.sessionId || ""}`;
        if (autoReleasedPinsRef.current.has(guardKey)) continue;
        const shouldRelease = isDeferredUnlockedForStudent({
          deferSolutions: true,
          solutionsReleased: false,
          autoReleaseSolutions: true,
          expiry: s.expiry,
          createdAt: s.createdAt,
          maxExtendedExpiry: s.maxExtendedExpiry,
          besExtraTimePercent: s.besOptions?.extraTimePercent,
          nowMs,
        });
        if (shouldRelease) {
          autoReleasedPinsRef.current.add(guardKey);
          void handleToggleSolutionsReleased(s.pin, true, undefined, { autoTriggered: true }).then((ok) => {
            if (!ok) {
              autoReleasedPinsRef.current.delete(guardKey);
            }
          });
        }
      }
    };
    checkAutoRelease();
    const hasPendingAuto = activeSessions.some(
      (s) => s.deferSolutions && s.autoReleaseSolutions && !s.solutionsReleased && !!s.expiry
    );
    if (!hasPendingAuto) return;
    const interval = setInterval(checkAutoRelease, 5000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSessions]);

  // Background reconciliation: if any archived/unlocked session has stale `Soluzioni_Differite: true`
  // submissions in `valutazioni`, unlock them seamlessly so students never stay blocked in History.
  const reconcilingDeferredInFlightRef = useRef<Set<string>>(new Set());
  const cleanedOrphanArchivedPinsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!dbFirestore || togglingSolutionsPin || submissions.length === 0 || activeSessions.length === 0) {
      return;
    }
    const nowMs = Date.now();
    const pendingToReconcile: Array<{ sub: SavedSubmission; sess: LiveSessionSummary }> = [];
    const sessionByPin = new Map<string, LiveSessionSummary[]>();
    for (const s of activeSessions) {
      const list = sessionByPin.get(s.pin);
      if (list) list.push(s);
      else sessionByPin.set(s.pin, [s]);
    }

    for (const sub of submissions) {
      if (!sub.Soluzioni_Differite || !sub.Pin) continue;
      if (reconciledDeferredIdsRef.current.has(sub.id) || reconcilingDeferredInFlightRef.current.has(sub.id)) {
        continue;
      }
      const cleanPin = sub.Pin.trim().toUpperCase();
      const candidates = sessionByPin.get(cleanPin);
      const matchedSess = candidates?.find(
        (s) => !s.sessionId || !sub.Session_Id || s.sessionId === sub.Session_Id
      );
      if (!matchedSess) continue;

      const unlocked = isDeferredUnlockedForStudent({
        deferSolutions: matchedSess.deferSolutions,
        solutionsReleased: matchedSess.solutionsReleased,
        releasedClasses: matchedSess.releasedClasses,
        studentClass: resolveSubmissionClass(sub),
        autoReleaseSolutions: matchedSess.autoReleaseSolutions,
        expiry: matchedSess.expiry,
        createdAt: matchedSess.createdAt,
        maxExtendedExpiry: matchedSess.maxExtendedExpiry,
        besExtraTimePercent: matchedSess.besOptions?.extraTimePercent,
        nowMs,
      });

      if (unlocked) {
        reconcilingDeferredInFlightRef.current.add(sub.id);
        pendingToReconcile.push({ sub, sess: matchedSess });
      }
    }

    if (pendingToReconcile.length === 0) return;

    void (async () => {
      try {
        const authHeaders = await getAuthHeaders();
        const updatedMap = new Map<string, Partial<SavedSubmission>>();
        const chunkSize = 6;
        for (let i = 0; i < pendingToReconcile.length; i += chunkSize) {
          if (!isMountedRef.current) return;
          const chunk = pendingToReconcile.slice(i, i + chunkSize);
          await Promise.all(
            chunk.map(async ({ sub, sess }) => {
              try {
                const patch = await syncUnlockedSubmissionDoc(
                  sub,
                  authHeaders,
                  sess.pin,
                  sess.sessionId || "",
                  false
                );
                if (patch) {
                  reconciledDeferredIdsRef.current.add(sub.id);
                  updatedMap.set(sub.id, patch);
                }
              } catch (err) {
                console.warn("Riconciliazione differita fallita:", sub.id, err);
              } finally {
                reconcilingDeferredInFlightRef.current.delete(sub.id);
              }
            })
          );
        }
        if (isMountedRef.current && updatedMap.size > 0) {
          setSubmissions((prev) =>
            prev.map((s) => (updatedMap.has(s.id) ? { ...s, ...updatedMap.get(s.id)! } : s))
          );
        }
      } catch {
        for (const { sub } of pendingToReconcile) {
          reconcilingDeferredInFlightRef.current.delete(sub.id);
        }
      }
    })();
  }, [submissions, activeSessions, togglingSolutionsPin]);

  // Automatic background hygiene: remove closed/archived deferred sessions whose solutions are already
  // unlocked and have zero remaining locked submissions, preventing zombie archive docs in Firestore.
  useEffect(() => {
    if (
      !dbFirestore ||
      loadingSubmissions ||
      lastSubmissionsLoadedAtRef.current === 0 ||
      togglingSolutionsPin ||
      isClientFirestoreQuotaCoolingDown() ||
      activeSessions.length === 0
    ) {
      return;
    }
    const orphanPins = selectOrphanedArchivedSessionsToPurge({
      sessions: activeSessions,
      submissions,
      nowMs: Date.now(),
    }).filter((pinKey) => !cleanedOrphanArchivedPinsRef.current.has(pinKey));
    if (orphanPins.length === 0) return;

    orphanPins.forEach((p) => cleanedOrphanArchivedPinsRef.current.add(p));
    void (async () => {
      const deletedPins: string[] = [];
      for (const p of orphanPins) {
        if (!isMountedRef.current || isClientFirestoreQuotaCoolingDown()) break;
        try {
          await deleteDoc(doc(dbFirestore, "active_sessions", p, "payload", "exam")).catch(() => {});
          await deleteDoc(doc(dbFirestore, "active_sessions", p));
          deletedPins.push(p);
        } catch (err) {
          if (isFirestoreQuotaExceededError(err)) {
            noteClientFirestoreQuotaExceeded();
            break;
          }
          cleanedOrphanArchivedPinsRef.current.delete(p);
        }
      }
      if (isMountedRef.current && deletedPins.length > 0) {
        const delSet = new Set(deletedPins);
        setActiveSessions((prev) => prev.filter((s) => !delSet.has(s.pin)));
      }
    })();
  }, [activeSessions, submissions, loadingSubmissions, togglingSolutionsPin]);

  // Track mount lifecycle (StrictMode-safe) and clean up dashboard-level expiry timers on unmount
  useEffect(() => {
    isMountedRef.current = true;
    const timers = autoFinalizeTimersRef.current;
    return () => {
      isMountedRef.current = false;
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  // Dashboard-wide expired-session auto-finalization coordinator.
  // Runs regardless of which tab the teacher is viewing (even outside ClassroomLiveMonitor)
  // and also catches recently expired sessions (<6h) when opening/returning to the dashboard.
  useEffect(() => {
    if (!dbFirestore) return;

    const scheduleCoordinatorTimer = (fn: () => void, delayMs: number) => {
      const id = window.setTimeout(() => {
        autoFinalizeTimersRef.current.delete(id);
        fn();
      }, delayMs);
      autoFinalizeTimersRef.current.add(id);
    };

    const runSweepChain = (cleanPin: string, sweepIndex: number) => {
      const isFollowUp = sweepIndex > 0;
      void handleFinalizeExpiredSessionGradesRef.current
        ?.(cleanPin, { autoTriggered: true, isFollowUpSweep: isFollowUp })
        .then((res) => {
          if (!res || sweepIndex >= 2) return;
          const needsFollowUp =
            res.deferredCount > 0 || res.failedCount > 0 || res.savedNvCount > 0;
          if (needsFollowUp) {
            const nextDelayMs = sweepIndex === 0 ? 45_000 : 75_000;
            scheduleCoordinatorTimer(() => runSweepChain(cleanPin, sweepIndex + 1), nextDelayMs);
          }
        })
        .catch(() => {});
    };

    const checkAllExpiredSessions = () => {
      const dueList = selectDueSessionExpiryFinalizations({
        sessions: activeSessions,
        nowMs: Date.now(),
        seenFutureKeys: seenFutureSessionExpiryKeysRef.current,
        alreadyFinalizedKeys: autoFinalizedExpiryKeysRef.current,
        recentExpiryWindowMs: 6 * 60 * 60 * 1000,
        graceWindowMs: 18_000,
      });
      for (const item of dueList) {
        scheduleCoordinatorTimer(() => runSweepChain(item.pin, 0), item.delayMs);
      }
    };

    checkAllExpiredSessions();
    const hasTimedActiveSession = activeSessions.some(
      (s) => s.active !== false && !s.archived && Boolean(s.expiry)
    );
    if (!hasTimedActiveSession) return;
    const interval = window.setInterval(checkAllExpiredSessions, 5_000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSessions]);

  // Automatic background N.V. recovery for expired sessions where automatic AI grading IS enabled.
  // If any submission landed in "N.V." during a class-wide expiry burst (e.g. after the initial sweep),
  // recalculates it automatically without requiring a manual "Ricalcola N.V." click.
  useEffect(() => {
    if (
      !dbFirestore ||
      finalizingExpiredPin ||
      finalizingExpiredPinRef.current ||
      bulkRecalculatingProgress ||
      bulkRecalculatingRef.current ||
      recalculatingId ||
      autoNvRecoveringRef.current ||
      isClientFirestoreQuotaCoolingDown()
    ) {
      return;
    }

    const eligible = selectAutoRecoverableExpiredNvSubmissions({
      submissions,
      sessions: activeSessions,
      attemptedCounts: autoNvRetryCountsRef.current,
      maxAttemptsPerSubmission: 2,
    });
    if (eligible.length === 0) return;

    const hasSecondAttempt = eligible.some((s) => (autoNvRetryCountsRef.current.get(s.id) || 0) >= 1);
    const delayMs = hasSecondAttempt ? 12_000 : 3_000;

    // `timerCancelled` ONLY cancels the pre-start debounce timer; once the async batch starts,
    // progress state updates (`setBulkRecalculatingProgress` / `setRecalculatingId` / `setSubmissions`)
    // must NOT abort the in-flight batch (only component unmount via `isMountedRef` stops it).
    let timerCancelled = false;
    const timerId = window.setTimeout(() => {
      if (
        timerCancelled ||
        !isMountedRef.current ||
        finalizingExpiredPinRef.current ||
        bulkRecalculatingRef.current ||
        autoNvRecoveringRef.current ||
        isClientFirestoreQuotaCoolingDown()
      ) {
        return;
      }

      autoNvRecoveringRef.current = true;
      bulkRecalculatingRef.current = true;
      setBulkRecalculatingProgress({ current: 0, total: eligible.length, mode: "auto" });

      void (async () => {
        let completed = 0;
        try {
          for (let i = 0; i < eligible.length; i++) {
            if (!isMountedRef.current) break;
            const sub = eligible[i];
            const prevCount = autoNvRetryCountsRef.current.get(sub.id) || 0;
            autoNvRetryCountsRef.current.set(sub.id, prevCount + 1);
            setBulkRecalculatingProgress({ current: i + 1, total: eligible.length, mode: "auto" });
            setRecalculatingId(sub.id);
            try {
              const res = await recalculateSingleSubmissionRef.current?.(sub, { silent: true });
              if (res?.grade && res.grade.toUpperCase() !== "N.V.") {
                completed++;
              }
            } catch (err) {
              console.warn("[AutoNvRecovery] Ricalcolo automatico N.V. non riuscito per", sub.id, err);
            }
          }
          if (isMountedRef.current && completed > 0) {
            showNotify(
              "success",
              `✅ Correzione automatica completata: ${completed} ${completed === 1 ? "verifica" : "verifiche"} N.V. valutate automaticamente.`,
              5500
            );
          }
        } finally {
          autoNvRecoveringRef.current = false;
          bulkRecalculatingRef.current = false;
          if (isMountedRef.current) {
            setRecalculatingId(null);
            setBulkRecalculatingProgress(null);
            const nextQueued = pendingAutoFinalizeQueueRef.current.shift();
            if (nextQueued) {
              window.setTimeout(() => {
                if (isMountedRef.current) {
                  void handleFinalizeExpiredSessionGradesRef.current?.(nextQueued.pin, {
                    autoTriggered: true,
                    isFollowUpSweep: nextQueued.isFollowUpSweep,
                  });
                }
              }, 350);
            }
          }
        }
      })();
    }, delayMs);

    return () => {
      timerCancelled = true;
      window.clearTimeout(timerId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submissions, activeSessions, finalizingExpiredPin, bulkRecalculatingProgress, recalculatingId]);

  // Diagnostic checklist for JSON validation
  const validateExamJSON = (text: string): any => {
    setValidationError(null);
    setValidationOk(false);
    setCanAutoRepair(false);
    
    if (!text.trim()) return null;

    try {
      const data = tolerantJsonParse(text);
      if (!data || typeof data !== "object") {
        setValidationError("Il file inserito non costituisce un oggetto JSON valido.");
        setCanAutoRepair(canAutoCorrectStructure(text));
        return null;
      }

      const isWorkbook = isWorkbookExamData(data);
      const isQuiz = !isWorkbook && (
        (data.multipleChoice && Array.isArray(data.multipleChoice)) ||
        (data.openEnded && Array.isArray(data.openEnded)) ||
        (data.reflectionQuestions && Array.isArray(data.reflectionQuestions)) ||
        (data.sections && Array.isArray(data.sections) && data.sections.length > 0)
      );

      if (!isWorkbook && !isQuiz) {
        setValidationError("Struttura non riconosciuta. Mancano 'sections' (Workbook) o liste di domande 'multipleChoice'/'openEnded' (Quiz).");
        setCanAutoRepair(canAutoCorrectStructure(text));
        return null;
      }

      normalizeExamStructure(data);

      if (isWorkbook) {
        if (!data.title) {
          setValidationError("Errore Workbook: Manca il campo stringa 'title'.");
          setCanAutoRepair(true);
          return null;
        }
        for (let i = 0; i < data.sections.length; i++) {
          if (!data.sections[i].title) {
            setValidationError(`Errore Sezione ${i + 1}: Manca la proprietà 'title'.`);
            setCanAutoRepair(true);
            return null;
          }
        }
      }

      const launchCheck = validateExamKeysForLaunch(data);
      if (!launchCheck.valid) {
        setValidationError(launchCheck.errors.slice(0, 2).join(" • "));
        setCanAutoRepair(true);
        return null;
      }

      setValidationOk(true);
      return data;
    } catch (e: any) {
      setValidationError(`Sintassi JSON non valida: ${e.message}`);
      setCanAutoRepair(canAutoCorrectStructure(text));
      return null;
    }
  };

  // Automatic repair handler with comprehensive informative notice
  const handleAutoCorrect = (interactive = true): boolean => {
    if (!jsonText.trim()) return false;
    const result = autoCorrectExamJSON(jsonText, materia.trim());
    if (result.success) {
      setJsonText(result.correctedJson);
      setAutoCorrectionNotice(result);
      validateExamJSON(result.correctedJson);
      if (result.title && !materia.trim()) {
        setMateria(result.title);
      }
      return true;
    } else {
      if (interactive) {
        setAppAlert({ msg: `⚠️ Correzione automatica non riuscita: ${result.summaryNotice}` });
      }
      return false;
    }
  };

  // ---- Exam library (Cloud Firestore + local cache): cache-first + on-demand body loading ----
  const loadLibrary = async () => {
    const emailToUse = user?.email || "docente_sandbox@scuola.it";
    setLibraryLoading(true);
    try {
      const items = await listLibraryExams(emailToUse);
      setLibrary(items);
      try {
        sessionStorage.setItem(`ea_lib_synced_${emailToUse.toLowerCase()}`, String(Date.now()));
      } catch {}
    } catch (e: any) {
      console.warn("Libreria verifiche non caricata:", e);
      setLibraryMsg(`⚠️ Sincronizzazione Cloud parziale: ${e?.message || "riprova tra poco"}.`);
    } finally {
      setLibraryLoading(false);
    }
  };

  useEffect(() => {
    const emailToUse = user?.email || "docente_sandbox@scuola.it";
    // Hydrate immediately from localStorage (0 Firestore reads)
    const cachedItems = readLocalLibraryExams(emailToUse);
    if (cachedItems.length > 0) {
      setLibrary(cachedItems);
    }
    let lastSyncedMs = 0;
    try {
      lastSyncedMs = Number(sessionStorage.getItem(`ea_lib_synced_${emailToUse.toLowerCase()}`) || 0);
    } catch {}
    const needsCloudSync =
      !dbFirestore ||
      cachedItems.length === 0 ||
      hasPendingLocalLibrarySync(emailToUse) ||
      Date.now() - lastSyncedMs > 10 * 60_000;
    if (needsCloudSync) {
      void loadLibrary();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.email]);

  const handleSaveToLibrary = async (
    source: string,
    jsonOverride?: string,
    titleOverride?: string,
    options?: { asNew?: boolean }
  ) => {
    const effectiveEmail = user?.email || "docente_sandbox@scuola.it";
    const raw = (jsonOverride ?? jsonText).trim();
    if (!raw) {
      setAppAlert({ msg: "⚠️ Niente da salvare: l'editor è vuoto." });
      return;
    }
    let parsed: any = null;
    try {
      parsed = tolerantJsonParse(raw);
    } catch (e: any) {
      setAppAlert({ msg: `⚠️ JSON non valido, impossibile salvare in libreria: ${e.message}` });
      return;
    }
    if (!parsed || typeof parsed !== "object") {
      setAppAlert({ msg: "⚠️ Il contenuto non è un esame valido." });
      return;
    }

    const title = (titleOverride || materia || parsed?.title || "Verifica senza titolo").trim();
    if (!materia.trim() && title !== "Verifica senza titolo") {
      setMateria(title);
    }

    setLibrarySaving(true);
    setLibraryMsg(null);
    try {
      if (!parsed.title && title) {
        parsed.title = title;
      }

      normalizeExamStructure(parsed);

      const { type, count } = countLibraryQuestions(parsed);
      const formatted = JSON.stringify(parsed, null, 2);

      setJsonText(formatted);

      const reuseTargetId = !options?.asNew && !jsonOverride ? loadedLibraryItemId || undefined : undefined;
      const saveResult = await saveLibraryExam(
        {
          teacherEmail: effectiveEmail,
          title,
          examType: type,
          examJson: formatted,
          source,
          questionCount: count,
        },
        reuseTargetId
      );

      setLoadedLibraryItemId(saveResult.id);
      setLibrary(readLocalLibraryExams(effectiveEmail));
      if (saveResult.syncedToCloud) {
        setLibraryMsg(`✓ "${title}" salvata nel Cloud (${count} quesiti): la ritrovi su tutti i tuoi dispositivi.`);
      } else {
        setLibraryMsg(
          `⚠️ "${title}" salvata su questo dispositivo, ma non ancora nel Cloud (${saveResult.cloudError || "rete assente"}). Verrà sincronizzata appena possibile.`
        );
      }
    } catch (e: any) {
      setLibraryMsg(`❌ Salvataggio non riuscito: ${e.message || "errore imprevisto"}.`);
    } finally {
      setLibrarySaving(false);
    }
  };

  const handleLoadLibraryItem = async (item: ExamLibraryItem) => {
    const effectiveEmail = user?.email || "docente_sandbox@scuola.it";
    setLoadedLibraryItemId(item.id);
    const fullJson = await loadLibraryExamBody(effectiveEmail, item);
    const sanitizedJson = sanitizeWorkbookExamJson(fullJson);
    setLibrary((prev) => prev.map((it) => (it.id === item.id ? { ...it, examJson: sanitizedJson } : it)));
    setJsonText(sanitizedJson);
    if (item.title) {
      const cleanTitle = item.title.replace(/\s*\(PIN\s*[^)]+\)$/i, "").trim();
      setMateria(cleanTitle || item.title);
    }
    validateExamJSON(sanitizedJson);
    setLibraryMsg(`"${item.title}" (${item.questionCount} quesiti) caricata nell'editor: imposta un PIN e la scadenza per avviarla.`);
  };

  const handleDeleteLibraryItem = async (item: ExamLibraryItem) => {
    const teacherEmail = user?.email || "docente_sandbox@scuola.it";
    if (loadedLibraryItemId === item.id) {
      setLoadedLibraryItemId(null);
    }
    setLibrary(prev => prev.filter(it => it.id !== item.id));
    try {
      const delRes = await deleteLibraryExam(teacherEmail, item.id, {
        title: item.title,
        duplicateIds: item.duplicateCloudIds,
      });
      setLibrary(readLocalLibraryExams(teacherEmail));
      if (delRes.deletedFromCloud) {
        setLibraryMsg(`"${item.title}" eliminata definitivamente da tutti i dispositivi.`);
      } else {
        setLibraryMsg(`"${item.title}" rimossa in locale (rimozione Cloud in sospeso: ${delRes.cloudError || "rete assente"}).`);
      }
    } catch (e: any) {
      setLibraryMsg(`❌ Eliminazione non riuscita: ${e.message || "errore imprevisto"}.`);
      await loadLibrary();
    }
  };

  const handleStartRename = (item: ExamLibraryItem) => {
    setRenamingLibraryId(item.id);
    setRenamingTitle(item.title || "");
  };

  const handleCancelRename = () => {
    setRenamingLibraryId(null);
    setRenamingTitle("");
  };

  const handleSaveRename = async (item: ExamLibraryItem) => {
    const trimmedTitle = renamingTitle.trim();
    if (!trimmedTitle) {
      setAppAlert({ msg: "⚠️ Il titolo della verifica non può essere vuoto." });
      return;
    }
    if (trimmedTitle === item.title) {
      setRenamingLibraryId(null);
      return;
    }

    setIsSavingRename(true);
    // Optimistic UI update
    setLibrary((prev) =>
      prev.map((it) =>
        it.id === item.id
          ? { ...it, title: trimmedTitle, updatedAt: new Date().toISOString() }
          : it
      )
    );

    try {
      const teacherEmail = user?.email || "docente_sandbox@scuola.it";
      await renameLibraryExam(teacherEmail, item.id, trimmedTitle);

      // If this item is currently loaded in the editor, keep editor state in sync
      if (loadedLibraryItemId === item.id) {
        setMateria(trimmedTitle);
        try {
          const parsed = JSON.parse(jsonText);
          if (parsed && typeof parsed === "object") {
            parsed.title = trimmedTitle;
            setJsonText(JSON.stringify(parsed, null, 2));
          }
        } catch {}
      }

      setLibrary(readLocalLibraryExams(teacherEmail));
      setLibraryMsg(`✏️ Verifica rinominata in "${trimmedTitle}" nel Cloud.`);
      setRenamingLibraryId(null);
    } catch (e: any) {
      setLibraryMsg(`❌ Rinomina non riuscita: ${e.message || "errore imprevisto"}.`);
      await loadLibrary();
    } finally {
      setIsSavingRename(false);
    }
  };

  // ---- Exam library export to disk (single exam / full backup) + import ----
  const handleExportLibraryItem = async (item: ExamLibraryItem) => {
    const effectiveEmail = user?.email || "docente_sandbox@scuola.it";
    try {
      const fullJson = await loadLibraryExamBody(effectiveEmail, item);
      downloadTextFile(libraryFilename(item.title), fullJson);
      setLibraryMsg(`💾 "${item.title}" esportata su file: la ritrovi nei Download, pronta da archiviare o ricaricare con Sfoglia.`);
    } catch (e: any) {
      setLibraryMsg(`❌ Export non riuscito: ${e.message || "errore browser"}.`);
    }
  };

  const handleExportLibraryBackup = async () => {
    if (library.length === 0) {
      setLibraryMsg("ℹ️ Libreria vuota: niente da esportare.");
      return;
    }
    const effectiveEmail = user?.email || "docente_sandbox@scuola.it";
    try {
      const hydrated = await Promise.all(
        library.map(async (it) => ({
          ...it,
          examJson: await loadLibraryExamBody(effectiveEmail, it),
        }))
      );
      downloadTextFile("libreria-verifiche-backup.json", buildLibraryBackup(hydrated));
      setLibraryMsg(`💾 Backup di ${hydrated.length} verifiche esportato: importalo con "Ripristina" su un altro PC.`);
    } catch (e: any) {
      setLibraryMsg(`❌ Export non riuscito: ${e.message || "errore browser"}.`);
    }
  };

  const handleImportLibraryBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_LIBRARY_BACKUP_BYTES) {
      const maxMb = Math.round(MAX_LIBRARY_BACKUP_BYTES / (1024 * 1024));
      setLibraryMsg(`❌ File troppo grande (limite massimo ${maxMb} MB per il backup libreria).`);
      return;
    }
    const effectiveEmail = user?.email || "docente_sandbox@scuola.it";
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const raw = String(event.target?.result || "");
        const incoming = parseLibraryBackup(raw, effectiveEmail);
        let syncedCount = 0;
        for (const entry of incoming) {
          const res = await saveLibraryExam(entry);
          if (res.syncedToCloud) syncedCount++;
        }
        if (!mountedRef.current) return;
        setLibrary(readLocalLibraryExams(effectiveEmail));
        setLibraryMsg(
          `📥 Importate ${incoming.length} verifiche dal backup "${file.name}" (${syncedCount}/${incoming.length} sincronizzate nel Cloud).`
        );
      } catch (err: any) {
        if (!mountedRef.current) return;
        setLibraryMsg(`❌ Import non riuscito: ${err.message || "file non valido"}.`);
      }
    };
    reader.onerror = () => {
      if (mountedRef.current) setLibraryMsg("❌ Lettura del file non riuscita.");
    };
    reader.readAsText(file);
  };

  const handleGenerateVariant = async (item: ExamLibraryItem): Promise<void> => {
    if (generatingVariantId) return;
    setGeneratingVariantId(item.id);
    setLibraryMsg(null);
    const effectiveEmail = user?.email || "docente_sandbox@scuola.it";
    try {
      const fullJson = await loadLibraryExamBody(effectiveEmail, item);
      const resp = await fetchWithAuthRetry(
        "/api/generate-variant",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ examJson: fullJson, title: item.title }),
        },
        getAuthHeaders,
        75_000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || data?.error || !data?.formattedJson) {
        throw new Error(data?.details || data?.error || "Errore nella generazione della variante Fila B.");
      }
      setLoadedLibraryItemId(null);
      setJsonText(data.formattedJson);
      if (data.title) setMateria(data.title);
      validateExamJSON(data.formattedJson);
      await handleSaveToLibrary("Variante Fila B", data.formattedJson, data.title, { asNew: true });
    } catch (err: any) {
      setLibraryMsg(`❌ Generazione Fila B non riuscita: ${err?.message || "riprova tra poco."}`);
    } finally {
      setGeneratingVariantId(null);
    }
  };

  // Upload file helper
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // Allow re-uploading the same file even if reading fails
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setValidationError("Il file selezionato supera il limite massimo di 5 MB per una singola verifica.");
      setValidationOk(false);
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      if (!mountedRef.current) return;
      const text = (event.target?.result as string) || "";
      setJsonText(text);
      setLoadedLibraryItemId(null); // Fresh upload: decouple from prior session item
      let extractedTitle = "";
      try {
        const parsed = tolerantJsonParse(text);
        if (parsed && typeof parsed === "object") {
          extractedTitle = String(parsed.title || parsed.titolo || file.name.replace(/\.[^/.]+$/, "")).trim();
          if (extractedTitle) {
            setMateria(extractedTitle);
          }
        }
      } catch {}
      const valid = validateExamJSON(text);
      if (!valid && canAutoCorrectStructure(text)) {
        // Automatically attempt repair on upload with clear notice!
        const repairResult = autoCorrectExamJSON(text, (extractedTitle || materia).trim());
        if (repairResult.success) {
          setJsonText(repairResult.correctedJson);
          setAutoCorrectionNotice(repairResult);
          validateExamJSON(repairResult.correctedJson);
          if (repairResult.title) {
            setMateria(repairResult.title);
          }
        }
      }
    };
    reader.onerror = () => {
      if (!mountedRef.current) return;
      setValidationError("Impossibile leggere il file selezionato. Verifica i permessi o riprova.");
      setValidationOk(false);
    };
    reader.readAsText(file);
  };

  // Activate exams PIN handler
  const handleActivateSession = async () => {
    setPinStatus("");
    const targetPin = pin.trim().toUpperCase();
    
    if (!targetPin) {
      setAppAlert({ msg: "⚠️ Digita un PIN identificativo per attivare la sessione." });
      return;
    }
    if (!expiryTime) {
      setAppAlert({ msg: "⚠️ Scegli un'ora di scadenza valida per la sessione." });
      return;
    }

    let examObj = validateExamJSON(jsonText);
    if (!examObj && canAutoCorrectStructure(jsonText)) {
      const repairResult = autoCorrectExamJSON(jsonText, materia.trim());
      if (repairResult.success) {
        setJsonText(repairResult.correctedJson);
        setAutoCorrectionNotice(repairResult);
        if (repairResult.missingAnswerKeysCount && repairResult.missingAnswerKeysCount > 0) {
          validateExamJSON(repairResult.correctedJson);
          setAppAlert({
            msg: `⚠️ Attivazione sospesa per verifica chiavi: ${repairResult.missingAnswerKeysCount} domanda/e erano prive di chiave corretta e sono state impostate temporaneamente su opzione A (indice 0). Controlla il JSON riparato nell'editor prima di attivare la sessione.`,
          });
          return;
        }
        examObj = validateExamJSON(repairResult.correctedJson);
      }
    }

    if (!examObj) {
      setAppAlert({ msg: "⚠️ Correggi la sintassi JSON o applica la correzione automatica della struttura prima dell'attivazione." });
      return;
    }

    normalizeExamStructure(examObj);
    
    if (materia.trim()) {
      examObj.title = materia.trim();
    }

    // Set precise expiry timestamp: Today + selected Hour/Minute
    const expiryDate = new Date();
    const nowMs = Date.now();
    if (expiryTime && expiryTime.includes(":")) {
      const [h, m] = expiryTime.split(":");
      const parsedH = parseInt(h, 10);
      const parsedM = parseInt(m, 10);
      if (!isNaN(parsedH) && !isNaN(parsedM)) {
        expiryDate.setHours(parsedH, parsedM, 0, 0);
        // Prevent activating an untouched "current time" default (which would either
        // expire immediately for students or wrap 24h into tomorrow by 1 second).
        if (!isExpiryCustom || (expiryDate.getTime() <= nowMs && nowMs - expiryDate.getTime() < 2 * 60 * 1000)) {
          setAppAlert({
            msg: "⚠️ L'ora di scadenza coincide con l'ora attuale. Scegli un orario di fine prova futuro oppure usa una scorciatoia (+30m, +1 Ora, +2 Ore) prima di attivare la sessione."
          });
          return;
        }
        // Smart adjustment: if the teacher explicitly picked an earlier hour today (e.g. tomorrow morning), schedule tomorrow
        if (expiryDate.getTime() < nowMs) {
          expiryDate.setDate(expiryDate.getDate() + 1);
        }
      } else {
        setAppAlert({ msg: "⚠️ Scegli un'ora di scadenza valida per la sessione." });
        return;
      }
    } else {
      setAppAlert({ msg: "⚠️ Scegli un'ora di scadenza valida per la sessione." });
      return;
    }

    let filaBExamObj: any = null;
    if (mixFilaAB) {
      filaBExamObj = validateExamJSON(filaBExamJson);
      if (!filaBExamObj && canAutoCorrectStructure(filaBExamJson)) {
        const repairedB = autoCorrectExamJSON(filaBExamJson, (filaBTitle || `${examObj.title || "Verifica"} (Fila B)`).trim());
        if (repairedB.success) {
          if (repairedB.missingAnswerKeysCount && repairedB.missingAnswerKeysCount > 0) {
            setFilaBExamJson(repairedB.correctedJson);
            setAppAlert({
              msg: `⚠️ Fila B: ${repairedB.missingAnswerKeysCount} domanda/e erano prive di chiave corretta (impostate temporaneamente su opzione A). Verifica le risposte corrette della Fila B prima di attivare la sessione.`,
            });
            return;
          }
          filaBExamObj = validateExamJSON(repairedB.correctedJson);
        }
      }
      if (!filaBExamObj) {
        setAppAlert({ msg: "⚠️ Hai attivato Fila A/B Mista: genera prima la Variante Fila B con IA o selezionala dalla libreria." });
        return;
      }
      normalizeExamStructure(filaBExamObj);
      if (!filaBExamObj.title) {
        filaBExamObj.title = filaBTitle || `${examObj.title || "Esame"} (Fila B)`;
      }
    }

    if (dbFirestore) {
      try {
        // Safe Protection: Check if this PIN is already active from a different teacher in Firestore and has not expired
        const docRef = doc(dbFirestore, "active_sessions", targetPin);
        const currentSessionSnap = await withPromiseTimeout(
          getDoc(docRef),
          10_000,
          "Timeout verifica disponibilità PIN."
        );
        if (currentSessionSnap.exists()) {
          const existingSession = currentSessionSnap.data();
          const hasNotExpired = existingSession.expiry ? (new Date(existingSession.expiry).getTime() > Date.now()) : true;
          const isSessionTrulyActive = existingSession.active && hasNotExpired;

          if (isSessionTrulyActive && existingSession.teacherEmail && !belongsToTeacherEmail(existingSession.teacherEmail, user?.email || "")) {
            setAppAlert({
              msg: `🚨 CONFLITTO DI PIN BLOCCATO!\n\nIl PIN "${targetPin}" è attualmente attivo ed è gestito da un altro docente (${existingSession.teacherEmail}).\n\nPer evitare collisioni d'esame in aula, la sovrascrittura automatica è stata inibita dal sistema. Scegli o digita un codice PIN diverso per attivare questa sessione.`
            });
            setPinStatus(`❌ Errore: Il PIN ${targetPin} è occupato da un altro docente. Prova con un altro PIN.`);
            return;
          }
        }

        // Strip solution keys on the server so students never receive correctIndex/answer in browser memory
        const createdAtIso = new Date().toISOString();
        const newSessionId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const prepBody = JSON.stringify({
          examData: examObj,
          ...(filaBExamObj ? { filaBExamData: filaBExamObj } : {}),
          reduceDistractors: besReduceDistractors,
          pin: targetPin,
          sessionId: newSessionId,
          deferSolutions: Boolean(deferSolutions),
          disableAiOpenGrading: Boolean(disableAiOpenGrading),
          zeroPiiMode: Boolean(zeroPiiMode),
        });
        let prepResp: Response | null = null;
        let lastPrepErr: any = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          if (attempt > 0) {
            await new Promise((r) => setTimeout(r, 1200));
          }
          try {
            const candidate = await fetchWithAuthRetry(
              "/api/session/prepare",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: prepBody,
              },
              getAuthHeaders,
              20_000
            );
            if (isTransientProxyStatus(candidate.status) && attempt === 0) {
              lastPrepErr = new Error(`Server temporaneamente occupato (HTTP ${candidate.status}).`);
              continue;
            }
            prepResp = candidate;
            break;
          } catch (netErr: any) {
            lastPrepErr = netErr;
            if (attempt === 1) throw netErr;
          }
        }
        if (!prepResp) {
          throw lastPrepErr || new Error("Impossibile proteggere le chiavi di risposta sul server.");
        }
        const prepData = await prepResp.json().catch(() => ({}));
        if (!prepResp.ok || !prepData?.sanitizedExam || !prepData?.encryptedAnswerKey) {
          throw new Error(prepData?.error || "Impossibile proteggere le chiavi di risposta sul server.");
        }
        if (mixFilaAB && (!prepData?.sanitizedFilaBExam || !prepData?.encryptedFilaBAnswerKey)) {
          throw new Error("Impossibile proteggere la variante Fila B sul server.");
        }
        const sanitizedExam = prepData.sanitizedExam;
        const encryptedAnswerKey = prepData.encryptedAnswerKey;

        const besOptionsPayload: BesOptions = {
          extraTimePercent: besExtraTimePercent,
          reduceDistractors: besReduceDistractors,
          autoOpenAccessibilityBar: besAutoOpenBar,
        };

        const parsedClasses = parseAllowedClassList(targetClass);
        const cleanTargetClass = parsedClasses.length === 1 ? parsedClasses[0] : (parsedClasses.length === 0 ? normalizeClassLabel(targetClass) : "");
        const effectiveAllowedClasses = parsedClasses.length > 0 ? parsedClasses : (cleanTargetClass ? [cleanTargetClass] : []);
        const effectiveRestrictClasses = !!(restrictToAllowedClasses && effectiveAllowedClasses.length > 0);

        // Purge leftovers from any previous run of this same PIN so two different
        // classes sharing a PIN code can never be mixed inside the live monitor.
        // Skip the Firestore subcollection scan when activating a brand-new PIN not present in activeSessions.
        const pinAlreadyExists = activeSessions.some((s) => (s.pin || "").trim().toUpperCase() === targetPin);
        await purgeLiveStudents(targetPin, { skipFirestorePurge: !pinAlreadyExists });

        // Store heavy exam body + encrypted keys in a dedicated sub-document read ONCE on student entry,
        // keeping active_sessions/{pin} tiny (~1 KB = 1 Read Unit) for live listeners and session lists.
        const payloadDocRef = doc(dbFirestore, "active_sessions", targetPin, "payload", "exam");
        const externalPayloadDoc = {
          pin: targetPin,
          sessionId: newSessionId,
          teacherEmail: user?.email || "docente_sandbox@scuola.it",
          data: sanitizedExam,
          encryptedAnswerKey,
          ...(mixFilaAB && prepData?.sanitizedFilaBExam
            ? {
                filaBData: prepData.sanitizedFilaBExam,
                encryptedFilaBAnswerKey: prepData.encryptedFilaBAnswerKey,
              }
            : {}),
          updatedAt: createdAtIso,
        };
        await setDoc(payloadDocRef, externalPayloadDoc);

        const firestoreMetadataPayload = {
          pin: targetPin,
          title: examObj.title || "Esame attivato",
          expiry: expiryDate.toISOString(),
          teacherEmail: user?.email || "docente_sandbox@scuola.it",
          teacherId: user?.uid || "mock_teacher",
          hasExternalPayload: true,
          randomizeQuestions,
          deferSolutions,
          solutionsReleased: !deferSolutions,
          autoReleaseSolutions: !!(deferSolutions && autoReleaseSolutions),
          enforceMinSubmitTime,
          besOptions: besOptionsPayload,
          allowQuestionReadAloud,
          allowRecoveryPlan,
          disableAiOpenGrading,
          zeroPiiMode,
          ...(cleanTargetClass ? { targetClass: cleanTargetClass } : {}),
          ...(effectiveAllowedClasses.length > 0 ? { allowedClasses: effectiveAllowedClasses } : {}),
          ...(effectiveRestrictClasses ? { restrictToAllowedClasses: true } : {}),
          mixFilaAB: !!(mixFilaAB && prepData?.sanitizedFilaBExam),
          ...(mixFilaAB && prepData?.sanitizedFilaBExam
            ? { filaBTitle: filaBExamObj.title || filaBTitle || `${examObj.title || "Esame"} (Fila B)` }
            : {}),
          severityPreset: "normale",
          active: true,
          maxExtendedExpiry: "",
          createdAt: createdAtIso,
          sessionId: newSessionId,
          backendUrl: "AI_STUDIO_GENAI_INTEGRATA"
        };

        await setDoc(docRef, firestoreMetadataPayload);

        // Update local activeSessions list directly instead of re-reading active_sessions from Firestore
        const createdSummary: LiveSessionSummary = {
          pin: targetPin,
          title: firestoreMetadataPayload.title,
          expiry: firestoreMetadataPayload.expiry,
          maxExtendedExpiry: null,
          createdAt: createdAtIso,
          sessionId: newSessionId,
          active: true,
          archived: false,
          archivedAt: null,
          teacherEmail: firestoreMetadataPayload.teacherEmail,
          deferSolutions,
          solutionsReleased: !deferSolutions,
          autoReleaseSolutions: !!(deferSolutions && autoReleaseSolutions),
          enforceMinSubmitTime,
          solutionsReleasedAt: null,
          besOptions: besOptionsPayload,
          mixFilaAB: firestoreMetadataPayload.mixFilaAB,
          filaBTitle: (firestoreMetadataPayload as any).filaBTitle,
          allowQuestionReadAloud,
          allowRecoveryPlan,
          disableAiOpenGrading,
          zeroPiiMode,
          targetClass: cleanTargetClass || undefined,
          allowedClasses: effectiveAllowedClasses.length > 0 ? effectiveAllowedClasses : undefined,
          restrictToAllowedClasses: effectiveRestrictClasses,
        };
        setActiveSessions((prev) => [createdSummary, ...prev.filter((s) => s.pin !== targetPin)]);
        lastSessionsLoadedAtRef.current = Date.now();

        setPinStatus(`✅ Sessione Live per il PIN ${targetPin} attivata (chiavi protette lato server)! Gli studenti bloccati possono essere sbloccati con 1 click dal Monitor d'Aula.`);
        setDashboardTab("live_monitor");
        setPin(targetPin);
        setMonitorPin(targetPin);
        
        const friendlyScadenza = expiryDate.toLocaleString("it-IT", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit"
        });
        setAppAlert({ msg: `Sessione attivata correttamente!\nPIN: ${targetPin}\nScadenza fissata alle: ${friendlyScadenza}` });

      } catch (err: any) {
        console.error("Firestore activation failed:", err);
        if (isFirestoreQuotaExceededError(err)) {
          setFirestoreQuotaBanner(
            (prev) =>
              prev ||
              "Quota giornaliera gratuita Firestore esaurita: l'attivazione di nuove sessioni Cloud tornerà disponibile dopo il reset giornaliero o l'upgrade del database."
          );
          const friendlyQuotaMsg =
            "Quota giornaliera gratuita del database Firestore esaurita: riprova dopo il reset giornaliero oppure attiva il piano Blaze dal banner in alto.";
          setPinStatus(`❌ ${friendlyQuotaMsg}`);
          setAppAlert({ msg: `❌ Impossibile attivare la sessione: ${friendlyQuotaMsg}` });
        } else {
          setPinStatus(`❌ Errore d'attivazione: ${err.message}`);
          setAppAlert({ msg: `❌ Errore durante l'attivazione della sessione: ${err.message}` });
        }
      }
    } else {
      setPinStatus("⚠️ Modalità Sandbox: Database scolastico non connesso. Usa i codici STORIA42 o SCIENZA101 nello Studente.");
    }
  };

  // AI Exam analysis & criteria reviews handlers
  const handleAIAnalyzeExam = async () => {
    if (!jsonText.trim()) return;
    setIsAnalyzing(true);
    setAiAnalysis(null);
    try {
      // Warmup GET request with strict 4s timeout so a stalled connection never blocks analysis
      try {
        await fetchWithTimeout("/api/evaluate/warmup", {}, 4_000);
      } catch (warmupErr) {
        console.warn("Warmup fallito (ignorato):", warmupErr);
      }

      const response = await fetchWithAuthRetry(
        "/api/analyze-exam",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            examJson: jsonText,
            customInstruction: aiCustomInstruction.trim() || undefined
          }),
        },
        getAuthHeaders,
        120_000
      );
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.details || errData.error || `Errore di rete (HTTP ${response.status})`);
      }
      const data = await response.json().catch(() => null);
      if (data?.status === "success" && data.review) {
        setAiAnalysis(data.review);
      } else {
        throw new Error("Formato di risposta IA non valido");
      }
    } catch (err: any) {
      console.error("Analysis error:", err);
      setAppAlert({ msg: `❌ Errore durante l'analisi dell'esame: ${err.message}` });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleApplyOptimizedCode = () => {
    if (aiAnalysis && aiAnalysis.optimizedJson) {
      try {
        // Save current as backup for undo
        setPreviousJsonBackup({
          json: jsonText,
          title: materia,
          reason: "Prima dell'ottimizzazione IA"
        });

        // Format it nicely
        const parsed = JSON.parse(aiAnalysis.optimizedJson);
        const formatted = JSON.stringify(parsed, null, 2);
        setJsonText(formatted);
        validateExamJSON(formatted);
        if (parsed.title && !materia.trim()) {
          setMateria(parsed.title);
        }

        const countAdded = (aiAnalysis.proposedAdditions || []).length;
        setLastExtensionResult({
          summary: countAdded > 0 
            ? `Applicate con successo ${countAdded} integrazioni e criteri ottimizzati dall'IA!`
            : "Configurazione dell'esame e criteri ottimizzati con successo!",
          addedItems: (aiAnalysis.proposedAdditions || []).map(p => ({
            type: p.type,
            title: p.title,
            previewText: p.preview || p.description
          }))
        });

        setAiAnalysis(null);
      } catch (err) {
        setPreviousJsonBackup({
          json: jsonText,
          title: materia,
          reason: "Prima dell'ottimizzazione IA"
        });
        setJsonText(aiAnalysis.optimizedJson);
        validateExamJSON(aiAnalysis.optimizedJson);
        setAiAnalysis(null);
      }
    }
  };

  // Extend / Add content to existing loaded exam with AI
  const handleExtendExam = async (customInstructionOverride?: string, additionType?: string) => {
    const promptToSend = (customInstructionOverride || extendPrompt).trim();
    if (!promptToSend) {
      setAppAlert({ msg: "⚠️ Scrivi cosa desideri aggiungere all'esame oppure seleziona uno dei suggerimenti rapidi." });
      return;
    }
    if (!jsonText.trim()) {
      setAppAlert({ msg: "⚠️ Carica o incolla prima la struttura JSON dell'esame." });
      return;
    }

    setIsExtending(true);
    try {
      setPreviousJsonBackup({
        json: jsonText,
        title: materia,
        reason: "Prima dell'aggiunta di contenuti con IA"
      });

      const res = await fetchWithAuthRetry(
        "/api/extend-exam-json",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            examJson: jsonText,
            instruction: promptToSend,
            additionType: additionType || "custom"
          })
        },
        getAuthHeaders,
        120_000
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.details || errData.error || `Errore durante l'integrazione (HTTP ${res.status})`);
      }

      const data = await res.json().catch(() => null);
      if (data?.status === "success" && data.extendedJson) {
        setJsonText(data.extendedJson);
        validateExamJSON(data.extendedJson);
        try {
          const parsed = JSON.parse(data.extendedJson);
          if (parsed.title && (!materia.trim() || materia === "Verifica senza titolo")) {
            setMateria(parsed.title);
          }
        } catch {}
        setLastExtensionResult({
          summary: data.summary || "Contenuti aggiunti con successo all'esame!",
          addedItems: data.addedItems || []
        });
        setExtendPrompt("");
        setShowExtendCard(true);
      } else {
        throw new Error("Risposta non valida dal server");
      }
    } catch (err: any) {
      console.error("Extend error:", err);
      setAppAlert({ msg: `❌ Errore durante l'aggiunta di contenuti: ${err.message}` });
    } finally {
      setIsExtending(false);
    }
  };

  // Undo / Revert back to previous JSON
  const handleUndoPreviousJson = () => {
    if (!previousJsonBackup) return;
    setJsonText(previousJsonBackup.json);
    if (previousJsonBackup.title) setMateria(previousJsonBackup.title);
    validateExamJSON(previousJsonBackup.json);
    setPreviousJsonBackup(null);
    setLastExtensionResult(null);
  };



  // Delete submission
  const handleDeleteSubmissionDirectly = async (id: string) => {
    if (dbFirestore) {
      try {
        await deleteDoc(doc(dbFirestore, "valutazioni", id));
        setSubmissions(prev => prev.filter(sub => sub.id !== id));
        if (selectedSub?.id === id) setSelectedSub(null);
        setConfirmDeleteId(null);
        showNotify("success", "✅ Valutazione eliminata con successo!", 4000);
      } catch (e: any) {
        console.error("Errore eliminazione:", e);
        setConfirmDeleteId(null);
        reportFirestoreError(e, OperationType.DELETE, `valutazioni/${id}`);
        if (isFirestoreQuotaExceededError(e)) {
          setFirestoreQuotaBanner(
            (prev) =>
              prev ||
              "Quota giornaliera gratuita Firestore esaurita: le operazioni Cloud sono sospese fino al reset automatico di domani."
          );
          showNotify("error", "❌ Quota giornaliera Firestore esaurita: riprova dopo il reset o esegui l'upgrade.", 6000);
        } else {
          showNotify("error", `❌ Errore d'eliminazione: ${e.message}. Verifica i permessi.`, 6000);
        }
      }
    } else {
      showNotify("error", "⚠️ Database scolastico non disponibile.", 4000);
    }
  };

  // Delete an entire exam group (all submissions belonging to this exam/session)
  const handleDeleteExamGroup = async (exam: ExamSummary) => {
    if (!dbFirestore) {
      showNotify("error", "⚠️ Database scolastico non disponibile.", 4000);
      return;
    }

    setIsDeletingExamGroup(exam.key);
    try {
      const idsToDelete = exam.submissions.map(s => s.id);
      
      // Batch delete in chunks of 400 (Firestore max limit per batch is 500)
      for (let i = 0; i < idsToDelete.length; i += 400) {
        const chunk = idsToDelete.slice(i, i + 400);
        const batch = writeBatch(dbFirestore);
        chunk.forEach(id => {
          batch.delete(doc(dbFirestore, "valutazioni", id));
        });
        await batch.commit();
      }

      const idSet = new Set(idsToDelete);
      setSubmissions(prev => prev.filter(sub => !idSet.has(sub.id)));
      if (selectedSub && idSet.has(selectedSub.id)) {
        setSelectedSub(null);
      }
      setConfirmDeleteExamKey(null);
      showNotify(
        "success",
        `✅ Gruppo prova "${exam.title}" eliminato con successo (${idsToDelete.length} ${idsToDelete.length === 1 ? "elaborato rimosso" : "elaborati rimossi"})!`,
        5000
      );
    } catch (e: any) {
      console.error("Errore durante l'eliminazione del gruppo prova:", e);
      setConfirmDeleteExamKey(null);
      reportFirestoreError(e, OperationType.DELETE, `valutazioni/${exam.key}`);
      if (isFirestoreQuotaExceededError(e)) {
        setFirestoreQuotaBanner(
          (prev) =>
            prev ||
            "Quota giornaliera gratuita Firestore esaurita: le operazioni Cloud sono sospese fino al reset automatico di domani."
        );
        showNotify("error", "❌ Quota giornaliera Firestore esaurita: riprova dopo il reset o esegui l'upgrade.", 6000);
      } else {
        showNotify(
          "error",
          `❌ Errore durante l'eliminazione della prova: ${e.message}. Verifica i permessi del database.`,
          6000
        );
      }
    } finally {
      setIsDeletingExamGroup(null);
    }
  };

  // Batch archive-and-purge handler invoked after ZIP safety export in TeacherArchiveModal
  const handlePurgeArchivedData = async (
    submissionIds: string[],
    sessionPins: string[],
    onProgress: (done: number, total: number) => void
  ): Promise<{ deletedSubmissions: number; deletedSessions: number }> => {
    if (!dbFirestore) {
      throw new Error("Database scolastico non disponibile.");
    }

    const totalOps = submissionIds.length + sessionPins.length;
    let completed = 0;
    let deletedSubmissions = 0;
    let deletedSessions = 0;

    try {
      const subChunks = chunkArray(submissionIds, 350);
      for (const chunk of subChunks) {
        const batch = writeBatch(dbFirestore);
        for (const id of chunk) {
          batch.delete(doc(dbFirestore, "valutazioni", id));
        }
        await batch.commit();
        deletedSubmissions += chunk.length;
        completed += chunk.length;
        onProgress(completed, totalOps);
      }

      if (deletedSubmissions > 0) {
        const idSet = new Set(submissionIds);
        setSubmissions((prev) => prev.filter((sub) => !idSet.has(sub.id)));
        if (selectedSub && idSet.has(selectedSub.id)) {
          setSelectedSub(null);
        }
      }

      for (const rawPin of sessionPins) {
        const cleanPin = String(rawPin || "").trim().toUpperCase();
        if (!cleanPin) continue;
        await deleteDoc(doc(dbFirestore, "active_sessions", cleanPin, "payload", "exam")).catch(() => {});
        await deleteDoc(doc(dbFirestore, "active_sessions", cleanPin));
        deletedSessions += 1;
        completed += 1;
        onProgress(completed, totalOps);
      }

      if (deletedSessions > 0) {
        const pinSet = new Set(sessionPins.map((p) => String(p || "").trim().toUpperCase()));
        setActiveSessions((prev) => prev.filter((s) => !pinSet.has(String(s.pin || "").trim().toUpperCase())));
      }

      showNotify(
        "success",
        `✅ Archivio completato: rimosse ${deletedSubmissions} consegne e ${deletedSessions} sessioni chiuse dal Cloud.`,
        5500
      );
      return { deletedSubmissions, deletedSessions };
    } catch (e: any) {
      reportFirestoreError(e, OperationType.DELETE, "valutazioni/archive_purge");
      if (isFirestoreQuotaExceededError(e)) {
        noteClientFirestoreQuotaExceeded();
        setFirestoreQuotaBanner(
          (prev) =>
            prev ||
            "Quota giornaliera gratuita Firestore esaurita: le operazioni Cloud sono sospese fino al reset automatico di domani."
        );
        throw new Error(
          "Quota giornaliera Firestore esaurita: il backup ZIP è comunque al sicuro sul dispositivo, riprova la pulizia dopo il reset."
        );
      }
      throw e;
    }
  };

  // Single source of truth: compare the stored grade with an independent
  // recomputation from exam + answers + evaluations. This removes the old
  // heuristics (which flagged a correct 5/10 pure-MC test as anomalous).
  const hasGradeDiscrepancy = (sub: SavedSubmission): boolean =>
    detectGradeDiscrepancy(sub);

  // Recalculates and repairs a single submission (shared by single click & bulk N.V. retry)
  const recalculateSingleSubmission = async (
    sub: SavedSubmission,
    options?: { silent?: boolean }
  ): Promise<{ grade: string }> => {
    if (!dbFirestore) {
      throw new Error("Database scolastico non disponibile.");
    }

    let effectiveDomandeObj = safeParseJson(sub.Domande_Esame);
    const ansObj = safeParseJson(sub.Risposte_Studente) || {};
    let evalObj = safeParseJson(sub.Full_Evaluation) || {};

    // Hydrate objective keys from server vault if deferred solutions were stripped before saving
    const initialMcList = collectExamMultipleChoice(effectiveDomandeObj);
    const initialFibList = collectWorkbookFillInTheBlank(effectiveDomandeObj);
    const hasMissingMcKey = initialMcList.some((q: any) => !evaluateMcSelection(q, 0).hasCorrectKey);
    const hasMissingFibKey = initialFibList.some((f: any) => !extractFibExpected(f));

    if ((hasMissingMcKey || hasMissingFibKey) && sub.Pin) {
      try {
        const unlockResp = await fetchWithAuthRetry(
          "/api/session/unlock-solutions",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              pin: sub.Pin,
              sessionId: sub.Session_Id || "",
              studentEmail: sub.Email || "",
              studentClass: resolveSubmissionClass(sub),
              assignedFila: sub.Assigned_Fila || "",
              mcOptionOrder: safeParseJson(sub.MC_Order) || undefined,
              examData: effectiveDomandeObj,
              answers: ansObj,
              tipo: sub.Tipo || "Quiz",
            }),
          },
          getAuthHeaders,
          15_000
        );
        if (unlockResp.ok) {
          const unlockData = await unlockResp.json();
          if (
            unlockData?.unlocked !== false &&
            unlockData?.keyRestored !== false &&
            unlockData?.resolvedDomande &&
            typeof unlockData.resolvedDomande === "object"
          ) {
            effectiveDomandeObj = unlockData.resolvedDomande;
          }
        }
      } catch {
        // Fall back to teacher library/sibling below
      }
    }

    const postVaultMcList = collectExamMultipleChoice(effectiveDomandeObj);
    const postVaultFibList = collectWorkbookFillInTheBlank(effectiveDomandeObj);
    if (
      postVaultMcList.some((q: any) => !evaluateMcSelection(q, 0).hasCorrectKey) ||
      postVaultFibList.some((f: any) => !extractFibExpected(f))
    ) {
      const siblingObjs = submissions
        .filter((s) => s.id !== sub.id)
        .map((s) => safeParseJson(s.Domande_Esame))
        .filter((o) => o && typeof o === "object");
      const libRes = restoreExamFromTeacherSources(effectiveDomandeObj, {
        titleHint: sub.Session_Titolo || effectiveDomandeObj?.title,
        libraryItems: library,
        fallbackExamObjects: siblingObjs,
        mcOptionOrder: safeParseJson(sub.MC_Order) || undefined,
      });
      if (libRes.restored) {
        effectiveDomandeObj = libRes.restoredExam;
      }
    }

    const verifiedMcList = collectExamMultipleChoice(effectiveDomandeObj);
    const verifiedFibList = collectWorkbookFillInTheBlank(effectiveDomandeObj);
    if (
      verifiedMcList.some((q: any) => !evaluateMcSelection(q, 0).hasCorrectKey) ||
      verifiedFibList.some((f: any) => !extractFibExpected(f))
    ) {
      throw new Error(
        "Chiavi di correzione oggettive mancanti o non decifrabili per questa consegna: ricalcolo annullato per evitare di azzerare i punteggi MC/FIB."
      );
    }

    let newGrade = sub.Voto_Suggerito;
    let newErrors = sub.Errori_Principali;
    let newFeedback = sub.Feedback_Generale;
    let updatedPunteggioMC = sub.Punteggio_MC;
    let updatedPunteggioFIB = sub.Punteggio_FIB;

    if (sub.Tipo === "Quiz") {
      const mcList = collectExamMultipleChoice(effectiveDomandeObj);
      const oeList = collectQuizOpenEnded(effectiveDomandeObj);

      let correctCount = 0;
      const wrongQuestions: Array<{ number: number; question: string; studentChoice: string; correctChoice: string }> = [];

      mcList.forEach((q: any, idx: number) => {
        const sel = evaluateMcSelection(q, ansObj.mc?.[q.id]);
        if (sel.hasCorrectKey && sel.isCorrect) {
          correctCount++;
        } else {
          wrongQuestions.push({
            number: idx + 1,
            question: q.question,
            studentChoice: sel.hasSelection && sel.selectedText ? sel.selectedText : "Nessuna opzione selezionata",
            correctChoice: sel.correctText || ""
          });
        }
      });

      const hasMcAnswers = Object.keys(ansObj.mc || {}).length > 0;
      if (!hasMcAnswers && correctCount === 0 && sub.Punteggio_MC && sub.Punteggio_MC > 0) {
        correctCount = sub.Punteggio_MC;
      }
      updatedPunteggioMC = correctCount;

      const isDeferredLocked = Boolean(sub.Soluzioni_Differite);
      const deferredNotice = "Soluzioni e dettagli degli errori nascosti fino al rilascio da parte del docente.";
      const clearPendingEvalFlags = (obj: any) => {
        obj.evaluationMode = "ai";
        delete obj.requiresManualReview;
        delete obj.manualReviewReason;
        delete obj.objectiveKeysMissing;
      };

      const mcs = mcWeightedScore(mcList, ansObj.mc || {});

      if (oeList.length === 0) {
        const breakdown = computeGradeBreakdown({
          tipo: "Quiz",
          examData: effectiveDomandeObj,
          answers: hasMcAnswers ? ansObj : undefined,
          punteggioMC: correctCount
        });
        newGrade = breakdown.finalGradeFormatted;
        clearPendingEvalFlags(evalObj);
        evalObj.openEndedDetails = [];
        evalObj.suggestedGrade = newGrade;
        evalObj.openEndedEvaluation = `Valutazione corretta della prova a scelta multipla: l'alunno ha conseguito il risultato di ${correctCount} risposte esatte su ${mcList.length} (voto matematico: ${newGrade}). L'autovalutazione indicata dallo studente (${formatSelfAssessmentDisplay(sub.Autovalutazione, { emptyLabel: "non espressa" }).text}) è stata considerata nell'analisi complessiva.`;
        newFeedback = evalObj.openEndedEvaluation;

        if (isDeferredLocked) {
          evalObj.deferredSolutionsLocked = true;
          delete evalObj.gradeBreakdown;
          evalObj.mainErrors = deferredNotice;
          newErrors = deferredNotice;
        } else {
          evalObj.gradeBreakdown = breakdown;
          if (wrongQuestions.length > 0) {
            evalObj.mainErrors = `Errori riscontrati nella prova a scelta multipla (${wrongQuestions.length} su ${mcList.length}): ${wrongQuestions.map(w => `Domanda ${w.number}: "${w.question}"`).join(", ")}.`;
            newErrors = evalObj.mainErrors;
          } else {
            evalObj.mainErrors = `Nessun errore: tutte le ${mcList.length} domande a risposta multipla sono esatte.`;
            newErrors = evalObj.mainErrors;
          }
        }
      } else {
        const sanitizedAnswers = { ...(ansObj || {}), oe: { ...(ansObj?.oe || {}) } };
        oeList.forEach((q: any) => {
          const text = String(ansObj.oe?.[q?.id] ?? ansObj.openEnded?.[q?.id] ?? ansObj.wbRq?.[q?.id] ?? "");
          if (detectGibberish(text)) sanitizedAnswers.oe[q.id] = "[VUOTO]";
          else if (!sanitizedAnswers.oe[q.id] && text) {
            sanitizedAnswers.oe[q.id] = text;
          }
        });

        const studentPseudoId =
          extractZeroPiiCodeFromEntity(sub) ||
          deriveStudentPseudonym(
            sub.Email || sub.id || sub.Nome || "anonimo",
            sub.Session_Id || sub.Pin || ""
          );
        const { scrubbedAnswers: aiSafeQuizAnswers } = scrubAnswersForAi(sanitizedAnswers, {
          fullName: sub.Nome,
          email: sub.Email,
        });

        const evaluation = await requestAiReevaluation({
          tipo: "Quiz",
          forceReevaluation: true,
          deferSolutions: isDeferredLocked,
          prompt:
            "Ricalcola la valutazione delle domande aperte di questa prova. Valuta il contenuto reale di ogni risposta con la rubrica docimologica: assegna il voto che la risposta merita, senza voti fissi o di comodo. Solo le risposte vuote o non pertinenti valgono 0.",
          studentPseudoId,
          assignedFila: sub.Assigned_Fila || "",
          sessionPin: sub.Pin || "",
          sessionId: sub.Session_Id || "",
          studentClass: resolveSubmissionClass(sub),
          report: {
            domande: effectiveDomandeObj,
            risposte: aiSafeQuizAnswers,
            punteggioMC: correctCount,
            punteggioMCPesato: mcs.weightedCorrect,
            pesoMCTotale: mcs.weightedTotal,
            autovalutazione: sub.Autovalutazione || ""
          }
        }, (qInfo) => {
          if (!options?.silent && qInfo.status === "pending" && qInfo.position) {
            showNotify("success", `⏳ Ricalcolo in coda (posizione ${qInfo.position})...`, 3500);
          }
        }, reevalAbortRef.current?.signal);

        const audit = auditSubjectiveEvaluation({
          questions: oeList,
          details: evaluation?.openEndedDetails || [],
          getAnswer: (id) => String(sanitizedAnswers.oe?.[id] ?? ""),
          getDetailId: (d) => d?.questionId ?? d?.id,
        });
        if (!audit.complete) {
          throw new Error(
            `Correzione IA incompleta: ${audit.missing.length} domanda/e aperta/e non ha/hanno ricevuto un voto. ` +
            `La valutazione NON è stata salvata` +
            (evaluation?.manualReviewReason ? ` (${evaluation.manualReviewReason})` : "") +
            `. Riprova tra qualche minuto.`
          );
        }
        evaluation.openEndedDetails = audit.details;

        evalObj = { ...evalObj, ...evaluation };
        clearPendingEvalFlags(evalObj);
        evalObj.openEndedDetails = Array.isArray(evaluation.openEndedDetails) ? evaluation.openEndedDetails : [];
        const breakdown = computeGradeBreakdown({
          tipo: "Quiz",
          examData: effectiveDomandeObj,
          answers: sanitizedAnswers,
          evaluation: evalObj,
          punteggioMC: correctCount
        });
        newGrade = breakdown.finalGradeFormatted;
        evalObj.suggestedGrade = newGrade;
        if (isDeferredLocked) {
          evalObj.deferredSolutionsLocked = true;
          delete evalObj.gradeBreakdown;
          evalObj.mainErrors = deferredNotice;
          newErrors = deferredNotice;
        } else {
          evalObj.gradeBreakdown = breakdown;
          newErrors = evaluation.mainErrors || newErrors;
        }
        newFeedback = evaluation.openEndedEvaluation || evaluation.overallFeedback || newFeedback;
      }
    } else if (sub.Tipo === "Workbook") {
      const rqList = collectWorkbookReflections(effectiveDomandeObj);
      const fibList = collectWorkbookFillInTheBlank(effectiveDomandeObj);

      const fibAnswersMap = ansObj.wbFib || ansObj.fib || {};
      const hasFibAnswers = Object.keys(fibAnswersMap).length > 0;

      let correctFib = 0;
      fibList.forEach((fib: any) => {
        if (isFibAnswerCorrect(fibAnswersMap?.[fib.id], extractFibExpected(fib), fib.sentence)) correctFib++;
      });

      if (!hasFibAnswers && correctFib === 0 && sub.Punteggio_FIB && sub.Punteggio_FIB > 0) {
        correctFib = sub.Punteggio_FIB;
      }
      updatedPunteggioFIB = correctFib;

      const fibs = fibWeightedScore(fibList, fibAnswersMap, isFibAnswerCorrect);

      const wbMcList = collectExamMultipleChoice(effectiveDomandeObj);
      const hasWbMcAnswers = Object.keys(ansObj.mc || {}).length > 0;
      let correctMc = 0;
      if (wbMcList.length > 0) {
        wbMcList.forEach((q: any) => {
          const sel = evaluateMcSelection(q, ansObj.mc?.[q.id]);
          if (sel.hasCorrectKey && sel.isCorrect) {
            correctMc++;
          }
        });
        if (!hasWbMcAnswers && correctMc === 0 && sub.Punteggio_MC && sub.Punteggio_MC > 0) {
          correctMc = sub.Punteggio_MC;
        }
        updatedPunteggioMC = correctMc;
      }
      const wbMcs = mcWeightedScore(wbMcList, ansObj.mc || {});

      const breakdownAnswers: any = {};
      if (hasFibAnswers) breakdownAnswers.wbFib = fibAnswersMap;
      if (hasWbMcAnswers) breakdownAnswers.mc = ansObj.mc;

      const isDeferredLocked = Boolean(sub.Soluzioni_Differite);
      const clearPendingEvalFlags = (obj: any) => {
        obj.evaluationMode = "ai";
        delete obj.requiresManualReview;
        delete obj.manualReviewReason;
        delete obj.objectiveKeysMissing;
      };

      if (rqList.length === 0) {
        const breakdown = computeGradeBreakdown({
          tipo: "Workbook",
          examData: effectiveDomandeObj,
          answers: breakdownAnswers,
          punteggioFIB: correctFib,
          punteggioMC: correctMc
        });
        newGrade = breakdown.finalGradeFormatted;
        clearPendingEvalFlags(evalObj);
        evalObj.reflectionDetails = [];
        evalObj.fibScore = correctFib;
        evalObj.fibTotal = fibList.length;
        evalObj.totalFIB = fibList.length;
        evalObj.suggestedGrade = newGrade;
        if (isDeferredLocked) {
          evalObj.deferredSolutionsLocked = true;
          delete evalObj.gradeBreakdown;
          newErrors = "";
        } else {
          evalObj.gradeBreakdown = breakdown;
        }
        evalObj.overallFeedback = wbMcList.length > 0
          ? `Valutazione completata del quaderno di lavoro: l'alunno ha conseguito ${correctFib}/${fibList.length} termini FIB e ${correctMc}/${wbMcList.length} risposte a scelta multipla (voto matematico: ${newGrade}).`
          : `Valutazione completata del quaderno di lavoro (completamento del testo): l'alunno ha inserito correttamente ${correctFib} risposte su ${fibList.length} termini da individuare (voto matematico: ${newGrade}).`;
        newFeedback = evalObj.overallFeedback;
      } else {
        const sanitizedAnswers = { ...(ansObj || {}), wbRq: { ...(ansObj?.wbRq || {}) } };
        rqList.forEach((r: any) => {
          const text = String(ansObj.wbRq?.[r?.id] ?? ansObj.oe?.[r?.id] ?? "");
          if (detectGibberish(text)) sanitizedAnswers.wbRq[r.id] = "[VUOTO]";
          else if (!sanitizedAnswers.wbRq[r.id] && ansObj.oe?.[r?.id]) {
            sanitizedAnswers.wbRq[r.id] = String(ansObj.oe[r.id]);
          }
        });

        const studentPseudoId =
          extractZeroPiiCodeFromEntity(sub) ||
          deriveStudentPseudonym(
            sub.Email || sub.id || sub.Nome || "anonimo",
            sub.Session_Id || sub.Pin || ""
          );
        const { scrubbedAnswers: aiSafeWbAnswers } = scrubAnswersForAi(sanitizedAnswers, {
          fullName: sub.Nome,
          email: sub.Email,
        });

        const evaluation = await requestAiReevaluation({
          tipo: "Workbook",
          forceReevaluation: true,
          deferSolutions: isDeferredLocked,
          prompt:
            "Ricalcola la valutazione delle riflessioni critiche di questo quaderno. Valuta il contenuto reale di ogni riflessione con la rubrica docimologica: assegna il voto che la risposta merita, senza voti fissi o di comodo. Solo le riflessioni vuote o non pertinenti valgono 0.",
          studentPseudoId,
          assignedFila: sub.Assigned_Fila || "",
          sessionPin: sub.Pin || "",
          sessionId: sub.Session_Id || "",
          studentClass: resolveSubmissionClass(sub),
          report: {
            domande: effectiveDomandeObj,
            risposte: aiSafeWbAnswers,
            punteggioMC: correctMc,
            punteggioMCPesato: wbMcs.weightedCorrect,
            pesoMCTotale: wbMcs.weightedTotal,
            punteggioFIB: correctFib,
            totaleFIB: fibList.length,
            punteggioFIBPesato: fibs.weightedCorrect,
            pesoFIBTotale: fibs.weightedTotal,
            autovalutazione: sub.Autovalutazione || ""
          }
        }, (qInfo) => {
          if (!options?.silent && qInfo.status === "pending" && qInfo.position) {
            showNotify("success", `⏳ Ricalcolo in coda (posizione ${qInfo.position})...`, 3500);
          }
        }, reevalAbortRef.current?.signal);

        const audit = auditSubjectiveEvaluation({
          questions: rqList,
          details: evaluation?.reflectionDetails || [],
          getAnswer: (id) => String(sanitizedAnswers.wbRq?.[id] ?? sanitizedAnswers.oe?.[id] ?? ""),
          getDetailId: (d) => d?.id ?? d?.questionId,
        });
        if (!audit.complete) {
          throw new Error(
            `Correzione IA incompleta: ${audit.missing.length} riflessione/i critica/he non ha/hanno ricevuto un voto. ` +
            `La valutazione NON è stata salvata` +
            (evaluation?.manualReviewReason ? ` (${evaluation.manualReviewReason})` : "") +
            `. Riprova tra qualche minuto.`
          );
        }
        evaluation.reflectionDetails = audit.details;

        evalObj = { ...evalObj, ...evaluation };
        clearPendingEvalFlags(evalObj);
        evalObj.reflectionDetails = Array.isArray(evaluation.reflectionDetails) ? evaluation.reflectionDetails : [];
        evalObj.fibScore = correctFib;
        evalObj.fibTotal = fibList.length;
        evalObj.totalFIB = fibList.length;
        const breakdown = computeGradeBreakdown({
          tipo: "Workbook",
          examData: effectiveDomandeObj,
          answers: breakdownAnswers,
          evaluation: evalObj,
          punteggioFIB: correctFib,
          punteggioMC: correctMc
        });
        newGrade = breakdown.finalGradeFormatted;
        evalObj.suggestedGrade = newGrade;
        if (isDeferredLocked) {
          evalObj.deferredSolutionsLocked = true;
          delete evalObj.gradeBreakdown;
          newErrors = "";
        } else {
          evalObj.gradeBreakdown = breakdown;
          if (!newErrors) {
            newErrors = (evaluation.reflectionDetails || []).some((d: any) => Number(d.score) === 0)
              ? "Alcune riflessioni risultano senza risposta o non pertinenti."
              : "Nessun errore grave rilevato nelle riflessioni critiche.";
          }
        }
        newFeedback = evaluation.overallFeedback || newFeedback;
      }
    }

    const clampStr = (v: any, max: number) => {
      const s = typeof v === "string" ? v : "";
      return s.length > max ? s.slice(0, max) : s;
    };
    const updatePayload: any = {
      Voto_Suggerito: clampStr(String(newGrade ?? sub.Voto_Suggerito ?? "N.V."), 40),
      Full_Evaluation: serializeBoundedJson(evalObj, 295_000, {
        suggestedGrade: clampStr(String(newGrade ?? sub.Voto_Suggerito ?? "N.V."), 40),
      }),
      Errori_Principali: clampStr(typeof newErrors === "string" ? newErrors : "", 95_000),
      Feedback_Generale: clampStr(typeof newFeedback === "string" ? newFeedback : "", 95_000)
    };
    if (updatedPunteggioMC !== undefined) {
      updatePayload.Punteggio_MC = updatedPunteggioMC;
    }
    if (updatedPunteggioFIB !== undefined) {
      updatePayload.Punteggio_FIB = updatedPunteggioFIB;
    }

    await persistSubmissionPatch(
      sub.id,
      updatePayload,
      "Timeout durante il salvataggio del voto ricalcolato."
    );

    const updatedSub = { ...sub, ...updatePayload };
    setSubmissions(prev => prev.map(item => item.id === sub.id ? updatedSub : item));
    setSelectedSub(prev => (prev?.id === sub.id ? updatedSub : prev));
    return { grade: String(updatePayload.Voto_Suggerito || "N.V.") };
  };
  recalculateSingleSubmissionRef.current = recalculateSingleSubmission;

  // Recalculates and repairs a single submission triggered from UI
  const handleRecalculateGrade = async (sub: SavedSubmission) => {
    if (recalculatingId || bulkRecalculatingProgress) return;

    setRecalculatingId(sub.id);
    try {
      const { grade } = await recalculateSingleSubmission(sub);
      showNotify(
        "success",
        `✅ Voto e valutazione aggiornati con successo nel database scolastico! Nuovo voto: ${grade}`,
        5000
      );
    } catch (err: any) {
      console.error("Errore ricalcolo valutazione:", err);
      setAppAlert({ msg: `Errore durante il ricalcolo: ${err.message}` });
    } finally {
      setRecalculatingId(null);
    }
  };

  // Sequentially re-evaluates all AI-eligible pending (N.V.) submissions in current view
  // (explicitly skipping "Valutazione senza IA" papers awaiting manual teacher grading)
  const handleBulkRecalculatePending = async (targetSubs: SavedSubmission[]) => {
    if (bulkRecalculatingRef.current || bulkRecalculatingProgress || autoNvRecoveringRef.current) return;
    const { aiRecoverable: pendingList } = partitionPendingNvSubmissions(targetSubs, activeSessions);
    if (pendingList.length === 0) return;

    bulkRecalculatingRef.current = true;
    setBulkRecalculatingProgress({ current: 0, total: pendingList.length, mode: "manual" });
    let completedCount = 0;
    let failedCount = 0;
    let firstError = "";
    try {
      for (let i = 0; i < pendingList.length; i++) {
        if (!isMountedRef.current) break;
        const sub = pendingList[i];
        setBulkRecalculatingProgress({ current: i + 1, total: pendingList.length, mode: "manual" });
        setRecalculatingId(sub.id);
        try {
          const res = await recalculateSingleSubmission(sub, { silent: true });
          const resultGrade = String(res?.grade || "").trim().toUpperCase();
          if (!resultGrade || resultGrade.includes("N.V.")) {
            failedCount++;
            if (!firstError) {
              const label = blindGradingMode
                ? `Studente ${getSubmissionBlindCode(sub)}`
                : sub.Nome || sub.Email || sub.id;
              firstError = `La consegna di ${label}${sub.Pin ? ` (PIN ${sub.Pin})` : ""} resta N.V. e richiede una verifica manuale.`;
            }
          } else {
            completedCount++;
          }
        } catch (err: any) {
          console.warn("Ricalcolo batch N.V. fallito per", sub.id, err);
          if (!firstError && err?.message) firstError = String(err.message);
          failedCount++;
        }
      }
      if (isMountedRef.current) {
        if (completedCount > 0 && failedCount === 0) {
          showNotify("success", `✅ Ricalcolate e sbloccate tutte le ${completedCount} consegne sospese (N.V.).`, 5000);
        } else if (completedCount > 0) {
          showNotify(
            "success",
            `⚠️ Ricalcolate ${completedCount}/${pendingList.length} consegne N.V. (${failedCount} non riuscite${firstError ? `: ${firstError}` : ""}).`,
            7000
          );
        } else {
          setAppAlert({
            msg: `❌ Nessuna delle consegne N.V. è riuscita a completare il ricalcolo.${firstError ? `\n\nMotivo: ${firstError}` : " Riprova tra qualche minuto."}`,
          });
        }
      }
    } finally {
      bulkRecalculatingRef.current = false;
      if (isMountedRef.current) {
        setRecalculatingId(null);
        setBulkRecalculatingProgress(null);
        const nextQueued = pendingAutoFinalizeQueueRef.current.shift();
        if (nextQueued) {
          window.setTimeout(() => {
            if (isMountedRef.current) {
              void handleFinalizeExpiredSessionGradesRef.current?.(nextQueued.pin, {
                autoTriggered: true,
                isFollowUpSweep: nextQueued.isFollowUpSweep,
              });
            }
          }, 350);
        }
      }
    }
  };

  // Automatically resolves pending N.V. submissions and grades expired unsubmitted live_students
  // (e.g. disconnected, locked-out, or closed-tab students) without touching BES/extended active students.
  const handleFinalizeExpiredSessionGrades = async (
    targetPin: string,
    options?: { autoTriggered?: boolean; isFollowUpSweep?: boolean }
  ): Promise<{ deferredCount: number; autoGradedCount: number; resolvedNvCount: number; savedNvCount: number; failedCount: number } | void> => {
    const cleanPin = String(targetPin || "").trim().toUpperCase();
    if (!cleanPin || !dbFirestore) return;
    if (finalizingExpiredPinRef.current || bulkRecalculatingRef.current || autoNvRecoveringRef.current) {
      if (options?.autoTriggered && finalizingExpiredPinRef.current !== cleanPin) {
        const alreadyQueued = pendingAutoFinalizeQueueRef.current.some((q) => q.pin === cleanPin);
        if (!alreadyQueued) {
          pendingAutoFinalizeQueueRef.current.push({
            pin: cleanPin,
            isFollowUpSweep: Boolean(options?.isFollowUpSweep),
          });
        }
      }
      return;
    }

    finalizingExpiredPinRef.current = cleanPin;
    setFinalizingExpiredPin(cleanPin);
    setFinalizingExpiredProgress({ current: 0, total: 1, label: "Verifica aula" });

    try {
      const sessionSnap = await withPromiseTimeout(
        getDoc(doc(dbFirestore, "active_sessions", cleanPin)),
        10_000,
        "Timeout lettura sessione da finalizzare."
      );
      if (!sessionSnap.exists()) {
        if (!options?.autoTriggered) {
          showNotify("error", `Sessione PIN ${cleanPin} non trovata nel database.`, 4500);
        }
        return;
      }
      const sessionData: any = sessionSnap.data() || {};
      const sessionId = String(sessionData.sessionId || "").trim();
      const sessionTitle = String(sessionData.title || "Verifica").trim().slice(0, 300);
      const sessionTargetClass = String(sessionData.targetClass || "").trim();
      const sessionExpiry = typeof sessionData.expiry === "string" ? sessionData.expiry : null;
      const teacherEmailOwner = String(sessionData.teacherEmail || user?.email || "").trim().slice(0, 200);
      const isDeferredLockedForClass = (studentClass?: string): boolean =>
        !isDeferredUnlockedForStudent({
          deferSolutions: Boolean(sessionData.deferSolutions),
          solutionsReleased: Boolean(sessionData.solutionsReleased),
          releasedClasses: Array.isArray(sessionData.releasedClasses) ? sessionData.releasedClasses : undefined,
          studentClass,
          autoReleaseSolutions: Boolean(sessionData.autoReleaseSolutions),
          expiry: sessionExpiry,
          createdAt: typeof sessionData.createdAt === "string" ? sessionData.createdAt : null,
          maxExtendedExpiry: typeof sessionData.maxExtendedExpiry === "string" ? sessionData.maxExtendedExpiry : null,
          besExtraTimePercent:
            sessionData?.besOptions?.extraTimePercent === 50
              ? 50
              : sessionData?.besOptions?.extraTimePercent === 25
              ? 25
              : 0,
        });
      const allowRecoveryPlan = Boolean(sessionData.allowRecoveryPlan);
      const randomizeQuestionsFlag = Boolean(sessionData.randomizeQuestions);

      const loadFreshPinSubmissions = async (): Promise<SavedSubmission[]> => {
        const byId = new Map<string, SavedSubmission>();
        for (const s of submissions) {
          if (String(s.Pin || "").trim().toUpperCase() === cleanPin) {
            byId.set(s.id, s);
          }
        }
        let queriedFirestore = false;
        let hitQuotaLimit = isClientFirestoreQuotaCoolingDown();
        if (!hitQuotaLimit) {
          try {
            const qPin = query(
              collection(dbFirestore, "valutazioni"),
              where("Pin", "==", cleanPin),
              limit(250)
            );
            const pinSnap = await withPromiseTimeout(getDocs(qPin), 12_000, "Timeout lettura consegne PIN.");
            pinSnap.forEach((d) => {
              byId.set(d.id, { id: d.id, ...(d.data() as any) } as SavedSubmission);
            });
            queriedFirestore = true;
          } catch (qErr) {
            if (isFirestoreQuotaExceededError(qErr)) {
              noteClientFirestoreQuotaExceeded();
              hitQuotaLimit = true;
            }
            console.warn("[FinalizeExpired] Impossibile interrogare valutazioni per PIN via SDK:", qErr);
          }
        }
        if (!queriedFirestore && !hitQuotaLimit) {
          try {
            const listResp = await fetchWithAuthRetry(
              `/api/submissions/list?pin=${encodeURIComponent(cleanPin)}`,
              { method: "GET" },
              getAuthHeaders,
              12_000
            );
            if (listResp.status === 429) {
              noteClientFirestoreQuotaExceeded();
            } else if (listResp.ok) {
              const listData = await listResp.json().catch(() => null);
              if (Array.isArray(listData?.submissions)) {
                for (const s of listData.submissions as SavedSubmission[]) {
                  if (s?.id && String(s.Pin || "").trim().toUpperCase() === cleanPin) {
                    byId.set(s.id, s);
                  }
                }
              }
            }
          } catch (relayListErr) {
            console.warn("[FinalizeExpired] Fallback /api/submissions/list non riuscito:", relayListErr);
          }
        }
        return Array.from(byId.values());
      };

      const loadFirestoreLiveStudents = async (): Promise<LiveStudentExpirySnapshot[]> => {
        if (isClientFirestoreQuotaCoolingDown()) return [];
        try {
          const liveSnap = await withPromiseTimeout(
            getDocs(
              query(
                collection(dbFirestore, "active_sessions", cleanPin, "live_students"),
                limit(150)
              )
            ),
            12_000,
            "Timeout lettura aula live Firestore."
          );
          const list: LiveStudentExpirySnapshot[] = [];
          liveSnap.forEach((d) => {
            const data = d.data() as any;
            const rawServerTs = data.lastHeartbeatServer;
            const lastHeartbeatServerMs =
              rawServerTs && typeof rawServerTs.toMillis === "function"
                ? rawServerTs.toMillis()
                : rawServerTs && typeof rawServerTs.seconds === "number"
                ? rawServerTs.seconds * 1000
                : undefined;
            list.push({
              id: d.id,
              studentName: data.studentName,
              studentEmail: data.studentEmail,
              studentClass: data.studentClass,
              status: data.status,
              assignedFila: data.assignedFila,
              besExpiryIso: data.besExpiryIso,
              extendedExpiryIso: data.extendedExpiryIso,
              draftAnswersJson: data.draftAnswersJson,
              draftUpdatedAt: typeof data.draftUpdatedAt === "string" ? data.draftUpdatedAt : undefined,
              tabSwitches: data.tabSwitches,
              pasteAttempts: data.pasteAttempts,
              locked: data.locked,
              lockReason: data.lockReason,
              lastHeartbeat: typeof data.lastHeartbeat === "string" ? data.lastHeartbeat : undefined,
              lastHeartbeatServerMs,
            });
          });
          return list;
        } catch (fsLiveErr) {
          if (isFirestoreQuotaExceededError(fsLiveErr)) {
            noteClientFirestoreQuotaExceeded();
          }
          console.warn("[FinalizeExpired] Lettura live_students Firestore non riuscita, uso relay server:", fsLiveErr);
          return [];
        }
      };

      const loadRelayLiveStudentsWithDrafts = async (): Promise<LiveStudentExpirySnapshot[]> => {
        try {
          const resp = await fetchWithAuthRetry(
            `/api/live/students/${encodeURIComponent(cleanPin)}?includeDrafts=1`,
            { method: "GET" },
            getAuthHeaders,
            10_000
          );
          if (!resp.ok) return [];
          const data = await resp.json().catch(() => null);
          const rawList = Array.isArray(data?.students) ? data.students : [];
          return rawList.map((row: any) => ({
            id: String(row.id || ""),
            studentName: row.studentName,
            studentEmail: row.studentEmail,
            studentClass: row.studentClass,
            status: row.status,
            assignedFila: row.assignedFila,
            besExpiryIso: row.besExpiryIso,
            extendedExpiryIso: row.extendedExpiryIso,
            draftAnswersJson: typeof row.draftAnswersJson === "string" ? row.draftAnswersJson : undefined,
            draftUpdatedAt: typeof row.draftUpdatedAt === "string" ? row.draftUpdatedAt : undefined,
            tabSwitches: row.tabSwitches,
            pasteAttempts: row.pasteAttempts,
            locked: row.locked,
            lockReason: row.lockReason,
            lastHeartbeat: typeof row.lastHeartbeat === "string" ? row.lastHeartbeat : undefined,
            lastHeartbeatServerMs:
              typeof row.lastHeartbeatServerMs === "number" && Number.isFinite(row.lastHeartbeatServerMs)
                ? row.lastHeartbeatServerMs
                : undefined,
          }));
        } catch (relayErr) {
          console.warn("[FinalizeExpired] Lettura relay live_students non riuscita:", relayErr);
          return [];
        }
      };

      const [fsLiveStudents, relayLiveStudents, initialPinSubs] = await Promise.all([
        loadFirestoreLiveStudents(),
        loadRelayLiveStudentsWithDrafts(),
        loadFreshPinSubmissions(),
      ]);

      const liveStudents = mergeLiveExpirySnapshots(fsLiveStudents, relayLiveStudents);

      const nowMs = Date.now();
      // On the initial automatic sweep right after expiry, give students who are actively in
      // self_evaluating a 90s grace window so the teacher doesn't fire duplicate Gemini calls.
      const deferActiveMs = options?.autoTriggered && !options?.isFollowUpSweep ? 90_000 : 0;

      const pendingNvSubs = selectPendingNvSubmissionsForSession(initialPinSubs, cleanPin, sessionId, {
        disableAiOpenGrading: Boolean(sessionData.disableAiOpenGrading),
      });
      const unsubmittedCandidates = selectUnsubmittedExpiredLiveStudents({
        liveStudents,
        existingSubmissions: initialPinSubs,
        sessionPin: cleanPin,
        sessionId,
        sessionExpiry,
        sessionTargetClass,
        nowMs,
        deferActiveSelfEvaluatingMs: deferActiveMs,
      });
      const deferredCount = deferActiveMs > 0
        ? countDeferredSelfEvaluatingLiveStudents({
            liveStudents,
            existingSubmissions: initialPinSubs,
            sessionPin: cleanPin,
            sessionId,
            sessionExpiry,
            nowMs,
            deferActiveSelfEvaluatingMs: deferActiveMs,
          })
        : 0;

      const totalWork = pendingNvSubs.length + unsubmittedCandidates.length;
      if (totalWork === 0) {
        if (!options?.autoTriggered) {
          showNotify("success", `✅ Tutti gli studenti del PIN ${cleanPin} hanno già un voto calcolato (nessun N.V. o consegna mancante).`, 4500);
        }
        return { deferredCount, autoGradedCount: 0, resolvedNvCount: 0, savedNvCount: 0, failedCount: 0 };
      }

      let processed = 0;
      let resolvedNvCount = 0;
      let autoGradedCount = 0;
      let savedNvCount = 0;
      let skippedDuplicateCount = 0;
      let failedCount = 0;

      // Pass 1: Resolve any pending N.V. submissions belonging to this session (with 1 automatic retry)
      for (const sub of pendingNvSubs) {
        processed++;
        setFinalizingExpiredProgress({ current: processed, total: totalWork, label: "Ricalcolo N.V." });
        let ok = false;
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const res = await recalculateSingleSubmission(sub, { silent: true });
            if (res.grade && res.grade.toUpperCase() !== "N.V.") {
              ok = true;
              break;
            }
          } catch (err) {
            if (attempt === 1) {
              await new Promise((r) => setTimeout(r, 3500));
            } else {
              console.warn("[FinalizeExpired] Ricalcolo N.V. fallito per", sub.id, err);
            }
          }
        }
        if (ok) resolvedNvCount++;
        else failedCount++;
      }

      // Pass 2: Auto-grade expired, unsubmitted live_students using their saved draftAnswersJson
      let effectiveSessionPayload: any = sessionData;
      if (
        unsubmittedCandidates.length > 0 &&
        (sessionData.hasExternalPayload === true || (!sessionData.data && !sessionData.filaBData))
      ) {
        try {
          const payloadSnap = await withPromiseTimeout(
            getDoc(doc(dbFirestore, "active_sessions", cleanPin, "payload", "exam")),
            10_000,
            "Timeout lettura traccia esterna della sessione."
          );
          if (payloadSnap.exists()) {
            const p = payloadSnap.data();
            effectiveSessionPayload = {
              ...sessionData,
              ...(p?.data !== undefined ? { data: p.data } : {}),
              ...(p?.filaBData !== undefined ? { filaBData: p.filaBData } : {}),
              ...(p?.encryptedAnswerKey ? { encryptedAnswerKey: p.encryptedAnswerKey } : {}),
              ...(p?.encryptedFilaBAnswerKey ? { encryptedFilaBAnswerKey: p.encryptedFilaBAnswerKey } : {}),
            };
          }
        } catch (payloadErr) {
          console.warn("[FinalizeExpired] Lettura payload esterno sessione non riuscita:", payloadErr);
        }
      }
      const parseSessionExamObj = (rawVal: any): any => {
        if (!rawVal) return null;
        if (typeof rawVal === "object") return rawVal;
        return safeParseJson(String(rawVal));
      };
      const baseExamObj = parseSessionExamObj(effectiveSessionPayload.data);
      const filaBExamObj = parseSessionExamObj(effectiveSessionPayload.filaBData);
      const baseEncKey = typeof effectiveSessionPayload.encryptedAnswerKey === "string" ? effectiveSessionPayload.encryptedAnswerKey : "";
      const filaBEncKey = typeof effectiveSessionPayload.encryptedFilaBAnswerKey === "string" ? effectiveSessionPayload.encryptedFilaBAnswerKey : "";

      const clampStr = (val: unknown, maxLen: number) => {
        const s = val === undefined || val === null ? "" : String(val);
        return s.length > maxLen ? s.slice(0, maxLen) : s;
      };
      const clampInt = (val: unknown, maxVal: number) =>
        Math.min(maxVal, Math.max(0, Math.round(Number(val) || 0)));

      for (const cand of unsubmittedCandidates) {
        processed++;
        setFinalizingExpiredProgress({ current: processed, total: totalWork, label: "Calcolo voti" });

        const isCandZeroPii = Boolean(sessionData.zeroPiiMode) || isZeroPiiSyntheticEmail(cand.studentEmail);
        const candZeroPiiCode = isCandZeroPii
          ? extractZeroPiiCodeFromEntity({
              Zero_PII: true,
              Email: cand.studentEmail,
              Nome: cand.studentName,
            })
          : null;
        const studentPseudoId =
          candZeroPiiCode || deriveStudentPseudonym(cand.studentEmail, sessionId || cleanPin);
        const deterministicDocId = buildDeterministicSubmissionDocId(sessionId, studentPseudoId);
        const deterministicRef = doc(dbFirestore, "valutazioni", deterministicDocId);

        // O(1) point-read on the shared deterministic doc ID before invoking AI
        const preEvalDocSnap = await withPromiseTimeout(
          getDoc(deterministicRef),
          8_000,
          "Timeout verifica consegna esistente."
        ).catch(() => null);
        if (preEvalDocSnap?.exists()) {
          skippedDuplicateCount++;
          continue;
        }

        const useFilaB = cand.assignedFila === "B" && Boolean(filaBExamObj);
        const rawExamObjForStudent = useFilaB ? filaBExamObj : baseExamObj;
        const encKeyForStudent = useFilaB && filaBEncKey ? filaBEncKey : baseEncKey;
        if (!rawExamObjForStudent || typeof rawExamObjForStudent !== "object") {
          failedCount++;
          continue;
        }

        // Align MC options array to the exact deterministic per-student shuffle order
        // so both scoring and saved Domande_Esame / MC_Order match what the student saw.
        const studentMcOrder = randomizeQuestionsFlag
          ? reconstructExamMcOrder(rawExamObjForStudent, cand.studentEmail, cleanPin, sessionId)
          : undefined;
        const examObjForStudent =
          studentMcOrder && Object.keys(studentMcOrder).length > 0
            ? applyMcOptionOrderToExam(rawExamObjForStudent, studentMcOrder)
            : rawExamObjForStudent;

        const isWb = isWorkbookExamData(examObjForStudent);
        const tipoLabel: "Quiz" | "Workbook" = isWb ? "Workbook" : "Quiz";

        const sanitizedAnswers = {
          mc: { ...(cand.answers.mc || {}) },
          oe: { ...(cand.answers.oe || {}) },
          wbFib: { ...(cand.answers.wbFib || {}) },
          wbRq: { ...(cand.answers.wbRq || {}) },
        };
        if (tipoLabel === "Quiz") {
          collectQuizOpenEnded(examObjForStudent).forEach((q: any) => {
            const text = String(sanitizedAnswers.oe[q.id] || "");
            if (detectGibberish(text)) sanitizedAnswers.oe[q.id] = "[VUOTO]";
          });
        } else {
          collectWorkbookReflections(examObjForStudent).forEach((rq: any) => {
            const text = String(sanitizedAnswers.wbRq[rq.id] || "");
            if (detectGibberish(text)) sanitizedAnswers.wbRq[rq.id] = "[VUOTO]";
          });
        }

        const piiScrub = scrubAnswersForAi(sanitizedAnswers, {
          fullName: cand.studentName,
          email: cand.studentEmail,
        });

        const candDeferLocked = isDeferredLockedForClass(cand.studentClass);
        const evalReqBody = {
          tipo: tipoLabel,
          forceReevaluation: true,
          deferSolutions: candDeferLocked,
          disableAiOpenGrading: Boolean(sessionData.disableAiOpenGrading),
          randomizeQuestions: randomizeQuestionsFlag,
          ...(studentMcOrder && Object.keys(studentMcOrder).length > 0
            ? { mcOptionOrder: studentMcOrder }
            : {}),
          studentPseudoId,
          studentEmail: cand.studentEmail,
          studentName: candZeroPiiCode ? `Studente ${candZeroPiiCode}` : cand.studentName,
          assignedFila: cand.assignedFila || "",
          sessionPin: cleanPin,
          sessionId,
          studentClass: cand.studentClass,
          encryptedAnswerKey: encKeyForStudent,
          prompt:
            "Chiusura automatica a scadenza tempo: valuta oggettivamente le risposte presenti nella bozza con la rubrica docimologica. Le domande rimaste senza risposta valgono 0.",
          report: {
            domande: examObjForStudent,
            risposte: piiScrub.scrubbedAnswers,
            autovalutazione: "Non espressa (chiusura automatica a fine tempo)",
          },
        };

        let rawEval: any = null;
        const maxAutoAttempts = sessionData.disableAiOpenGrading ? 1 : 3;
        for (let attempt = 1; attempt <= maxAutoAttempts; attempt++) {
          try {
            const candidateEval = await requestAiReevaluation(evalReqBody, undefined, reevalAbortRef.current?.signal);
            rawEval = candidateEval;
            if (
              !isEvaluationPending(candidateEval) ||
              candidateEval?.aiOpenGradingDisabled ||
              candidateEval?.objectiveKeysMissing
            ) {
              break;
            }
            if (attempt < maxAutoAttempts) {
              await new Promise((r) => setTimeout(r, 3500 * attempt));
            }
          } catch (evalErr) {
            if (attempt < maxAutoAttempts) {
              await new Promise((r) => setTimeout(r, 3500 * attempt));
            } else {
              console.warn("[FinalizeExpired] Valutazione automatica fallita per", cand.studentEmail, evalErr);
            }
          }
        }

        if (!rawEval) {
          failedCount++;
          continue;
        }

        const resolvedDomande = rawEval.resolvedDomande || examObjForStudent;
        const calcMc = typeof rawEval.calculatedMCScore === "number" ? rawEval.calculatedMCScore : 0;
        const calcFib = typeof rawEval.calculatedFIBScore === "number" ? rawEval.calculatedFIBScore : 0;
        const {
          resolvedDomande: _omitDom,
          calculatedMCScore: _omitMc,
          calculatedFIBScore: _omitFib,
          totalFIB: rawTotalFib,
          ...cleanEvalObj
        } = rawEval;
        if (tipoLabel === "Workbook" && typeof rawTotalFib === "number" && cleanEvalObj.fibTotal === undefined) {
          cleanEvalObj.fibTotal = rawTotalFib;
        }

        // Re-check deterministic doc right before writing to guarantee zero duplicates
        const preSaveDocSnap = await withPromiseTimeout(
          getDoc(deterministicRef),
          8_000,
          "Timeout verifica duplicato prima del salvataggio."
        ).catch(() => null);
        if (preSaveDocSnap?.exists()) {
          skippedDuplicateCount++;
          continue;
        }

        const savedDomandeObj = candDeferLocked
          ? stripExamAnswers(resolvedDomande).sanitizedExam
          : resolvedDomande;

        const submissionDoc: Record<string, any> = {
          Timestamp: new Date().toISOString(),
          Docente_Email: teacherEmailOwner,
          Tipo: tipoLabel,
          Pin: cleanPin,
          Session_Id: clampStr(sessionId, 128),
          Session_Titolo: sessionTitle,
          Nome: clampStr(candZeroPiiCode ? `Studente ${candZeroPiiCode}` : cand.studentName, 200),
          Email: clampStr(cand.studentEmail, 200),
          Classe: clampStr(cand.studentClass.length >= 2 ? cand.studentClass : "NON SPEC.", 40),
          Pseudo_Id: clampStr(studentPseudoId, 64),
          PII_Oscurate_Count: clampInt(piiScrub.redactionsCount, 10000),
          Voto_Suggerito: clampStr(String(cleanEvalObj.suggestedGrade || "N.V."), 40),
          Autovalutazione: "Non espressa (chiusura automatica a fine tempo)",
          AntiCopia_TabSwitch: clampInt(cand.tabSwitches, 10000),
          AntiCopia_IncollaBloccato: clampInt(cand.pasteAttempts, 10000),
          AntiCopia_SchermoDiviso: 0,
          AntiCopia_InfractionsLog: clampStr(
            cand.locked && cand.lockReason
              ? JSON.stringify([{ type: "blocco_attivo_a_scadenza", timestamp: new Date().toISOString(), details: cand.lockReason }])
              : "[]",
            100_000
          ),
          Feedback_Generale: clampStr(
            cleanEvalObj.openEndedEvaluation || cleanEvalObj.overallFeedback || "",
            100_000
          ),
          Full_Evaluation: serializeBoundedJson(cleanEvalObj, 295_000, {
            suggestedGrade: String(cleanEvalObj.suggestedGrade || "N.V."),
          }),
          Risposte_Studente: serializeBoundedJson(cand.answers, 245_000, {}),
          Domande_Esame: serializeExamForSubmission(savedDomandeObj),
          Soluzioni_Differite: candDeferLocked,
          Piano_Recupero_Abilitato: allowRecoveryPlan,
          ...(sessionData.zeroPiiMode || isZeroPiiSyntheticEmail(cand.studentEmail) ? { Zero_PII: true } : {}),
        };
        if (studentMcOrder && Object.keys(studentMcOrder).length > 0) {
          submissionDoc.MC_Order = clampStr(JSON.stringify(studentMcOrder), 40_000);
        }
        if (tipoLabel === "Quiz") {
          submissionDoc.Punteggio_MC = clampInt(calcMc, 1000);
          submissionDoc.Errori_Principali = clampStr(cleanEvalObj.mainErrors || "", 100_000);
        } else {
          submissionDoc.Punteggio_FIB = clampInt(calcFib, 1000);
          if (collectExamMultipleChoice(examObjForStudent).length > 0) {
            submissionDoc.Punteggio_MC = clampInt(calcMc, 1000);
          }
        }
        if (cand.assignedFila === "A" || cand.assignedFila === "B") {
          submissionDoc.Assigned_Fila = cand.assignedFila;
        }

        try {
          let savedOk = false;
          try {
            if (sessionId) {
              await withPromiseTimeout(
                setDoc(deterministicRef, submissionDoc),
                12_000,
                "Timeout salvataggio consegna scaduta."
              );
            } else {
              await withPromiseTimeout(
                addDoc(collection(dbFirestore, "valutazioni"), submissionDoc),
                12_000,
                "Timeout salvataggio consegna scaduta."
              );
            }
            savedOk = true;
          } catch (directSaveErr) {
            // Fallback to server-side Firestore REST relay on blocked school networks
            const relayResp = await fetchWithAuthRetry(
              "/api/submissions/save",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ docId: deterministicDocId, submissionData: submissionDoc }),
              },
              getAuthHeaders,
              15_000
            );
            if (!relayResp.ok) {
              throw directSaveErr;
            }
            savedOk = true;
          }

          if (savedOk) {
            autoGradedCount++;
            if (!sessionData.disableAiOpenGrading && isEvaluationPending(cleanEvalObj)) {
              savedNvCount++;
            }
            if (cand.id) {
              await updateDoc(doc(dbFirestore, "active_sessions", cleanPin, "live_students", cand.id), {
                status: "submitted",
                draftAnswersJson: "",
                draftUpdatedAt: new Date().toISOString(),
              }).catch(() => {});
              // Keep live server relay immediately consistent with submitted status
              void fetchWithAuthRetry(
                `/api/live/action/${encodeURIComponent(cleanPin)}`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "mark_submitted", studentId: cand.id }),
                },
                getAuthHeaders,
                6_000
              ).catch(() => {});
            }
          }
        } catch (saveErr) {
          console.warn("[FinalizeExpired] Salvataggio valutazione automatica fallito per", cand.studentEmail, saveErr);
          failedCount++;
        }
      }

      await handleLoadSubmissions();

      const parts: string[] = [];
      if (autoGradedCount > 0) parts.push(`${autoGradedCount} consegne scadute calcolate`);
      if (resolvedNvCount > 0) parts.push(`${resolvedNvCount} N.V. ricalcolati`);
      if (skippedDuplicateCount > 0) parts.push(`${skippedDuplicateCount} già consegnati in autonomia`);
      if (failedCount > 0) parts.push(`${failedCount} non riusciti`);

      if (parts.length > 0) {
        showNotify(
          failedCount > 0 && autoGradedCount === 0 && resolvedNvCount === 0 ? "error" : "success",
          `${failedCount > 0 ? "⚠️" : "✅"} Chiusura voti PIN ${cleanPin}: ${parts.join(", ")}.`,
          6500
        );
      }
      return { deferredCount, autoGradedCount, resolvedNvCount, savedNvCount, failedCount };
    } catch (err: any) {
      console.error("[FinalizeExpired] Errore chiusura automatica voti:", err);
      if (!options?.autoTriggered) {
        showNotify("error", `Errore durante il calcolo voti mancanti: ${err?.message || "errore di rete"}`, 5500);
      }
    } finally {
      finalizingExpiredPinRef.current = null;
      setFinalizingExpiredPin(null);
      setFinalizingExpiredProgress(null);
      const nextQueued = pendingAutoFinalizeQueueRef.current.shift();
      if (nextQueued) {
        window.setTimeout(() => {
          void handleFinalizeExpiredSessionGradesRef.current?.(nextQueued.pin, {
            autoTriggered: true,
            isFollowUpSweep: nextQueued.isFollowUpSweep,
          });
        }, 350);
      }
    }
  };
  handleFinalizeExpiredSessionGradesRef.current = handleFinalizeExpiredSessionGrades;

  // Manual teacher retouch of the suggested grade (borderline cases).
  // The first retouch preserves the original AI grade for audit trail.
  const handleManualGrade = async (sub: SavedSubmission, newGradeValue: string) => {
    if (gradeMutationInFlightRef.current.has(sub.id)) return;
    if (!dbFirestore) {
      setAppAlert({ msg: "⚠️ Database scolastico non disponibile." });
      return;
    }
    const num = parseSubmissionNumericGrade(newGradeValue);
    if (isNaN(num) || num < 0 || num > 10.5) {
      setAppAlert({ msg: "⚠️ Inserisci un voto valido tra 0 e 10 (es. 0, 5½, 6, 6+, 7½, 8)." });
      return;
    }
    gradeMutationInFlightRef.current.add(sub.id);
    try {
      const formatted = formatItalianScholasticGrade(Math.min(10, num));
      const payload: any = {
        Voto_Suggerito: formatted,
        Convalida_Docente_At: new Date().toISOString(),
        Convalida_Docente_Email: String(user?.email || ""),
      };
      if (!sub.Voto_Originale_IA && sub.Voto_Suggerito) {
        payload.Voto_Originale_IA = sub.Voto_Suggerito;
      }
      const parsedEval = safeParseJson(sub.Full_Evaluation);
      if (
        parsedEval &&
        typeof parsedEval === "object" &&
        (parsedEval.evaluationMode === "pending" ||
          parsedEval.requiresManualReview === true ||
          String(parsedEval.suggestedGrade || "").trim().toUpperCase().includes("N.V."))
      ) {
        const cleanedEval: any = {
          ...parsedEval,
          suggestedGrade: formatted,
          evaluationMode: parsedEval.evaluationMode === "deterministic" ? "deterministic" : "ai",
        };
        delete cleanedEval.requiresManualReview;
        delete cleanedEval.manualReviewReason;
        payload.Full_Evaluation = serializeBoundedJson(cleanedEval, 295_000, {
          suggestedGrade: formatted,
          evaluationMode: "ai",
        });
      }
      await persistSubmissionPatch(
        sub.id,
        payload,
        "Timeout durante il salvataggio del voto manuale. Controlla la connessione e riprova."
      );
      const updated = { ...sub, ...payload };
      setSubmissions((prev) => prev.map((item) => (item.id === sub.id ? updated : item)));
      setSelectedSub((prev) => (prev?.id === sub.id ? updated : prev));
      showNotify(
        "success",
        `✅ Voto ritoccato e convalidato dal docente: ${formatted} (originale IA: ${payload.Voto_Originale_IA || sub.Voto_Originale_IA || "—"})`,
        5000
      );
    } catch (err: any) {
      setAppAlert({ msg: `Errore salvataggio voto: ${err.message}` });
      throw err;
    } finally {
      gradeMutationInFlightRef.current.delete(sub.id);
    }
  };

  // Explicit Human-in-the-Loop validation stamp (GDPR / MIM Opinion n. 787 & EU AI Act)
  const handleValidateSubmission = async (sub: SavedSubmission) => {
    if (gradeMutationInFlightRef.current.has(sub.id)) return;
    if (!dbFirestore) {
      setAppAlert({ msg: "⚠️ Database scolastico non disponibile." });
      throw new Error("Database scolastico non disponibile.");
    }
    if (isSubmissionPendingGrade(sub)) {
      setAppAlert({
        msg: "⚠️ Questa consegna è ancora in stato N.V. (in attesa): inserisci prima un voto manuale o valuta le risposte aperte.",
      });
      throw new Error("Consegna ancora in stato N.V.");
    }
    gradeMutationInFlightRef.current.add(sub.id);
    setValidatingId(sub.id);
    try {
      const payload = {
        Convalida_Docente_At: new Date().toISOString(),
        Convalida_Docente_Email: String(user?.email || ""),
      };
      await persistSubmissionPatch(
        sub.id,
        payload,
        "Timeout durante la convalida della valutazione. Controlla la connessione e riprova."
      );
      const updated = { ...sub, ...payload };
      setSubmissions((prev) => prev.map((item) => (item.id === sub.id ? updated : item)));
      setSelectedSub((prev) => (prev?.id === sub.id ? updated : prev));
      showNotify(
        "success",
        `✅ Valutazione convalidata ufficialmente dal docente (${new Date(payload.Convalida_Docente_At).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}).`,
        4500
      );
    } catch (err: any) {
      setAppAlert({ msg: `Errore convalida valutazione: ${err.message}` });
      throw err;
    } finally {
      gradeMutationInFlightRef.current.delete(sub.id);
      setValidatingId(null);
    }
  };

  // Assign or normalize scholastic class on a single submission
  const handleUpdateSubmissionClass = async (sub: SavedSubmission, newClassRaw: string) => {
    const normalized = normalizeClassLabel(newClassRaw);
    if (!normalized) {
      setAppAlert({ msg: "⚠️ Inserisci una classe valida (es. 3A, 4B INF)." });
      throw new Error("Classe non valida.");
    }
    if (!dbFirestore) {
      setAppAlert({ msg: "⚠️ Database scolastico non disponibile." });
      throw new Error("Database scolastico non disponibile.");
    }
    try {
      await persistSubmissionPatch(
        sub.id,
        { Classe: normalized },
        "Timeout durante l'aggiornamento della classe. Controlla la connessione e riprova."
      );
      const updated = { ...sub, Classe: normalized };
      setSubmissions((prev) => prev.map((item) => (item.id === sub.id ? updated : item)));
      if (selectedSub?.id === sub.id) {
        setSelectedSub(updated);
      }
      showNotify("success", `✅ Classe aggiornata a ${normalized}.`, 3500);
    } catch (err: any) {
      setAppAlert({ msg: `Errore aggiornamento classe: ${err?.message || "errore"}` });
      throw err;
    }
  };

  // Reassign a mistyped anonymous code on a Zero-PII submission (cloud stays Zero-PII: only code + "Studente <CODE>")
  const handleReassignZeroPiiCode = async (sub: SavedSubmission, newCodeRaw: string) => {
    const cleanCode = normalizeZeroPiiCode(newCodeRaw);
    if (!isValidZeroPiiCode(cleanCode)) {
      setAppAlert({ msg: "⚠️ Inserisci un codice anonimo valido (es. 3B-02)." });
      throw new Error("Codice anonimo non valido.");
    }
    if (!isZeroPiiSubmission(sub)) {
      setAppAlert({ msg: "⚠️ La riassegnazione del codice è disponibile solo per consegne in Modalità Pseudonimizzazione." });
      throw new Error("Consegna non pseudonimizzata.");
    }
    try {
      const inferredClass =
        normalizeClassLabel(zeroPiiLookupMap.get(cleanCode)?.className || "") ||
        inferClassFromZeroPiiCode(cleanCode);
      const patch: Record<string, any> = {
        Pseudo_Id: cleanCode,
        Nome: `Studente ${cleanCode}`,
        ...(inferredClass && inferredClass.length >= 2 ? { Classe: inferredClass } : {}),
      };
      await persistSubmissionPatch(
        sub.id,
        patch,
        "Timeout durante la riassegnazione del codice anonimo. Riprova."
      );
      setSubmissions((prev) =>
        prev.map((item) => (item.id === sub.id ? { ...item, ...patch } : item))
      );
      if (selectedSub?.id === sub.id) {
        setSelectedSub((prev) => (prev && prev.id === sub.id ? { ...prev, ...patch } : prev));
      }
      showNotify(
        "success",
        `✅ Codice anonimo aggiornato a ${cleanCode}${inferredClass ? ` (classe ${inferredClass})` : ""}.`,
        3500
      );
    } catch (err: any) {
      setAppAlert({ msg: `Errore riassegnazione codice: ${err?.message || "errore"}` });
      throw err;
    }
  };

  // Bulk assign or normalize scholastic class across multiple submissions (e.g. legacy unspecified rows)
  const handleBulkAssignClass = async (subsToUpdate: SavedSubmission[], nextClassRaw: string) => {
    const normalized = normalizeClassLabel(nextClassRaw);
    if (!normalized) {
      setAppAlert({ msg: "⚠️ Inserisci una classe valida (es. 3A, 4B INF)." });
      return;
    }
    if (!dbFirestore || subsToUpdate.length === 0) return;
    setSavingBulkClass(true);
    try {
      const CHUNK = 400;
      for (let i = 0; i < subsToUpdate.length; i += CHUNK) {
        const slice = subsToUpdate.slice(i, i + CHUNK);
        const batch = writeBatch(dbFirestore);
        slice.forEach((s) => {
          batch.update(doc(dbFirestore, "valutazioni", s.id), { Classe: normalized });
        });
        await batch.commit();
      }
      const updatedIds = new Set(subsToUpdate.map((s) => s.id));
      setSubmissions((prev) =>
        prev.map((item) => (updatedIds.has(item.id) ? { ...item, Classe: normalized } : item))
      );
      if (selectedSub && updatedIds.has(selectedSub.id)) {
        setSelectedSub({ ...selectedSub, Classe: normalized });
      }
      setBulkClassEditingKey(null);
      setBulkClassInputValue("");
      showNotify("success", `✅ Assegnate ${subsToUpdate.length} consegne alla classe ${normalized}.`, 4500);
    } catch (err: any) {
      setAppAlert({ msg: `Errore assegnazione multipla classe: ${err?.message || "errore"}` });
    } finally {
      setSavingBulkClass(false);
    }
  };

  // Manual teacher retouch of a single open-ended or reflection question score & feedback
  const handleRetouchSubjectiveItem = async (
    sub: SavedSubmission,
    kind: "open_ended" | "reflection",
    questionId: string,
    newScore: number,
    newFeedback: string
  ) => {
    if (gradeMutationInFlightRef.current.has(sub.id)) return;
    if (!dbFirestore) {
      setAppAlert({ msg: "⚠️ Database scolastico non disponibile." });
      return;
    }
    if (!Number.isFinite(newScore) || newScore < 0 || newScore > 10) {
      setAppAlert({ msg: "⚠️ Inserisci un punteggio valido compreso tra 0 e 10." });
      return;
    }
    const clampedScore = Math.round(Math.max(0, Math.min(10, newScore)) * 10) / 10;
    gradeMutationInFlightRef.current.add(sub.id);
    try {
      const domandeObj = safeParseJson(sub.Domande_Esame) || {};
      const ansObj = safeParseJson(sub.Risposte_Studente) || {};
      const evalObj = { ...(safeParseJson(sub.Full_Evaluation) || {}) };

      const oeQuestions = collectQuizOpenEnded(domandeObj);
      const rqQuestions = collectWorkbookReflections(domandeObj);

      if (kind === "open_ended") {
        evalObj.openEndedDetails = applySubjectiveRetouchToDetails({
          kind: "open_ended",
          questions: oeQuestions,
          details: Array.isArray(evalObj.openEndedDetails) ? evalObj.openEndedDetails : [],
          getAnswer: (id) => String(ansObj?.oe?.[id] ?? ansObj?.openEnded?.[id] ?? ""),
          questionId,
          newScore: clampedScore,
          newFeedback,
        });
      } else {
        evalObj.reflectionDetails = applySubjectiveRetouchToDetails({
          kind: "reflection",
          questions: rqQuestions,
          details: Array.isArray(evalObj.reflectionDetails) ? evalObj.reflectionDetails : [],
          getAnswer: (id) => String(ansObj?.wbRq?.[id] ?? ansObj?.oe?.[id] ?? ""),
          questionId,
          newScore: clampedScore,
          newFeedback,
        });
      }
      const audit =
        kind === "open_ended"
          ? auditSubjectiveEvaluation({
              questions: oeQuestions,
              details: evalObj.openEndedDetails || [],
              getAnswer: (id) => String(ansObj?.oe?.[id] ?? ansObj?.openEnded?.[id] ?? ""),
              getDetailId: (d) => d?.questionId,
            })
          : auditSubjectiveEvaluation({
              questions: rqQuestions,
              details: evalObj.reflectionDetails || [],
              getAnswer: (id) => String(ansObj?.wbRq?.[id] ?? ansObj?.oe?.[id] ?? ""),
              getDetailId: (d) => d?.id,
            });

      if (audit.complete) {
        if (kind === "open_ended") evalObj.openEndedDetails = audit.details;
        else evalObj.reflectionDetails = audit.details;
        evalObj.evaluationMode = "ai";
        delete evalObj.requiresManualReview;
        delete evalObj.manualReviewReason;
      } else {
        evalObj.evaluationMode = "pending";
        evalObj.requiresManualReview = true;
        evalObj.manualReviewReason = `Valutazione parziale: restano ${audit.missing.length} quesiti con risposta scritta da valutare.`;
      }

      const breakdown = computeGradeBreakdown({
        tipo: sub.Tipo,
        examData: domandeObj,
        answers: ansObj,
        evaluation: evalObj,
        punteggioMC: sub.Punteggio_MC,
        punteggioFIB: sub.Punteggio_FIB,
        pendingSubjective: audit.complete ? "zero" : "hold",
      });

      evalObj.suggestedGrade = breakdown.finalGradeFormatted;
      if (sub.Soluzioni_Differite) {
        evalObj.deferredSolutionsLocked = true;
        delete evalObj.gradeBreakdown;
      } else {
        evalObj.gradeBreakdown = breakdown;
      }

      const updatePayload: any = {
        Voto_Suggerito: String(breakdown.finalGradeFormatted || "N.V.").slice(0, 40),
        Full_Evaluation: serializeBoundedJson(evalObj, 295_000, {
          suggestedGrade: String(breakdown.finalGradeFormatted || "N.V.").slice(0, 40),
        }),
        Convalida_Docente_At: new Date().toISOString(),
        Convalida_Docente_Email: String(user?.email || "").slice(0, 200),
      };
      if (!sub.Voto_Originale_IA && sub.Voto_Suggerito && sub.Voto_Suggerito !== "N.V.") {
        updatePayload.Voto_Originale_IA = sub.Voto_Suggerito;
      }

      await persistSubmissionPatch(
        sub.id,
        updatePayload,
        "Timeout durante il salvataggio del punteggio del quesito. Controlla la connessione e riprova."
      );
      const updated = { ...sub, ...updatePayload };
      setSubmissions((prev) => prev.map((item) => (item.id === sub.id ? updated : item)));
      setSelectedSub((prev) => (prev?.id === sub.id ? updated : prev));
      showNotify(
        "success",
        audit.complete
          ? `✅ Punteggio quesito aggiornato (${clampedScore}/10) e voto ricalcolato: ${breakdown.finalGradeFormatted}`
          : `✅ Punteggio quesito salvato (${clampedScore}/10). Restano ${audit.missing.length} quesiti aperti da valutare prima del voto finale.`,
        5000
      );
    } catch (err: any) {
      setAppAlert({ msg: `Errore salvataggio punteggio quesito: ${err.message}` });
      throw err;
    } finally {
      gradeMutationInFlightRef.current.delete(sub.id);
    }
  };

  // Export a student evaluation with metacognitive details to PDF
  const handleExportPDF = async (sub: SavedSubmission) => {
    try {
      const { exportSubmissionPdf } = await import("../utils/pdfExport");
      await exportSubmissionPdf(sub, { blindMode: blindGradingMode });
    } catch (pdfErr) {
      console.error("PDF generation error:", pdfErr);
      setAppAlert({ msg: "❌ Errore durante l'assemblaggio del PDF. Riprovare." });
    }
  };

  // Honest export identity summary: avoids claiming "con nomi reali" when Zero-PII submissions are undecoded
  const describeExportIdentityMode = (subs: SavedSubmission[]): string => {
    if (blindGradingMode) return "Modalità Cieca GDPR: nomi nascosti";
    const undecoded = subs.filter(
      (s) => isZeroPiiSubmission(s) && !resolveZeroPiiDisplayName(s, zeroPiiLookupMap).isDecoded
    ).length;
    if (undecoded > 0) {
      return `attenzione: ${undecoded} ${undecoded === 1 ? "consegna pseudonimizzata con solo codice" : "consegne pseudonimizzate con solo codice"} — carica .zeropii.json per i nomi reali`;
    }
    return "con nomi reali";
  };

  // Cumulative ZIP export: bundles multiple PDF evaluations into a single compressed .zip file
  const handleExportZip = async (subsToExport: SavedSubmission[], zipBaseName = "verifiche_classe") => {
    if (isExportingZip) return;
    if (!subsToExport || subsToExport.length === 0) {
      setAppAlert({ msg: "Nessuna verifica presente da esportare in ZIP." });
      return;
    }
    setIsExportingZip(true);
    setZipProgress({ current: 0, total: subsToExport.length });

    try {
      const effectiveZipName = blindGradingMode ? `${zipBaseName}_cieco` : zipBaseName;
      const { exportSubmissionsZip } = await import("../utils/pdfExport");
      await exportSubmissionsZip(
        subsToExport,
        effectiveZipName,
        (current, total) => {
          if (mountedRef.current) setZipProgress({ current, total });
        },
        { blindMode: blindGradingMode }
      );
      if (!mountedRef.current) return;

      showNotify(
        "success",
        `✅ Archivio ZIP generato (${describeExportIdentityMode(subsToExport)}): scaricati ${subsToExport.length} report PDF.`,
        5500
      );
    } catch (err: any) {
      console.error("Errore generazione archivio ZIP:", err);
      if (mountedRef.current) {
        setAppAlert({ msg: `❌ Errore durante la creazione dello ZIP: ${err?.message || err}` });
      }
    } finally {
      if (mountedRef.current) {
        setIsExportingZip(false);
        setZipProgress(null);
      }
    }
  };

  // Fallback bucket for submissions recorded before session ids existed.
  // Groups by calendar day so two classes that reused the same PIN on the same
  // day remain separate instead of collapsing into one card.
  const fallbackRunBucket = (sub: SavedSubmission, examTitle: string): string => {
    const ms = safeTimeMs(sub.Timestamp);
    const t = ms > 0 ? new Date(ms) : null;
    const day = !t
      ? "nodate"
      : `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, "0")}${String(t.getDate()).padStart(2, "0")}`;
    const contentSig = (sub.Domande_Esame || "").toString().length;
    return `${day}_${examTitle.slice(0, 24)}_${contentSig}`;
  };

  // Helper to extract clean exam title from a submission
  const getSubmissionExamTitle = (sub: SavedSubmission): string => {
    const parsed = safeParseJson(sub.Domande_Esame);
    if (parsed && typeof parsed.title === "string" && parsed.title.trim()) {
      return parsed.title.trim();
    }
    if (typeof sub.Session_Titolo === "string" && sub.Session_Titolo.trim()) {
      return sub.Session_Titolo.trim();
    }
    if (sub.Pin) {
      return `Prova con PIN: ${sub.Pin}`;
    }
    return sub.Tipo === "Quiz" ? "Quiz Didattico Senza PIN" : "Workbook Didattico Senza PIN";
  };

  const downloadCsvFile = (filename: string, headers: string[], rows: Array<Array<unknown>>) => {
    const csvContent =
      "\uFEFF" +
      [headers.map(sanitizeCsvCell).join(";"), ...rows.map((r) => r.map(sanitizeCsvCell).join(";"))].join("\r\n");
    downloadBlobFile(csvContent, filename, "text/csv;charset=utf-8;", 1000);
  };

  // Export single exam roster directly to CSV for class gradebook
  const handleExportSingleExamCSV = (exam: ExamSummary) => {
    const headers = [
      blindGradingMode ? "Codice Anonimo Studente" : "Nome Studente",
      blindGradingMode ? "Modalità Privacy" : "Email / Codice",
      "Classe",
      "PIN Sessione",
      "Fila",
      "Titolo Prova",
      "Tipologia",
      "Voto IA Suggerito",
      "Quesiti Giusti",
      "Autovalutazione",
      "Uscite Pagina (Tab Switch)",
      "Incolla Bloccati",
      "Errori Principali",
      "Feedback Generale",
      "Data e Ora Consegna",
      "Convalida Docente"
    ];

    const rows = exam.submissions.map(sub => [
      blindGradingMode ? `Studente ${getSubmissionBlindCode(sub)}` : (sub.Nome || "Anonimo"),
      blindGradingMode ? "Identità anonimizzata (GDPR)" : formatSubmissionEmailOrCode(sub),
      submissionMetaMap.get(sub.id)?.resolvedClass || resolveSubmissionClass(sub),
      sub.Pin || exam.pin,
      sub.Assigned_Fila ? `Fila ${sub.Assigned_Fila}` : "Unica",
      exam.title,
      sub.Tipo || "",
      displaySubmissionGrade(sub),
      submissionMetaMap.get(sub.id)?.objectiveScoreLabel || "",
      sub.Autovalutazione || "",
      sub.AntiCopia_TabSwitch || 0,
      sub.AntiCopia_IncollaBloccato || 0,
      formatPlainRegisterNote(sub.Errori_Principali || "", 500),
      formatPlainRegisterNote(sub.Feedback_Generale || "", 500),
      formatItalianDateTime(sub.Timestamp, "full", ""),
      sub.Convalida_Docente_At ? formatItalianDateTime(sub.Convalida_Docente_At, "full", "Convalidato") : "In attesa"
    ]);

    const cleanTitle = (exam.pin !== "—" ? `pin_${exam.pin}` : exam.title).toLowerCase().replace(/[^a-z0-9]/g, "_");
    downloadCsvFile(
      blindGradingMode ? `tabellone_voti_cieco_${cleanTitle}.csv` : `tabellone_voti_${cleanTitle}.csv`,
      headers,
      rows
    );
    showNotify(
      "success",
      `✅ CSV prova esportato (${describeExportIdentityMode(exam.submissions)}).`,
      4500
    );
  };

  // Export single class roster directly to CSV
  const handleExportSingleClassCSV = (cls: ClassSummary) => {
    const headers = [
      "Classe",
      blindGradingMode ? "Codice Anonimo Studente" : "Nome Studente",
      blindGradingMode ? "Modalità Privacy" : "Email / Codice",
      "Titolo Prova",
      "PIN Sessione",
      "Tipologia",
      "Voto IA Suggerito",
      "Quesiti Giusti",
      "Autovalutazione",
      "Uscite Pagina (Tab Switch)",
      "Incolla Bloccati",
      "Data e Ora Consegna",
      "Convalida Docente"
    ];

    const rows = cls.submissions.map(sub => [
      cls.className,
      blindGradingMode ? `Studente ${getSubmissionBlindCode(sub)}` : (sub.Nome || "Anonimo"),
      blindGradingMode ? "Identità anonimizzata (GDPR)" : formatSubmissionEmailOrCode(sub),
      submissionMetaMap.get(sub.id)?.examTitle || getSubmissionExamTitle(sub),
      sub.Pin || "",
      sub.Tipo || "",
      displaySubmissionGrade(sub),
      submissionMetaMap.get(sub.id)?.objectiveScoreLabel || "",
      sub.Autovalutazione || "",
      sub.AntiCopia_TabSwitch || 0,
      sub.AntiCopia_IncollaBloccato || 0,
      formatItalianDateTime(sub.Timestamp, "full", ""),
      sub.Convalida_Docente_At ? formatItalianDateTime(sub.Convalida_Docente_At, "full", "Convalidato") : "In attesa"
    ]);

    const cleanCls = cls.className.toLowerCase().replace(/[^a-z0-9]/g, "_");
    downloadCsvFile(
      blindGradingMode ? `tabellone_classe_cieco_${cleanCls}.csv` : `tabellone_classe_${cleanCls}.csv`,
      headers,
      rows
    );
    showNotify(
      "success",
      `✅ CSV classe "${cls.className}" esportato (${describeExportIdentityMode(cls.submissions)}).`,
      4500
    );
  };

  // Export current list to CSV for Excel / Google Sheets
  const handleExportCSV = () => {
    const dateFormatted = new Date().toISOString().split("T")[0];

    // Branch A0: Aggregated Classes Export
    if (dashboardTab === "grouped_classes" || submissionViewMode === "by_class") {
      if (filteredClassSummaries.length === 0) {
        setAppAlert({ msg: "⚠️ Nessuna classe da esportare con i filtri attuali." });
        return;
      }
      const headers = [
        "Classe",
        "Studenti Unici",
        "Consegne Totali",
        "Quiz",
        "Workbook",
        "Media Voti Classe",
        "Voto Più Alto",
        "Voto Più Basso",
        "% Sufficienza",
        "Convalidati",
        "Segnalazioni AntiCopia Totali",
        "PIN Sessioni"
      ];
      const rows = filteredClassSummaries.map(cls => [
        cls.className,
        cls.uniqueStudents,
        cls.totalSubmissions,
        cls.quizCount,
        cls.workbookCount,
        cls.averageGradeFormatted,
        cls.highestGrade,
        cls.lowestGrade,
        `${cls.passRate}%`,
        cls.validatedCount,
        cls.totalViolations,
        cls.uniquePins.join("; ")
      ]);
      downloadCsvFile(`riepilogo_classi_${dateFormatted}.csv`, headers, rows);
      showNotify("success", "✅ Riepilogo classi esportato in CSV.", 4000);
      return;
    }

    // Branch A: Aggregated Students Export
    if (submissionViewMode === "by_student") {
      if (filteredStudentSummaries.length === 0) {
        setAppAlert({ msg: "⚠️ Nessun dato studente da esportare con i filtri attuali." });
        return;
      }
      const headers = [
        blindGradingMode ? "Codice Anonimo Studente" : "Nome Studente",
        blindGradingMode ? "Modalità Privacy" : "Email / Codice",
        "Classe / Classi",
        "Totale Prove Svolte",
        "Quiz Svolti",
        "Workbook Svolti",
        "Media Voti",
        "Ultimo Voto Conseguito",
        "Data Ultima Consegna",
        "PIN Sessioni Svolte",
        "Uscite Pagina Totali (Tab Switch)",
        "Tentativi Incolla Bloccati Totali"
      ];
      const rows = filteredStudentSummaries.map(stu => [
        blindGradingMode ? `Studente ${getStudentRosterBlindCode(stu.email || stu.key)}` : stu.name,
        blindGradingMode ? "Identità anonimizzata (GDPR)" : stu.email,
        stu.classes.join(", ") || UNSPECIFIED_CLASS_LABEL,
        stu.totalTests,
        stu.quizCount,
        stu.workbookCount,
        stu.averageGradeFormatted,
        stu.latestSubmission ? displaySubmissionGrade(stu.latestSubmission) : "",
        formatItalianDateTime(stu.latestDate, "full", ""),
        stu.uniquePins.join("; "),
        stu.totalTabSwitches,
        stu.totalPasteAttempts
      ]);

      downloadCsvFile(
        blindGradingMode
          ? `elenco_studenti_cieco_${dateFormatted}.csv`
          : `elenco_studenti_prove_fatte_${dateFormatted}.csv`,
        headers,
        rows
      );
      showNotify(
        "success",
        `✅ CSV riepilogo esportato (${describeExportIdentityMode(filteredStudentSummaries.flatMap((s) => s.submissions))}).`,
        4500
      );
      return;
    }

    // Branch B: Aggregated Exams Export
    if (dashboardTab === "grouped_exams" || submissionViewMode === "by_exam") {
      if (filteredExamSummaries.length === 0) {
        setAppAlert({ msg: "⚠️ Nessuna prova da esportare con i filtri attuali." });
        return;
      }
      const headers = [
        "PIN Sessione",
        "Titolo Prova",
        "Tipologia",
        "Totale Consegne",
        "Media Voti Prova",
        "Voto Più Alto",
        "Voto Più Basso",
        "Sufficienti (>=6)",
        "Insufficienti (<6)",
        "% Sufficienza",
        "Segnalazioni AntiCopia Totali",
        "Data Prima Consegna",
        "Data Ultima Consegna"
      ];
      const rows = filteredExamSummaries.map(ex => [
        ex.pin,
        ex.title,
        ex.tipo,
        ex.totalStudents,
        ex.averageGradeFormatted,
        ex.highestGrade,
        ex.lowestGrade,
        ex.passedCount,
        ex.failedCount,
        `${ex.passRate}%`,
        ex.totalViolations,
        formatItalianDateTime(ex.firstDate, "full", ""),
        formatItalianDateTime(ex.latestDate, "full", "")
      ]);

      downloadCsvFile(`riepilogo_prove_esami_${dateFormatted}.csv`, headers, rows);
      showNotify("success", "✅ Riepilogo prove esportato in CSV.", 4000);
      return;
    }

    // Branch C: Chronological Submissions Export
    if (filteredSubmissions.length === 0) {
      setAppAlert({ msg: "⚠️ Nessun dato da esportare con i filtri attuali." });
      return;
    }

    const headers = [
      blindGradingMode ? "Codice Anonimo Studente" : "Nome Studente",
      blindGradingMode ? "Modalità Privacy" : "Email / Codice",
      "Classe",
      "Titolo Prova",
      "Fila",
      "Tipologia",
      "PIN Sessione",
      "Data e Ora Consegna",
      "Voto IA Suggerito",
      "Quesiti Giusti",
      "Autovalutazione",
      "Uscite Pagina (Tab Switch)",
      "Tentativi Incolla Bloccati",
      "Schermo Diviso",
      "Errori Principali",
      "Feedback Generale",
      "Convalida Docente"
    ];

    const rows = filteredSubmissions.map(sub => [
      blindGradingMode ? `Studente ${getSubmissionBlindCode(sub)}` : (sub.Nome || "Anonimo"),
      blindGradingMode ? "Identità anonimizzata (GDPR)" : formatSubmissionEmailOrCode(sub),
      submissionMetaMap.get(sub.id)?.resolvedClass || resolveSubmissionClass(sub),
      submissionMetaMap.get(sub.id)?.examTitle || getSubmissionExamTitle(sub),
      sub.Assigned_Fila ? `Fila ${sub.Assigned_Fila}` : "Unica",
      sub.Tipo || "",
      sub.Pin || "",
      formatItalianDateTime(sub.Timestamp, "full", ""),
      displaySubmissionGrade(sub),
      submissionMetaMap.get(sub.id)?.objectiveScoreLabel || "",
      sub.Autovalutazione || "",
      sub.AntiCopia_TabSwitch || 0,
      sub.AntiCopia_IncollaBloccato || 0,
      sub.AntiCopia_SchermoDiviso || 0,
      formatPlainRegisterNote(sub.Errori_Principali || "", 500),
      formatPlainRegisterNote(sub.Feedback_Generale || "", 500),
      sub.Convalida_Docente_At ? formatItalianDateTime(sub.Convalida_Docente_At, "full", "Convalidato") : "In attesa"
    ]);

    downloadCsvFile(
      blindGradingMode
        ? `registro_voti_cieco_${dateFormatted}.csv`
        : `registro_voti_alunni_${dateFormatted}.csv`,
      headers,
      rows
    );
    showNotify(
      "success",
      `✅ Registro CSV esportato (${describeExportIdentityMode(filteredSubmissions)}).`,
      4500
    );
  };

  const zeroPiiLookupMap = React.useMemo(() => buildZeroPiiLookupMap(zeroPiiRosters), [zeroPiiRosters]);
  const zeroPiiDecodedCount = zeroPiiLookupMap.size;
  const zeroPiiSubmissionsCount = React.useMemo(
    () => submissions.filter((s) => isZeroPiiSubmission(s)).length,
    [submissions]
  );

  // Domain 1 local-only name decoding: resolves anonymous codes -> real names strictly in browser memory.
  // Never written back to Firestore or sent to any server.
  const decodedSubmissions = React.useMemo(() => {
    if (zeroPiiLookupMap.size === 0) return submissions;
    return submissions.map((sub) => {
      const resolved = resolveZeroPiiDisplayName(sub, zeroPiiLookupMap);
      if (!resolved.isDecoded || !resolved.code) return sub;
      const rosterClass = normalizeClassLabel(resolved.className);
      const currentClass = normalizeClassLabel(sub.Classe);
      const shouldUseRosterClass =
        Boolean(rosterClass) &&
        (!currentClass ||
          currentClass.replace(/[^A-Z0-9]/g, "") === rosterClass.replace(/[^A-Z0-9]/g, ""));
      return {
        ...sub,
        Nome: `${resolved.displayName} (${resolved.code})`,
        ...(shouldUseRosterClass ? { Classe: rosterClass } : {}),
      };
    });
  }, [submissions, zeroPiiLookupMap]);

  // Precompute parsed submission metadata once per submissions update instead of re-parsing JSON on every render row
  const submissionMetaMap = React.useMemo(() => {
    const map = new Map<
      string,
      {
        displayGrade: string;
        numericGrade: number;
        pendingOpen: number;
        isPending: boolean;
        hasDiscrepancy: boolean;
        totalViolations: number;
        examTitle: string;
        timestampMs: number;
        resolvedClass: string;
        objectiveCorrect: number;
        objectiveTotal: number;
        objectiveScoreLabel: string;
      }
    >();
    decodedSubmissions.forEach((sub) => {
      const pendingOpen = getPendingSubjectiveCount(sub);
      const ev = safeParseJson(sub?.Full_Evaluation);
      const isPending = isSubmissionPendingGrade(sub, ev);
      const displayGrade = isPending ? "N.V." : (sub?.Voto_Suggerito || "N/A");
      const rawNum = isPending ? -1 : parseSubmissionNumericGrade(sub.Voto_Suggerito);
      const numericGrade = Number.isNaN(rawNum) ? -1 : rawNum;
      const hasDiscrepancy = hasGradeDiscrepancy(sub);
      const totalViolations =
        (sub.AntiCopia_TabSwitch || 0) +
        (sub.AntiCopia_IncollaBloccato || 0) +
        (sub.AntiCopia_SchermoDiviso || 0);
      const examTitle = getSubmissionExamTitle(sub);
      const parsedTs = safeTimeMs(sub.Timestamp);
      const timestampMs = parsedTs;
      const resolvedClass = resolveSubmissionClass(sub);
      let objectiveCorrect = 0;
      let objectiveTotal = 0;
      try {
        const breakdown = extractBreakdownFromSubmission(sub);
        if (breakdown.objectivePart && breakdown.objectivePart.total > 0) {
          objectiveCorrect = breakdown.objectivePart.score;
          objectiveTotal = breakdown.objectivePart.total;
        }
      } catch {
        objectiveCorrect = 0;
        objectiveTotal = 0;
      }
      const objectiveScoreLabel = formatObjectiveScoreLabel(objectiveCorrect, objectiveTotal);
      map.set(sub.id, {
        displayGrade,
        numericGrade,
        pendingOpen,
        isPending,
        hasDiscrepancy,
        totalViolations,
        examTitle,
        timestampMs,
        resolvedClass,
        objectiveCorrect,
        objectiveTotal,
        objectiveScoreLabel,
      });
    });
    return map;
  }, [decodedSubmissions]);

  const availableClasses = React.useMemo(() => {
    const clsSet = new Set<string>();
    decodedSubmissions.forEach((sub) => {
      clsSet.add(submissionMetaMap.get(sub.id)?.resolvedClass || resolveSubmissionClass(sub));
    });
    return Array.from(clsSet).sort(compareClassLabels);
  }, [decodedSubmissions, submissionMetaMap]);

  const normalizedClassSuggestions = React.useMemo(() => {
    const clsSet = new Set<string>();
    availableClasses.forEach((c) => {
      if (c !== UNSPECIFIED_CLASS_LABEL) clsSet.add(c);
    });
    activeSessions.forEach((s) => {
      if (Array.isArray(s.allowedClasses) && s.allowedClasses.length > 0) {
        s.allowedClasses.forEach((rawCls) => {
          const c = normalizeClassLabel(rawCls);
          if (c) clsSet.add(c);
        });
      }
      parseAllowedClassList(s.targetClass).forEach((c) => clsSet.add(c));
    });
    zeroPiiRosters.forEach((r) => {
      const c = normalizeClassLabel(r.className);
      if (c) clsSet.add(c);
    });
    return Array.from(clsSet).sort(compareClassLabels);
  }, [availableClasses, activeSessions, zeroPiiRosters]);

  const classScopedSubmissions = React.useMemo(() => {
    if (filterClass === "All") return decodedSubmissions;
    return decodedSubmissions.filter((sub) => {
      const subClass = submissionMetaMap.get(sub.id)?.resolvedClass || resolveSubmissionClass(sub);
      return subClass === filterClass;
    });
  }, [decodedSubmissions, submissionMetaMap, filterClass]);

  const matchesStatusFilter = React.useCallback(
    (sub: SavedSubmission): boolean => {
      if (filterStatus === "all") return true;
      const meta = submissionMetaMap.get(sub.id);
      const isPending = meta?.isPending ?? String(sub?.Voto_Suggerito || "").trim().toUpperCase().includes("N.V.");
      if (filterStatus === "unvalidated") return !sub.Convalida_Docente_At;
      if (filterStatus === "pending_nv") return isPending;
      if (filterStatus === "violations") return (meta?.totalViolations ?? 0) > 0;
      if (filterStatus === "attention") {
        return !isPending && Boolean(meta?.hasDiscrepancy || ((meta?.numericGrade ?? -1) >= 0 && (meta?.numericGrade ?? -1) < 6));
      }
      return true;
    },
    [filterStatus, submissionMetaMap]
  );

  const statusCounts = React.useMemo(() => {
    let total = 0;
    let unvalidated = 0;
    let pendingNv = 0;
    let violations = 0;
    let attention = 0;
    classScopedSubmissions.forEach((sub) => {
      if (filterType !== "All" && sub.Tipo !== filterType) return;
      total++;
      const meta = submissionMetaMap.get(sub.id);
      const isPending = meta?.isPending ?? false;
      if (!sub.Convalida_Docente_At) unvalidated++;
      if (isPending) pendingNv++;
      if ((meta?.totalViolations ?? 0) > 0) violations++;
      if (!isPending && (meta?.hasDiscrepancy || ((meta?.numericGrade ?? -1) >= 0 && (meta?.numericGrade ?? -1) < 6))) {
        attention++;
      }
    });
    return { total, unvalidated, pendingNv, violations, attention };
  }, [classScopedSubmissions, filterType, submissionMetaMap]);

  // Submissions filtered list logic (chronological) with multi-sorting
  const filteredSubmissions = React.useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const result = decodedSubmissions.filter(sub => {
      const blindCode = getSubmissionBlindCode(sub).toLowerCase();
      const meta = submissionMetaMap.get(sub.id);
      const examTitle = (meta?.examTitle || "").toLowerCase();
      const subClass = meta?.resolvedClass || resolveSubmissionClass(sub);
      if (filterClass !== "All" && subClass !== filterClass) return false;
      if (!matchesStatusFilter(sub)) return false;
      const matchesSearch =
        !q ||
        (blindGradingMode
          ? blindCode.includes(q) || (sub.Pin || "").toLowerCase().includes(q) || examTitle.includes(q) || subClass.toLowerCase().includes(q)
          : (sub.Nome || "").toLowerCase().includes(q) ||
            (sub.Email || "").toLowerCase().includes(q) ||
            (sub.Pin || "").toLowerCase().includes(q) ||
            examTitle.includes(q) ||
            subClass.toLowerCase().includes(q) ||
            blindCode.includes(q));

      if (filterType === "All") return matchesSearch;
      return matchesSearch && sub.Tipo === filterType;
    });

    result.sort((a, b) => {
      const metaA = submissionMetaMap.get(a.id);
      const metaB = submissionMetaMap.get(b.id);
      const tsA = metaA?.timestampMs ?? 0;
      const tsB = metaB?.timestampMs ?? 0;
      if (chronologicalSortBy === "grade_desc") {
        const gradeA = metaA?.numericGrade ?? -1;
        const gradeB = metaB?.numericGrade ?? -1;
        if (gradeB !== gradeA) return gradeB - gradeA;
        return tsB - tsA;
      }
      if (chronologicalSortBy === "grade_asc") {
        const rawA = metaA?.numericGrade ?? -1;
        const rawB = metaB?.numericGrade ?? -1;
        const gradeA = rawA < 0 ? 99 : rawA;
        const gradeB = rawB < 0 ? 99 : rawB;
        if (gradeA !== gradeB) return gradeA - gradeB;
        return tsB - tsA;
      }
      if (chronologicalSortBy === "name_asc") {
        if (blindGradingMode) {
          return getSubmissionBlindCode(a).localeCompare(getSubmissionBlindCode(b));
        }
        return (a.Nome || "").localeCompare(b.Nome || "");
      }
      if (chronologicalSortBy === "violations_desc") {
        const vA = metaA?.totalViolations ?? 0;
        const vB = metaB?.totalViolations ?? 0;
        if (vB !== vA) return vB - vA;
      }
      return tsB - tsA;
    });

    return result;
  }, [decodedSubmissions, submissionMetaMap, searchQuery, filterType, filterClass, chronologicalSortBy, blindGradingMode, matchesStatusFilter]);

  const pendingNvPartition = React.useMemo(
    () => partitionPendingNvSubmissions(filteredSubmissions, activeSessions),
    [filteredSubmissions, activeSessions]
  );

  const deferredFilteredCount = React.useMemo(
    () => filteredSubmissions.reduce((acc, s) => acc + (s.Soluzioni_Differite ? 1 : 0), 0),
    [filteredSubmissions]
  );

  // Aggregated submissions grouped by student (strictly scoped to selected class)
  const studentSummaries: StudentSummary[] = React.useMemo(() => {
    const map = new Map<string, SavedSubmission[]>();

    classScopedSubmissions.forEach(sub => {
      const key = getSubmissionStudentGroupKey(sub);

      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(sub);
    });

    const list: StudentSummary[] = [];

    map.forEach((studentSubs, key) => {
      studentSubs.sort(
        (a, b) =>
          (submissionMetaMap.get(b.id)?.timestampMs ?? safeTimeMs(b.Timestamp)) -
          (submissionMetaMap.get(a.id)?.timestampMs ?? safeTimeMs(a.Timestamp))
      );

      const latestSub = studentSubs[0];
      const zeroPiiCode =
        extractZeroPiiCodeFromEntity(latestSub) ||
        studentSubs.map((s) => extractZeroPiiCodeFromEntity(s)).find(Boolean) ||
        null;
      const isZeroPii = Boolean(zeroPiiCode);
      const name = studentSubs.find(s => s.Nome && s.Nome !== "Anonimo" && s.Nome !== "Studente")?.Nome || latestSub.Nome || "Studente";
      const email = isZeroPii
        ? zeroPiiCode!
        : (studentSubs.find(s => s.Email && s.Email.includes("@"))?.Email || latestSub.Email || "");

      let quizCount = 0;
      let workbookCount = 0;
      let numericGradesSum = 0;
      let numericGradesCount = 0;
      const pinsSet = new Set<string>();
      const classesSet = new Set<string>();
      let totalTabSwitches = 0;
      let totalPasteAttempts = 0;

      studentSubs.forEach(s => {
        if (s.Tipo === "Quiz") quizCount++;
        else if (s.Tipo === "Workbook") workbookCount++;

        if (s.Pin) pinsSet.add(s.Pin);
        const cls = submissionMetaMap.get(s.id)?.resolvedClass || resolveSubmissionClass(s);
        if (cls) classesSet.add(cls);

        totalTabSwitches += s.AntiCopia_TabSwitch || 0;
        totalPasteAttempts += s.AntiCopia_IncollaBloccato || 0;

        const num = submissionMetaMap.get(s.id)?.numericGrade ?? -1;
        if (num >= 1 && num <= 10.5) {
          numericGradesSum += num;
          numericGradesCount++;
        }
      });

      const resolvedStudentClasses = Array.from(classesSet).sort(compareClassLabels);
      const cleanStudentClasses = resolvedStudentClasses.filter((c) => c !== UNSPECIFIED_CLASS_LABEL);
      const finalStudentClasses = cleanStudentClasses.length > 0 ? cleanStudentClasses : resolvedStudentClasses;

      const averageGradeNumber = numericGradesCount > 0 ? numericGradesSum / numericGradesCount : null;
      const averageGradeFormatted = averageGradeNumber !== null ? formatItalianScholasticGrade(averageGradeNumber) : "N/D";

      // Chronological grade samples + longitudinal trend (reused by StudentProgressSparkline)
      const gradeSamples: StudentGradeSample[] = studentSubs
        .map((s) => {
          const meta = submissionMetaMap.get(s.id);
          return {
            id: s.id,
            timestampMs: meta?.timestampMs ?? safeTimeMs(s.Timestamp),
            grade: meta?.numericGrade ?? -1,
            tipo: s.Tipo,
            pin: s.Pin,
            dateLabel: formatItalianDateTime(s.Timestamp, "date_short", ""),
          };
        })
        .filter((item) => item.grade >= 1 && item.grade <= 10.5);

      const progress = computeStudentProgressTrend(gradeSamples);
      const trend: StudentSummary["trend"] =
        progress.direction !== null && progress.delta !== null
          ? {
              dir: progress.direction === "stable" ? "same" : progress.direction,
              delta: progress.delta,
            }
          : null;

      list.push({
        key,
        name,
        email,
        submissions: studentSubs,
        totalTests: studentSubs.length,
        quizCount,
        workbookCount,
        latestDate: latestSub.Timestamp,
        latestSubmission: latestSub,
        averageGradeNumber,
        averageGradeFormatted,
        trend,
        gradeSamples: progress.points,
        uniquePins: Array.from(pinsSet),
        classes: finalStudentClasses,
        totalTabSwitches,
        totalPasteAttempts,
        isZeroPii,
        zeroPiiCode
      });
    });

    return list;
  }, [classScopedSubmissions, submissionMetaMap]);

  const submissionsByIdRef = useRef<Map<string, SavedSubmission>>(new Map());
  submissionsByIdRef.current = React.useMemo(() => {
    const m = new Map<string, SavedSubmission>();
    submissions.forEach((s) => m.set(s.id, s));
    return m;
  }, [submissions]);

  const handleSelectStudentSubById = React.useCallback((submissionId: string) => {
    const found = submissionsByIdRef.current.get(submissionId);
    if (found) setSelectedSub(found);
  }, []);

  // Filtered and sorted students list
  const filteredStudentSummaries = React.useMemo(() => {
    let result = studentSummaries.filter(stu => {
      const q = searchQuery.toLowerCase().trim();
      const rosterCode = getStudentRosterBlindCode(stu.email || stu.key).toLowerCase();
      const matchesSubCode = stu.submissions.some(s => getSubmissionBlindCode(s).toLowerCase().includes(q));
      const matchesSearch = !q || (blindGradingMode
        ? rosterCode.includes(q) ||
          matchesSubCode ||
          stu.uniquePins.some(p => p.toLowerCase().includes(q))
        : stu.name.toLowerCase().includes(q) ||
          stu.email.toLowerCase().includes(q) ||
          rosterCode.includes(q) ||
          matchesSubCode ||
          stu.uniquePins.some(p => p.toLowerCase().includes(q)));

      if (!matchesSearch) return false;
      if (filterClass !== "All") {
        const hasClassSub = stu.submissions.some(
          (s) => (submissionMetaMap.get(s.id)?.resolvedClass || resolveSubmissionClass(s)) === filterClass
        );
        if (!hasClassSub) return false;
      }
      if (filterStatus !== "all" && !stu.submissions.some((s) => matchesStatusFilter(s))) return false;
      if (filterType === "Quiz") return stu.quizCount > 0;
      if (filterType === "Workbook") return stu.workbookCount > 0;
      return true;
    });

    result.sort((a, b) => {
      if (studentSortBy === "highest_avg") {
        const avgA = a.averageGradeNumber !== null ? a.averageGradeNumber : -1;
        const avgB = b.averageGradeNumber !== null ? b.averageGradeNumber : -1;
        if (avgB !== avgA) return avgB - avgA;
        return b.totalTests - a.totalTests;
      }
      if (studentSortBy === "lowest_avg") {
        const avgA = a.averageGradeNumber !== null ? a.averageGradeNumber : 99;
        const avgB = b.averageGradeNumber !== null ? b.averageGradeNumber : 99;
        if (avgA !== avgB) return avgA - avgB;
        return b.totalTests - a.totalTests;
      }
      if (studentSortBy === "most_tests") {
        if (b.totalTests !== a.totalTests) return b.totalTests - a.totalTests;
        return blindGradingMode
          ? getStudentRosterBlindCode(a.email || a.key).localeCompare(getStudentRosterBlindCode(b.email || b.key))
          : a.name.localeCompare(b.name);
      }
      if (studentSortBy === "name_asc") {
        return blindGradingMode
          ? getStudentRosterBlindCode(a.email || a.key).localeCompare(getStudentRosterBlindCode(b.email || a.key))
          : a.name.localeCompare(b.name);
      }
      if (studentSortBy === "recent") {
        return safeTimeMs(b.latestDate) - safeTimeMs(a.latestDate);
      }
      return 0;
    });

    return result;
  }, [studentSummaries, submissionMetaMap, searchQuery, filterType, filterClass, studentSortBy, blindGradingMode, filterStatus, matchesStatusFilter]);

  // Group submissions by exam / test session (strictly scoped to selected class)
  const getSubmissionExamGroupKey = React.useCallback(
    (sub: SavedSubmission): string => {
      const pinClean = (sub.Pin || "").trim();
      const examTitle = submissionMetaMap.get(sub.id)?.examTitle || getSubmissionExamTitle(sub);
      const runId = (sub.Session_Id || "").trim();
      return pinClean
        ? `PIN_${pinClean.toUpperCase()}_${runId ? `RUN_${runId}` : fallbackRunBucket(sub, examTitle)}`
        : `NOPIN_${examTitle}_${sub.Tipo}`;
    },
    [submissionMetaMap]
  );

  const todaySubmissionsCount = React.useMemo(
    () => countTodaySubmissions(submissions),
    [submissions]
  );

  const activeLiveSessionsCount = React.useMemo(
    () => activeSessions.filter((s) => isSessionLive(s)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeSessions]
  );

  const examSummaries: ExamSummary[] = React.useMemo(() => {
    const map = new Map<string, SavedSubmission[]>();

    classScopedSubmissions.forEach(sub => {
      const key = getSubmissionExamGroupKey(sub);

      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(sub);
    });

    const list: ExamSummary[] = [];

    map.forEach((examSubs, key) => {
      // Capture oldest and latest submission chronologically
      const chronologicallySorted = [...examSubs].sort(
        (a, b) => (submissionMetaMap.get(b.id)?.timestampMs ?? 0) - (submissionMetaMap.get(a.id)?.timestampMs ?? 0)
      );
      const latestSub = chronologicallySorted[0];
      const oldestSub = chronologicallySorted[chronologicallySorted.length - 1];

      // Sort submissions by validated numeric grade descending (N.V. at bottom)
      examSubs.sort((a, b) => {
        const metaA = submissionMetaMap.get(a.id);
        const metaB = submissionMetaMap.get(b.id);
        const gradeA = metaA?.numericGrade ?? -1;
        const gradeB = metaB?.numericGrade ?? -1;
        if (gradeB !== gradeA) return gradeB - gradeA;
        return (metaB?.timestampMs ?? 0) - (metaA?.timestampMs ?? 0);
      });

      const pin = examSubs.find(s => s.Pin && s.Pin.trim())?.Pin || "";

      // Determine most descriptive title using cached meta.examTitle
      let title = "";
      for (const s of examSubs) {
        const t = s.Session_Titolo?.trim() || submissionMetaMap.get(s.id)?.examTitle || getSubmissionExamTitle(s);
        if (t && !t.startsWith("Prova con PIN") && !t.startsWith("Quiz Didattico") && !t.startsWith("Workbook Didattico")) {
          title = t;
          break;
        }
      }
      if (!title) {
        title = submissionMetaMap.get(latestSub.id)?.examTitle || getSubmissionExamTitle(latestSub);
      }

      const types = new Set(examSubs.map(s => s.Tipo));
      let tipo: "Quiz" | "Workbook" | "Misto" = "Quiz";
      if (types.has("Quiz") && types.has("Workbook")) {
        tipo = "Misto";
      } else if (types.has("Workbook")) {
        tipo = "Workbook";
      }

      let numericGradesSum = 0;
      let numericGradesCount = 0;
      let highestNumeric = -1;
      let lowestNumeric = 11;
      let highestGradeStr = "N/D";
      let lowestGradeStr = "N/D";
      let passedCount = 0;
      let failedCount = 0;
      let totalViolations = 0;

      examSubs.forEach(s => {
        const meta = submissionMetaMap.get(s.id);
        totalViolations += meta?.totalViolations ?? ((s.AntiCopia_TabSwitch || 0) + (s.AntiCopia_IncollaBloccato || 0) + (s.AntiCopia_SchermoDiviso || 0));

        const num = meta?.numericGrade ?? -1;
        if (num >= 1 && num <= 10.5) {
          numericGradesSum += num;
          numericGradesCount++;
          if (num >= 6) passedCount++;
          else failedCount++;

          if (num > highestNumeric) {
            highestNumeric = num;
            highestGradeStr = String(s.Voto_Suggerito);
          }
          if (num < lowestNumeric) {
            lowestNumeric = num;
            lowestGradeStr = String(s.Voto_Suggerito);
          }
        }
      });

      const averageGradeNumber = numericGradesCount > 0 ? numericGradesSum / numericGradesCount : null;
      const averageGradeFormatted = averageGradeNumber !== null ? formatItalianScholasticGrade(averageGradeNumber) : "N/D";
      const passRate = (passedCount + failedCount) > 0 ? Math.round((passedCount / (passedCount + failedCount)) * 100) : 0;

      list.push({
        key,
        pin: pin || "—",
        title,
        tipo,
        submissions: examSubs,
        totalStudents: examSubs.length,
        latestDate: latestSub.Timestamp,
        firstDate: oldestSub.Timestamp,
        averageGradeNumber,
        averageGradeFormatted,
        highestGrade: highestGradeStr,
        lowestGrade: lowestGradeStr,
        passedCount,
        failedCount,
        passRate,
        totalViolations
      });
    });

    return list;
  }, [classScopedSubmissions, submissionMetaMap]);

  // Filtered and sorted exams list
  const filteredExamSummaries = React.useMemo(() => {
    let result = examSummaries.filter(ex => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q || (
        ex.title.toLowerCase().includes(q) ||
        ex.pin.toLowerCase().includes(q) ||
        ex.submissions.some(s =>
          blindGradingMode
            ? getSubmissionBlindCode(s).toLowerCase().includes(q)
            : (s.Nome || "").toLowerCase().includes(q) ||
              (s.Email || "").toLowerCase().includes(q) ||
              getSubmissionBlindCode(s).toLowerCase().includes(q)
        )
      );

      if (!matchesSearch) return false;
      if (filterClass !== "All") {
        const hasClassSub = ex.submissions.some(
          (s) => (submissionMetaMap.get(s.id)?.resolvedClass || resolveSubmissionClass(s)) === filterClass
        );
        if (!hasClassSub) return false;
      }
      if (filterStatus !== "all" && !ex.submissions.some((s) => matchesStatusFilter(s))) return false;
      if (filterType === "Quiz") return ex.tipo === "Quiz" || ex.tipo === "Misto";
      if (filterType === "Workbook") return ex.tipo === "Workbook" || ex.tipo === "Misto";
      return true;
    });

    result.sort((a, b) => {
      if (examSortBy === "recent") {
        return safeTimeMs(b.latestDate) - safeTimeMs(a.latestDate);
      }
      if (examSortBy === "most_students") {
        if (b.totalStudents !== a.totalStudents) return b.totalStudents - a.totalStudents;
        return a.title.localeCompare(b.title);
      }
      if (examSortBy === "pin_asc") {
        return a.pin.localeCompare(b.pin, undefined, { numeric: true });
      }
      if (examSortBy === "highest_avg") {
        const avgA = a.averageGradeNumber ?? -1;
        const avgB = b.averageGradeNumber ?? -1;
        if (avgB !== avgA) return avgB - avgA;
        return b.totalStudents - a.totalStudents;
      }
      if (examSortBy === "highest_pass_rate") {
        if (b.passRate !== a.passRate) return b.passRate - a.passRate;
        return b.totalStudents - a.totalStudents;
      }
      return 0;
    });

    return result;
  }, [examSummaries, submissionMetaMap, searchQuery, filterType, filterClass, examSortBy, blindGradingMode, filterStatus, matchesStatusFilter]);

  // Group submissions by scholastic class (respecting type and class filters for accurate class KPIs)
  const classSummaries: ClassSummary[] = React.useMemo(() => {
    const scoped = decodedSubmissions.filter((sub) => {
      if (filterType !== "All" && sub.Tipo !== filterType) return false;
      if (filterClass !== "All") {
        const subCls = submissionMetaMap.get(sub.id)?.resolvedClass || resolveSubmissionClass(sub);
        if (subCls !== filterClass) return false;
      }
      return true;
    });
    return buildClassSummaries(scoped, {
      getNumericGrade: (sub) => submissionMetaMap.get(sub.id)?.numericGrade ?? -1,
      getExamTitle: (sub) => submissionMetaMap.get(sub.id)?.examTitle || getSubmissionExamTitle(sub),
    });
  }, [decodedSubmissions, submissionMetaMap, filterType, filterClass]);

  const filteredClassSummaries = React.useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    let result = classSummaries.filter((cls) => {
      if (filterStatus !== "all" && !cls.submissions.some((s) => matchesStatusFilter(s))) {
        return false;
      }
      if (!q) return true;
      return (
        cls.className.toLowerCase().includes(q) ||
        cls.uniquePins.some((p) => p.toLowerCase().includes(q)) ||
        cls.uniqueExamTitles.some((t) => t.toLowerCase().includes(q)) ||
        cls.submissions.some((s) =>
          blindGradingMode
            ? getSubmissionBlindCode(s).toLowerCase().includes(q)
            : (s.Nome || "").toLowerCase().includes(q) ||
              (s.Email || "").toLowerCase().includes(q) ||
              getSubmissionBlindCode(s).toLowerCase().includes(q)
        )
      );
    });

    result.sort((a, b) => {
      if (classSortBy === "highest_avg") {
        const avgA = a.averageGradeNumber ?? -1;
        const avgB = b.averageGradeNumber ?? -1;
        if (avgB !== avgA) return avgB - avgA;
        return compareClassLabels(a.className, b.className);
      }
      if (classSortBy === "lowest_avg") {
        const avgA = a.averageGradeNumber ?? 99;
        const avgB = b.averageGradeNumber ?? 99;
        if (avgA !== avgB) return avgA - avgB;
        return compareClassLabels(a.className, b.className);
      }
      if (classSortBy === "most_students") {
        if (b.uniqueStudents !== a.uniqueStudents) return b.uniqueStudents - a.uniqueStudents;
        return compareClassLabels(a.className, b.className);
      }
      if (classSortBy === "most_submissions") {
        if (b.totalSubmissions !== a.totalSubmissions) return b.totalSubmissions - a.totalSubmissions;
        return compareClassLabels(a.className, b.className);
      }
      return compareClassLabels(a.className, b.className);
    });

    return result;
  }, [classSummaries, searchQuery, classSortBy, blindGradingMode, filterStatus, matchesStatusFilter]);

  const expandAllExams = () => {
    setExpandedExamKeys(new Set(filteredExamSummaries.map(e => e.key)));
  };

  const collapseAllExams = () => {
    setExpandedExamKeys(new Set());
  };

  const expandAllClasses = () => {
    setExpandedClassKeys(new Set(filteredClassSummaries.map(c => c.className)));
  };

  const collapseAllClasses = () => {
    setExpandedClassKeys(new Set());
  };

  // Auto-expand matching exam/class cards when the teacher filters to pending N.V. so no proof stays hidden
  useEffect(() => {
    if (filterStatus !== "pending_nv") return;
    if (filteredExamSummaries.length > 0 && filteredExamSummaries.length <= 12) {
      setExpandedExamKeys(new Set(filteredExamSummaries.map((e) => e.key)));
    }
    if (filteredClassSummaries.length > 0 && filteredClassSummaries.length <= 12) {
      setExpandedClassKeys(new Set(filteredClassSummaries.map((c) => c.className)));
    }
  }, [filterStatus, filteredExamSummaries, filteredClassSummaries]);

  const latestLoadActiveSessionsRef = useRef(handleLoadActiveSessions);
  latestLoadActiveSessionsRef.current = handleLoadActiveSessions;
  const latestRecalculateGradeRef = useRef(handleRecalculateGrade);
  latestRecalculateGradeRef.current = handleRecalculateGrade;
  const latestDeleteSubmissionRef = useRef(handleDeleteSubmissionDirectly);
  latestDeleteSubmissionRef.current = handleDeleteSubmissionDirectly;

  const handleSummarySelectPendingNv = React.useCallback(() => {
    setDashboardTab("grouped_exams");
    setSubmissionViewMode("by_exam");
    setFilterStatus((prev) => (prev === "pending_nv" ? "all" : "pending_nv"));
    submissionsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const handleSummarySelectUnvalidated = React.useCallback(() => {
    setDashboardTab("grouped_exams");
    setSubmissionViewMode("by_exam");
    setFilterStatus((prev) => (prev === "unvalidated" ? "all" : "unvalidated"));
    submissionsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const handleSummarySelectViolations = React.useCallback(() => {
    setDashboardTab("submissions");
    setSubmissionViewMode("chronological");
    setChronologicalSortBy("violations_desc");
    setFilterStatus((prev) => (prev === "violations" ? "all" : "violations"));
    submissionsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const handleSummarySelectTodayOrLive = React.useCallback(() => {
    if (activeLiveSessionsCount > 0) {
      setDashboardTab("live_monitor");
      void latestLoadActiveSessionsRef.current(false);
    } else {
      setDashboardTab("grouped_exams");
      setSubmissionViewMode("by_exam");
      setFilterStatus("all");
      setExamSortBy("recent");
    }
    submissionsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeLiveSessionsCount]);

  const handleTableRecalculateGrade = React.useCallback((sub: SavedSubmission) => {
    void latestRecalculateGradeRef.current(sub);
  }, []);

  const handleTableInspectSubmission = React.useCallback((sub: SavedSubmission) => {
    setSpeedGraderScopeIds(null);
    setSelectedSub(sub);
  }, []);

  const handleTablePrintSubmission = React.useCallback((sub: SavedSubmission) => {
    setPrintableSub(sub);
    setShowPrintModal(true);
  }, []);

  const handleTableDeleteSubmission = React.useCallback((id: string) => {
    void latestDeleteSubmissionRef.current(id);
  }, []);

  return (
    <div className="space-y-6 text-left animate-fadeIn">
      {/* Header banner */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-[#131820] p-5 sm:p-6 rounded-2xl border border-[#DCE2EC] dark:border-white/[0.08]">
        <div>
          <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-[#F3F5F8] tracking-tight">
            Dashboard Docente
          </h2>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 dark:text-[#8E9AAE] mt-1">
            <span>Configurazione verifiche, convalida voti e monitoraggio di classe</span>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <span className="font-mono tabular-nums text-blue-700 dark:text-blue-300 font-medium">
              {submissions.length} elaborati
            </span>
            {activeLiveSessionsCount > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-300 font-medium">
                  {activeLiveSessionsCount} {activeLiveSessionsCount === 1 ? "sessione live" : "sessioni live"}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowZeroPiiModal(true)}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer border whitespace-nowrap shrink-0 ${
              zeroPiiDecodedCount > 0
                ? "bg-blue-500/15 hover:bg-blue-500/25 text-blue-800 dark:text-blue-200 border-blue-500/35"
                : zeroPiiSubmissionsCount > 0
                ? "bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 border-amber-500/35"
                : "bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-blue-700 dark:text-blue-300 border-blue-500/25"
            }`}
            title="Gestisci codici anonimi di classe e file chiave cifrato locale (Pseudonimizzazione D.M. 215/2026)"
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span>
              {zeroPiiDecodedCount > 0
                ? `Pseudonimizzazione attiva (${zeroPiiDecodedCount})`
                : zeroPiiSubmissionsCount > 0
                ? `Carica chiave Pseudonimizzazione (${zeroPiiSubmissionsCount})`
                : "Registri Pseudonimizzazione"}
            </span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] font-semibold hover:text-slate-900 dark:hover:text-white rounded-xl text-xs transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Area Studente</span>
          </button>
        </div>
      </div>

      {firestoreQuotaBanner && (
        <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-500/40 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-100">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-800 dark:text-amber-200">Quota gratuita giornaliera del database temporaneamente esaurita</p>
              <p className="text-amber-900 dark:text-amber-100/85 leading-relaxed">{firestoreQuotaBanner}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={FIRESTORE_QUOTA_UPGRADE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-900 dark:text-amber-100 font-semibold transition-colors"
            >
              Gestisci database
            </a>
            <button
              type="button"
              onClick={() => setFirestoreQuotaBanner(null)}
              className="p-1.5 rounded-xl bg-white/90 dark:bg-[#131820]/60 hover:bg-slate-200/80 dark:hover:bg-[#1B222D] text-amber-800/90 dark:text-amber-200/80 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              aria-label="Chiudi avviso quota"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Quick daily action summary bar ("Da fare oggi") */}
      <TeacherActionSummaryBar
        pendingNvCount={statusCounts.pendingNv}
        unvalidatedCount={statusCounts.unvalidated}
        violationsCount={statusCounts.violations}
        todaySubmissionsCount={todaySubmissionsCount}
        activeLiveSessionsCount={activeLiveSessionsCount}
        totalSubmissionsCount={submissions.length}
        activeFilterStatus={filterStatus}
        onSelectPendingNv={handleSummarySelectPendingNv}
        onSelectUnvalidated={handleSummarySelectUnvalidated}
        onSelectViolations={handleSummarySelectViolations}
        onSelectTodayOrLive={handleSummarySelectTodayOrLive}
      />

      <div className="flex flex-col gap-6">
        
        {/* Full-width block: Controls & Setup */}
        <div className="space-y-6">
          
          {/* Section: Architectural Drafting Workbench — Session Creation */}
          <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-5 sm:p-6 rounded-2xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200/90 dark:border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-[#4338CA] dark:text-[#818CF8]">01</span>
                <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F3F5F8] tracking-tight">
                  Configurazione e attivazione sessione live
                </h3>
              </div>
              <div className="flex items-center gap-2 text-xs text-blue-700 dark:text-blue-300 font-medium">
                <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>Protezione anti-copia unificata attiva</span>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 text-xs items-start">
              {/* Left Column: Identity, Schedule & Quick Generators */}
              <div className="xl:col-span-5 space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-[#A3AFBF]">
                    Materia o titolo verifica
                  </label>
                  <input
                    type="text"
                    placeholder="es. Verifica di Storia — Il Novecento"
                    value={materia}
                    onChange={(e) => setMateria(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400/70 rounded-xl text-slate-900 dark:text-[#F3F5F8] placeholder-[#5F6C82] outline-none font-semibold transition-colors"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-medium text-slate-600 dark:text-[#A3AFBF]">
                        PIN identificativo
                      </label>
                      {pin.trim() && (
                        <div className="inline-flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={(e) => handleCopyPin(pin.trim().toUpperCase(), e)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:text-blue-800 dark:hover:text-blue-200 transition-colors cursor-pointer"
                            title="Copia il PIN negli appunti per condividerlo in aula"
                          >
                            {copiedExamPin === pin.trim().toUpperCase() ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-700 dark:text-emerald-300">Copiato</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copia PIN</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleCopyPinLink(pin.trim().toUpperCase(), e)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-[#A3AFBF] hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
                            title="Copia il link diretto con PIN precompilato per Classroom o chat"
                          >
                            {copiedExamPinLink === pin.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 32) ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-700 dark:text-emerald-300">Link copiato</span>
                              </>
                            ) : (
                              <>
                                <Link2 className="w-3 h-3" />
                                <span>Copia link</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="es. 3A12"
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400/70 rounded-xl text-slate-900 dark:text-[#F3F5F8] placeholder-[#5F6C82] outline-none uppercase tracking-wider font-mono font-bold transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-600 dark:text-[#A3AFBF]">
                      Classi ammesse (opzionale)
                    </label>
                    <input
                      type="text"
                      list="ea-class-suggestions"
                      placeholder="es. 3A oppure 3A, 3B"
                      value={targetClass}
                      onChange={(e) => setTargetClass(e.target.value)}
                      maxLength={120}
                      className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400/70 rounded-xl text-slate-900 dark:text-[#F3F5F8] placeholder-[#5F6C82] outline-none uppercase tracking-wider font-mono font-bold transition-colors"
                    />
                    <datalist id="ea-class-suggestions">
                      {normalizedClassSuggestions.map((cls) => (
                        <option key={cls} value={cls} />
                      ))}
                    </datalist>
                    {parseAllowedClassList(targetClass).length > 0 && (
                      <label className="flex items-center gap-1.5 text-[11px] text-blue-700 dark:text-blue-300 cursor-pointer pt-1 select-none">
                        <input
                          type="checkbox"
                          checked={restrictToAllowedClasses}
                          onChange={(e) => setRestrictToAllowedClasses(e.target.checked)}
                          className="rounded accent-blue-500 cursor-pointer"
                        />
                        <span>
                          Vincola solo a:{" "}
                          <strong className="font-mono">{parseAllowedClassList(targetClass).join(", ")}</strong>
                        </span>
                      </label>
                    )}
                  </div>
                </div>

                {/* Schedule / Expiry Box */}
                <div className="space-y-2.5 bg-slate-100 dark:bg-[#0C0F14] p-4 rounded-xl border border-[#DCE2EC] dark:border-white/[0.08]">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                      <span>Orario scadenza sessione</span>
                    </label>
                    {expiryTime && (
                      <span className="text-xs font-mono text-[#4338CA] dark:text-[#818CF8] font-semibold tabular-nums">
                        Scade alle {expiryTime}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        ref={timeInputRef}
                        type="time"
                        value={expiryTime}
                        onChange={(e) => {
                          setIsExpiryCustom(true);
                          setExpiryTime(e.target.value);
                        }}
                        className="w-full px-3 py-2 bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400/70 rounded-xl text-slate-900 dark:text-[#F3F5F8] font-mono text-sm font-bold tabular-nums outline-none transition-colors dark:[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer dark:[&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-85"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (timeInputRef.current) {
                          try {
                            if ('showPicker' in timeInputRef.current) {
                              (timeInputRef.current as any).showPicker();
                            } else {
                              timeInputRef.current.focus();
                            }
                          } catch (e) {
                            timeInputRef.current.focus();
                          }
                        }
                      }}
                      className="px-3 py-2 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.1] rounded-xl text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                      title="Apri selettore orario"
                    >
                      <Clock className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
                      <span>Seleziona ora</span>
                    </button>
                  </div>

                  {/* Quick Time Presets */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[11px] text-slate-500 dark:text-[#6F7B91] mr-1">Durata:</span>
                    {[
                      { label: "+30m", mins: 30 },
                      { label: "+1h", mins: 60 },
                      { label: "+2h", mins: 120 },
                      { label: "+3h", mins: 180 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          const now = new Date();
                          now.setMinutes(now.getMinutes() + preset.mins);
                          const hours = String(now.getHours()).padStart(2, "0");
                          const minutes = String(now.getMinutes()).padStart(2, "0");
                          setIsExpiryCustom(true);
                          setExpiryTime(`${hours}:${minutes}`);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#131820] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] text-[11px] font-mono font-medium text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setIsExpiryCustom(false);
                        setExpiryTime(getCurrentTimeHHMM());
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ml-auto ${
                        !isExpiryCustom
                          ? "bg-blue-500/15 border-blue-500/35 text-blue-700 dark:text-blue-300"
                          : "bg-white dark:bg-[#131820] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      Ora attuale
                    </button>
                  </div>
                </div>

                {/* Source Creation Strip */}
                <div className="p-4 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8]">
                      Sorgente rapida verifica
                    </span>
                    <span className="text-[11px] font-mono text-[#4338CA] dark:text-[#818CF8]">
                      Quiz · Workbook
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-relaxed">
                    Genera una verifica completa da argomento, testo, PDF o trascrizione video, oppure importa direttamente da Google Moduli.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAiModal(true)}
                      className="py-2.5 px-3 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-blue-500/35 text-blue-800 dark:text-blue-200 font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                      <span>Crea con IA</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowFormsModal(true)}
                      className="py-2.5 px-3 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.1] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <FileUp className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
                      <span>Google Moduli</span>
                    </button>
                  </div>
                </div>

                {/* Primary Session Activation CTA */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleActivateSession}
                    className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Avvia sessione live</span>
                  </button>

                  {pinStatus && (
                    <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-[#C6D0DF]">
                      {pinStatus}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: JSON Editor, Pedagogical Controls & Extensions */}
              <div className="xl:col-span-7 space-y-4">

              <div className="space-y-3">
                <div className="flex justify-between items-center gap-2 flex-wrap">
                  <label className="text-xs font-medium text-slate-600 dark:text-[#A3AFBF]">
                    Struttura verifica (JSON)
                  </label>
                  <div className="flex items-center gap-3 flex-wrap">
                    {jsonText.trim() && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const parsed = safeParseJson(jsonText);
                            if (!parsed) {
                              showNotify("error", "Correggi prima la sintassi JSON della verifica.");
                              return;
                            }
                            setShowPreviewModal(true);
                          }}
                          title="Simula la visualizzazione dello studente (con toggle soluzioni docente e modalità BES)"
                          className="text-[11px] text-sky-700 dark:text-sky-300 hover:text-sky-800 dark:hover:text-sky-200 font-medium flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Anteprima</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const parsed = safeParseJson(jsonText);
                            if (!parsed) {
                              showNotify("error", "Correggi prima la sintassi JSON della verifica.");
                              return;
                            }
                            try {
                              const { exportBlankExamPaperPdf } = await import("../utils/pdfExport");
                              await exportBlankExamPaperPdf(parsed, {
                                title: materia.trim() || parsed.title || "Verifica",
                                trackLabel: mixFilaAB ? "Fila A" : undefined,
                                includeTeacherKeyPage: true,
                              });
                              showNotify("success", "Traccia cartacea A4 esportata in PDF!");
                            } catch (err: any) {
                              showNotify("error", err?.message || "Errore durante l'esportazione PDF.");
                            }
                          }}
                          title="Esporta traccia cartacea A4 pronta da stampare (con chiave docente separata)"
                          className="text-[11px] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white font-medium flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>PDF A4</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadTextFile(libraryFilename(materia || "verifica_esame"), jsonText)}
                          title="Scarica il file JSON aggiornato sul tuo computer"
                          className="text-[11px] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white font-medium flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>JSON</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveToLibrary("Editor")}
                          disabled={librarySaving}
                          title="Salva questa verifica nella libreria per riusarla con altre classi"
                          className="text-[11px] text-blue-700 dark:text-blue-300 hover:text-blue-800 dark:hover:text-blue-200 font-semibold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>{librarySaving ? "Salvataggio..." : "Salva in libreria"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAutoCorrect(true)}
                          title="Verifica e correggi automaticamente la struttura del file JSON"
                          className="text-[11px] text-[#4338CA] dark:text-[#818CF8] hover:text-amber-700 dark:hover:text-amber-300 font-medium flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>Correggi</span>
                        </button>
                      </>
                    )}
                    <label className="cursor-pointer text-[11px] text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium">
                      Sfoglia...
                      <input
                        type="file"
                        accept=".json"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
                <textarea
                  aria-label="Struttura JSON della verifica"
                  placeholder="Incolla qui la struttura JSON dell'esame, caricala dalla libreria oppure sfoglia un file..."
                  value={jsonText}
                  onChange={(e) => { setJsonText(e.target.value); validateExamJSON(e.target.value); }}
                  className="w-full min-h-[150px] p-3 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] rounded-xl text-slate-900 dark:text-[#E6ECF2] placeholder-[#5F6C82] text-[11px] font-mono outline-none focus:border-blue-400/70 transition-colors"
                />

                {/* Uniform Architectural Session Controls Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {/* Anti-cheat Question & Option Randomization Toggle */}
                <label className={`flex items-start gap-2.5 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl cursor-pointer transition-colors ${
                  randomizeQuestions ? "border-blue-500/35" : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
                }`}>
                  <input
                    type="checkbox"
                    checked={randomizeQuestions}
                    onChange={(e) => setRandomizeQuestions(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-blue-500 rounded cursor-pointer shrink-0"
                  />
                  <div className="text-left">
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
                      <Shuffle className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                      <span>Randomizza domande e opzioni</span>
                    </span>
                    <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
                      Mescola l&apos;ordine dei quesiti per ogni banco mantenendo intatta la correzione.
                    </p>
                  </div>
                </label>

                {/* Deferred Solutions Release Toggle */}
                <div className={`p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl space-y-2 text-left transition-colors ${
                  deferSolutions ? "border-[#818CF8]/45" : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
                }`}>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deferSolutions}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setDeferSolutions(checked);
                        if (!checked) {
                          setEnforceMinSubmitTime(false);
                        }
                      }}
                      className="w-4 h-4 mt-0.5 accent-amber-500 rounded cursor-pointer shrink-0"
                    />
                    <div className="text-left">
                      <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
                        <span>Rilascio differito soluzioni</span>
                      </span>
                      <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
                        Nasconde risposte esatte e spiegazioni finché non le sblocchi dal Monitor d&apos;Aula.
                      </p>
                    </div>
                  </label>
                  {deferSolutions && (
                    <label className="flex items-start gap-2 pl-6 pt-2 border-t border-slate-200/80 dark:border-white/[0.06] cursor-pointer text-[11px] text-slate-700 dark:text-[#C6D0DF]">
                      <input
                        type="checkbox"
                        checked={autoReleaseSolutions}
                        onChange={(e) => setAutoReleaseSolutions(e.target.checked)}
                        className="w-3.5 h-3.5 mt-0.5 accent-amber-500 rounded cursor-pointer shrink-0"
                      />
                      <span>
                        Pubblica automaticamente allo scadere del tempo (attende eventuali proroghe BES)
                      </span>
                    </label>
                  )}
                </div>

                {/* Early Submit 70% Minimum Exam-Time Gate Toggle */}
                <label className={`md:col-span-2 flex items-start gap-2.5 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl cursor-pointer transition-colors ${
                  enforceMinSubmitTime ? "border-[#818CF8]/45" : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
                }`}>
                  <input
                    type="checkbox"
                    checked={enforceMinSubmitTime}
                    onChange={(e) => setEnforceMinSubmitTime(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-amber-500 rounded cursor-pointer shrink-0"
                  />
                  <div className="text-left">
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
                      <span>Blocca consegna anticipata (attesa 70% del tempo)</span>
                    </span>
                    <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
                      Se attivo, gli studenti possono inviare la prova solo dopo il 70% del tempo previsto. Se disattivo, la consegna è sempre libera fin da subito (modificabile anche dal Monitor d&apos;Aula).
                    </p>
                  </div>
                </label>

                {/* D.M. 215/2026 & EU AI Act Control: Disable AI grading on open-ended answers */}
                <label className={`flex items-start gap-2.5 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl cursor-pointer transition-colors ${
                  disableAiOpenGrading ? "border-[#818CF8]/45" : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
                }`}>
                  <input
                    type="checkbox"
                    checked={disableAiOpenGrading}
                    onChange={(e) => setDisableAiOpenGrading(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-amber-500 rounded cursor-pointer shrink-0"
                  />
                  <div className="text-left">
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
                      <span>Valutazione senza IA (D.M. 215/2026)</span>
                    </span>
                    <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
                      Valuta solo i quesiti oggettivi e lascia le risposte aperte alla correzione manuale del docente.
                    </p>
                  </div>
                </label>

                {/* Optional AI Recovery Plan Toggle ("Docenza Tutor", default OFF) */}
                <label className={`flex items-start gap-2.5 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl cursor-pointer transition-colors ${
                  allowRecoveryPlan ? "border-blue-500/35" : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
                }`}>
                  <input
                    type="checkbox"
                    checked={allowRecoveryPlan}
                    onChange={(e) => setAllowRecoveryPlan(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-blue-500 rounded cursor-pointer shrink-0"
                  />
                  <div className="text-left">
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
                      <GraduationCap className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                      <span>Piano di recupero IA (Docenza Tutor)</span>
                    </span>
                    <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
                      Consente agli studenti di generare un piano di ripasso personalizzato a fine prova.
                    </p>
                  </div>
                </label>

                {/* D.M. 215/2026 Point 1: Optional per-class Zero-PII Two-Domain Mode */}
                <div className={`md:col-span-2 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl space-y-2 transition-colors ${
                  zeroPiiMode ? "border-blue-500/45 bg-blue-500/[0.04]" : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
                }`}>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={zeroPiiMode}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setZeroPiiMode(checked);
                        try {
                          localStorage.setItem("ea_teacher_zero_pii_pref", String(checked));
                        } catch {}
                      }}
                      className="w-4 h-4 mt-0.5 accent-blue-500 rounded cursor-pointer shrink-0"
                    />
                    <div className="text-left">
                      <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5 flex-wrap">
                        <KeyRound className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                        <span>Modalità Pseudonimizzazione per questa classe (solo codice anonimo)</span>
                      </span>
                      <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
                        Gli studenti entrano solo con PIN e codice assegnato (es. <code className="font-mono text-blue-700 dark:text-blue-300">3B-02</code>): zero nomi ed email sul cloud. La decodifica resta cifrata solo sul tuo PC.
                      </p>
                    </div>
                  </label>
                  {zeroPiiMode && (() => {
                    const sortedLocalRosters = sortZeroPiiRostersByClass(zeroPiiRosters).filter(
                      (r) => (r.entries?.length || 0) > 0
                    );
                    const targetClasses = parseAllowedClassList(targetClass);
                    const rosterByClass = new Map<string, ZeroPiiClassRoster>(
                      sortedLocalRosters.map((r) => [normalizeClassLabel(r.className), r])
                    );
                    const missingClasses = targetClasses.filter((cls) => {
                      const found = rosterByClass.get(cls);
                      return !found || (found.entries?.length || 0) === 0;
                    });
                    const readyCount = targetClasses.reduce(
                      (acc, cls) => acc + (rosterByClass.get(cls)?.entries?.length || 0),
                      0
                    );
                    const firstMissingClass = missingClasses[0] || "";
                    const toggleTargetRosterClass = (cls: string) => {
                      const norm = normalizeClassLabel(cls);
                      if (!norm) return;
                      const current = parseAllowedClassList(targetClass);
                      const next = current.includes(norm)
                        ? current.filter((c) => c !== norm)
                        : [...current, norm];
                      setTargetClass(next.join(", "));
                    };
                    return (
                      <div className="pl-6 space-y-2.5 pt-2 border-t border-slate-200/90 dark:border-white/[0.07] text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {targetClasses.length > 0 && missingClasses.length > 0 ? (
                            <span className="text-amber-700 dark:text-amber-300 font-medium">
                              Manca il registro di pseudonimizzazione locale per: <b className="font-mono">{missingClasses.join(", ")}</b> — crea i codici prima di avviare la prova.
                            </span>
                          ) : targetClasses.length > 0 ? (
                            <span className="text-blue-700 dark:text-blue-300/95">
                              Registro pronto per <b className="font-mono">{targetClasses.join(", ")}</b> ({readyCount} codici pronti in locale).
                            </span>
                          ) : zeroPiiDecodedCount > 0 ? (
                            <span className="text-blue-700 dark:text-blue-300/90">
                              Chiave locale attiva: {sortedLocalRosters.length} classi ({zeroPiiDecodedCount} codici pronti). Seleziona una classe qui sotto:
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-300/90">
                              Genera o carica prima i codici della classe per stampare i talloncini.
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setZeroPiiModalClassHint(firstMissingClass);
                              setShowZeroPiiModal(true);
                            }}
                            className={`px-3 py-1.5 rounded-lg font-semibold text-[11px] cursor-pointer transition-colors border ${
                              missingClasses.length > 0
                                ? "bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 border-amber-500/35"
                                : "bg-blue-500/15 hover:bg-blue-500/25 text-blue-800 dark:text-blue-200 border-blue-500/35"
                            }`}
                          >
                            {firstMissingClass ? `Crea registro per ${firstMissingClass}` : "Registri e talloncini Pseudonimizzazione"}
                          </button>
                        </div>
                        {sortedLocalRosters.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#6F7B91] mr-0.5">
                              Seleziona classe:
                            </span>
                            {sortedLocalRosters.map((r) => {
                              const cls = normalizeClassLabel(r.className);
                              const isSelected = targetClasses.includes(cls);
                              return (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() => toggleTargetRosterClass(cls)}
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                                    isSelected
                                      ? "bg-blue-500 text-white border-blue-400"
                                      : "bg-white dark:bg-[#131820] text-slate-600 dark:text-[#A3AFBF] border-[#DCE2EC] dark:border-white/[0.08] hover:border-blue-500/35 hover:text-slate-900 dark:hover:text-white"
                                  }`}
                                  title={
                                    isSelected
                                      ? `Rimuovi ${cls} dalle classi ammesse`
                                      : `Aggiungi ${cls} (${r.entries.length} alunni) alle classi ammesse`
                                  }
                                >
                                  {cls}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* BES / DSA Session Inclusivity Controls */}
                <div className="md:col-span-2 p-3 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl space-y-2.5 text-left">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8]">
                      Strumenti didattici BES / DSA (sessione)
                    </span>
                    <div className="flex items-center gap-1">
                      {([0, 25, 50] as const).map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setBesExtraTimePercent(pct)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold cursor-pointer border transition-colors ${
                            besExtraTimePercent === pct
                              ? "bg-slate-200/80 dark:bg-[#242D3B] border-blue-500/40 text-blue-700 dark:text-blue-300"
                              : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white"
                          }`}
                        >
                          {pct === 0 ? "Tempo std" : `+${pct}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <label className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-[#131820] border border-slate-200/90 dark:border-white/[0.07] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={besReduceDistractors}
                        onChange={(e) => setBesReduceDistractors(e.target.checked)}
                        className="w-3.5 h-3.5 accent-blue-500 rounded cursor-pointer shrink-0"
                      />
                      <span className="text-slate-700 dark:text-[#C6D0DF] text-[11px] font-medium">Riduci distrattori crocette (4 → 3)</span>
                    </label>
                    <label className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-[#131820] border border-slate-200/90 dark:border-white/[0.07] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={besAutoOpenBar}
                        onChange={(e) => setBesAutoOpenBar(e.target.checked)}
                        className="w-3.5 h-3.5 accent-blue-500 rounded cursor-pointer shrink-0"
                      />
                      <span className="text-slate-700 dark:text-[#C6D0DF] text-[11px] font-medium">Apri barra leggibilità all&apos;avvio</span>
                    </label>
                  </div>
                </div>

                {/* Optional Question Read-Aloud Toggle (High-Quality Neural Voice for BES/DSA) */}
                <div className={`md:col-span-2 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl space-y-2 transition-colors ${
                  allowQuestionReadAloud ? "border-blue-500/35" : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
                }`}>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowQuestionReadAloud}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setAllowQuestionReadAloud(checked);
                        if (!checked && previewVoiceState !== "idle") stopVoicePreview();
                      }}
                      className="w-4 h-4 mt-0.5 accent-blue-500 rounded cursor-pointer shrink-0"
                    />
                    <div className="text-left">
                      <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                        <span>Lettura vocale domande (voce naturale HD)</span>
                      </span>
                      <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
                        Mostra il pulsante «Ascolta» su domande, sintesi e glossario (attivabile anche dal vivo).
                      </p>
                    </div>
                  </label>
                  {allowQuestionReadAloud && (
                    <div className="pt-2 border-t border-slate-200/90 dark:border-white/[0.07] flex items-center justify-between flex-wrap gap-2 text-[11px] pl-6">
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-600 dark:text-[#8E9AAE]">Voce:</span>
                        {TTS_VOICE_OPTIONS.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              setPreviewVoiceName(v.id);
                              if (previewVoiceState !== "idle") stopVoicePreview();
                            }}
                            className={`px-2 py-0.5 rounded-lg border font-medium cursor-pointer transition-colors ${
                              previewVoiceName === v.id
                                ? "bg-slate-200/80 dark:bg-[#242D3B] border-blue-500/40 text-blue-700 dark:text-blue-300"
                                : "bg-white dark:bg-[#131820] border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white"
                            }`}
                          >
                            {v.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handlePreviewReadAloudVoice(previewVoiceName)}
                        className={`px-2.5 py-1 rounded-lg border font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          previewVoiceState !== "idle"
                            ? "bg-amber-500/15 border-amber-400/40 text-amber-800 dark:text-amber-200"
                            : "bg-slate-100 dark:bg-[#1B222D] border-blue-500/35 text-blue-800 dark:text-blue-200 hover:bg-slate-200/80 dark:hover:bg-[#242D3B]"
                        }`}
                        title="Ascolta un breve esempio della voce naturale ad alta qualità"
                      >
                        {previewVoiceState === "loading" ? (
                          <RefreshCw className="w-3 h-3 animate-spin" />
                        ) : previewVoiceState === "playing" ? (
                          <Square className="w-3 h-3 fill-current" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                        <span>
                          {previewVoiceState === "loading"
                            ? "Generazione..."
                            : previewVoiceState === "playing"
                            ? "Ferma prova"
                            : "Prova voce"}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Mixed Fila A / Fila B under Single PIN */}
                <div className={`md:col-span-2 p-3 bg-slate-100 dark:bg-[#0C0F14] border rounded-xl space-y-2.5 text-left transition-colors ${
                  mixFilaAB ? "border-[#818CF8]/45" : "border-[#DCE2EC] dark:border-white/[0.08] hover:border-white/[0.15]"
                }`}>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mixFilaAB}
                      onChange={(e) => setMixFilaAB(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-amber-500 rounded cursor-pointer shrink-0"
                    />
                    <div>
                      <span className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
                        <span>Fila A / Fila B mista sotto un solo PIN</span>
                      </span>
                      <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-snug mt-0.5">
                        Assegna automaticamente in modo alternato la traccia A e la variante B ai banchi con lo stesso PIN.
                      </p>
                    </div>
                  </label>

                  {mixFilaAB && (
                    <div className="pt-2 border-t border-slate-200/90 dark:border-white/[0.07] space-y-2 text-[11px] pl-6">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={generatingFilaB || !jsonText.trim()}
                          onClick={async () => {
                            if (generatingFilaB || !jsonText.trim()) return;
                            setGeneratingFilaB(true);
                            try {
                              const resp = await fetchWithAuthRetry(
                                "/api/generate-variant",
                                {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ examJson: jsonText, title: materia.trim() || undefined }),
                                },
                                getAuthHeaders,
                                75_000
                              );
                              const data = await resp.json().catch(() => ({}));
                              if (!resp.ok || data?.error || !data?.formattedJson) {
                                throw new Error(data?.details || data?.error || "Errore generazione Fila B.");
                              }
                              setFilaBExamJson(data.formattedJson);
                              setFilaBTitle(data.title || `${materia.trim() || "Verifica"} (Fila B)`);
                              showNotify("success", "Variante Fila B generata e agganciata alla sessione!");
                            } catch (err: any) {
                              showNotify("error", err?.message || "Impossibile generare la Fila B.");
                            } finally {
                              setGeneratingFilaB(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#818CF8]/40 disabled:opacity-40 text-[#4338CA] dark:text-[#818CF8] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          {generatingFilaB ? (
                            <>
                              <RefreshCw className="w-3 h-3 animate-spin" />
                              <span>Generazione Fila B...</span>
                            </>
                          ) : (
                            <>
                              <Wand2 className="w-3 h-3" />
                              <span>{filaBExamJson ? "Rigenera Fila B" : "Genera Fila B con IA"}</span>
                            </>
                          )}
                        </button>

                        {library.length > 0 && (
                          <select
                            aria-label="Carica una verifica dalla libreria come Fila B"
                            value=""
                            onChange={async (e) => {
                              const picked = library.find((it) => it.id === e.target.value);
                              if (picked) {
                                const effectiveEmail = user?.email || "docente_sandbox@scuola.it";
                                const fullJson = await loadLibraryExamBody(effectiveEmail, picked);
                                setFilaBExamJson(fullJson);
                                setFilaBTitle(picked.title);
                              }
                            }}
                            className="flex-1 min-w-[160px] p-1.5 bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-lg text-slate-700 dark:text-[#C6D0DF] outline-none"
                          >
                            <option value="">Oppure scegli Fila B da libreria...</option>
                            {library.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.title} ({it.examType})
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      {filaBExamJson ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-blue-700 dark:text-blue-300 font-medium flex items-center gap-1.5">
                            <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Fila B pronta: {filaBTitle || "Variante personalizzata"}</span>
                          </p>
                          <button
                            type="button"
                            onClick={async () => {
                              const parsedB = safeParseJson(filaBExamJson);
                              if (!parsedB) {
                                showNotify("error", "Struttura Fila B non valida per l'esportazione.");
                                return;
                              }
                              try {
                                const { exportBlankExamPaperPdf } = await import("../utils/pdfExport");
                                await exportBlankExamPaperPdf(parsedB, {
                                  title: filaBTitle || materia.trim() || "Verifica",
                                  trackLabel: "Fila B",
                                  includeTeacherKeyPage: true,
                                });
                                showNotify("success", "Traccia Fila B esportata in PDF!");
                              } catch (err: any) {
                                showNotify("error", err?.message || "Errore esportazione Fila B.");
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.1] text-slate-700 dark:text-[#C6D0DF] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Printer className="w-3 h-3" />
                            <span>PDF Fila B</span>
                          </button>
                        </div>
                      ) : (
                        <p className="text-slate-600 dark:text-[#8E9AAE]">
                          Nessuna Fila B collegata: genera una variante o seleziona una traccia dalla libreria.
                        </p>
                      )}
                    </div>
                  )}
                </div>
                </div>

                {/* Validation Error Message */}
                {validationError && (
                  <div className="space-y-2">
                    <p className="p-2.5 rounded-lg bg-red-500/5 text-red-700 dark:text-red-400 border border-red-500/10 text-[11px] flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{validationError}</span>
                    </p>

                    {/* Automatic correction card when unrecognized structure or repairable syntax detected */}
                    {(canAutoRepair || validationError.includes("Struttura non riconosciuta") || validationError.includes("Mancano 'sections'")) && (
                      <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-left space-y-2.5 shadow-sm">
                        <div className="flex items-start gap-2">
                          <Wand2 className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                              Correzione Automatica Struttura Disponibile (con Avviso)
                            </p>
                            <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">
                              Rilevata struttura non standard (ad es. lista di domande senza 'sections' o 'multipleChoice', chiavi in italiano o campi da normalizzare). Clicca in basso per adattare e correggere istantaneamente l'esame nel formato ufficiale.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAutoCorrect(true)}
                          className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-400 text-[#0C0F14] font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          Correggi e adatta automaticamente la struttura (con avviso)
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Auto-Correction Applied Notice Banner */}
                {autoCorrectionNotice && (() => {
                  const hasKeyWarnings =
                    Array.isArray(autoCorrectionNotice.warnings) && autoCorrectionNotice.warnings.length > 0;
                  return (
                    <div
                      className={`p-3.5 rounded-xl text-left space-y-2.5 shadow-md border ${
                        hasKeyWarnings
                          ? "bg-amber-50/90 dark:bg-amber-950/40 border-amber-500/40"
                          : "bg-blue-50/90 dark:bg-blue-950/40 border-blue-500/30"
                      }`}
                    >
                      <div
                        className={`flex items-start justify-between gap-2 pb-2 border-b ${
                          hasKeyWarnings ? "border-amber-500/20" : "border-blue-500/15"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <div
                            className={`p-1 rounded-md ${
                              hasKeyWarnings
                                ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                                : "bg-blue-500/20 text-blue-700 dark:text-blue-400"
                            }`}
                          >
                            {hasKeyWarnings ? (
                              <AlertCircle className="w-4 h-4" />
                            ) : (
                              <CheckCircle className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-xs font-bold ${
                                  hasKeyWarnings ? "text-amber-700 dark:text-amber-300" : "text-blue-700 dark:text-blue-300"
                                }`}
                              >
                                {hasKeyWarnings
                                  ? "Correzione Applicata — Verifica Chiavi Richiesta"
                                  : "Avviso: Correzione Automatica Effettuata con Successo"}
                              </span>
                              <span
                                className={`text-[9px] font-mono px-1.5 py-0.5 rounded border font-bold ${
                                  hasKeyWarnings
                                    ? "bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-500/30"
                                    : "bg-blue-500/20 text-blue-800 dark:text-blue-200 border-blue-500/30"
                                }`}
                              >
                                Formato {autoCorrectionNotice.detectedType}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-0.5">
                              {autoCorrectionNotice.summaryNotice}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAutoCorrectionNotice(null)}
                          className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs p-1"
                          title="Chiudi avviso"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {hasKeyWarnings && (
                        <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-1">
                          <p className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-300">
                            ⚠️ Chiavi Mancanti da Controllare ({autoCorrectionNotice.warnings!.length}):
                          </p>
                          <ul className="space-y-1 text-[11px] text-amber-900 dark:text-amber-100/90 pl-1">
                            {autoCorrectionNotice.warnings!.map((w, wIdx) => (
                              <li key={wIdx} className="flex items-start gap-1.5">
                                <span className="text-amber-700 dark:text-amber-400 font-bold">!</span>
                                <span>{w}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {autoCorrectionNotice.changes && autoCorrectionNotice.changes.length > 0 && (
                        <div className="space-y-1">
                          <p
                            className={`text-[10px] uppercase font-bold ${
                              hasKeyWarnings ? "text-amber-700 dark:text-amber-400/80" : "text-blue-700 dark:text-blue-400/80"
                            }`}
                          >
                            Modifiche di Adattamento Applicate:
                          </p>
                          <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300 pl-1">
                            {autoCorrectionNotice.changes
                              .filter((c) => !c.startsWith("⚠️"))
                              .map((change, cIdx) => (
                                <li key={cIdx} className="flex items-start gap-1.5">
                                  <span className="text-blue-700 dark:text-blue-400 font-bold">✓</span>
                                  <span>{change}</span>
                                </li>
                              ))}
                          </ul>
                        </div>
                      )}

                      <div
                        className={`pt-1.5 border-t flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-400 ${
                          hasKeyWarnings ? "border-amber-500/15" : "border-blue-500/10"
                        }`}
                      >
                        <span>
                          {hasKeyWarnings
                            ? "Controlla i campi 'correctIndex' evidenziati prima di attivare la sessione."
                            : "Struttura esame convalidata e pronta per l'attivazione."}
                        </span>
                        <button
                          type="button"
                          onClick={() => setAutoCorrectionNotice(null)}
                          className={`${
                            hasKeyWarnings ? "text-amber-700 dark:text-amber-300" : "text-blue-700 dark:text-blue-400"
                          } hover:underline font-semibold`}
                        >
                          Nascondi avviso
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Undo / Changes Applied Notice Banner */}
                {(lastExtensionResult || previousJsonBackup) && (
                  <div className="p-3.5 bg-blue-50/90 dark:bg-blue-950/40 border border-blue-500/35 rounded-xl text-left space-y-2.5 animate-fadeIn shadow-md">
                    <div className="flex items-start justify-between gap-2 border-b border-blue-500/20 pb-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                        <div>
                          <span className="text-xs font-bold text-blue-700 dark:text-blue-300">
                            {lastExtensionResult?.summary || "Modifiche applicate all'esame con successo!"}
                          </span>
                          {previousJsonBackup && (
                            <p className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">
                              Stato salvato ({previousJsonBackup.reason}). Puoi annullare la modifica in qualsiasi momento.
                            </p>
                          )}
                        </div>
                      </div>
                      {previousJsonBackup && (
                        <button
                          type="button"
                          onClick={handleUndoPreviousJson}
                          className="px-2.5 py-1 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-700 dark:text-amber-300 border border-amber-500/30 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-sm shrink-0"
                          title="Annulla l'ultima modifica e ripristina la versione precedente dell'esame"
                        >
                          <Undo2 className="w-3 h-3" />
                          <span>Annulla Modifica</span>
                        </button>
                      )}
                    </div>

                    {lastExtensionResult?.addedItems && lastExtensionResult.addedItems.length > 0 && (
                      <div className="space-y-1.5 pt-0.5">
                        <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-400/90 tracking-wider">
                          Elementi Nuovi Integrati ({lastExtensionResult.addedItems.length}):
                        </span>
                        <div className="space-y-1 max-h-[140px] overflow-y-auto pr-1">
                          {lastExtensionResult.addedItems.map((item, itIdx) => (
                            <div key={itIdx} className="p-2 rounded-lg bg-slate-200/70 dark:bg-black/40 border border-blue-500/20 text-xs text-slate-800 dark:text-slate-200">
                              <div className="flex items-center gap-1.5 font-bold text-blue-700 dark:text-blue-300">
                                <Check className="w-3 h-3 shrink-0" />
                                <span>{item.title}</span>
                              </div>
                              {item.previewText && (
                                <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-1 line-clamp-3 italic">
                                  &quot;{item.previewText}&quot;
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="pt-2 border-t border-blue-500/20 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleSaveToLibrary("Editor + IA")}
                          disabled={librarySaving}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer transition-all shadow-md shadow-blue-600/20 disabled:opacity-50"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>{librarySaving ? "Salvataggio..." : "Salva l'esame aggiornato in Libreria"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadTextFile(libraryFilename(materia || "verifica_esame_aggiornata"), jsonText)}
                          className="px-2.5 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-700 dark:text-blue-300 border border-blue-500/30 text-xs font-bold rounded-xl flex items-center gap-1 cursor-pointer transition-all"
                          title="Scarica subito il file JSON aggiornato con tutte le nuove domande"
                        >
                          <Download className="w-3 h-3" />
                          <span>Scarica JSON</span>
                        </button>
                      </div>
                      <span className="text-[10px] text-blue-700 dark:text-blue-400 font-medium">
                        ✓ Contenuti integrati nell'editor: pronto per salvataggio o avvio prova
                      </span>
                    </div>
                  </div>
                )}

                {/* OPTION: Add other content not contained in the loaded JSON with AI */}
                {jsonText.trim() && (
                  <div className="p-4 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl text-left space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/[0.06] pb-2.5">
                      <div className="flex items-center gap-2 text-slate-900 dark:text-[#F3F5F8] font-semibold text-xs">
                        <PlusCircle className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                        <span>Arricchisci la verifica con l&apos;IA</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowExtendCard(!showExtendCard)}
                        className="text-[11px] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
                      >
                        {showExtendCard ? "Riduci" : "Espandi"}
                      </button>
                    </div>

                    <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] leading-relaxed">
                      Aggiungi nuovi quesiti o rubriche direttamente nel JSON mantenendo intatte le domande attuali.
                    </p>

                    {/* Quick One-Click Chips */}
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={isExtending}
                        onClick={() => handleExtendExam("Aggiungi 1 domanda a risposta aperta stimolante e articolata, con criteri di valutazione analitici (rubrica per la correzione automatica IA).", "open_ended")}
                        className="px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white border border-[#DCE2EC] dark:border-white/[0.08] text-[11px] rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        + 1 domanda aperta
                      </button>
                      <button
                        type="button"
                        disabled={isExtending}
                        onClick={() => handleExtendExam("Aggiungi 2 nuove domande a risposta multipla (4 alternative plausibili ciascuna con una sola corretta ed id progressivo) coerenti con l'argomento dell'esame.", "multiple_choice")}
                        className="px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white border border-[#DCE2EC] dark:border-white/[0.08] text-[11px] rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        + 2 crocette
                      </button>
                      <button
                        type="button"
                        disabled={isExtending}
                        onClick={() => {
                          const parsedPreview = safeParseJson(jsonText);
                          const isWorkbook = isWorkbookExamData(parsedPreview);
                          if (isWorkbook) {
                            handleExtendExam("Aggiungi una domanda di riflessione critica all'interno delle sezioni del Workbook con criteri di valutazione.", "reflection");
                          } else {
                            handleExtendExam("Aggiungi 1 domanda a risposta aperta di riflessione critica e personale collegata all'esperienza o all'attualità per stimolare il giudizio autonomo dello studente, inserendola nell'array 'openEnded' con criteri di correzione.", "open_ended");
                          }
                        }}
                        className="px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white border border-[#DCE2EC] dark:border-white/[0.08] text-[11px] rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        + 1 riflessione critica
                      </button>
                      <button
                        type="button"
                        disabled={isExtending}
                        onClick={() => handleExtendExam("Arricchisci i criteri di valutazione docimologici dell'esame aggiungendo rubriche di valutazione analitiche sia per le domande aperte che per le riflessioni, per guidare con massima equità la correzione automatica dell'IA.", "criteria")}
                        className="px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-[#4338CA] dark:text-[#818CF8] hover:text-amber-800 dark:hover:text-amber-200 border border-[#818CF8]/25 text-[11px] rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        + Rubriche e criteri IA
                      </button>
                    </div>

                    {/* Custom prompt input */}
                    <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.06]">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={extendPrompt}
                          onChange={(e) => setExtendPrompt(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              handleExtendExam();
                            }
                          }}
                          placeholder="Descrivi cosa aggiungere (es. 2 quesiti sulle cause storiche)..."
                          className="flex-1 px-3 py-2 bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-xl text-slate-900 dark:text-[#F3F5F8] text-xs placeholder:text-slate-400 dark:placeholder:text-[#5F6C82] outline-none focus:border-blue-400/70"
                        />
                        <button
                          type="button"
                          disabled={isExtending || !extendPrompt.trim()}
                          onClick={() => handleExtendExam()}
                          className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                        >
                          {isExtending ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Integrazione...</span>
                            </>
                          ) : (
                            <>
                              <PlusCircle className="w-3.5 h-3.5" />
                              <span>Aggiungi</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {validationOk && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap p-2.5 rounded-xl bg-blue-500/[0.07] border border-blue-500/25 text-xs text-blue-700 dark:text-blue-300">
                      <span className="flex items-center gap-1.5 font-medium">
                        <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>Struttura JSON valida</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAiCustomInput(!showAiCustomInput)}
                        className="text-[11px] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
                      >
                        {showAiCustomInput ? "Nascondi note ottimizzazione" : "+ Note ottimizzazione IA"}
                      </button>
                    </div>

                    {showAiCustomInput && (
                      <input
                        type="text"
                        value={aiCustomInstruction}
                        onChange={(e) => setAiCustomInstruction(e.target.value)}
                        placeholder="Opzionale: es. 'Rafforza i criteri per la sufficienza a 6'..."
                        className="w-full px-3 py-2 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] rounded-xl text-slate-900 dark:text-[#F3F5F8] text-xs placeholder:text-slate-400 dark:placeholder:text-[#5F6C82] outline-none focus:border-blue-400/70"
                      />
                    )}

                    <button
                      type="button"
                      onClick={handleAIAnalyzeExam}
                      disabled={isAnalyzing}
                      className="w-full py-2.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.1] text-slate-900 dark:text-[#F3F5F8] disabled:opacity-50 font-semibold rounded-xl text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                      <span>
                        {isAnalyzing
                          ? "Analisi docimologica e integrazione criteri in corso..."
                          : "Analizza e ottimizza criteri docimologici"}
                      </span>
                    </button>
                  </div>
                )}

                {aiAnalysis && (
                  <div className="p-4 bg-slate-100 dark:bg-[#0C0F14] border border-blue-500/25 rounded-xl text-left space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-200/90 dark:border-white/[0.07] pb-2.5">
                      <div className="flex items-center gap-2 text-slate-900 dark:text-[#F3F5F8] font-semibold text-xs">
                        <Wand2 className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                        <span>Resoconto docimologico e suggerimenti criteri</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAiAnalysis(null)}
                        className="text-[11px] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
                      >
                        Chiudi
                      </button>
                    </div>

                    <div
                      className="text-xs text-slate-700 dark:text-[#C6D0DF] space-y-2 leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: sanitizeAiHtml(aiAnalysis.reviewHtml) }}
                    />

                    {aiAnalysis.suggestions && aiAnalysis.suggestions.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-200/80 dark:border-white/[0.06] pt-2.5">
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-[#A3AFBF]">Consigli rapidi</p>
                        <ul className="list-disc list-inside text-xs text-[#4338CA] dark:text-[#818CF8] space-y-1">
                          {aiAnalysis.suggestions.map((s: string, idx: number) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Integrated proposals and additions ready to apply */}
                    {aiAnalysis.proposedAdditions && aiAnalysis.proposedAdditions.length > 0 && (
                      <div className="space-y-2 border-t border-slate-200/80 dark:border-white/[0.06] pt-2.5">
                        <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-300 font-semibold text-xs">
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Modifiche e quesiti proposti</span>
                        </div>
                        <div className="space-y-1.5">
                          {aiAnalysis.proposedAdditions.map((item, idx) => (
                            <div key={idx} className="p-2.5 rounded-lg bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] text-xs">
                              <span className="font-semibold text-blue-700 dark:text-blue-300 block">{item.title}</span>
                              {item.description && <p className="text-[11px] text-slate-600 dark:text-[#A3AFBF] mt-0.5">{item.description}</p>}
                              {item.preview && (
                                <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] font-mono mt-1 bg-slate-100 dark:bg-[#0C0F14] p-1.5 rounded">
                                  &quot;{item.preview}&quot;
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {aiAnalysis.optimizedJson && (
                      <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/[0.06] flex flex-col gap-2">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <span className="text-xs text-slate-700 dark:text-[#C6D0DF] font-semibold">
                            Esame ottimizzato pronto
                          </span>
                          <button
                            type="button"
                            onClick={handleApplyOptimizedCode}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Applica modifiche</span>
                          </button>
                        </div>
                        <pre className="p-2.5 bg-white dark:bg-[#131820] border border-slate-200/90 dark:border-white/[0.07] rounded-lg text-[10px] font-mono text-blue-700 dark:text-blue-300 max-h-[160px] overflow-y-auto whitespace-pre-wrap">
                          {aiAnalysis.optimizedJson}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/90 dark:border-white/[0.07]">
              <Suspense fallback={null}>
              <ExamLibraryPanel
                library={library}
                libraryLoading={libraryLoading}
                librarySaving={librarySaving}
                librarySearch={librarySearch}
                onLibrarySearchChange={setLibrarySearch}
                libraryTypeFilter={libraryTypeFilter}
                onLibraryTypeFilterChange={setLibraryTypeFilter}
                libraryMsg={libraryMsg}
                onDismissLibraryMsg={() => setLibraryMsg(null)}
                loadedLibraryItemId={loadedLibraryItemId}
                renamingLibraryId={renamingLibraryId}
                renamingTitle={renamingTitle}
                isSavingRename={isSavingRename}
                onRenamingTitleChange={setRenamingTitle}
                onSaveRename={handleSaveRename}
                onCancelRename={handleCancelRename}
                onStartRename={handleStartRename}
                hasEditorJson={Boolean(jsonText.trim())}
                onSaveCurrentToLibrary={() => handleSaveToLibrary("Editor")}
                onExportBackup={handleExportLibraryBackup}
                onTriggerImportBackup={() => libraryImportRef.current?.click()}
                onRefreshLibrary={loadLibrary}
                onLoadItem={handleLoadLibraryItem}
                onExportItem={handleExportLibraryItem}
                onDeleteItem={handleDeleteLibraryItem}
                onGenerateVariant={handleGenerateVariant}
                generatingVariantId={generatingVariantId}
                libraryImportRef={libraryImportRef}
                onImportBackupFileChange={handleImportLibraryBackup}
              />
              </Suspense>
            </div>

          </div>

        </div>

        {/* Full-width block: Database Submissions Explorer & Classroom Live Monitor */}
        <div ref={submissionsSectionRef} className="space-y-6">
          <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-5 sm:p-6 rounded-2xl space-y-6">
            
            {/* Architectural Tab Rail: Registro Consegne, Per Prove, Per Classi, Monitoraggio Live */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/90 dark:border-white/[0.07] pb-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl overflow-x-auto scrollbar-none">
                <button
                  type="button"
                  onClick={() => {
                    const wasLive = dashboardTab === "live_monitor";
                    setDashboardTab("submissions");
                    if (submissionViewMode === "by_exam" || submissionViewMode === "by_class") {
                      setSubmissionViewMode("chronological");
                    }
                    if (wasLive) void handleLoadSubmissions(false);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap border ${
                    dashboardTab === "submissions"
                      ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border-blue-500/35"
                      : "text-slate-600 dark:text-[#8E9AAE] border-transparent hover:text-slate-900 dark:hover:text-[#F3F5F8]"
                  }`}
                >
                  <FileCode className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>Registro consegne</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-75">({submissions.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const wasLive = dashboardTab === "live_monitor";
                    setDashboardTab("grouped_exams");
                    setSubmissionViewMode("by_exam");
                    if (wasLive) void handleLoadSubmissions(false);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap border ${
                    dashboardTab === "grouped_exams"
                      ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border-blue-500/35"
                      : "text-slate-600 dark:text-[#8E9AAE] border-transparent hover:text-slate-900 dark:hover:text-[#F3F5F8]"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8] shrink-0" />
                  <span>Per prove</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-75">({examSummaries.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const wasLive = dashboardTab === "live_monitor";
                    setDashboardTab("grouped_classes");
                    setSubmissionViewMode("by_class");
                    if (wasLive) void handleLoadSubmissions(false);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap border ${
                    dashboardTab === "grouped_classes"
                      ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border-blue-500/35"
                      : "text-slate-600 dark:text-[#8E9AAE] border-transparent hover:text-slate-900 dark:hover:text-[#F3F5F8]"
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                  <span>Per classi</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-75">({classSummaries.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDashboardTab("live_monitor");
                    void handleLoadActiveSessions(false);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap border ${
                    dashboardTab === "live_monitor"
                      ? "bg-slate-200/80 dark:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border-blue-500/40"
                      : "text-slate-600 dark:text-[#8E9AAE] border-transparent hover:text-slate-900 dark:hover:text-[#F3F5F8]"
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>Monitoraggio live aula</span>
                </button>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-[#6F7B91] hidden md:inline">
                02 · Registro e controllo d&apos;aula
              </span>
            </div>

            {dashboardTab === "live_monitor" ? (
              <Suspense
                fallback={
                  <div className="p-6 text-center text-sm text-slate-600 dark:text-slate-400">
                    Caricamento monitoraggio aula...
                  </div>
                }
              >
                <ClassroomLiveMonitor
                  pin={monitorPin}
                  examTitle={
                    activeSessions.find((s) => s.pin === monitorPin)?.title || materia || undefined
                  }
                  sessions={activeSessions}
                  isSessionLive={isSessionLive}
                  loadingSessions={loadingSessions}
                  onSelectPin={(next) => {
                    manualMonitorPinRef.current = (next || "").trim().toUpperCase() || null;
                    setMonitorPin(next);
                    setPin(next);
                  }}
                  onRefreshSessions={handleLoadActiveSessions}
                  onTerminateSession={handleTerminateSession}
                  onTerminateAllSessions={handleTerminateAllSessions}
                  onToggleSolutionsReleased={handleToggleSolutionsReleased}
                  onToggleAutoReleaseSolutions={handleToggleAutoReleaseSolutions}
                  onToggleEnforceMinSubmitTime={handleToggleEnforceMinSubmitTime}
                  onToggleQuestionReadAloud={handleToggleQuestionReadAloud}
                  onExtendSessionTime={handleExtendSessionTime}
                  onSessionMaxExtended={handleSessionMaxExtended}
                  terminatingPin={terminatingPin}
                  terminatingAll={terminatingAll}
                  togglingSolutionsPin={togglingSolutionsPin}
                  togglingAutoReleasePin={togglingAutoReleasePin}
                  togglingMinSubmitPin={togglingMinSubmitPin}
                  togglingReadAloudPin={togglingReadAloudPin}
                  togglingRecoveryPlanPin={togglingRecoveryPlanPin}
                  onToggleRecoveryPlan={handleToggleRecoveryPlan}
                  togglingDisableAiOpenPin={togglingDisableAiOpenPin}
                  onToggleDisableAiOpenGrading={handleToggleDisableAiOpenGrading}
                  togglingZeroPiiPin={togglingZeroPiiPin}
                  onToggleZeroPiiMode={handleToggleZeroPiiMode}
                  extendingSessionPin={extendingSessionPin}
                  onFinalizeExpiredSession={handleFinalizeExpiredSessionGrades}
                  finalizingExpiredPin={finalizingExpiredPin}
                  finalizingExpiredProgress={finalizingExpiredProgress}
                  zeroPiiLookupMap={zeroPiiLookupMap}
                  onOpenZeroPiiModal={() => setShowZeroPiiModal(true)}
                />
              </Suspense>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4.5 border-b border-slate-200/80 dark:border-white/5 pb-4.5">
                  <div>
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      {dashboardTab === "grouped_exams" || submissionViewMode === "by_exam" ? (
                        <>
                          <Layers className="w-5 h-5 text-[#4338CA] dark:text-[#818CF8]" />
                          <span>Gruppo per Prove Didattiche</span>
                          <span className="text-xs font-mono text-slate-600 dark:text-slate-400 font-normal">
                            ({filteredExamSummaries.length} {filteredExamSummaries.length === 1 ? "prova" : "prove"})
                          </span>
                        </>
                      ) : dashboardTab === "grouped_classes" || submissionViewMode === "by_class" ? (
                        <>
                          <GraduationCap className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                          <span>Gruppo per Classi</span>
                          <span className="text-xs font-mono text-slate-600 dark:text-slate-400 font-normal">
                            ({filteredClassSummaries.length} {filteredClassSummaries.length === 1 ? "classe" : "classi"})
                          </span>
                        </>
                      ) : (
                        <>
                          <FileCode className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                          <span>Registro delle Consegne</span>
                        </>
                      )}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {dashboardTab === "grouped_exams" || submissionViewMode === "by_exam"
                        ? "Visualizzazione aggregata per singola prova o sessione PIN: statistiche complessive, medie voti e tabellone alunni."
                        : dashboardTab === "grouped_classes" || submissionViewMode === "by_class"
                        ? "Riepilogo per classe e sezione scolastica: studenti partecipanti, media voti, sufficienze, export CSV e ZIP PDF di classe."
                        : "Elenco storico degli elaborati, filtro per classe e riepilogo prove per studente."}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
                    {(dashboardTab === "grouped_exams" || submissionViewMode === "by_exam") && (
                      <button
                        type="button"
                        onClick={() => {
                          if (expandedExamKeys.size === filteredExamSummaries.length && filteredExamSummaries.length > 0) {
                            collapseAllExams();
                          } else {
                            expandAllExams();
                          }
                        }}
                        className="flex items-center gap-1.5 py-1.5 px-3 bg-[#818CF8]/15 hover:bg-[#818CF8]/25 text-[#4338CA] dark:text-[#C7D2FE] font-semibold rounded-xl text-xs transition-colors cursor-pointer border border-[#818CF8]/30"
                        title={expandedExamKeys.size === filteredExamSummaries.length && filteredExamSummaries.length > 0 ? "Comprimi tutte le prove" : "Espandi tutte le prove per vedere gli studenti partecipanti"}
                      >
                        {expandedExamKeys.size === filteredExamSummaries.length && filteredExamSummaries.length > 0 ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>Comprimi Tutte</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            <span>Espandi Tutte</span>
                          </>
                        )}
                      </button>
                    )}
                    {(dashboardTab === "grouped_classes" || submissionViewMode === "by_class") && (
                      <button
                        type="button"
                        onClick={() => {
                          if (expandedClassKeys.size === filteredClassSummaries.length && filteredClassSummaries.length > 0) {
                            collapseAllClasses();
                          } else {
                            expandAllClasses();
                          }
                        }}
                        className="flex items-center gap-1.5 py-1.5 px-3 bg-blue-500/15 hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 font-semibold rounded-xl text-xs transition-colors cursor-pointer border border-blue-500/30"
                        title={expandedClassKeys.size === filteredClassSummaries.length && filteredClassSummaries.length > 0 ? "Comprimi tutte le classi" : "Espandi tutte le classi per vedere gli elaborati"}
                      >
                        {expandedClassKeys.size === filteredClassSummaries.length && filteredClassSummaries.length > 0 ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>Comprimi Tutte</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            <span>Espandi Tutte</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowAccessHelpModal(true)}
                      className="flex items-center gap-1.5 py-1.5 px-3 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white font-semibold rounded-xl text-xs transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08] whitespace-nowrap"
                      title="Chiarimenti tecnici su accessi Google scolastici e limiti simultanei"
                    >
                      <HelpCircle className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                      <span>Info accesso</span>
                    </button>
                    {(() => {
                      const { aiRecoverable, manualNoAi } = pendingNvPartition;
                      const showAiBtn = aiRecoverable.length > 0 || !!bulkRecalculatingProgress;
                      const showManualBtn = manualNoAi.length > 0;
                      if (!showAiBtn && !showManualBtn) return null;
                      const aiPreviewNames = aiRecoverable
                        .slice(0, 3)
                        .map((s) => {
                          const who = blindGradingMode
                            ? `Studente ${getSubmissionBlindCode(s)}`
                            : s.Nome || s.Email || "Studente";
                          return s.Pin ? `${who} (PIN ${s.Pin})` : who;
                        })
                        .join(", ");
                      const aiExtraCount = aiRecoverable.length > 3 ? ` +${aiRecoverable.length - 3}` : "";
                      const aiTooltip = aiRecoverable.length > 0
                        ? `Ricalcola con IA le consegne N.V.: ${aiPreviewNames}${aiExtraCount}`
                        : "Riprova la correzione IA per tutte le verifiche N.V. con valutazione automatica attiva";
                      return (
                        <>
                          {showAiBtn && (
                            <button
                              type="button"
                              disabled={!!bulkRecalculatingProgress || !!recalculatingId}
                              onClick={() => handleBulkRecalculatePending(aiRecoverable)}
                              className="flex items-center gap-1.5 py-1.5 px-3 bg-rose-500/15 hover:bg-rose-500/25 text-rose-800 dark:text-rose-200 font-semibold rounded-xl text-xs transition-colors cursor-pointer border border-rose-500/35 disabled:opacity-45 whitespace-nowrap"
                              title={aiTooltip}
                            >
                              <Wand2 className={`w-3.5 h-3.5 text-rose-700 dark:text-rose-300 ${bulkRecalculatingProgress ? "animate-spin" : ""}`} />
                              <span>
                                {bulkRecalculatingProgress
                                  ? `${bulkRecalculatingProgress.mode === "auto" ? "Correzione auto N.V." : "Ricalcolo N.V."} (${bulkRecalculatingProgress.current}/${bulkRecalculatingProgress.total})...`
                                  : `Ricalcola N.V. (${aiRecoverable.length})`}
                              </span>
                            </button>
                          )}
                          {showManualBtn && (() => {
                            const manualPreviewNames = manualNoAi
                              .slice(0, 3)
                              .map((s) => {
                                const who = blindGradingMode
                                  ? `Studente ${getSubmissionBlindCode(s)}`
                                  : s.Nome || s.Email || "Studente";
                                return s.Pin ? `${who} (PIN ${s.Pin})` : who;
                              })
                              .join(", ");
                            const manualExtra = manualNoAi.length > 3 ? ` +${manualNoAi.length - 3}` : "";
                            return (
                              <button
                                type="button"
                                onClick={() => setFilterStatus("pending_nv")}
                                className="flex items-center gap-1.5 py-1.5 px-3 bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 font-semibold rounded-xl text-xs transition-colors cursor-pointer border border-amber-500/35 whitespace-nowrap"
                                title={`Filtra consegne in attesa di valutazione manuale: ${manualPreviewNames}${manualExtra}`}
                              >
                                <AlertCircle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                                <span>Da valutare ({manualNoAi.length})</span>
                              </button>
                            );
                          })()}
                        </>
                      );
                    })()}
                    {deferredFilteredCount > 0 && (
                      <button
                        type="button"
                        disabled={bulkUnlockingDeferred}
                        onClick={() => handleBulkUnlockDeferredSubmissions(filteredSubmissions)}
                        className="flex items-center gap-1.5 py-1.5 px-3 bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 font-semibold rounded-xl text-xs transition-colors cursor-pointer border border-amber-500/35 disabled:opacity-40 whitespace-nowrap"
                        title="Sblocca permanentemente le soluzioni differite per tutte le consegne filtrate"
                      >
                        {bulkUnlockingDeferred ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-700 dark:text-amber-300" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                        )}
                        <span>
                          Sblocca differite ({deferredFilteredCount})
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={filteredSubmissions.length === 0}
                      onClick={() =>
                        setRegisterExportScope({
                          submissions: filteredSubmissions,
                          scopeLabel:
                            filterClass !== "ALL"
                              ? `Classe ${filterClass} (consegne filtrate)`
                              : "Consegne filtrate nel registro",
                          filenameBase: filterClass !== "ALL" ? `registro_${filterClass}` : "registro_elettronico",
                        })
                      }
                      className="flex items-center gap-1.5 py-1.5 px-3 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border border-blue-500/35 font-semibold rounded-xl text-xs transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      title="Esporta voti formattati e arrotondati per Argo DidUP, ClasseViva, Axios o Excel"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                      <span>Registro (Argo/CV)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCSV}
                      className="flex items-center gap-1.5 py-1.5 px-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer whitespace-nowrap"
                      title={
                        submissionViewMode === "by_student"
                          ? "Esporta elenco studenti aggregato per prove fatte"
                          : submissionViewMode === "by_exam" || dashboardTab === "grouped_exams"
                          ? "Esporta riepilogo prove didattiche aggregate"
                          : submissionViewMode === "by_class" || dashboardTab === "grouped_classes"
                          ? "Esporta riepilogo statistico per classe"
                          : "Esporta tutte le singole verifiche"
                      }
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {submissionViewMode === "by_student"
                          ? "Esporta Studenti CSV"
                          : submissionViewMode === "by_exam" || dashboardTab === "grouped_exams"
                          ? "Esporta Prove CSV"
                          : submissionViewMode === "by_class" || dashboardTab === "grouped_classes"
                          ? "Esporta Classi CSV"
                          : "Esporta CSV"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingZip || filteredSubmissions.length === 0}
                      onClick={() => handleExportZip(filteredSubmissions, "archivio_verifiche_pdf")}
                      className="flex items-center gap-1.5 py-1.5 px-3 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-900 dark:text-[#F3F5F8] border border-[#DCE2EC] dark:border-white/[0.1] font-semibold rounded-xl text-xs transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      title="Scarica tutti i report PDF delle verifiche visibili in un unico archivio ZIP"
                    >
                      {isExportingZip ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Archive className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                      )}
                      <span>
                        {isExportingZip && zipProgress
                          ? `ZIP (${zipProgress.current}/${zipProgress.total})...`
                          : "ZIP PDF"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={submissions.length === 0 && activeSessions.length === 0}
                      onClick={() => setShowArchiveModal(true)}
                      className="flex items-center gap-1.5 py-1.5 px-3 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-white border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      title="Esporta in ZIP (JSON + CSV) e pulisci vecchie prove/sessioni dal database attivo"
                    >
                      <Archive className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                      <span>Archivia e pulisci</span>
                    </button>
                    <input
                      ref={offlineReceiptInputRef}
                      type="file"
                      accept=".json,application/json"
                      multiple
                      onChange={handleImportOfflineReceipts}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={importingReceipts}
                      onClick={() => offlineReceiptInputRef.current?.click()}
                      className="flex items-center gap-1.5 py-1.5 px-3 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-blue-800 dark:text-blue-200 border border-blue-500/25 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      title="Importa una o più ricevute JSON scaricate dagli studenti in caso di blocco rete"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      <span>{importingReceipts ? "Importazione..." : "Importa ricevute"}</span>
                    </button>
                    <form
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        const clean = cloudPinLookup.trim().toUpperCase();
                        if (clean) void handleLoadSubmissions(true, { pinFilter: clean });
                      }}
                      className="flex items-center bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] rounded-xl overflow-hidden"
                      title="Carica dal Cloud solo le consegne di un PIN specifico"
                    >
                      <input
                        type="text"
                        value={cloudPinLookup}
                        onChange={(ev) => setCloudPinLookup(ev.target.value.toUpperCase())}
                        placeholder="PIN Cloud..."
                        maxLength={24}
                        className="w-24 px-2.5 py-1.5 bg-transparent text-xs text-slate-900 dark:text-[#F3F5F8] placeholder:text-slate-400 dark:placeholder:text-[#5F6C82] focus:outline-none font-mono"
                      />
                      <button
                        type="submit"
                        disabled={loadingSubmissions || !cloudPinLookup.trim()}
                        className="px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-blue-500 hover:text-white text-slate-600 dark:text-[#A3AFBF] text-xs transition-colors cursor-pointer disabled:opacity-40"
                        aria-label="Cerca consegne per PIN nel Cloud"
                      >
                        <Search className="w-3.5 h-3.5" />
                      </button>
                    </form>
                    {hasMoreSubmissions && (
                      <button
                        type="button"
                        onClick={() => void handleLoadSubmissions(true, { loadMore: true })}
                        disabled={loadingMoreSubmissions || loadingSubmissions}
                        className="flex items-center gap-1 py-1.5 px-3 bg-slate-100 dark:bg-[#1B222D]/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-800 dark:text-amber-200 border border-amber-500/30 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40"
                        title="Carica la pagina successiva di 120 consegne storiche (paginazione incrementale a basso consumo)"
                      >
                        <Clock className={`w-3.5 h-3.5 ${loadingMoreSubmissions ? "animate-spin" : ""}`} />
                        <span>{loadingMoreSubmissions ? "Caricamento..." : `Carica altre ${DEFAULT_RECENT_SUBMISSIONS_LIMIT}`}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleLoadSubmissions}
                      disabled={loadingSubmissions}
                      className="flex items-center gap-1 py-1.5 px-3 bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-xl text-xs transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingSubmissions ? "animate-spin" : ""}`} />
                      <span>Ricarica</span>
                    </button>
                  </div>
                </div>

                <TeacherSubmissionsFilterBar
                  dashboardTab={dashboardTab}
                  setDashboardTab={setDashboardTab}
                  submissionViewMode={submissionViewMode}
                  setSubmissionViewMode={setSubmissionViewMode}
                  chronologicalSortBy={chronologicalSortBy}
                  setChronologicalSortBy={setChronologicalSortBy}
                  studentSortBy={studentSortBy}
                  setStudentSortBy={setStudentSortBy}
                  examSortBy={examSortBy}
                  setExamSortBy={setExamSortBy}
                  classSortBy={classSortBy}
                  setClassSortBy={setClassSortBy}
                  examRosterSort={examRosterSort}
                  setExamRosterSort={setExamRosterSort}
                  classRosterSort={classRosterSort}
                  setClassRosterSort={setClassRosterSort}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  filterType={filterType}
                  setFilterType={setFilterType}
                  filterClass={filterClass}
                  setFilterClass={setFilterClass}
                  availableClasses={availableClasses}
                  filterStatus={filterStatus}
                  setFilterStatus={setFilterStatus}
                  blindGradingMode={blindGradingMode}
                  setBlindGradingMode={setBlindGradingMode}
                  totalSubmissionsCount={submissions.length}
                  filteredSubmissionsCount={filteredSubmissions.length}
                  filteredStudentsCount={filteredStudentSummaries.length}
                  filteredExamsCount={filteredExamSummaries.length}
                  filteredClassesCount={filteredClassSummaries.length}
                  statusCounts={statusCounts}
                  deleteNotify={deleteNotify}
                  searchInputRef={searchInputRef}
                />

                {/* VIEW A: BY STUDENT (Grouped by student with tests count & details) */}
                {submissionViewMode === "by_student" && (
                  <div className="space-y-4 animate-fadeIn">
                    
                    {/* Summary Statistical Metric Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <Users className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>Studenti Unici</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-slate-900 dark:text-white mt-1">
                          {filteredStudentSummaries.length}
                        </p>
                      </div>

                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <FileText className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                          <span>Prove Svolte Totali</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-[#4338CA] dark:text-[#C7D2FE] mt-1 tabular-nums">
                          {filteredStudentSummaries.reduce((acc, s) => acc + s.totalTests, 0)}
                        </p>
                      </div>

                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <BarChart2 className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                          <span>Media Prove / Alunno</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-amber-700 dark:text-amber-300 mt-1">
                          {(
                            filteredStudentSummaries.reduce((acc, s) => acc + s.totalTests, 0) /
                            Math.max(1, filteredStudentSummaries.length)
                          ).toFixed(1)}
                        </p>
                      </div>

                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <Award className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>Alunni Pluri-Prova (≥2)</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-blue-700 dark:text-blue-300 mt-1">
                          {filteredStudentSummaries.filter(s => s.totalTests >= 2).length}
                        </p>
                      </div>
                    </div>

                    {/* Student Cards List */}
                    {loadingSubmissions ? (
                      <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
                        <div className="flex items-center justify-center gap-2">
                          <RefreshCw className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
                          <span>Aggregazione dati studenti dal registro in corso...</span>
                        </div>
                      </div>
                    ) : filteredStudentSummaries.length === 0 ? (
                      <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs italic bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
                        Nessuno studente corrisponde ai filtri di ricerca impostati.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredStudentSummaries.map((stu, sIdx) => {
                          const isExpanded = expandedStudentKey === stu.key;
                          const initials = (stu.name || "S")
                            .split(" ")
                            .map((p) => p[0])
                            .slice(0, 2)
                            .join("")
                            .toUpperCase();

                          return (
                            <div 
                              key={stu.key}
                              className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] hover:border-blue-500/35 rounded-2xl transition-colors overflow-hidden"
                            >
                              {/* Main Student Summary Row */}
                              <div
                                role="button"
                                tabIndex={0}
                                aria-expanded={isExpanded}
                                onClick={() => setExpandedStudentKey(isExpanded ? null : stu.key)}
                                onKeyDown={(e) => {
                                  if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                                    e.preventDefault();
                                    setExpandedStudentKey(isExpanded ? null : stu.key);
                                  }
                                }}
                                className="p-3.5 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 cursor-pointer hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500"
                              >
                                <div className="flex items-center gap-3">
                                  {/* Avatar circle with ranking */}
                                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] text-blue-700 dark:text-blue-400 font-bold font-mono text-xs flex items-center justify-center shrink-0 tabular-nums">
                                    {studentSortBy === "highest_avg" ? (
                                      sIdx < 3 ? `#${sIdx + 1}` : (blindGradingMode ? `#${sIdx + 1}` : initials)
                                    ) : (
                                      blindGradingMode ? "#" : initials
                                    )}
                                  </div>

                                  <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <p className="font-bold text-slate-900 dark:text-[#F3F5F8] text-xs sm:text-sm">
                                        {blindGradingMode
                                          ? `Studente ${getStudentRosterBlindCode(stu.email || stu.key)}`
                                          : stu.name}
                                      </p>
                                      {studentSortBy === "highest_avg" && sIdx < 3 && (
                                        <span className="text-[11px] font-mono font-semibold text-[#4338CA] dark:text-[#818CF8] tabular-nums">
                                          {sIdx + 1}° per media
                                        </span>
                                      )}
                                      <span className="text-slate-500 dark:text-[#6F7B91] text-xs" aria-hidden="true">·</span>
                                      <span className="text-slate-600 dark:text-[#8E9AAE] text-xs tabular-nums">
                                        {stu.totalTests} {stu.totalTests === 1 ? "prova svolta" : "prove svolte"}
                                      </span>
                                      {stu.classes && stu.classes.length > 0 && (
                                        <div className="flex items-center gap-1 flex-wrap">
                                          {stu.classes.map((cls) => (
                                            <span
                                              key={cls}
                                              className="px-1.5 py-0.5 rounded bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/25 text-[10px] font-mono font-bold uppercase"
                                            >
                                              {cls}
                                            </span>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE] mt-0.5 font-mono">
                                      {blindGradingMode
                                        ? "Identità anonimizzata (GDPR)"
                                        : stu.isZeroPii && stu.zeroPiiCode
                                        ? `Pseudonimizzazione · ${stu.zeroPiiCode}`
                                        : stu.email}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2.5 sm:gap-4 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 border-slate-200/80 dark:border-white/5 pt-2 sm:pt-0">
                                  <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 flex-wrap">
                                    {stu.quizCount > 0 && (
                                      <span className="text-blue-700 dark:text-blue-400 font-medium">{stu.quizCount} Quiz</span>
                                    )}
                                    {stu.quizCount > 0 && stu.workbookCount > 0 && (
                                      <span className="text-slate-600" aria-hidden="true">·</span>
                                    )}
                                    {stu.workbookCount > 0 && (
                                      <span className="text-[#4338CA] dark:text-[#818CF8] font-medium">{stu.workbookCount} Workbook</span>
                                    )}
                                    {stu.uniquePins.length > 0 && (
                                      <>
                                        <span className="text-slate-600" aria-hidden="true">·</span>
                                        <span className="font-mono text-slate-600 dark:text-slate-400 text-[11px]">PIN: {stu.uniquePins.join(", ")}</span>
                                      </>
                                    )}
                                  </div>

                                  {/* Inline Compact Grade Trajectory Sparkline */}
                                  <StudentProgressSparkline
                                    samples={stu.gradeSamples}
                                    variant="compact"
                                  />

                                  {/* Average Grade */}
                                  <div className="text-right shrink-0">
                                    <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Media Voti</span>
                                    <span className="font-extrabold text-blue-700 dark:text-blue-400 text-xs sm:text-sm font-display">
                                      {stu.averageGradeFormatted}
                                      {stu.trend && stu.trend.dir !== "same" && (
                                        <span
                                          title={`Andamento: ${stu.trend.delta > 0 ? "+" : ""}${stu.trend.delta.toFixed(1)} rispetto alla prima prova`}
                                          className={`ml-1 text-[11px] font-bold ${stu.trend.dir === "up" ? "text-blue-700 dark:text-blue-400" : "text-rose-700 dark:text-rose-400"}`}
                                        >
                                          {stu.trend.dir === "up" ? "▲" : "▼"}
                                        </span>
                                      )}
                                    </span>
                                  </div>

                                  {/* Toggle chevron */}
                                  <div className="p-1 rounded-lg bg-slate-900/[0.03] dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0">
                                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                  </div>
                                </div>
                              </div>

                              {/* Accordion: Specific Tests Completed by this Student */}
                              {isExpanded && (
                                <div className="p-3.5 sm:p-4 bg-white/90 dark:bg-[#131820]/60 border-t border-slate-200/80 dark:border-white/5 space-y-2.5 animate-fadeIn">
                                  <StudentProgressSparkline
                                    samples={stu.gradeSamples}
                                    variant="expanded"
                                    onSelectSubmissionId={handleSelectStudentSubById}
                                  />
                                  <p className="text-[10px] uppercase font-bold text-slate-600 dark:text-slate-400 tracking-wider flex items-center gap-1.5">
                                    <FileCode className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                                    <span>Tutte le {stu.submissions.length} prove completate da questo studente:</span>
                                  </p>

                                  <div className="grid grid-cols-1 gap-2">
                                    {(filterStatus === "all"
                                      ? [...stu.submissions]
                                      : stu.submissions.filter((s) => matchesStatusFilter(s))
                                    )
                                      .sort((a, b) => {
                                        const gradeA = submissionMetaMap.get(a.id)?.numericGrade ?? -1;
                                        const gradeB = submissionMetaMap.get(b.id)?.numericGrade ?? -1;
                                        if (gradeB !== gradeA) return gradeB - gradeA;
                                        return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                                      })
                                      .map((sub, idx) => {
                                      const meta = submissionMetaMap.get(sub.id);
                                      const totalViolations = meta?.totalViolations ?? ((sub.AntiCopia_TabSwitch || 0) + (sub.AntiCopia_IncollaBloccato || 0) + (sub.AntiCopia_SchermoDiviso || 0));
                                      const subGradeLabel = meta?.displayGrade ?? displaySubmissionGrade(sub);
                                      return (
                                        <div 
                                          key={sub.id}
                                          className="p-3 bg-slate-50/95 dark:bg-[#0C0F14]/80 border border-slate-200/80 dark:border-white/5 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
                                        >
                                          <div className="flex items-center gap-2.5 flex-wrap">
                                            <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 text-[10px] font-mono flex items-center justify-center font-bold">
                                              #{idx + 1}
                                            </span>
                                            <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold ${
                                              sub.Tipo === "Quiz" 
                                                ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20" 
                                                : "bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/25"
                                            }`}>
                                              {sub.Tipo}
                                            </span>
                                            {sub.Pin && (
                                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 font-mono border border-slate-200/80 dark:border-white/5">
                                                PIN: {sub.Pin}
                                              </span>
                                            )}
                                            <span className="text-[11px] text-slate-600 dark:text-slate-400">
                                              {formatItalianDateTime(sub.Timestamp, "date_alle_time", "N/D")}
                                            </span>
                                          </div>

                                          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                                            <div className="text-left sm:text-right">
                                              <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Voto</span>
                                              <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                                                <span className={`font-extrabold font-mono text-xs ${subGradeLabel === "N.V." ? "text-rose-700 dark:text-rose-400" : "text-blue-700 dark:text-blue-400"}`}>
                                                  {subGradeLabel}
                                                </span>
                                                {meta?.objectiveScoreLabel && (
                                                  <span
                                                    className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 dark:bg-[#1B222D]/90 text-slate-700 dark:text-slate-300 border border-[#DCE2EC] dark:border-white/10 whitespace-nowrap"
                                                    title={`Quesiti giusti: ${meta.objectiveScoreLabel}`}
                                                  >
                                                    {meta.objectiveScoreLabel}
                                                  </span>
                                                )}
                                              </div>
                                            </div>

                                            <div>
                                              <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Autoval.</span>
                                              <span
                                                className="text-[#4338CA] dark:text-[#818CF8] font-mono text-xs tabular-nums"
                                                title={sub.Autovalutazione || undefined}
                                              >
                                                {formatSelfAssessmentDisplay(sub.Autovalutazione, { emptyLabel: "—", compact: true }).text}
                                              </span>
                                            </div>

                                            <div>
                                              <span className="text-[10px] text-slate-600 dark:text-slate-400 block text-center">Integrità</span>
                                              {totalViolations > 0 ? (
                                                <span className="px-1.5 py-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 rounded text-[10px] font-mono">
                                                  {totalViolations} segn.
                                                </span>
                                              ) : (
                                                <span className="text-blue-700 dark:text-blue-400 font-mono text-xs font-bold text-center block">✓</span>
                                              )}
                                            </div>

                                            <div className="flex items-center gap-1.5 pl-2 border-l border-[#DCE2EC] dark:border-white/10">
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setPrintableSub(sub);
                                                  setShowPrintModal(true);
                                                }}
                                                className="p-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] rounded-lg transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08]"
                                                title="Stampa Scheda Valutazione A4 / PDF"
                                                aria-label="Stampa scheda valutazione A4 o PDF"
                                              >
                                                <Printer className="w-3.5 h-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setSelectedSub(sub);
                                                }}
                                                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold rounded-lg cursor-pointer transition-colors"
                                              >
                                                Esamina
                                              </button>
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  handleExportPDF(sub);
                                                }}
                                                className="p-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 rounded-lg transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08]"
                                                title="Scarica PDF Esito"
                                                aria-label="Scarica PDF esito"
                                              >
                                                <Download className="w-3.5 h-3.5" />
                                              </button>
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* VIEW D: BY CLASS (Grouped by scholastic class / section) */}
                {submissionViewMode === "by_class" && (
                  <div className="space-y-4 animate-fadeIn">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <GraduationCap className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>Classi Rilevate</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-slate-900 dark:text-white mt-1">
                          {filteredClassSummaries.length}
                        </p>
                      </div>

                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <Users className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                          <span>Consegne Nei Gruppi</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-[#4338CA] dark:text-[#C7D2FE] mt-1 tabular-nums">
                          {filteredClassSummaries.reduce((acc, c) => acc + c.totalSubmissions, 0)}
                        </p>
                      </div>

                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <Award className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>Media Sufficienze</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-blue-700 dark:text-blue-300 mt-1">
                          {(() => {
                            const totalPass = filteredClassSummaries.reduce((acc, c) => acc + c.passedCount, 0);
                            const totalGraded = filteredClassSummaries.reduce((acc, c) => acc + c.passedCount + c.failedCount, 0);
                            return totalGraded > 0 ? `${Math.round((totalPass / totalGraded) * 100)}%` : "100%";
                          })()}
                        </p>
                      </div>

                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <ShieldCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>Voti Convalidati</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-blue-700 dark:text-blue-300 mt-1">
                          {filteredClassSummaries.reduce((acc, c) => acc + c.validatedCount, 0)}
                        </p>
                      </div>
                    </div>

                    {/* Cross-class comparative analytics card when >= 2 declared classes exist */}
                    {(() => {
                      const realClasses = filteredClassSummaries.filter((c) => c.className !== UNSPECIFIED_CLASS_LABEL);
                      if (realClasses.length < 2) return null;
                      return (
                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0C0F14]/55 border border-blue-500/20 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-bold text-blue-800 dark:text-blue-200">
                              <BarChart2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                              <span>Confronto tra Classi ({realClasses.length} sezioni)</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowClassCompare((v) => !v)}
                              className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                              {showClassCompare ? "Nascondi confronto ▲" : "Mostra confronto ▼"}
                            </button>
                          </div>
                          {showClassCompare && (
                            <div className="space-y-2.5">
                              {realClasses.map((c) => {
                                const avgPct = c.averageGradeNumber !== null ? Math.min(100, Math.round((c.averageGradeNumber / 10) * 100)) : 0;
                                const validatedPct = c.totalSubmissions > 0 ? Math.round((c.validatedCount / c.totalSubmissions) * 100) : 0;
                                return (
                                  <div key={`cmp_${c.className}`} className="grid grid-cols-12 items-center gap-2 text-xs">
                                    <button
                                      type="button"
                                      onClick={() => setFilterClass(filterClass === c.className ? "All" : c.className)}
                                      className="col-span-3 sm:col-span-2 text-left font-mono font-bold text-blue-800 dark:text-blue-200 hover:text-slate-900 dark:hover:text-white truncate cursor-pointer"
                                      title={`Filtra registro su ${c.className}`}
                                    >
                                      {c.className}
                                    </button>
                                    <div className="col-span-6 sm:col-span-7 h-2.5 bg-white dark:bg-[#131820] rounded-full overflow-hidden border border-slate-200/80 dark:border-white/5">
                                      <div
                                        className={`h-full rounded-full transition-all duration-500 ${
                                          (c.averageGradeNumber ?? 0) >= 7.5
                                            ? "bg-gradient-to-r from-blue-500 to-blue-400"
                                            : (c.averageGradeNumber ?? 0) >= 6
                                            ? "bg-gradient-to-r from-[#818CF8] to-blue-400"
                                            : "bg-gradient-to-r from-rose-500 to-amber-400"
                                        }`}
                                        style={{ width: `${avgPct}%` }}
                                      />
                                    </div>
                                    <div className="col-span-3 text-right font-mono text-[11px] flex items-center justify-end gap-2">
                                      <span className="font-bold text-slate-900 dark:text-white">{c.averageGradeFormatted}</span>
                                      <span className={`hidden sm:inline ${c.passRate >= 70 ? "text-blue-700 dark:text-blue-400" : "text-amber-700 dark:text-amber-300"}`}>
                                        {c.passRate}% suff.
                                      </span>
                                      <span className="hidden md:inline text-slate-500">
                                        · {validatedPct}% conv.
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {loadingSubmissions ? (
                      <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
                        <div className="flex items-center justify-center gap-2">
                          <RefreshCw className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
                          <span>Raggruppamento per classe in corso...</span>
                        </div>
                      </div>
                    ) : filteredClassSummaries.length === 0 ? (
                      <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs italic bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
                        Nessuna classe corrisponde ai filtri di ricerca impostati.
                      </div>
                    ) : (
                      <div className="space-y-3.5">
                        {filteredClassSummaries.map((cls) => {
                          const isExpanded = expandedClassKeys.has(cls.className);
                          const isUnspecified = cls.className === UNSPECIFIED_CLASS_LABEL;
                          return (
                            <div
                              key={cls.className}
                              className="bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/35 rounded-2xl transition-all overflow-hidden"
                            >
                              <div
                                role="button"
                                tabIndex={0}
                                aria-expanded={isExpanded}
                                onClick={() => toggleClassExpanded(cls.className)}
                                onKeyDown={(e) => {
                                  if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                                    e.preventDefault();
                                    toggleClassExpanded(cls.className);
                                  }
                                }}
                                className="p-4 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3.5 cursor-pointer hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500"
                              >
                                <div className="space-y-1.5 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className={`px-3 py-1 rounded-xl text-xs font-mono font-bold border flex items-center gap-1.5 ${
                                      isUnspecified
                                        ? "bg-slate-100 dark:bg-[#1B222D]/80 text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10"
                                        : "bg-blue-500/15 text-blue-800 dark:text-blue-200 border-blue-500/35"
                                    }`}>
                                      <GraduationCap className="w-3.5 h-3.5" />
                                      <span>{cls.className}</span>
                                    </span>

                                    {cls.quizCount > 0 && (
                                      <span className="px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20">
                                        Quiz: {cls.quizCount}
                                      </span>
                                    )}
                                    {cls.workbookCount > 0 && (
                                      <span className="px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/25">
                                        Workbook: {cls.workbookCount}
                                      </span>
                                    )}
                                    {(() => {
                                      const classNvCount = cls.submissions.filter(
                                        (s) => submissionMetaMap.get(s.id)?.isPending
                                      ).length;
                                      return classNvCount > 0 ? (
                                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35">
                                          ⚠️ {classNvCount} N.V.
                                        </span>
                                      ) : null;
                                    })()}

                                    {cls.uniquePins.slice(0, 4).map((p) => (
                                      <span key={p} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-[#1B222D] text-blue-700 dark:text-blue-300 font-mono border border-slate-200/80 dark:border-white/5">
                                        PIN {p}
                                      </span>
                                    ))}
                                    {cls.uniquePins.length > 4 && (
                                      <span className="text-[10px] text-slate-600 dark:text-slate-400 font-mono">
                                        +{cls.uniquePins.length - 4} PIN
                                      </span>
                                    )}
                                  </div>

                                  {cls.uniqueExamTitles.length > 0 && (
                                    <p className="text-xs text-slate-700 dark:text-slate-300 truncate max-w-2xl">
                                      Prove svolte: <span className="text-slate-900 dark:text-white font-medium">{cls.uniqueExamTitles.slice(0, 3).join(" • ")}</span>
                                      {cls.uniqueExamTitles.length > 3 ? ` (+${cls.uniqueExamTitles.length - 3})` : ""}
                                    </p>
                                  )}

                                  {cls.latestDate && (
                                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                      Ultima consegna: {formatItalianDateTime(cls.latestDate, "date_alle_time", "N/D")}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-3 sm:gap-4 w-full lg:w-auto justify-between lg:justify-end border-t lg:border-t-0 border-slate-200/80 dark:border-white/5 pt-2 lg:pt-0">
                                  <div className="text-left sm:text-center">
                                    <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Alunni / Consegne</span>
                                    <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                                      {cls.uniqueStudents} / {cls.totalSubmissions}
                                    </span>
                                  </div>

                                  <div className="text-left sm:text-center">
                                    <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Media Classe</span>
                                    <span className="font-extrabold text-blue-700 dark:text-blue-400 text-xs sm:text-sm font-display">
                                      {cls.averageGradeFormatted}
                                    </span>
                                  </div>

                                  <div className="text-left sm:text-center">
                                    <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Sufficienze</span>
                                    <span className={`font-bold text-xs ${cls.passRate >= 70 ? "text-blue-700 dark:text-blue-400" : "text-amber-700 dark:text-amber-400"}`}>
                                      {cls.passedCount}/{cls.passedCount + cls.failedCount} ({cls.passRate}%)
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setRegisterExportScope({
                                          submissions: cls.submissions,
                                          scopeLabel: `Classe ${cls.className}`,
                                          filenameBase: `registro_classe_${cls.className}`,
                                        });
                                      }}
                                      className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-500/15 hover:bg-blue-500 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-500/35 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                                      title={`Esporta i voti della classe ${cls.className} formattati per Argo DidUP, ClasseViva o Axios`}
                                    >
                                      <FileText className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Argo / CV</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleExportSingleClassCSV(cls);
                                      }}
                                      className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-600/20 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-500/30 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                                      title={`Esporta il tabellone CSV completo della classe ${cls.className}`}
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">CSV Classe</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPrintableLedgerScope({
                                          submissions: cls.submissions,
                                          examTitle: `Tabellone Classe ${cls.className}`,
                                          pin: "MULTI",
                                          filterLabel: `Classe ${cls.className}`,
                                        });
                                      }}
                                      className="flex items-center gap-1 px-2.5 py-1.5 bg-sky-600/20 hover:bg-sky-600 text-sky-700 dark:text-sky-300 hover:text-white border border-sky-500/30 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                                      title={`Apri il Tabellone Scrutinio A4 della classe ${cls.className} per stampare o scaricare in PDF`}
                                    >
                                      <Printer className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Tabellone PDF</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={isExportingZip}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleExportZip(cls.submissions, `verifiche_classe_${cls.className}`);
                                      }}
                                      className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-[#DCE2EC] dark:border-white/[0.08] text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-40"
                                      title={`Scarica tutti i ${cls.submissions.length} PDF di questa classe in un unico archivio ZIP`}
                                    >
                                      <Archive className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                                      <span className="hidden sm:inline">ZIP ({cls.submissions.length})</span>
                                    </button>

                                    <div className="p-1.5 rounded-lg bg-slate-900/[0.03] dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0">
                                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="p-4 bg-white dark:bg-[#131820]/70 border-t border-slate-200/80 dark:border-white/5 space-y-3 animate-fadeIn">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/5 pb-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                                        <Users className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                                        <span>Elenco Consegne — {cls.className} ({cls.submissions.length})</span>
                                      </p>
                                      {bulkClassEditingKey === cls.className ? (
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <input
                                            type="text"
                                            list="ea-class-suggestions"
                                            value={bulkClassInputValue}
                                            onChange={(e) => setBulkClassInputValue(e.target.value.slice(0, 40))}
                                            placeholder="Nuova classe (es. 3A)"
                                            className="w-32 px-2 py-0.5 bg-slate-50 dark:bg-[#0C0F14] border border-blue-400/50 rounded-lg text-slate-900 dark:text-white text-[11px] font-mono uppercase outline-none"
                                            autoFocus
                                          />
                                          <button
                                            type="button"
                                            disabled={savingBulkClass || !normalizeClassLabel(bulkClassInputValue)}
                                            onClick={() => handleBulkAssignClass(cls.submissions, bulkClassInputValue)}
                                            className="px-2 py-0.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                                          >
                                            {savingBulkClass ? "Salvo..." : "Applica a tutti"}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setBulkClassEditingKey(null);
                                              setBulkClassInputValue("");
                                            }}
                                            className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 text-[10px] cursor-pointer"
                                          >
                                            Annulla
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setBulkClassEditingKey(cls.className);
                                            setBulkClassInputValue(isUnspecified ? "" : cls.className);
                                          }}
                                          className="px-2 py-0.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-800 dark:text-blue-200 text-[10px] font-semibold cursor-pointer"
                                          title="Assegna o unifica in blocco la classe per tutte le consegne di questo gruppo"
                                        >
                                          {isUnspecified ? "Assegna Classe in blocco" : "Unifica / Rinomina Classe"}
                                        </button>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-3 text-[10px] flex-wrap justify-between sm:justify-end">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-slate-600 dark:text-slate-400">Ordina:</span>
                                        <select
                                          aria-label="Ordina consegne della classe"
                                          value={classRosterSort}
                                          onChange={(e) => setClassRosterSort(e.target.value as any)}
                                          className="bg-slate-50 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/10 text-slate-900 dark:text-white text-[10px] rounded-lg px-2 py-0.5 outline-none font-medium cursor-pointer"
                                        >
                                          <option value="recent">Consegna recente</option>
                                          <option value="grade_desc">Voto IA decrescente (10 → 1)</option>
                                          <option value="grade_asc">Voto IA crescente (1 → 10)</option>
                                          <option value="name_asc">Nome studente (A–Z)</option>
                                        </select>
                                      </div>
                                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400 border-l border-[#DCE2EC] dark:border-white/10 pl-3">
                                        <span>Max: <b className="text-blue-700 dark:text-blue-300">{cls.highestGrade}</b></span>
                                        <span>•</span>
                                        <span>Min: <b className="text-amber-700 dark:text-amber-300">{cls.lowestGrade}</b></span>
                                        <span>•</span>
                                        <span>Convalidati: <b className="text-blue-700 dark:text-blue-300">{cls.validatedCount}/{cls.totalSubmissions}</b></span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="overflow-x-auto border border-slate-200/80 dark:border-white/5 rounded-xl">
                                    <table className="w-full text-left border-collapse text-xs">
                                      <thead>
                                        <tr className="bg-slate-50 dark:bg-[#0C0F14] text-slate-600 dark:text-slate-400 uppercase tracking-wider font-bold text-[9px] border-b border-slate-200/80 dark:border-white/5 select-none">
                                          <th className="p-2 text-center w-10">#</th>
                                          <th className="p-2">Studente</th>
                                          <th className="p-2">Prova / PIN</th>
                                          <th className="p-2 text-center">Voto IA</th>
                                          <th className="p-2 text-center">Autoval.</th>
                                          <th className="p-2 text-center">Integrità</th>
                                          <th className="p-2">Orario Consegna</th>
                                          <th className="p-2 text-right">Azioni</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-200/80 dark:divide-white/5 bg-slate-50/80 dark:bg-[#0C0F14]/40">
                                        {(() => {
                                          const visibleClassSubs = filterStatus === "all"
                                            ? cls.submissions
                                            : cls.submissions.filter((s) => matchesStatusFilter(s));
                                          const sortedClassSubs = [...visibleClassSubs].sort((a, b) => {
                                            if (classRosterSort === "grade_desc") {
                                              const gradeA = submissionMetaMap.get(a.id)?.numericGrade ?? -1;
                                              const gradeB = submissionMetaMap.get(b.id)?.numericGrade ?? -1;
                                              if (gradeB !== gradeA) return gradeB - gradeA;
                                              return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                                            }
                                            if (classRosterSort === "grade_asc") {
                                              const rawA = submissionMetaMap.get(a.id)?.numericGrade ?? -1;
                                              const rawB = submissionMetaMap.get(b.id)?.numericGrade ?? -1;
                                              const gradeA = rawA < 0 ? 99 : rawA;
                                              const gradeB = rawB < 0 ? 99 : rawB;
                                              if (gradeA !== gradeB) return gradeA - gradeB;
                                              return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                                            }
                                            if (classRosterSort === "name_asc") {
                                              if (blindGradingMode) {
                                                return getSubmissionBlindCode(a).localeCompare(getSubmissionBlindCode(b));
                                              }
                                              return (a.Nome || "").localeCompare(b.Nome || "");
                                            }
                                            return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                                          });
                                          const orderedIds = sortedClassSubs.map((s) => s.id);
                                          return sortedClassSubs.map((sub, sIdx) => {
                                            const meta = submissionMetaMap.get(sub.id);
                                            const violations = meta?.totalViolations ?? ((sub.AntiCopia_TabSwitch || 0) + (sub.AntiCopia_IncollaBloccato || 0) + (sub.AntiCopia_SchermoDiviso || 0));
                                            const subGradeLabel = meta?.displayGrade ?? displaySubmissionGrade(sub);
                                            return (
                                              <tr key={sub.id} className="hover:bg-slate-900/[0.04] dark:hover:bg-white/5 transition-colors">
                                                <td className="p-2 text-center font-mono font-bold text-xs text-slate-500">
                                                  {sIdx + 1}
                                                </td>
                                                <td className="p-2">
                                                  {blindGradingMode ? (
                                                    <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
                                                      Studente {getSubmissionBlindCode(sub)}
                                                    </span>
                                                  ) : (
                                                    <div>
                                                      <p className="font-semibold text-slate-900 dark:text-[#F3F5F8]">{sub.Nome || "Anonimo"}</p>
                                                      <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] font-mono truncate">
                                                        {formatSubmissionEmailOrCode(sub, { prefix: "Pseudonimizzazione · " })}
                                                      </p>
                                                    </div>
                                                  )}
                                                </td>
                                                <td className="p-2">
                                                  <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className={`px-1.5 py-0.5 rounded text-[9px] uppercase font-mono font-bold ${
                                                      sub.Tipo === "Quiz"
                                                        ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20"
                                                        : "bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/25"
                                                    }`}>
                                                      {sub.Tipo}
                                                    </span>
                                                    {sub.Pin && (
                                                      <span className="px-1.5 py-0.5 rounded text-[9px] bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 font-mono border border-slate-200/80 dark:border-white/5">
                                                        PIN: {sub.Pin}
                                                      </span>
                                                    )}
                                                  </div>
                                                  <p className="text-[10px] text-slate-600 dark:text-slate-400 truncate max-w-[180px] mt-0.5">
                                                    {meta?.examTitle || getSubmissionExamTitle(sub)}
                                                  </p>
                                                </td>
                                                <td className={`p-2 text-center font-extrabold font-mono text-xs sm:text-sm ${subGradeLabel === "N.V." ? "text-rose-700 dark:text-rose-400" : "text-blue-700 dark:text-blue-400"}`}>
                                                  <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                                                    <span>{subGradeLabel}</span>
                                                    {meta?.objectiveScoreLabel && (
                                                      <span
                                                        className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 dark:bg-[#1B222D]/90 text-slate-700 dark:text-slate-300 border border-[#DCE2EC] dark:border-white/10 whitespace-nowrap"
                                                        title={`Quesiti giusti: ${meta.objectiveScoreLabel}`}
                                                      >
                                                        {meta.objectiveScoreLabel}
                                                      </span>
                                                    )}
                                                  </div>
                                                </td>
                                                <td
                                                  className="p-2 text-center text-[#4338CA] dark:text-[#818CF8] font-mono text-xs"
                                                  title={sub.Autovalutazione || undefined}
                                                >
                                                  {formatSelfAssessmentDisplay(sub.Autovalutazione, { emptyLabel: "—", compact: true }).text}
                                                </td>
                                                <td className="p-2 text-center">
                                                  {violations > 0 ? (
                                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                                      {violations} segn.
                                                    </span>
                                                  ) : (
                                                    <span className="text-blue-700 dark:text-blue-400 font-bold font-mono">✓</span>
                                                  )}
                                                </td>
                                                <td className="p-2 text-slate-600 dark:text-slate-400 text-[10px]">
                                                  {formatItalianDateTime(sub.Timestamp, "short", "N/D")}
                                                </td>
                                                <td className="p-2 text-right">
                                                  <div className="flex items-center justify-end gap-1.5">
                                                    <button
                                                      type="button"
                                                      onClick={() => {
                                                        setPrintableSub(sub);
                                                        setShowPrintModal(true);
                                                      }}
                                                      className="p-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] rounded-lg transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08]"
                                                      title="Stampa Scheda Valutazione A4 / PDF"
                                                      aria-label="Stampa scheda valutazione A4 o PDF"
                                                    >
                                                      <Printer className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() => {
                                                        setSpeedGraderScopeIds(orderedIds);
                                                        setSelectedSub(sub);
                                                      }}
                                                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white font-bold text-[10px] rounded-lg transition-colors cursor-pointer"
                                                    >
                                                      Esamina
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() => handleExportPDF(sub)}
                                                      className="p-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 rounded-lg transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08]"
                                                      title="Scarica PDF Esito"
                                                      aria-label="Scarica PDF esito"
                                                    >
                                                      <Download className="w-3.5 h-3.5" />
                                                    </button>
                                                    {confirmDeleteId === sub.id ? (
                                                      <div className="flex items-center gap-1 bg-red-50 dark:bg-red-950/60 border border-red-500/40 p-0.5 rounded-lg animate-fadeIn">
                                                        <button
                                                          type="button"
                                                          onClick={() => handleDeleteSubmissionDirectly(sub.id)}
                                                          className="px-1.5 py-0.5 bg-red-600 hover:bg-red-500 text-white font-bold text-[9px] rounded transition-colors cursor-pointer select-none"
                                                          title="Conferma eliminazione"
                                                        >
                                                          Sì
                                                        </button>
                                                        <button
                                                          type="button"
                                                          onClick={() => setConfirmDeleteId(null)}
                                                          className="px-1.5 py-0.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[9px] rounded transition-colors cursor-pointer select-none"
                                                          title="Annulla"
                                                        >
                                                          No
                                                        </button>
                                                      </div>
                                                    ) : (
                                                      <button
                                                        type="button"
                                                        onClick={() => setConfirmDeleteId(sub.id)}
                                                        className="p-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-400 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors cursor-pointer border border-red-500/20"
                                                        title="Elimina questa singola consegna"
                                                        aria-label="Elimina questa singola consegna"
                                                      >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                      </button>
                                                    )}
                                                  </div>
                                                </td>
                                              </tr>
                                            );
                                          });
                                        })()}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* VIEW C: BY EXAM (Grouped by test / exam session) */}
                {submissionViewMode === "by_exam" && (
                  <div className="space-y-4 animate-fadeIn">
                    {/* Summary Statistical Metric Cards for Exams */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <Layers className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                          <span>Prove Distinte</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                          {filteredExamSummaries.length}
                        </p>
                      </div>

                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <Users className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>Consegne Totali</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-blue-700 dark:text-blue-300 mt-1 tabular-nums">
                          {filteredExamSummaries.reduce((acc, e) => acc + e.totalStudents, 0)}
                        </p>
                      </div>

                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <BarChart2 className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                          <span>Media Alunni / Prova</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-[#4338CA] dark:text-[#C7D2FE] mt-1 tabular-nums">
                          {(
                            filteredExamSummaries.reduce((acc, e) => acc + e.totalStudents, 0) /
                            Math.max(1, filteredExamSummaries.length)
                          ).toFixed(1)}
                        </p>
                      </div>

                      <div className="bg-slate-50 dark:bg-[#0C0F14]/60 border border-slate-200/80 dark:border-white/5 p-3 rounded-2xl">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          <Award className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>Tasso Sufficienze Totale</span>
                        </div>
                        <p className="text-xl font-display font-extrabold text-blue-700 dark:text-blue-300 mt-1">
                          {(() => {
                            const totalPass = filteredExamSummaries.reduce((acc, e) => acc + e.passedCount, 0);
                            const totalGraded = filteredExamSummaries.reduce((acc, e) => acc + e.passedCount + e.failedCount, 0);
                            return totalGraded > 0 ? `${Math.round((totalPass / totalGraded) * 100)}%` : "—";
                          })()}
                        </p>
                      </div>
                    </div>

                    {/* Exams List */}
                    {loadingSubmissions ? (
                      <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
                        <div className="flex items-center justify-center gap-2">
                          <RefreshCw className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
                          <span>Raggruppamento delle verifiche in corso...</span>
                        </div>
                      </div>
                    ) : filteredExamSummaries.length === 0 ? (
                      <div className="p-12 text-center text-slate-600 dark:text-slate-400 text-xs italic bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
                        Nessuna prova corrisponde ai filtri di ricerca impostati.
                      </div>
                    ) : (
                      <div className="space-y-3.5">
                        {filteredExamSummaries.map((exam) => {
                          const isExpanded = expandedExamKeys.has(exam.key);

                          return (
                            <div 
                              key={exam.key}
                              className="bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-[#DCE2EC] dark:border-white/10 hover:border-blue-500/35 rounded-2xl transition-all overflow-hidden"
                            >
                              {/* Exam Group Header */}
                              <div
                                role="button"
                                tabIndex={0}
                                aria-expanded={isExpanded}
                                onClick={() => toggleExamExpanded(exam.key)}
                                onKeyDown={(e) => {
                                  if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                                    e.preventDefault();
                                    toggleExamExpanded(exam.key);
                                  }
                                }}
                                className="p-4 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3.5 cursor-pointer hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500"
                              >
                                <div className="space-y-1.5 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    {exam.pin && exam.pin !== "—" ? (
                                      <button
                                        type="button"
                                        onClick={(e) => handleCopyPin(exam.pin, e)}
                                        title="Clicca per copiare il PIN negli appunti"
                                        className="group px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-blue-500/12 hover:bg-blue-500/22 text-blue-700 dark:text-blue-300 border border-blue-500/30 flex items-center gap-1.5 transition-all cursor-pointer"
                                      >
                                        <span>PIN: {exam.pin}</span>
                                        {copiedExamPin === exam.pin ? (
                                          <span className="flex items-center gap-1 text-[10px] text-blue-700 dark:text-blue-400 font-sans">
                                            <Check className="w-3 h-3" />
                                            <span>Copiato!</span>
                                          </span>
                                        ) : (
                                          <Copy className="w-3 h-3 opacity-60 group-hover:opacity-100" />
                                        )}
                                      </button>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-[#1B222D] border border-slate-200/80 dark:border-white/5">
                                        Senza PIN
                                      </span>
                                    )}

                                    <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold ${
                                      exam.tipo === "Quiz" 
                                        ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20" 
                                        : exam.tipo === "Workbook"
                                        ? "bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/25"
                                        : "bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20"
                                    }`}>
                                      {exam.tipo}
                                    </span>

                                    {(() => {
                                      const deferredCount = exam.submissions.filter((s) => !!s.Soluzioni_Differite).length;
                                      const pendingNvCount = exam.submissions.filter(
                                        (s) => submissionMetaMap.get(s.id)?.isPending
                                      ).length;
                                      return (
                                        <>
                                          {pendingNvCount > 0 && (
                                            <span
                                              className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35"
                                              title={`${pendingNvCount} consegna/e in stato N.V. in questa prova`}
                                            >
                                              ⚠️ {pendingNvCount} N.V.
                                            </span>
                                          )}
                                          {deferredCount > 0 && (
                                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                              🔒 {deferredCount} differite
                                            </span>
                                          )}
                                        </>
                                      );
                                    })()}

                                    <span className="text-[11px] text-slate-600 dark:text-slate-400">
                                      Ultima consegna: {formatItalianDateTime(exam.latestDate, "date_alle_time", "N/D")}
                                    </span>
                                  </div>

                                  <h4 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base tracking-tight">
                                    {exam.title}
                                  </h4>

                                  {(() => {
                                    const firstMs = safeTimeMs(exam.firstDate);
                                    const latestMs = safeTimeMs(exam.latestDate);
                                    return firstMs > 0 &&
                                      latestMs > 0 &&
                                      new Date(firstMs).toDateString() !== new Date(latestMs).toDateString() ? (
                                      <span className="text-[10px] text-amber-700/90 dark:text-amber-300/80 font-mono">
                                        Sessione distribuita su più giorni
                                      </span>
                                    ) : null;
                                  })()}
                                </div>

                                {/* Key Metrics on the card */}
                                <div className="flex items-center gap-3 sm:gap-4 w-full lg:w-auto justify-between lg:justify-end border-t lg:border-t-0 border-slate-200/80 dark:border-white/5 pt-2 lg:pt-0">
                                  <div className="text-left sm:text-center">
                                    <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Studenti</span>
                                    <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                                      {exam.totalStudents} alunni
                                    </span>
                                  </div>

                                  <div className="text-left sm:text-center">
                                    <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Media Prova</span>
                                    <span className="font-extrabold text-blue-700 dark:text-blue-400 text-xs sm:text-sm font-display">
                                      {exam.averageGradeFormatted}
                                    </span>
                                  </div>

                                  <div className="text-left sm:text-center">
                                    <span className="text-[10px] text-slate-600 dark:text-slate-400 block">Sufficienze</span>
                                    <span className={`font-bold text-xs ${exam.passedCount + exam.failedCount === 0 ? "text-slate-600 dark:text-slate-400" : exam.passRate >= 70 ? "text-blue-700 dark:text-blue-400" : "text-amber-700 dark:text-amber-400"}`}>
                                      {exam.passedCount + exam.failedCount > 0
                                        ? `${exam.passedCount}/${exam.passedCount + exam.failedCount} (${exam.passRate}%)`
                                        : "N.V."}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const extracted = extractReusableExamFromSubmissions(exam.submissions);
                                        if (!extracted) {
                                          showNotify(
                                            "error",
                                            "Impossibile clonare questa prova: le consegne archiviate hanno ancora le soluzioni differite bloccate o una struttura incompleta."
                                          );
                                          return;
                                        }
                                        if (jsonText.trim()) {
                                          setPreviousJsonBackup({
                                            json: jsonText,
                                            title: materia,
                                            reason: `Prima di riusare "${extracted.title}"`,
                                          });
                                        }
                                        setLoadedLibraryItemId(null);
                                        setJsonText(extracted.formattedJson);
                                        setMateria(extracted.title);
                                        setTargetClass("");
                                        validateExamJSON(extracted.formattedJson);
                                        window.scrollTo({ top: 0, behavior: "smooth" });
                                        showNotify(
                                          "success",
                                          `Traccia "${extracted.title}" caricata nell'editor! Imposta classe e nuovo PIN per riproporla.`
                                        );
                                      }}
                                      className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-[#DCE2EC] dark:border-white/[0.08] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                                      title="Clona e ricarica questa verifica nell'editor per riproporla a un'altra classe o con un nuovo PIN"
                                    >
                                      <Copy className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                                      <span className="hidden sm:inline">Riusa Traccia</span>
                                    </button>
                                    {(() => {
                                      const deferredExamSubs = exam.submissions.filter((s) => !!s.Soluzioni_Differite);
                                      if (deferredExamSubs.length === 0) return null;
                                      return (
                                        <button
                                          type="button"
                                          disabled={bulkUnlockingDeferred}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleBulkUnlockDeferredSubmissions(deferredExamSubs);
                                          }}
                                          className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500 text-amber-800 dark:text-amber-200 hover:text-slate-950 border border-amber-500/40 text-xs font-bold rounded-xl transition-all cursor-pointer disabled:opacity-40"
                                          title={`Sblocca e pubblica subito le soluzioni differite per tutte le ${deferredExamSubs.length} consegne di questa prova`}
                                        >
                                          <Unlock className="w-3.5 h-3.5" />
                                          <span>Sblocca ({deferredExamSubs.length})</span>
                                        </button>
                                      );
                                    })()}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setRegisterExportScope({
                                          submissions: exam.submissions,
                                          scopeLabel: `${exam.title}${exam.pin !== "—" ? ` · PIN ${exam.pin}` : ""}`,
                                          filenameBase: exam.pin !== "—" ? `registro_pin_${exam.pin}` : `registro_${exam.title}`,
                                        });
                                      }}
                                      className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-500/15 hover:bg-blue-500 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-500/35 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                                      title="Esporta voti formattati per Argo DidUP, ClasseViva o Axios con arrotondamento personalizzato"
                                    >
                                      <FileText className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Argo / CV</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleExportSingleExamCSV(exam);
                                      }}
                                      className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-600/20 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-500/30 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                                      title="Esporta il tabellone completo di questa singola prova in CSV per il registro elettronico"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">CSV Prova</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPrintableLedgerScope({
                                          submissions: exam.submissions,
                                          examTitle: exam.title,
                                          pin: exam.pin,
                                        });
                                      }}
                                      className="flex items-center gap-1 px-2.5 py-1.5 bg-sky-600/20 hover:bg-sky-600 text-sky-700 dark:text-sky-300 hover:text-white border border-sky-500/30 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                                      title="Apri il Tabellone Scrutinio A4 (anteprima, stampa diretta e download PDF con firma docente)"
                                    >
                                      <Printer className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Tabellone PDF</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={isExportingZip}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const zipName = `verifiche_${exam.title}_pin_${exam.pin}`;
                                        handleExportZip(exam.submissions, zipName);
                                      }}
                                      className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-[#DCE2EC] dark:border-white/[0.08] text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-40"
                                      title={`Scarica tutti i ${exam.submissions.length} PDF individuali di questa prova in un unico archivio compresso ZIP per il registro elettronico`}
                                    >
                                      <Archive className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                                      <span className="hidden sm:inline">ZIP di Classe ({exam.submissions.length})</span>
                                      <span className="sm:hidden">ZIP ({exam.submissions.length})</span>
                                    </button>

                                    {/* Delete Exam Group Button with confirmation */}
                                    {confirmDeleteExamKey === exam.key ? (
                                      <div 
                                        onClick={(e) => e.stopPropagation()} 
                                        className="flex items-center gap-1.5 bg-red-50 dark:bg-red-950/90 border border-red-500/40 p-1 rounded-xl animate-fadeIn"
                                      >
                                        <span className="text-[10px] text-red-800 dark:text-red-200 font-bold px-1.5 whitespace-nowrap">
                                          Eliminare {exam.totalStudents} {exam.totalStudents === 1 ? "consegna" : "consegne"}?
                                        </span>
                                        <button
                                          type="button"
                                          disabled={isDeletingExamGroup === exam.key}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDeleteExamGroup(exam);
                                          }}
                                          className="px-2 py-1 bg-red-600 hover:bg-red-500 text-white font-bold text-[10px] rounded-lg transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1 shadow-sm"
                                        >
                                          {isDeletingExamGroup === exam.key ? (
                                            <RefreshCw className="w-3 h-3 animate-spin" />
                                          ) : (
                                            <Trash2 className="w-3 h-3" />
                                          )}
                                          <span>Sì, elimina</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isDeletingExamGroup === exam.key}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setConfirmDeleteExamKey(null);
                                          }}
                                          className="px-2 py-1 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] rounded-lg transition-colors cursor-pointer"
                                        >
                                          Annulla
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setConfirmDeleteExamKey(exam.key);
                                        }}
                                        className="flex items-center gap-1 px-2.5 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 border border-red-500/20 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                                        title={`Elimina questa prova ("${exam.title}") e tutte le relative ${exam.totalStudents} consegne`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span className="hidden sm:inline">Elimina Gruppo</span>
                                      </button>
                                    )}

                                    <div className="p-1.5 rounded-lg bg-slate-900/[0.03] dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0">
                                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Expanded Roster for this Exam */}
                              {isExpanded && (
                                <div className="p-4 bg-white dark:bg-[#131820]/70 border-t border-slate-200/80 dark:border-white/5 space-y-3 animate-fadeIn">
                                  <Suspense fallback={null}>
                                    <ExamItemAnalysisPanel
                                      submissions={exam.submissions}
                                      examTitle={exam.title}
                                      blindGradingMode={blindGradingMode}
                                      getAuthHeaders={getAuthHeaders}
                                      libraryExams={library}
                                      onGenerateRecoveryExam={(prefill) => {
                                        setAiModalPrefill(prefill);
                                        setShowAiModal(true);
                                      }}
                                    />
                                  </Suspense>
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/5 pb-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                                        <Users className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
                                        <span>Elenco Studenti che hanno svolto questa prova ({exam.submissions.length})</span>
                                      </p>
                                      {examRosterSort === "grade_desc" && (
                                        <span className="text-[11px] font-mono font-semibold text-blue-700 dark:text-blue-400">
                                          Ordinati per Voto IA decrescente (10 → 1)
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-3 text-[10px] flex-wrap justify-between sm:justify-end">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-slate-600 dark:text-slate-400">Ordina:</span>
                                        <select
                                          aria-label="Ordina consegne della prova"
                                          value={examRosterSort}
                                          onChange={(e) => setExamRosterSort(e.target.value as any)}
                                          className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] text-slate-900 dark:text-[#F3F5F8] text-[10px] rounded-lg px-2 py-0.5 outline-none font-medium cursor-pointer"
                                        >
                                          <option value="grade_desc">Voto IA decrescente (10 → 1)</option>
                                          <option value="grade_asc">Voto IA crescente (1 → 10)</option>
                                          <option value="name_asc">Nome studente (A–Z)</option>
                                          <option value="recent">Consegna recente</option>
                                        </select>
                                      </div>
                                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400 border-l border-[#DCE2EC] dark:border-white/10 pl-3">
                                        <span>Max: <b className="text-blue-700 dark:text-blue-300">{exam.highestGrade}</b></span>
                                        <span>•</span>
                                        <span>Min: <b className="text-amber-700 dark:text-amber-300">{exam.lowestGrade}</b></span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="overflow-x-auto border border-slate-200/80 dark:border-white/5 rounded-xl">
                                    <table className="w-full text-left border-collapse text-xs">
                                      <thead>
                                        <tr className="bg-slate-50 dark:bg-[#0C0F14] text-slate-600 dark:text-slate-400 uppercase tracking-wider font-bold text-[9px] border-b border-slate-200/80 dark:border-white/5 select-none">
                                          <th className="p-2 text-center w-12">#</th>
                                          <th 
                                            onClick={() => setExamRosterSort(prev => prev === "name_asc" ? "grade_desc" : "name_asc")}
                                            className="p-2 cursor-pointer hover:text-slate-900 dark:hover:text-white transition-colors"
                                            title="Clicca per ordinare per nome studente"
                                          >
                                            <span className="inline-flex items-center gap-1">
                                              <span>Studente</span>
                                              {examRosterSort === "name_asc" && <span className="text-blue-700 dark:text-blue-400 font-bold">↓</span>}
                                            </span>
                                          </th>
                                          <th 
                                            onClick={() => setExamRosterSort(prev => prev === "grade_desc" ? "grade_asc" : "grade_desc")}
                                            className="p-2 text-center cursor-pointer hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                                            title="Clicca per invertire ordinamento Voto IA"
                                          >
                                            <span className="inline-flex items-center gap-1 justify-center">
                                              <span>Voto IA</span>
                                              {examRosterSort === "grade_desc" && <span className="text-blue-700 dark:text-blue-400 font-bold">↓</span>}
                                              {examRosterSort === "grade_asc" && <span className="text-blue-700 dark:text-blue-400 font-bold">↑</span>}
                                            </span>
                                          </th>
                                          <th className="p-2 text-center">Autoval.</th>
                                          <th className="p-2 text-center">Integrità</th>
                                          <th 
                                            onClick={() => setExamRosterSort("recent")}
                                            className="p-2 cursor-pointer hover:text-slate-900 dark:hover:text-white transition-colors"
                                            title="Clicca per ordinare per orario di consegna"
                                          >
                                            <span className="inline-flex items-center gap-1">
                                              <span>Orario Consegna</span>
                                              {examRosterSort === "recent" && <span className="text-blue-700 dark:text-blue-400 font-bold">↓</span>}
                                            </span>
                                          </th>
                                          <th className="p-2 text-right">Azioni</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-200/80 dark:divide-white/5 bg-slate-50/80 dark:bg-[#0C0F14]/40">
                                        {(() => {
                                          const visibleExamSubs = filterStatus === "all"
                                            ? exam.submissions
                                            : exam.submissions.filter((s) => matchesStatusFilter(s));
                                          const sortedExamSubs = [...visibleExamSubs].sort((a, b) => {
                                            if (examRosterSort === "grade_desc") {
                                              const gradeA = submissionMetaMap.get(a.id)?.numericGrade ?? -1;
                                              const gradeB = submissionMetaMap.get(b.id)?.numericGrade ?? -1;
                                              if (gradeB !== gradeA) return gradeB - gradeA;
                                              return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                                            }
                                            if (examRosterSort === "grade_asc") {
                                              const rawA = submissionMetaMap.get(a.id)?.numericGrade ?? -1;
                                              const rawB = submissionMetaMap.get(b.id)?.numericGrade ?? -1;
                                              const gradeA = rawA < 0 ? 99 : rawA;
                                              const gradeB = rawB < 0 ? 99 : rawB;
                                              if (gradeA !== gradeB) return gradeA - gradeB;
                                              return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                                            }
                                            if (examRosterSort === "name_asc") {
                                              if (blindGradingMode) {
                                                return getSubmissionBlindCode(a).localeCompare(getSubmissionBlindCode(b));
                                              }
                                              return (a.Nome || "").localeCompare(b.Nome || "");
                                            }
                                            return safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp);
                                          });
                                          const orderedIds = sortedExamSubs.map((s) => s.id);
                                          return sortedExamSubs.map((sub, sIdx) => {
                                            const meta = submissionMetaMap.get(sub.id);
                                            const violations = meta?.totalViolations ?? ((sub.AntiCopia_TabSwitch || 0) + (sub.AntiCopia_IncollaBloccato || 0) + (sub.AntiCopia_SchermoDiviso || 0));
                                            const subGradeLabel = meta?.displayGrade ?? displaySubmissionGrade(sub);
                                            return (
                                              <tr key={sub.id} className="hover:bg-slate-900/[0.04] dark:hover:bg-white/5 transition-colors">
                                                <td className="p-2 text-center font-mono font-bold text-xs tabular-nums">
                                                  {examRosterSort === "grade_desc" ? (
                                                    sIdx === 0 ? <span className="text-[#4338CA] dark:text-[#818CF8] font-extrabold" title="1° Posto">1°</span> :
                                                    sIdx === 1 ? <span className="text-slate-700 dark:text-[#C6D0DF] font-extrabold" title="2° Posto">2°</span> :
                                                    sIdx === 2 ? <span className="text-[#4338CA]/90 dark:text-[#818CF8]/80 font-extrabold" title="3° Posto">3°</span> :
                                                    <span className="text-slate-500 dark:text-[#6F7B91]">{sIdx + 1}</span>
                                                  ) : (
                                                    <span className="text-slate-500 dark:text-[#6F7B91]">{sIdx + 1}</span>
                                                  )}
                                                </td>
                                              <td className="p-2">
                                                {blindGradingMode ? (
                                                  <span className="font-mono font-bold text-[#4338CA] dark:text-[#818CF8]">
                                                    Studente {getSubmissionBlindCode(sub)}
                                                  </span>
                                                ) : (
                                                  <div>
                                                    <p className="font-semibold text-slate-900 dark:text-[#F3F5F8]">{sub.Nome || "Anonimo"}</p>
                                                    <p className="text-[10px] text-slate-600 dark:text-[#8E9AAE] font-mono truncate">
                                                      {formatSubmissionEmailOrCode(sub, { prefix: "Pseudonimizzazione · " })}
                                                    </p>
                                                  </div>
                                                )}
                                              </td>
                                              <td className={`p-2 text-center font-extrabold font-mono text-xs sm:text-sm ${subGradeLabel === "N.V." ? "text-rose-700 dark:text-rose-400" : "text-blue-700 dark:text-blue-400"}`}>
                                                <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                                                  <span>{subGradeLabel}</span>
                                                  {meta?.objectiveScoreLabel && (
                                                    <span
                                                      className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 dark:bg-[#1B222D]/90 text-slate-700 dark:text-slate-300 border border-[#DCE2EC] dark:border-white/10 whitespace-nowrap"
                                                      title={`Quesiti giusti: ${meta.objectiveScoreLabel}`}
                                                    >
                                                      {meta.objectiveScoreLabel}
                                                    </span>
                                                  )}
                                                </div>
                                              </td>
                                              <td
                                                className="p-2 text-center text-[#4338CA] dark:text-[#818CF8] font-mono text-xs"
                                                title={sub.Autovalutazione || undefined}
                                              >
                                                {formatSelfAssessmentDisplay(sub.Autovalutazione, { emptyLabel: "—", compact: true }).text}
                                              </td>
                                              <td className="p-2 text-center">
                                                {violations > 0 ? (
                                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                                    {violations} segn.
                                                  </span>
                                                ) : (
                                                  <span className="text-blue-700 dark:text-blue-400 font-bold font-mono">✓</span>
                                                )}
                                              </td>
                                              <td className="p-2 text-slate-600 dark:text-slate-400 text-[10px]">
                                                {formatItalianDateTime(sub.Timestamp, "short", "N/D")}
                                              </td>
                                              <td className="p-2 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setPrintableSub(sub);
                                                      setShowPrintModal(true);
                                                    }}
                                                    className="p-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] rounded-lg transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08]"
                                                    title="Stampa Scheda Valutazione A4 / PDF"
                                                    aria-label="Stampa scheda valutazione A4 o PDF"
                                                  >
                                                    <Printer className="w-3.5 h-3.5" />
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setSpeedGraderScopeIds(orderedIds);
                                                      setSelectedSub(sub);
                                                    }}
                                                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white font-bold text-[10px] rounded-lg transition-colors cursor-pointer"
                                                  >
                                                    Esamina
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => handleExportPDF(sub)}
                                                    className="p-1.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 rounded-lg transition-colors cursor-pointer border border-[#DCE2EC] dark:border-white/[0.08]"
                                                    title="Scarica PDF Esito"
                                                    aria-label="Scarica PDF esito"
                                                  >
                                                    <Download className="w-3.5 h-3.5" />
                                                  </button>

                                                  {confirmDeleteId === sub.id ? (
                                                    <div className="flex items-center gap-1 bg-red-50 dark:bg-red-950/60 border border-red-500/40 p-0.5 rounded-lg animate-fadeIn">
                                                      <button
                                                        type="button"
                                                        onClick={() => handleDeleteSubmissionDirectly(sub.id)}
                                                        className="px-1.5 py-0.5 bg-red-600 hover:bg-red-500 text-white font-bold text-[9px] rounded transition-colors cursor-pointer select-none"
                                                        title="Conferma eliminazione"
                                                      >
                                                        Sì
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() => setConfirmDeleteId(null)}
                                                        className="px-1.5 py-0.5 bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[9px] rounded transition-colors cursor-pointer select-none"
                                                        title="Annulla"
                                                      >
                                                        No
                                                      </button>
                                                    </div>
                                                  ) : (
                                                    <button
                                                      type="button"
                                                      onClick={() => setConfirmDeleteId(sub.id)}
                                                      className="p-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-400 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors cursor-pointer border border-red-500/20"
                                                      title="Elimina questa singola consegna"
                                                      aria-label="Elimina questa singola consegna"
                                                    >
                                                      <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                  )}
                                                </div>
                                              </td>
                                            </tr>
                                          );
                                          });
                                        })()}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* VIEW B: CHRONOLOGICAL (All submissions row by row) */}
                {submissionViewMode === "chronological" && (
                  <TeacherChronologicalTable
                    filteredSubmissions={filteredSubmissions}
                    submissionMetaMap={submissionMetaMap}
                    chronologicalSortBy={chronologicalSortBy}
                    setChronologicalSortBy={setChronologicalSortBy}
                    loadingSubmissions={loadingSubmissions}
                    blindGradingMode={blindGradingMode}
                    recalculatingId={recalculatingId}
                    confirmDeleteId={confirmDeleteId}
                    setConfirmDeleteId={setConfirmDeleteId}
                    displaySubmissionGrade={displaySubmissionGrade}
                    onRecalculateGrade={handleTableRecalculateGrade}
                    onInspectSubmission={handleTableInspectSubmission}
                    onPrintSubmission={handleTablePrintSubmission}
                    onDeleteSubmission={handleTableDeleteSubmission}
                  />
                )}
              </>
            )}
          </div>
        </div>

      </div>

      {selectedSub && (() => {
        const subMap = new Map(decodedSubmissions.map((s) => [s.id, s]));
        const resolvedSelectedSub = selectedSub ? subMap.get(selectedSub.id) || selectedSub : null;
        const speedGraderList: SavedSubmission[] =
          speedGraderScopeIds && speedGraderScopeIds.length > 0
            ? speedGraderScopeIds.map((id) => subMap.get(id)).filter((s): s is SavedSubmission => Boolean(s))
            : filteredSubmissions;
        const speedIdx = resolvedSelectedSub ? speedGraderList.findIndex((s) => s.id === resolvedSelectedSub.id) : -1;
        return (
          <Suspense fallback={null}>
            <SubmissionDetailModal
              submission={resolvedSelectedSub}
              blindGradingMode={blindGradingMode}
              recalculatingId={recalculatingId}
              hasGradeDiscrepancy={resolvedSelectedSub ? hasGradeDiscrepancy(resolvedSelectedSub) : false}
              isBorderline={resolvedSelectedSub ? isBorderlineSubmission(resolvedSelectedSub) : false}
              displayGrade={resolvedSelectedSub ? displaySubmissionGrade(resolvedSelectedSub) : ""}
              clusterInfractionsHint={clusterInfractionsHint}
              onClose={() => {
                setSelectedSub(null);
                setSpeedGraderScopeIds(null);
              }}
              onRecalculateGrade={handleRecalculateGrade}
              onExportPDF={handleExportPDF}
              onOpenPrintModal={(sub) => {
                setPrintableSub(sub);
                setShowPrintModal(true);
              }}
              onManualGradeSave={handleManualGrade}
              onUpdateClass={handleUpdateSubmissionClass}
              onReassignZeroPiiCode={handleReassignZeroPiiCode}
              onOpenZeroPiiModal={() => setShowZeroPiiModal(true)}
              availableClassSuggestions={normalizedClassSuggestions}
              onValidateSubmission={handleValidateSubmission}
              validatingId={validatingId}
              onRetouchSubjectiveItem={handleRetouchSubjectiveItem}
              getAuthHeaders={getAuthHeaders}
              libraryExams={library}
              currentIndex={speedIdx >= 0 ? speedIdx : undefined}
              totalCount={speedIdx >= 0 ? speedGraderList.length : undefined}
              onNavigate={
                speedIdx >= 0
                  ? (dir) => {
                      const nextIdx = dir === "prev" ? speedIdx - 1 : speedIdx + 1;
                      const nextSub = speedGraderList[nextIdx];
                      if (nextSub) setSelectedSub(nextSub);
                    }
                  : undefined
              }
            />
          </Suspense>
        );
      })()}

      {/* AI Exam Generator Modal */}
      {showAiModal && (
        <Suspense fallback={null}>
          <AiExamGeneratorModal
            isOpen={showAiModal}
            initialPrefill={aiModalPrefill}
            onClose={() => {
              setShowAiModal(false);
              setAiModalPrefill(null);
            }}
            onApplyExam={async (generatedJson, newTitle, parallelVariant) => {
              setLoadedLibraryItemId(null);
              setJsonText(generatedJson);
              if (newTitle) setMateria(newTitle);
              validateExamJSON(generatedJson);
              await handleSaveToLibrary("Generatore IA", generatedJson, newTitle, { asNew: true });
              if (parallelVariant?.formattedJson) {
                await handleSaveToLibrary("Generatore IA (Fila B)", parallelVariant.formattedJson, parallelVariant.title, { asNew: true });
                showNotify("success", `Salvate entrambe le varianti in Libreria: "${newTitle}" e "${parallelVariant.title}".`);
              }
              setAiModalPrefill(null);
            }}
          />
        </Suspense>
      )}

      {/* Google Forms Import Modal */}
      {showFormsModal && (
        <Suspense fallback={null}>
          <GoogleFormsImportModal
            isOpen={showFormsModal}
            onClose={() => setShowFormsModal(false)}
            defaultTitle={materia.trim() || undefined}
            onApplyExam={(importedJson, importedTitle) => {
              setLoadedLibraryItemId(null);
              setJsonText(importedJson);
              if (importedTitle) setMateria(importedTitle);
              validateExamJSON(importedJson);
              handleSaveToLibrary("Google Moduli", importedJson, importedTitle, { asNew: true });
            }}
          />
        </Suspense>
      )}

      {/* Printable Report Modal */}
      {showPrintModal && (() => {
        const resolvedPrintableSub = printableSub
          ? decodedSubmissions.find((s) => s.id === printableSub.id) || printableSub
          : null;
        const parsedPrintableExam = safeParseJson(resolvedPrintableSub?.Domande_Esame);
        return (
        <Suspense fallback={null}>
          <PrintableReportModal
            isOpen={showPrintModal}
            onClose={() => {
              setShowPrintModal(false);
              setPrintableSub(null);
            }}
            submission={resolvedPrintableSub}
            blindGradingMode={blindGradingMode}
            examTitle={
              resolvedPrintableSub?.Session_Titolo ||
              parsedPrintableExam?.title ||
              resolvedPrintableSub?.Tipo ||
              "Verifica Scolastica"
            }
            examImages={parsedPrintableExam?.images}
          />
        </Suspense>
        );
      })()}

      {/* Printable A4 Exam / Class Ledger Modal ("Tabellone Scrutinio PDF") */}
      {printableLedgerScope && (
        <Suspense fallback={null}>
          <PrintableLedgerModal
            isOpen={Boolean(printableLedgerScope)}
            onClose={() => setPrintableLedgerScope(null)}
            submissions={printableLedgerScope.submissions}
            examTitle={printableLedgerScope.examTitle}
            pin={printableLedgerScope.pin}
            filterLabel={printableLedgerScope.filterLabel}
            blindMode={blindGradingMode}
            onNotify={showNotify}
          />
        </Suspense>
      )}

      {/* Zero-PII Local Roster & Encrypted Key Vault Modal */}
      {showZeroPiiModal && (
        <Suspense fallback={null}>
          <ZeroPiiRosterModal
            isOpen={showZeroPiiModal}
            onClose={() => {
              setShowZeroPiiModal(false);
              setZeroPiiModalClassHint("");
            }}
            rosters={zeroPiiRosters}
            onChangeRosters={(next) => {
              setZeroPiiRosters(next);
              saveZeroPiiSessionCache(next);
            }}
            onClearLocalKey={() => {
              setZeroPiiRosters([]);
              clearZeroPiiSessionCache();
            }}
            defaultClassName={zeroPiiModalClassHint || targetClass}
          />
        </Suspense>
      )}

      {/* Pre-flight Student / BES Exam Preview Modal */}
      {showPreviewModal && (
        <Suspense fallback={null}>
          <ExamPreviewModal
            isOpen={showPreviewModal}
            onClose={() => setShowPreviewModal(false)}
            examData={safeParseJson(jsonText)}
            titleOverride={materia}
            defaultReadAloudEnabled={allowQuestionReadAloud}
          />
        </Suspense>
      )}

      {/* Educational Access & Concurrency Help Modal */}
      {showAccessHelpModal && (
        <Suspense fallback={null}>
          <TeacherAccessHelpModal
            isOpen={showAccessHelpModal}
            onClose={() => setShowAccessHelpModal(false)}
          />
        </Suspense>
      )}

      {/* Electronic Register Export Modal (Argo DidUP / ClasseViva / Axios / Standard) */}
      {Boolean(registerExportScope) && (
        <Suspense fallback={null}>
          <ElectronicRegisterExportModal
            isOpen={Boolean(registerExportScope)}
            onClose={() => setRegisterExportScope(null)}
            submissions={registerExportScope?.submissions || []}
            scopeLabel={registerExportScope?.scopeLabel || ""}
            filenameBase={registerExportScope?.filenameBase || "registro_elettronico"}
            blindMode={blindGradingMode}
            zeroPiiLookupMap={zeroPiiLookupMap}
            onOpenZeroPiiModal={() => setShowZeroPiiModal(true)}
            onExportComplete={(msg) => showNotify("success", msg, 5000)}
          />
        </Suspense>
      )}

      {/* Archive & Cleanup Modal */}
      {showArchiveModal && (
        <Suspense fallback={null}>
          <TeacherArchiveModal
            isOpen={showArchiveModal}
            onClose={() => setShowArchiveModal(false)}
            teacherEmail={user?.email || ""}
            submissions={submissions}
            examOptions={examSummaries.map((ex) => ({
              key: ex.key,
              pin: ex.pin,
              title: ex.title,
              count: ex.submissions.length,
              latestDate: formatItalianDateTime(ex.latestDate, "date", "N/D"),
            }))}
            activeSessions={activeSessions}
            getExamKey={getSubmissionExamGroupKey}
            onPurgeArchived={handlePurgeArchivedData}
          />
        </Suspense>
      )}

      {/* Floating ZIP Export Progress Indicator */}
      {isExportingZip && zipProgress && (
        <div className="fixed bottom-6 right-6 z-50 bg-white dark:bg-[#131820] border border-blue-500/35 shadow-[0_20px_60px_rgba(0,0,0,0.65)] rounded-2xl p-4 flex items-center gap-3 animate-fadeIn text-slate-900 dark:text-[#F3F5F8]">
          <div className="p-2.5 bg-blue-500/12 border border-blue-500/25 rounded-xl text-blue-700 dark:text-blue-400">
            <RefreshCw className="w-5 h-5 animate-spin" />
          </div>
          <div className="pr-2">
            <p className="text-xs font-bold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
              <Archive className="w-3.5 h-3.5 text-[#4338CA] dark:text-[#818CF8]" />
              <span>Generazione Archivio ZIP in corso...</span>
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-[#8E9AAE]">
              Elaborazione PDF {zipProgress.current} di {zipProgress.total} ({Math.round((zipProgress.current / zipProgress.total) * 100)}%)
            </p>
            <div className="w-52 bg-slate-100 dark:bg-[#0C0F14] border border-slate-200/80 dark:border-white/[0.06] h-1.5 rounded-full mt-1.5 overflow-hidden">
              <div
                className="bg-blue-500 h-full transition-all duration-150"
                style={{ width: `${(zipProgress.current / zipProgress.total) * 100}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {appAlert && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Avviso applicazione"
          onClick={() => setAppAlert(null)}
          className="fixed inset-0 bg-slate-900/50 dark:bg-[#080A0E]/85 z-[9999] flex flex-col justify-center items-center p-6 text-center leading-relaxed backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-2xl p-6 max-w-md w-full shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
          >
            <p className="text-sm text-slate-900 dark:text-[#F3F5F8] mb-6 whitespace-pre-line text-left leading-relaxed">
              {appAlert.msg}
            </p>
            <button
              type="button"
              onClick={() => setAppAlert(null)}
              className="px-8 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition-colors cursor-pointer active:scale-95"
            >
              OK
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
