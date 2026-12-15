import React, { useEffect, useRef, useState } from "react";
import {
  Wand2,
  Download,
  X,
  AlertCircle,
  CheckCircle,
  Printer,
  Pencil,
  Check,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  GraduationCap,
  Copy,
} from "lucide-react";
import { SavedSubmission } from "../types";
import { getSubmissionBlindCode } from "../utils/privacyPseudonym";
import { resolveSubmissionClass, normalizeClassLabel, UNSPECIFIED_CLASS_LABEL } from "../utils/classGrouping";
import {
  formatItalianDateTime,
  formatMarkdown,
  formatObjectiveScoreLabel,
  formatSelfAssessmentDisplay,
  extractFibExpected,
  isFibAnswerCorrect,
  getFibSentenceParts,
  extractBreakdownFromSubmission,
  buildSubjectiveReviewEntries,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  evaluateMcSelection,
  isSubmissionPendingGrade,
  isValidNumericScore,
  copyTextToClipboard,
  parseItalianGrade,
  safeParseJson,
} from "../utils";
import { getAuthHeaders as defaultGetAuthHeaders } from "../firebase";
import { restoreExamFromTeacherSources } from "../utils/examSecurity";
import { fetchWithAuthRetry } from "../utils/networkResilience";
import GradeCalculationReport from "./GradeCalculationReport";
import {
  extractZeroPiiCodeFromEntity,
  isValidZeroPiiCode,
  isZeroPiiSubmission,
  normalizeZeroPiiCode,
} from "../utils/zeroPiiRoster";

interface SubmissionDetailModalProps {
  submission: SavedSubmission | null;
  blindGradingMode: boolean;
  recalculatingId: string | null;
  hasGradeDiscrepancy: boolean;
  isBorderline: boolean;
  displayGrade: string;
  clusterInfractionsHint: (log: any[]) => string | null;
  onClose: () => void;
  onRecalculateGrade: (sub: SavedSubmission) => void;
  onExportPDF: (sub: SavedSubmission) => void;
  onOpenPrintModal: (sub: SavedSubmission) => void;
  onManualGradeSave: (sub: SavedSubmission, newGradeValue: string) => Promise<void>;
  onUpdateClass?: (sub: SavedSubmission, newClass: string) => Promise<void>;
  onReassignZeroPiiCode?: (sub: SavedSubmission, newCode: string) => Promise<void>;
  onOpenZeroPiiModal?: () => void;
  availableClassSuggestions?: string[];
  onValidateSubmission?: (sub: SavedSubmission) => Promise<void>;
  validatingId?: string | null;
  onRetouchSubjectiveItem: (
    sub: SavedSubmission,
    kind: "open_ended" | "reflection",
    questionId: string,
    newScore: number,
    newFeedback: string
  ) => Promise<void>;
  getAuthHeaders?: (forceRefresh?: boolean) => Promise<Record<string, string>>;
  libraryExams?: Array<{ title?: string; examJson?: string }>;
  currentIndex?: number;
  totalCount?: number;
  onNavigate?: (dir: "prev" | "next") => void;
}

