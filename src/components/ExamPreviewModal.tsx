import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
}) => {
  const [showTeacherKey, setShowTeacherKey] = useState(false);
  const [simulateBes, setSimulateBes] = useState(false);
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
      return;
    }
    setTestReadAloud(defaultReadAloudEnabled);
  }, [isOpen, defaultReadAloudEnabled, stopPreviewSpeech, clearPreviewAudioCache]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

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

  const displayData = useMemo(() => {
    if (!examData || typeof examData !== "object") return null;
    if (!simulateBes) return examData;
    const { sanitizedExam, answerKey } = stripExamAnswers(examData, { reduceDistractors: true });
    return restoreExamAnswers(sanitizedExam, answerKey);
  }, [examData, simulateBes]);

  if (!isOpen || !displayData) return null;

  const imagesMap: Record<string, string> =
    displayData.images && typeof displayData.images === "object" ? displayData.images : {};
  const effectiveTitle = (titleOverride && titleOverride.trim()) || summary.title;
  const sections: any[] = Array.isArray(displayData.sections) ? displayData.sections : [];
  const rootMc: any[] = Array.isArray(displayData.multipleChoice) ? displayData.multipleChoice : [];
  const rootOe: any[] = Array.isArray(displayData.openEnded) ? displayData.openEnded : [];
  const rootRq: any[] = Array.isArray(displayData.reflectionQuestions)
    ? displayData.reflectionQuestions
    : [];
  const rootFib: any[] = Array.isArray(displayData.fillInTheBlank) ? displayData.fillInTheBlank : [];

  const renderSpeakButton = (itemId: string, textToRead: string) => {
    if (!testReadAloud || !textToRead.trim()) return null;
    const isPlaying = speakingId === itemId;
    const isLoading = loadingTtsId === itemId;
    return (
      <button
        type="button"
        onClick={() => speakPreviewItem(itemId, textToRead)}
        className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
          isPlaying
            ? "bg-teal-500/25 text-teal-800 dark:text-teal-200 border-teal-400/60"
            : isLoading
            ? "bg-[#D4A55A]/20 text-[#8A5D16] dark:text-[#E6C282] border-[#D4A55A]/50"
            : "bg-white/95 dark:bg-[#101622]/90 text-slate-700 dark:text-slate-300 border-[#E2DFD6] dark:border-white/10 hover:border-teal-400/40 hover:text-teal-800 dark:hover:text-teal-200"
        }`}
        title={isPlaying ? "Ferma lettura audio" : "Ascolta la resa vocale HD di questo testo"}
      >
        {isLoading ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : isPlaying ? (
          <Square className="w-2.5 h-2.5 fill-current" />
        ) : (
          <Volume2 className="w-3 h-3 text-teal-700 dark:text-teal-400" />
        )}
        <span>{isLoading ? "Carico..." : isPlaying ? "Stop" : "Ascolta"}</span>
      </button>
    );
  };

  const renderImageBlock = (itemId: unknown) => {
    const rawSrc =
      itemId !== undefined && itemId !== null && String(itemId) !== ""
        ? imagesMap[String(itemId)]
        : undefined;
    const src = normalizeQuestionImage(rawSrc);
    if (!src) return null;
    return (
      <div className="mt-2 mb-2">
        <img
          src={src}
          alt="Figura quesito"
          className="max-h-48 rounded-xl border border-[#E2DFD6] dark:border-white/10 object-contain bg-slate-50 dark:bg-[#090D14]/60 p-1"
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

  const renderMcCard = (q: any, idx: number, prefixLabel: string) => {
    const opts: string[] = Array.isArray(q?.options) ? q.options : [];
    const speakId = `preview_mc_${prefixLabel}_${q?.id ?? idx}`;
    const mcSpeechText = `${q?.question || ""}. ${q?.description ? `${q.description}. ` : ""}${opts
      .map((opt, i) => `Opzione ${i < 26 ? String.fromCharCode(65 + i) : i + 1}: ${opt}`)
      .join(". ")}`;
    return (
      <div key={q?.id ?? `${prefixLabel}_${idx}`}>
        {renderIntroBlocks(q)}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#090D14]/60 border border-[#E2DFD6] dark:border-white/10 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug whitespace-pre-line">
                <span className="text-teal-700 dark:text-teal-400 font-mono mr-1.5">{prefixLabel}{idx + 1}.</span>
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
                <span className="px-1.5 py-0.5 rounded bg-[#D4A55A]/15 text-[#8A5D16] dark:text-[#E6C282] border border-[#D4A55A]/30 text-[10px] font-mono shrink-0">
                  Peso ×{q.weight}
                </span>
              )}
            </div>
          </div>
          {renderImageBlock(q?.id)}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {opts.map((opt, oIdx) => {
              const evalRes = showTeacherKey ? evaluateMcSelection(q, oIdx) : null;
              const isCorrect = Boolean(evalRes?.hasCorrectKey && evalRes.isCorrect);
              return (
                <div
                  key={oIdx}
                  className={`px-3 py-2 rounded-xl border text-xs flex items-center gap-2 ${
                    isCorrect
                      ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-800 dark:text-emerald-200 font-semibold"
                      : "bg-white/95 dark:bg-[#101622]/80 border-slate-200/80 dark:border-white/5 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  <span className="font-mono text-[10px] text-slate-600 dark:text-slate-400 shrink-0">
                    {oIdx < 26 ? String.fromCharCode(65 + oIdx) : String(oIdx + 1)}.
                  </span>
                  <span className="flex-1 whitespace-pre-line">{opt}</span>
                  {isCorrect && <CheckCircle className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />}
                </div>
              );
            })}
          </div>
          {showTeacherKey && typeof q?.explanation === "string" && q.explanation.trim() && (
            <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-900 dark:text-emerald-100 whitespace-pre-line">
              <span className="font-bold text-emerald-700 dark:text-emerald-300">Spiegazione: </span>
              {q.explanation}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderOpenCard = (q: any, idx: number, badge: string, scopePrefix = "root") => {
    const speakId = `preview_open_${scopePrefix}_${badge}_${q?.id ?? idx}`;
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
      <div key={q?.id ?? `${badge}_${idx}`}>
        {renderIntroBlocks(q)}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#090D14]/60 border border-[#E2DFD6] dark:border-white/10 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug whitespace-pre-line">
                <span className="text-[#9A6B20] dark:text-[#D4A55A] font-mono mr-1.5">{badge} {idx + 1}.</span>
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
                <span className="px-1.5 py-0.5 rounded bg-[#D4A55A]/15 text-[#8A5D16] dark:text-[#E6C282] border border-[#D4A55A]/30 text-[10px] font-mono shrink-0">
                  Peso ×{q.weight}
                </span>
              )}
            </div>
          </div>
          {renderImageBlock(q?.id)}
          {hasChoice ? (
            isChoiceDropdown ? (
              <div className="space-y-1.5">
                <div className="max-w-xs px-3 py-2 rounded-xl bg-white/95 dark:bg-[#101622]/80 border border-slate-300 dark:border-white/15 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between">
                  <span>Seleziona un&apos;opzione…</span>
                  <span className="text-[10px]">▾</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {choiceOptions.map((opt, oIdx) => (
                    <span
                      key={oIdx}
                      className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#101622]/70 border border-[#E2DFD6] dark:border-white/10 text-[11px] text-slate-700 dark:text-slate-300"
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
                    className="px-3 py-2 rounded-xl bg-white/95 dark:bg-[#101622]/80 border border-slate-200/80 dark:border-white/5 text-xs text-slate-800 dark:text-slate-200 flex items-center gap-2.5"
                  >
                    <span
                      className={`inline-block w-4 h-4 shrink-0 ${
                        isChoiceCheckbox ? "rounded" : "rounded-full"
                      } border-2 border-slate-500 bg-slate-50 dark:bg-[#090D14]/70`}
                    />
                    <span className="whitespace-pre-line">{opt}</span>
                  </div>
                ))}
                {choiceHasOther && (
                  <div className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#101622]/60 border border-dashed border-[#E2DFD6] dark:border-white/10 text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2.5">
                    <span
                      className={`inline-block w-4 h-4 shrink-0 ${
                        isChoiceCheckbox ? "rounded" : "rounded-full"
                      } border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#090D14]/70`}
                    />
                    <span className="italic">Altro: …</span>
                  </div>
                )}
              </div>
            )
          ) : hasGrid ? (
            <div className="overflow-x-auto rounded-xl border border-[#E2DFD6] dark:border-white/10 bg-white/90 dark:bg-[#101622]/60">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2DFD6] dark:border-white/10 bg-slate-50 dark:bg-[#090D14]/60">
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
                            } border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#090D14]/70`}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : hasScale ? (
            <div className="p-3 rounded-xl bg-white dark:bg-[#101622]/70 border border-[#E2DFD6] dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
              {q.scale?.lowLabel && <span className="text-[11px] text-slate-600 dark:text-slate-400">{q.scale.lowLabel}</span>}
              <div className="flex items-center gap-2 mx-auto flex-wrap">
                {Array.from({ length: scaleHigh - scaleLow + 1 }, (_, i) => scaleLow + i).map((val) => (
                  <span
                    key={val}
                    className="w-8 h-8 rounded-full border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#090D14]/70 text-xs font-mono font-bold text-slate-700 dark:text-slate-300 inline-flex items-center justify-center"
                  >
                    {val}
                  </span>
                ))}
              </div>
              {q.scale?.highLabel && <span className="text-[11px] text-slate-600 dark:text-slate-400">{q.scale.highLabel}</span>}
            </div>
          ) : nativeInputType ? (
            <div className="max-w-xs h-9 rounded-xl bg-white dark:bg-[#101622]/70 border border-[#E2DFD6] dark:border-white/10 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400 font-mono flex items-center">
              {nativeInputType === "date"
                ? "gg / mm / aaaa"
                : nativeInputType === "time"
                ? "hh : mm"
                : "gg / mm / aaaa  hh : mm"}
            </div>
          ) : (
            <div className={`${q?.shortAnswer ? "h-9" : "h-14"} rounded-xl bg-white dark:bg-[#101622]/70 border border-dashed border-[#E2DFD6] dark:border-white/10 px-3 py-2 text-[11px] text-slate-500 italic`}>
              {q?.shortAnswer ? "Risposta breve..." : "Area di risposta scritta..."}
            </div>
          )}
          {showTeacherKey && typeof q?.criteria === "string" && q.criteria.trim() && (
            <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-200 whitespace-pre-line">
              <span className="font-bold text-amber-700 dark:text-amber-300">Criteri di valutazione docente: </span>
              {q.criteria}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderFibCard = (f: any, idx: number, scopePrefix = "root") => {
    const expected = extractFibExpected(f);
    const speakId = `preview_fib_${scopePrefix}_${f?.id ?? idx}`;
    const maskedForAudio = maskFibSentence(f?.sentence, false, expected);
    return (
      <div
        key={f?.id ?? `fib_${idx}`}
        className="p-3 rounded-xl bg-slate-50 dark:bg-[#090D14]/60 border border-[#E2DFD6] dark:border-white/10 space-y-1.5"
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
            <span className="text-teal-700 dark:text-teal-400 font-mono font-bold mr-1.5">F{idx + 1}.</span>
            {maskFibSentence(f?.sentence, showTeacherKey, expected)}
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            {renderSpeakButton(speakId, maskedForAudio)}
            {f?.weight && Number(f.weight) !== 1 && (
              <span className="px-1.5 py-0.5 rounded bg-[#D4A55A]/15 text-[#8A5D16] dark:text-[#E6C282] border border-[#D4A55A]/30 text-[10px] font-mono shrink-0">
                Peso ×{f.weight}
              </span>
            )}
          </div>
        </div>
        {renderImageBlock(f?.id)}
        {showTeacherKey && expected && (
          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
            Soluzione attesa: <span className="font-mono bg-emerald-500/15 px-1.5 py-0.5 rounded">{expected}</span>
          </p>
        )}
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Anteprima verifica"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 bg-slate-900/50 dark:bg-[#06090F]/85 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5"
    >
      <div className="bg-white dark:bg-[#101622] border border-[#E2DFD6] dark:border-white/[0.1] w-full max-w-4xl rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col max-h-[92vh] animate-fadeIn">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-100 dark:bg-[#090D14] px-5 py-4 border-b border-[#E2DFD6] dark:border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-400 rounded-xl shrink-0">
              <Eye className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold ${
                    summary.examType === "Quiz"
                      ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
                      : "bg-[#D4A55A]/12 text-[#9A6B20] dark:text-[#D4A55A] border border-[#D4A55A]/30"
                  }`}
                >
                  {summary.examType}
                </span>
                <span className="text-[11px] text-slate-600 dark:text-[#8E9AAE] flex items-center gap-1 tabular-nums">
                  <Clock className="w-3 h-3 text-[#9A6B20] dark:text-[#D4A55A]" />
                  Durata stimata ~{summary.estimatedMinutes} min
                </span>
                {simulateBes && (
                  <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-800 dark:text-sky-200 border border-sky-400/35 text-[10px] font-bold">
                    Vista BES attiva (4→3 opzioni)
                  </span>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-[#F3F5F8] truncate mt-0.5 tracking-tight">
                Anteprima Studente: {effectiveTitle}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 dark:bg-[#161E2E] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] border border-[#E2DFD6] dark:border-white/[0.08] text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] transition-colors cursor-pointer"
            title="Chiudi anteprima"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Metrics & Controls Toolbar */}
        <div className="px-5 py-3 bg-white/95 dark:bg-[#101622]/90 border-b border-slate-200/80 dark:border-white/5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {summary.sectionsCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#161E2E] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/5 flex items-center gap-1">
                <Layers className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                {summary.sectionsCount} sezioni
              </span>
            )}
            {summary.mcCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#161E2E] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/5">
                {summary.mcCount} crocette
              </span>
            )}
            {summary.fibCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#161E2E] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/5">
                {summary.fibCount} completamenti
              </span>
            )}
            {summary.openEndedCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#161E2E] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/5">
                {summary.openEndedCount} aperte
              </span>
            )}
            {summary.reflectionCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#161E2E] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/5">
                {summary.reflectionCount} riflessioni
              </span>
            )}
            {keyAudit.valid ? (
              <span
                className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1 font-semibold"
                title="Tutte le chiavi di correzione risultano valide prima del lancio"
              >
                <CheckCircle className="w-3 h-3" />
                Chiavi OK
              </span>
            ) : (
              <span
                className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35 flex items-center gap-1 font-semibold"
                title={keyAudit.errors.join(" • ")}
              >
                <AlertTriangle className="w-3 h-3" />
                {keyAudit.errors.length} {keyAudit.errors.length === 1 ? "anomalia chiavi" : "anomalie chiavi"}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTestReadAloud((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                testReadAloud
                  ? "bg-teal-500/20 text-teal-800 dark:text-teal-200 border-teal-400/50"
                  : "bg-slate-50 dark:bg-[#090D14]/70 text-slate-700 dark:text-slate-300 border-[#E2DFD6] dark:border-white/10 hover:border-teal-400/40"
              }`}
              title="Mostra i pulsanti Ascolta su ogni domanda per verificare la pronuncia e le pause prima del lancio"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Testa Voce HD</span>
            </button>

            {testReadAloud && (
              <div className="flex items-center rounded-xl bg-slate-50/95 dark:bg-[#090D14]/80 border border-[#E2DFD6] dark:border-white/10 p-0.5">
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
                        ? "bg-teal-500/25 text-teal-800 dark:text-teal-200"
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
                  : "bg-slate-50 dark:bg-[#090D14]/70 text-slate-700 dark:text-slate-300 border-[#E2DFD6] dark:border-white/10 hover:border-sky-400/40"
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
                  ? "bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-400/50"
                  : "bg-slate-50 dark:bg-[#090D14]/70 text-slate-700 dark:text-slate-300 border-[#E2DFD6] dark:border-white/10 hover:border-emerald-400/40"
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Mostra soluzioni docente</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {!keyAudit.valid && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Controllo pre-lancio: rilevate {keyAudit.errors.length} anomalie nelle chiavi di correzione</span>
              </div>
              <ul className="list-disc pl-5 text-[11px] space-y-0.5 text-amber-900 dark:text-amber-100/90">
                {keyAudit.errors.slice(0, 6).map((errMsg, errIdx) => (
                  <li key={errIdx}>{errMsg}</li>
                ))}
                {keyAudit.errors.length > 6 && (
                  <li className="italic text-amber-700 dark:text-amber-300/90">
                    ...e altre {keyAudit.errors.length - 6} segnalazioni da correggere nell'editor prima del lancio.
                  </li>
                )}
              </ul>
            </div>
          )}
          {typeof displayData?.description === "string" && displayData.description.trim() && (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#090D14]/60 border border-[#E2DFD6] dark:border-white/10 text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {displayData.description}
            </div>
          )}

          {displayData?.preserveOrder === true && (rootMc.length > 0 || rootOe.length > 0) ? (
            <div className="space-y-2.5">
              {[
                ...rootMc.map((item, idx) => ({
                  type: "mc" as const,
                  item,
                  order: Number.isFinite(Number(item?.order)) ? Number(item.order) : idx,
                  tie: idx,
                })),
                ...rootOe.map((item, idx) => ({
                  type: "oe" as const,
                  item,
                  order: Number.isFinite(Number(item?.order)) ? Number(item.order) : rootMc.length + idx,
                  tie: rootMc.length + idx,
                })),
              ]
                .sort((a, b) => a.order - b.order || a.tie - b.tie)
                .map((entry, idx) =>
                  entry.type === "mc"
                    ? renderMcCard(entry.item, idx, "D")
                    : renderOpenCard(entry.item, idx, "D")
                )}
            </div>
          ) : (
            <>
              {rootMc.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>Scelta multipla ({rootMc.length})</span>
                  </p>
                  <div className="space-y-2.5">
                    {rootMc.map((q, idx) => renderMcCard(q, idx, "D"))}
                  </div>
                </div>
              )}

              {rootFib.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                    Completamento Testo ({rootFib.length})
                  </p>
                  <div className="space-y-2">{rootFib.map((f, idx) => renderFibCard(f, idx))}</div>
                </div>
              )}

              {rootOe.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A5D16] dark:text-[#E6C282] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Domande Aperte ({rootOe.length})</span>
                  </p>
                  <div className="space-y-2.5">
                    {rootOe.map((q, idx) => renderOpenCard(q, idx, "Aperta"))}
                  </div>
                </div>
              )}
            </>
          )}

          {rootRq.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Riflessioni Critiche ({rootRq.length})
              </p>
              <div className="space-y-2.5">
                {rootRq.map((q, idx) => renderOpenCard(q, idx, "Riflessione"))}
              </div>
            </div>
          )}

          {sections.map((sec, sIdx) => {
            const secMc: any[] = Array.isArray(sec?.multipleChoice) ? sec.multipleChoice : [];
            const secFib: any[] = Array.isArray(sec?.fillInTheBlank) ? sec.fillInTheBlank : [];
            const secOe: any[] = Array.isArray(sec?.openEnded) ? sec.openEnded : [];
            const secRq: any[] = Array.isArray(sec?.reflectionQuestions) ? sec.reflectionQuestions : [];
            const secGlossary: any[] = Array.isArray(sec?.glossary) ? sec.glossary : [];
            const secChecklist: string[] = Array.isArray(sec?.checklist) ? sec.checklist : [];
            const useOrderedSec = displayData?.preserveOrder === true && (secMc.length > 0 || secOe.length > 0);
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
                key={sIdx}
                className="p-4 rounded-2xl bg-slate-50/80 dark:bg-[#090D14]/40 border border-[#E2DFD6] dark:border-white/10 space-y-3.5"
              >
                <div className="border-b border-[#E2DFD6] dark:border-white/10 pb-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Sezione {sIdx + 1} di {sections.length}
                  </span>
                  <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white whitespace-pre-line">
                    {sec?.title || `Modulo ${sIdx + 1}`}
                  </h4>
                  {typeof sec?.description === "string" && sec.description.trim() && (
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line mt-1.5">
                      {sec.description}
                    </p>
                  )}
                </div>

                {typeof sec?.sintesi === "string" && sec.sintesi.trim() && (
                  <div className="p-3 rounded-xl bg-white dark:bg-[#101622]/70 border border-slate-200/80 dark:border-white/5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed flex items-start justify-between gap-2.5">
                    <div className="flex gap-2 min-w-0">
                      <BookOpen className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                      <p className="whitespace-pre-line">{sec.sintesi}</p>
                    </div>
                    {renderSpeakButton(`preview_sintesi_${sIdx}`, `${sec?.title ? `${sec.title}. ` : ""}${sec.sintesi}`)}
                  </div>
                )}

                {secFib.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      Completamento ({secFib.length})
                    </p>
                    {secFib.map((f, fIdx) => renderFibCard(f, fIdx, `s${sIdx}`))}
                  </div>
                )}

                {useOrderedSec ? (
                  <div className="space-y-2.5">
                    {orderedSecItems.map((entry, idx) =>
                      entry.type === "mc"
                        ? renderMcCard(entry.item, idx, `S${sIdx + 1}.`)
                        : renderOpenCard(entry.item, idx, `S${sIdx + 1}.`, `s${sIdx}`)
                    )}
                  </div>
                ) : (
                  <>
                    {secMc.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                          Scelta Multipla ({secMc.length})
                        </p>
                        {secMc.map((q, mIdx) => renderMcCard(q, mIdx, `S${sIdx + 1}.`))}
                      </div>
                    )}

                    {secOe.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                          Domande Aperte ({secOe.length})
                        </p>
                        {secOe.map((q, oIdx) => renderOpenCard(q, oIdx, "Aperta", `s${sIdx}`))}
                      </div>
                    )}
                  </>
                )}

                {secRq.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      Riflessioni Critiche ({secRq.length})
                    </p>
                    {secRq.map((q, rIdx) => renderOpenCard(q, rIdx, "Riflessione", `s${sIdx}`))}
                  </div>
                )}

                {secGlossary.length > 0 && (
                  <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#090D14] border border-[#D4A55A]/25 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#8A5D16] dark:text-[#E6C282]">
                      Glossario ({secGlossary.length} termini)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                      {secGlossary.map((g, gIdx) => (
                        <div key={gIdx} className="text-slate-700 dark:text-slate-300">
                          <b className="text-slate-900 dark:text-white">{g?.term}:</b> {g?.definition}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {secChecklist.length > 0 && (
                  <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-500/20 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                      <CheckSquare className="w-3 h-3" />
                      Checklist di autovalutazione
                    </p>
                    <ul className="list-disc pl-4 text-[11px] text-slate-700 dark:text-slate-300 space-y-0.5">
                      {secChecklist.map((c, cIdx) => (
                        <li key={cIdx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}

          {collectExamMultipleChoice(displayData).length === 0 &&
            collectQuizOpenEnded(displayData).length === 0 &&
            sections.length === 0 &&
            rootFib.length === 0 &&
            rootRq.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-600 dark:text-slate-400 italic">
                Nessun quesito rilevato nella struttura JSON caricata.
              </div>
            )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-100 dark:bg-[#090D14] border-t border-[#E2DFD6] dark:border-white/[0.08] flex items-center justify-between gap-3">
          <p className="text-[11px] text-slate-600 dark:text-[#8E9AAE]">
            Simulazione in sola lettura: le risposte inserite non vengono salvate.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#04140E] font-bold rounded-xl text-xs cursor-pointer transition-colors"
          >
            Chiudi Anteprima
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExamPreviewModal;
