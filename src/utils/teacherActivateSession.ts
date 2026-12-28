import { doc, getDoc, setDoc } from "firebase/firestore";
import {
  dbFirestore,
  getAuthHeaders,
  isFirestoreQuotaExceededError,
} from "../firebase";
import {
  autoCorrectExamJSON,
  canAutoCorrectStructure,
  normalizeExamStructure,
  type ExamCorrectionResult,
} from "./examStructureRepair";
import { belongsToTeacherEmail } from "./examLibrary";
import { normalizeClassLabel, parseAllowedClassList } from "./classGrouping";
import {
  fetchWithAuthRetry,
  isTransientProxyStatus,
  withPromiseTimeout,
} from "./networkResilience";
import type { BesOptions, LiveSessionSummary } from "../types";

export interface ActivateSessionParams {
  pin: string;
  expiryTime: string;
  isExpiryCustom: boolean;
  jsonText: string;
  materia: string;
  mixFilaAB: boolean;
  filaBExamJson: string;
  filaBTitle: string;
  randomizeQuestions: boolean;
  deferSolutions: boolean;
  autoReleaseSolutions: boolean;
  enforceMinSubmitTime: boolean;
  besExtraTimePercent: 0 | 25 | 50;
  besReduceDistractors: boolean;
  besAutoOpenBar: boolean;
  allowQuestionReadAloud: boolean;
  allowRecoveryPlan: boolean;
  disableAiOpenGrading: boolean;
  zeroPiiMode: boolean;
  targetClass: string;
  restrictToAllowedClasses: boolean;
  activeSessions: LiveSessionSummary[];
  userEmail: string;
  userUid: string;
  validateExamJSON: (raw: string) => any;
  purgeLiveStudents: (pin: string, opts?: { skipFirestorePurge?: boolean }) => Promise<void>;
  setPinStatus: (msg: string) => void;
  setAppAlert: (alert: { msg: string } | null) => void;
  setJsonText: (next: string) => void;
  setAutoCorrectionNotice: (notice: ExamCorrectionResult | null) => void;
  setFilaBExamJson: (next: string) => void;
  setFirestoreQuotaBanner: (updater: (prev: string | null) => string | null) => void;
  onSessionActivated: (summary: LiveSessionSummary, targetPin: string, expiryDate: Date) => void;
}

