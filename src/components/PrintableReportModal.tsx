import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, X, ShieldCheck, GraduationCap, Award } from "lucide-react";
import {
  extractBreakdownFromSubmission,
  buildSubjectiveReviewEntries,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  formatItalianDateTime,
  formatMarkdown,
  formatObjectiveScoreLabel,
  formatSelfAssessmentDisplay,
  isSubmissionPendingGrade,
  isValidNumericScore,
  safeParseJson,
  type GradeBreakdownResult,
} from "../utils";
import GradeCalculationReport from "./GradeCalculationReport";
import { getSubmissionBlindCode } from "../utils/privacyPseudonym";
import { resolveSubmissionClass, UNSPECIFIED_CLASS_LABEL } from "../utils/classGrouping";
import { normalizeQuestionImage } from "../utils/googleFormsLink";
import { extractZeroPiiCodeFromEntity, isZeroPiiSubmission } from "../utils/zeroPiiRoster";
import { useDialogFocusTrap } from "../hooks/useDialogFocusTrap";

interface PrintableReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  submission: {
    id?: string;
    Nome?: string;
    Email?: string;
    Tipo?: string;
    Pin?: string;
    Session_Id?: string;
    Pseudo_Id?: string;
    Zero_PII?: boolean;
    PII_Oscurate_Count?: number;
    Convalida_Docente_At?: string;
    Convalida_Docente_Email?: string;
    Timestamp?: string;
    Voto_Suggerito?: string;
    Autovalutazione?: string;
    AntiCopia_TabSwitch?: number;
    AntiCopia_IncollaBloccato?: number;
    AntiCopia_InfractionsLog?: string;
    Full_Evaluation?: string | any;
    Risposte_Studente?: string | any;
    Assigned_Fila?: "A" | "B";
    Oral_Answers_Count?: number;
    Soluzioni_Differite?: boolean;
    [key: string]: any;
  } | null;
  examTitle?: string;
  examImages?: Record<string, string>;
  blindGradingMode?: boolean;
  deferredSolutionsLocked?: boolean;
}

