import { dbFirestore, getAuthHeaders } from "../firebase";
import {
  auditSubjectiveEvaluation,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  computeGradeBreakdown,
  detectGibberish,
  evaluateMcSelection,
  extractFibExpected,
  fibWeightedScore,
  formatSelfAssessmentDisplay,
  isFibAnswerCorrect,
  mcWeightedScore,
  safeParseJson,
} from "../utils";
import { restoreExamFromTeacherSources } from "./examSecurity";
import { deriveStudentPseudonym, scrubAnswersForAi } from "./privacyPseudonym";
import { resolveSubmissionClass } from "./classGrouping";
import { serializeBoundedJson } from "./submissionSerialization";
import { fetchWithAuthRetry } from "./networkResilience";
import { extractZeroPiiCodeFromEntity } from "./zeroPiiRoster";
import type { ExamLibraryItem } from "./examLibrary";
import type { SavedSubmission } from "../types";

export interface RecalculateSingleSubmissionParams {
  sub: SavedSubmission;
  submissions: SavedSubmission[];
  library: ExamLibraryItem[];
  options?: { silent?: boolean };
  signal?: AbortSignal;
  requestAiReevaluation?: (
    body: any,
    onQueueUpdate?: (info: { status: string; position?: number }) => void,
    signal?: AbortSignal
  ) => Promise<any>;
  persistSubmissionPatch: (docId: string, patch: Record<string, any>, timeoutMsg: string) => Promise<void>;
  showNotify: (type: "success" | "error", message: string, durationMs?: number) => void;
}

export async function recalculateSingleSubmissionOnDemand(
  params: RecalculateSingleSubmissionParams
): Promise<{ grade: string; updatedSub: SavedSubmission }> {
  const { sub, submissions, library, options, signal, persistSubmissionPatch, showNotify } = params;
  const requestAiReevaluation =
    params.requestAiReevaluation ??
    (async (
      body: any,
      onQueueUpdate?: (info: { status: string; position?: number }) => void,
      abortSig?: AbortSignal
    ) => {
      const mod = await import("./teacherAiReeval");
      return mod.requestAiReevaluation(body, onQueueUpdate, abortSig);
    });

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
          correctChoice: sel.correctText || "",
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
        punteggioMC: correctCount,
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
          evalObj.mainErrors = `Errori riscontrati nella prova a scelta multipla (${wrongQuestions.length} su ${mcList.length}): ${wrongQuestions.map((w) => `Domanda ${w.number}: "${w.question}"`).join(", ")}.`;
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
        deriveStudentPseudonym(sub.Email || sub.id || sub.Nome || "anonimo", sub.Session_Id || sub.Pin || "");
      const { scrubbedAnswers: aiSafeQuizAnswers } = scrubAnswersForAi(sanitizedAnswers, {
        fullName: sub.Nome,
        email: sub.Email,
      });

      const evaluation = await requestAiReevaluation(
        {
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
            autovalutazione: sub.Autovalutazione || "",
          },
        },
        (qInfo) => {
          if (!options?.silent && qInfo.status === "pending" && qInfo.position) {
            showNotify("success", `⏳ Ricalcolo in coda (posizione ${qInfo.position})...`, 3500);
          }
        },
        signal
      );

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
        punteggioMC: correctCount,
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
        punteggioMC: correctMc,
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
      evalObj.overallFeedback =
        wbMcList.length > 0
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
        deriveStudentPseudonym(sub.Email || sub.id || sub.Nome || "anonimo", sub.Session_Id || sub.Pin || "");
      const { scrubbedAnswers: aiSafeWbAnswers } = scrubAnswersForAi(sanitizedAnswers, {
        fullName: sub.Nome,
        email: sub.Email,
      });

      const evaluation = await requestAiReevaluation(
        {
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
            autovalutazione: sub.Autovalutazione || "",
          },
        },
        (qInfo) => {
          if (!options?.silent && qInfo.status === "pending" && qInfo.position) {
            showNotify("success", `⏳ Ricalcolo in coda (posizione ${qInfo.position})...`, 3500);
          }
        },
        signal
      );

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
        punteggioMC: correctMc,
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
    Feedback_Generale: clampStr(typeof newFeedback === "string" ? newFeedback : "", 95_000),
  };
  if (updatedPunteggioMC !== undefined) {
    updatePayload.Punteggio_MC = updatedPunteggioMC;
  }
  if (updatedPunteggioFIB !== undefined) {
    updatePayload.Punteggio_FIB = updatedPunteggioFIB;
  }

  await persistSubmissionPatch(sub.id, updatePayload, "Timeout durante il salvataggio del voto ricalcolato.");

  const updatedSub = { ...sub, ...updatePayload };
  return { grade: String(updatePayload.Voto_Suggerito || "N.V."), updatedSub };
}