export async function activateSessionOnDemand(params: ActivateSessionParams): Promise<void> {
  const {
    pin,
    expiryTime,
    isExpiryCustom,
    jsonText,
    materia,
    mixFilaAB,
    filaBExamJson,
    filaBTitle,
    randomizeQuestions,
    deferSolutions,
    autoReleaseSolutions,
    enforceMinSubmitTime,
    besExtraTimePercent,
    besReduceDistractors,
    besAutoOpenBar,
    allowQuestionReadAloud,
    allowRecoveryPlan,
    disableAiOpenGrading,
    zeroPiiMode,
    targetClass,
    restrictToAllowedClasses,
    activeSessions,
    userEmail,
    userUid,
    validateExamJSON,
    purgeLiveStudents,
    setPinStatus,
    setAppAlert,
    setJsonText,
    setAutoCorrectionNotice,
    setFilaBExamJson,
    setFirestoreQuotaBanner,
    onSessionActivated,
  } = params;

  setPinStatus("");
  const targetPin = pin.trim().toUpperCase();

  if (!targetPin) {
    setAppAlert({ msg: "⚠️ Digita un PIN identificativo per attivare la sessione." });
    return;
  }
  if (!expiryTime) {
    setAppAlert({ msg: "⚠️ Scegli un'ora di scadenza valida per la sessione." });
    return;
  }

  let examObj = validateExamJSON(jsonText);
  if (!examObj && canAutoCorrectStructure(jsonText)) {
    const repairResult = autoCorrectExamJSON(jsonText, materia.trim());
    if (repairResult.success) {
      setJsonText(repairResult.correctedJson);
      setAutoCorrectionNotice(repairResult);
      if (repairResult.missingAnswerKeysCount && repairResult.missingAnswerKeysCount > 0) {
        validateExamJSON(repairResult.correctedJson);
        setAppAlert({
          msg: `⚠️ Attivazione sospesa per verifica chiavi: ${repairResult.missingAnswerKeysCount} domanda/e erano prive di chiave corretta e sono state impostate temporaneamente su opzione A (indice 0). Controlla il JSON riparato nell'editor prima di attivare la sessione.`,
        });
        return;
      }
      examObj = validateExamJSON(repairResult.correctedJson);
    }
  }

  if (!examObj) {
    setAppAlert({
      msg: "⚠️ Correggi la sintassi JSON o applica la correzione automatica della struttura prima dell'attivazione.",
    });
    return;
  }

  normalizeExamStructure(examObj);

  if (materia.trim()) {
    examObj.title = materia.trim();
  }

  // Set precise expiry timestamp: Today + selected Hour/Minute
  const expiryDate = new Date();
  const nowMs = Date.now();
  if (expiryTime && expiryTime.includes(":")) {
    const [h, m] = expiryTime.split(":");
    const parsedH = parseInt(h, 10);
    const parsedM = parseInt(m, 10);
    if (!isNaN(parsedH) && !isNaN(parsedM)) {
      expiryDate.setHours(parsedH, parsedM, 0, 0);
      if (!isExpiryCustom || (expiryDate.getTime() <= nowMs && nowMs - expiryDate.getTime() < 2 * 60 * 1000)) {
        setAppAlert({
          msg: "⚠️ L'ora di scadenza coincide con l'ora attuale. Scegli un orario di fine prova futuro oppure usa una scorciatoia (+30m, +1 Ora, +2 Ore) prima di attivare la sessione.",
        });
        return;
      }
      if (expiryDate.getTime() < nowMs) {
        expiryDate.setDate(expiryDate.getDate() + 1);
      }
    } else {
      setAppAlert({ msg: "⚠️ Scegli un'ora di scadenza valida per la sessione." });
      return;
    }
  } else {
    setAppAlert({ msg: "⚠️ Scegli un'ora di scadenza valida per la sessione." });
    return;
  }

  let filaBExamObj: any = null;
  if (mixFilaAB) {
    filaBExamObj = validateExamJSON(filaBExamJson);
    if (!filaBExamObj && canAutoCorrectStructure(filaBExamJson)) {
      const repairedB = autoCorrectExamJSON(
        filaBExamJson,
        (filaBTitle || `${examObj.title || "Verifica"} (Fila B)`).trim()
      );
      if (repairedB.success) {
        if (repairedB.missingAnswerKeysCount && repairedB.missingAnswerKeysCount > 0) {
          setFilaBExamJson(repairedB.correctedJson);
          setAppAlert({
            msg: `⚠️ Fila B: ${repairedB.missingAnswerKeysCount} domanda/e erano prive di chiave corretta (impostate temporaneamente su opzione A). Verifica le risposte corrette della Fila B prima di attivare la sessione.`,
          });
          return;
        }
        filaBExamObj = validateExamJSON(repairedB.correctedJson);
      }
    }
    if (!filaBExamObj) {
      setAppAlert({
        msg: "⚠️ Hai attivato Fila A/B Mista: genera prima la Variante Fila B con IA o selezionala dalla libreria.",
      });
      return;
    }
    normalizeExamStructure(filaBExamObj);
    if (!filaBExamObj.title) {
      filaBExamObj.title = filaBTitle || `${examObj.title || "Esame"} (Fila B)`;
    }
  }

  if (!dbFirestore) {
    setPinStatus(
      "⚠️ Modalità Sandbox: Database scolastico non connesso. Usa i codici STORIA42 o SCIENZA101 nello Studente."
    );
    return;
  }

  try {
    const docRef = doc(dbFirestore, "active_sessions", targetPin);
    const currentSessionSnap = await withPromiseTimeout(
      getDoc(docRef),
      10_000,
      "Timeout verifica disponibilità PIN."
    );
    if (currentSessionSnap.exists()) {
      const existingSession = currentSessionSnap.data();
      const hasNotExpired = existingSession.expiry
        ? new Date(existingSession.expiry).getTime() > Date.now()
        : true;
      const isSessionTrulyActive = existingSession.active && hasNotExpired;

      if (
        isSessionTrulyActive &&
        existingSession.teacherEmail &&
        !belongsToTeacherEmail(existingSession.teacherEmail, userEmail)
      ) {
        setAppAlert({
          msg: `🚨 CONFLITTO DI PIN BLOCCATO!\n\nIl PIN "${targetPin}" è attualmente attivo ed è gestito da un altro docente (${existingSession.teacherEmail}).\n\nPer evitare collisioni d'esame in aula, la sovrascrittura automatica è stata inibita dal sistema. Scegli o digita un codice PIN diverso per attivare questa sessione.`,
        });
        setPinStatus(
          `❌ Errore: Il PIN ${targetPin} è occupato da un altro docente. Prova con un altro PIN.`
        );
        return;
      }
    }

    const createdAtIso = new Date().toISOString();
    const newSessionId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const prepBody = JSON.stringify({
      examData: examObj,
      ...(filaBExamObj ? { filaBExamData: filaBExamObj } : {}),
      reduceDistractors: besReduceDistractors,
      pin: targetPin,
      sessionId: newSessionId,
      deferSolutions: Boolean(deferSolutions),
      disableAiOpenGrading: Boolean(disableAiOpenGrading),
      zeroPiiMode: Boolean(zeroPiiMode),
    });
    let prepResp: Response | null = null;
    let lastPrepErr: any = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, 1200));
      }
      try {
        const candidate = await fetchWithAuthRetry(
          "/api/session/prepare",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: prepBody,
          },
          getAuthHeaders,
          20_000
        );
        if (isTransientProxyStatus(candidate.status) && attempt === 0) {
          lastPrepErr = new Error(`Server temporaneamente occupato (HTTP ${candidate.status}).`);
          continue;
        }
        prepResp = candidate;
        break;
      } catch (netErr: any) {
        lastPrepErr = netErr;
        if (attempt === 1) throw netErr;
      }
    }
    if (!prepResp) {
      throw lastPrepErr || new Error("Impossibile proteggere le chiavi di risposta sul server.");
    }
    const prepData = await prepResp.json().catch(() => ({}));
    if (!prepResp.ok || !prepData?.sanitizedExam || !prepData?.encryptedAnswerKey) {
      throw new Error(prepData?.error || "Impossibile proteggere le chiavi di risposta sul server.");
    }
    if (mixFilaAB && (!prepData?.sanitizedFilaBExam || !prepData?.encryptedFilaBAnswerKey)) {
      throw new Error("Impossibile proteggere la variante Fila B sul server.");
    }
    const sanitizedExam = prepData.sanitizedExam;
    const encryptedAnswerKey = prepData.encryptedAnswerKey;

    const besOptionsPayload: BesOptions = {
      extraTimePercent: besExtraTimePercent,
      reduceDistractors: besReduceDistractors,
      autoOpenAccessibilityBar: besAutoOpenBar,
    };

    const parsedClasses = parseAllowedClassList(targetClass);
    const cleanTargetClass =
      parsedClasses.length === 1
        ? parsedClasses[0]
        : parsedClasses.length === 0
        ? normalizeClassLabel(targetClass)
        : "";
    const effectiveAllowedClasses =
      parsedClasses.length > 0 ? parsedClasses : cleanTargetClass ? [cleanTargetClass] : [];
    const effectiveRestrictClasses = !!(restrictToAllowedClasses && effectiveAllowedClasses.length > 0);

    const pinAlreadyExists = activeSessions.some(
      (s) => (s.pin || "").trim().toUpperCase() === targetPin
    );
    await purgeLiveStudents(targetPin, { skipFirestorePurge: !pinAlreadyExists });

    const payloadDocRef = doc(dbFirestore, "active_sessions", targetPin, "payload", "exam");
    const externalPayloadDoc = {
      pin: targetPin,
      sessionId: newSessionId,
      teacherEmail: userEmail || "docente_sandbox@scuola.it",
      data: sanitizedExam,
      encryptedAnswerKey,
      ...(mixFilaAB && prepData?.sanitizedFilaBExam
        ? {
            filaBData: prepData.sanitizedFilaBExam,
            encryptedFilaBAnswerKey: prepData.encryptedFilaBAnswerKey,
          }
        : {}),
      updatedAt: createdAtIso,
    };
    await setDoc(payloadDocRef, externalPayloadDoc);

    const firestoreMetadataPayload = {
      pin: targetPin,
      title: examObj.title || "Esame attivato",
      expiry: expiryDate.toISOString(),
      teacherEmail: userEmail || "docente_sandbox@scuola.it",
      teacherId: userUid || "mock_teacher",
      hasExternalPayload: true,
      randomizeQuestions,
      deferSolutions,
      solutionsReleased: !deferSolutions,
      autoReleaseSolutions: !!(deferSolutions && autoReleaseSolutions),
      enforceMinSubmitTime,
      besOptions: besOptionsPayload,
      allowQuestionReadAloud,
      allowRecoveryPlan,
      disableAiOpenGrading,
      zeroPiiMode,
      ...(cleanTargetClass ? { targetClass: cleanTargetClass } : {}),
      ...(effectiveAllowedClasses.length > 0 ? { allowedClasses: effectiveAllowedClasses } : {}),
      ...(effectiveRestrictClasses ? { restrictToAllowedClasses: true } : {}),
      mixFilaAB: !!(mixFilaAB && prepData?.sanitizedFilaBExam),
      ...(mixFilaAB && prepData?.sanitizedFilaBExam
        ? { filaBTitle: filaBExamObj.title || filaBTitle || `${examObj.title || "Esame"} (Fila B)` }
        : {}),
      severityPreset: "normale",
      active: true,
      maxExtendedExpiry: "",
      createdAt: createdAtIso,
      sessionId: newSessionId,
      backendUrl: "AI_STUDIO_GENAI_INTEGRATA",
    };

    await setDoc(docRef, firestoreMetadataPayload);

    const createdSummary: LiveSessionSummary = {
      pin: targetPin,
      title: firestoreMetadataPayload.title,
      expiry: firestoreMetadataPayload.expiry,
      maxExtendedExpiry: null,
      createdAt: createdAtIso,
      sessionId: newSessionId,
      active: true,
      archived: false,
      archivedAt: null,
      teacherEmail: firestoreMetadataPayload.teacherEmail,
      deferSolutions,
      solutionsReleased: !deferSolutions,
      autoReleaseSolutions: !!(deferSolutions && autoReleaseSolutions),
      enforceMinSubmitTime,
      solutionsReleasedAt: null,
      besOptions: besOptionsPayload,
      mixFilaAB: firestoreMetadataPayload.mixFilaAB,
      filaBTitle: (firestoreMetadataPayload as any).filaBTitle,
      allowQuestionReadAloud,
      allowRecoveryPlan,
      disableAiOpenGrading,
      zeroPiiMode,
      targetClass: cleanTargetClass || undefined,
      allowedClasses: effectiveAllowedClasses.length > 0 ? effectiveAllowedClasses : undefined,
      restrictToAllowedClasses: effectiveRestrictClasses,
    };

    onSessionActivated(createdSummary, targetPin, expiryDate);
  } catch (err: any) {
    console.error("Firestore activation failed:", err);
    if (isFirestoreQuotaExceededError(err)) {
      setFirestoreQuotaBanner(
        (prev) =>
          prev ||
          "Quota giornaliera gratuita Firestore esaurita: l'attivazione di nuove sessioni Cloud tornerà disponibile dopo il reset giornaliero o l'upgrade del database."
      );
      const friendlyQuotaMsg =
        "Quota giornaliera gratuita del database Firestore esaurita: riprova dopo il reset giornaliero oppure attiva il piano Blaze dal banner in alto.";
      setPinStatus(`❌ ${friendlyQuotaMsg}`);
      setAppAlert({ msg: `❌ Impossibile attivare la sessione: ${friendlyQuotaMsg}` });
    } else {
      setPinStatus(`❌ Errore d'attivazione: ${err.message}`);
      setAppAlert({ msg: `❌ Errore durante l'attivazione della sessione: ${err.message}` });
    }
  }
}