export default function PrintableReportModal({
  isOpen,
  onClose,
  submission,
  examTitle,
  examImages,
  blindGradingMode = false,
  deferredSolutionsLocked = false,
}: PrintableReportModalProps) {
  const [includeRecoveryPlan, setIncludeRecoveryPlan] = useState(true);
  const [includeSignatures, setIncludeSignatures] = useState(true);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useDialogFocusTrap(isOpen, dialogRef, { onEscape: () => onCloseRef.current() });

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("printing-report-modal");
    return () => {
      document.body.classList.remove("printing-report-modal");
    };
  }, [isOpen]);

  const examObj = useMemo(() => safeParseJson(submission?.Domande_Esame), [submission?.Domande_Esame]);
  const breakdown: GradeBreakdownResult | null = useMemo(
    () => (submission ? extractBreakdownFromSubmission(submission) : null),
    [submission]
  );
  const objectiveScoreLabel =
    breakdown?.objectivePart && breakdown.objectivePart.total > 0
      ? formatObjectiveScoreLabel(breakdown.objectivePart.score, breakdown.objectivePart.total)
      : "";

  const figureLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!examObj || typeof examObj !== "object") return map;
    collectExamMultipleChoice(examObj).forEach((q: any, idx: number) => {
      const id = String(q?.id ?? "").trim();
      if (id) map.set(id, `Scelta multipla ${idx + 1}${q?.question ? ` — ${String(q.question).slice(0, 80)}` : ""}`);
    });
    collectWorkbookFillInTheBlank(examObj).forEach((f: any, idx: number) => {
      const id = String(f?.id ?? "").trim();
      if (id) map.set(id, `Completamento ${idx + 1}`);
    });
    collectQuizOpenEnded(examObj).forEach((q: any, idx: number) => {
      const id = String(q?.id ?? "").trim();
      if (id) map.set(id, `Quesito aperto ${idx + 1}${q?.question ? ` — ${String(q.question).slice(0, 80)}` : ""}`);
    });
    collectWorkbookReflections(examObj).forEach((q: any, idx: number) => {
      const id = String(q?.id ?? "").trim();
      if (id) map.set(id, `Riflessione ${idx + 1}${q?.question ? ` — ${String(q.question).slice(0, 80)}` : ""}`);
    });
    return map;
  }, [examObj]);

  if (!isOpen || !submission) return null;

  const blindCode = getSubmissionBlindCode(submission);
  const isZeroPii = isZeroPiiSubmission(submission);
  const zeroPiiCode = extractZeroPiiCodeFromEntity(submission) || blindCode;
  const resolvedClass = resolveSubmissionClass(submission);
  const classDisplay = resolvedClass === UNSPECIFIED_CLASS_LABEL ? "Non specificata" : resolvedClass;
  const displayStudentName = blindGradingMode
    ? `Studente ${blindCode}`
    : (submission.Nome || "Studente");
  const displayStudentEmail = blindGradingMode
    ? "Identità anonimizzata (Correzione in Cieco GDPR)"
    : isZeroPii
      ? `Modalità Pseudonimizzazione · Codice ${zeroPiiCode}`
      : (submission.Email || "N.D.");

  // Parse nested evaluation details safely
  const evaluationObj = safeParseJson(submission.Full_Evaluation);
  const answersObj = safeParseJson(submission.Risposte_Studente);
  const recoveryPlanText = typeof submission.Piano_Recupero === "string" ? submission.Piano_Recupero.trim() : "";
  const canShowRecoveryPlan = Boolean(recoveryPlanText && !deferredSolutionsLocked);
  const isQuiz = String(submission.Tipo || "").toLowerCase() === "quiz";
  const pendingEvaluation = isSubmissionPendingGrade(submission, evaluationObj);
  const subjectiveEntries = buildSubjectiveReviewEntries(
    isQuiz
      ? collectQuizOpenEnded(examObj)
      : collectWorkbookReflections(examObj),
    isQuiz
      ? (evaluationObj?.openEndedDetails || [])
      : (evaluationObj?.reflectionDetails || []),
    (id) => String(
      isQuiz
        ? (answersObj?.oe?.[id] ?? answersObj?.openEnded?.[id] ?? "")
        : (answersObj?.wbRq?.[id] ?? answersObj?.oe?.[id] ?? "")
    ),
    (d) => (isQuiz ? (d?.questionId ?? d?.id) : (d?.id ?? d?.questionId))
  );
  const isTeacherValidated = Boolean(submission.Convalida_Docente_At);
  const isRetouchedByTeacher = Boolean(
    submission.Voto_Originale_IA &&
      String(submission.Voto_Originale_IA).trim() !== "" &&
      String(submission.Voto_Originale_IA).trim() !== String(submission.Voto_Suggerito || "").trim()
  );

  const handlePrint = () => {
    window.print();
  };

  const formattedDate = formatItalianDateTime(submission.Timestamp, "full_no_sec", "N.D.");

  const formattedValidatedDate = submission.Convalida_Docente_At
    ? formatItalianDateTime(submission.Convalida_Docente_At, "full", "") || null
    : null;

  const effectiveExamImages: Record<string, string> | undefined =
    examImages && Object.keys(examImages).length > 0
      ? examImages
      : examObj?.images && typeof examObj.images === "object"
      ? examObj.images
      : undefined;

  const safeExamImages: Array<[string, string]> = effectiveExamImages
    ? Object.entries(effectiveExamImages)
        .map(([qid, src]): [string, string] => [qid, normalizeQuestionImage(src)])
        .filter(([, src]) => Boolean(src))
    : [];

  const tabSwitches = Number(submission.AntiCopia_TabSwitch) || 0;
  const pasteBlocked = Number(submission.AntiCopia_IncollaBloccato) || 0;
  const splitScreens = Number(submission.AntiCopia_SchermoDiviso) || 0;
  const isSecurityClean = tabSwitches === 0 && pasteBlocked === 0 && splitScreens === 0;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scheda di valutazione stampabile"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="printable-report-overlay fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/50 dark:bg-[#080A0E]/85 backdrop-blur-sm overflow-y-auto animate-fadeIn"
    >
      {/* Container */}
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="printable-report-shell bg-white dark:bg-[#131820] border border-[#DCE2EC] dark:border-white/[0.1] rounded-2xl w-full max-w-4xl max-h-[95vh] flex flex-col shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden my-auto outline-none"
      >
        {/* Modal Top Bar (Hidden during actual print) */}
        <div className="print:hidden p-4 bg-slate-100 dark:bg-[#0C0F14] border-b border-[#DCE2EC] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F3F5F8] tracking-tight">Scheda di Valutazione Ufficiale (Formato Stampa / PDF)</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canShowRecoveryPlan && (
              <label className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] text-[11px] text-slate-700 dark:text-[#C6D0DF] flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeRecoveryPlan}
                  onChange={(e) => setIncludeRecoveryPlan(e.target.checked)}
                  className="accent-blue-500 cursor-pointer"
                />
                <span>Piano di Recupero</span>
              </label>
            )}
            <label className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1B222D] border border-[#DCE2EC] dark:border-white/[0.08] text-[11px] text-slate-700 dark:text-[#C6D0DF] flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeSignatures}
                onChange={(e) => setIncludeSignatures(e.target.checked)}
                className="accent-blue-500 cursor-pointer"
              />
              <span>Firme</span>
            </label>
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Stampa o Salva PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi scheda di valutazione"
              title="Chiudi"
              className="p-2 text-slate-600 dark:text-[#8E9AAE] hover:text-slate-900 dark:hover:text-[#F3F5F8] rounded-xl bg-slate-100 dark:bg-[#1B222D] hover:bg-slate-200/80 dark:hover:bg-[#242D3B] border border-[#DCE2EC] dark:border-white/[0.08] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Area - Designed for crisp A4 paper printing */}
        <div className="printable-report-scroll overflow-y-auto p-4 sm:p-8 bg-slate-100 dark:bg-[#0C0F14] text-left print:p-0 print:bg-white print:text-black">
          <div className="max-w-3xl mx-auto bg-white text-slate-900 p-6 sm:p-10 rounded-2xl shadow-xl print:shadow-none print:p-0 print:rounded-none print:max-w-none text-xs font-sans space-y-6">
            {/* School Header */}
            <div className="border-b-2 border-slate-900 pb-4 text-center space-y-1">
              <p className="text-[10px] tracking-widest uppercase font-bold text-slate-600">
                Ministero dell'Istruzione e del Merito
              </p>
              <h1 className="text-lg sm:text-xl font-bold font-serif tracking-tight text-slate-900">
                I.I.S.S. FERRARIS - FERMI
              </h1>
              <p className="text-[11px] font-semibold text-slate-700 uppercase tracking-wider">
                Scheda di Valutazione Formativa e Resoconto della Verifica
              </p>
            </div>

            {/* General Info Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
              <div>
                <span className="text-[9px] uppercase font-bold text-slate-500 block">Studente / Candidato</span>
                <span className="text-xs font-bold text-slate-900 block">{displayStudentName}</span>
              </div>
              <div>
                <span className="text-[9px] uppercase font-bold text-slate-500 block">Classe / Sezione</span>
                <span className="text-xs font-mono font-bold text-slate-900 block">{classDisplay}</span>
              </div>
              <div>
                <span className="text-[9px] uppercase font-bold text-slate-500 block">
                  {blindGradingMode
                    ? "Modalità Privacy"
                    : isZeroPii
                      ? "Identificativo Pseudonimizzazione"
                      : "Email Istituzionale"}
                </span>
                <span className="text-xs font-mono text-slate-700 block truncate">{displayStudentEmail}</span>
              </div>
              <div>
                <span className="text-[9px] uppercase font-bold text-slate-500 block">Materia / Titolo</span>
                <span className="text-xs font-semibold text-slate-800 block truncate">
                  {examTitle || submission.Tipo || "Verifica"}
                  {submission.Assigned_Fila ? ` · Fila ${submission.Assigned_Fila}` : ""}
                </span>
              </div>
              <div>
                <span className="text-[9px] uppercase font-bold text-slate-500 block">Data e Ora Consegna</span>
                <span className="text-xs font-semibold text-slate-800 block">
                  {formattedDate}
                  {deferredSolutionsLocked ? " · Soluzioni differite" : ""}
                </span>
              </div>
            </div>

            {/* Grade & Metacognitive Banner */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 print-break-avoid">
              <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between sm:col-span-2">
                <div>
                  <span className="text-[10px] uppercase font-bold text-blue-900 tracking-wider block">
                    {isTeacherValidated
                      ? "Voto Convalidato dal Docente (Scala Docimologica Decimale)"
                      : "Voto della Prova (Scala Docimologica Decimale)"}
                  </span>
                  <div className="flex flex-wrap items-baseline gap-2 mt-1">
                    <span className="text-3xl font-black text-blue-800 font-serif">
                      {pendingEvaluation ? "N.V." : submission.Voto_Suggerito || "N.D."}
                    </span>
                    {!pendingEvaluation &&
                      submission.Voto_Suggerito &&
                      !String(submission.Voto_Suggerito).includes("(") &&
                      !String(submission.Voto_Suggerito).includes("/10") &&
                      !String(submission.Voto_Suggerito).includes("/ 10") && (
                        <span className="text-xs text-blue-900 font-semibold">/ 10</span>
                      )}
                    {!deferredSolutionsLocked && objectiveScoreLabel && (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-white text-blue-900 border border-blue-200">
                        Quesiti giusti: {objectiveScoreLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-blue-900/90 mt-1">
                    {pendingEvaluation
                      ? evaluationObj?.aiOpenGradingDisabled
                        ? "Modalità Senza IA (D.M. 215/2026): risposte aperte riservate alla valutazione manuale del docente."
                        : "Valutazione sospesa: nessun voto assegnato finché le domande aperte non saranno corrette."
                      : isRetouchedByTeacher
                      ? `Voto rettificato dal docente (proposta originale IA: ${submission.Voto_Originale_IA}).`
                      : isTeacherValidated
                      ? "Valutazione verificata e convalidata ufficialmente dal docente."
                      : evaluationObj?.aiOpenGradingDisabled
                      ? "Calcolo oggettivo deterministico (modalità Senza IA — D.M. 215/2026)."
                      : "Proposta di bozza non vincolante: richiede verifica e convalida esplicita del docente."}
                  </p>
                </div>
                <Award className="w-12 h-12 text-blue-600/35 shrink-0" />
              </div>

              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-amber-900 tracking-wider block">
                  Autovalutazione
                </span>
                {(() => {
                  const selfDisp = formatSelfAssessmentDisplay(submission.Autovalutazione, { emptyLabel: "N.D." });
                  const baseVal = selfDisp.isNumeric ? selfDisp.text.replace(/\/10$/, "") : selfDisp.text;
                  return (
                    <div className="flex items-baseline gap-1 mt-1">
                      <span
                        className={
                          selfDisp.isNumeric || !submission.Autovalutazione
                            ? "text-2xl font-bold text-amber-800"
                            : "text-xs font-semibold text-amber-900 leading-snug"
                        }
                      >
                        {baseVal}
                      </span>
                      {selfDisp.isNumeric && <span className="text-xs text-amber-800">/ 10</span>}
                    </div>
                  );
                })()}
                <p className="text-[10px] text-amber-800 mt-1">
                  Stima formulata dall'alunno prima della pubblicazione del voto.
                </p>
              </div>
            </div>

            {/* Detailed Grade Composition & Calculation Breakdown (masked when deferred solutions locked) */}
            {deferredSolutionsLocked ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                <p className="font-bold uppercase tracking-wider text-[10px]">
                  Rilascio Differito delle Soluzioni Attivo
                </p>
                <p className="text-[11px]">
                  Il dettaglio analitico per singolo quesito, gli errori oggettivi e le spiegazioni saranno consultabili dopo la pubblicazione delle soluzioni da parte del docente.
                </p>
              </div>
            ) : breakdown ? (
              <GradeCalculationReport breakdown={breakdown} isPrintMode={true} />
            ) : null}

            {/* Qualitative Feedback Sections */}
            <div className="space-y-4">
              {/* Overall Feedback */}
              {(evaluationObj?.overallFeedback || evaluationObj?.openEndedEvaluation || submission.Feedback_Generale) && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                    <span>📋 Giudizio Didattico Complessivo & Analisi Metacognitiva</span>
                  </h3>
                  <div
                    className="text-xs text-slate-700 leading-relaxed space-y-1.5 [&_strong]:text-slate-900 [&_strong]:font-bold"
                    dangerouslySetInnerHTML={{
                      __html: formatMarkdown(
                        String(
                          evaluationObj?.overallFeedback ||
                            evaluationObj?.openEndedEvaluation ||
                            submission.Feedback_Generale ||
                            ""
                        ),
                        "print"
                      ),
                    }}
                  />
                </div>
              )}

              {/* Main Errors / Remediation focus (masked when deferred solutions locked) */}
              {!deferredSolutionsLocked && (evaluationObj?.mainErrors || submission.Errori_Principali) && (
                <div className="p-4 bg-red-50/60 border border-red-200 rounded-xl space-y-1">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-red-900 flex items-center gap-1.5">
                    <span>⚠️ Nodi Concettuali da Consolidare</span>
                  </h3>
                  <div
                    className="text-xs text-red-950 leading-relaxed space-y-1 [&_strong]:font-bold"
                    dangerouslySetInnerHTML={{
                      __html: formatMarkdown(
                        String(evaluationObj?.mainErrors || submission.Errori_Principali || ""),
                        "print"
                      ),
                    }}
                  />
                </div>
              )}

              {/* Details of reflections or open-ended answers: every question is
                  listed, including those still waiting for an AI evaluation. */}
              {subjectiveEntries.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Dettaglio Valutazione Quesiti Aperti e Argomentazioni:
                  </h3>
                  <div className="space-y-2">
                    {subjectiveEntries.map((entry, idx) => {
                      const hasValidScore = Boolean(entry.detail && isValidNumericScore(entry.detail.score));
                      const formattedScore = hasValidScore
                        ? String(entry.detail.score).trim().replace(",", ".")
                        : null;
                      return (
                      <div key={entry.id || idx} className="p-3 bg-white border border-slate-200 rounded-xl space-y-1 print-break-avoid">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                          <span>{isQuiz ? `Quesito Aperto ${idx + 1}` : `Riflessione Critica ${idx + 1}`}</span>
                          <span className={`px-2 py-0.5 rounded font-mono ${hasValidScore ? "bg-blue-50 text-blue-800 border border-blue-200" : "bg-amber-100 text-amber-800"}`}>
                            Punteggio: {hasValidScore ? `${formattedScore}/10` : "N.V. (in attesa)"}
                          </span>
                        </div>
                        {entry.question?.question && (
                          <p className="text-slate-900 text-[11px] font-semibold leading-relaxed">{entry.question.question}</p>
                        )}
                        <p className="text-slate-700 text-[11px] leading-relaxed italic">
                          Risposta: &ldquo;{entry.answer === "[VUOTO]" ? "[Nessuna risposta valida]" : (entry.answer || "Assente")}&rdquo;
                        </p>
                        {hasValidScore && deferredSolutionsLocked ? (
                          <p className="text-slate-600 text-[11px] leading-relaxed italic">
                            Commento analitico riservato fino allo sblocco delle soluzioni differite.
                          </p>
                        ) : hasValidScore && entry.detail?.feedback ? (
                          <div
                            className="text-slate-700 text-[11px] leading-relaxed [&_strong]:text-slate-900 [&_strong]:font-bold"
                            dangerouslySetInnerHTML={{
                              __html: formatMarkdown(String(entry.detail.feedback), "print"),
                            }}
                          />
                        ) : (
                          <p className="text-slate-700 text-[11px] leading-relaxed">
                            {hasValidScore
                              ? "Valutazione registrata senza note aggiuntive."
                              : evaluationObj?.aiOpenGradingDisabled
                              ? "Risposta consegnata e riservata alla correzione manuale del docente (modalità Senza IA — D.M. 215/2026)."
                              : "Valutazione IA non disponibile: la risposta è stata consegnata e richiede la correzione del docente."}
                          </p>
                        )}
                      </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Personalized Recovery Plan (when available, unlocked, and toggled on) */}
            {canShowRecoveryPlan && includeRecoveryPlan && (
              <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-xl space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                  <span>🧭 Piano di Studio e Recupero Personalizzato</span>
                </h3>
                <div
                  className="text-xs text-slate-800 leading-relaxed space-y-1.5 [&_h3]:text-xs [&_h3]:font-bold [&_h3]:text-blue-950 [&_h3]:mt-2 [&_strong]:text-slate-900 [&_strong]:font-bold [&_ul]:list-disc [&_ul]:pl-5"
                  dangerouslySetInnerHTML={{
                    __html: formatMarkdown(recoveryPlanText, "print"),
                  }}
                />
              </div>
            )}

            {/* Figure della prova */}
            {safeExamImages.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Figure della Prova
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {safeExamImages.map(([qid, src]) => {
                    const caption = figureLabelMap.get(qid) || `Figura ${qid}`;
                    return (
                      <div key={qid} className="border border-slate-200 rounded-xl p-2 bg-white space-y-1.5 print-break-avoid">
                        <img src={src} alt={caption} decoding="async" referrerPolicy="no-referrer" className="max-h-48 w-auto max-w-full object-contain mx-auto" />
                        <p className="text-[10px] text-slate-600 text-center font-medium truncate" title={caption}>
                          {caption}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Anti-Cheat & Regularity Section */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between print-break-avoid">
              <div className="flex items-center gap-2">
                <ShieldCheck className={`w-4 h-4 ${isSecurityClean ? "text-blue-600" : "text-amber-600"}`} />
                <span className="text-[11px] font-semibold text-slate-800">
                  Verifica di Conformità e Integrità Sessione:
                </span>
                <span className="text-[11px] text-slate-600">
                  {isSecurityClean
                    ? "Regolare (nessuna anomalia rilevata dal sistema durante la prova)"
                    : `Segnalazioni registrate: ${tabSwitches} uscite dalla scheda, ${pasteBlocked} tentativi di incolla${splitScreens > 0 ? `, ${splitScreens} schermo diviso` : ""}`}
                </span>
              </div>
              <span className="text-[10px] font-mono text-slate-500">
                PIN: {submission.Pin || "N.D."}
              </span>
            </div>

            {/* Signatures Footer */}
            {includeSignatures && (
              <div className="pt-8 border-t border-slate-300 grid grid-cols-3 gap-6 text-center print-break-avoid">
                <div className="space-y-8">
                  <p className="text-[10px] uppercase font-bold text-slate-600">Firma dell'Alunno</p>
                  <div className="border-b border-dotted border-slate-400 w-3/4 mx-auto"></div>
                </div>
                <div className="space-y-8">
                  <p className="text-[10px] uppercase font-bold text-slate-600">Firma del Docente</p>
                  <div className="border-b border-dotted border-slate-400 w-3/4 mx-auto"></div>
                </div>
                <div className="space-y-8">
                  <p className="text-[10px] uppercase font-bold text-slate-600">Presa Visione Genitore / Tutore</p>
                  <div className="border-b border-dotted border-slate-400 w-3/4 mx-auto"></div>
                </div>
              </div>
            )}

            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[10px] text-slate-600 flex flex-wrap items-center justify-between gap-2 print-break-avoid">
              <span>
                Pseudonimo IA: <b className="font-mono">{blindCode}</b> · PII filtrate dal prompt:{" "}
                <b>{Number(submission.PII_Oscurate_Count || 0)}</b>
                {Number(submission.Oral_Answers_Count || 0) > 0 && (
                  <> · Risposte orali BES: <b>{Number(submission.Oral_Answers_Count)}</b></>
                )}
              </span>
              <span>
                {submission.Convalida_Docente_At
                  ? formattedValidatedDate
                    ? `Convalidato dal docente il ${formattedValidatedDate}`
                    : "Convalidato ufficialmente dal docente"
                  : evaluationObj?.aiOpenGradingDisabled
                  ? "Modalità Senza IA (Solo Docente · D.M. 215/2026)"
                  : "Proposta di bozza IA · In attesa di convalida docente (D.M. 215/2026)"}
              </span>
            </div>

            <p className="text-[8px] text-slate-400 text-center uppercase tracking-widest">
              Documento generato mediante la piattaforma Educational Architect • Conformità D.M. 215/2026 &amp; Valutazione Formativa Human-in-the-Loop
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined" && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
