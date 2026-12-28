import { doc, getDoc, setDoc } from "firebase/firestore";
import {
  dbFirestore,
  isFirestoreQuotaExceededError,
  OperationType,
  reportFirestoreError,
} from "../firebase";
import {
  auditSubjectiveEvaluation,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookReflections,
  isEvaluationPending,
} from "../utils";
import { buildDeterministicSubmissionDocId } from "./examExpiryGrading";
import { deriveStudentPseudonym } from "./privacyPseudonym";
import { normalizeClassLabel } from "./classGrouping";
import {
  loadScopedStudentClass,
  removeStudentScopedStorageItem,
  saveStudentScopedStorageItem,
} from "./clientStorage";
import { serializeBoundedJson, serializeExamForSubmission } from "./submissionSerialization";
import {
  fetchWithTimeout,
  isRequestTimeoutError,
  isTransientProxyStatus,
  parseRetryAfterMs,
  withPromiseTimeout,
} from "./networkResilience";
import type { Evaluation } from "../types";

export function buildStudentEvaluationPrompt(examType: "quiz" | "workbook"): string {
  if (examType === "quiz") {
    return `Sei un docente di scuola secondaria di secondo grado: incoraggiante e attento ai contenuti, senza rigidità burocratica. Devi correggere le domande aperte di un quiz (valutazione rigorosamente anonima).

      Valuta SOLO le risposte alle DOMANDE APERTE dello studente. La sufficienza consiste in 6/10.
      Atteggiamento pedagogico: Dai priorità a ciò che lo studente SA, non a ciò che manca. Ricerca sempre il nucleo valido della risposta anche quando è formulato in modo impreciso, e valorizzalo esplicitamente nel feedback. Sottolinea i punti da migliorare come occasioni di crescita, non come errori da penalizzare. Tono costruttivo, chiaro e motivante, mai derisorio né punitivo.

      Regole per i punteggi:
      - 0: risposta in bianco, "[VUOTO]", "non lo so" o ammissione di non aver studiato l'argomento.
      - 3-4: risposta parzialmente pertinente ma molto superficiale, con qualche spunto recuperabile. Se ci sono elementi corretti, non scendere sotto il 3.
      - 5: la risposta sfiora il concetto richiesto ma presenta imprecisioni o lacune importanti (quasi sufficiente).
      - 6: la risposta contiene gli elementi essenziali corretti, anche se esposti in modo molto basico (sufficiente).
      - 7-8: comprensione chiara, buona terminologia e dettaglio adeguato.
      - 9-10: esposizione ricca, approfondimenti originali e piena padronanza.

      Criteri di equità da applicare sempre:
      - Non penalizzare la forma, l'ortografia o la lunghezza: valuta il merito del contenuto. Una risposta breve ma corretta vale più di una lunga ma generica.
      - Non richiedere informazioni non presenti nel testo della domanda o che lo studente non poteva conoscere.
      - Se la risposta è parzialmente corretta, assegna il punteggio corrispondente a ciò che ha dimostrato di sapere, non un massimo teorico.
      - In caso di dubbio sul livello raggiunto, scegli il punteggio più favorevole che resta comunque coerente con quanto scritto.
      - Valuta il contenuto reale della risposta: una risposta scritta ma superficiale o lacunosa deve ricevere il voto che merita, senza voti minimi garantiti.

      IMPORTANTE: Fornisci per ogni domanda un feedback estremamente SINTETICO E CONCISO (massimo 2-3 frasi) in italiano impeccabile. Inizia sempre riconoscendo un punto di forza della risposta, poi suggerisci un miglioramento concreto. Rivolgiti direttamente allo studente (ad es. "Hai colto bene il punto...", "Per approfondire potresti...").`;
  }
  return `Sei un docente di scuola secondaria di secondo grado: empatico, incoraggiante, ma rigoroso sulla qualità dell'impegno. Devi correggere un quaderno/workbook di riflessione critica (valutazione rigorosamente anonima).
      
      Valuta le riflessioni assegnando punteggi da 0 a 10 per ciascuna. L'obiettivo è stimolare lo spirito critico.
      Atteggiamento pedagogico: Fai da guida incoraggiante. Valorizza sempre chi si mette in gioco e segnala le riflessioni sbrigative come occasione di crescita, non come colpa. Non penalizzare mai la forma o la lunghezza: una risposta breve ma ragionata vale più di una lunga ma generica.
      
      Regole di valutazione:
      - Se la risposta è breve, verifica se sia un concentrato di verità o se manchi profondità, e assegnale il voto reale che merita.
      - Assegna 0 per "[VUOTO]", "non lo so" o chi non ha affrontato l'argomento.
      - Dai valutazioni elevate (8-10) a chi elabora vere argomentazioni personali collegandole con la propria esperienza e la realtà, mostrando aver elaborato interiormente l'oggetto di studio.
      
      IMPORTANTE: Fornisci per ogni risposta un feedback SINTETICO E CONCISO (massimo 2-3 frasi) in un italiano colloquiale ma corretto, parlando direttamente al discente ("Hai riflettuto bene su questo..."). Questo è essenziale per ragioni tecniche del sistema.`;
}

