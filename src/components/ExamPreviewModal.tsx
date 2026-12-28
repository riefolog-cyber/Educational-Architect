import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Eye,
  X,
  CheckCircle,
  Clock,
  Layers,
  KeyRound,
  Accessibility,
  AlertTriangle,
  Volume2,
  Square,
  Loader2,
  Printer,
  Type,
  FileSpreadsheet,
  Download,
} from "lucide-react";
import { buildExamPreviewSummary } from "../utils/examPreview";
import { stripExamAnswers, restoreExamAnswers, validateExamKeysForLaunch } from "../utils/examSecurity";
import { normalizeQuestionImage } from "../utils/googleFormsLink";
import { evaluateMcSelection, extractFibExpected } from "../utils";
import { TTS_VOICE_OPTIONS, type TtsVoiceName } from "../utils/speechUtils";
import { useDialogFocusTrap } from "../hooks/useDialogFocusTrap";
import {
  resolveBeforePrintMode,
  resolvePreviewPrintFlags,
  type PreviewPrintMode,
} from "../utils/examPreviewPrint";
import { handleSegmentedKeyDown, handleTablistKeyDown } from "../utils/tablistKeyboard";
import type { ExamRubricSectionSummary, RubricTrackScope } from "../utils/examRubricExport";
import { lazyWithRetry } from "../utils/lazyWithRetry";

const ExamPreviewQuestionsBody = lazyWithRetry(
  () => import("./ExamPreviewQuestionsBody"),
  "exam_preview_questions_body"
);

interface ExamPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  examData: any;
  titleOverride?: string;
  defaultReadAloudEnabled?: boolean;
  secondaryExamData?: any;
  secondaryTitleOverride?: string;
  primaryTrackLabel?: string;
  secondaryTrackLabel?: string;
  initialPrintMode?: "single" | "dual";
}

function maskFibSentence(sentence: unknown, reveal: boolean, expectedAnswer?: string): string {
  const s = String(sentence || "");
  if (reveal) {
    if (/\[[^\]]+\]/.test(s)) return s;
    if (expectedAnswer && /_{2,}|\.{3,}/.test(s)) {
      return s.replace(/_{2,}|\.{3,}/, () => `[${expectedAnswer}]`);
    }
    return s;
  }
  return s.replace(/\[[^\]]+\]/g, "___");
}

