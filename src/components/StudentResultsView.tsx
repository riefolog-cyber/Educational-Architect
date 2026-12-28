import React, { Suspense } from "react";
import {
  CheckCircle,
  GraduationCap,
  Printer,
  AlertTriangle,
  Lock,
  RefreshCw,
  BookOpen,
  Download,
} from "lucide-react";
import { QuestionFigure } from "./QuestionFigure";
import type { Answers, Behavior, Evaluation } from "../types";
import {
  formatMarkdown,
  isFibAnswerCorrect,
  extractFibExpected,
  getFibSentenceParts,
  computeGradeBreakdown,
  buildSubjectiveReviewEntries,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  evaluateMcSelection,
  isEvaluationPending,
  isValidNumericScore,
} from "../utils";
import { getEffectiveAutoReleaseDeadlineMs } from "../utils/deferredSolutions";
import { deriveStudentPseudonym, scrubAnswersForAi } from "../utils/privacyPseudonym";
import { UNSPECIFIED_CLASS_LABEL } from "../utils/classGrouping";
import {
  recoveryProgressLabel,
  recoveryProgressHint,
  recoveryProgressPercent,
  type RecoveryProgress,
} from "../utils/recoveryProgress";
import { downloadOfflineSubmissionReceipt } from "../utils/offlineReceipt";

export interface StudentResultsViewProps {
  user: any;
  assignedFila: "A" | "B" | null;
  examType: "quiz" | "workbook";
  examData: any;
  answers: Answers;
  evaluation: Evaluation | null;
  studentSelfGrade: number;
  behavior: Behavior;
  deferSolutionsSession: boolean;
  solutionsReleased: boolean;
  sessionAutoRelease: boolean;
  lastBaseSessionExpiryMs: number;
  expiryTime: string;
  sessionCreatedAt: string;
  sessionMaxExtendedExpiry: string;
  besExtraTimePercent: number;
  unlockSolutionsError: string;
  onRetryUnlockSolutions: () => void;
  allowRecoveryPlanSession: boolean;
  activePlanHtml: string;
  setActivePlanHtml: (html: string) => void;
  generatingPlan: boolean;
  setGeneratingPlan: (val: boolean) => void;
  recoveryProgress: RecoveryProgress | null;
  setRecoveryProgress: (val: RecoveryProgress | null) => void;
  recoveryAbortRef: React.MutableRefObject<AbortController | null>;
  sessionRunId: string;
  sessionPin: string;
  resolvedStudentClass: string;
  activeSubmissionId: string;
  persistRecoveryPlanToCloud: (
    subId: string,
    planHtml: string,
    opts?: { pin?: string; studentEmail?: string }
  ) => Promise<{ saved: boolean }>;
  onInfractionToast: (msg: string) => void;
  onReloadHistory: () => void;
  onAppAlert: (msg: string) => void;
  savingStatus: string;
  pendingCloudSave: {
    rescue: any;
    finalEval: Evaluation;
    docId?: string;
    submissionData?: Record<string, any>;
  } | null;
  retryingCloudSave: boolean;
  onRetryCloudSave: () => void;
  onOpenPrintModal: () => void;
  onRestart: () => void;
  GradeCalculationReportComponent: React.ComponentType<{
    breakdown: ReturnType<typeof computeGradeBreakdown>;
  }>;
}

