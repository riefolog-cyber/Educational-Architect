import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  dbFirestore,
  getAuthHeaders,
  isClientFirestoreQuotaCoolingDown,
  isFirestoreQuotaExceededError,
  noteClientFirestoreQuotaExceeded,
} from "../firebase";
import {
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookReflections,
  detectGibberish,
  isEvaluationPending,
  isWorkbookExamData,
  safeParseJson,
} from "../utils";
import {
  applyMcOptionOrderToExam,
  reconstructExamMcOrder,
  stripExamAnswers,
} from "./examSecurity";
import { deriveStudentPseudonym, scrubAnswersForAi } from "./privacyPseudonym";
import { isDeferredUnlockedForStudent } from "./deferredSolutions";
import { serializeBoundedJson, serializeExamForSubmission } from "./submissionSerialization";
import {
  buildDeterministicSubmissionDocId,
  countDeferredSelfEvaluatingLiveStudents,
  mergeLiveExpirySnapshots,
  selectPendingNvSubmissionsForSession,
  selectUnsubmittedExpiredLiveStudents,
  type LiveStudentExpirySnapshot,
} from "./examExpiryGrading";
import { fetchWithAuthRetry, withPromiseTimeout } from "./networkResilience";
import { extractZeroPiiCodeFromEntity, isZeroPiiSyntheticEmail } from "./zeroPiiRoster";
import { requestAiReevaluation } from "./teacherAiReeval";
import type { SavedSubmission } from "../types";

export interface FinalizeExpiredSessionResult {
  deferredCount: number;
  autoGradedCount: number;
  resolvedNvCount: number;
  savedNvCount: number;
  failedCount: number;
}

export interface FinalizeExpiredSessionParams {
  cleanPin: string;
  userEmail: string;
  submissions: SavedSubmission[];
  options?: { autoTriggered?: boolean; isFollowUpSweep?: boolean };
  signal?: AbortSignal;
  onProgress: (p: { current: number; total: number; label: string }) => void;
  recalculateSingleSubmission: (sub: SavedSubmission, opts?: { silent?: boolean }) => Promise<{ grade: string }>;
  reloadSubmissions: () => Promise<void>;
  showNotify: (type: "success" | "error", message: string, durationMs?: number) => void;
}