const ExamPreviewModal: React.FC<ExamPreviewModalProps> = ({
  isOpen,
  onClose,
  examData,
  titleOverride,
  defaultReadAloudEnabled = false,
  secondaryExamData,
  secondaryTitleOverride,
  primaryTrackLabel = "Fila A",
  secondaryTrackLabel = "Fila B",
  initialPrintMode = "single",
}) => {
  const [showTeacherKey, setShowTeacherKey] = useState(false);
  const [simulateBes, setSimulateBes] = useState(false);
  const [dsaPrintMode, setDsaPrintMode] = useState(false);
  const [printingBlankSheet, setPrintingBlankSheet] = useState(false);
  const [printMode, setPrintMode] = useState<PreviewPrintMode>("none");
  const [activeTrack, setActiveTrack] = useState<"A" | "B">("A");
  const [printDualTrack, setPrintDualTrack] = useState(false);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});
  const [testReadAloud, setTestReadAloud] = useState(defaultReadAloudEnabled);
  const [previewVoice, setPreviewVoice] = useState<TtsVoiceName>("Kore");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [exportingRubric, setExportingRubric] = useState<"csv" | "pdf" | null>(null);
  const [rubricScope, setRubricScope] = useState<RubricTrackScope>("both");
  const [showRubricSummary, setShowRubricSummary] = useState(false);
  const [rubricPreviewStats, setRubricPreviewStats] = useState<{
    scopeLabel: string;
    totalItems: number;
    totalWeight: number;
    besCount: number;
    sections: ExamRubricSectionSummary[];
  } | null>(null);

  const mountedRef = useRef(true);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const printModeRef = useRef<PreviewPrintMode>("none");
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsBlobCacheRef = useRef<Map<string, string>>(new Map());
  const ttsReqSeqRef = useRef<number>(0);
  const printResetTimerRef = useRef<number | null>(null);

  const clearPrintResetTimer = useCallback(() => {
    if (printResetTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(printResetTimerRef.current);
      printResetTimerRef.current = null;
    }
  }, []);

  const stopPreviewSpeech = useCallback(() => {
    ttsReqSeqRef.current += 1;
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
    if (mountedRef.current) {
      setSpeakingId(null);
      setLoadingTtsId(null);
    }
  }, []);

  const clearPreviewAudioCache = useCallback(() => {
    try {
      for (const url of ttsBlobCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      ttsBlobCacheRef.current.clear();
    } catch {}
  }, []);

  const speakPreviewItem = useCallback(
    async (id: string, rawText: string) => {
      if (speakingId === id || loadingTtsId === id) {
        stopPreviewSpeech();
        return;
      }
      stopPreviewSpeech();
      const reqSeq = ttsReqSeqRef.current;
      const { playPreviewTtsItem } = await import("../utils/previewTtsPlayer");
      if (!mountedRef.current || ttsReqSeqRef.current !== reqSeq) return;
      await playPreviewTtsItem({
        id,
        rawText,
        previewVoice,
        blobCache: ttsBlobCacheRef.current,
        handlers: {
          isCurrent: () => mountedRef.current && ttsReqSeqRef.current === reqSeq,
          setSpeakingId,
          setLoadingTtsId,
          setAudioElement: (audio) => {
            ttsAudioRef.current = audio;
          },
          getAudioElement: () => ttsAudioRef.current,
          setAbortController: (ctrl) => {
            ttsAbortRef.current = ctrl;
          },
        },
      });
    },
    [loadingTtsId, previewVoice, speakingId, stopPreviewSpeech]
  );

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useDialogFocusTrap(isOpen, dialogRef, { onEscape: () => onCloseRef.current() });

  const resetPrintState = useCallback(() => {
    printModeRef.current = "none";
    setPrintMode("none");
    setPrintingBlankSheet(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearPrintResetTimer();
      stopPreviewSpeech();
      clearPreviewAudioCache();
      setShowTeacherKey(false);
      setSimulateBes(false);
      setDsaPrintMode(false);
      resetPrintState();
      setActiveTrack("A");
      setPrintDualTrack(false);
      setRubricScope("both");
      setShowRubricSummary(false);
      setRubricPreviewStats(null);
      setFailedImageIds({});
      return;
    }
    setTestReadAloud(defaultReadAloudEnabled);
    setActiveTrack("A");
    setRubricScope(Boolean(secondaryExamData && typeof secondaryExamData === "object") ? "both" : "primary");
    setPrintDualTrack(Boolean(secondaryExamData && typeof secondaryExamData === "object" && initialPrintMode === "dual"));
  }, [isOpen, defaultReadAloudEnabled, secondaryExamData, initialPrintMode, clearPrintResetTimer, stopPreviewSpeech, clearPreviewAudioCache, resetPrintState]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("printing-report-modal");
    const onBeforePrint = () => {
      clearPrintResetTimer();
      stopPreviewSpeech();
      const nextMode = resolveBeforePrintMode(printModeRef.current);
      printModeRef.current = nextMode;
      setPrintMode(nextMode);
      setPrintingBlankSheet(nextMode === "student");
    };
    const onAfterPrint = () => {
      clearPrintResetTimer();
      resetPrintState();
    };
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      clearPrintResetTimer();
      document.body.classList.remove("printing-report-modal");
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, [isOpen, clearPrintResetTimer, stopPreviewSpeech, resetPrintState]);

  const triggerScopedPrint = useCallback(
    (mode: "student" | "teacher_key", dual = false) => {
      clearPrintResetTimer();
      stopPreviewSpeech();
      setPrintDualTrack(dual);
      printModeRef.current = mode;
      setPrintMode(mode);
      setPrintingBlankSheet(mode === "student");
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!mountedRef.current) return;
          try {
            window.print();
          } catch {
            // Print dialog blocked or unavailable in this browser context
          }
          // Wait for afterprint (desktop) or reset safely once print media is no longer active (mobile/iPadOS async print)
          printResetTimerRef.current = window.setTimeout(() => {
            printResetTimerRef.current = null;
            if (!mountedRef.current) return;
            const stillPrinting =
              typeof window.matchMedia === "function" && window.matchMedia("print").matches;
            if (!stillPrinting) {
              resetPrintState();
            }
          }, 1500);
        });
      });
    },
    [clearPrintResetTimer, stopPreviewSpeech, resetPrintState]
  );

  const handlePrintBlankSheet = useCallback(
    (dual = false) => triggerScopedPrint("student", dual),
    [triggerScopedPrint]
  );

  const handlePrintTeacherKey = useCallback(
    (dual = false) => triggerScopedPrint("teacher_key", dual),
    [triggerScopedPrint]
  );

  const handleExportRubric = useCallback(
    async (format: "csv" | "pdf") => {
      if (exportingRubric || !examData) return;
      setExportingRubric(format);
      try {
        const mod = await import("../utils/examRubricExport");
        const resolved = mod.resolveRubricTracks(examData, {
          secondaryExamData,
          primaryTrackLabel,
          secondaryTrackLabel,
          scope: rubricScope,
        });
        const title = (titleOverride && titleOverride.trim()) || examData?.title || "Verifica";
        if (format === "csv") {
          mod.downloadExamRubricCsv(resolved.tracks, title, {
            filenameSuffix: resolved.filenameSuffix,
          });
        } else {
          await mod.exportExamRubricPdf(resolved.tracks, title, {
            scopeLabel: resolved.scopeLabel,
            filenameSuffix: resolved.filenameSuffix,
          });
        }
      } catch (err) {
        console.warn("Esportazione griglia correzione non riuscita:", err instanceof Error ? err.message : String(err));
      } finally {
        if (mountedRef.current) setExportingRubric(null);
      }
    },
    [exportingRubric, examData, secondaryExamData, primaryTrackLabel, secondaryTrackLabel, rubricScope, titleOverride]
  );

  useEffect(() => {
    if (!isOpen || !showRubricSummary || !examData) return;
    let cancelled = false;
    void import("../utils/examRubricExport").then((mod) => {
      if (cancelled || !mountedRef.current) return;
      const resolved = mod.resolveRubricTracks(examData, {
        secondaryExamData,
        primaryTrackLabel,
        secondaryTrackLabel,
        scope: rubricScope,
      });
      const rows = resolved.tracks.flatMap((t) => mod.buildExamRubricRows(t.examData, t.trackLabel));
      const sections = mod.buildExamRubricSectionSummaries(rows);
      const totalWeight = Math.round(rows.reduce((acc, r) => acc + r.weight, 0) * 100) / 100;
      const besCount = rows.filter((r) => Boolean(r.besNote)).length;
      setRubricPreviewStats({
        scopeLabel: resolved.scopeLabel,
        totalItems: rows.length,
        totalWeight,
        besCount,
        sections,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, showRubricSummary, examData, secondaryExamData, primaryTrackLabel, secondaryTrackLabel, rubricScope]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearPrintResetTimer();
      stopPreviewSpeech();
      clearPreviewAudioCache();
    };
  }, [clearPrintResetTimer, stopPreviewSpeech, clearPreviewAudioCache]);

  useEffect(() => {
    if (!testReadAloud) {
      stopPreviewSpeech();
    }
  }, [testReadAloud, stopPreviewSpeech]);

  const summary = useMemo(() => buildExamPreviewSummary(examData), [examData]);
  const keyAudit = useMemo(() => validateExamKeysForLaunch(examData), [examData]);

  const hasSecondaryRaw = Boolean(secondaryExamData && typeof secondaryExamData === "object" && !Array.isArray(secondaryExamData));
  const secondarySummary = useMemo(
    () => (hasSecondaryRaw ? buildExamPreviewSummary(secondaryExamData) : null),
    [hasSecondaryRaw, secondaryExamData]
  );
  const secondaryKeyAudit = useMemo(
    () => (hasSecondaryRaw ? validateExamKeysForLaunch(secondaryExamData) : null),
    [hasSecondaryRaw, secondaryExamData]
  );

  const displayData = useMemo(() => {
    if (!examData || typeof examData !== "object") return null;
    if (!simulateBes) return examData;
    const { sanitizedExam, answerKey } = stripExamAnswers(examData, { reduceDistractors: true });
    return restoreExamAnswers(sanitizedExam, answerKey);
  }, [examData, simulateBes]);

  const secondaryDisplayData = useMemo(() => {
    if (!hasSecondaryRaw) return null;
    if (!simulateBes) return secondaryExamData;
    const { sanitizedExam, answerKey } = stripExamAnswers(secondaryExamData, { reduceDistractors: true });
    return restoreExamAnswers(sanitizedExam, answerKey);
  }, [hasSecondaryRaw, secondaryExamData, simulateBes]);

  if (!isOpen || !displayData) return null;

  const hasSecondaryTrack = Boolean(secondaryDisplayData && secondarySummary);
  const activeSummary = activeTrack === "B" && secondarySummary ? secondarySummary : summary;
  const activeKeyAudit = activeTrack === "B" && secondaryKeyAudit ? secondaryKeyAudit : keyAudit;
  const effectiveTitle = (titleOverride && titleOverride.trim()) || summary.title;
  const effectiveSecondaryTitle =
    (secondaryTitleOverride && secondaryTitleOverride.trim()) ||
    secondarySummary?.title ||
    `${effectiveTitle} (${secondaryTrackLabel})`;
  const activeDisplayTitle = activeTrack === "B" && hasSecondaryTrack ? effectiveSecondaryTitle : effectiveTitle;

  const effectiveShowTeacherKey = showTeacherKey && !printingBlankSheet;
  const { showKeyContent, allowKeyInPrint, isTeacherKeyPrint } = resolvePreviewPrintFlags(
    effectiveShowTeacherKey,
    printMode
  );

  const renderSpeakButton = (itemId: string, textToRead: string) => {
    if (!testReadAloud || !textToRead.trim()) return null;
    const isPlaying = speakingId === itemId;
    const isLoading = loadingTtsId === itemId;
    return (
      <button
        type="button"
        onClick={() => speakPreviewItem(itemId, textToRead)}
        className={`print:hidden px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
          isPlaying
            ? "bg-blue-500/25 text-blue-800 dark:text-blue-200 border-blue-400/60"
            : isLoading
            ? "bg-[#818CF8]/20 text-[#4338CA] dark:text-[#A5B4FC] border-[#818CF8]/50"
            : "bg-white/95 dark:bg-[#131820]/90 text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10 hover:border-blue-400/40 hover:text-blue-800 dark:hover:text-blue-200"
        }`}
        title={isPlaying ? "Ferma lettura audio" : "Ascolta la resa vocale HD di questo testo"}
      >
        {isLoading ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : isPlaying ? (
          <Square className="w-2.5 h-2.5 fill-current" />
        ) : (
          <Volume2 className="w-3 h-3 text-blue-700 dark:text-blue-400" />
        )}
        <span>{isLoading ? "Carico..." : isPlaying ? "Stop" : "Ascolta"}</span>
      </button>
    );
  };

  const renderImageBlock = (itemId: unknown, targetImagesMap: Record<string, string>, scopeTag: string) => {
    const rawKey = itemId !== undefined && itemId !== null ? String(itemId) : "";
    const imgKey = rawKey !== "" ? `${scopeTag}_${rawKey}` : "";
    const rawSrc = rawKey !== "" ? targetImagesMap[rawKey] : undefined;
    const src = normalizeQuestionImage(rawSrc);
    if (!src) return null;
    if (failedImageIds[imgKey]) {
      return (
        <div className="mt-2 mb-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0C0F14]/50 text-[11px] text-slate-600 dark:text-slate-400">
          Immagine quesito non disponibile in anteprima.
        </div>
      );
    }
    return (
      <div className="mt-2 mb-2">
        <img
          src={src}
          alt="Figura quesito"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedImageIds((prev) => (prev[imgKey] ? prev : { ...prev, [imgKey]: true }))}
          className="max-h-48 rounded-xl border border-[#DCE2EC] dark:border-white/10 object-contain bg-slate-50 dark:bg-[#0C0F14]/60 p-1"
        />
      </div>
    );
  };

  const renderIntroBlocks = (q: any) => {
    const blocks = Array.isArray(q?.introBlocks) ? q.introBlocks : [];
    if (blocks.length === 0) return null;
    return (
      <div className="space-y-1.5 mb-2">
        {blocks.map((blk: any, bIdx: number) => (
          <div
            key={bIdx}
            className="p-2.5 rounded-xl bg-sky-500/8 border border-sky-500/20 space-y-1"
          >
            {typeof blk?.title === "string" && blk.title.trim() && (
              <p className="text-xs font-bold text-sky-800 dark:text-sky-200 whitespace-pre-line">{blk.title}</p>
            )}
            {typeof blk?.body === "string" && blk.body.trim() && (
              <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">{blk.body}</p>
            )}
          </div>
        ))}
      </div>
    );
  };

  const renderMcCard = (
    q: any,
    idx: number,
    prefixLabel: string,
    targetImagesMap: Record<string, string>,
    scopeTag: string
  ) => {
    const opts: string[] = Array.isArray(q?.options) ? q.options : [];
    const speakId = `preview_mc_${scopeTag}_${prefixLabel}_${q?.id ?? idx}`;
    const mcSpeechText = `${q?.question || ""}. ${q?.description ? `${q.description}. ` : ""}${opts
      .map((opt, i) => `Opzione ${i < 26 ? String.fromCharCode(65 + i) : i + 1}: ${opt}`)
      .join(". ")}`;
    return (
      <div key={`${scopeTag}_${q?.id ?? `${prefixLabel}_${idx}`}`}>
        {renderIntroBlocks(q)}
        <div className="print-break-avoid p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 space-y-2.5 print:bg-white print:border-slate-300">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug whitespace-pre-line">
                <span className="text-blue-700 dark:text-blue-400 font-mono mr-1.5">{prefixLabel}{idx + 1}.</span>
                {q?.question || "Domanda"}
                {q?.required === true && (
                  <span className="text-rose-700 dark:text-rose-400 font-bold ml-1" title="Domanda obbligatoria">*</span>
                )}
              </p>
              {typeof q?.description === "string" && q.description.trim() && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {q.description}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {renderSpeakButton(speakId, mcSpeechText)}
              {q?.weight && Number(q.weight) !== 1 && (
                <span className="px-1.5 py-0.5 rounded bg-[#818CF8]/15 text-[#4338CA] dark:text-[#A5B4FC] border border-[#818CF8]/30 text-[10px] font-mono shrink-0">
                  Peso ×{q.weight}
                </span>
              )}
            </div>
          </div>
          {renderImageBlock(q?.id, targetImagesMap, scopeTag)}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {opts.map((opt, oIdx) => {
              const evalRes = showKeyContent ? evaluateMcSelection(q, oIdx) : null;
              const isCorrect = Boolean(evalRes?.hasCorrectKey && evalRes.isCorrect);
              return (
                <div
                  key={oIdx}
                  className={`px-3 py-2 rounded-xl border text-xs flex items-center gap-2 ${
                    isCorrect
                      ? allowKeyInPrint
                        ? "bg-blue-500/15 border-blue-400/50 text-blue-800 dark:text-blue-200 font-semibold print:bg-slate-100 print:border-slate-900 print:text-slate-900 print:font-bold"
                        : "bg-blue-500/15 border-blue-400/50 text-blue-800 dark:text-blue-200 font-semibold print:bg-white print:border-slate-300 print:text-slate-900 print:font-normal"
                      : "bg-white/95 dark:bg-[#131820]/80 border-slate-200/80 dark:border-white/5 text-slate-700 dark:text-slate-300 print:bg-white print:border-slate-300 print:text-slate-900"
                  }`}
                >
                  <span
                    className={`hidden print:inline-block w-3.5 h-3.5 rounded-full border shrink-0 ${
                      isCorrect && allowKeyInPrint ? "border-slate-900 bg-slate-900" : "border-slate-500"
                    }`}
                  />
                  <span className="font-mono text-[10px] text-slate-600 dark:text-slate-400 shrink-0">
                    {oIdx < 26 ? String.fromCharCode(65 + oIdx) : String(oIdx + 1)}.
                  </span>
                  <span className="flex-1 whitespace-pre-line">{opt}</span>
                  {isCorrect && <CheckCircle className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0 print:hidden" />}
                  {isCorrect && allowKeyInPrint && (
                    <span className="hidden print:inline font-mono text-[10px] uppercase tracking-wider text-slate-900 shrink-0">
                      [CORRETTA]
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {showKeyContent && typeof q?.explanation === "string" && q.explanation.trim() && (
            <div
              className={`${
                allowKeyInPrint
                  ? "print:bg-slate-50 print:border-slate-400 print:text-slate-900"
                  : "print:hidden"
              } p-2 rounded-xl bg-blue-500/10 border border-blue-500/25 text-[11px] text-blue-900 dark:text-blue-100 whitespace-pre-line`}
            >
              <span className="font-bold text-blue-700 dark:text-blue-300 print:text-slate-900">Spiegazione: </span>
              {q.explanation}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderFibCard = (
    f: any,
    idx: number,
    targetImagesMap: Record<string, string>,
    scopeTag: string,
    scopePrefix = "root"
  ) => {
    const expected = extractFibExpected(f);
    const speakId = `preview_fib_${scopeTag}_${scopePrefix}_${f?.id ?? idx}`;
    const maskedForAudio = maskFibSentence(f?.sentence, false, expected);
    return (
      <div
        key={`${scopeTag}_${f?.id ?? `fib_${idx}`}`}
        className="print-break-avoid p-3 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 space-y-1.5 print:bg-white print:border-slate-300"
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
            <span className="text-blue-700 dark:text-blue-400 font-mono font-bold mr-1.5">F{idx + 1}.</span>
            {showKeyContent ? (
              allowKeyInPrint ? (
                <span>{maskFibSentence(f?.sentence, true, expected)}</span>
              ) : (
                <>
                  <span className="print:hidden">{maskFibSentence(f?.sentence, true, expected)}</span>
                  <span className="hidden print:inline">{maskedForAudio}</span>
                </>
              )
            ) : (
              maskedForAudio
            )}
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            {renderSpeakButton(speakId, maskedForAudio)}
            {f?.weight && Number(f.weight) !== 1 && (
              <span className="px-1.5 py-0.5 rounded bg-[#818CF8]/15 text-[#4338CA] dark:text-[#A5B4FC] border border-[#818CF8]/30 text-[10px] font-mono shrink-0">
                Peso ×{f.weight}
              </span>
            )}
          </div>
        </div>
        {renderImageBlock(f?.id, targetImagesMap, scopeTag)}
        {showKeyContent && expected && (
          <p
            className={`${
              allowKeyInPrint ? "print:text-slate-900" : "print:hidden"
            } text-[11px] text-blue-700 dark:text-blue-300 font-semibold`}
          >
            Soluzione attesa:{" "}
            <span className="font-mono bg-blue-500/15 print:bg-slate-100 print:border print:border-slate-500 px-1.5 py-0.5 rounded">
              {expected}
            </span>
          </p>
        )}
      </div>
    );
  };

  const renderTrackSheet = (
    targetData: any,
    targetSummary: ReturnType<typeof buildExamPreviewSummary>,
    targetTitle: string,
    trackLabel: string | undefined,
    scopeTag: string
  ) => {
    const targetImagesMap: Record<string, string> =
      targetData?.images && typeof targetData.images === "object" ? targetData.images : {};

    return (
      <div className="space-y-5">
        {/* Official A4 Print Header (Blank Student Sheet OR Explicit Teacher Answer-Key Sheet) */}
        <div className="hidden print:block pb-4 mb-4 border-b-2 border-slate-900 text-slate-900 space-y-3">
          {isTeacherKeyPrint && (
            <div className="px-3 py-2 border-2 border-slate-900 bg-slate-100 flex items-center justify-between gap-3">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-900">
                RISERVATO DOCENTE · CHIAVE DI CORREZIONE E CRITERI
              </span>
              <span className="text-[10px] font-mono uppercase text-slate-700">
                Non distribuire agli studenti
              </span>
            </div>
          )}
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-widest text-slate-600">
                {isTeacherKeyPrint ? "Griglia Docente" : "Verifica Scritta"} · {targetSummary.examType}
                {trackLabel ? ` · ${trackLabel}` : ""}
                {simulateBes ? " · Versione BES (distrattori ridotti)" : ""}
                {dsaPrintMode ? " · Formato Alta Leggibilità DSA (L. 170/2010)" : ""}
              </p>
              <h1 className="text-xl font-bold text-slate-900 mt-0.5">{targetTitle}</h1>
            </div>
            <div className="text-right text-xs font-mono text-slate-700 shrink-0">
              {trackLabel && (
                <div className="font-bold uppercase tracking-wider text-slate-900 mb-0.5">{trackLabel}</div>
              )}
              <div>
                Durata: ~
                {dsaPrintMode || simulateBes
                  ? Math.ceil((targetSummary.estimatedMinutes * 1.3) / 5) * 5
                  : targetSummary.estimatedMinutes}{" "}
                min
              </div>
              <div>
                Quesiti:{" "}
                {targetSummary.mcCount +
                  targetSummary.openEndedCount +
                  targetSummary.fibCount +
                  targetSummary.reflectionCount}
              </div>
            </div>
          </div>
          {!isTeacherKeyPrint && (
            <div className="grid grid-cols-12 gap-4 pt-2 text-xs font-medium text-slate-800">
              <div className="col-span-6 border-b border-slate-600 pb-1">Cognome e Nome:</div>
              <div className="col-span-3 border-b border-slate-600 pb-1">Classe:</div>
              <div className="col-span-3 border-b border-slate-600 pb-1">Data:</div>
            </div>
          )}
        </div>

        <Suspense
          fallback={
            <div className="p-6 text-center text-xs text-slate-600 dark:text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
              <span>Caricamento quesiti in anteprima…</span>
            </div>
          }
        >
          <ExamPreviewQuestionsBody
            targetData={targetData}
            targetImagesMap={targetImagesMap}
            scopeTag={scopeTag}
            showKeyContent={showKeyContent}
            allowKeyInPrint={allowKeyInPrint}
            renderIntroBlocks={renderIntroBlocks}
            renderImageBlock={renderImageBlock}
            renderSpeakButton={renderSpeakButton}
            renderMcCard={renderMcCard}
            renderFibCard={renderFibCard}
          />
        </Suspense>
      </div>
    );
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Anteprima verifica"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="printable-report-overlay fixed inset-0 bg-slate-900/50 dark:bg-[#080A0E]/85 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="printable-report-shell bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] w-full max-w-4xl rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col max-h-[92vh] animate-fadeIn outline-none"
      >
        {/* Screen Modal Header */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3 bg-slate-100 dark:bg-[#0C0F14] px-5 py-4 border-b border-[#DCE2EC] dark:border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-blue-500/12 border border-blue-500/25 text-blue-700 dark:text-blue-400 rounded-xl shrink-0">
              <Eye className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold ${
                    activeSummary.examType === "Quiz"
                      ? "bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/25"
                      : "bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border border-[#818CF8]/30"
                  }`}
                >
                  {activeSummary.examType}
                </span>
                <span className="text-[11px] text-slate-600 dark:text-[#8E9AAE] flex items-center gap-1 tabular-nums">
                  <Clock className="w-3 h-3 text-[#4338CA] dark:text-[#818CF8]" />
                  Durata stimata ~{activeSummary.estimatedMinutes} min
                </span>
                {hasSecondaryTrack && (
                  <span className="px-2 py-0.5 rounded bg-slate-200/80 dark:bg-[#1B222D] text-slate-800 dark:text-slate-200 border border-[#DCE2EC] dark:border-white/10 text-[10px] font-mono font-bold">
                    {activeTrack === "B" ? secondaryTrackLabel : primaryTrackLabel}
                  </span>
                )}
                {simulateBes && (
                  <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-800 dark:text-sky-200 border border-sky-400/35 text-[10px] font-bold">
                    Vista BES attiva (4→3 opzioni)
                  </span>
                )}
                {dsaPrintMode && (
                  <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border border-indigo-400/35 text-[10px] font-bold">
                    Formato DSA (+30%)
                  </span>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-[#F3F5F8] truncate mt-0.5 tracking-tight">
                Anteprima Studente: {activeDisplayTitle}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi anteprima studente"
            className="p-2 rounded-xl bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] transition-colors cursor-pointer"
            title="Chiudi anteprima"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Metrics & Controls Toolbar */}
        <div className="print:hidden px-5 py-3 bg-white/95 dark:bg-[#131820]/90 border-b border-slate-200/80 dark:border-white/5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {hasSecondaryTrack && (
              <div
                role="group"
                aria-label="Seleziona traccia in anteprima"
                onKeyDown={handleSegmentedKeyDown}
                className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-[#0C0F14]/80 border border-[#DCE2EC] dark:border-white/10 p-0.5 mr-1"
              >
                <button
                  type="button"
                  aria-pressed={activeTrack === "A"}
                  onClick={() => setActiveTrack("A")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    activeTrack === "A"
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {primaryTrackLabel}
                </button>
                <button
                  type="button"
                  aria-pressed={activeTrack === "B"}
                  onClick={() => setActiveTrack("B")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    activeTrack === "B"
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {secondaryTrackLabel}
                </button>
              </div>
            )}
            {activeSummary.sectionsCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/5 flex items-center gap-1">
                <Layers className="w-3 h-3 text-blue-700 dark:text-blue-400" />
                {activeSummary.sectionsCount} sezioni
              </span>
            )}
            {activeSummary.mcCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/5">
                {activeSummary.mcCount} crocette
              </span>
            )}
            {activeSummary.fibCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/5">
                {activeSummary.fibCount} completamenti
              </span>
            )}
            {activeSummary.openEndedCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/5">
                {activeSummary.openEndedCount} aperte
              </span>
            )}
            {activeSummary.reflectionCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1B222D] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/5">
                {activeSummary.reflectionCount} riflessioni
              </span>
            )}
            {activeKeyAudit.valid ? (
              <span
                className="px-2 py-1 rounded-lg bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 flex items-center gap-1 font-semibold"
                title="Tutte le chiavi di correzione risultano valide prima del lancio"
              >
                <CheckCircle className="w-3 h-3" />
                Chiavi OK
              </span>
            ) : (
              <span
                className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35 flex items-center gap-1 font-semibold"
                title={activeKeyAudit.errors.join(" • ")}
              >
                <AlertTriangle className="w-3 h-3" />
                {activeKeyAudit.errors.length}{" "}
                {activeKeyAudit.errors.length === 1 ? "anomalia chiavi" : "anomalie chiavi"}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={testReadAloud}
              onClick={() => setTestReadAloud((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                testReadAloud
                  ? "bg-blue-500/20 text-blue-800 dark:text-blue-200 border-blue-400/50"
                  : "bg-slate-50 dark:bg-[#0C0F14]/70 text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10 hover:border-blue-400/40"
              }`}
              title="Mostra i pulsanti Ascolta su ogni domanda per verificare la pronuncia e le pause prima del lancio"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Testa Voce HD</span>
            </button>

            {testReadAloud && (
              <div
                role="group"
                aria-label="Voce sintesi vocale"
                onKeyDown={handleSegmentedKeyDown}
                className="flex items-center rounded-xl bg-slate-50/95 dark:bg-[#0C0F14]/80 border border-[#DCE2EC] dark:border-white/10 p-0.5"
              >
                {TTS_VOICE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={previewVoice === opt.id}
                    onClick={() => {
                      stopPreviewSpeech();
                      setPreviewVoice(opt.id);
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                      previewVoice === opt.id
                        ? "bg-blue-500/25 text-blue-800 dark:text-blue-200"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              aria-pressed={simulateBes}
              onClick={() => setSimulateBes((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                simulateBes
                  ? "bg-sky-500/20 text-sky-800 dark:text-sky-200 border-sky-400/50"
                  : "bg-slate-50 dark:bg-[#0C0F14]/70 text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10 hover:border-sky-400/40"
              }`}
              title={`Simula la riduzione dei distrattori BES/DSA (${summary.besReducedMcCount} quesiti interessati)`}
            >
              <Accessibility className="w-3.5 h-3.5" />
              <span>Simula BES (4→3 opzioni)</span>
              {summary.besReducedMcCount > 0 && (
                <span className="font-mono text-[10px] opacity-80">({summary.besReducedMcCount})</span>
              )}
            </button>

            <button
              type="button"
              aria-pressed={showTeacherKey}
              onClick={() => setShowTeacherKey((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                showTeacherKey
                  ? "bg-blue-500/20 text-blue-800 dark:text-blue-200 border-blue-400/50"
                  : "bg-slate-50 dark:bg-[#0C0F14]/70 text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10 hover:border-blue-400/40"
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Mostra soluzioni docente</span>
            </button>

            <button
              type="button"
              aria-pressed={dsaPrintMode}
              onClick={() => setDsaPrintMode((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                dsaPrintMode
                  ? "bg-indigo-500/20 text-indigo-800 dark:text-indigo-200 border-indigo-400/50"
                  : "bg-slate-50 dark:bg-[#0C0F14]/70 text-slate-700 dark:text-slate-300 border-[#DCE2EC] dark:border-white/10 hover:border-indigo-400/40"
              }`}
              title="Attiva caratteri ingranditi (+30%) e spaziatura ampia ad alta leggibilità per studenti BES/DSA anche su stampa A4"
            >
              <Type className="w-3.5 h-3.5" />
              <span>Formato DSA</span>
            </button>

            <button
              type="button"
              onClick={() => handlePrintBlankSheet(false)}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white border border-transparent flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Stampa o salva in PDF la traccia cartacea A4 pronta per la classe (nasconde automaticamente le soluzioni docente)"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{hasSecondaryTrack ? `Stampa ${activeTrack === "B" ? secondaryTrackLabel : primaryTrackLabel}` : "Stampa Traccia A4"}</span>
            </button>

            {hasSecondaryTrack && (
              <button
                type="button"
                onClick={() => handlePrintBlankSheet(true)}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-indigo-700 hover:bg-indigo-600 text-white border border-transparent flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Stampa in sequenza A4 prima la Fila A e poi la Fila B su nuova pagina (senza soluzioni)"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Stampa Fila A + B</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handlePrintTeacherKey(hasSecondaryTrack)}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-amber-600 hover:bg-amber-500 text-white border border-transparent flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Stampa o salva in PDF la copia riservata al docente con risposte esatte, spiegazioni e criteri di correzione"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{hasSecondaryTrack ? "Stampa Chiave A + B" : "Stampa Chiave Docente A4"}</span>
            </button>

            {hasSecondaryTrack && (
              <div
                role="tablist"
                aria-label="Ambito esportazione griglia docente"
                onKeyDown={handleTablistKeyDown}
                className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-[#0C0F14]/80 border border-[#DCE2EC] dark:border-white/10 p-0.5"
              >
                {(
                  [
                    { id: "both" as const, label: "Entrambe" },
                    { id: "primary" as const, label: `Solo ${primaryTrackLabel}` },
                    { id: "secondary" as const, label: `Solo ${secondaryTrackLabel}` },
                  ]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={rubricScope === opt.id}
                    tabIndex={rubricScope === opt.id ? 0 : -1}
                    onClick={() => setRubricScope(opt.id)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                      rubricScope === opt.id
                        ? "bg-slate-900 dark:bg-blue-600 text-white"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              aria-expanded={showRubricSummary}
              onClick={() => setShowRubricSummary((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                showRubricSummary
                  ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/40"
                  : "bg-slate-50 dark:bg-[#0C0F14]/70 hover:bg-slate-100 dark:hover:bg-[#1B222D] text-slate-700 dark:text-slate-200 border-[#DCE2EC] dark:border-white/10"
              }`}
              title="Mostra il riepilogo rapido di pesi e quesiti per sezione prima di scaricare la griglia CSV o PDF"
            >
              <Layers className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Riepilogo pesi</span>
            </button>

            <button
              type="button"
              disabled={exportingRubric !== null}
              onClick={() => void handleExportRubric("csv")}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-slate-50 dark:bg-[#0C0F14]/70 hover:bg-slate-100 dark:hover:bg-[#1B222D] text-slate-700 dark:text-slate-200 border border-[#DCE2EC] dark:border-white/10 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              title="Scarica la griglia compatta di correzione e rubrica (quesito, peso, risposta/criteri, note BES e riepilogo pesi per sezione) in CSV"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>{exportingRubric === "csv" ? "CSV..." : "Griglia CSV"}</span>
            </button>

            <button
              type="button"
              disabled={exportingRubric !== null}
              onClick={() => void handleExportRubric("pdf")}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-slate-50 dark:bg-[#0C0F14]/70 hover:bg-slate-100 dark:hover:bg-[#1B222D] text-slate-700 dark:text-slate-200 border border-[#DCE2EC] dark:border-white/10 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              title="Scarica la griglia compatta di correzione e rubrica con riepilogo pesi per sezione in PDF orizzontale A4 riservata al docente"
            >
              {exportingRubric === "pdf" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700 dark:text-amber-400" />
              ) : (
                <Download className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              )}
              <span>{exportingRubric === "pdf" ? "PDF..." : "Griglia PDF"}</span>
            </button>
          </div>
        </div>

        {showRubricSummary && rubricPreviewStats && (
          <div className="print:hidden px-5 py-3 bg-slate-50 dark:bg-[#0C0F14]/70 border-b border-slate-200/80 dark:border-white/[0.07] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-[#F3F5F8]">
                Anteprima Griglia Docente · {rubricPreviewStats.scopeLabel}
              </span>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-[#8E9AAE] font-mono tabular-nums">
                <span>{rubricPreviewStats.totalItems} quesiti</span>
                <span aria-hidden="true">·</span>
                <span>Peso totale {rubricPreviewStats.totalWeight}</span>
                <span aria-hidden="true">·</span>
                <span>{rubricPreviewStats.besCount} adattabili BES</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#8E9AAE]">
                    <th className="py-1 pr-3 font-semibold">Traccia</th>
                    <th className="py-1 pr-3 font-semibold">Sezione</th>
                    <th className="py-1 pr-3 font-semibold text-right">Quesiti</th>
                    <th className="py-1 pr-3 font-semibold text-right">Peso</th>
                    <th className="py-1 font-semibold text-right">BES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/5 text-slate-800 dark:text-slate-200">
                  {rubricPreviewStats.sections.map((sec, idx) => (
                    <tr key={`${sec.track}_${sec.section}_${idx}`}>
                      <td className="py-1 pr-3 font-mono">{sec.track}</td>
                      <td className="py-1 pr-3">{sec.section}</td>
                      <td className="py-1 pr-3 text-right font-mono tabular-nums">{sec.itemCount}</td>
                      <td className="py-1 pr-3 text-right font-mono font-semibold tabular-nums">{sec.totalWeight}</td>
                      <td className="py-1 text-right font-mono tabular-nums">{sec.besCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Scrollable Content */}
        <div
          className={`printable-report-scroll p-5 overflow-y-auto space-y-5 flex-1 ${
            dsaPrintMode ? "dsa-scale-130 dsa-spacing-wide" : ""
          }`}
        >
          {!activeKeyAudit.valid && (
            <div className="print:hidden p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Controllo pre-lancio: rilevate {activeKeyAudit.errors.length} anomalie nelle chiavi di correzione</span>
              </div>
              <ul className="list-disc pl-5 text-[11px] space-y-0.5 text-amber-900 dark:text-amber-100/90">
                {activeKeyAudit.errors.slice(0, 6).map((errMsg, errIdx) => (
                  <li key={errIdx}>{errMsg}</li>
                ))}
                {activeKeyAudit.errors.length > 6 && (
                  <li className="italic text-amber-700 dark:text-amber-300/90">
                    ...e altre {activeKeyAudit.errors.length - 6} segnalazioni da correggere nell'editor prima del lancio.
                  </li>
                )}
              </ul>
            </div>
          )}

          <div
            className={
              activeTrack === "A"
                ? "space-y-5"
                : printDualTrack && hasSecondaryTrack
                ? "hidden print:block space-y-5"
                : "hidden"
            }
          >
            {renderTrackSheet(
              displayData,
              summary,
              effectiveTitle,
              hasSecondaryTrack ? primaryTrackLabel : undefined,
              "trackA"
            )}
          </div>

          {hasSecondaryTrack && secondaryDisplayData && secondarySummary && (
            <>
              {printDualTrack && (
                <div className="hidden print:block ea-print-page-break break-before-page" aria-hidden="true" />
              )}
              <div
                className={
                  activeTrack === "B"
                    ? "space-y-5"
                    : printDualTrack
                    ? "hidden print:block space-y-5"
                    : "hidden"
                }
              >
                {renderTrackSheet(
                  secondaryDisplayData,
                  secondarySummary,
                  effectiveSecondaryTitle,
                  secondaryTrackLabel,
                  "trackB"
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="print:hidden px-5 py-3.5 bg-slate-100 dark:bg-[#0C0F14] border-t border-[#DCE2EC] dark:border-white/[0.08] flex items-center justify-between gap-3">
          <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE]">
            Simulazione in sola lettura: le risposte non vengono salvate. La stampa traccia A4 e Ctrl+P nascondono sempre le soluzioni; usa &quot;Stampa Chiave Docente A4&quot; per la copia con correttore.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors"
          >
            Chiudi Anteprima
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
};

export default ExamPreviewModal;
