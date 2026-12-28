import React, { Suspense } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  ChevronRight,
  GraduationCap,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  buildSubjectiveReviewEntries,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  evaluateMcSelection,
  extractFibExpected,
  formatItalianDateTime,
  formatItalianScholasticGrade,
  formatMarkdown,
  formatSelfAssessmentDisplay,
  getFibSentenceParts,
  isEvaluationPending,
  isFibAnswerCorrect,
  isSubmissionPendingGrade,
  isValidNumericScore,
  safeParseJson,
} from "../utils";
import {
  compareClassLabels,
  resolveSubmissionClass,
  UNSPECIFIED_CLASS_LABEL,
} from "../utils/classGrouping";
import {
  recoveryProgressHint,
  recoveryProgressLabel,
  recoveryProgressPercent,
  type RecoveryProgress,
} from "../utils/recoveryProgress";
import type { StudentHistoryInsights } from "../hooks/useStudentHistory";
import { QuestionFigure } from "./QuestionFigure";

export interface StudentHistoryTabProps {
  progressInsightsNode?: React.ReactNode;
  historyList: any[];
  historyLoading: boolean;
  historyError: string | null;
  historyInsights: StudentHistoryInsights;
  selectedPastSub: any | null;
  setSelectedPastSub: React.Dispatch<React.SetStateAction<any | null>>;
  setPrintPastSub: React.Dispatch<React.SetStateAction<any | null>>;
  unlockedPastSubmissions: Record<string, { examData?: any; mainErrors?: string }>;
  pastSessionSolutionsReleased: Record<string, boolean>;
  pastUnlockingId: string | null;
  pastUnlockStatusMsg: string | null;
  onRetryPastUnlock: () => void;
  generatingPlan: boolean;
  recoveryProgress: RecoveryProgress | null;
  onGenerateRecoveryPlan: (subId: string, sub: any) => void;
  historyClassFilter: string;
  setHistoryClassFilter: React.Dispatch<React.SetStateAction<string>>;
  historyTypeFilter: "ALL" | "Quiz" | "Workbook" | "DEFERRED";
  setHistoryTypeFilter: React.Dispatch<React.SetStateAction<"ALL" | "Quiz" | "Workbook" | "DEFERRED">>;
  historySearchQuery: string;
  setHistorySearchQuery: React.Dispatch<React.SetStateAction<string>>;
}