const SubmissionDetailModal: React.FC<SubmissionDetailModalProps> = React.memo(({
  submission,
  blindGradingMode,
  recalculatingId,
  hasGradeDiscrepancy,
  isBorderline,
  displayGrade,
  clusterInfractionsHint,
  onClose,
  onRecalculateGrade,
  onExportPDF,
  onOpenPrintModal,
  onManualGradeSave,
  onUpdateClass,
  onReassignZeroPiiCode,
  onOpenZeroPiiModal,
  availableClassSuggestions = [],
  onValidateSubmission,
  validatingId,
  onRetouchSubjectiveItem,
  getAuthHeaders: resolveAuthHeaders = defaultGetAuthHeaders,
  libraryExams,
  currentIndex,
  totalCount,
  onNavigate,
}) => {
  const [gradeEditOpen, setGradeEditOpen] = useState(false);
  const [gradeEditValue, setGradeEditValue] = useState("");
  const [gradeEditError, setGradeEditError] = useState<string | null>(null);
  const [savingGradeEdit, setSavingGradeEdit] = useState(false);
  const [classEditOpen, setClassEditOpen] = useState(false);
  const [classEditValue, setClassEditValue] = useState("");
  const [classEditError, setClassEditError] = useState<string | null>(null);
  const [savingClass, setSavingClass] = useState(false);
  const [codeEditOpen, setCodeEditOpen] = useState(false);
  const [codeEditValue, setCodeEditValue] = useState("");
  const [codeEditError, setCodeEditError] = useState<string | null>(null);
  const [savingCode, setSavingCode] = useState(false);
  const [editingItemKey, setEditingItemKey] = useState<string | null>(null);
  const [itemScoreInput, setItemScoreInput] = useState("");
  const [itemFeedbackInput, setItemFeedbackInput] = useState("");
  const [itemRetouchError, setItemRetouchError] = useState<string | null>(null);
  const [savingItemKey, setSavingItemKey] = useState<string | null>(null);
  const [unlockedDomandeMap, setUnlockedDomandeMap] = useState<Record<string, any>>({});
  const [integrityStatus, setIntegrityStatus] = useState<"idle" | "verified" | "teacher_adjusted" | "tampered" | "legacy_unsigned">("idle");
  const [copiedRegisterNote, setCopiedRegisterNote] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const attemptedVaultIdsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);
  const activeSubIdRef = useRef<string | undefined>(submission?.id);
  activeSubIdRef.current = submission?.id;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const isBusySaving =
    savingGradeEdit || savingClass || savingCode || Boolean(savingItemKey) || validatingId === submission?.id;

  useEffect(() => {
    if (!submission) {
      setUnlockedDomandeMap({});
      attemptedVaultIdsRef.current.clear();
    }
    setGradeEditOpen(false);
    setGradeEditValue("");
    setGradeEditError(null);
    setSavingGradeEdit(false);
    setClassEditOpen(false);
    setClassEditValue("");
    setClassEditError(null);
    setSavingClass(false);
    setCodeEditOpen(false);
    setCodeEditValue("");
    setCodeEditError(null);
    setSavingCode(false);
    setEditingItemKey(null);
    setItemScoreInput("");
    setItemFeedbackInput("");
    setItemRetouchError(null);
    setSavingItemKey(null);
    setIntegrityStatus("idle");
    setCopiedRegisterNote(false);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [submission?.id]);

  useEffect(() => {
    if (!submission?.id) return;
    const parsedEval = safeParseJson(submission.Full_Evaluation);
    if (!parsedEval?.serverIntegrity?.sig) {
      setIntegrityStatus("legacy_unsigned");
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      try {
        const isZeroPii = isZeroPiiSubmission(submission);
        const resp = await fetchWithAuthRetry(
          "/api/submissions/verify-integrity",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              submission: {
                id: submission.id,
                Tipo: submission.Tipo,
                Voto_Suggerito: submission.Voto_Suggerito,
                Voto_Originale_IA: submission.Voto_Originale_IA,
                Punteggio_MC: submission.Punteggio_MC,
                Punteggio_FIB: submission.Punteggio_FIB,
                Pin: submission.Pin,
                Session_Id: submission.Session_Id,
                Pseudo_Id: submission.Pseudo_Id,
                Email: submission.Email,
                // Zero-PII Two-Domain guarantee: never send locally decoded real names to the server
                Nome: isZeroPii ? "" : submission.Nome,
                Zero_PII: isZeroPii,
                Full_Evaluation: submission.Full_Evaluation,
              },
            }),
          },
          resolveAuthHeaders,
          15_000,
          controller.signal
        );
        const data = resp.ok ? await resp.json().catch(() => null) : null;
        if (!cancelled && data?.status) {
          setIntegrityStatus(data.status);
        }
      } catch {
        // Non-blocking: ignore transient or aborted network errors during badge check
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    submission?.id,
    submission?.Voto_Suggerito,
    submission?.Voto_Originale_IA,
    submission?.Punteggio_MC,
    submission?.Punteggio_FIB,
    submission?.Pseudo_Id,
    submission?.Zero_PII,
    submission?.Full_Evaluation,
    resolveAuthHeaders,
  ]);

  const domandeCacheKey = submission?.id
    ? `${submission.id}:${(submission.Domande_Esame || "").length}`
    : "";

  useEffect(() => {
    if (!submission?.id || !domandeCacheKey) return;
    if (unlockedDomandeMap[domandeCacheKey]) return;

    const rawDomande = safeParseJson(submission.Domande_Esame);
    if (!rawDomande || typeof rawDomande !== "object") return;

    const mcList = collectExamMultipleChoice(rawDomande);
    const fibList = collectWorkbookFillInTheBlank(rawDomande);
    const missingMcKey = mcList.some((q: any) => {
      if (!Array.isArray(q?.options) || q.options.length === 0) return false;
      return !evaluateMcSelection(q, 0).hasCorrectKey;
    });
    const missingFibKey = fibList.some((f: any) => !extractFibExpected(f));

    if (!missingMcKey && !missingFibKey) return;

    const parsedMcOrder = safeParseJson(submission.MC_Order) || undefined;
    const applyLibraryFallback = () => {
      if (!libraryExams || libraryExams.length === 0) return false;
      const libRes = restoreExamFromTeacherSources(rawDomande, {
        titleHint: submission.Session_Titolo || rawDomande.title,
        libraryItems: libraryExams,
        mcOptionOrder: parsedMcOrder,
      });
      if (libRes.restored) {
        setUnlockedDomandeMap((prev) => ({ ...prev, [domandeCacheKey]: libRes.restoredExam }));
        return true;
      }
      return false;
    };

    if (!submission.Pin || attemptedVaultIdsRef.current.has(domandeCacheKey)) {
      applyLibraryFallback();
      return;
    }

    attemptedVaultIdsRef.current.add(domandeCacheKey);
    let cancelled = false;
    let completed = false;
    const controller = new AbortController();
    (async () => {
      try {
        const subClass = resolveSubmissionClass(submission);
        const resp = await fetchWithAuthRetry(
          "/api/session/unlock-solutions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              pin: String(submission.Pin).trim().toUpperCase(),
              sessionId: String(submission.Session_Id || "").trim(),
              studentEmail: submission.Email || "",
              studentClass: subClass === UNSPECIFIED_CLASS_LABEL ? "" : subClass,
              assignedFila: submission.Assigned_Fila || "",
              mcOptionOrder: parsedMcOrder,
              examData: rawDomande,
              answers: safeParseJson(submission.Risposte_Studente) || {},
              tipo: submission.Tipo || "Quiz",
            }),
          },
          resolveAuthHeaders,
          15_000,
          controller.signal
        );
        const data = resp.ok ? await resp.json().catch(() => null) : null;
        if (cancelled) return;
        completed = true;
        if (resp.ok && data?.unlocked && data?.keyRestored !== false && data?.resolvedDomande) {
          setUnlockedDomandeMap((prev) => ({ ...prev, [domandeCacheKey]: data.resolvedDomande }));
        } else {
          applyLibraryFallback();
        }
      } catch (err: any) {
        if (cancelled || err?.name === "AbortError") return;
        completed = true;
        applyLibraryFallback();
      }
    })();

    return () => {
      cancelled = true;
      if (!completed) {
        attemptedVaultIdsRef.current.delete(domandeCacheKey);
      }
      controller.abort();
    };
  }, [domandeCacheKey, submission?.id, submission?.Pin, submission?.Soluzioni_Differite, unlockedDomandeMap, resolveAuthHeaders, libraryExams]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const quickValidateRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!submission) return;
    const handleKey = (e: KeyboardEvent) => {
      // Do not intercept keys while the A4 PrintableReportModal is stacked above this dialog
      if (document.body.classList.contains("printing-report-modal")) return;

      if (e.key === "Escape") {
        if (isBusySaving) {
          e.preventDefault();
          return;
        }
        if (editingItemKey) {
          e.preventDefault();
          setEditingItemKey(null);
          return;
        }
        if (gradeEditOpen) {
          e.preventDefault();
          setGradeEditOpen(false);
          return;
        }
        if (classEditOpen) {
          e.preventDefault();
          setClassEditOpen(false);
          setClassEditError(null);
          return;
        }
        if (codeEditOpen) {
          e.preventDefault();
          setCodeEditOpen(false);
          setCodeEditError(null);
          return;
        }
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (isBusySaving || gradeEditOpen || classEditOpen || codeEditOpen || Boolean(editingItemKey)) return;
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || targetEl?.isContentEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        if (quickValidateRef.current) {
          e.preventDefault();
          quickValidateRef.current();
        }
        return;
      }

      if (!onNavigateRef.current || !totalCount || totalCount <= 1) return;
      if (e.key === "ArrowLeft" && (currentIndex ?? 0) > 0) {
        e.preventDefault();
        onNavigateRef.current("prev");
      } else if (e.key === "ArrowRight" && (currentIndex ?? 0) < totalCount - 1) {
        e.preventDefault();
        onNavigateRef.current("next");
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [submission, currentIndex, totalCount, editingItemKey, gradeEditOpen, classEditOpen, codeEditOpen, isBusySaving]);

  if (!submission) return null;

  const unlockedDomande = unlockedDomandeMap[domandeCacheKey];
  const effectiveSubmission = unlockedDomande
    ? { ...submission, Domande_Esame: JSON.stringify(unlockedDomande) }
    : submission;

  const startItemRetouch = (
    key: string,
    currentScore: number | null,
    currentFeedback: string
  ) => {
    setEditingItemKey(key);
    setItemScoreInput(currentScore !== null ? String(currentScore) : "6");
    setItemFeedbackInput(currentFeedback || "");
    setItemRetouchError(null);
  };

  const handleSaveItemRetouch = async (
    kind: "open_ended" | "reflection",
    questionId: string,
    key: string
  ) => {
    const trimmedScore = itemScoreInput.trim().replace(",", ".");
    const parsedScore = trimmedScore === "" ? NaN : Number(trimmedScore);
    if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 10) {
      setItemRetouchError("Inserisci un punteggio valido compreso tra 0 e 10.");
      return;
    }
    const targetSubId = submission.id;
    setItemRetouchError(null);
    setSavingItemKey(key);
    try {
      await onRetouchSubjectiveItem(
        effectiveSubmission,
        kind,
        questionId,
        Math.round(parsedScore * 100) / 100,
        itemFeedbackInput.trim()
      );
      if (!mountedRef.current || activeSubIdRef.current !== targetSubId) return;
      setEditingItemKey(null);
    } catch (err: any) {
      if (!mountedRef.current || activeSubIdRef.current !== targetSubId) return;
      setItemRetouchError(err?.message || "Salvataggio non riuscito: riprova.");
    } finally {
      if (mountedRef.current && activeSubIdRef.current === targetSubId) {
        setSavingItemKey(null);
      }
    }
  };
  const evalObj = safeParseJson(submission.Full_Evaluation);
  const blindCode = getSubmissionBlindCode(submission);
  const resolvedClass = resolveSubmissionClass(submission);
  const isClassUnspecified = resolvedClass === UNSPECIFIED_CLASS_LABEL;

  const handleSafeClose = () => {
    if (isBusySaving) return;
    onClose();
  };

  const handleSaveManualGrade = async () => {
    if (savingGradeEdit) return;
    const cleanVal = gradeEditValue.trim();
    if (!cleanVal) {
      setGradeEditError("Inserisci un voto valido (es. 0, 5½, 6, 6+, 7½, 8).");
      return;
    }
    const parsed = parseItalianGrade(cleanVal);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10.5) {
      setGradeEditError("Voto non valido: inserisci un valore tra 0 e 10 (es. 0, 5½, 6, 6+, 7½, 8).");
      return;
    }
    const targetSubId = submission.id;
    setGradeEditError(null);
    setSavingGradeEdit(true);
    try {
      await onManualGradeSave(submission, cleanVal);
      if (!mountedRef.current || activeSubIdRef.current !== targetSubId) return;
      setGradeEditOpen(false);
      setGradeEditValue("");
    } catch (err: any) {
      if (!mountedRef.current || activeSubIdRef.current !== targetSubId) return;
      setGradeEditError(err?.message || "Impossibile salvare il voto: riprova.");
    } finally {
      if (mountedRef.current && activeSubIdRef.current === targetSubId) {
        setSavingGradeEdit(false);
      }
    }
  };

  const canAdvanceNext =
    Boolean(onNavigate) &&
    typeof currentIndex === "number" &&
    typeof totalCount === "number" &&
    currentIndex < totalCount - 1;

  const handleValidateAndNext = async () => {
    if (!onValidateSubmission || !canAdvanceNext || displayGrade === "N.V." || validatingId === submission.id) {
      return;
    }
    const targetSubId = submission.id;
    try {
      await onValidateSubmission(submission);
      if (!mountedRef.current || activeSubIdRef.current !== targetSubId) return;
      onNavigate?.("next");
    } catch {
      // Parent handler reports validation error cleanly without skipping the student.
    }
  };

  quickValidateRef.current =
    onValidateSubmission && displayGrade !== "N.V." && validatingId !== submission.id
      ? () => {
          if (canAdvanceNext) {
            void handleValidateAndNext();
          } else {
            void onValidateSubmission(submission).catch(() => {});
          }
        }
      : null;

  const handleSaveClassEdit = async () => {
    if (!onUpdateClass || savingClass) return;
    const norm = normalizeClassLabel(classEditValue);
    if (!norm) return;
    const targetSubId = submission.id;
    setClassEditError(null);
    setSavingClass(true);
    try {
      await onUpdateClass(submission, norm);
      if (!mountedRef.current || activeSubIdRef.current !== targetSubId) return;
      setClassEditOpen(false);
    } catch (err: any) {
      if (!mountedRef.current || activeSubIdRef.current !== targetSubId) return;
      setClassEditError(err?.message || "Impossibile aggiornare la classe: riprova.");
    } finally {
      if (mountedRef.current && activeSubIdRef.current === targetSubId) {
        setSavingClass(false);
      }
    }
  };

  const isZeroPiiSub = isZeroPiiSubmission(submission);
  const currentZeroPiiCode = extractZeroPiiCodeFromEntity(submission) || "";

  const handleSaveCodeEdit = async () => {
    if (!onReassignZeroPiiCode || savingCode) return;
    const clean = normalizeZeroPiiCode(codeEditValue);
    if (!isValidZeroPiiCode(clean)) {
      setCodeEditError("Inserisci un codice valido (es. 3B-02).");
      return;
    }
    const targetSubId = submission.id;
    setCodeEditError(null);
    setSavingCode(true);
    try {
      await onReassignZeroPiiCode(submission, clean);
      if (!mountedRef.current || activeSubIdRef.current !== targetSubId) return;
      setCodeEditOpen(false);
    } catch (err: any) {
      if (!mountedRef.current || activeSubIdRef.current !== targetSubId) return;
      setCodeEditError(err?.message || "Impossibile aggiornare il codice: riprova.");
    } finally {
      if (mountedRef.current && activeSubIdRef.current === targetSubId) {
        setSavingCode(false);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Verbalizzazione Esame Corretto"
      onClick={handleSafeClose}
      className="fixed inset-0 bg-slate-900/50 dark:bg-[#06090F]/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-white/[0.1] w-full max-w-2xl rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Modal Header */}
        <div className="flex justify-between items-center bg-slate-100 dark:bg-[#0B0F17] p-5 border-b border-slate-200 dark:border-white/[0.08]">
          <div className="text-left">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-[10px] font-bold font-mono uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                Verbalizzazione Esame Corretto
              </p>
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border inline-flex items-center gap-1 ${
                  isClassUnspecified
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                    : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                }`}
              >
                <GraduationCap className="w-3 h-3" />
                <span>{isClassUnspecified ? "Classe non spec." : resolvedClass}</span>
              </span>
              {onUpdateClass && !classEditOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setClassEditValue(isClassUnspecified ? "" : resolvedClass);
                    setClassEditError(null);
                    setClassEditOpen(true);
                  }}
                  className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-slate-100 dark:bg-[#161D2C] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-slate-200 dark:border-white/[0.08] cursor-pointer flex items-center gap-1"
                  title="Assegna o correggi la classe di appartenenza"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>{isClassUnspecified ? "Assegna Classe" : "Modifica"}</span>
                </button>
              )}
              {submission.Assigned_Fila && (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-[#D4A55A]/12 text-[#9A6B20] dark:text-[#D4A55A] border border-[#D4A55A]/30">
                  FILA {submission.Assigned_Fila}
                </span>
              )}
              {isZeroPiiSub && (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  PSEUDONIMIZZAZIONE ({currentZeroPiiCode || blindCode})
                </span>
              )}
              {isZeroPiiSub && onReassignZeroPiiCode && !codeEditOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setCodeEditValue(currentZeroPiiCode);
                    setCodeEditError(null);
                    setCodeEditOpen(true);
                  }}
                  className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 cursor-pointer flex items-center gap-1"
                  title="Riassegna il codice anonimo se lo studente ha digitato un codice errato"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Correggi Codice</span>
                </button>
              )}
              {blindGradingMode && (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  BLIND GRADING ATTIVO
                </span>
              )}
            </div>
            {codeEditOpen && isZeroPiiSub && onReassignZeroPiiCode && (
              <div className="mt-2 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <input
                    type="text"
                    value={codeEditValue}
                    onChange={(e) => {
                      setCodeEditValue(e.target.value.slice(0, 24));
                      if (codeEditError) setCodeEditError(null);
                    }}
                    onKeyDown={(e) => e.key === "Enter" && handleSaveCodeEdit()}
                    placeholder="es. 3B-02"
                    className="w-32 px-2 py-1 bg-white dark:bg-slate-900 border border-emerald-400/50 rounded-lg text-slate-900 dark:text-white text-xs font-mono uppercase outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    disabled={savingCode || !isValidZeroPiiCode(codeEditValue)}
                    onClick={handleSaveCodeEdit}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" />
                    <span>{savingCode ? "Salvo..." : "Salva Codice"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingCode}
                    onClick={() => {
                      setCodeEditOpen(false);
                      setCodeEditError(null);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-300 text-[10px] cursor-pointer"
                  >
                    Annulla
                  </button>
                </div>
                {codeEditError && (
                  <p className="text-[10px] text-rose-700 dark:text-rose-300 font-medium">{codeEditError}</p>
                )}
              </div>
            )}
            {classEditOpen && onUpdateClass && (
              <div className="mt-2 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <input
                    type="text"
                    list="sub-detail-class-suggestions"
                    value={classEditValue}
                    onChange={(e) => {
                      setClassEditValue(e.target.value.slice(0, 40));
                      if (classEditError) setClassEditError(null);
                    }}
                    onKeyDown={(e) => e.key === "Enter" && handleSaveClassEdit()}
                    placeholder="es. 3A, 4B INF"
                    className="w-32 px-2 py-1 bg-white dark:bg-slate-900 border border-teal-400/50 rounded-lg text-slate-900 dark:text-white text-xs font-mono uppercase outline-none"
                    autoFocus
                  />
                  <datalist id="sub-detail-class-suggestions">
                    {availableClassSuggestions.map((cls) => (
                      <option key={cls} value={cls} />
                    ))}
                  </datalist>
                  <button
                    type="button"
                    disabled={savingClass || !normalizeClassLabel(classEditValue)}
                    onClick={handleSaveClassEdit}
                    className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" />
                    <span>{savingClass ? "Salvo..." : "Salva"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingClass}
                    onClick={() => {
                      setClassEditOpen(false);
                      setClassEditError(null);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-300 text-[10px] cursor-pointer"
                  >
                    Annulla
                  </button>
                </div>
                {classEditError && (
                  <p className="text-[10px] text-rose-700 dark:text-rose-300 font-medium">{classEditError}</p>
                )}
              </div>
            )}
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
              {blindGradingMode ? `Studente ${blindCode}` : submission.Nome}
            </h3>
            <p className="text-[10px] text-slate-600 dark:text-slate-400 truncate mt-0.5 flex items-center gap-2 flex-wrap">
              <span>
                {blindGradingMode
                  ? "• Identità anagrafica nascosta per valutazione oggettiva •"
                  : isZeroPiiSub
                  ? "Modalità Pseudonimizzazione: nessun nome o email salvato nel cloud"
                  : submission.Email}
              </span>
              {isZeroPiiSub && !blindGradingMode && onOpenZeroPiiModal && (
                <button
                  type="button"
                  onClick={onOpenZeroPiiModal}
                  className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 dark:hover:text-emerald-200 underline cursor-pointer"
                >
                  Gestisci chiave locale
                </button>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-end">
            {onNavigate && typeof currentIndex === "number" && typeof totalCount === "number" && totalCount > 1 && (
              <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl px-1.5 py-1">
                <button
                  type="button"
                  onClick={() => onNavigate("prev")}
                  disabled={isBusySaving || currentIndex <= 0}
                  title="Consegna precedente (←)"
                  className="p-1 rounded-lg text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/[0.07] dark:hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300 px-1.5">
                  {currentIndex + 1}/{totalCount}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate("next")}
                  disabled={isBusySaving || currentIndex >= totalCount - 1}
                  title="Consegna successiva (→)"
                  className="p-1 rounded-lg text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/[0.07] dark:hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => onRecalculateGrade(effectiveSubmission)}
              disabled={recalculatingId === submission.id}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 hover:text-amber-800 dark:hover:text-amber-200 border border-amber-500/30 text-[11px] font-bold rounded-xl transition-all cursor-pointer disabled:opacity-50"
              title="Rivaluta le domande aperte con una nuova correzione IA reale"
            >
              <Wand2 className={`w-3.5 h-3.5 ${recalculatingId === submission.id ? "animate-spin" : ""}`} />
              <span>{recalculatingId === submission.id ? "Ricalcolo..." : "Ricalcola Voto"}</span>
            </button>
            <button
              type="button"
              onClick={() => onExportPDF(effectiveSubmission)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-600/10 hover:bg-teal-600 text-teal-700 dark:text-teal-400 hover:text-white border border-teal-500/20 hover:border-teal-500 text-[11px] font-bold rounded-xl transition-all cursor-pointer"
              title="Esporta valutazione studente in PDF"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Esporta PDF</span>
            </button>
            <button
              type="button"
              onClick={handleSafeClose}
              disabled={isBusySaving}
              aria-label="Chiudi dettaglio consegna"
              className="p-1.5 hover:bg-slate-900/[0.04] dark:hover:bg-white/5 disabled:opacity-40 rounded-xl transition-colors text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body scroll content */}
        <div className="p-6 overflow-y-auto space-y-6 text-slate-900 dark:text-slate-100 text-xs leading-relaxed text-left">
          {isSubmissionPendingGrade(submission, evalObj) && (
            <div className="p-4 bg-rose-500/10 border-2 border-rose-500/40 rounded-xl space-y-2 animate-fadeIn">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-xs text-rose-700 dark:text-rose-300">
                    Valutazione sospesa: la prova non è stata valutata
                  </p>
                  <p className="text-[11px] text-rose-100/80 mt-0.5">
                    {evalObj?.manualReviewReason ||
                      "La correzione automatica non ha valutato tutte le domande aperte. Il voto resta N.V. per non assegnare 0 a risposte scritte."}
                  </p>
                  <p className="text-[11px] text-rose-100/70 mt-1">
                    Controlla qui sotto le risposte (tutte visibili, anche quelle senza voto) e usa <b>Ricalcola Voto</b> o assegna tu il punteggio per singolo quesito.
                  </p>
                </div>
              </div>
            </div>
          )}

          {hasGradeDiscrepancy && (
            <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-800 dark:text-amber-200 animate-fadeIn">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-xs text-amber-700 dark:text-amber-300">
                    Anomalia di valutazione rilevata per questa prova
                  </p>
                  <p className="text-[11px] text-amber-800/90 dark:text-amber-200/80 mt-0.5">
                    Il voto registrato differisce dal calcolo matematico verificato sulle risposte consegnate.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRecalculateGrade(effectiveSubmission)}
                disabled={recalculatingId === submission.id}
                className="px-3 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs shrink-0 cursor-pointer transition-colors shadow-md"
              >
                {recalculatingId === submission.id ? "Correzione in corso..." : "Correggi Voto Matematico"}
              </button>
            </div>
          )}

          {(() => {
            const breakdown = extractBreakdownFromSubmission(effectiveSubmission);
            const objectiveScoreLabel =
              breakdown.objectivePart && breakdown.objectivePart.total > 0
                ? formatObjectiveScoreLabel(breakdown.objectivePart.score, breakdown.objectivePart.total)
                : "";
            return (
              <>
                {/* Quick grades grid */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-xl border border-slate-200/80 dark:border-white/5 text-center">
                    <p className="text-[10px] tracking-wider uppercase text-slate-500 font-bold">
                      {submission.Voto_Originale_IA
                        ? "Voto Finale (Ritoccato Docente)"
                        : submission.Convalida_Docente_At
                        ? "Voto Convalidato dal Docente"
                        : evalObj?.aiOpenGradingDisabled
                        ? evalObj?.evaluationMode === "deterministic"
                          ? "Voto Oggettivo (Senza IA)"
                          : "In attesa valutazione Docente (Senza IA)"
                        : "Proposta IA (Bozza — da convalidare)"}
                    </p>
                    <p className={`text-3xl font-display font-bold mt-1 ${displayGrade === "N.V." ? "text-rose-700 dark:text-rose-400" : "text-teal-700 dark:text-teal-400"}`}>
                      {displayGrade}
                    </p>
                    {objectiveScoreLabel && (
                      <span
                        className="inline-block mt-1.5 px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-slate-100 dark:bg-slate-800/90 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-white/10"
                        title={`Quesiti oggettivi giusti: ${objectiveScoreLabel}`}
                      >
                        Quesiti giusti: {objectiveScoreLabel}
                      </span>
                    )}
                    {submission.Voto_Originale_IA && (
                      <p className="text-[10px] text-slate-500 mt-1">
                        Originale IA: {submission.Voto_Originale_IA} (ritoccato dal docente)
                      </p>
                    )}
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-xl border border-slate-200/80 dark:border-white/5 text-center">
                    <p className="text-[10px] tracking-wider uppercase text-slate-500 font-bold">
                      Autovalutazione Studente
                    </p>
                    {(() => {
                      const selfDisp = formatSelfAssessmentDisplay(submission.Autovalutazione, { emptyLabel: "—" });
                      return (
                        <p
                          className={
                            selfDisp.isNumeric || !submission.Autovalutazione
                              ? "text-3xl font-display font-medium text-[#9A6B20] dark:text-[#D4A55A] mt-1 tabular-nums"
                              : "text-xs font-semibold text-[#9A6B20] dark:text-[#D4A55A] mt-2 leading-snug"
                          }
                        >
                          {selfDisp.text}
                        </p>
                      );
                    })()}
                    {(() => {
                      const gradeNum = parseItalianGrade(displayGrade);
                      const selfNum = parseItalianGrade(submission.Autovalutazione);
                      if (!Number.isFinite(gradeNum) || !Number.isFinite(selfNum)) return null;
                      const diff = Math.round((selfNum - gradeNum) * 10) / 10;
                      if (Math.abs(diff) <= 0.5) {
                        return (
                          <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-semibold">
                            ✓ Stima realistica ({diff === 0 ? "0" : diff > 0 ? `+${diff}` : diff})
                          </span>
                        );
                      }
                      if (diff > 0.5) {
                        return (
                          <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-semibold">
                            +{diff} rispetto al voto (sovrastima)
                          </span>
                        );
                      }
                      return (
                        <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25 font-semibold">
                          {diff} rispetto al voto (severo con sé)
                        </span>
                      );
                    })()}
                  </div>
                </div>

                <GradeCalculationReport breakdown={breakdown} />
              </>
            );
          })()}

          {isBorderline && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
              ⚠️ <b>Caso limite:</b> la matematica dice 5.5–5.9 ma la parte strutturata è solida (&ge;70%).
              L&apos;arrotondamento non è automatico: la decisione finale spetta a te, docente.
            </div>
          )}

          {integrityStatus === "tampered" && (
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/40 rounded-xl flex items-start gap-2.5 text-rose-800 dark:text-rose-200 animate-fadeIn">
              <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-relaxed">
                <p className="font-bold text-rose-700 dark:text-rose-300">
                  Anomalia sul sigillo crittografico del server
                </p>
                <p className="text-rose-100/80 mt-0.5">
                  Il voto o i punteggi salvati non coincidono con il sigillo emesso dal server al momento della correzione. Verifica i dettagli delle risposte o avvia un <b>Ricalcola Voto</b>.
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-white/10 text-[11px]">
            <div className="flex flex-wrap items-center gap-3 text-slate-700 dark:text-slate-300">
              <span>
                Pseudonimo IA: <b className="font-mono text-amber-700 dark:text-amber-300">{blindCode}</b>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                PII filtrate al prompt: <b className="text-teal-700 dark:text-teal-300">{Number(submission.PII_Oscurate_Count || 0)}</b>
              </span>
              {integrityStatus === "verified" && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Sigillo server verificato
                  </span>
                </>
              )}
              {integrityStatus === "teacher_adjusted" && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="inline-flex items-center gap-1 text-[#9A6B20] dark:text-[#D4A55A] font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Sigillo originale verificato · voto ritoccato
                  </span>
                </>
              )}
              {evalObj?.aiOpenGradingDisabled && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-800 dark:text-amber-200 border border-amber-500/30 font-mono font-semibold">
                    Modalità Senza IA (D.M. 215/2026)
                  </span>
                </>
              )}
              {Number(submission.Oral_Answers_Count || 0) > 0 && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/12 text-sky-800 dark:text-sky-200 border border-sky-500/30 font-mono font-semibold">
                    {Number(submission.Oral_Answers_Count)} risp. orali
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {submission.Convalida_Docente_At ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {(() => {
                      const formatted = formatItalianDateTime(submission.Convalida_Docente_At, "short", "");
                      return formatted
                        ? `Convalidato dal docente il ${formatted}`
                        : "Convalidato dal docente";
                    })()}
                  </span>
                </span>
              ) : (
                <span className="text-amber-700 dark:text-amber-300 font-medium">
                  {evalObj?.aiOpenGradingDisabled
                    ? "Valutazione manuale docente richiesta (Senza IA)"
                    : "Bozza non vincolante · Convalida docente obbligatoria (D.M. 215/2026)"}
                </span>
              )}
            </div>
          </div>

          {!gradeEditOpen ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const cur = String(submission.Voto_Suggerito || "").trim();
                  setGradeEditValue(cur.toUpperCase().includes("N.V.") ? "" : cur);
                  setGradeEditError(null);
                  setGradeEditOpen(true);
                }}
                className="px-3 py-2 bg-slate-100 dark:bg-[#161D2C] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] text-slate-900 dark:text-[#F3F5F8] border border-slate-200 dark:border-white/[0.1] font-semibold rounded-xl text-xs cursor-pointer transition-colors flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5 text-[#9A6B20] dark:text-[#D4A55A]" />
                <span>Ritocca voto finale</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const labelName = blindGradingMode ? `Studente ${blindCode}` : (submission.Nome || "Studente");
                  const rawFeedback = String(evalObj?.overallFeedback || evalObj?.openEndedEvaluation || "")
                    .replace(/[#*_`>\r\n]+/g, " ")
                    .replace(/\s+/g, " ")
                    .trim();
                  const shortFeedback =
                    rawFeedback.length > 220 ? `${rawFeedback.slice(0, 217).trimEnd()}...` : rawFeedback;
                  const noteParts = [
                    labelName,
                    `Voto: ${displayGrade}`,
                    submission.Pin ? `PIN ${submission.Pin}` : "",
                  ].filter(Boolean);
                  const noteText = shortFeedback
                    ? `${noteParts.join(" · ")} — ${shortFeedback}`
                    : noteParts.join(" · ");
                  const ok = await copyTextToClipboard(noteText);
                  if (ok && mountedRef.current) {
                    setCopiedRegisterNote(true);
                    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
                    copyTimerRef.current = window.setTimeout(() => {
                      if (mountedRef.current) setCopiedRegisterNote(false);
                      copyTimerRef.current = null;
                    }, 1800);
                  }
                }}
                title="Copia voto e giudizio sintetico pronti da incollare nelle note del registro elettronico (rispetta Correzione Cieca)"
                className="px-3 py-2 bg-slate-100 dark:bg-[#161D2C] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-slate-200 dark:border-white/[0.1] font-semibold rounded-xl text-xs cursor-pointer transition-colors flex items-center gap-1.5"
              >
                {copiedRegisterNote ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#9A6B20] dark:text-[#D4A55A]" />
                )}
                <span>{copiedRegisterNote ? "Nota copiata!" : "Copia nota registro"}</span>
              </button>
              {onValidateSubmission && (
                <button
                  type="button"
                  disabled={displayGrade === "N.V." || validatingId === submission.id}
                  onClick={() => void onValidateSubmission(submission).catch(() => {})}
                  title={
                    displayGrade === "N.V."
                      ? "Completa o ritocca prima il voto (N.V.)"
                      : "Conferma e registra la convalida ufficiale del docente (traccia human-in-the-loop GDPR / EU AI Act)"
                  }
                  className={`px-3.5 py-2 font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                    submission.Convalida_Docente_At || canAdvanceNext
                      ? "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35"
                      : "bg-emerald-500 hover:bg-emerald-400 text-[#04140E]"
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {validatingId === submission.id
                      ? "Convalida..."
                      : submission.Convalida_Docente_At
                      ? "Aggiorna Convalida"
                      : "Convalida Voto Ufficiale"}
                  </span>
                </button>
              )}
              {onValidateSubmission && canAdvanceNext && (
                <button
                  type="button"
                  disabled={displayGrade === "N.V." || validatingId === submission.id || isBusySaving}
                  onClick={handleValidateAndNext}
                  title="Convalida ufficialmente questo voto e passa automaticamente alla consegna successiva (Ctrl+Invio)"
                  className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#04140E] font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{validatingId === submission.id ? "Convalida..." : "Convalida & Avanti"}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
              {onValidateSubmission && displayGrade !== "N.V." && (
                <span className="hidden sm:inline-flex items-center gap-1.5 ml-auto text-[10px] font-mono text-slate-500 dark:text-[#6F7B91]">
                  {totalCount && totalCount > 1 && <span>← → naviga ·</span>}
                  <span>Ctrl+↵ convalida</span>
                </span>
              )}
            </div>
          ) : (
            <div className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-white/10 rounded-xl space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={gradeEditValue}
                  onChange={(e) => {
                    setGradeEditValue(e.target.value);
                    if (gradeEditError) setGradeEditError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleSaveManualGrade();
                    }
                  }}
                  placeholder="es. 6, 6+, 7½"
                  className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-lg text-slate-900 dark:text-white text-sm font-mono outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={savingGradeEdit}
                  onClick={() => void handleSaveManualGrade()}
                  className="px-3 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold rounded-lg text-xs cursor-pointer transition-colors"
                >
                  {savingGradeEdit ? "Salvo..." : "Salva"}
                </button>
                <button
                  type="button"
                  disabled={savingGradeEdit}
                  onClick={() => {
                    setGradeEditOpen(false);
                    setGradeEditError(null);
                  }}
                  className="px-3 py-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs cursor-pointer transition-colors"
                >
                  Annulla
                </button>
              </div>
              {gradeEditError && (
                <p className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">{gradeEditError}</p>
              )}
            </div>
          )}

          {/* Anticopy statistics */}
          {(() => {
            let infractions: any[] = [];
            try {
              if (submission.AntiCopia_InfractionsLog) {
                const parsed = JSON.parse(submission.AntiCopia_InfractionsLog);
                if (Array.isArray(parsed)) infractions = parsed;
              }
            } catch {}

            const totalOutsideSeconds = infractions.reduce(
              (acc, inf) => acc + (Number(inf?.durationSeconds) || 0),
              0
            );

            const formatDuration = (seconds?: number) => {
              if (seconds === undefined || seconds === null) return "";
              if (seconds === 0) return "< 1s (immediato)";
              if (seconds < 60) return `${seconds}s`;
              const m = Math.floor(seconds / 60);
              const s = seconds % 60;
              return s > 0 ? `${m}m ${s}s` : `${m}m`;
            };

            const hint = clusterInfractionsHint(infractions);

            return (
              <div className="bg-yellow-500/5 border border-yellow-500/20 p-4 rounded-xl space-y-2.5">
                <p className="font-semibold text-amber-700 dark:text-yellow-400 flex items-center gap-1.5 text-xs">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  Statistiche Monitoraggio Integrità Autore
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                  <p>Uscite / Focus: <b>{submission.AntiCopia_TabSwitch || 0}</b></p>
                  <p>Incolla bloccati: <b>{submission.AntiCopia_IncollaBloccato || 0}</b></p>
                  <p>
                    Schermo diviso / intero:{" "}
                    <b className={(submission.AntiCopia_SchermoDiviso || 0) > 0 ? "text-rose-700 dark:text-rose-400 font-bold" : ""}>
                      {submission.AntiCopia_SchermoDiviso || 0}
                    </b>
                  </p>
                  <p>
                    Tempo tot. fuori pagina:{" "}
                    <b className={totalOutsideSeconds > 0 ? "text-amber-700 dark:text-amber-300 font-bold" : ""}>
                      {totalOutsideSeconds > 0 ? formatDuration(totalOutsideSeconds) : "0s"}
                    </b>
                  </p>
                </div>

                {infractions.length > 0 && (
                  <div className="mt-2 text-[10px] text-slate-600 dark:text-slate-400 font-mono">
                    <p className="font-bold uppercase text-amber-700 dark:text-yellow-500/80">Cronologia Completa:</p>
                    {hint && (
                      <p className="mt-1 p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-[10px] font-sans leading-relaxed">
                        {hint}
                      </p>
                    )}
                    <div className="max-h-36 overflow-y-auto mt-1 space-y-1 pr-1">
                      {infractions.map((inf: any, idx: number) => {
                        let label = String(inf.type || "").replace(/_/g, " ");
                        if (inf.type === "schermo_diviso") label = "Schermo Diviso (Multi-Window)";
                        else if (inf.type === "uscita_schermo_intero") label = "Uscita Schermo Intero";
                        else if (inf.type === "abbandono_pagina") label = "Abbandono Finestra / Cambio App";
                        else if (inf.type === "copia_incolla") label = "Tentativo Copia/Incolla";
                        else if (inf.type === "tasto_destro") label = "Click Tasto Destro";
                        else if (inf.type === "tasto_vietato") label = "Scorciatoia / Ispezione";

                        const hasDuration = inf.durationSeconds !== undefined && inf.durationSeconds !== null;
                        const isAbsence = inf.type === "uscita_schermo_intero" || inf.type === "abbandono_pagina";

                        return (
                          <div key={idx} className="flex items-start gap-1.5 py-0.5 border-l-2 border-slate-200 dark:border-white/10 pl-2">
                            <span
                              className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${
                                inf.severity === "lieve"
                                  ? "bg-amber-400"
                                  : inf.severity === "grave"
                                  ? "bg-rose-400"
                                  : "bg-slate-500"
                              }`}
                            />
                            <div className="text-[11px] leading-snug">
                              <span className="font-mono text-slate-600 dark:text-slate-400">[{inf.time}]</span>{" "}
                              <span className="font-bold text-slate-800 dark:text-slate-200">{label}</span>
                              {inf.severity === "lieve" && (
                                <span className="ml-1.5 px-1 py-px rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-bold text-[9px]">
                                  avviso
                                </span>
                              )}
                              {inf.severity === "grave" && (
                                <span className="ml-1.5 px-1 py-px rounded bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 font-bold text-[9px]">
                                  violazione
                                </span>
                              )}
                              {isAbsence && (
                                <span
                                  className={`ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-sans font-medium inline-flex items-center gap-1 ${
                                    hasDuration && inf.durationSeconds > 0
                                      ? "bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/40 font-semibold"
                                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700"
                                  }`}
                                >
                                  ⏱️ Tempo fuori pagina: {hasDuration ? formatDuration(inf.durationSeconds) : "non registrato"}
                                </span>
                              )}
                              {inf.details && !isAbsence && (
                                <span className="text-slate-600 dark:text-slate-400 text-[10px]"> - {inf.details}</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <div className="space-y-4">
              {evalObj?.overallFeedback && (
                <div className="p-4 bg-white dark:bg-[#111622] border border-slate-200 dark:border-white/[0.08] rounded-xl">
                  <p className="font-bold uppercase text-[10px] text-[#9A6B20] dark:text-[#D4A55A] tracking-wider mb-1.5">Giudizio Globale</p>
                  <div dangerouslySetInnerHTML={{ __html: formatMarkdown(evalObj.overallFeedback) }} />
                </div>
              )}

              {evalObj?.openEndedEvaluation && (
                <div className="p-4 bg-white dark:bg-[#111622] border border-slate-200 dark:border-white/[0.08] rounded-xl">
                  <p className="font-bold uppercase text-[10px] text-emerald-700 dark:text-emerald-400 tracking-wider mb-1.5">Giudizio Globale Aperte</p>
                  <div dangerouslySetInnerHTML={{ __html: formatMarkdown(evalObj.openEndedEvaluation) }} />
                </div>
              )}

              {evalObj?.mainErrors && (
                <div className="p-4 bg-rose-500/5 border border-rose-500/10 rounded-xl">
                  <p className="font-bold uppercase text-[10px] text-rose-700 dark:text-rose-400 mb-1.5">Errori Principali Evidenziati</p>
                  <div dangerouslySetInnerHTML={{ __html: formatMarkdown(evalObj.mainErrors) }} />
                </div>
              )}

              {submission.Piano_Recupero && (
                <div className="p-4 bg-emerald-500/5 border border-emerald-500/20 rounded-xl">
                  <p className="font-bold uppercase text-[10px] text-emerald-700 dark:text-emerald-400 tracking-wider mb-1.5">
                    Piano di Recupero IA
                  </p>
                  <div
                    className="prose prose-invert max-w-none text-slate-700 dark:text-slate-300 text-[11.5px] leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: formatMarkdown(submission.Piano_Recupero) }}
                  />
                </div>
              )}

              {/* Question by question answers */}
              <div className="space-y-3 pt-2">
                <p className="font-bold uppercase tracking-wider text-[10px] text-slate-600 dark:text-slate-400">
                  Dettaglio Risposte &amp; Correzioni Singole:
                </p>
                {(() => {
                  const ansObj = safeParseJson(submission.Risposte_Studente) || {};
                  const domandeObj = unlockedDomande || safeParseJson(submission.Domande_Esame);

                  if (submission.Tipo === "Quiz") {
                    const mcqList = collectExamMultipleChoice(domandeObj);
                    const oeList = collectQuizOpenEnded(domandeObj);
                    const details = evalObj?.openEndedDetails || [];
                    const oeEntries = buildSubjectiveReviewEntries(
                      oeList,
                      details,
                      (id) => String(ansObj.oe?.[id] ?? ansObj.openEnded?.[id] ?? ""),
                      (d) => d?.questionId ?? d?.id
                    );

                    return (
                      <div className="space-y-4">
                        {mcqList.length > 0 && (
                          <div className="space-y-2">
                            <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1">
                              Scelta Multipla
                            </p>
                            {mcqList.map((q: any, idx: number) => {
                              const sel = evaluateMcSelection(q, ansObj.mc?.[q.id]);
                              const selectedOptText = sel.hasSelection ? sel.selectedText : "Nessuna data";
                              const correctOptText = sel.correctText;
                              const isCorrect = sel.isCorrect;

                              return (
                                <div
                                  key={q.id ?? idx}
                                  className={`p-3 bg-slate-50 dark:bg-slate-950/60 border ${
                                    !sel.hasCorrectKey
                                      ? "border-amber-500/25"
                                      : isCorrect
                                      ? "border-teal-500/20"
                                      : "border-rose-500/20"
                                  } rounded-xl space-y-1`}
                                >
                                  <p className="font-bold text-slate-700 dark:text-slate-300 font-mono text-[10px]">DOMANDA {idx + 1}</p>
                                  <p className="text-slate-700 dark:text-slate-300 text-[11px]">{q.question}</p>
                                  <div className="mt-2 text-[10px] flex gap-3 flex-wrap">
                                    <span className="text-slate-600 dark:text-slate-400">
                                      Scelta:{" "}
                                      <span
                                        className={
                                          !sel.hasCorrectKey
                                            ? "text-amber-700 dark:text-amber-300"
                                            : isCorrect
                                            ? "text-teal-700 dark:text-teal-400"
                                            : "text-rose-700 dark:text-rose-400"
                                        }
                                      >
                                        {selectedOptText}
                                      </span>
                                    </span>
                                    {!sel.hasCorrectKey ? (
                                      <span className="text-amber-700 dark:text-amber-300/90">
                                        | 🔒 Chiave protetta / non disponibile
                                      </span>
                                    ) : !isCorrect && correctOptText ? (
                                      <span className="text-slate-500">
                                        | Corretta: <span className="text-teal-700 dark:text-teal-400">{correctOptText}</span>
                                      </span>
                                    ) : null}
                                  </div>
                                  {q.explanation && (
                                    <p className="mt-1.5 p-1.5 bg-slate-100/80 dark:bg-black/30 rounded border border-slate-200/80 dark:border-white/5 text-[10px] text-slate-600 dark:text-slate-400 italic">
                                      💡 Spiegazione: {q.explanation}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {oeEntries.length > 0 ? (
                          <div className="space-y-2">
                            <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1">
                              Domande Aperte &amp; Quesiti Strutturati
                            </p>
                            {oeEntries.map((entry: any, idx: number) => {
                              const ansText = entry.answer || "Assente";
                              const displayAns = ansText === "[VUOTO]" ? "[Nessuna risposta valida]" : ansText;
                              const isMultilineAns = displayAns.includes("\n");
                              const qMeta = entry.question;
                              const itemBadgeLabel =
                                Array.isArray(qMeta?.grid?.rows) && qMeta.grid.rows.length > 0
                                  ? `GRIGLIA ${idx + 1}`
                                  : Array.isArray(qMeta?.choice?.options) && qMeta.choice.options.length > 0
                                  ? String(qMeta.choice.type || "").toUpperCase() === "CHECKBOX"
                                    ? `CASELLE DI CONTROLLO ${idx + 1}`
                                    : String(qMeta.choice.type || "").toUpperCase() === "DROP_DOWN"
                                    ? `ELENCO A DISCESA ${idx + 1}`
                                    : `SCELTA ${idx + 1}`
                                  : qMeta?.scale && Number.isFinite(Number(qMeta.scale.low))
                                  ? `SCALA ${idx + 1}`
                                  : qMeta?.inputType === "date" || qMeta?.inputType === "time" || qMeta?.inputType === "datetime"
                                  ? `DATA / ORA ${idx + 1}`
                                  : qMeta?.shortAnswer === true
                                  ? `RISPOSTA BREVE ${idx + 1}`
                                  : `DOMANDA APERTA ${idx + 1}`;
                              const hasEvaluation = Boolean(entry.detail && isValidNumericScore(entry.detail.score));
                              const score = hasEvaluation
                                ? Number(String(entry.detail.score).trim().replace(",", "."))
                                : null;
                              const itemKey = `oe_${entry.id ?? idx}`;
                              const isEditing = editingItemKey === itemKey;

                              return (
                                <div key={entry.id ?? idx} className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-white/5 rounded-xl space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="font-bold text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                                      {itemBadgeLabel}
                                    </p>
                                    {!isEditing && (
                                      <button
                                        type="button"
                                        onClick={() => startItemRetouch(itemKey, score, entry.detail?.feedback || "")}
                                        className="px-2 py-0.5 text-[10px] font-semibold bg-slate-900/[0.03] dark:bg-white/5 hover:bg-amber-500/20 text-slate-700 dark:text-slate-300 hover:text-amber-800 dark:hover:text-amber-200 border border-slate-200 dark:border-white/10 rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                                        title="Modifica manualmente punteggio e giudizio di questo quesito (ricalcola il voto finale)"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span>Ritocca punteggio</span>
                                      </button>
                                    )}
                                  </div>
                                  {entry.question?.question && (
                                    <p className="text-slate-700 dark:text-slate-300 text-[11px] mb-1 whitespace-pre-line">{entry.question.question}</p>
                                  )}
                                  {isMultilineAns ? (
                                    <div className="p-2.5 bg-white dark:bg-slate-900/70 border border-slate-200/80 dark:border-white/5 rounded-lg space-y-1">
                                      <p className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">
                                        Risposta studente:
                                      </p>
                                      <div className="text-[11px] text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                                        {displayAns}
                                      </div>
                                    </div>
                                  ) : (
                                    <p className="text-slate-600 dark:text-slate-400 italic whitespace-pre-line">
                                      Risposta studente: &ldquo;{displayAns}&rdquo;
                                    </p>
                                  )}

                                  {isEditing ? (
                                    <div className="p-3 bg-white dark:bg-slate-900 border border-amber-500/30 rounded-lg space-y-2">
                                      <div className="flex items-center gap-2">
                                        <label className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase">
                                          Punteggio (0-10):
                                        </label>
                                        <input
                                          type="number"
                                          min={0}
                                          max={10}
                                          step={0.5}
                                          value={itemScoreInput}
                                          onChange={(e) => {
                                            setItemScoreInput(e.target.value);
                                            if (itemRetouchError) setItemRetouchError(null);
                                          }}
                                          className="w-20 px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/15 rounded-lg text-slate-900 dark:text-white font-mono text-xs outline-none focus:border-amber-400"
                                        />
                                      </div>
                                      <textarea
                                        rows={2}
                                        value={itemFeedbackInput}
                                        onChange={(e) => setItemFeedbackInput(e.target.value)}
                                        placeholder="Nota didattica per lo studente (opzionale)..."
                                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/15 rounded-lg text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-amber-400"
                                      />
                                      {itemRetouchError && (
                                        <p className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">{itemRetouchError}</p>
                                      )}
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={savingItemKey === itemKey}
                                          onClick={() => handleSaveItemRetouch("open_ended", entry.id, itemKey)}
                                          className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                        >
                                          <Check className="w-3 h-3" />
                                          <span>{savingItemKey === itemKey ? "Salvataggio..." : "Applica e ricalcola"}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingItemKey(null);
                                            setItemRetouchError(null);
                                          }}
                                          className="px-2 py-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-[11px] cursor-pointer"
                                        >
                                          Annulla
                                        </button>
                                      </div>
                                    </div>
                                  ) : hasEvaluation ? (
                                    <div className="p-3 bg-white dark:bg-[#111622] border border-slate-200 dark:border-white/[0.08] rounded-lg text-slate-800 dark:text-[#D7E0EE] text-[11px]">
                                      <p className="font-bold text-[9px] text-teal-700 dark:text-teal-400 uppercase">
                                        {entry.detail?.teacherEdited ? `Valutazione Docente: (${score}/10)` : `Valutazione IA: (${score}/10)`}
                                      </p>
                                      <div className="mt-1" dangerouslySetInnerHTML={{ __html: formatMarkdown(entry.detail.feedback) }} />
                                    </div>
                                  ) : (
                                    <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-lg text-amber-800 dark:text-amber-200 text-[11px]">
                                      <p className="font-bold text-[9px] uppercase text-amber-700 dark:text-amber-300">Valutazione non disponibile (N.V.)</p>
                                      <p className="mt-1">
                                        La risposta è stata consegnata ma non è stata corretta dall&apos;IA. Usa &ldquo;Ricalcola Voto&rdquo; oppure clicca &ldquo;Ritocca punteggio&rdquo; qui sopra.
                                      </p>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="p-3 bg-teal-500/10 border border-teal-500/20 rounded-xl flex items-center gap-2.5 text-teal-700 dark:text-teal-300 text-xs">
                            <CheckCircle className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                            <span>
                              Prova a sola scelta multipla: non sono presenti domande aperte in questa verifica. Il voto è calcolato al 100% sulla correttezza delle crocette.
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  }

                  const sections = domandeObj?.sections || [];
                  const wbMcqList = collectExamMultipleChoice(domandeObj);
                  const details = evalObj?.reflectionDetails || [];
                  const rqList = collectWorkbookReflections(domandeObj);
                  const rootFibList = Array.isArray(domandeObj?.fillInTheBlank) ? domandeObj.fillInTheBlank : [];
                  const rqEntries = buildSubjectiveReviewEntries(
                    rqList,
                    details,
                    (id) => String(ansObj.wbRq?.[id] ?? ansObj.oe?.[id] ?? ""),
                    (d) => d?.id ?? d?.questionId
                  );

                  const renderFibItems = (fibList: any[]) =>
                    fibList.map((fib: any, fIdx: number) => {
                      const rawVal = ansObj.wbFib?.[fib.id] ?? ansObj.fib?.[fib.id];
                      const val = typeof rawVal === "string" ? rawVal : rawVal?.[0] || "";
                      const expected = extractFibExpected(fib);
                      const hasExpected = String(expected).trim().length > 0;
                      const isCorrect = hasExpected && isFibAnswerCorrect(val, expected, fib.sentence);
                      const { before, after } = getFibSentenceParts(fib.sentence, expected);

                      return (
                        <div key={fib.id ?? fIdx} className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-white/5 rounded-xl space-y-1">
                          <p className="font-bold text-slate-700 dark:text-slate-300 font-mono text-[10px]">FIB {fIdx + 1}</p>
                          <p className="text-slate-700 dark:text-slate-300 text-[11px] leading-relaxed">
                            <span>{before}</span>
                            <span
                              className={`px-1 rounded font-bold ${
                                !hasExpected
                                  ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                                  : isCorrect
                                  ? "bg-teal-500/20 text-teal-700 dark:text-teal-300"
                                  : "bg-rose-500/20 text-rose-700 dark:text-rose-300"
                              }`}
                            >
                              [{val || "____"}]
                            </span>
                            <span>{after}</span>
                          </p>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            {hasExpected ? (
                              <p className="text-[9px] text-slate-500">Accettate: {expected}</p>
                            ) : (
                              <p className="text-[9px] text-amber-700 dark:text-amber-300/90">🔒 Chiave protetta / non disponibile</p>
                            )}
                            {hasExpected && isCorrect && val && expected && val.toLowerCase().trim() !== expected.toLowerCase().trim() && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/20">
                                ✓ Variante/Sinonimo
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    });

                  return (
                    <div className="space-y-4">
                      {wbMcqList.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1">
                            Scelta Multipla (Workbook)
                          </p>
                          {wbMcqList.map((q: any, idx: number) => {
                            const sel = evaluateMcSelection(q, ansObj.mc?.[q.id]);
                            const selectedOptText = sel.hasSelection ? sel.selectedText : "Nessuna data";
                            const correctOptText = sel.correctText;
                            const isCorrect = sel.isCorrect;

                            return (
                              <div
                                key={q.id ?? idx}
                                className={`p-3 bg-slate-50 dark:bg-slate-950/60 border ${
                                  !sel.hasCorrectKey
                                    ? "border-amber-500/25"
                                    : isCorrect
                                    ? "border-teal-500/20"
                                    : "border-rose-500/20"
                                } rounded-xl space-y-1`}
                              >
                                <p className="font-bold text-slate-700 dark:text-slate-300 font-mono text-[10px]">DOMANDA MC {idx + 1}</p>
                                <p className="text-slate-700 dark:text-slate-300 text-[11px]">{q.question}</p>
                                <div className="mt-2 text-[10px] flex gap-3 flex-wrap">
                                  <span className="text-slate-600 dark:text-slate-400">
                                    Scelta:{" "}
                                    <span
                                      className={
                                        !sel.hasCorrectKey
                                          ? "text-amber-700 dark:text-amber-300"
                                          : isCorrect
                                          ? "text-teal-700 dark:text-teal-400"
                                          : "text-rose-700 dark:text-rose-400"
                                      }
                                    >
                                      {selectedOptText}
                                    </span>
                                  </span>
                                  {!sel.hasCorrectKey ? (
                                    <span className="text-amber-700 dark:text-amber-300/90">
                                      | 🔒 Chiave protetta / non disponibile
                                    </span>
                                  ) : !isCorrect && correctOptText ? (
                                    <span className="text-slate-500">
                                      | Corretta: <span className="text-teal-700 dark:text-teal-400">{correctOptText}</span>
                                    </span>
                                  ) : null}
                                </div>
                                {q.explanation && (
                                  <p className="mt-1.5 p-1.5 bg-slate-100/80 dark:bg-black/30 rounded border border-slate-200/80 dark:border-white/5 text-[10px] text-slate-600 dark:text-slate-400 italic">
                                    💡 Spiegazione: {q.explanation}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {rootFibList.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1 mt-3">
                            Completamento (Generale)
                          </p>
                          {renderFibItems(rootFibList)}
                        </div>
                      )}

                      {sections.length > 0 &&
                        sections.map((sec: any, secIdx: number) => {
                          const fibList = sec.fillInTheBlank || [];
                          return (
                            <div key={`sec-${secIdx}`} className="space-y-2">
                              {fibList.length > 0 && (
                                <>
                                  <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1 mt-3">
                                    Completamento (Sezione {secIdx + 1})
                                  </p>
                                  {renderFibItems(fibList)}
                                </>
                              )}
                            </div>
                          );
                        })}

                      <div className="space-y-2">
                        <p className="text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200/80 dark:border-white/5 pb-1 mt-3">
                          Riflessioni Critiche
                        </p>
                        {rqEntries.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic">
                            Nessuna riflessione critica presente in questo quaderno.
                          </p>
                        ) : (
                          rqEntries.map((entry: any, idx: number) => {
                            const ansText = entry.answer || "Assente";
                            const hasEvaluation = Boolean(entry.detail && isValidNumericScore(entry.detail.score));
                            const score = hasEvaluation
                              ? Number(String(entry.detail.score).trim().replace(",", "."))
                              : null;
                            const itemKey = `rq_${entry.id ?? idx}`;
                            const isEditing = editingItemKey === itemKey;

                            return (
                              <div key={entry.id ?? idx} className="p-3 bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-white/5 rounded-xl space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="font-bold text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                                    RIFLESSIONE CRITICA {idx + 1}
                                  </p>
                                  {!isEditing && (
                                    <button
                                      type="button"
                                      onClick={() => startItemRetouch(itemKey, score, entry.detail?.feedback || "")}
                                      className="px-2 py-0.5 text-[10px] font-semibold bg-slate-900/[0.03] dark:bg-white/5 hover:bg-amber-500/20 text-slate-700 dark:text-slate-300 hover:text-amber-800 dark:hover:text-amber-200 border border-slate-200 dark:border-white/10 rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                                      title="Modifica manualmente punteggio e giudizio di questa riflessione (ricalcola il voto finale)"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      <span>Ritocca punteggio</span>
                                    </button>
                                  )}
                                </div>
                                {entry.question?.question && (
                                  <p className="text-slate-700 dark:text-slate-300 text-[11px] mb-1">{entry.question.question}</p>
                                )}
                                <p className="text-slate-600 dark:text-slate-400 italic">
                                  Risposta studente: &ldquo;{ansText === "[VUOTO]" ? "[Nessuna risposta valida]" : ansText}&rdquo;
                                </p>

                                {isEditing ? (
                                  <div className="p-3 bg-white dark:bg-slate-900 border border-amber-500/30 rounded-lg space-y-2">
                                    <div className="flex items-center gap-2">
                                      <label className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase">
                                        Punteggio (0-10):
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        max={10}
                                        step={0.5}
                                        value={itemScoreInput}
                                        onChange={(e) => {
                                          setItemScoreInput(e.target.value);
                                          if (itemRetouchError) setItemRetouchError(null);
                                        }}
                                        className="w-20 px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/15 rounded-lg text-slate-900 dark:text-white font-mono text-xs outline-none focus:border-amber-400"
                                      />
                                    </div>
                                    <textarea
                                      rows={2}
                                      value={itemFeedbackInput}
                                      onChange={(e) => setItemFeedbackInput(e.target.value)}
                                      placeholder="Nota didattica per lo studente (opzionale)..."
                                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/15 rounded-lg text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-amber-400"
                                    />
                                    {itemRetouchError && (
                                      <p className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">{itemRetouchError}</p>
                                    )}
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={savingItemKey === itemKey}
                                        onClick={() => handleSaveItemRetouch("reflection", entry.id, itemKey)}
                                        className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                      >
                                        <Check className="w-3 h-3" />
                                        <span>{savingItemKey === itemKey ? "Salvataggio..." : "Applica e ricalcola"}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingItemKey(null);
                                          setItemRetouchError(null);
                                        }}
                                        className="px-2 py-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-[11px] cursor-pointer"
                                      >
                                        Annulla
                                      </button>
                                    </div>
                                  </div>
                                ) : hasEvaluation ? (
                                  <div className="p-3 bg-white dark:bg-[#111622] border border-slate-200 dark:border-white/[0.08] rounded-lg text-slate-800 dark:text-[#D7E0EE] text-[11px]">
                                    <p className="font-bold text-[9px] text-teal-700 dark:text-teal-400 uppercase">
                                      {entry.detail?.teacherEdited ? `Valutazione Docente: (${score}/10)` : `Valutazione IA: (${score}/10)`}
                                    </p>
                                    <div className="mt-1" dangerouslySetInnerHTML={{ __html: formatMarkdown(entry.detail.feedback) }} />
                                  </div>
                                ) : (
                                  <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-lg text-amber-800 dark:text-amber-200 text-[11px]">
                                    <p className="font-bold text-[9px] uppercase text-amber-700 dark:text-amber-300">Valutazione non disponibile (N.V.)</p>
                                    <p className="mt-1">
                                      La riflessione è stata consegnata ma non è stata corretta dall&apos;IA. Usa &ldquo;Ricalcola Voto&rdquo; oppure clicca &ldquo;Ritocca punteggio&rdquo; qui sopra.
                                    </p>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-100 dark:bg-[#0B0F17] p-4 border-t border-slate-200 dark:border-white/[0.08] flex flex-col sm:flex-row justify-between items-center gap-3">
          <span className="text-[10px] font-mono text-slate-500 dark:text-[#6F7B91]">ID record: {submission.id}</span>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => onOpenPrintModal(effectiveSubmission)}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-[#161D2C] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] text-slate-900 dark:text-[#F3F5F8] border border-slate-200 dark:border-white/[0.08] font-semibold rounded-xl transition-colors cursor-pointer text-xs"
              title="Stampa Scheda Valutazione Didattica Ufficiale"
            >
              <Printer className="w-4 h-4 text-[#9A6B20] dark:text-[#D4A55A]" />
              <span>Stampa Scheda A4</span>
            </button>
            <button
              type="button"
              onClick={() => onExportPDF(effectiveSubmission)}
              className="flex items-center gap-1.5 px-3 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#04140E] font-bold rounded-xl transition-colors cursor-pointer text-xs"
            >
              <Download className="w-4 h-4" />
              <span>Scarica PDF Report</span>
            </button>
            <button
              type="button"
              onClick={handleSafeClose}
              disabled={isBusySaving}
              className="px-4 py-2 bg-slate-100 dark:bg-[#161D2C] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] disabled:opacity-40 text-slate-700 dark:text-[#C6D0DF] hover:text-slate-900 dark:hover:text-[#F3F5F8] border border-slate-200 dark:border-white/[0.08] font-semibold rounded-xl transition-colors cursor-pointer text-xs"
            >
              Chiudi Esame
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export default SubmissionDetailModal;
