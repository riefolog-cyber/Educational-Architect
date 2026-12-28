import React, { useState, useEffect, useRef, Suspense } from "react";
export const __moduleReact = React;
// jspdf è caricato dinamicamente in handleExportPDF per non pesare il bundle iniziale

import { 
  collection, 
  getDocs, 
  getDocsFromCache,
  doc, 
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
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Layers,
  Copy,
  Check,
  PlusCircle,
  FileUp,
  Archive,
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
import { SavedSubmission, LiveSessionSummary, ExamSummary, StudentSummary, ClassSummary, AiModalPrefill } from "../types";
import { TtsVoiceName, pickBestItalianSpeechVoice } from "../utils/speechUtils";
import { serializeBoundedJson } from "../utils/submissionSerialization";
import {
  normalizeClassLabel,
  parseAllowedClassList,
  resolveSubmissionClass,
  compareClassLabels,
  buildClassSummaries,
  UNSPECIFIED_CLASS_LABEL
} from "../utils/classGrouping";
import { formatItalianDateTime, formatItalianScholasticGrade, formatObjectiveScoreLabel, isFibAnswerCorrect, mcWeightedScore, fibWeightedScore, detectGradeDiscrepancy, parseFlexibleTimestampMs, parseItalianGrade, computeGradeBreakdown, extractBreakdownFromSubmission, auditSubjectiveEvaluation, applySubjectiveRetouchToDetails, isSubmissionPendingGrade, getPendingSubjectiveCount, safeParseJson, isWorkbookExamData, collectExamMultipleChoice, collectQuizOpenEnded, collectWorkbookFillInTheBlank, collectWorkbookReflections, copyTextToClipboard } from "../utils";
import {
  getSubmissionBlindCode,
  getStudentRosterBlindCode,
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
import ExamWorkloadBadge from "./ExamWorkloadBadge";
import { computeStudentProgressTrend, StudentGradeSample } from "../utils/studentTrend";
import { ClassSubmissionSample } from "../utils/classDistribution";
import { parseSelfAssessmentGrade } from "../utils/metacognitiveCalibration";
import { countTodaySubmissions } from "../utils/archiveCleanup";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import { useExamLaunchConfig } from "../hooks/useExamLaunchConfig";
const TeacherChronologicalTable = lazyWithRetry(
  () => import("./TeacherChronologicalTable").then((m) => ({ default: m.TeacherChronologicalTable })),
  "teacher_chronological_tab"
);
const TeacherByStudentTab = lazyWithRetry(() => import("./TeacherByStudentTab"), "teacher_by_student_tab");
const TeacherByClassTab = lazyWithRetry(() => import("./TeacherByClassTab"), "teacher_by_class_tab");
const TeacherByExamTab = lazyWithRetry(() => import("./TeacherByExamTab"), "teacher_by_exam_tab");
const TeacherAiReviewPanel = lazyWithRetry(() => import("./TeacherAiReviewPanel"), "teacher_ai_review_panel");
const TeacherSessionControlsGrid = lazyWithRetry(
  () => import("./TeacherSessionControlsGrid").then((m) => ({ default: m.TeacherSessionControlsGrid })),
  "teacher_session_controls_grid"
);
import { handleTablistKeyDown } from "../utils/tablistKeyboard";
const ExamLibraryPanel = lazyWithRetry(() => import("./ExamLibraryPanel"), "exam_library");
const AiExamGeneratorModal = lazyWithRetry(() => import("./AiExamGeneratorModal"), "ai_exam_gen");
const ClassroomLiveMonitor = lazyWithRetry(() => import("./ClassroomLiveMonitor"), "live_monitor");
const PrintableReportModal = lazyWithRetry(() => import("./PrintableReportModal"), "printable_report");
const PrintableLedgerModal = lazyWithRetry(() => import("./PrintableLedgerModal"), "printable_ledger");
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
} from "../utils/examSecurity";
import { extractReusableExamFromSubmissions } from "../utils/examPreview";
import { fetchWithAuthRetry, fetchWithTimeout, withPromiseTimeout } from "../utils/networkResilience";
import {
  partitionPendingNvSubmissions,
  selectAutoRecoverableExpiredNvSubmissions,
  selectDueSessionExpiryFinalizations,
  selectOrphanedArchivedSessionsToPurge,
} from "../utils/examExpiryGrading";
import {
  ZeroPiiClassRoster,
  buildZeroPiiLookupMap,
  clearZeroPiiSessionCache,
  extractZeroPiiCodeFromEntity,
  getSubmissionStudentGroupKey,
  inferClassFromZeroPiiCode,
  isValidZeroPiiCode,
  isZeroPiiSubmission,
  loadZeroPiiSessionCache,
  normalizeZeroPiiCode,
  resolveZeroPiiDisplayName,
  saveZeroPiiSessionCache,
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

// requestAiReevaluation è caricato dinamicamente da ../utils/teacherAiReeval solo quando il docente avvia un ricalcolo o una chiusura automatica.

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
  const validatedExamForWorkload = React.useMemo(
    () => (validationOk && jsonText.trim() ? safeParseJson(jsonText) : null),
    [validationOk, jsonText]
  );
  const handleApplyRecommendedMinutes = React.useCallback((minutes: number) => {
    const next = new Date();
    next.setMinutes(next.getMinutes() + minutes);
    const hours = String(next.getHours()).padStart(2, "0");
    const mins = String(next.getMinutes()).padStart(2, "0");
    setIsExpiryCustom(true);
    setExpiryTime(`${hours}:${mins}`);
  }, []);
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
  const {
    randomizeQuestions,
    setRandomizeQuestions,
    deferSolutions,
    setDeferSolutions,
    autoReleaseSolutions,
    setAutoReleaseSolutions,
    enforceMinSubmitTime,
    setEnforceMinSubmitTime,
    besExtraTimePercent,
    setBesExtraTimePercent,
    besReduceDistractors,
    setBesReduceDistractors,
    besAutoOpenBar,
    setBesAutoOpenBar,
    mixFilaAB,
    setMixFilaAB,
    filaBExamJson,
    setFilaBExamJson,
    filaBTitle,
    setFilaBTitle,
    validatedFilaBForWorkload,
    generatingFilaB,
    setGeneratingFilaB,
    allowQuestionReadAloud,
    setAllowQuestionReadAloud,
    allowRecoveryPlan,
    setAllowRecoveryPlan,
    disableAiOpenGrading,
    setDisableAiOpenGrading,
    zeroPiiMode,
    setZeroPiiMode,
  } = useExamLaunchConfig();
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
  const [previewInitialPrintMode, setPreviewInitialPrintMode] = useState<"single" | "dual">("single");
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
    try {
      const { importOfflineReceiptsOnDemand } = await import("../utils/teacherOfflineReceipts");
      await importOfflineReceiptsOnDemand({
        files,
        userEmail: user?.email || "",
        onMerged: (newlyMerged) => {
          setSubmissions((prev) => {
            const byId = new Map<string, SavedSubmission>();
            for (const item of prev) byId.set(item.id, item);
            for (const item of newlyMerged) byId.set(item.id, item);
            return Array.from(byId.values()).sort((a, b) => safeTimeMs(b.Timestamp) - safeTimeMs(a.Timestamp));
          });
        },
        onQuotaBanner: (message) => setFirestoreQuotaBanner(message),
        showNotify,
      });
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
    const { activateSessionOnDemand } = await import("../utils/teacherActivateSession");
    await activateSessionOnDemand({
      pin,
      expiryTime,
      isExpiryCustom,
      jsonText,
      materia,
      mixFilaAB,
      filaBExamJson,
      filaBTitle,
      randomizeQuestions,
      deferSolutions,
      autoReleaseSolutions,
      enforceMinSubmitTime,
      besExtraTimePercent,
      besReduceDistractors,
      besAutoOpenBar,
      allowQuestionReadAloud,
      allowRecoveryPlan,
      disableAiOpenGrading,
      zeroPiiMode,
      targetClass,
      restrictToAllowedClasses,
      activeSessions,
      userEmail: user?.email || "",
      userUid: user?.uid || "",
      validateExamJSON,
      purgeLiveStudents,
      setPinStatus,
      setAppAlert,
      setJsonText,
      setAutoCorrectionNotice,
      setFilaBExamJson,
      setFirestoreQuotaBanner,
      onSessionActivated: (createdSummary, targetPin, expiryDate) => {
        setActiveSessions((prev) => [createdSummary, ...prev.filter((s) => s.pin !== targetPin)]);
        lastSessionsLoadedAtRef.current = Date.now();
        setPinStatus(
          `✅ Sessione Live per il PIN ${targetPin} attivata (chiavi protette lato server)! Gli studenti bloccati possono essere sbloccati con 1 click dal Monitor d'Aula.`
        );
        setDashboardTab("live_monitor");
        setPin(targetPin);
        setMonitorPin(targetPin);
        const friendlyScadenza = expiryDate.toLocaleString("it-IT", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        });
        setAppAlert({
          msg: `Sessione attivata correttamente!\nPIN: ${targetPin}\nScadenza fissata alle: ${friendlyScadenza}`,
        });
      },
    });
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

  // Batch archive-and-purge handler invoked after ZIP safety export in TeacherArchiveModal (lazy-loaded)
  const handlePurgeArchivedData = async (
    submissionIds: string[],
    sessionPins: string[],
    onProgress: (done: number, total: number) => void
  ): Promise<{ deletedSubmissions: number; deletedSessions: number }> => {
    const { purgeArchivedDataOnDemand } = await import("../utils/teacherArchivePurge");
    return purgeArchivedDataOnDemand({
      submissionIds,
      sessionPins,
      onProgress,
      onSubmissionsDeleted: (idSet) => {
        setSubmissions((prev) => prev.filter((sub) => !idSet.has(sub.id)));
        if (selectedSub && idSet.has(selectedSub.id)) {
          setSelectedSub(null);
        }
      },
      onSessionsDeleted: (pinSet) => {
        setActiveSessions((prev) => prev.filter((s) => !pinSet.has(String(s.pin || "").trim().toUpperCase())));
      },
      onQuotaExceeded: () => {
        setFirestoreQuotaBanner(
          (prev) =>
            prev ||
            "Quota giornaliera gratuita Firestore esaurita: le operazioni Cloud sono sospese fino al reset automatico di domani."
        );
      },
      showNotify,
    });
  };

  // Single source of truth: compare the stored grade with an independent
  // recomputation from exam + answers + evaluations.
  const hasGradeDiscrepancy = (sub: SavedSubmission): boolean =>
    detectGradeDiscrepancy(sub);

  // Recalculates and repairs a single submission (shared by single click & bulk N.V. retry, lazy-loaded)
  const recalculateSingleSubmission = async (
    sub: SavedSubmission,
    options?: { silent?: boolean }
  ): Promise<{ grade: string }> => {
    const { recalculateSingleSubmissionOnDemand } = await import("../utils/teacherRecalculateSubmission");
    const { grade, updatedSub } = await recalculateSingleSubmissionOnDemand({
      sub,
      submissions,
      library,
      options,
      signal: reevalAbortRef.current?.signal,
      requestAiReevaluation: async (body, onQueueUpdate, abortSig) => {
        const { requestAiReevaluation } = await import("../utils/teacherAiReeval");
        return requestAiReevaluation(body, onQueueUpdate, abortSig);
      },
      persistSubmissionPatch,
      showNotify,
    });
    setSubmissions((prev) => prev.map((item) => (item.id === sub.id ? updatedSub : item)));
    setSelectedSub((prev) => (prev?.id === sub.id ? updatedSub : prev));
    return { grade };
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

  // Automatically resolves pending N.V. submissions and grades expired unsubmitted live_students (lazy-loaded)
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
      const { finalizeExpiredSessionGradesOnDemand } = await import("../utils/teacherFinalizeExpired");
      return await finalizeExpiredSessionGradesOnDemand({
        cleanPin,
        userEmail: user?.email || "",
        submissions,
        options,
        signal: reevalAbortRef.current?.signal,
        onProgress: (p) => setFinalizingExpiredProgress(p),
        recalculateSingleSubmission,
        reloadSubmissions: () => handleLoadSubmissions(),
        showNotify,
      });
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

  // Export single exam roster directly to CSV for class gradebook (lazy-loaded module)
  const handleExportSingleExamCSV = async (exam: ExamSummary) => {
    const { exportSingleExamCsv } = await import("../utils/teacherCsvExport");
    exportSingleExamCsv({
      exam,
      blindGradingMode,
      submissionMetaMap,
      displaySubmissionGrade,
    });
    showNotify(
      "success",
      `✅ CSV prova esportato (${describeExportIdentityMode(exam.submissions)}).`,
      4500
    );
  };

  // Export single class roster directly to CSV (lazy-loaded module)
  const handleExportSingleClassCSV = async (cls: ClassSummary) => {
    const { exportSingleClassCsv } = await import("../utils/teacherCsvExport");
    exportSingleClassCsv({
      cls,
      blindGradingMode,
      submissionMetaMap,
      displaySubmissionGrade,
      getSubmissionExamTitle,
    });
    showNotify(
      "success",
      `✅ CSV classe "${cls.className}" esportato (${describeExportIdentityMode(cls.submissions)}).`,
      4500
    );
  };

  // Export current list to CSV for Excel / Google Sheets (lazy-loaded module)
  const handleExportCSV = async () => {
    const { exportDashboardViewCsv } = await import("../utils/teacherCsvExport");
    const outcome = exportDashboardViewCsv({
      dashboardTab,
      submissionViewMode,
      blindGradingMode,
      filteredClassSummaries,
      filteredStudentSummaries,
      filteredExamSummaries,
      filteredSubmissions,
      submissionMetaMap,
      displaySubmissionGrade,
      getSubmissionExamTitle,
      describeExportIdentityMode,
    });
    if ("alertMsg" in outcome) {
      setAppAlert({ msg: outcome.alertMsg });
      return;
    }
    showNotify("success", outcome.notifyMsg, outcome.durationMs);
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

  const classAnalyticsSamplesMap = React.useMemo(() => {
    const map = new Map<string, ClassSubmissionSample[]>();
    classSummaries.forEach((cls) => {
      const samples: ClassSubmissionSample[] = [];
      cls.submissions.forEach((s) => {
        const meta = submissionMetaMap.get(s.id);
        const grade = meta?.numericGrade ?? -1;
        if (grade < 1 || grade > 10.5) return;
        const studentKey = getSubmissionStudentGroupKey(s);
        const zeroPiiCode = extractZeroPiiCodeFromEntity(s);
        const displayLabel = blindGradingMode
          ? `Studente ${getStudentRosterBlindCode(s.Email || studentKey)}`
          : s.Nome && s.Nome !== "Anonimo" && s.Nome !== "Studente"
          ? s.Nome
          : zeroPiiCode
          ? `Codice ${zeroPiiCode}`
          : s.Email || "Studente";
        samples.push({
          id: s.id,
          studentKey,
          displayLabel,
          timestampMs: meta?.timestampMs ?? safeTimeMs(s.Timestamp),
          grade,
          selfGrade: parseSelfAssessmentGrade(s.Autovalutazione),
        });
      });
      map.set(cls.className, samples);
    });
    return map;
  }, [classSummaries, submissionMetaMap, blindGradingMode]);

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

  const handleInspectSubmissionWithScope = React.useCallback(
    (sub: SavedSubmission, orderedIds: string[]) => {
      setSpeedGraderScopeIds(orderedIds);
      setSelectedSub(sub);
    },
    []
  );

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
                    aria-label="Materia o titolo verifica"
                    placeholder="es. Verifica di Storia — Il Novecento"
                    value={materia}
                    onChange={(e) => setMateria(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400/70 rounded-xl text-slate-900 dark:text-[#F3F5F8] placeholder-[#5F6C82] outline-none font-semibold transition-colors"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="teacher-session-pin" className="block text-xs font-medium text-slate-600 dark:text-[#A3AFBF]">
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
                      id="teacher-session-pin"
                      type="text"
                      aria-label="PIN identificativo della sessione"
                      aria-invalid={Boolean(pinStatus && /^(?:❌|⚠️)|errore|non valid|manca|impossibile/i.test(pinStatus)) || undefined}
                      aria-describedby={pinStatus ? "teacher-pin-status" : undefined}
                      placeholder="es. 3A12"
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] focus:border-blue-400/70 rounded-xl text-slate-900 dark:text-[#F3F5F8] placeholder-[#5F6C82] outline-none uppercase tracking-wider font-mono font-bold transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="teacher-target-class" className="block text-xs font-medium text-slate-600 dark:text-[#A3AFBF]">
                      Classi ammesse (opzionale)
                    </label>
                    <input
                      id="teacher-target-class"
                      type="text"
                      aria-label="Classi ammesse alla verifica"
                      aria-describedby={zeroPiiMode ? "teacher-zeropii-status" : undefined}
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
                    <label htmlFor="teacher-expiry-time" className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8] flex items-center gap-1.5">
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
                        id="teacher-expiry-time"
                        ref={timeInputRef}
                        type="time"
                        aria-label="Orario di scadenza della sessione"
                        aria-invalid={Boolean(expiryTime && !/^\d{2}:\d{2}$/.test(expiryTime)) || undefined}
                        aria-describedby={pinStatus && /scadenz|orari|durat|tempo/i.test(pinStatus) ? "teacher-pin-status" : undefined}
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
                    <div
                      id="teacher-pin-status"
                      role={/^(?:❌|⚠️)|errore|non valid|manca|impossibile/i.test(pinStatus) ? "alert" : "status"}
                      aria-live={/^(?:❌|⚠️)|errore|non valid|manca|impossibile/i.test(pinStatus) ? "assertive" : "polite"}
                      className="p-3 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-[#C6D0DF]"
                    >
                      {pinStatus}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: JSON Editor, Pedagogical Controls & Extensions */}
              <div className="xl:col-span-7 space-y-4">

              <div className="space-y-3">
                <div className="flex justify-between items-center gap-2 flex-wrap">
                  <label htmlFor="teacher-exam-json" className="text-xs font-medium text-slate-600 dark:text-[#A3AFBF]">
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
                  id="teacher-exam-json"
                  aria-label="Struttura JSON della verifica"
                  aria-invalid={Boolean(validationError) || undefined}
                  aria-describedby={validationError ? "teacher-json-validation-error" : undefined}
                  placeholder="Incolla qui la struttura JSON dell'esame, caricala dalla libreria oppure sfoglia un file..."
                  value={jsonText}
                  onChange={(e) => { setJsonText(e.target.value); validateExamJSON(e.target.value); }}
                  className="w-full min-h-[150px] p-3 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.1] rounded-xl text-slate-900 dark:text-[#E6ECF2] placeholder-[#5F6C82] text-[11px] font-mono outline-none focus:border-blue-400/70 transition-colors"
                />

                {/* Uniform Architectural Session Controls Grid (lazy-loaded) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <Suspense fallback={null}>
                  <TeacherSessionControlsGrid
                    randomizeQuestions={randomizeQuestions}
                    onChangeRandomizeQuestions={setRandomizeQuestions}
                    deferSolutions={deferSolutions}
                    onChangeDeferSolutions={setDeferSolutions}
                    autoReleaseSolutions={autoReleaseSolutions}
                    onChangeAutoReleaseSolutions={setAutoReleaseSolutions}
                    enforceMinSubmitTime={enforceMinSubmitTime}
                    onChangeEnforceMinSubmitTime={setEnforceMinSubmitTime}
                    disableAiOpenGrading={disableAiOpenGrading}
                    onChangeDisableAiOpenGrading={setDisableAiOpenGrading}
                    allowRecoveryPlan={allowRecoveryPlan}
                    onChangeAllowRecoveryPlan={setAllowRecoveryPlan}
                    zeroPiiMode={zeroPiiMode}
                    onChangeZeroPiiMode={setZeroPiiMode}
                    zeroPiiRosters={zeroPiiRosters}
                    zeroPiiDecodedCount={zeroPiiDecodedCount}
                    targetClass={targetClass}
                    onChangeTargetClass={setTargetClass}
                    onOpenZeroPiiModal={(classHint) => {
                      setZeroPiiModalClassHint(classHint);
                      setShowZeroPiiModal(true);
                    }}
                    besExtraTimePercent={besExtraTimePercent}
                    onChangeBesExtraTimePercent={setBesExtraTimePercent}
                    besReduceDistractors={besReduceDistractors}
                    onChangeBesReduceDistractors={setBesReduceDistractors}
                    besAutoOpenBar={besAutoOpenBar}
                    onChangeBesAutoOpenBar={setBesAutoOpenBar}
                    allowQuestionReadAloud={allowQuestionReadAloud}
                    onChangeAllowQuestionReadAloud={setAllowQuestionReadAloud}
                    previewVoiceName={previewVoiceName}
                    onChangePreviewVoiceName={setPreviewVoiceName}
                    previewVoiceState={previewVoiceState}
                    onStopVoicePreview={stopVoicePreview}
                    onPreviewReadAloudVoice={(voice) => void handlePreviewReadAloudVoice(voice)}
                  />
                </Suspense>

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
                          <div className="flex flex-wrap items-center gap-1.5">
                            {validationOk && validatedFilaBForWorkload && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewInitialPrintMode("dual");
                                  setShowPreviewModal(true);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                                title="Apri anteprima combinata e stampa in sequenza A4 prima Fila A e poi Fila B su nuova pagina (senza soluzioni)"
                              >
                                <Printer className="w-3 h-3" />
                                <span>Stampa A4 (Fila A + B)</span>
                              </button>
                            )}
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

                {/* Lazy validation repair, auto-correction, undo & AI extension workbench */}
                {(validationError || autoCorrectionNotice || lastExtensionResult || previousJsonBackup || jsonText.trim()) && (
                  <Suspense fallback={null}>
                    <TeacherAiReviewPanel
                      section="pre_workload"
                      jsonText={jsonText}
                      materia={materia}
                      validationError={validationError}
                      canAutoRepair={canAutoRepair}
                      onAutoCorrect={handleAutoCorrect}
                      autoCorrectionNotice={autoCorrectionNotice}
                      onDismissAutoCorrectionNotice={() => setAutoCorrectionNotice(null)}
                      lastExtensionResult={lastExtensionResult}
                      previousJsonBackup={previousJsonBackup}
                      onUndoPreviousJson={handleUndoPreviousJson}
                      librarySaving={librarySaving}
                      onSaveUpdatedToLibrary={() => handleSaveToLibrary("Editor + IA")}
                      showExtendCard={showExtendCard}
                      onToggleExtendCard={() => setShowExtendCard(!showExtendCard)}
                      isExtending={isExtending}
                      extendPrompt={extendPrompt}
                      onExtendPromptChange={setExtendPrompt}
                      onExtendExam={handleExtendExam}
                    />
                  </Suspense>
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

                    <ExamWorkloadBadge
                      examData={validatedExamForWorkload}
                      secondaryExamData={validatedFilaBForWorkload}
                      expiryTime={expiryTime}
                      isExpiryCustom={isExpiryCustom}
                      onApplyRecommendedMinutes={handleApplyRecommendedMinutes}
                      historicalSubmissions={submissions}
                      historicalSessions={activeSessions}
                    />

                    {showAiCustomInput && (
                      <input
                        type="text"
                        aria-label="Note opzionali per l'ottimizzazione IA della verifica"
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
                  <Suspense fallback={null}>
                    <TeacherAiReviewPanel
                      section="analysis_result"
                      aiAnalysis={aiAnalysis}
                      onDismissAiAnalysis={() => setAiAnalysis(null)}
                      onApplyOptimizedCode={handleApplyOptimizedCode}
                    />
                  </Suspense>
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
              <div
                role="tablist"
                aria-label="Sezioni registro e monitoraggio docente"
                // WAI-ARIA ArrowLeft / ArrowRight / Home / End keyboard navigation
                onKeyDown={handleTablistKeyDown}
                className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl overflow-x-auto scrollbar-none"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={dashboardTab === "submissions"}
                  tabIndex={dashboardTab === "submissions" ? 0 : -1}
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
                  role="tab"
                  aria-selected={dashboardTab === "grouped_exams"}
                  tabIndex={dashboardTab === "grouped_exams" ? 0 : -1}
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
                  role="tab"
                  aria-selected={dashboardTab === "grouped_classes"}
                  tabIndex={dashboardTab === "grouped_classes" ? 0 : -1}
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
                  role="tab"
                  aria-selected={dashboardTab === "live_monitor"}
                  tabIndex={dashboardTab === "live_monitor" ? 0 : -1}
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
                      aria-label="Importa ricevute JSON offline degli studenti"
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
                        aria-label="Cerca consegne per PIN nel Cloud"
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

                {/* VIEW A: BY STUDENT (Lazy code-split tab) */}
                {submissionViewMode === "by_student" && (
                  <Suspense
                    fallback={
                      <div className="p-10 text-center text-slate-600 dark:text-slate-400 text-xs bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
                        Caricamento vista studenti...
                      </div>
                    }
                  >
                    <TeacherByStudentTab
                      filteredStudentSummaries={filteredStudentSummaries}
                      loadingSubmissions={loadingSubmissions}
                      expandedStudentKey={expandedStudentKey}
                      setExpandedStudentKey={setExpandedStudentKey}
                      studentSortBy={studentSortBy}
                      blindGradingMode={blindGradingMode}
                      filterStatus={filterStatus}
                      matchesStatusFilter={matchesStatusFilter}
                      submissionMetaMap={submissionMetaMap}
                      displaySubmissionGrade={displaySubmissionGrade}
                      onSelectSubmissionById={handleSelectStudentSubById}
                      onInspectSubmission={handleTableInspectSubmission}
                      onPrintSubmission={handleTablePrintSubmission}
                      onExportPDF={handleExportPDF}
                    />
                  </Suspense>
                )}

                {/* VIEW D: BY CLASS (Lazy code-split tab) */}
                {submissionViewMode === "by_class" && (
                  <Suspense
                    fallback={
                      <div className="p-10 text-center text-slate-600 dark:text-slate-400 text-xs bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
                        Caricamento vista classi...
                      </div>
                    }
                  >
                    <TeacherByClassTab
                      filteredClassSummaries={filteredClassSummaries}
                      loadingSubmissions={loadingSubmissions}
                      showClassCompare={showClassCompare}
                      setShowClassCompare={setShowClassCompare}
                      filterClass={filterClass}
                      setFilterClass={setFilterClass}
                      expandedClassKeys={expandedClassKeys}
                      toggleClassExpanded={toggleClassExpanded}
                      classAnalyticsSamplesMap={classAnalyticsSamplesMap}
                      onSelectSubmissionById={handleSelectStudentSubById}
                      bulkClassEditingKey={bulkClassEditingKey}
                      setBulkClassEditingKey={setBulkClassEditingKey}
                      bulkClassInputValue={bulkClassInputValue}
                      setBulkClassInputValue={setBulkClassInputValue}
                      savingBulkClass={savingBulkClass}
                      onBulkAssignClass={handleBulkAssignClass}
                      classRosterSort={classRosterSort}
                      setClassRosterSort={setClassRosterSort}
                      filterStatus={filterStatus}
                      matchesStatusFilter={matchesStatusFilter}
                      submissionMetaMap={submissionMetaMap}
                      blindGradingMode={blindGradingMode}
                      displaySubmissionGrade={displaySubmissionGrade}
                      getSubmissionExamTitle={getSubmissionExamTitle}
                      isExportingZip={isExportingZip}
                      confirmDeleteId={confirmDeleteId}
                      setConfirmDeleteId={setConfirmDeleteId}
                      onOpenRegisterExport={setRegisterExportScope}
                      onExportSingleClassCSV={handleExportSingleClassCSV}
                      onOpenPrintableLedger={setPrintableLedgerScope}
                      onExportZip={handleExportZip}
                      onPrintSubmission={handleTablePrintSubmission}
                      onInspectSubmissionWithScope={handleInspectSubmissionWithScope}
                      onExportPDF={handleExportPDF}
                      onDeleteSubmissionDirectly={handleTableDeleteSubmission}
                    />
                  </Suspense>
                )}

                {/* VIEW C: BY EXAM (Lazy code-split tab) */}
                {submissionViewMode === "by_exam" && (
                  <Suspense
                    fallback={
                      <div className="p-10 text-center text-slate-600 dark:text-slate-400 text-xs bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
                        Caricamento vista per prove...
                      </div>
                    }
                  >
                    <TeacherByExamTab
                      filteredExamSummaries={filteredExamSummaries}
                      loadingSubmissions={loadingSubmissions}
                      expandedExamKeys={expandedExamKeys}
                      toggleExamExpanded={toggleExamExpanded}
                      copiedExamPin={copiedExamPin}
                      onCopyPin={handleCopyPin}
                      submissionMetaMap={submissionMetaMap}
                      blindGradingMode={blindGradingMode}
                      displaySubmissionGrade={displaySubmissionGrade}
                      filterStatus={filterStatus}
                      matchesStatusFilter={matchesStatusFilter}
                      examRosterSort={examRosterSort}
                      setExamRosterSort={setExamRosterSort}
                      bulkUnlockingDeferred={bulkUnlockingDeferred}
                      isExportingZip={isExportingZip}
                      confirmDeleteExamKey={confirmDeleteExamKey}
                      setConfirmDeleteExamKey={setConfirmDeleteExamKey}
                      isDeletingExamGroup={isDeletingExamGroup}
                      confirmDeleteId={confirmDeleteId}
                      setConfirmDeleteId={setConfirmDeleteId}
                      getAuthHeaders={getAuthHeaders}
                      library={library}
                      onReuseExam={(exam) => {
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
                      onBulkUnlockDeferred={handleBulkUnlockDeferredSubmissions}
                      onOpenRegisterExport={setRegisterExportScope}
                      onExportSingleExamCSV={handleExportSingleExamCSV}
                      onOpenPrintableLedger={setPrintableLedgerScope}
                      onExportZip={handleExportZip}
                      onDeleteExamGroup={handleDeleteExamGroup}
                      onGenerateRecoveryExam={(prefill) => {
                        setAiModalPrefill(prefill);
                        setShowAiModal(true);
                      }}
                      onPrintSubmission={(sub) => {
                        setPrintableSub(sub);
                        setShowPrintModal(true);
                      }}
                      onInspectSubmissionWithScope={(sub, orderedIds) => {
                        setSpeedGraderScopeIds(orderedIds);
                        setSelectedSub(sub);
                      }}
                      onExportPDF={handleExportPDF}
                      onDeleteSubmissionDirectly={handleDeleteSubmissionDirectly}
                    />
                  </Suspense>
                )}

                {/* VIEW B: CHRONOLOGICAL (Lazy code-split tab) */}
                {submissionViewMode === "chronological" && (
                  <Suspense
                    fallback={
                      <div className="p-10 text-center text-slate-600 dark:text-slate-400 text-xs bg-slate-50/60 dark:bg-[#0C0F14]/20 border border-slate-200/80 dark:border-white/5 rounded-2xl">
                        Caricamento registro cronologico...
                      </div>
                    }
                  >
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
                  </Suspense>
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
            sessions={activeSessions}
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
            onClose={() => {
              setShowPreviewModal(false);
              setPreviewInitialPrintMode("single");
            }}
            examData={safeParseJson(jsonText)}
            titleOverride={materia}
            defaultReadAloudEnabled={allowQuestionReadAloud}
            secondaryExamData={validatedFilaBForWorkload}
            secondaryTitleOverride={filaBTitle}
            primaryTrackLabel={mixFilaAB && validatedFilaBForWorkload ? "Fila A" : undefined}
            secondaryTrackLabel="Fila B"
            initialPrintMode={previewInitialPrintMode}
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