const StudentHistoryTab: React.FC<StudentHistoryTabProps> = ({
  progressInsightsNode,
  historyList,
  historyLoading,
  historyError,
  historyInsights,
  selectedPastSub,
  setSelectedPastSub,
  setPrintPastSub,
  unlockedPastSubmissions,
  pastSessionSolutionsReleased,
  pastUnlockingId,
  pastUnlockStatusMsg,
  onRetryPastUnlock,
  generatingPlan,
  recoveryProgress,
  onGenerateRecoveryPlan,
  historyClassFilter,
  setHistoryClassFilter,
  historyTypeFilter,
  setHistoryTypeFilter,
  historySearchQuery,
  setHistorySearchQuery,
}) => {
  if (selectedPastSub) {
    const parsedEval = safeParseJson(selectedPastSub.Full_Evaluation) || {};
    const parsedAnswers = safeParseJson(selectedPastSub.Risposte_Studente) || {};
    const unlockedPast = unlockedPastSubmissions[selectedPastSub.id];
    const parsedExamData = unlockedPast?.examData || safeParseJson(selectedPastSub.Domande_Esame) || {};

    const pastIsPending = isSubmissionPendingGrade(selectedPastSub, parsedEval);
    const pastGrade = pastIsPending ? "N.V." : selectedPastSub.Voto_Suggerito || "N/A";
    const pastSolutionsMasked =
      Boolean(selectedPastSub.Soluzioni_Differite) && !pastSessionSolutionsReleased[selectedPastSub.id];
    const effectiveMainErrors = pastSolutionsMasked
      ? null
      : unlockedPast?.mainErrors || selectedPastSub.Errori_Principali || parsedEval?.mainErrors;

    return (
      <div className="space-y-6 animate-fadeIn text-left text-slate-900 dark:text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <button
            type="button"
            onClick={() => setSelectedPastSub(null)}
            className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Torna all'elenco esiti
          </button>
          <button
            type="button"
            onClick={() => setPrintPastSub(selectedPastSub)}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Stampa o Salva Scheda PDF</span>
          </button>
        </div>

        <div className="p-4 bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`text-[10px] font-mono uppercase font-bold px-2 py-0.5 rounded-md border ${
                  selectedPastSub.Tipo === "Quiz"
                    ? "bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/25"
                    : "bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border-[#818CF8]/30"
                }`}
              >
                {selectedPastSub.Tipo || "Verifica"}
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-400 font-semibold font-mono">
                PIN: {selectedPastSub.Pin}
              </span>
              {selectedPastSub.Assigned_Fila && (
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-[#818CF8]/15 text-[#4338CA] dark:text-[#C7D2FE] border border-[#818CF8]/30">
                  Fila {selectedPastSub.Assigned_Fila}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5">
              Svolto il: {formatItalianDateTime(selectedPastSub.Timestamp, "full", "N/D")}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">
              {pastIsPending ? "Voto della Prova" : "Voto Consigliato IA"}
            </p>
            <p
              className={`text-2xl font-display font-bold mt-0.5 ${
                pastIsPending ? "text-rose-700 dark:text-rose-400" : "text-blue-700 dark:text-blue-400"
              }`}
            >
              {pastGrade}
            </p>
            {parsedEval?.evaluationMode === "deterministic" && (
              <span className="mt-1 inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30">
                Valutazione di riserva (senza IA) – da revisionare
              </span>
            )}
            {pastIsPending && (
              <span className="mt-1 inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30">
                Valutazione sospesa – in attesa del docente
              </span>
            )}
          </div>
        </div>

        {pastUnlockingId === selectedPastSub.id && (
          <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-800 dark:text-blue-200 text-xs flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>Sblocco soluzioni differite in corso dal registro sicuro...</span>
          </div>
        )}

        {pastSolutionsMasked && pastUnlockingId !== selectedPastSub.id && (
          <div className="p-3.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-1 text-xs text-amber-900 dark:text-amber-100/90">
              <p className="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Soluzioni e spiegazioni attualmente differite dal docente</span>
              </p>
              {pastUnlockStatusMsg && (
                <p className="text-[11px] text-amber-800/90 dark:text-amber-200/80">{pastUnlockStatusMsg}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onRetryPastUnlock}
              className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Verifica Sblocco Ora</span>
            </button>
          </div>
        )}

        {/* AI Personalized Study & Recovery Plan Section */}
        {(Boolean(selectedPastSub.Piano_Recupero) || selectedPastSub.Piano_Recupero_Abilitato === true) && (
          <div className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] p-5 rounded-2xl space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200/90 dark:border-white/[0.07] pb-3">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300">
                <GraduationCap className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <h4 className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8]">
                  Docenza Tutor: Piano di recupero IA
                </h4>
              </div>
              {!selectedPastSub.Piano_Recupero && !isEvaluationPending(parsedEval) && !pastSolutionsMasked && (
                <button
                  type="button"
                  onClick={() => onGenerateRecoveryPlan(selectedPastSub.id, selectedPastSub)}
                  disabled={generatingPlan}
                  className="text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white disabled:bg-slate-200 dark:disabled:bg-[#242D3B] disabled:text-slate-400 dark:disabled:text-[#6F7B91] px-4 py-2 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  {generatingPlan ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>{recoveryProgressLabel(recoveryProgress)}</span>
                    </>
                  ) : (
                    <>
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Genera ora</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {selectedPastSub.Piano_Recupero ? (
              <div className="space-y-3">
                <div
                  className="text-xs text-slate-800 dark:text-[#D7E0EE] leading-relaxed space-y-2.5 bg-white dark:bg-[#131820] p-4 border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl"
                  dangerouslySetInnerHTML={{ __html: formatMarkdown(selectedPastSub.Piano_Recupero) }}
                />
              </div>
            ) : (
              <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed py-1.5">
                {generatingPlan ? (
                  <div className="space-y-1.5">
                    <p className="text-blue-700 dark:text-blue-400 font-mono flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      {recoveryProgressLabel(recoveryProgress)}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {recoveryProgressHint(recoveryProgress)}
                    </p>
                    {recoveryProgress && recoveryProgress.position > 0 && (
                      <div className="h-1 w-full max-w-xs bg-slate-100 dark:bg-[#1B222D] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 transition-all duration-700 ease-out"
                          style={{ width: `${recoveryProgressPercent(recoveryProgress)}%` }}
                        />
                      </div>
                    )}
                  </div>
                ) : pastSolutionsMasked ? (
                  <div className="space-y-1 text-amber-800/90 dark:text-amber-200/80">
                    <p>
                      🔒 Il Piano di Recupero personalizzato sarà generabile dopo la pubblicazione delle soluzioni da
                      parte del docente.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p>Nessun piano di ripasso personalizzato attivo per questo compito.</p>
                    <p className="text-[11px] text-slate-500">
                      Clicca sul pulsante &ldquo;Genera Ora&rdquo; per formulare all'istante schemi, chiarimenti
                      teorici sul lessico e quesiti di ripasso personalizzati dal tutor IA.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Feedback report card judgment */}
        {selectedPastSub.Feedback_Generale && (
          <div className="bg-white dark:bg-[#131820] p-4.5 border border-[#DCE2EC] dark:border-white/[0.08] rounded-2xl space-y-2">
            <p className="text-xs font-bold text-[#4338CA] dark:text-[#818CF8] font-mono uppercase tracking-wider flex items-center gap-1">
              <Award className="w-3.5 h-3.5" />
              Giudizio Didattico Complessivo
            </p>
            <div
              className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed space-y-2"
              dangerouslySetInnerHTML={{ __html: formatMarkdown(selectedPastSub.Feedback_Generale) }}
            />
          </div>
        )}

        {/* Critical Errors recap (masked while deferred solutions locked) */}
        {!pastSolutionsMasked && effectiveMainErrors && (
          <div className="bg-rose-50/80 dark:bg-rose-950/30 border border-rose-500/20 p-4.5 rounded-2xl space-y-2">
            <h4 className="text-xs font-semibold tracking-wider text-rose-700 dark:text-rose-300 uppercase flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400" />
              Errori Principali Rilevati
            </h4>
            <div
              className="text-xs text-rose-900 dark:text-rose-100/90 leading-relaxed"
              dangerouslySetInnerHTML={{ __html: formatMarkdown(effectiveMainErrors) }}
            />
          </div>
        )}

        {/* Correctness Recap */}
        <div className="bg-slate-50/80 dark:bg-[#0C0F14]/40 p-4.5 border border-slate-200/80 dark:border-white/5 rounded-2xl text-[11px] space-y-2">
          <p className="font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest font-mono text-[9px]">
            Dati di Rendimento
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <p className="text-slate-500">Autovalutazione</p>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                {formatSelfAssessmentDisplay(selectedPastSub.Autovalutazione, { emptyLabel: "N.D." }).text}
              </p>
            </div>
            {selectedPastSub.Tipo === "Quiz" ? (
              <div>
                <p className="text-slate-500">Crocette Esatte</p>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                  {pastSolutionsMasked ? "🔒 Differito" : `${selectedPastSub.Punteggio_MC || 0} risposta/e`}
                </p>
              </div>
            ) : (
              <div>
                <p className="text-slate-500">Punti Oggettivi</p>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                  {pastSolutionsMasked
                    ? "🔒 Differito"
                    : selectedPastSub.Punteggio_MC !== undefined &&
                      (collectExamMultipleChoice(parsedExamData).length > 0 || Number(selectedPastSub.Punteggio_MC) > 0)
                    ? `${selectedPastSub.Punteggio_FIB || 0} FIB · ${selectedPastSub.Punteggio_MC} MC`
                    : `${selectedPastSub.Punteggio_FIB || 0} esatti`}
                </p>
              </div>
            )}
            <div>
              <p className="text-slate-500">Violazioni Rilevate</p>
              <p className="text-xs font-bold text-yellow-500 mt-0.5">
                {selectedPastSub.AntiCopia_TabSwitch || 0} uscite
              </p>
            </div>
          </div>
        </div>

        {/* Detailed Quiz/Workbook MCQ Correctness Recap */}
        {((parsedExamData?.multipleChoice && parsedExamData.multipleChoice.length > 0) ||
          (parsedExamData?.sections &&
            parsedExamData.sections.some((s: any) => s.multipleChoice && s.multipleChoice.length > 0))) && (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-bold tracking-wider text-slate-600 dark:text-slate-400 uppercase">
                Dettaglio Risposte Sezione Multipla:
              </h4>
              {pastSolutionsMasked && (
                <span className="text-[10px] px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 font-semibold">
                  🔒 Soluzioni differite dal docente
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {collectExamMultipleChoice(parsedExamData).map((q: any, iIdx: number) => {
                const sel = evaluateMcSelection(q, parsedAnswers?.mc?.[q.id]);
                const isCorrect = sel.isCorrect;
                const hideDetail = pastSolutionsMasked || !sel.hasCorrectKey;
                const uAns = sel.hasSelection ? sel.selectedText : "Scelta mancante";
                return (
                  <div
                    key={q.id || iIdx}
                    className={`p-3.5 rounded-xl border text-xs leading-relaxed flex items-start gap-2.5 ${
                      hideDetail
                        ? "bg-slate-50/90 dark:bg-[#131820]/50 border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300"
                        : isCorrect
                        ? "bg-blue-50/80 dark:bg-blue-950/20 border-blue-500/25 text-blue-800 dark:text-blue-300"
                        : "bg-red-50/80 dark:bg-red-950/20 border-red-500/25 text-red-800 dark:text-red-300"
                    }`}
                  >
                    <span className="font-bold text-sm">
                      {pastSolutionsMasked ? "📝" : !sel.hasCorrectKey ? "🔒" : isCorrect ? "✅" : "❌"}
                    </span>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {iIdx + 1}. {q.question}
                      </p>
                      <QuestionFigure src={parsedExamData?.images?.[q.id]} />
                      <p className="mt-1">
                        La tua risposta:{" "}
                        <span className="font-mono font-bold bg-white/90 dark:bg-[#131820]/60 px-1.5 py-0.5 rounded">
                          {uAns}
                        </span>
                      </p>
                      {!pastSolutionsMasked && !sel.hasCorrectKey && (
                        <p className="mt-1 text-amber-700 dark:text-amber-300/90 text-[11px]">
                          Soluzione non inclusa in questa copia archiviata.
                        </p>
                      )}
                      {!hideDetail && !isCorrect && sel.correctText && (
                        <p className="mt-1 text-blue-700 dark:text-blue-400">
                          Risposta corretta: <span className="font-semibold">{sel.correctText}</span>
                        </p>
                      )}
                      {!hideDetail && q.explanation && (
                        <div className="mt-2 text-[11px] text-slate-700 dark:text-slate-300 bg-slate-100/80 dark:bg-black/30 p-2 rounded-lg border border-slate-200/80 dark:border-white/5 flex items-start gap-1.5">
                          <span className="shrink-0">💡</span>
                          <span>
                            <strong className="text-slate-800 dark:text-slate-200">Spiegazione:</strong> {q.explanation}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Detailed Workbook Fill-in-the-Blank (FIB) / Completamento Review */}
        {collectWorkbookFillInTheBlank(parsedExamData).length > 0 &&
          (() => {
            const rootFib = Array.isArray(parsedExamData?.fillInTheBlank) ? parsedExamData.fillInTheBlank : [];
            const secGroups = (parsedExamData?.sections || []).filter(
              (s: any) => Array.isArray(s?.fillInTheBlank) && s.fillInTheBlank.length > 0
            );
            const renderPastFibList = (fibList: any[]) =>
              fibList.map((fib: any, fIdx: number) => {
                const rawVal = parsedAnswers?.wbFib?.[fib.id] ?? parsedAnswers?.fib?.[fib.id] ?? "";
                const val = typeof rawVal === "string" ? rawVal.trim() : (rawVal?.[0] || "").trim();
                const expected = extractFibExpected(fib);
                const hasExpected = String(expected).trim().length > 0;
                const hideFibDetail = pastSolutionsMasked || !hasExpected;
                const isCorrect = hasExpected && isFibAnswerCorrect(val, expected, fib.sentence);
                const { before, after } = getFibSentenceParts(fib.sentence, expected);
                const isSynonymAcceptance = isCorrect && val.toLowerCase() !== expected.toLowerCase();

                return (
                  <div
                    key={fib.id || fIdx}
                    className={`p-3.5 rounded-xl border text-xs leading-relaxed flex items-start gap-2.5 ${
                      hideFibDetail
                        ? "bg-slate-50/90 dark:bg-[#131820]/50 border-[#DCE2EC] dark:border-white/10 text-slate-700 dark:text-slate-300"
                        : isCorrect
                        ? "bg-blue-50/80 dark:bg-blue-950/20 border-blue-500/25 text-blue-800 dark:text-blue-300"
                        : "bg-red-50/80 dark:bg-red-950/20 border-red-500/25 text-red-800 dark:text-red-300"
                    }`}
                  >
                    <span className="font-bold text-sm shrink-0">
                      {pastSolutionsMasked ? "📝" : !hasExpected ? "🔒" : isCorrect ? "✅" : "❌"}
                    </span>
                    <div className="space-y-1.5 flex-1">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {before}
                        <span
                          className={`inline-block font-mono font-bold px-2 py-0.5 rounded mx-1 text-xs border ${
                            hideFibDetail
                              ? "bg-slate-100 dark:bg-[#1B222D] text-slate-800 dark:text-slate-200 border-slate-300 dark:border-white/15"
                              : isCorrect
                              ? "bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-500/30"
                              : "bg-red-500/20 text-red-800 dark:text-red-200 border-red-500/30"
                          }`}
                        >
                          {val || "[Nessuna risposta]"}
                        </span>
                        {after}
                      </p>
                      <QuestionFigure src={parsedExamData?.images?.[fib.id]} />
                      <div className="text-[11px] space-y-0.5">
                        <p className="text-slate-600 dark:text-slate-400">
                          La tua risposta:{" "}
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200 bg-white/90 dark:bg-[#131820]/60 px-1.5 py-0.5 rounded">
                            {val || "Nessuna data"}
                          </span>
                        </p>
                        {!hideFibDetail && !isCorrect && expected && (
                          <p className="text-blue-700 dark:text-blue-400">
                            Risposta attesa / accettata: <span className="font-semibold">{expected}</span>
                          </p>
                        )}
                        {!hideFibDetail && isSynonymAcceptance && (
                          <p className="text-blue-700 dark:text-blue-300 text-[10.5px] italic">
                            💡 Risposta accettata con flessibilità didattica come sinonimo o variante valida del termine
                            atteso ({expected}).
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              });

            return (
              <div className="space-y-4 pt-2">
                <h4 className="text-xs font-bold tracking-wider text-slate-600 dark:text-slate-400 uppercase">
                  Dettaglio Risposte & Correzioni Singole: Completamento
                </h4>
                <div className="space-y-4">
                  {rootFib.length > 0 && <div className="grid grid-cols-1 gap-2.5">{renderPastFibList(rootFib)}</div>}
                  {secGroups.map((sec: any, sIdx: number) => (
                    <div key={`past-fib-sec-${sIdx}`} className="space-y-3">
                      {secGroups.length > 1 && (
                        <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200/80 dark:border-white/5 pb-1">
                          {sec.title || `Sezione ${sIdx + 1}`}
                        </p>
                      )}
                      <div className="grid grid-cols-1 gap-2.5">{renderPastFibList(sec.fillInTheBlank || [])}</div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

        {/* Detailed Open Ended Review Mapping (all questions, also pending) */}
        {selectedPastSub.Tipo === "Quiz" &&
          (() => {
            const entries = buildSubjectiveReviewEntries(
              collectQuizOpenEnded(parsedExamData),
              parsedEval?.openEndedDetails || [],
              (id) => String(parsedAnswers?.oe?.[id] ?? ""),
              (d) => d.questionId
            );
            const mcOffset = collectExamMultipleChoice(parsedExamData).length;
            if (entries.length === 0) return null;
            return (
              <div className="space-y-4 pt-2">
                <h4 className="text-xs font-bold tracking-wider text-slate-600 dark:text-slate-400 uppercase">
                  Dettaglio Punteggi Domande Aperte:
                </h4>
                <div className="space-y-4">
                  {entries.map((entry: any, iIdx: number) => {
                    const ansValue = entry.answer || "";
                    const itemEval = entry.detail;
                    const hasEvaluation = Boolean(itemEval && isValidNumericScore(itemEval.score));
                    const score = hasEvaluation ? Number(String(itemEval.score).trim().replace(",", ".")) : null;
                    const displayAnswer =
                      ansValue === "[VUOTO]" ? "Scena Muta (Risposta non compilata o evasiva)" : ansValue;

                    return (
                      <div
                        key={entry.id || iIdx}
                        className="bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-slate-200/80 dark:border-white/5 rounded-2xl p-4.5 space-y-3"
                      >
                        <p className="text-xs font-bold font-mono text-slate-700 dark:text-slate-300">
                          DOMANDA APERTA {mcOffset + iIdx + 1}
                        </p>
                        {entry.question?.question && (
                          <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm leading-relaxed">
                            {entry.question.question}
                          </p>
                        )}
                        <QuestionFigure src={parsedExamData?.images?.[entry.id]} />
                        <div className="p-3 bg-slate-100/80 dark:bg-black/30 text-slate-600 dark:text-slate-400 text-xs italic rounded-xl border border-slate-200/80 dark:border-white/5">
                          &ldquo;{displayAnswer}&rdquo;
                        </div>
                        <div className="flex flex-col sm:flex-row gap-4 items-start bg-white dark:bg-[#131820] p-4 rounded-xl border border-[#DCE2EC] dark:border-white/[0.08] text-xs text-slate-800 dark:text-[#D7E0EE]">
                          <div className="flex-1 space-y-1 leading-relaxed text-left">
                            <span className="font-bold text-[10px] uppercase tracking-wider text-blue-700 dark:text-blue-400 block mb-0.5">
                              Analisi Didattica IA
                            </span>
                            <p
                              dangerouslySetInnerHTML={{
                                __html: !hasEvaluation
                                  ? "Valutazione in attesa di correzione: la risposta è stata consegnata regolarmente e verrà valutata dal docente."
                                  : pastSolutionsMasked
                                  ? "Commento analitico riservato fino allo sblocco delle soluzioni differite."
                                  : formatMarkdown(itemEval.feedback),
                              }}
                            />
                          </div>
                          <div
                            className={`px-3.5 py-2 rounded-xl text-center shrink-0 border font-bold text-sm ${
                              !hasEvaluation
                                ? "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30"
                                : (score ?? 0) >= 6
                                ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20"
                                : "bg-red-500/10 text-red-900 dark:text-red-100 border-red-500/20"
                            }`}
                          >
                            Voto: {hasEvaluation ? `${score}/10` : "N.V."}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

        {/* Workbook Detailed Reflections Reviews Mapping (all questions, also pending) */}
        {selectedPastSub.Tipo !== "Quiz" &&
          (() => {
            const rqList = collectWorkbookReflections(parsedExamData);
            const entries = buildSubjectiveReviewEntries(
              rqList,
              parsedEval?.reflectionDetails || [],
              (id) => String(parsedAnswers?.wbRq?.[id] ?? parsedAnswers?.oe?.[id] ?? ""),
              (d) => d.id
            );
            if (entries.length === 0) return null;
            return (
              <div className="space-y-4 pt-2">
                <h4 className="text-xs font-bold tracking-wider text-slate-600 dark:text-slate-400 uppercase">
                  Dettaglio Punteggi Riflessioni Workbook:
                </h4>
                <div className="space-y-4">
                  {entries.map((entry: any, iIdx: number) => {
                    const ansValue = entry.answer || "";
                    const itemEval = entry.detail;
                    const hasEvaluation = Boolean(itemEval && isValidNumericScore(itemEval.score));
                    const score = hasEvaluation ? Number(String(itemEval.score).trim().replace(",", ".")) : null;
                    const displayAnswer =
                      ansValue === "[VUOTO]" ? "Scena Muta (Risposta non compilata o evasiva)" : ansValue;

                    return (
                      <div
                        key={entry.id || iIdx}
                        className="bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-slate-200/80 dark:border-white/5 rounded-2xl p-4.5 space-y-3"
                      >
                        <p className="text-xs font-bold font-mono text-slate-700 dark:text-slate-300">
                          RIFLESSIONE CRITICA {iIdx + 1}
                        </p>
                        {entry.question?.question && (
                          <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm leading-relaxed">
                            {entry.question.question}
                          </p>
                        )}
                        <div className="p-3 bg-slate-100/80 dark:bg-black/30 text-slate-600 dark:text-slate-400 text-xs italic rounded-xl border border-slate-200/80 dark:border-white/5">
                          &ldquo;{displayAnswer}&rdquo;
                        </div>
                        <div className="flex flex-col sm:flex-row gap-4 items-start bg-white dark:bg-[#131820] p-4 rounded-xl border border-[#DCE2EC] dark:border-white/[0.08] text-xs text-slate-800 dark:text-[#D7E0EE]">
                          <div className="flex-1 space-y-1 leading-relaxed text-left">
                            <span className="font-bold text-[10px] uppercase tracking-wider text-blue-700 dark:text-blue-400 block mb-0.5">
                              Analisi Didattica IA
                            </span>
                            <p
                              dangerouslySetInnerHTML={{
                                __html: !hasEvaluation
                                  ? "Valutazione in attesa di correzione: la riflessione è stata consegnata regolarmente e verrà valutata dal docente."
                                  : pastSolutionsMasked
                                  ? "Commento analitico riservato fino allo sblocco delle soluzioni differite."
                                  : formatMarkdown(itemEval.feedback),
                              }}
                            />
                          </div>
                          <div
                            className={`px-3.5 py-2 rounded-xl text-center shrink-0 border font-bold text-sm ${
                              !hasEvaluation
                                ? "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30"
                                : (score ?? 0) >= 6
                                ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20"
                                : "bg-red-500/10 text-red-900 dark:text-red-100 border-red-500/20"
                            }`}
                          >
                            Voto: {hasEvaluation ? `${score}/10` : "N.V."}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
      </div>
    );
  }

  // List past exams history entries
  const historyClasses = Array.from(
    new Set(
      historyList
        .map((s) => resolveSubmissionClass(s))
        .filter((c) => c && c !== UNSPECIFIED_CLASS_LABEL)
    )
  ).sort(compareClassLabels);
  const qNorm = historySearchQuery.trim().toLowerCase();
  const deferredCount = historyList.filter(
    (s) => Boolean(s.Soluzioni_Differite) && !pastSessionSolutionsReleased[s.id]
  ).length;
  const visibleHistory = historyList.filter((s) => {
    if (historyClassFilter !== "ALL" && resolveSubmissionClass(s) !== historyClassFilter) {
      return false;
    }
    const isLockedDeferred = Boolean(s.Soluzioni_Differite) && !pastSessionSolutionsReleased[s.id];
    if (historyTypeFilter === "Quiz" && s.Tipo !== "Quiz") return false;
    if (historyTypeFilter === "Workbook" && s.Tipo !== "Workbook") return false;
    if (historyTypeFilter === "DEFERRED" && !isLockedDeferred) return false;
    if (qNorm) {
      const haystack = [s.Pin, s.Session_Titolo, s.Tipo, s.Voto_Suggerito, resolveSubmissionClass(s)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(qNorm)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/5 pb-2">
        <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Storico Personale Valutazioni
        </h3>
        {historyClasses.length > 1 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              aria-pressed={historyClassFilter === "ALL"}
              onClick={() => setHistoryClassFilter("ALL")}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                historyClassFilter === "ALL"
                  ? "bg-blue-500/20 text-blue-800 dark:text-blue-200 border-blue-500/40"
                  : "bg-white dark:bg-[#131820]/70 text-slate-600 dark:text-slate-400 border-[#DCE2EC] dark:border-white/10 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Tutte ({historyList.length})
            </button>
            {historyClasses.map((cls) => (
              <button
                key={cls}
                type="button"
                aria-pressed={historyClassFilter === cls}
                onClick={() => setHistoryClassFilter(cls)}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase border transition-all cursor-pointer ${
                  historyClassFilter === cls
                    ? "bg-blue-500/20 text-blue-800 dark:text-blue-200 border-blue-500/40"
                    : "bg-white dark:bg-[#131820]/70 text-slate-600 dark:text-slate-400 border-[#DCE2EC] dark:border-white/10 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {cls}
              </button>
            ))}
          </div>
        )}
      </div>

      {historyList.length > 0 && (
        <div className="grid grid-cols-3 divide-x divide-[#DCE2EC] dark:divide-white/[0.08] py-3 px-2 rounded-xl bg-slate-50 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/[0.08] text-left">
          <div className="px-2.5">
            <p className="text-[10px] font-medium text-slate-500 dark:text-[#8E9AAE]">Prove svolte</p>
            <p className="font-display text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {historyList.length}
            </p>
          </div>
          <div className="px-2.5">
            <p className="text-[10px] font-medium text-slate-500 dark:text-[#8E9AAE]">Convalidate</p>
            <p className="font-display text-lg font-bold text-blue-700 dark:text-blue-400 tabular-nums mt-0.5">
              {historyInsights.validatedCount}
              <span className="text-xs font-normal text-slate-500 dark:text-[#8E9AAE]">/{historyList.length}</span>
            </p>
          </div>
          <div className="px-2.5">
            <p className="text-[10px] font-medium text-slate-500 dark:text-[#8E9AAE]">Media esiti</p>
            <p className="font-display text-lg font-bold text-indigo-700 dark:text-indigo-300 tabular-nums mt-0.5">
              {historyInsights.avgNum !== null ? formatItalianScholasticGrade(historyInsights.avgNum) : "—"}
            </p>
          </div>
        </div>
      )}

      {historyList.length >= 2 && progressInsightsNode}

      {historyList.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Cerca nello storico esiti per PIN, materia o voto"
              value={historySearchQuery}
              onChange={(e) => setHistorySearchQuery(e.target.value)}
              placeholder="Cerca per PIN, materia o voto..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-[#0C0F14]/70 border border-[#DCE2EC] dark:border-white/10 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-500 outline-none focus:border-blue-500/60"
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(["ALL", "Quiz", "Workbook"] as const).map((tKey) => (
              <button
                key={tKey}
                type="button"
                aria-pressed={historyTypeFilter === tKey}
                onClick={() => setHistoryTypeFilter(tKey)}
                className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                  historyTypeFilter === tKey
                    ? "bg-blue-500/18 text-blue-800 dark:text-blue-200 border-blue-500/40"
                    : "bg-white dark:bg-[#131820]/70 text-slate-600 dark:text-slate-400 border-[#DCE2EC] dark:border-white/10 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {tKey === "ALL" ? "Tutti" : tKey}
              </button>
            ))}
            {deferredCount > 0 && (
              <button
                type="button"
                aria-pressed={historyTypeFilter === "DEFERRED"}
                onClick={() => setHistoryTypeFilter((prev) => (prev === "DEFERRED" ? "ALL" : "DEFERRED"))}
                className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1 ${
                  historyTypeFilter === "DEFERRED"
                    ? "bg-amber-500/25 text-amber-800 dark:text-amber-200 border-amber-500/50"
                    : "bg-white dark:bg-[#131820]/70 text-amber-700/90 dark:text-amber-300/80 border-amber-500/20 hover:border-amber-500/40"
                }`}
              >
                <Lock className="w-2.5 h-2.5" />
                <span>Differite ({deferredCount})</span>
              </button>
            )}
          </div>
        </div>
      )}

      {historyLoading ? (
        <div className="py-10 text-center text-slate-500 text-xs flex flex-col items-center justify-center gap-3">
          <RefreshCw className="w-5 h-5 animate-spin text-blue-700 dark:text-blue-400" />
          <span>Recupero dei compiti d'istituto in corso...</span>
        </div>
      ) : historyError ? (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400 bg-red-500/5 p-3 rounded-xl border border-red-500/10">
          {historyError}
        </p>
      ) : historyList.length === 0 ? (
        <div className="py-10 text-center text-slate-500 text-xs space-y-3">
          <p>Non risultano ancora compiti registrati nel database con la tua email.</p>
          <p className="text-slate-600 text-[11px]">
            Usa la scheda &ldquo;Svolgi Esame&rdquo; per avviare il tuo primo test d'esame.
          </p>
        </div>
      ) : visibleHistory.length === 0 ? (
        <div className="py-8 text-center text-slate-600 dark:text-slate-400 text-xs space-y-2 bg-[#F7F8FA] dark:bg-[#0C0F14]/60 rounded-2xl border border-[#DCE2EC] dark:border-white/[0.06]">
          <p>Nessun compito corrisponde ai filtri selezionati.</p>
          <button
            type="button"
            onClick={() => {
              setHistoryClassFilter("ALL");
              setHistoryTypeFilter("ALL");
              setHistorySearchQuery("");
            }}
            className="px-3 py-1 rounded-lg bg-slate-900/[0.03] dark:bg-white/5 hover:bg-slate-900/[0.07] dark:hover:bg-white/10 text-blue-700 dark:text-blue-300 text-[11px] font-semibold cursor-pointer"
          >
            Azzera filtri
          </button>
        </div>
      ) : (
        <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1">
          {visibleHistory.map((sub) => {
            const dateStr = formatItalianDateTime(sub.Timestamp, "date_month_short", "N/D");
            const listIsPending = isSubmissionPendingGrade(sub);
            const subClass = resolveSubmissionClass(sub);
            const listDeferredLocked = Boolean(sub.Soluzioni_Differite) && !pastSessionSolutionsReleased[sub.id];
            return (
              <div
                key={sub.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedPastSub(sub)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedPastSub(sub);
                  }
                }}
                className="p-3.5 bg-[#F7F8FA]/85 dark:bg-[#0C0F14]/55 hover:bg-white dark:hover:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.06] hover:border-slate-300 dark:hover:border-white/15 rounded-2xl flex items-center justify-between gap-4 cursor-pointer transition-all active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 group"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-[9px] uppercase font-semibold px-2 py-0.5 rounded-md border ${
                        sub.Tipo === "Quiz"
                          ? "bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/25"
                          : "bg-[#818CF8]/12 text-[#4338CA] dark:text-[#818CF8] border-[#818CF8]/30"
                      }`}
                    >
                      {sub.Tipo}
                    </span>
                    <span className="text-xs text-slate-600 dark:text-slate-400 font-semibold font-mono">
                      PIN: {sub.Pin}
                    </span>
                    {subClass !== UNSPECIFIED_CLASS_LABEL && (
                      <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                        Classe {subClass}
                      </span>
                    )}
                    {sub.Assigned_Fila && (
                      <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-[#818CF8]/15 text-[#4338CA] dark:text-[#C7D2FE] border border-[#818CF8]/30">
                        Fila {sub.Assigned_Fila}
                      </span>
                    )}
                    {listDeferredLocked && (
                      <span className="inline-flex items-center gap-1 text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                        <Lock className="w-2.5 h-2.5" />
                        Soluzioni differite
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    {sub.Session_Titolo ? `${sub.Session_Titolo} · ` : ""}Svolto il: {dateStr}
                  </p>
                  {sub.Piano_Recupero && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-blue-700 dark:text-blue-400 font-medium">
                      <BookOpen className="w-3 h-3" />
                      Piano di recupero attivo
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-right shrink-0">
                  <div>
                    <p className="text-[9px] text-slate-500 uppercase font-mono">
                      {listIsPending ? "In attesa" : "Voto IA"}
                    </p>
                    <p
                      className={`text-sm font-display font-semibold leading-tight ${
                        listIsPending ? "text-rose-700 dark:text-rose-400" : "text-blue-700 dark:text-blue-400"
                      }`}
                    >
                      {listIsPending ? "N.V." : sub.Voto_Suggerito || "N/A"}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-600 group-hover:text-slate-400 transition-colors" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StudentHistoryTab;
