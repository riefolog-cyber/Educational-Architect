import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Eye,
  X,
  CheckCircle,
  Clock,
  Layers,
  BookOpen,
  FileText,
  KeyRound,
  Accessibility,
  CheckSquare,
  AlertTriangle,
  Volume2,
  Square,
  Loader2,
  Printer,
  Type,
} from "lucide-react";
import { buildExamPreviewSummary } from "../utils/examPreview";
import { stripExamAnswers, restoreExamAnswers, validateExamKeysForLaunch } from "../utils/examSecurity";
import { normalizeQuestionImage } from "../utils/googleFormsLink";
import { collectExamMultipleChoice, collectQuizOpenEnded, evaluateMcSelection, extractFibExpected } from "../utils";
import {
  pickBestItalianSpeechVoice,
  prepareTextForSpeech,
  TTS_VOICE_OPTIONS,
  type TtsVoiceName,
} from "../utils/speechUtils";
import { getAuthHeaders } from "../firebase";
import { fetchWithAuthRetry } from "../utils/networkResilience";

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

const MAX_PREVIEW_TTS_CACHE = 24;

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
  const [activeTrack, setActiveTrack] = useState<"A" | "B">("A");
  const [printDualTrack, setPrintDualTrack] = useState(false);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});
  const [testReadAloud, setTestReadAloud] = useState(defaultReadAloudEnabled);
  const [previewVoice, setPreviewVoice] = useState<TtsVoiceName>("Kore");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsBlobCacheRef = useRef<Map<string, string>>(new Map());
  const ttsReqSeqRef = useRef<number>(0);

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

  const speakPreviewBrowserFallback = useCallback(
    (id: string, cleanText: string, reqSeq: number) => {
      if (!mountedRef.current || ttsReqSeqRef.current !== reqSeq) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        if (mountedRef.current && ttsReqSeqRef.current === reqSeq) {
          setSpeakingId(null);
          setLoadingTtsId(null);
        }
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(cleanText);
        utter.lang = "it-IT";
        utter.rate = 0.98;
        const voices = window.speechSynthesis.getVoices?.() || [];
        const bestVoice = pickBestItalianSpeechVoice<SpeechSynthesisVoice>(voices);
        if (bestVoice) utter.voice = bestVoice;
        utter.onend = () => {
          if (mountedRef.current && ttsReqSeqRef.current === reqSeq) {
            setSpeakingId(null);
            setLoadingTtsId(null);
          }
        };
        utter.onerror = () => {
          if (mountedRef.current && ttsReqSeqRef.current === reqSeq) {
            setSpeakingId(null);
            setLoadingTtsId(null);
          }
        };
        if (mountedRef.current && ttsReqSeqRef.current === reqSeq) {
          setLoadingTtsId(null);
          setSpeakingId(id);
          window.speechSynthesis.speak(utter);
        }
      } catch {
        if (mountedRef.current && ttsReqSeqRef.current === reqSeq) {
          setSpeakingId(null);
          setLoadingTtsId(null);
        }
      }
    },
    []
  );

  const speakPreviewItem = useCallback(
    async (id: string, rawText: string) => {
      if (speakingId === id || loadingTtsId === id) {
        stopPreviewSpeech();
        return;
      }
      const cleanText = prepareTextForSpeech(rawText);
      if (!cleanText) return;

      stopPreviewSpeech();
      const reqSeq = ttsReqSeqRef.current;
      const cacheKey = `${previewVoice}|${cleanText}`;

      const playBlobUrl = (blobUrl: string) => {
        if (!mountedRef.current || ttsReqSeqRef.current !== reqSeq) return;
        const audio = new Audio(blobUrl);
        ttsAudioRef.current = audio;
        audio.onended = () => {
          if (mountedRef.current && ttsReqSeqRef.current === reqSeq && ttsAudioRef.current === audio) {
            ttsAudioRef.current = null;
            setSpeakingId(null);
            setLoadingTtsId(null);
          }
        };
        audio.onerror = () => {
          if (mountedRef.current && ttsReqSeqRef.current === reqSeq && ttsAudioRef.current === audio) {
            ttsAudioRef.current = null;
            speakPreviewBrowserFallback(id, cleanText, reqSeq);
          }
        };
        setLoadingTtsId(null);
        setSpeakingId(id);
        audio.play().catch(() => {
          if (mountedRef.current && ttsReqSeqRef.current === reqSeq && ttsAudioRef.current === audio) {
            ttsAudioRef.current = null;
            speakPreviewBrowserFallback(id, cleanText, reqSeq);
          }
        });
      };

      const cachedUrl = ttsBlobCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        ttsBlobCacheRef.current.delete(cacheKey);
        ttsBlobCacheRef.current.set(cacheKey, cachedUrl);
        playBlobUrl(cachedUrl);
        return;
      }

      setLoadingTtsId(id);
      const controller = new AbortController();
      ttsAbortRef.current = controller;

      try {
        const res = await fetchWithAuthRetry(
          "/api/tts",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              text: cleanText,
              voice: previewVoice,
            }),
          },
          getAuthHeaders,
          14_000,
          controller.signal
        );
        if (!mountedRef.current || ttsReqSeqRef.current !== reqSeq) return;
        const contentType = String(res.headers.get("content-type") || "").toLowerCase();
        if (!res.ok || !contentType.startsWith("audio/")) {
          speakPreviewBrowserFallback(id, cleanText, reqSeq);
          return;
        }
        const audioBlob = await res.blob();
        if (!mountedRef.current || ttsReqSeqRef.current !== reqSeq) return;
        if (!audioBlob || audioBlob.size < 128) {
          speakPreviewBrowserFallback(id, cleanText, reqSeq);
          return;
        }
        const blobUrl = URL.createObjectURL(audioBlob);
        if (ttsBlobCacheRef.current.size >= MAX_PREVIEW_TTS_CACHE) {
          const oldestKey = ttsBlobCacheRef.current.keys().next().value;
          if (oldestKey !== undefined) {
            const oldestUrl = ttsBlobCacheRef.current.get(oldestKey);
            if (oldestUrl) URL.revokeObjectURL(oldestUrl);
            ttsBlobCacheRef.current.delete(oldestKey);
          }
        }
        const prevUrl = ttsBlobCacheRef.current.get(cacheKey);
        if (prevUrl && prevUrl !== blobUrl) {
          try { URL.revokeObjectURL(prevUrl); } catch {}
        }
        ttsBlobCacheRef.current.set(cacheKey, blobUrl);
        playBlobUrl(blobUrl);
      } catch {
        if (mountedRef.current && ttsReqSeqRef.current === reqSeq && !controller.signal.aborted) {
          speakPreviewBrowserFallback(id, cleanText, reqSeq);
        }
      }
    },
    [loadingTtsId, previewVoice, speakingId, speakPreviewBrowserFallback, stopPreviewSpeech]
  );

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) {
      stopPreviewSpeech();
      clearPreviewAudioCache();
      setShowTeacherKey(false);
      setSimulateBes(false);
      setDsaPrintMode(false);
      setPrintingBlankSheet(false);
      setActiveTrack("A");
      setPrintDualTrack(false);
      setFailedImageIds({});
      return;
    }
    setTestReadAloud(defaultReadAloudEnabled);
    setActiveTrack("A");
    setPrintDualTrack(Boolean(secondaryExamData && typeof secondaryExamData === "object" && initialPrintMode === "dual"));
  }, [isOpen, defaultReadAloudEnabled, secondaryExamData, initialPrintMode, stopPreviewSpeech, clearPreviewAudioCache]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("printing-report-modal");
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    const onBeforePrint = () => {
      stopPreviewSpeech();
      setPrintingBlankSheet(true);
    };
    const onAfterPrint = () => {
      setPrintingBlankSheet(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      document.body.classList.remove("printing-report-modal");
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, [isOpen, stopPreviewSpeech]);

  const handlePrintBlankSheet = useCallback(
    (dual = false) => {
      stopPreviewSpeech();
      setPrintDualTrack(dual);
      setPrintingBlankSheet(true);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          try {
            window.print();
          } finally {
            setPrintingBlankSheet(false);
          }
        });
      });
    },
    [stopPreviewSpeech]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPreviewSpeech();
      clearPreviewAudioCache();
    };
  }, [stopPreviewSpeech, clearPreviewAudioCache]);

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
              const evalRes = effectiveShowTeacherKey ? evaluateMcSelection(q, oIdx) : null;
              const isCorrect = Boolean(evalRes?.hasCorrectKey && evalRes.isCorrect);
              return (
                <div
                  key={oIdx}
                  className={`px-3 py-2 rounded-xl border text-xs flex items-center gap-2 ${
                    isCorrect
                      ? "bg-blue-500/15 border-blue-400/50 text-blue-800 dark:text-blue-200 font-semibold"
                      : "bg-white/95 dark:bg-[#131820]/80 border-slate-200/80 dark:border-white/5 text-slate-700 dark:text-slate-300 print:border-slate-300 print:text-slate-900"
                  }`}
                >
                  <span className="hidden print:inline-block w-3.5 h-3.5 rounded-full border border-slate-500 shrink-0" />
                  <span className="font-mono text-[10px] text-slate-600 dark:text-slate-400 shrink-0">
                    {oIdx < 26 ? String.fromCharCode(65 + oIdx) : String(oIdx + 1)}.
                  </span>
                  <span className="flex-1 whitespace-pre-line">{opt}</span>
                  {isCorrect && <CheckCircle className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0 print:hidden" />}
                </div>
              );
            })}
          </div>
          {effectiveShowTeacherKey && typeof q?.explanation === "string" && q.explanation.trim() && (
            <div className="print:hidden p-2 rounded-xl bg-blue-500/10 border border-blue-500/25 text-[11px] text-blue-900 dark:text-blue-100 whitespace-pre-line">
              <span className="font-bold text-blue-700 dark:text-blue-300">Spiegazione: </span>
              {q.explanation}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderOpenCard = (
    q: any,
    idx: number,
    badge: string,
    targetImagesMap: Record<string, string>,
    scopeTag: string,
    scopePrefix = "root"
  ) => {
    const speakId = `preview_open_${scopeTag}_${scopePrefix}_${badge}_${q?.id ?? idx}`;
    const choiceOptions: string[] = Array.isArray(q?.choice?.options) ? q.choice.options : [];
    const hasChoice = choiceOptions.length > 0;
    const choiceType = String(q?.choice?.type || "").toUpperCase();
    const isChoiceCheckbox = choiceType === "CHECKBOX";
    const isChoiceDropdown = choiceType === "DROP_DOWN";
    const choiceHasOther = q?.choice?.hasOther === true && !isChoiceDropdown;

    const gridRows: string[] = Array.isArray(q?.grid?.rows) ? q.grid.rows : [];
    const gridCols: string[] = Array.isArray(q?.grid?.columns) ? q.grid.columns : [];
    const hasGrid = !hasChoice && gridRows.length > 0 && gridCols.length > 0;
    const isGridCheckbox = String(q?.grid?.type || "").toUpperCase() === "CHECKBOX";
    const scaleLow = Number(q?.scale?.low);
    const scaleHigh = Number(q?.scale?.high);
    const hasScale =
      !hasChoice &&
      !hasGrid &&
      Boolean(q?.scale) &&
      Number.isInteger(scaleLow) &&
      Number.isInteger(scaleHigh) &&
      scaleHigh >= scaleLow &&
      scaleHigh - scaleLow <= 12;
    const nativeInputType =
      !hasChoice && !hasGrid && !hasScale && (q?.inputType === "date" || q?.inputType === "time" || q?.inputType === "datetime")
        ? (q.inputType as "date" | "time" | "datetime")
        : null;

    return (
      <div key={`${scopeTag}_${q?.id ?? `${badge}_${idx}`}`}>
        {renderIntroBlocks(q)}
        <div className="print-break-avoid p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 space-y-2.5 print:bg-white print:border-slate-300">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug whitespace-pre-line">
                <span className="text-[#4338CA] dark:text-[#818CF8] font-mono mr-1.5">{badge} {idx + 1}.</span>
                {q?.question || "Quesito aperto"}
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
              {renderSpeakButton(speakId, `${String(q?.question || "")}${q?.description ? `. ${q.description}` : ""}`)}
              {q?.weight && Number(q.weight) !== 1 && (
                <span className="px-1.5 py-0.5 rounded bg-[#818CF8]/15 text-[#4338CA] dark:text-[#A5B4FC] border border-[#818CF8]/30 text-[10px] font-mono shrink-0">
                  Peso ×{q.weight}
                </span>
              )}
            </div>
          </div>
          {renderImageBlock(q?.id, targetImagesMap, scopeTag)}
          {hasChoice ? (
            isChoiceDropdown ? (
              <div className="space-y-1.5">
                <div className="max-w-xs px-3 py-2 rounded-xl bg-white/95 dark:bg-[#131820]/80 border border-slate-300 dark:border-white/15 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between">
                  <span>Seleziona un&apos;opzione…</span>
                  <span className="text-[10px]">▾</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {choiceOptions.map((opt, oIdx) => (
                    <span
                      key={oIdx}
                      className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#131820]/70 border border-[#DCE2EC] dark:border-white/10 text-[11px] text-slate-700 dark:text-slate-300"
                    >
                      {opt}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {choiceOptions.map((opt, oIdx) => (
                  <div
                    key={oIdx}
                    className="px-3 py-2 rounded-xl bg-white/95 dark:bg-[#131820]/80 border border-slate-200/80 dark:border-white/5 text-xs text-slate-800 dark:text-slate-200 flex items-center gap-2.5"
                  >
                    <span
                      className={`inline-block w-4 h-4 shrink-0 ${
                        isChoiceCheckbox ? "rounded" : "rounded-full"
                      } border-2 border-slate-500 bg-slate-50 dark:bg-[#0C0F14]/70`}
                    />
                    <span className="whitespace-pre-line">{opt}</span>
                  </div>
                ))}
                {choiceHasOther && (
                  <div className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#131820]/60 border border-dashed border-[#DCE2EC] dark:border-white/10 text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2.5">
                    <span
                      className={`inline-block w-4 h-4 shrink-0 ${
                        isChoiceCheckbox ? "rounded" : "rounded-full"
                      } border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0C0F14]/70`}
                    />
                    <span className="italic">Altro: …</span>
                  </div>
                )}
              </div>
            )
          ) : hasGrid ? (
            <div className="overflow-x-auto rounded-xl border border-[#DCE2EC] dark:border-white/10 bg-white/90 dark:bg-[#131820]/60">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#DCE2EC] dark:border-white/10 bg-slate-50 dark:bg-[#0C0F14]/60">
                    <th className="py-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 min-w-[160px]">
                      Voce
                    </th>
                    {gridCols.map((col, cIdx) => (
                      <th key={cIdx} className="py-2 px-2 text-center text-[11px] font-semibold text-slate-800 dark:text-slate-200 min-w-[78px]">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {gridRows.map((rowLabel, rIdx) => (
                    <tr
                      key={rIdx}
                      className={`border-b border-slate-200/80 dark:border-white/5 last:border-b-0 ${
                        rIdx % 2 === 0 ? "bg-white/[0.015]" : "bg-transparent"
                      }`}
                    >
                      <td className="py-2 px-3 text-xs text-slate-800 dark:text-slate-200 leading-snug">{rowLabel}</td>
                      {gridCols.map((_, cIdx) => (
                        <td key={cIdx} className="py-2 px-2 text-center align-middle">
                          <span
                            className={`inline-block w-4 h-4 ${
                              isGridCheckbox ? "rounded" : "rounded-full"
                            } border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0C0F14]/70`}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : hasScale ? (
            <div className="p-3 rounded-xl bg-white dark:bg-[#131820]/70 border border-[#DCE2EC] dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
              {q.scale?.lowLabel && <span className="text-[11px] text-slate-600 dark:text-slate-400">{q.scale.lowLabel}</span>}
              <div className="flex items-center gap-2 mx-auto flex-wrap">
                {Array.from({ length: scaleHigh - scaleLow + 1 }, (_, i) => scaleLow + i).map((val) => (
                  <span
                    key={val}
                    className="w-8 h-8 rounded-full border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0C0F14]/70 text-xs font-mono font-bold text-slate-700 dark:text-slate-300 inline-flex items-center justify-center"
                  >
                    {val}
                  </span>
                ))}
              </div>
              {q.scale?.highLabel && <span className="text-[11px] text-slate-600 dark:text-slate-400">{q.scale.highLabel}</span>}
            </div>
          ) : nativeInputType ? (
            <div className="max-w-xs h-9 rounded-xl bg-white dark:bg-[#131820]/70 border border-[#DCE2EC] dark:border-white/10 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400 font-mono flex items-center">
              {nativeInputType === "date"
                ? "gg / mm / aaaa"
                : nativeInputType === "time"
                ? "hh : mm"
                : "gg / mm / aaaa  hh : mm"}
            </div>
          ) : (
            <>
              <div className={`print:hidden ${q?.shortAnswer ? "h-9" : "h-14"} rounded-xl bg-white dark:bg-[#131820]/70 border border-dashed border-[#DCE2EC] dark:border-white/10 px-3 py-2 text-[11px] text-slate-500 italic`}>
                {q?.shortAnswer ? "Risposta breve..." : "Area di risposta scritta..."}
              </div>
              <div className="hidden print:block space-y-5 pt-2 pb-1" aria-hidden="true">
                {Array.from({ length: q?.shortAnswer ? 2 : 5 }).map((_, lineIdx) => (
                  <div key={lineIdx} className="border-b border-slate-400 h-2" />
                ))}
              </div>
            </>
          )}
          {effectiveShowTeacherKey && typeof q?.criteria === "string" && q.criteria.trim() && (
            <div className="print:hidden p-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-200 whitespace-pre-line">
              <span className="font-bold text-amber-700 dark:text-amber-300">Criteri di valutazione docente: </span>
              {q.criteria}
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
            {maskFibSentence(f?.sentence, effectiveShowTeacherKey, expected)}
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
        {effectiveShowTeacherKey && expected && (
          <p className="print:hidden text-[11px] text-blue-700 dark:text-blue-300 font-semibold">
            Soluzione attesa: <span className="font-mono bg-blue-500/15 px-1.5 py-0.5 rounded">{expected}</span>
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
    const targetSections: any[] = Array.isArray(targetData?.sections) ? targetData.sections : [];
    const targetRootMc: any[] = Array.isArray(targetData?.multipleChoice) ? targetData.multipleChoice : [];
    const targetRootOe: any[] = Array.isArray(targetData?.openEnded) ? targetData.openEnded : [];
    const targetRootRq: any[] = Array.isArray(targetData?.reflectionQuestions)
      ? targetData.reflectionQuestions
      : [];
    const targetRootFib: any[] = Array.isArray(targetData?.fillInTheBlank) ? targetData.fillInTheBlank : [];

    return (
      <div className="space-y-5">
        {/* Official Blank Student Sheet Header (Print Only) */}
        <div className="hidden print:block pb-4 mb-4 border-b-2 border-slate-900 text-slate-900 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-widest text-slate-600">
                Verifica Scritta · {targetSummary.examType}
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
          <div className="grid grid-cols-12 gap-4 pt-2 text-xs font-medium text-slate-800">
            <div className="col-span-6 border-b border-slate-600 pb-1">Cognome e Nome:</div>
            <div className="col-span-3 border-b border-slate-600 pb-1">Classe:</div>
            <div className="col-span-3 border-b border-slate-600 pb-1">Data:</div>
          </div>
        </div>

        {typeof targetData?.description === "string" && targetData.description.trim() && (
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0C0F14]/60 border border-[#DCE2EC] dark:border-white/10 text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line print:bg-white print:border-slate-300 print:text-slate-900">
            {targetData.description}
          </div>
        )}

        {targetData?.preserveOrder === true && (targetRootMc.length > 0 || targetRootOe.length > 0) ? (
          <div className="space-y-2.5">
            {[
              ...targetRootMc.map((item, idx) => ({
                type: "mc" as const,
                item,
                order: Number.isFinite(Number(item?.order)) ? Number(item.order) : idx,
                tie: idx,
              })),
              ...targetRootOe.map((item, idx) => ({
                type: "oe" as const,
                item,
                order: Number.isFinite(Number(item?.order)) ? Number(item.order) : targetRootMc.length + idx,
                tie: targetRootMc.length + idx,
              })),
            ]
              .sort((a, b) => a.order - b.order || a.tie - b.tie)
              .map((entry, idx) =>
                entry.type === "mc"
                  ? renderMcCard(entry.item, idx, "D", targetImagesMap, scopeTag)
                  : renderOpenCard(entry.item, idx, "D", targetImagesMap, scopeTag)
              )}
          </div>
        ) : (
          <>
            {targetRootMc.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-1.5 print:text-slate-900">
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>Scelta multipla ({targetRootMc.length})</span>
                </p>
                <div className="space-y-2.5">
                  {targetRootMc.map((q, idx) => renderMcCard(q, idx, "D", targetImagesMap, scopeTag))}
                </div>
              </div>
            )}

            {targetRootFib.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 print:text-slate-900">
                  Completamento Testo ({targetRootFib.length})
                </p>
                <div className="space-y-2">
                  {targetRootFib.map((f, idx) => renderFibCard(f, idx, targetImagesMap, scopeTag))}
                </div>
              </div>
            )}

            {targetRootOe.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4338CA] dark:text-[#A5B4FC] flex items-center gap-1.5 print:text-slate-900">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Domande Aperte ({targetRootOe.length})</span>
                </p>
                <div className="space-y-2.5">
                  {targetRootOe.map((q, idx) => renderOpenCard(q, idx, "Aperta", targetImagesMap, scopeTag))}
                </div>
              </div>
            )}
          </>
        )}

        {targetRootRq.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 print:text-slate-900">
              Riflessioni Critiche ({targetRootRq.length})
            </p>
            <div className="space-y-2.5">
              {targetRootRq.map((q, idx) => renderOpenCard(q, idx, "Riflessione", targetImagesMap, scopeTag))}
            </div>
          </div>
        )}

        {targetSections.map((sec, sIdx) => {
          const secMc: any[] = Array.isArray(sec?.multipleChoice) ? sec.multipleChoice : [];
          const secFib: any[] = Array.isArray(sec?.fillInTheBlank) ? sec.fillInTheBlank : [];
          const secOe: any[] = Array.isArray(sec?.openEnded) ? sec.openEnded : [];
          const secRq: any[] = Array.isArray(sec?.reflectionQuestions) ? sec.reflectionQuestions : [];
          const secGlossary: any[] = Array.isArray(sec?.glossary) ? sec.glossary : [];
          const secChecklist: string[] = Array.isArray(sec?.checklist) ? sec.checklist : [];
          const useOrderedSec = targetData?.preserveOrder === true && (secMc.length > 0 || secOe.length > 0);
          const orderedSecItems = useOrderedSec
            ? [
                ...secMc.map((item, idx) => ({
                  type: "mc" as const,
                  item,
                  order: Number.isFinite(Number(item?.order)) ? Number(item.order) : idx,
                  tie: idx,
                })),
                ...secOe.map((item, idx) => ({
                  type: "oe" as const,
                  item,
                  order: Number.isFinite(Number(item?.order)) ? Number(item.order) : secMc.length + idx,
                  tie: secMc.length + idx,
                })),
              ].sort((a, b) => a.order - b.order || a.tie - b.tie)
            : [];

          return (
            <div
              key={`${scopeTag}_sec_${sIdx}`}
              className="p-4 rounded-2xl bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-[#DCE2EC] dark:border-white/10 space-y-3.5 print:bg-white print:border-slate-300"
            >
              <div className="border-b border-[#DCE2EC] dark:border-white/10 pb-2 print:border-slate-300">
                <span className="text-[10px] font-mono uppercase tracking-wider text-blue-700 dark:text-blue-400 print:text-slate-700">
                  Sezione {sIdx + 1} di {targetSections.length}
                </span>
                <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white whitespace-pre-line">
                  {sec?.title || `Modulo ${sIdx + 1}`}
                </h4>
                {typeof sec?.description === "string" && sec.description.trim() && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line mt-1.5 print:text-slate-800">
                    {sec.description}
                  </p>
                )}
              </div>

              {typeof sec?.sintesi === "string" && sec.sintesi.trim() && (
                <div className="p-3 rounded-xl bg-white dark:bg-[#131820]/70 border border-slate-200/80 dark:border-white/5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed flex items-start justify-between gap-2.5 print:border-slate-300 print:text-slate-900">
                  <div className="flex gap-2 min-w-0">
                    <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5 print:hidden" />
                    <p className="whitespace-pre-line">{sec.sintesi}</p>
                  </div>
                  {renderSpeakButton(
                    `preview_sintesi_${scopeTag}_${sIdx}`,
                    `${sec?.title ? `${sec.title}. ` : ""}${sec.sintesi}`
                  )}
                </div>
              )}

              {secFib.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 print:text-slate-800">
                    Completamento ({secFib.length})
                  </p>
                  {secFib.map((f, fIdx) => renderFibCard(f, fIdx, targetImagesMap, scopeTag, `s${sIdx}`))}
                </div>
              )}

              {useOrderedSec ? (
                <div className="space-y-2.5">
                  {orderedSecItems.map((entry, idx) =>
                    entry.type === "mc"
                      ? renderMcCard(entry.item, idx, `S${sIdx + 1}.`, targetImagesMap, scopeTag)
                      : renderOpenCard(entry.item, idx, `S${sIdx + 1}.`, targetImagesMap, scopeTag, `s${sIdx}`)
                  )}
                </div>
              ) : (
                <>
                  {secMc.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 print:text-slate-800">
                        Scelta Multipla ({secMc.length})
                      </p>
                      {secMc.map((q, mIdx) => renderMcCard(q, mIdx, `S${sIdx + 1}.`, targetImagesMap, scopeTag))}
                    </div>
                  )}

                  {secOe.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 print:text-slate-800">
                        Domande Aperte ({secOe.length})
                      </p>
                      {secOe.map((q, oIdx) => renderOpenCard(q, oIdx, "Aperta", targetImagesMap, scopeTag, `s${sIdx}`))}
                    </div>
                  )}
                </>
              )}

              {secRq.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 print:text-slate-800">
                    Riflessioni Critiche ({secRq.length})
                  </p>
                  {secRq.map((q, rIdx) => renderOpenCard(q, rIdx, "Riflessione", targetImagesMap, scopeTag, `s${sIdx}`))}
                </div>
              )}

              {secGlossary.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#0C0F14] border border-[#818CF8]/25 space-y-1.5 print:bg-white print:border-slate-300">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#4338CA] dark:text-[#A5B4FC] print:text-slate-900">
                    Glossario ({secGlossary.length} termini)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                    {secGlossary.map((g, gIdx) => (
                      <div key={gIdx} className="text-slate-700 dark:text-slate-300 print:text-slate-900">
                        <b className="text-slate-900 dark:text-white">{g?.term}:</b> {g?.definition}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {secChecklist.length > 0 && (
                <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-500/20 space-y-1 print:bg-white print:border-slate-300">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1 print:text-slate-900">
                    <CheckSquare className="w-3 h-3" />
                    Checklist di autovalutazione
                  </p>
                  <ul className="list-disc pl-4 text-[11px] text-slate-700 dark:text-slate-300 space-y-0.5 print:text-slate-900">
                    {secChecklist.map((c, cIdx) => (
                      <li key={cIdx}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}

        {collectExamMultipleChoice(targetData).length === 0 &&
          collectQuizOpenEnded(targetData).length === 0 &&
          targetSections.length === 0 &&
          targetRootFib.length === 0 &&
          targetRootRq.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-600 dark:text-slate-400 italic">
              Nessun quesito rilevato nella struttura JSON caricata.
            </div>
          )}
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
      <div className="printable-report-shell bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] w-full max-w-4xl rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col max-h-[92vh] animate-fadeIn">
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
              <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-[#0C0F14]/80 border border-[#DCE2EC] dark:border-white/10 p-0.5 mr-1">
                <button
                  type="button"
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
              <div className="flex items-center rounded-xl bg-slate-50/95 dark:bg-[#0C0F14]/80 border border-[#DCE2EC] dark:border-white/10 p-0.5">
                {TTS_VOICE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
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
          </div>
        </div>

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
            Simulazione in sola lettura: le risposte non vengono salvate. La stampa A4 esclude sempre le soluzioni docente.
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