export async function finalizeExpiredSessionGradesOnDemand(
  params: FinalizeExpiredSessionParams
): Promise<FinalizeExpiredSessionResult | void> {
  const {
    cleanPin,
    userEmail,
    submissions,
    options,
    signal,
    onProgress,
    recalculateSingleSubmission,
    reloadSubmissions,
    showNotify,
  } = params;

  if (!cleanPin || !dbFirestore) return;

  const sessionSnap = await withPromiseTimeout(
    getDoc(doc(dbFirestore, "active_sessions", cleanPin)),
    10_000,
    "Timeout lettura sessione da finalizzare."
  );
  if (!sessionSnap.exists()) {
    if (!options?.autoTriggered) {
      showNotify("error", `Sessione PIN ${cleanPin} non trovata nel database.`, 4500);
    }
    return;
  }

  const sessionData: any = sessionSnap.data() || {};
  const sessionId = String(sessionData.sessionId || "").trim();
  const sessionTitle = String(sessionData.title || "Verifica").trim().slice(0, 300);
  const sessionTargetClass = String(sessionData.targetClass || "").trim();
  const sessionExpiry = typeof sessionData.expiry === "string" ? sessionData.expiry : null;
  const teacherEmailOwner = String(sessionData.teacherEmail || userEmail || "").trim().slice(0, 200);
  const isDeferredLockedForClass = (studentClass?: string): boolean =>
    !isDeferredUnlockedForStudent({
      deferSolutions: Boolean(sessionData.deferSolutions),
      solutionsReleased: Boolean(sessionData.solutionsReleased),
      releasedClasses: Array.isArray(sessionData.releasedClasses) ? sessionData.releasedClasses : undefined,
      studentClass,
      autoReleaseSolutions: Boolean(sessionData.autoReleaseSolutions),
      expiry: sessionExpiry,
      createdAt: typeof sessionData.createdAt === "string" ? sessionData.createdAt : null,
      maxExtendedExpiry: typeof sessionData.maxExtendedExpiry === "string" ? sessionData.maxExtendedExpiry : null,
      besExtraTimePercent:
        sessionData?.besOptions?.extraTimePercent === 50
          ? 50
          : sessionData?.besOptions?.extraTimePercent === 25
          ? 25
          : 0,
    });
  const allowRecoveryPlan = Boolean(sessionData.allowRecoveryPlan);
  const randomizeQuestionsFlag = Boolean(sessionData.randomizeQuestions);

  const loadFreshPinSubmissions = async (): Promise<SavedSubmission[]> => {
    const byId = new Map<string, SavedSubmission>();
    for (const s of submissions) {
      if (String(s.Pin || "").trim().toUpperCase() === cleanPin) {
        byId.set(s.id, s);
      }
    }
    let queriedFirestore = false;
    let hitQuotaLimit = isClientFirestoreQuotaCoolingDown();
    if (!hitQuotaLimit) {
      try {
        const qPin = query(collection(dbFirestore, "valutazioni"), where("Pin", "==", cleanPin), limit(250));
        const pinSnap = await withPromiseTimeout(getDocs(qPin), 12_000, "Timeout lettura consegne PIN.");
        pinSnap.forEach((d) => {
          byId.set(d.id, { id: d.id, ...(d.data() as any) } as SavedSubmission);
        });
        queriedFirestore = true;
      } catch (qErr) {
        if (isFirestoreQuotaExceededError(qErr)) {
          noteClientFirestoreQuotaExceeded();
          hitQuotaLimit = true;
        }
        console.warn("[FinalizeExpired] Impossibile interrogare valutazioni per PIN via SDK:", qErr);
      }
    }
    if (!queriedFirestore && !hitQuotaLimit) {
      try {
        const listResp = await fetchWithAuthRetry(
          `/api/submissions/list?pin=${encodeURIComponent(cleanPin)}`,
          { method: "GET" },
          getAuthHeaders,
          12_000
        );
        if (listResp.status === 429) {
          noteClientFirestoreQuotaExceeded();
        } else if (listResp.ok) {
          const listData = await listResp.json().catch(() => null);
          if (Array.isArray(listData?.submissions)) {
            for (const s of listData.submissions as SavedSubmission[]) {
              if (s?.id && String(s.Pin || "").trim().toUpperCase() === cleanPin) {
                byId.set(s.id, s);
              }
            }
          }
        }
      } catch (relayListErr) {
        console.warn("[FinalizeExpired] Fallback /api/submissions/list non riuscito:", relayListErr);
      }
    }
    return Array.from(byId.values());
  };

  const loadFirestoreLiveStudents = async (): Promise<LiveStudentExpirySnapshot[]> => {
    if (isClientFirestoreQuotaCoolingDown()) return [];
    try {
      const liveSnap = await withPromiseTimeout(
        getDocs(query(collection(dbFirestore, "active_sessions", cleanPin, "live_students"), limit(150))),
        12_000,
        "Timeout lettura aula live Firestore."
      );
      const list: LiveStudentExpirySnapshot[] = [];
      liveSnap.forEach((d) => {
        const data = d.data() as any;
        const rawServerTs = data.lastHeartbeatServer;
        const lastHeartbeatServerMs =
          rawServerTs && typeof rawServerTs.toMillis === "function"
            ? rawServerTs.toMillis()
            : rawServerTs && typeof rawServerTs.seconds === "number"
            ? rawServerTs.seconds * 1000
            : undefined;
        list.push({
          id: d.id,
          studentName: data.studentName,
          studentEmail: data.studentEmail,
          studentClass: data.studentClass,
          status: data.status,
          assignedFila: data.assignedFila,
          besExpiryIso: data.besExpiryIso,
          extendedExpiryIso: data.extendedExpiryIso,
          draftAnswersJson: data.draftAnswersJson,
          draftUpdatedAt: typeof data.draftUpdatedAt === "string" ? data.draftUpdatedAt : undefined,
          tabSwitches: data.tabSwitches,
          pasteAttempts: data.pasteAttempts,
          locked: data.locked,
          lockReason: data.lockReason,
          lastHeartbeat: typeof data.lastHeartbeat === "string" ? data.lastHeartbeat : undefined,
          lastHeartbeatServerMs,
        });
      });
      return list;
    } catch (fsLiveErr) {
      if (isFirestoreQuotaExceededError(fsLiveErr)) {
        noteClientFirestoreQuotaExceeded();
      }
      console.warn("[FinalizeExpired] Lettura live_students Firestore non riuscita, uso relay server:", fsLiveErr);
      return [];
    }
  };

  const loadRelayLiveStudentsWithDrafts = async (): Promise<LiveStudentExpirySnapshot[]> => {
    try {
      const resp = await fetchWithAuthRetry(
        `/api/live/students/${encodeURIComponent(cleanPin)}?includeDrafts=1`,
        { method: "GET" },
        getAuthHeaders,
        10_000
      );
      if (!resp.ok) return [];
      const data = await resp.json().catch(() => null);
      const rawList = Array.isArray(data?.students) ? data.students : [];
      return rawList.map((row: any) => ({
        id: String(row.id || ""),
        studentName: row.studentName,
        studentEmail: row.studentEmail,
        studentClass: row.studentClass,
        status: row.status,
        assignedFila: row.assignedFila,
        besExpiryIso: row.besExpiryIso,
        extendedExpiryIso: row.extendedExpiryIso,
        draftAnswersJson: typeof row.draftAnswersJson === "string" ? row.draftAnswersJson : undefined,
        draftUpdatedAt: typeof row.draftUpdatedAt === "string" ? row.draftUpdatedAt : undefined,
        tabSwitches: row.tabSwitches,
        pasteAttempts: row.pasteAttempts,
        locked: row.locked,
        lockReason: row.lockReason,
        lastHeartbeat: typeof row.lastHeartbeat === "string" ? row.lastHeartbeat : undefined,
        lastHeartbeatServerMs:
          typeof row.lastHeartbeatServerMs === "number" && Number.isFinite(row.lastHeartbeatServerMs)
            ? row.lastHeartbeatServerMs
            : undefined,
      }));
    } catch (relayErr) {
      console.warn("[FinalizeExpired] Lettura relay live_students non riuscita:", relayErr);
      return [];
    }
  };

  const [fsLiveStudents, relayLiveStudents, initialPinSubs] = await Promise.all([
    loadFirestoreLiveStudents(),
    loadRelayLiveStudentsWithDrafts(),
    loadFreshPinSubmissions(),
  ]);

  const liveStudents = mergeLiveExpirySnapshots(fsLiveStudents, relayLiveStudents);
  const nowMs = Date.now();
  const deferActiveMs = options?.autoTriggered && !options?.isFollowUpSweep ? 90_000 : 0;

  const pendingNvSubs = selectPendingNvSubmissionsForSession(initialPinSubs, cleanPin, sessionId, {
    disableAiOpenGrading: Boolean(sessionData.disableAiOpenGrading),
  });
  const unsubmittedCandidates = selectUnsubmittedExpiredLiveStudents({
    liveStudents,
    existingSubmissions: initialPinSubs,
    sessionPin: cleanPin,
    sessionId,
    sessionExpiry,
    sessionTargetClass,
    nowMs,
    deferActiveSelfEvaluatingMs: deferActiveMs,
  });
  const deferredCount =
    deferActiveMs > 0
      ? countDeferredSelfEvaluatingLiveStudents({
          liveStudents,
          existingSubmissions: initialPinSubs,
          sessionPin: cleanPin,
          sessionId,
          sessionExpiry,
          nowMs,
          deferActiveSelfEvaluatingMs: deferActiveMs,
        })
      : 0;

  const totalWork = pendingNvSubs.length + unsubmittedCandidates.length;
  if (totalWork === 0) {
    if (!options?.autoTriggered) {
      showNotify(
        "success",
        `✅ Tutti gli studenti del PIN ${cleanPin} hanno già un voto calcolato (nessun N.V. o consegna mancante).`,
        4500
      );
    }
    return { deferredCount, autoGradedCount: 0, resolvedNvCount: 0, savedNvCount: 0, failedCount: 0 };
  }

  let processed = 0;
  let resolvedNvCount = 0;
  let autoGradedCount = 0;
  let savedNvCount = 0;
  let skippedDuplicateCount = 0;
  let failedCount = 0;

  // Pass 1: Resolve pending N.V. submissions
  for (const sub of pendingNvSubs) {
    processed++;
    onProgress({ current: processed, total: totalWork, label: "Ricalcolo N.V." });
    let ok = false;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await recalculateSingleSubmission(sub, { silent: true });
        if (res.grade && res.grade.toUpperCase() !== "N.V.") {
          ok = true;
          break;
        }
      } catch (err) {
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, 3500));
        } else {
          console.warn(
            "[FinalizeExpired] Ricalcolo N.V. fallito per",
            sub.id,
            err instanceof Error ? err.message.slice(0, 180) : "errore sconosciuto"
          );
        }
      }
    }
    if (ok) resolvedNvCount++;
    else failedCount++;
  }

  // Pass 2: Auto-grade expired, unsubmitted live_students using saved draftAnswersJson
  let effectiveSessionPayload: any = sessionData;
  if (
    unsubmittedCandidates.length > 0 &&
    (sessionData.hasExternalPayload === true || (!sessionData.data && !sessionData.filaBData))
  ) {
    try {
      const payloadSnap = await withPromiseTimeout(
        getDoc(doc(dbFirestore, "active_sessions", cleanPin, "payload", "exam")),
        10_000,
        "Timeout lettura traccia esterna della sessione."
      );
      if (payloadSnap.exists()) {
        const p = payloadSnap.data();
        effectiveSessionPayload = {
          ...sessionData,
          ...(p?.data !== undefined ? { data: p.data } : {}),
          ...(p?.filaBData !== undefined ? { filaBData: p.filaBData } : {}),
          ...(p?.encryptedAnswerKey ? { encryptedAnswerKey: p.encryptedAnswerKey } : {}),
          ...(p?.encryptedFilaBAnswerKey ? { encryptedFilaBAnswerKey: p.encryptedFilaBAnswerKey } : {}),
        };
      }
    } catch (payloadErr) {
      console.warn("[FinalizeExpired] Lettura payload esterno sessione non riuscita:", payloadErr);
    }
  }

  const parseSessionExamObj = (rawVal: any): any => {
    if (!rawVal) return null;
    if (typeof rawVal === "object") return rawVal;
    return safeParseJson(String(rawVal));
  };
  const baseExamObj = parseSessionExamObj(effectiveSessionPayload.data);
  const filaBExamObj = parseSessionExamObj(effectiveSessionPayload.filaBData);
  const baseEncKey = typeof effectiveSessionPayload.encryptedAnswerKey === "string" ? effectiveSessionPayload.encryptedAnswerKey : "";
  const filaBEncKey = typeof effectiveSessionPayload.encryptedFilaBAnswerKey === "string" ? effectiveSessionPayload.encryptedFilaBAnswerKey : "";

  const clampStr = (val: unknown, maxLen: number) => {
    const s = val === undefined || val === null ? "" : String(val);
    return s.length > maxLen ? s.slice(0, maxLen) : s;
  };
  const clampInt = (val: unknown, maxVal: number) => Math.min(maxVal, Math.max(0, Math.round(Number(val) || 0)));

  for (const cand of unsubmittedCandidates) {
    processed++;
    onProgress({ current: processed, total: totalWork, label: "Calcolo voti" });

    const isCandZeroPii = Boolean(sessionData.zeroPiiMode) || isZeroPiiSyntheticEmail(cand.studentEmail);
    const candZeroPiiCode = isCandZeroPii
      ? extractZeroPiiCodeFromEntity({
          Zero_PII: true,
          Email: cand.studentEmail,
          Nome: cand.studentName,
        })
      : null;
    const studentPseudoId = candZeroPiiCode || deriveStudentPseudonym(cand.studentEmail, sessionId || cleanPin);
    const deterministicDocId = buildDeterministicSubmissionDocId(sessionId, studentPseudoId);
    const deterministicRef = doc(dbFirestore, "valutazioni", deterministicDocId);

    const preEvalDocSnap = await withPromiseTimeout(
      getDoc(deterministicRef),
      8_000,
      "Timeout verifica consegna esistente."
    ).catch(() => null);
    if (preEvalDocSnap?.exists()) {
      skippedDuplicateCount++;
      continue;
    }

    const useFilaB = cand.assignedFila === "B" && Boolean(filaBExamObj);
    const rawExamObjForStudent = useFilaB ? filaBExamObj : baseExamObj;
    const encKeyForStudent = useFilaB && filaBEncKey ? filaBEncKey : baseEncKey;
    if (!rawExamObjForStudent || typeof rawExamObjForStudent !== "object") {
      failedCount++;
      continue;
    }

    const studentMcOrder = randomizeQuestionsFlag
      ? reconstructExamMcOrder(rawExamObjForStudent, cand.studentEmail, cleanPin, sessionId)
      : undefined;
    const examObjForStudent =
      studentMcOrder && Object.keys(studentMcOrder).length > 0
        ? applyMcOptionOrderToExam(rawExamObjForStudent, studentMcOrder)
        : rawExamObjForStudent;

    const isWb = isWorkbookExamData(examObjForStudent);
    const tipoLabel: "Quiz" | "Workbook" = isWb ? "Workbook" : "Quiz";

    const sanitizedAnswers = {
      mc: { ...(cand.answers.mc || {}) },
      oe: { ...(cand.answers.oe || {}) },
      wbFib: { ...(cand.answers.wbFib || {}) },
      wbRq: { ...(cand.answers.wbRq || {}) },
    };
    if (tipoLabel === "Quiz") {
      collectQuizOpenEnded(examObjForStudent).forEach((q: any) => {
        const text = String(sanitizedAnswers.oe[q.id] || "");
        if (detectGibberish(text)) sanitizedAnswers.oe[q.id] = "[VUOTO]";
      });
    } else {
      collectWorkbookReflections(examObjForStudent).forEach((rq: any) => {
        const text = String(sanitizedAnswers.wbRq[rq.id] || "");
        if (detectGibberish(text)) sanitizedAnswers.wbRq[rq.id] = "[VUOTO]";
      });
    }

    const piiScrub = scrubAnswersForAi(sanitizedAnswers, {
      fullName: cand.studentName,
      email: cand.studentEmail,
    });

    const candDeferLocked = isDeferredLockedForClass(cand.studentClass);
    const evalReqBody = {
      tipo: tipoLabel,
      forceReevaluation: true,
      deferSolutions: candDeferLocked,
      disableAiOpenGrading: Boolean(sessionData.disableAiOpenGrading),
      randomizeQuestions: randomizeQuestionsFlag,
      ...(studentMcOrder && Object.keys(studentMcOrder).length > 0 ? { mcOptionOrder: studentMcOrder } : {}),
      studentPseudoId,
      studentEmail: cand.studentEmail,
      studentName: candZeroPiiCode ? `Studente ${candZeroPiiCode}` : cand.studentName,
      assignedFila: cand.assignedFila || "",
      sessionPin: cleanPin,
      sessionId,
      studentClass: cand.studentClass,
      encryptedAnswerKey: encKeyForStudent,
      prompt:
        "Chiusura automatica a scadenza tempo: valuta oggettivamente le risposte presenti nella bozza con la rubrica docimologica. Le domande rimaste senza risposta valgono 0.",
      report: {
        domande: examObjForStudent,
        risposte: piiScrub.scrubbedAnswers,
        autovalutazione: "Non espressa (chiusura automatica a fine tempo)",
      },
    };

    let rawEval: any = null;
    const maxAutoAttempts = sessionData.disableAiOpenGrading ? 1 : 3;
    for (let attempt = 1; attempt <= maxAutoAttempts; attempt++) {
      try {
        const candidateEval = await requestAiReevaluation(evalReqBody, undefined, signal);
        rawEval = candidateEval;
        if (
          !isEvaluationPending(candidateEval) ||
          candidateEval?.aiOpenGradingDisabled ||
          candidateEval?.objectiveKeysMissing
        ) {
          break;
        }
        if (attempt < maxAutoAttempts) {
          await new Promise((r) => setTimeout(r, 3500 * attempt));
        }
      } catch (evalErr) {
        if (attempt < maxAutoAttempts) {
          await new Promise((r) => setTimeout(r, 3500 * attempt));
        } else {
          console.warn(
            "[FinalizeExpired] Valutazione automatica fallita per record",
            cand.id || "n/d",
            evalErr instanceof Error ? evalErr.message.slice(0, 180) : "errore sconosciuto"
          );
        }
      }
    }

    if (!rawEval) {
      failedCount++;
      continue;
    }

    const resolvedDomande = rawEval.resolvedDomande || examObjForStudent;
    const calcMc = typeof rawEval.calculatedMCScore === "number" ? rawEval.calculatedMCScore : 0;
    const calcFib = typeof rawEval.calculatedFIBScore === "number" ? rawEval.calculatedFIBScore : 0;
    const {
      resolvedDomande: _omitDom,
      calculatedMCScore: _omitMc,
      calculatedFIBScore: _omitFib,
      totalFIB: rawTotalFib,
      ...cleanEvalObj
    } = rawEval;
    if (tipoLabel === "Workbook" && typeof rawTotalFib === "number" && cleanEvalObj.fibTotal === undefined) {
      cleanEvalObj.fibTotal = rawTotalFib;
    }

    const preSaveDocSnap = await withPromiseTimeout(
      getDoc(deterministicRef),
      8_000,
      "Timeout verifica duplicato prima del salvataggio."
    ).catch(() => null);
    if (preSaveDocSnap?.exists()) {
      skippedDuplicateCount++;
      continue;
    }

    const savedDomandeObj = candDeferLocked ? stripExamAnswers(resolvedDomande).sanitizedExam : resolvedDomande;

    const submissionDoc: Record<string, any> = {
      Timestamp: new Date().toISOString(),
      Docente_Email: teacherEmailOwner,
      Tipo: tipoLabel,
      Pin: cleanPin,
      Session_Id: clampStr(sessionId, 128),
      Session_Titolo: sessionTitle,
      Nome: clampStr(candZeroPiiCode ? `Studente ${candZeroPiiCode}` : cand.studentName, 200),
      Email: clampStr(cand.studentEmail, 200),
      Classe: clampStr(cand.studentClass.length >= 2 ? cand.studentClass : "NON SPEC.", 40),
      Pseudo_Id: clampStr(studentPseudoId, 64),
      PII_Oscurate_Count: clampInt(piiScrub.redactionsCount, 10000),
      Voto_Suggerito: clampStr(String(cleanEvalObj.suggestedGrade || "N.V."), 40),
      Autovalutazione: "Non espressa (chiusura automatica a fine tempo)",
      AntiCopia_TabSwitch: clampInt(cand.tabSwitches, 10000),
      AntiCopia_IncollaBloccato: clampInt(cand.pasteAttempts, 10000),
      AntiCopia_SchermoDiviso: 0,
      AntiCopia_InfractionsLog: clampStr(
        cand.locked && cand.lockReason
          ? JSON.stringify([{ type: "blocco_attivo_a_scadenza", timestamp: new Date().toISOString(), details: cand.lockReason }])
          : "[]",
        100_000
      ),
      Feedback_Generale: clampStr(cleanEvalObj.openEndedEvaluation || cleanEvalObj.overallFeedback || "", 100_000),
      Full_Evaluation: serializeBoundedJson(cleanEvalObj, 295_000, {
        suggestedGrade: String(cleanEvalObj.suggestedGrade || "N.V."),
      }),
      Risposte_Studente: serializeBoundedJson(cand.answers, 245_000, {}),
      Domande_Esame: serializeExamForSubmission(savedDomandeObj),
      Soluzioni_Differite: candDeferLocked,
      Piano_Recupero_Abilitato: allowRecoveryPlan,
      ...(sessionData.zeroPiiMode || isZeroPiiSyntheticEmail(cand.studentEmail) ? { Zero_PII: true } : {}),
    };
    if (studentMcOrder && Object.keys(studentMcOrder).length > 0) {
      submissionDoc.MC_Order = clampStr(JSON.stringify(studentMcOrder), 40_000);
    }
    if (tipoLabel === "Quiz") {
      submissionDoc.Punteggio_MC = clampInt(calcMc, 1000);
      submissionDoc.Errori_Principali = clampStr(cleanEvalObj.mainErrors || "", 100_000);
    } else {
      submissionDoc.Punteggio_FIB = clampInt(calcFib, 1000);
      if (collectExamMultipleChoice(examObjForStudent).length > 0) {
        submissionDoc.Punteggio_MC = clampInt(calcMc, 1000);
      }
    }
    if (cand.assignedFila === "A" || cand.assignedFila === "B") {
      submissionDoc.Assigned_Fila = cand.assignedFila;
    }

    try {
      let savedOk = false;
      try {
        if (sessionId) {
          await withPromiseTimeout(setDoc(deterministicRef, submissionDoc), 12_000, "Timeout salvataggio consegna scaduta.");
        } else {
          await withPromiseTimeout(addDoc(collection(dbFirestore, "valutazioni"), submissionDoc), 12_000, "Timeout salvataggio consegna scaduta.");
        }
        savedOk = true;
      } catch (directSaveErr) {
        const relayResp = await fetchWithAuthRetry(
          "/api/submissions/save",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ docId: deterministicDocId, submissionData: submissionDoc }),
          },
          getAuthHeaders,
          15_000
        );
        if (!relayResp.ok) {
          throw directSaveErr;
        }
        savedOk = true;
      }

      if (savedOk) {
        autoGradedCount++;
        if (!sessionData.disableAiOpenGrading && isEvaluationPending(cleanEvalObj)) {
          savedNvCount++;
        }
        if (cand.id) {
          await updateDoc(doc(dbFirestore, "active_sessions", cleanPin, "live_students", cand.id), {
            status: "submitted",
            draftAnswersJson: "",
            draftUpdatedAt: new Date().toISOString(),
          }).catch(() => {});
          void fetchWithAuthRetry(
            `/api/live/action/${encodeURIComponent(cleanPin)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "mark_submitted", studentId: cand.id }),
            },
            getAuthHeaders,
            6_000
          ).catch(() => {});
        }
      }
    } catch (saveErr) {
      console.warn(
        "[FinalizeExpired] Salvataggio valutazione automatica fallito per record",
        cand.id || "n/d",
        saveErr instanceof Error ? saveErr.message.slice(0, 180) : "errore sconosciuto"
      );
      failedCount++;
    }
  }

  await reloadSubmissions();

  const parts: string[] = [];
  if (autoGradedCount > 0) parts.push(`${autoGradedCount} consegne scadute calcolate`);
  if (resolvedNvCount > 0) parts.push(`${resolvedNvCount} N.V. ricalcolati`);
  if (skippedDuplicateCount > 0) parts.push(`${skippedDuplicateCount} già consegnati in autonomia`);
  if (failedCount > 0) parts.push(`${failedCount} non riusciti`);

  if (parts.length > 0) {
    showNotify(
      failedCount > 0 && autoGradedCount === 0 && resolvedNvCount === 0 ? "error" : "success",
      `${failedCount > 0 ? "⚠️" : "✅"} Chiusura voti PIN ${cleanPin}: ${parts.join(", ")}.`,
      6500
    );
  }
  return { deferredCount, autoGradedCount, resolvedNvCount, savedNvCount, failedCount };
}