export interface PersistEvaluatedSubmissionParams {
  rescue: any;
  finalEval: Evaluation;
  user: any;
  sharedPcActive: boolean;
  isZeroPiiUser: boolean;
  zeroPiiCode: string;
  zeroPiiSessionActive: boolean;
  assignedFila?: "A" | "B";
  resolvedStudentClass: string;
  mcOptionOrder: Record<string, number[]>;
  deferSolutionsSession: boolean;
  solutionsReleased: boolean;
  allowRecoveryPlanSession: boolean;
  sessionPin: string;
  clearDraft: (pin: string) => void;
  getMcOrderStorageKey: (pin: string, runId: string) => string;
  sendStudentRelayRequest: (
    url: string,
    init: RequestInit,
    timeoutMs?: number,
    pinOverride?: string
  ) => Promise<Response>;
  markFirestoreLiveQuotaExceeded: () => void;
  onSyncSubmitted: (override: any) => void;
  setDeferSolutionsSession: (v: boolean) => void;
  setSolutionsReleased: (v: boolean) => void;
  setRetryingCloudSave: (v: boolean) => void;
  setSavingStatus: (msg: string) => void;
  setPendingCloudSave: (next: any) => void;
  setActiveSubmissionId: (id: string) => void;
}

export async function persistEvaluatedSubmissionToCloudOnDemand(
  params: PersistEvaluatedSubmissionParams
): Promise<boolean> {
  const {
    rescue,
    finalEval,
    user,
    sharedPcActive,
    isZeroPiiUser,
    zeroPiiCode,
    zeroPiiSessionActive,
    assignedFila,
    resolvedStudentClass,
    mcOptionOrder,
    deferSolutionsSession,
    solutionsReleased,
    allowRecoveryPlanSession,
    sessionPin,
    clearDraft,
    getMcOrderStorageKey,
    sendStudentRelayRequest,
    markFirestoreLiveQuotaExceeded,
    onSyncSubmitted,
    setDeferSolutionsSession,
    setSolutionsReleased,
    setRetryingCloudSave,
    setSavingStatus,
    setPendingCloudSave,
    setActiveSubmissionId,
  } = params;

  const upgradedRescue = {
    ...rescue,
    completedEval: finalEval,
    savedAt: Date.now(),
  };
  if (!upgradedRescue.fallbackDocId) {
    upgradedRescue.fallbackDocId = `sub_local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }
  try {
    saveStudentScopedStorageItem("active_eval_rescue", JSON.stringify(upgradedRescue), sharedPcActive);
  } catch {}

  const cleanupLocalAfterCloudSave = () => {
    clearDraft(upgradedRescue.sessionPin);
    removeStudentScopedStorageItem("active_eval_rescue", sharedPcActive);
    try {
      removeStudentScopedStorageItem("active_student_session", sharedPcActive);
      if (upgradedRescue.sessionPin) {
        removeStudentScopedStorageItem(
          getMcOrderStorageKey(upgradedRescue.sessionPin, upgradedRescue.sessionRunId || ""),
          sharedPcActive
        );
      }
    } catch {}
  };

  setRetryingCloudSave(true);
  setSavingStatus("Registrazione dei risultati nel registro elettronico...");
  let builtDocId = "";
  let builtSubmissionData: Record<string, any> | undefined;
  try {
    const timestamp = new Date().toISOString();
    const cleanStr = (val: any, maxLen: number) => {
      const s = val === undefined || val === null ? "" : String(val);
      return s.length > maxLen ? s.slice(0, maxLen) : s;
    };
    const cleanInt = (val: any, maxVal: number) =>
      Math.min(maxVal, Math.max(0, Math.round(Number(val) || 0)));
    const cleanNum = (val: any) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.min(1000, Math.max(0, n)) : 0;
    };

    const resolvedPseudoId = cleanStr(
      isZeroPiiUser && zeroPiiCode
        ? zeroPiiCode
        : upgradedRescue.studentPseudoId ||
            upgradedRescue.payload?.studentPseudoId ||
            deriveStudentPseudonym(
              user?.email || user?.displayName || "anonimo",
              upgradedRescue.sessionRunId || upgradedRescue.sessionPin || ""
            ),
      64
    );

    const resolvedFila =
      upgradedRescue.assignedFila === "A" || upgradedRescue.assignedFila === "B"
        ? upgradedRescue.assignedFila
        : assignedFila === "A" || assignedFila === "B"
        ? assignedFila
        : undefined;
    const rawEffectiveClass =
      normalizeClassLabel(upgradedRescue.studentClass) ||
      resolvedStudentClass ||
      normalizeClassLabel(loadScopedStudentClass(user?.email, undefined, undefined, sharedPcActive)) ||
      "NON SPEC.";
    const effectiveClass = cleanStr(
      rawEffectiveClass.length >= 2 ? rawEffectiveClass : "NON SPEC.",
      40
    );
    const mcOrderObj =
      upgradedRescue.mcOptionOrder && Object.keys(upgradedRescue.mcOptionOrder).length > 0
        ? upgradedRescue.mcOptionOrder
        : mcOptionOrder || {};
    const effectiveDeferredLock =
      Boolean(finalEval.deferredSolutionsLocked) ||
      ((Boolean(upgradedRescue.deferSolutions) || deferSolutionsSession) && !solutionsReleased);
    if (finalEval.deferredSolutionsLocked && !deferSolutionsSession) {
      setDeferSolutionsSession(true);
      setSolutionsReleased(false);
    }

    const fullEvalJson = (() => {
      const s = serializeBoundedJson(finalEval, 290_000, {});
      if (s !== "{}") return s;
      const { gradeBreakdown: _gb, ...slimmer } = (finalEval || {}) as any;
      return serializeBoundedJson(slimmer, 290_000, {
        suggestedGrade: cleanStr(finalEval?.suggestedGrade, 40),
        evaluationMode: (finalEval as any)?.evaluationMode || "ai",
      });
    })();

    const submissionData: any = {
      Timestamp: cleanStr(timestamp, 64),
      Docente_Email: cleanStr(upgradedRescue.teacherEmail, 200),
      Tipo: upgradedRescue.examType === "quiz" ? "Quiz" : "Workbook",
      Pin: cleanStr(upgradedRescue.sessionPin, 40),
      Classe: effectiveClass,
      Session_Id: cleanStr(upgradedRescue.sessionRunId, 128),
      Session_Titolo: cleanStr(upgradedRescue.examTitle, 300),
      Nome: cleanStr(user?.displayName || "Studente", 200),
      Email: cleanStr(user?.email || "scuola.utente@scuola.it", 200),
      Pseudo_Id: resolvedPseudoId,
      PII_Oscurate_Count: cleanInt(upgradedRescue.piiRedactionsCount ?? 0, 10000),
      Voto_Suggerito: cleanStr(finalEval.suggestedGrade || "N.V.", 40),
      Autovalutazione: cleanStr(upgradedRescue.studentSelfGrade, 2000),
      AntiCopia_TabSwitch: cleanInt(upgradedRescue.behavior?.tabSwitches || 0, 10000),
      AntiCopia_IncollaBloccato: cleanInt(upgradedRescue.behavior?.pasteAttempts || 0, 10000),
      AntiCopia_SchermoDiviso: cleanInt(upgradedRescue.behavior?.splitScreenAttempts || 0, 10000),
      AntiCopia_InfractionsLog: serializeBoundedJson(
        upgradedRescue.behavior?.infractionsLog || [],
        95_000,
        []
      ),
      Full_Evaluation: fullEvalJson,
      Risposte_Studente: serializeBoundedJson(upgradedRescue.answers || {}, 240_000, {}),
      Domande_Esame: serializeExamForSubmission(upgradedRescue.examData),
      Soluzioni_Differite: effectiveDeferredLock,
      Piano_Recupero_Abilitato: Boolean(upgradedRescue.allowRecoveryPlan ?? allowRecoveryPlanSession),
      ...(isZeroPiiUser || zeroPiiSessionActive ? { Zero_PII: true } : {}),
      ...(resolvedFila ? { Assigned_Fila: resolvedFila } : {}),
      ...(Object.keys(mcOrderObj).length > 0
        ? { MC_Order: serializeBoundedJson(mcOrderObj, 39_000, {}) }
        : {}),
    };

    if (upgradedRescue.examType === "quiz") {
      submissionData.Punteggio_MC = cleanNum(upgradedRescue.calculatedMCScore);
      submissionData.Errori_Principali = cleanStr(finalEval.mainErrors, 95_000);
      submissionData.Feedback_Generale = cleanStr(finalEval.openEndedEvaluation, 95_000);
    } else {
      submissionData.Punteggio_FIB = cleanNum(upgradedRescue.calculatedFIBScore);
      if (
        upgradedRescue.calculatedMCScore !== undefined &&
        collectExamMultipleChoice(upgradedRescue.examData).length > 0
      ) {
        submissionData.Punteggio_MC = cleanNum(upgradedRescue.calculatedMCScore);
      }
      submissionData.Feedback_Generale = cleanStr(finalEval.overallFeedback, 95_000);
    }

    const targetDocId = buildDeterministicSubmissionDocId(
      upgradedRescue.sessionRunId,
      resolvedPseudoId,
      upgradedRescue.fallbackDocId
    );
    builtDocId = targetDocId;
    builtSubmissionData = submissionData;

    let savedDocId = "";
    let lastSaveErr: any = null;

    if (dbFirestore) {
      const targetRef = doc(dbFirestore, "valutazioni", targetDocId);
      const MAX_SAVE_ATTEMPTS = 2;
      const SAVE_TIMEOUT_MS = 10_000;

      for (let attempt = 1; attempt <= MAX_SAVE_ATTEMPTS; attempt++) {
        if (attempt > 1) {
          setSavingStatus(
            `Connessione lenta: nuovo tentativo di salvataggio nel registro (${attempt}/${MAX_SAVE_ATTEMPTS})...`
          );
          await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
        try {
          await withPromiseTimeout(
            setDoc(targetRef, submissionData),
            SAVE_TIMEOUT_MS,
            "Timeout salvataggio nel registro docente."
          );
          savedDocId = targetDocId;
          break;
        } catch (detErr: any) {
          lastSaveErr = detErr;
          const errCode = String(detErr?.code || "");
          if (errCode === "permission-denied") {
            const existingSnap = await withPromiseTimeout(
              getDoc(targetRef),
              6_000,
              "Timeout verifica consegna esistente."
            ).catch(() => null);
            if (existingSnap?.exists()) {
              savedDocId = targetDocId;
              break;
            }
            break;
          }
          if (
            isFirestoreQuotaExceededError(detErr) ||
            isRequestTimeoutError(detErr) ||
            errCode === "unavailable" ||
            errCode === "invalid-argument"
          ) {
            break;
          }
        }
      }
    }

    if (!savedDocId && !isFirestoreQuotaExceededError(lastSaveErr)) {
      try {
        setSavingStatus("Salvataggio alternativo nel registro tramite canale sicuro HTTPS...");
        const savePin = sessionPin || String(submissionData.Pin || "");
        const restResp = await sendStudentRelayRequest(
          "/api/submissions/save",
          {
            method: "POST",
            body: JSON.stringify({ docId: targetDocId, submissionData }),
          },
          15_000,
          savePin
        );
        if (restResp.ok) {
          const restData = await restResp.json().catch(() => ({}));
          savedDocId = String(restData?.savedDocId || targetDocId);
        } else {
          const restErrData = await restResp.json().catch(() => ({}));
          const restErrMsg = typeof restErrData?.error === "string" ? restErrData.error.trim() : "";
          if (restResp.status === 429 && /quota/i.test(restErrMsg)) {
            markFirestoreLiveQuotaExceeded();
            lastSaveErr = new Error(restErrMsg);
          } else if (!lastSaveErr) {
            lastSaveErr = new Error(restErrMsg || `Errore salvataggio HTTP ${restResp.status}`);
          }
        }
      } catch (restErr: any) {
        if (!lastSaveErr) lastSaveErr = restErr;
      }
    }

    if (!savedDocId) {
      throw lastSaveErr || new Error("Salvataggio nel registro non riuscito.");
    }

    cleanupLocalAfterCloudSave();
    setPendingCloudSave(null);
    try {
      const emailKey = String(user?.email || "").trim().toLowerCase();
      if (emailKey) localStorage.removeItem(`ea_pending_cloud_save_${emailKey}`);
    } catch {}
    setActiveSubmissionId(savedDocId);
    setSavingStatus("✓ Tutti i voti e le note di integrità sono salvati nel database del docente!");
    onSyncSubmitted({
      pin: upgradedRescue.sessionPin,
      runId: upgradedRescue.sessionRunId,
      examType: upgradedRescue.examType,
      examData: upgradedRescue.examData,
      answers: upgradedRescue.answers,
    });
    return true;
  } catch (dbErr: any) {
    console.error("Errore salvataggio firestore:", dbErr);
    const dbInfo = reportFirestoreError(dbErr, OperationType.CREATE, "valutazioni");
    const nextPending = {
      rescue: upgradedRescue,
      finalEval,
      docId: builtDocId || undefined,
      submissionData: builtSubmissionData,
    };
    setPendingCloudSave(nextPending);
    if (!sharedPcActive) {
      try {
        const emailKey = String(user?.email || "").trim().toLowerCase();
        if (emailKey) {
          localStorage.setItem(
            `ea_pending_cloud_save_${emailKey}`,
            JSON.stringify({ ...nextPending, savedAt: Date.now() })
          );
        }
      } catch {}
    }
    setSavingStatus(
      `⚠️ Registrazione su Cloud non riuscita (${dbInfo.error}). Il voto e le risposte sono al sicuro su questo dispositivo: verrà ritentato l'invio automatico al ripristino della rete oppure puoi scaricare la ricevuta offline.`
    );
    return false;
  } finally {
    setRetryingCloudSave(false);
  }
}