export default function StudentResultsView({
  user,
  assignedFila,
  examType,
  examData,
  answers,
  evaluation,
  studentSelfGrade,
  behavior,
  deferSolutionsSession,
  solutionsReleased,
  sessionAutoRelease,
  lastBaseSessionExpiryMs,
  expiryTime,
  sessionCreatedAt,
  sessionMaxExtendedExpiry,
  besExtraTimePercent,
  unlockSolutionsError,
  onRetryUnlockSolutions,
  allowRecoveryPlanSession,
  activePlanHtml,
  setActivePlanHtml,
  generatingPlan,
  setGeneratingPlan,
  recoveryProgress,
  setRecoveryProgress,
  recoveryAbortRef,
  sessionRunId,
  sessionPin,
  resolvedStudentClass,
  activeSubmissionId,
  persistRecoveryPlanToCloud,
  onInfractionToast,
  onReloadHistory,
  onAppAlert,
  savingStatus,
  pendingCloudSave,
  retryingCloudSave,
  onRetryCloudSave,
  onOpenPrintModal,
  onRestart,
  GradeCalculationReportComponent,
}: StudentResultsViewProps) {
  return (
    <div className="space-y-6 text-left animate-fadeIn">
      <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-6 sm:p-8 rounded-2xl space-y-6">
        <div className="text-center pb-6 border-b border-slate-200/90 dark:border-white/[0.07]">
          <div className="w-14 h-14 bg-blue-500/10 border border-blue-500/25 rounded-xl flex items-center justify-center text-blue-700 dark:text-blue-400 mx-auto mb-4">
            <CheckCircle className="w-7 h-7" />
          </div>
          <p className="text-xs font-mono text-[#4338CA] dark:text-[#818CF8]">
            Consegna registrata
          </p>
          <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-[#F3F5F8] mt-1 flex items-center justify-center gap-2.5 flex-wrap">
            <span>Risultati della valutazione</span>
            {assignedFila && (
              <span className="font-mono text-xs text-blue-700 dark:text-blue-300 font-semibold">
                · Fila {assignedFila}
              </span>
            )}
          </h2>
        </div>

        {/* Action Bar: Print / Export Official Report */}
        <div className="flex items-center justify-between flex-wrap gap-3 bg-slate-100 dark:bg-[#0C0F14] p-4 rounded-xl border border-[#DCE2EC] dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
            <span className="text-xs text-slate-700 dark:text-[#C6D0DF] font-medium">
              Scheda di valutazione didattica pronta per la consultazione o la stampa.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenPrintModal}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Stampa o salva PDF</span>
          </button>
        </div>

        {/* Evaluation pending: distinguish intentional No-AI manual teacher mode (D.M. 215/2026)
            from a transient automatic evaluation suspension. */}
        {isEvaluationPending(evaluation) && (
          evaluation?.aiOpenGradingDisabled ? (
            <div className="bg-white dark:bg-[#131820] border border-[#818CF8]/35 rounded-2xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-[#4338CA] dark:text-[#C7D2FE]">
                <GraduationCap className="w-5 h-5 shrink-0 text-[#4338CA] dark:text-[#818CF8]" />
                <h4 className="text-sm font-bold uppercase tracking-wider">
                  Consegna completata — Correzione manuale del docente (Senza IA · D.M. 215/2026)
                </h4>
              </div>
              <p className="text-sm text-slate-800 dark:text-[#D7E0EE] leading-relaxed">
                {evaluation?.manualReviewReason ||
                  "Le risposte oggettive sono state calcolate automaticamente e le risposte aperte sono state consegnate direttamente al docente per la valutazione manuale, senza alcun invio all'IA."}
              </p>
              <p className="text-xs text-slate-600 dark:text-[#8E9AAE]">
                La prova è stata salvata regolarmente nel registro: non è necessario ripetere l&apos;invio.
              </p>
            </div>
          ) : (
            <div className="bg-amber-50/90 dark:bg-amber-950/40 border-2 border-amber-500/40 rounded-2xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h4 className="text-sm font-bold uppercase tracking-wider">Valutazione sospesa — prova non ancora valutata</h4>
              </div>
              <p className="text-sm text-amber-900 dark:text-amber-100/90 leading-relaxed">
                {evaluation?.manualReviewReason ||
                  "La correzione automatica non è riuscita a valutare tutte le domande aperte. Per non assegnarti un voto errato, la prova resta N.V. e verrà corretta dal docente."}
              </p>
              <p className="text-xs text-amber-800/90 dark:text-amber-200/80">
                Le risposte sono state consegnate e salvate correttamente. Non è necessario rifare la prova.
              </p>
            </div>
          )
        )}

        {/* Score box and self-assessment matching */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-slate-50 dark:bg-[#0C0F14]/60 p-5 rounded-2xl border border-slate-200/80 dark:border-white/5 text-center flex flex-col justify-center">
            <p className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">
              {isEvaluationPending(evaluation)
                ? evaluation?.aiOpenGradingDisabled
                  ? "Valutazione Solo Docente"
                  : "Voto della Prova"
                : evaluation?.aiOpenGradingDisabled
                ? "Voto Oggettivo (Senza IA)"
                : "Proposta IA (da convalidare)"}
            </p>
            <p className={`text-4xl font-display font-bold mt-2 tabular-nums ${isEvaluationPending(evaluation) ? (evaluation?.aiOpenGradingDisabled ? "text-[#4338CA] dark:text-[#818CF8]" : "text-amber-700 dark:text-amber-300") : "text-blue-700 dark:text-blue-400"}`}>
              {evaluation?.suggestedGrade || "—"}
            </p>
          </div>

          <div className="bg-slate-50 dark:bg-[#0C0F14]/60 p-5 rounded-2xl border border-slate-200/80 dark:border-white/5 text-center flex flex-col justify-center">
            <p className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">
              Tua Autovalutazione
            </p>
            <p className="text-3xl font-display font-bold text-[#4338CA] dark:text-[#818CF8] mt-2 tabular-nums">
              {studentSelfGrade}/10
            </p>
          </div>

          <div className="bg-slate-50 dark:bg-[#0C0F14]/60 p-5 rounded-2xl border border-slate-200/80 dark:border-white/5 text-center flex flex-col justify-center">
            <p className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">
              {examType === "quiz" ? "Punteggio Crocette" : "Fill-in-blank"}
            </p>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-white mt-2">
              {deferSolutionsSession && !solutionsReleased ? (
                <span className="text-base text-amber-700 dark:text-amber-300 font-bold">🔒 Differito</span>
              ) : examType === "quiz" ? (() => {
                const allMcQs = collectExamMultipleChoice(examData);
                const keyedCount = allMcQs.filter((q: any) => evaluateMcSelection(q, 0).hasCorrectKey).length;
                if (allMcQs.length > 0 && keyedCount === 0) {
                  return <span className="text-base text-amber-700 dark:text-amber-300 font-bold">🔒 Protetto</span>;
                }
                const mcHits = allMcQs.reduce((acc, q: any) => (evaluateMcSelection(q, answers.mc?.[q.id]).isCorrect ? acc + 1 : acc), 0);
                return (
                  <>
                    {mcHits}
                    <span className="text-xs text-slate-500 font-mono ml-1">
                      / {allMcQs.length}
                    </span>
                  </>
                );
              })() : (
                <>
                  {evaluation?.fibScore || 0}
                  <span className="text-xs text-slate-500 font-mono ml-1">
                    / {evaluation?.fibTotal || 0}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Detailed Grade Calculation & Average breakdown (hidden until deferred solutions are unlocked) */}
        {evaluation && (!deferSolutionsSession || solutionsReleased) && (
          <Suspense fallback={null}>
            <GradeCalculationReportComponent
              breakdown={computeGradeBreakdown({
                tipo: examType === "quiz" ? "Quiz" : "Workbook",
                examData,
                answers,
                evaluation,
                votoSuggerito: evaluation.suggestedGrade,
                pendingSubjective: isEvaluationPending(evaluation)
                  ? "hold"
                  : evaluation.evaluationMode === "deterministic"
                  ? "exclude"
                  : "zero",
              })}
            />
          </Suspense>
        )}

        {/* General Overall feedback */}
        {evaluation?.overallFeedback && (
          <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-5 rounded-2xl space-y-2">
            <h4 className="text-xs font-semibold tracking-wider text-[#4338CA] dark:text-[#818CF8] uppercase">
              Giudizio Generale
            </h4>
            <div
              className="text-sm text-slate-800 dark:text-[#D7E0EE] leading-relaxed"
              dangerouslySetInnerHTML={{ __html: formatMarkdown(evaluation.overallFeedback) }}
            />
          </div>
        )}

        {evaluation?.openEndedEvaluation && (
          <div className="bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.08] p-5 rounded-2xl space-y-2">
            <h4 className="text-xs font-semibold tracking-wider text-blue-700 dark:text-blue-400 uppercase">
              Giudizio Aperte complessivo
            </h4>
            <div
              className="text-sm text-slate-800 dark:text-[#D7E0EE] leading-relaxed"
              dangerouslySetInnerHTML={{ __html: formatMarkdown(evaluation.openEndedEvaluation) }}
            />
          </div>
        )}

        {/* Critical Errors recap (hidden until deferred solutions are unlocked) */}
        {(!deferSolutionsSession || solutionsReleased) && evaluation?.mainErrors && (
          <div className="bg-rose-50/80 dark:bg-rose-950/30 border border-rose-500/20 p-5 rounded-2xl space-y-2">
            <h4 className="text-xs font-semibold tracking-wider text-rose-700 dark:text-rose-300 uppercase">
              Errori Principali Rilevati
            </h4>
            <div
              className="text-sm text-rose-900 dark:text-rose-100/90 leading-relaxed"
              dangerouslySetInnerHTML={{ __html: formatMarkdown(evaluation.mainErrors) }}
            />
          </div>
        )}

        {/* Deferred Solutions Live Lock Notice */}
        {deferSolutionsSession && !solutionsReleased && (
          <div className="bg-amber-50/90 dark:bg-amber-950/40 border border-amber-500/35 rounded-2xl p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
              <Lock className="w-4 h-4 shrink-0" />
              <h4 className="text-xs font-bold uppercase tracking-wider">
                Soluzioni Differite dal Docente (Sessione in Corso)
              </h4>
            </div>
            <p className="text-xs text-amber-900 dark:text-amber-100/90 leading-relaxed">
              Per tutelare chi sta ancora svolgendo la verifica in classe, le risposte corrette e le spiegazioni restano nascoste fino allo sblocco da parte del docente{sessionAutoRelease ? " o alla scadenza automatica della prova" : ""}. Questa pagina si aggiornerà automaticamente appena verranno pubblicate.
              {sessionAutoRelease && (() => {
                const baseExpiryIso =
                  lastBaseSessionExpiryMs > 0
                    ? new Date(lastBaseSessionExpiryMs).toISOString()
                    : expiryTime;
                const autoMs = getEffectiveAutoReleaseDeadlineMs({
                  expiry: baseExpiryIso,
                  createdAt: sessionCreatedAt,
                  maxExtendedExpiry: sessionMaxExtendedExpiry,
                  besExtraTimePercent,
                });
                if (!autoMs) return null;
                const clockStr = new Date(autoMs).toLocaleTimeString("it-IT", {
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return (
                  <span className="block mt-1.5 text-amber-800 dark:text-amber-200 font-semibold">
                    ⏰ Pubblicazione automatica prevista alle {clockStr} (al termine del tempo della classe).
                  </span>
                );
              })()}
            </p>
            {unlockSolutionsError && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-amber-500/20">
                <span className="text-xs text-rose-700 dark:text-rose-300">{unlockSolutionsError}</span>
                <button
                  type="button"
                  onClick={onRetryUnlockSolutions}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-800 dark:text-amber-200 text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                >
                  Riprova sblocco soluzioni
                </button>
              </div>
            )}
          </div>
        )}

        {/* Real-time AI Personalized Study & Recovery Plan Section directly on the report card */}
        {(allowRecoveryPlanSession || Boolean(activePlanHtml)) && (
          <div className="bg-slate-100 dark:bg-[#0C0F14] border border-[#DCE2EC] dark:border-white/[0.08] p-5 rounded-2xl space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200/90 dark:border-white/[0.07] pb-3">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300">
                <GraduationCap className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <h4 className="text-xs font-semibold text-slate-900 dark:text-[#F3F5F8]">Docenza Tutor: Piano di recupero personalizzato</h4>
              </div>
              {!activePlanHtml && !isEvaluationPending(evaluation) && (!deferSolutionsSession || solutionsReleased) && (
                <button
                  type="button"
                  onClick={async () => {
                    if (generatingPlan) return;
                    recoveryAbortRef.current?.abort();
                    const controller = new AbortController();
                    recoveryAbortRef.current = controller;
                    setGeneratingPlan(true);
                    setRecoveryProgress(null);
                    try {
                      const studentPseudoId = deriveStudentPseudonym(
                        user?.email || user?.displayName || "anonimo",
                        sessionRunId || sessionPin || ""
                      );
                      const { scrubbedAnswers: safeRecoveryAnswers } = scrubAnswersForAi(answers, {
                        fullName: user?.displayName,
                        email: user?.email,
                      });

                      const { requestRecoveryPlan } = await import("../utils/recoveryPlanApi");
                      const planHtml = await requestRecoveryPlan(
                        {
                          tipo: examType === "quiz" ? "Quiz" : "Workbook",
                          sessionPin,
                          sessionId: sessionRunId,
                          studentClass: resolvedStudentClass === UNSPECIFIED_CLASS_LABEL ? "" : resolvedStudentClass,
                          studentPseudoId,
                          studentName: user?.displayName || "",
                          studentEmail: user?.email || "",
                          suggestedGrade: evaluation?.suggestedGrade,
                          studentSelfGrade: studentSelfGrade,
                          evaluation: evaluation,
                          answers: safeRecoveryAnswers,
                          examData: examData,
                        },
                        setRecoveryProgress,
                        controller.signal
                      );

                      if (controller.signal.aborted) return;

                      const clampedPlan = String(planHtml || "").slice(0, 39_500);
                      setActivePlanHtml(clampedPlan);

                      if (activeSubmissionId) {
                        const persistRes = await persistRecoveryPlanToCloud(activeSubmissionId, clampedPlan, {
                          pin: sessionPin,
                          studentEmail: user?.email || "",
                        });
                        if (!persistRes.saved && !controller.signal.aborted) {
                          onInfractionToast("⚠️ Piano generato e visibile qui, ma il salvataggio sul cloud non è riuscito per rete instabile.");
                        }
                      }

                      onReloadHistory();
                    } catch (err: any) {
                      if (err?.name === "AbortError" || controller.signal.aborted) return;
                      console.error("Generazione piano immediato fallita:", err);
                      onAppAlert(`⚠️ Errore di generazione: ${err.message}`);
                    } finally {
                      if (recoveryAbortRef.current === controller) {
                        recoveryAbortRef.current = null;
                        setGeneratingPlan(false);
                        setRecoveryProgress(null);
                      }
                    }
                  }}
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
                      <span>Genera piano di recupero</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {activePlanHtml ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-[#8E9AAE] leading-relaxed">
                  Analisi e piano di consolidamento generati all&apos;istante dall&apos;IA per aiutarti a ripassare gli argomenti più fragili di questa prova:
                </p>
                <div
                  className="text-xs text-slate-800 dark:text-[#D7E0EE] space-y-2 leading-relaxed bg-white dark:bg-[#131820] p-4 border border-[#DCE2EC] dark:border-white/[0.08] rounded-xl"
                  dangerouslySetInnerHTML={{ __html: formatMarkdown(activePlanHtml) }}
                />
              </div>
            ) : (
              <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed py-1">
                {generatingPlan ? (
                  <div className="space-y-1.5">
                    <p className="text-blue-700 dark:text-blue-400 font-mono flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-700 dark:text-blue-400" />
                      {recoveryProgressLabel(recoveryProgress)}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">{recoveryProgressHint(recoveryProgress)}</p>
                    {recoveryProgress && recoveryProgress.position > 0 && (
                      <div className="h-1 w-full max-w-xs bg-slate-100 dark:bg-[#1B222D] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 transition-all duration-700 ease-out"
                          style={{ width: `${recoveryProgressPercent(recoveryProgress)}%` }}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5 border-l border-slate-200/80 dark:border-white/5 pl-3">
                    <p>Vuoi migliorare la tua preparazione o ripassare i punti in cui hai faticato?</p>
                    <p className="text-[11px] text-slate-500">Clicca sul pulsante sopra per generare una diagnosi dettagliata con argomenti mirati di ripasso e compiti di recupero consigliati dal docente tutor virtuale.</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* MCQ Quiz/Workbook detailed correctness recap */}
        {((examData?.multipleChoice && examData.multipleChoice.length > 0) || (examData?.sections && examData.sections.some((s: any) => s.multipleChoice && s.multipleChoice.length > 0))) && (
          <div className="space-y-3.5 pt-2">
            <h4 className="text-xs font-bold tracking-wider text-slate-600 dark:text-slate-400 uppercase">
              Dettaglio Risposte Sezione Multipla:
            </h4>
            <div className="grid grid-cols-1 gap-2.5">
              {collectExamMultipleChoice(examData).map((q: any, iIdx: number) => {
                const hideSol = deferSolutionsSession && !solutionsReleased;
                const sel = evaluateMcSelection(q, answers.mc?.[q.id]);
                const hideDetail = hideSol || !sel.hasCorrectKey;
                const isCorrect = sel.isCorrect;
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
                      {hideSol ? "📝" : !sel.hasCorrectKey ? "🔒" : isCorrect ? "✅" : "❌"}
                    </span>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{iIdx + 1}. {q.question}</p>
                      <QuestionFigure src={examData?.images?.[q.id]} />
                      <p className="mt-1">
                        La tua risposta: <span className="font-mono font-bold bg-white/90 dark:bg-[#131820]/60 px-1.5 py-0.5 rounded">{uAns}</span>
                      </p>
                      {!hideSol && !sel.hasCorrectKey && (
                        <p className="mt-1 text-amber-700 dark:text-amber-300/90 text-[11px]">
                          Chiave di correzione protetta.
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
                          <span><strong className="text-slate-800 dark:text-slate-200">Spiegazione:</strong> {q.explanation}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Detailed open-ended reviews mapping */}
        {examType === "quiz" && (() => {
          const entries = buildSubjectiveReviewEntries(
            collectQuizOpenEnded(examData),
            evaluation?.openEndedDetails || [],
            (id) => String(answers.oe?.[id] ?? ""),
            (d) => d.questionId
          );
          const mcOffset = collectExamMultipleChoice(examData).length;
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
                  const hideActiveSubjectiveFeedback = deferSolutionsSession && !solutionsReleased;
                  const displayAnswer = ansValue === "[VUOTO]" ? "Scena Muta (Risposta non compilata o evasiva)" : ansValue;

                  return (
                    <div key={entry.id || iIdx} className="bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-slate-200/80 dark:border-white/5 rounded-2xl p-4.5 space-y-3">
                      <p className="text-xs font-bold font-mono text-slate-700 dark:text-slate-300">
                        DOMANDA APERTA {mcOffset + iIdx + 1}
                      </p>
                      {entry.question?.question && <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm leading-relaxed">{entry.question.question}</p>}
                      <QuestionFigure src={examData?.images?.[entry.id]} />
                      <div className="p-3 bg-slate-100/80 dark:bg-black/30 text-slate-600 dark:text-slate-400 text-xs italic rounded-xl border border-slate-200/80 dark:border-white/5 line-clamp-3">
                        &ldquo;{displayAnswer}&rdquo;
                      </div>
                      <div className="flex flex-col sm:flex-row gap-4 items-start bg-white dark:bg-[#131820] p-4 rounded-xl border border-[#DCE2EC] dark:border-white/[0.08] text-xs text-slate-800 dark:text-[#D7E0EE]">
                        <div className="flex-1 space-y-1 leading-relaxed">
                          <span className="font-bold text-[10px] uppercase tracking-wider text-blue-700 dark:text-blue-400 block mb-0.5">Analisi Didattica IA</span>
                          <p
                            dangerouslySetInnerHTML={{
                              __html: !hasEvaluation
                                ? "Valutazione in attesa di correzione: la risposta è stata consegnata regolarmente e verrà valutata dal docente."
                                : hideActiveSubjectiveFeedback
                                ? "Commento analitico riservato fino allo sblocco delle soluzioni differite."
                                : formatMarkdown(itemEval.feedback),
                            }}
                          />
                        </div>
                        <div className={`px-3.5 py-2 rounded-xl text-center shrink-0 border font-bold text-sm ${
                          !hasEvaluation
                            ? "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30"
                            : (score ?? 0) >= 6
                            ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20"
                            : "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20"
                        }`}>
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

        {/* Workbook Detailed Fill-in-the-Blank (FIB) / Completamento Review */}
        {examType === "workbook" && collectWorkbookFillInTheBlank(examData).length > 0 && (() => {
          const rootFib = Array.isArray(examData?.fillInTheBlank) ? examData.fillInTheBlank : [];
          const secGroups = (examData?.sections || []).filter(
            (s: any) => Array.isArray(s?.fillInTheBlank) && s.fillInTheBlank.length > 0
          );
          const renderActiveFibList = (fibList: any[]) =>
            fibList.map((fib: any, fIdx: number) => {
              const hideSol = deferSolutionsSession && !solutionsReleased;
              const rawVal: unknown = answers.wbFib?.[fib.id] ?? "";
              const val =
                typeof rawVal === "string"
                  ? rawVal.trim()
                  : Array.isArray(rawVal)
                    ? String(rawVal[0] || "").trim()
                    : "";
              const expected = extractFibExpected(fib);
              const hasExpected = String(expected).trim().length > 0;
              const hideFibDetail = hideSol || !hasExpected;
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
                    {hideSol ? "📝" : !hasExpected ? "🔒" : isCorrect ? "✅" : "❌"}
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
                    <QuestionFigure src={examData?.images?.[fib.id]} />
                    <div className="text-[11px] space-y-0.5">
                      <p className="text-slate-600 dark:text-slate-400">
                        La tua risposta: <span className="font-mono font-bold text-slate-800 dark:text-slate-200 bg-white/90 dark:bg-[#131820]/60 px-1.5 py-0.5 rounded">{val || "Nessuna data"}</span>
                      </p>
                      {!hideFibDetail && !isCorrect && expected && (
                        <p className="text-blue-700 dark:text-blue-400">
                          Risposta attesa / accettata: <span className="font-semibold">{expected}</span>
                        </p>
                      )}
                      {!hideFibDetail && isSynonymAcceptance && (
                        <p className="text-blue-700 dark:text-blue-300 text-[10.5px] italic">
                          💡 Risposta accettata con flessibilità didattica come sinonimo o variante valida del termine atteso ({expected}).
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
                Dettaglio Risposte &amp; Correzioni Singole: Completamento
              </h4>
              <div className="space-y-4">
                {rootFib.length > 0 && (
                  <div className="grid grid-cols-1 gap-2.5">
                    {renderActiveFibList(rootFib)}
                  </div>
                )}
                {secGroups.map((sec: any, sIdx: number) => (
                  <div key={`active-fib-sec-${sIdx}`} className="space-y-3">
                    {secGroups.length > 1 && (
                      <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200/80 dark:border-white/5 pb-1">
                        {sec.title || `Sezione ${sIdx + 1}`}
                      </p>
                    )}
                    <div className="grid grid-cols-1 gap-2.5">
                      {renderActiveFibList(sec.fillInTheBlank || [])}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Workbook detailed reflections reviews mapping */}
        {examType === "workbook" && (() => {
          const rqList = collectWorkbookReflections(examData);
          const entries = buildSubjectiveReviewEntries(
            rqList,
            evaluation?.reflectionDetails || [],
            (id) => String(answers.wbRq?.[id] ?? answers.oe?.[id] ?? ""),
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
                  const hideActiveSubjectiveFeedback = deferSolutionsSession && !solutionsReleased;
                  const displayAnswer = ansValue === "[VUOTO]" ? "Scena Muta (Risposta non compilata o evasiva)" : ansValue;

                  return (
                    <div key={entry.id || iIdx} className="bg-slate-50/80 dark:bg-[#0C0F14]/40 border border-slate-200/80 dark:border-white/5 rounded-2xl p-4.5 space-y-3">
                      <p className="text-xs font-bold font-mono text-slate-700 dark:text-slate-300">
                        RIFLESSIONE CRITICA {iIdx + 1}
                      </p>
                      {entry.question?.question && <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm leading-relaxed">{entry.question.question}</p>}
                      <div className="p-3 bg-slate-100/80 dark:bg-black/30 text-slate-600 dark:text-slate-400 text-xs italic rounded-xl border border-slate-200/80 dark:border-white/5">
                        &ldquo;{displayAnswer}&rdquo;
                      </div>
                      <div className="flex flex-col sm:flex-row gap-4 items-start bg-white dark:bg-[#131820] p-4 rounded-xl border border-[#DCE2EC] dark:border-white/[0.08] text-xs text-slate-800 dark:text-[#D7E0EE]">
                        <div className="flex-1 space-y-1 leading-relaxed">
                          <span className="font-bold text-[10px] uppercase tracking-wider text-blue-700 dark:text-blue-400 block mb-0.5">Analisi Didattica IA</span>
                          <p
                            dangerouslySetInnerHTML={{
                              __html: !hasEvaluation
                                ? "Valutazione in attesa di correzione: la riflessione è stata consegnata regolarmente e verrà valutata dal docente."
                                : hideActiveSubjectiveFeedback
                                ? "Commento analitico riservato fino allo sblocco delle soluzioni differite."
                                : formatMarkdown(itemEval.feedback),
                            }}
                          />
                        </div>
                        <div className={`px-3.5 py-2 rounded-xl text-center shrink-0 border font-bold text-sm ${
                          !hasEvaluation
                            ? "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30"
                            : (score ?? 0) >= 6
                            ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20"
                            : "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20"
                        }`}>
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

        {/* Anti copy violation overview on final report card */}
        <div className="bg-yellow-500/5 border border-yellow-500/25 p-5 rounded-2xl space-y-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          <h4 className="font-display font-medium text-amber-700 dark:text-yellow-400 flex items-center gap-1.5 text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Dati Monitoraggio Integrità Svolgimento
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 font-semibold text-left">
            <p>Uscite dalla pagina: <span className="text-amber-700 dark:text-yellow-400 font-mono font-bold">{behavior.tabSwitches}</span></p>
            <p>Incolla intercettati: <span className="text-amber-700 dark:text-yellow-400 font-mono font-bold">{behavior.pasteAttempts}</span></p>
            <p>Tasti destri disabilitati: <span className="text-amber-700 dark:text-yellow-400 font-mono font-bold">{behavior.rightClicks}</span></p>
          </div>

          {behavior.infractionsLog.length > 0 && (
            <div className="mt-3 pt-3 border-t border-yellow-500/20 space-y-1">
              <p className="text-[10px] font-bold uppercase text-yellow-500">Cronologia Completa Infrazioni:</p>
              <div className="max-h-24 overflow-y-auto space-y-1 pr-1 font-mono text-[10px] text-slate-600 dark:text-slate-400">
                {behavior.infractionsLog.map((inf, i) => (
                  <div key={i} className="flex justify-between border-b border-slate-200/80 dark:border-white/5 py-0.5">
                    <span>• Violazione: {inf.type.replace("_", " ")}{inf.durationSeconds ? ` (${inf.durationSeconds}s fuori app)` : ""}</span>
                    <span>Time: {inf.time}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Database storage confirmation bar & retry action if Cloud save failed */}
        {savingStatus && (
          <div
            className={`p-3 px-4 rounded-xl text-center text-xs font-mono font-semibold select-none tracking-wide ${
              pendingCloudSave
                ? "bg-amber-50 dark:bg-amber-950/50 border border-amber-500/40 text-amber-800 dark:text-amber-200"
                : "bg-slate-50 dark:bg-[#0C0F14]/60 text-slate-600 dark:text-slate-400"
            }`}
          >
            {savingStatus}
          </div>
        )}

        {pendingCloudSave && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-400/40 space-y-3">
            <div className="flex items-start gap-2.5 text-left">
              <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-100 leading-relaxed">
                <p className="font-bold text-amber-700 dark:text-amber-300">Consegna non ancora sincronizzata nel registro docente</p>
                <p className="mt-1">
                  Il tuo voto e tutte le risposte sono già salvati in locale su questo dispositivo. Premi &ldquo;Riprova salvataggio&rdquo; appena torna disponibile il registro, oppure scarica la ricevuta JSON da inviare al docente (non rifarai la prova).
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={retryingCloudSave}
                onClick={onRetryCloudSave}
                className="flex-1 py-3 px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg active:scale-[0.98]"
              >
                <RefreshCw className={`w-4 h-4 ${retryingCloudSave ? "animate-spin" : ""}`} />
                <span>{retryingCloudSave ? "Salvataggio nel registro in corso..." : "Riprova salvataggio"}</span>
              </button>
              {pendingCloudSave.submissionData && pendingCloudSave.docId && (
                <button
                  type="button"
                  onClick={() => {
                    const ok = downloadOfflineSubmissionReceipt(
                      pendingCloudSave.docId!,
                      pendingCloudSave.submissionData!
                    );
                    if (ok) {
                      onInfractionToast("📥 Ricevuta consegna scaricata: consegnala al docente per l'importazione nel registro.");
                    }
                  }}
                  className="flex-1 py-3 px-4 bg-white dark:bg-[#131820] hover:bg-slate-200/80 dark:hover:bg-[#1B222D] border border-amber-400/50 text-amber-800 dark:text-amber-200 font-bold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
                >
                  <Download className="w-4 h-4" />
                  <span>Scarica ricevuta (.json)</span>
                </button>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onRestart}
          className="w-full py-4 bg-slate-100 dark:bg-[#1B222D] text-slate-900 dark:text-white font-bold hover:bg-slate-200 dark:hover:bg-slate-700 rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg active:scale-[0.98]"
        >
          <span>
            {pendingCloudSave ? "Torna alla Home (salvataggio registro ancora in sospeso)" : "Concludi e Torna alla Home"}
          </span>
        </button>
      </div>
    </div>
  );
}