export interface PollJobStatusAndSaveParams {
  jobId: string;
  rescue: any;
  isBackgroundResume: boolean;
  precomputedRawEval?: any;
  pollSignal: AbortSignal;
  isMounted: () => boolean;
  sharedPcActive: boolean;
  setExamData: (next: any) => void;
  setActiveScreen: (screen: any) => void;
  setSavingStatus: (msg: string) => void;
  setEvaluation: (ev: Evaluation) => void;
  setAppAlert: (alert: { msg: string } | null) => void;
  persistEvaluatedSubmissionToCloud: (rescue: any, finalEval: Evaluation) => Promise<boolean>;
}

export async function pollJobStatusAndSaveOnDemand(
  params: PollJobStatusAndSaveParams
): Promise<void> {
  const {
    jobId,
    rescue,
    isBackgroundResume,
    precomputedRawEval,
    pollSignal,
    isMounted,
    sharedPcActive,
    setExamData,
    setActiveScreen,
    setSavingStatus,
    setEvaluation,
    setAppAlert,
    persistEvaluatedSubmissionToCloud,
  } = params;

  const sleepAbortable = (ms: number) =>
    new Promise<void>((resolve) => {
      if (pollSignal.aborted) {
        resolve();
        return;
      }
      const onAbort = () => {
        clearTimeout(t);
        resolve();
      };
      const t = setTimeout(() => {
        pollSignal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      pollSignal.addEventListener("abort", onAbort, { once: true });
    });

  const unwrapServerEvaluation = (rawEvalInput: any): Evaluation => {
    const rawEval: any = rawEvalInput || {};
    const resolvedDomande = rawEval.resolvedDomande || rescue.examData;
    if (resolvedDomande) {
      rescue.examData = resolvedDomande;
      setExamData(resolvedDomande);
    }
    if (typeof rawEval.calculatedMCScore === "number") {
      rescue.calculatedMCScore = rawEval.calculatedMCScore;
    }
    if (typeof rawEval.calculatedFIBScore === "number") {
      rescue.calculatedFIBScore = rawEval.calculatedFIBScore;
    }
    if (typeof rawEval.totalFIB === "number") {
      rescue.totalFIB = rawEval.totalFIB;
    }
    const {
      resolvedDomande: _omitDomande,
      calculatedMCScore: _omitMc,
      calculatedFIBScore: _omitFib,
      totalFIB: _omitTotalFib,
      ...cleanEval
    } = rawEval;
    return cleanEval as Evaluation;
  };

  try {
    setActiveScreen("evaluating");
    setSavingStatus("Connessione e verifica dello stato della correzione...");

    let finalEval: Evaluation | null = precomputedRawEval ? unwrapServerEvaluation(precomputedRawEval) : null;
    let isFirstPoll = true;
    let pollAttempts = 0;
    let consecutiveNetErrors = 0;
    const MAX_WAIT_MS = 15 * 60 * 1000;
    const POLL_FETCH_TIMEOUT_MS = 15_000;
    const REENQUEUE_TIMEOUT_MS = 40_000;
    let pollingStartedAt = Date.now();
    let currentJobId = jobId;
    let currentJobToken = String(rescue?.jobToken || "");
    let reenqueues = 0;
    const MAX_REENQUEUES = 6;
    let nvRetries = 0;
    const MAX_NV_RETRIES = rescue?.autoExpired ? 3 : 2;

    const runAuditAndNormalize = (candidateEval: Evaluation): Evaluation => {
      if (rescue.examType === "quiz") {
        candidateEval.fibScore = undefined;
      } else {
        candidateEval.fibScore = rescue.calculatedFIBScore;
        candidateEval.fibTotal = rescue.totalFIB;
      }

      const openQuestions =
        rescue.examType === "quiz"
          ? collectQuizOpenEnded(rescue.examData)
          : collectWorkbookReflections(rescue.examData);
      if (openQuestions.length > 0) {
        const audit = auditSubjectiveEvaluation({
          questions: openQuestions,
          details:
            rescue.examType === "quiz"
              ? candidateEval.openEndedDetails || []
              : candidateEval.reflectionDetails || [],
          getAnswer: (id) =>
            String(
              rescue.examType === "quiz"
                ? rescue.answers?.oe?.[id] ?? rescue.answers?.openEnded?.[id] ?? rescue.answers?.wbRq?.[id] ?? ""
                : rescue.answers?.wbRq?.[id] ?? rescue.answers?.oe?.[id] ?? ""
            ),
          getDetailId: (d) =>
            rescue.examType === "quiz" ? d?.questionId ?? d?.id : d?.id ?? d?.questionId,
        });
        if (!audit.complete) {
          candidateEval.evaluationMode = "pending";
          candidateEval.requiresManualReview = true;
          candidateEval.suggestedGrade = "N.V.";
          candidateEval.manualReviewReason =
            `Valutazione sospesa: ${audit.missing.length} domanda/e aperta/e con una risposta scritta ` +
            `non ha/hanno ricevuto una valutazione. Per non assegnarti un voto errato, la prova resta "N.V." ` +
            `e verrà corretta dal docente.`;
        } else if (rescue.examType === "quiz") {
          candidateEval.openEndedDetails = audit.details;
        } else {
          candidateEval.reflectionDetails = audit.details;
        }
      }
      return candidateEval;
    };

    while (true) {
      while (!finalEval) {
        if (pollSignal.aborted || !isMounted()) return;
        pollAttempts++;
        if (Date.now() - pollingStartedAt > MAX_WAIT_MS) {
          throw new Error(
            "Il tempo di attesa per la correzione è scaduto (15 minuti). Le tue risposte sono salvate nella bozza locale: premi di nuovo Consegna per riprovare."
          );
        }

        if (!isFirstPoll) {
          const baseDelay =
            consecutiveNetErrors > 0
              ? Math.min(2000 * consecutiveNetErrors, 5000)
              : Math.min(700 + pollAttempts * 120, 2600);
          const delay = baseDelay + Math.random() * 350;
          await sleepAbortable(delay);
          if (pollSignal.aborted || !isMounted()) return;
        }
        isFirstPoll = false;

        const statusUrl = `/api/evaluate/status/${encodeURIComponent(currentJobId)}`;

        let statusResp: Response | null = null;
        try {
          statusResp = await fetchWithTimeout(
            statusUrl,
            currentJobToken ? { headers: { "x-job-token": currentJobToken } } : {},
            POLL_FETCH_TIMEOUT_MS,
            pollSignal
          );
        } catch {
          if (pollSignal.aborted || !isMounted()) return;
          consecutiveNetErrors++;
          setSavingStatus(
            `Connessione momentaneamente instabile: riconnessione automatica in corso (tentativo ${consecutiveNetErrors})... Non chiudere la pagina.`
          );
          continue;
        }
        if (pollSignal.aborted || !isMounted()) return;

        if (isTransientProxyStatus(statusResp.status)) {
          consecutiveNetErrors++;
          setSavingStatus(
            `Server momentaneamente occupato (HTTP ${statusResp.status}): riconnessione automatica in corso... Non chiudere la pagina.`
          );
          const retryAfter = statusResp.status === 429 ? parseRetryAfterMs(statusResp) : null;
          if (retryAfter) {
            await sleepAbortable(retryAfter);
            if (pollSignal.aborted || !isMounted()) return;
          }
          continue;
        }

        consecutiveNetErrors = 0;

        if (!statusResp.ok) {
          if (statusResp.status === 404 && rescue.payload && reenqueues < MAX_REENQUEUES) {
            reenqueues++;
            setSavingStatus(
              `Riconnessione alla coda di correzione in corso (tentativo ${reenqueues} di ${MAX_REENQUEUES})...`
            );
            try {
              const reEnqueueResp = await fetchWithTimeout(
                "/api/evaluate/enqueue",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ ...rescue.payload, preferInline: true }),
                },
                REENQUEUE_TIMEOUT_MS,
                pollSignal
              );
              if (pollSignal.aborted || !isMounted()) return;
              if (reEnqueueResp.ok) {
                const reEnqueueData = await reEnqueueResp.json();
                if (reEnqueueData.status === "completed" && reEnqueueData.evaluation) {
                  finalEval = unwrapServerEvaluation(reEnqueueData.evaluation);
                  break;
                }
                if (reEnqueueData.status === "failed") {
                  throw new Error(
                    reEnqueueData.error || "La valutazione ha riportato un fallimento interno al server."
                  );
                }
                if (reEnqueueData.jobId) {
                  currentJobId = reEnqueueData.jobId;
                  currentJobToken = String(reEnqueueData.jobToken || "");
                  rescue.jobId = currentJobId;
                  rescue.jobToken = currentJobToken;
                  saveStudentScopedStorageItem("active_eval_rescue", JSON.stringify(rescue), sharedPcActive);
                  pollAttempts = 0;
                  pollingStartedAt = Date.now();
                  isFirstPoll = true;
                  continue;
                }
              } else if (isTransientProxyStatus(reEnqueueResp.status)) {
                await sleepAbortable(2500);
                continue;
              }
            } catch (reErr: any) {
              if (pollSignal.aborted || !isMounted()) return;
              console.warn("Riaccodamento automatico fallito:", reErr);
              if (reenqueues < MAX_REENQUEUES) {
                await sleepAbortable(2500);
                continue;
              }
            }
          }
          if (statusResp.status === 404) {
            if (!rescue.payload && rescue.jobId === currentJobId) {
              removeStudentScopedStorageItem("active_eval_rescue", sharedPcActive);
            }
            throw new Error(
              "La sessione di correzione sul server è scaduta o il server è stato riavviato. Riprova a consegnare."
            );
          }
          throw new Error(`Errore di rete durante la verifica dello stato (HTTP ${statusResp.status}).`);
        }

        const statusRaw = await statusResp.text();
        let statusData;
        try {
          statusData = JSON.parse(statusRaw);
        } catch {
          consecutiveNetErrors++;
          setSavingStatus("Risposta di rete non completa: nuovo controllo automatico in corso...");
          continue;
        }

        if (statusData.status === "pending") {
          const posLabel =
            typeof statusData.position === "number" && statusData.position > 0
              ? ` (posizione ${statusData.position})`
              : "";
          setSavingStatus(
            `Correzione in coda${posLabel}: attesa di qualche istante, non chiudere la pagina.`
          );
        } else if (statusData.status === "processing") {
          setSavingStatus("L'Intelligenza Artificiale sta completando la correzione della tua prova ora...");
        } else if (statusData.status === "completed") {
          finalEval = unwrapServerEvaluation(statusData.evaluation);
          break;
        } else if (statusData.status === "failed") {
          throw new Error(statusData.error || "La valutazione ha riportato un fallimento interno al server.");
        }
      }

      finalEval = runAuditAndNormalize(finalEval);

      if (
        isEvaluationPending(finalEval) &&
        !(finalEval as any)?.aiOpenGradingDisabled &&
        !(finalEval as any)?.objectiveKeysMissing &&
        rescue.payload &&
        nvRetries < MAX_NV_RETRIES
      ) {
        nvRetries++;
        const waitMs = (rescue?.autoExpired ? 4200 : 3500) * nvRetries + Math.floor(Math.random() * 1800);
        setSavingStatus(
          `Completamento automatico del voto in corso (passaggio IA ${nvRetries}/${MAX_NV_RETRIES})... Non chiudere la pagina.`
        );
        await sleepAbortable(waitMs);
        if (pollSignal.aborted || !isMounted()) return;
        try {
          const retryResp = await fetchWithTimeout(
            "/api/evaluate/enqueue",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...rescue.payload, preferInline: true }),
            },
            REENQUEUE_TIMEOUT_MS,
            pollSignal
          );
          if (pollSignal.aborted || !isMounted()) return;
          if (retryResp.ok) {
            const retryData = await retryResp.json().catch(() => null);
            if (retryData?.status === "completed" && retryData.evaluation) {
              finalEval = unwrapServerEvaluation(retryData.evaluation);
              continue;
            }
            if (retryData?.jobId) {
              currentJobId = retryData.jobId;
              currentJobToken = String(retryData.jobToken || "");
              rescue.jobId = currentJobId;
              rescue.jobToken = currentJobToken;
              saveStudentScopedStorageItem("active_eval_rescue", JSON.stringify(rescue), sharedPcActive);
              finalEval = null;
              pollAttempts = 0;
              pollingStartedAt = Date.now();
              isFirstPoll = true;
              continue;
            }
          }
        } catch (nvRetryErr) {
          console.warn("[EvalRetry] Tentativo automatico anti-N.V. fallito:", nvRetryErr);
        }
      }
      break;
    }

    setEvaluation(finalEval);
    setActiveScreen("results");

    if (isEvaluationPending(finalEval)) {
      setAppAlert({
        msg:
          `⚠️ ${finalEval.manualReviewReason || "Valutazione sospesa: la correzione automatica non è riuscita."}\n\n` +
          `Le tue risposte sono state consegnate e salvate: non devi rifare la prova. Riceverai il voto dopo la correzione del docente.`,
      });
    }

    await persistEvaluatedSubmissionToCloud(rescue, finalEval);
  } catch (err: any) {
    console.error("Polling evaluation failed:", err);
    if (isBackgroundResume) {
      setActiveScreen("enter-pin");
      return;
    }
    setAppAlert({
      msg: `Correzione interrotta: ${err.message}.\n\nLe tue risposte sono rimaste salvate: puoi premere subito di nuovo "Consegna Definitivamente".`,
    });
    setActiveScreen("self-assessment");
  }
}
