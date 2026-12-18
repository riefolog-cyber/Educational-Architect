import type { Answers, SavedSubmission } from "../types";
import { normalizeClassLabel } from "./classGrouping";
import { isDeferredUnlockedForStudent } from "./deferredSolutions";
import { parseExamExpiryMs } from "./examTimeGate";
import {
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  isSubmissionPendingGrade,
  parseFlexibleTimestampMs,
  safeParseJson,
} from "../utils";

export interface LiveStudentExpirySnapshot {
  id: string;
  studentName?: string;
  studentEmail?: string;
  studentClass?: string;
  status?: string;
  assignedFila?: "A" | "B" | string;
  besExpiryIso?: string;
  extendedExpiryIso?: string;
  draftAnswersJson?: string;
  draftUpdatedAt?: string;
  tabSwitches?: number;
  pasteAttempts?: number;
  locked?: boolean;
  lockReason?: string;
  lastHeartbeat?: string;
  lastHeartbeatServerMs?: number;
}

export interface ExpiredUnsubmittedCandidate {
  id: string;
  studentName: string;
  studentEmail: string;
  studentClass: string;
  assignedFila?: "A" | "B";
  answers: Answers;
  tabSwitches: number;
  pasteAttempts: number;
  locked: boolean;
  lockReason: string;
  effectiveExpiryMs: number;
}


/**
 * Builds the exact same Firestore-rules-compliant deterministic document ID
 * (`isValidId`: `^[a-zA-Z0-9_-]{1,128}$`) used by both StudentView and
 * TeacherDashboard auto-finalization, making race-condition duplicate
 * submissions mathematically impossible.
 */
export function buildDeterministicSubmissionDocId(
  sessionId?: string | null,
  studentPseudoId?: string | null,
  fallbackDocId?: string | null
): string {
  const cleanRunId = String(sessionId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_");
  const cleanPseudo = String(studentPseudoId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_");
  if (cleanRunId && cleanPseudo) {
    return `sub_${cleanRunId}_${cleanPseudo}`.slice(0, 128);
  }
  const cleanFallback = String(fallbackDocId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_");
  if (cleanFallback) {
    return cleanFallback.slice(0, 128);
  }
  return `sub_auto_${Date.now()}_${cleanPseudo || "stu"}`.slice(0, 128);
}

/**
 * Safely parses a serialized `draftAnswersJson` string from `live_students`
 * into a clean `Answers` structure. Never throws on malformed or empty drafts.
 */
export function parseLiveDraftAnswers(rawJson?: string | null): Answers {
  if (!rawJson || typeof rawJson !== "string") {
    return { mc: {}, oe: {}, wbFib: {}, wbRq: {} };
  }
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return { mc: {}, oe: {}, wbFib: {}, wbRq: {} };
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== "object") {
      return { mc: {}, oe: {}, wbFib: {}, wbRq: {} };
    }
    const source = parsed.answers && typeof parsed.answers === "object" ? parsed.answers : parsed;
    return {
      mc: source.mc && typeof source.mc === "object" && !Array.isArray(source.mc) ? { ...source.mc } : {},
      oe: source.oe && typeof source.oe === "object" && !Array.isArray(source.oe) ? { ...source.oe } : {},
      wbFib: source.wbFib && typeof source.wbFib === "object" && !Array.isArray(source.wbFib) ? { ...source.wbFib } : {},
      wbRq: source.wbRq && typeof source.wbRq === "object" && !Array.isArray(source.wbRq) ? { ...source.wbRq } : {},
    };
  } catch {
    return { mc: {}, oe: {}, wbFib: {}, wbRq: {} };
  }
}

/**
 * Computes the true effective deadline (epoch ms) for a single student, taking
 * into account both BES extra time and any individual teacher extension.
 */
export function getEffectiveStudentExpiryMs(
  student: Pick<LiveStudentExpirySnapshot, "besExpiryIso" | "extendedExpiryIso">,
  sessionExpiry?: string | null,
  nowMs: number = Date.now()
): number | null {
  const candidates: number[] = [];
  const baseMs = parseExamExpiryMs(sessionExpiry, nowMs);
  if (baseMs !== null) candidates.push(baseMs);
  const besMs = parseExamExpiryMs(student.besExpiryIso, nowMs);
  if (besMs !== null) candidates.push(besMs);
  const extMs = parseExamExpiryMs(student.extendedExpiryIso, nowMs);
  if (extMs !== null) candidates.push(extMs);
  if (candidates.length === 0) return null;
  return Math.max(...candidates);
}


/**
 * Returns every distinct extended deadline ISO strictly after `baseExpiry`
 * (from `maxExtendedExpiry` plus all non-submitted students' `besExpiryIso`
 * and `extendedExpiryIso`), sorted chronologically so each student cohort is
 * finalized promptly when its own deadline passes.
 */
export function collectExtendedSessionDeadlines(
  baseExpiry?: string | null,
  maxExtendedExpiry?: string | null,
  liveStudents: Array<Pick<LiveStudentExpirySnapshot, "status" | "besExpiryIso" | "extendedExpiryIso">> = [],
  nowMs: number = Date.now()
): string[] {
  const baseMs = parseExamExpiryMs(baseExpiry, nowMs);
  const seen = new Map<number, string>();

  const consider = (iso?: string | null) => {
    if (!iso || typeof iso !== "string") return;
    const ms = parseExamExpiryMs(iso, nowMs);
    if (ms === null) return;
    if (baseMs !== null && ms <= baseMs) return;
    // Bucket by second to avoid duplicate triggers from millisecond drift
    const secBucket = Math.floor(ms / 1000) * 1000;
    if (!seen.has(secBucket)) {
      seen.set(secBucket, new Date(ms).toISOString());
    }
  };

  consider(maxExtendedExpiry);
  for (const st of liveStudents) {
    if (!st || st.status === "submitted") continue;
    consider(st.besExpiryIso);
    consider(st.extendedExpiryIso);
  }
  return Array.from(seen.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, iso]) => iso);
}

/**
 * Merges live student snapshots from Firestore and the server relay without
 * losing drafts or downgrading submitted status or anti-cheat counters.
 */
export function mergeLiveExpirySnapshots(
  firestoreStudents: LiveStudentExpirySnapshot[],
  relayStudents: LiveStudentExpirySnapshot[]
): LiveStudentExpirySnapshot[] {
  const byId = new Map<string, LiveStudentExpirySnapshot>();
  const getHbMs = (s: LiveStudentExpirySnapshot): number => {
    if (typeof s.lastHeartbeatServerMs === "number" && Number.isFinite(s.lastHeartbeatServerMs)) {
      return s.lastHeartbeatServerMs;
    }
    const parsed = Date.parse(s.lastHeartbeat || "");
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const pickLaterIso = (a?: string, b?: string): string | undefined => {
    const aMs = a ? Date.parse(a) : NaN;
    const bMs = b ? Date.parse(b) : NaN;
    if (Number.isFinite(aMs) && Number.isFinite(bMs)) return bMs >= aMs ? b : a;
    return Number.isFinite(bMs) ? b : Number.isFinite(aMs) ? a : (b || a);
  };
  const pickBestDraft = (
    a: LiveStudentExpirySnapshot,
    b: LiveStudentExpirySnapshot,
    isSubmitted: boolean
  ): { draftAnswersJson?: string; draftUpdatedAt?: string } => {
    if (isSubmitted) return { draftAnswersJson: undefined, draftUpdatedAt: a.draftUpdatedAt || b.draftUpdatedAt };
    const aDraft = typeof a.draftAnswersJson === "string" && a.draftAnswersJson.trim() ? a.draftAnswersJson : "";
    const bDraft = typeof b.draftAnswersJson === "string" && b.draftAnswersJson.trim() ? b.draftAnswersJson : "";
    if (!aDraft && !bDraft) return { draftAnswersJson: undefined, draftUpdatedAt: pickLaterIso(a.draftUpdatedAt, b.draftUpdatedAt) };
    if (aDraft && !bDraft) return { draftAnswersJson: aDraft, draftUpdatedAt: a.draftUpdatedAt };
    if (bDraft && !aDraft) return { draftAnswersJson: bDraft, draftUpdatedAt: b.draftUpdatedAt };
    const aUpd = a.draftUpdatedAt ? Date.parse(a.draftUpdatedAt) : NaN;
    const bUpd = b.draftUpdatedAt ? Date.parse(b.draftUpdatedAt) : NaN;
    if (Number.isFinite(aUpd) && Number.isFinite(bUpd) && aUpd !== bUpd) {
      return bUpd > aUpd
        ? { draftAnswersJson: bDraft, draftUpdatedAt: b.draftUpdatedAt }
        : { draftAnswersJson: aDraft, draftUpdatedAt: a.draftUpdatedAt };
    }
    return bDraft.length >= aDraft.length
      ? { draftAnswersJson: bDraft, draftUpdatedAt: b.draftUpdatedAt || a.draftUpdatedAt }
      : { draftAnswersJson: aDraft, draftUpdatedAt: a.draftUpdatedAt || b.draftUpdatedAt };
  };

  for (const s of firestoreStudents || []) {
    if (s && s.id) byId.set(s.id, s);
  }
  for (const r of relayStudents || []) {
    if (!r || !r.id) continue;
    const prev = byId.get(r.id);
    if (!prev) {
      byId.set(r.id, r);
      continue;
    }
    const pMs = getHbMs(prev);
    const rMs = getHbMs(r);
    const newer = rMs >= pMs ? r : prev;
    const older = rMs >= pMs ? prev : r;
    const isSubmitted = prev.status === "submitted" || r.status === "submitted";
    const bestDraft = pickBestDraft(prev, r, isSubmitted);
    byId.set(r.id, {
      ...older,
      ...newer,
      studentName: newer.studentName || older.studentName,
      studentEmail: newer.studentEmail || older.studentEmail,
      studentClass: newer.studentClass || older.studentClass,
      assignedFila: newer.assignedFila || older.assignedFila,
      status: isSubmitted ? "submitted" : newer.status,
      tabSwitches: Math.max(Number(prev.tabSwitches) || 0, Number(r.tabSwitches) || 0),
      pasteAttempts: Math.max(Number(prev.pasteAttempts) || 0, Number(r.pasteAttempts) || 0),
      besExpiryIso: pickLaterIso(prev.besExpiryIso, r.besExpiryIso),
      extendedExpiryIso: pickLaterIso(prev.extendedExpiryIso, r.extendedExpiryIso),
      draftAnswersJson: bestDraft.draftAnswersJson,
      draftUpdatedAt: bestDraft.draftUpdatedAt,
      lastHeartbeatServerMs: Math.max(pMs, rMs) || undefined,
    });
  }
  return Array.from(byId.values());
}

/**
 * Guarantees a Firestore-rules-compliant class label (length >= 2 && <= 40).
 */
export function buildSafeSubmissionClass(
  studentClass?: string | null,
  sessionTargetClass?: string | null
): string {
  const normalizedStudent = normalizeClassLabel(studentClass);
  if (normalizedStudent.length >= 2) return normalizedStudent.slice(0, 40);
  const normalizedSession = normalizeClassLabel(sessionTargetClass);
  if (normalizedSession.length >= 2) return normalizedSession.slice(0, 40);
  return "NON SPEC.";
}

function normalizeEmailKey(email?: string | null): string {
  return String(email || "").trim().toLowerCase();
}

function matchesSessionSubmission(
  sub: Pick<SavedSubmission, "Pin" | "Session_Id">,
  cleanPin: string,
  cleanSessionId: string
): boolean {
  const subPin = String(sub.Pin || "").trim().toUpperCase();
  if (!subPin || subPin !== cleanPin) return false;
  if (cleanSessionId) {
    const subSid = String(sub.Session_Id || "").trim();
    if (subSid && subSid !== cleanSessionId) return false;
  }
  return true;
}

function isActivelySelfEvaluating(
  st: Pick<LiveStudentExpirySnapshot, "status" | "locked" | "lastHeartbeat" | "lastHeartbeatServerMs">,
  nowMs: number,
  deferWindowMs: number
): boolean {
  if (deferWindowMs <= 0) return false;
  if (st.status !== "self_evaluating" || st.locked) return false;
  const hbMs =
    typeof st.lastHeartbeatServerMs === "number" && Number.isFinite(st.lastHeartbeatServerMs)
      ? st.lastHeartbeatServerMs
      : Date.parse(st.lastHeartbeat || "");
  if (!Number.isFinite(hbMs)) return false;
  return nowMs - hbMs <= deferWindowMs;
}

/**
 * Returns true when a pending ("N.V.") submission is eligible for automatic AI
 * grading/recalculation. Explicitly excludes sessions/submissions where the
 * teacher disabled AI open-ended grading ("Valutazione senza IA", D.M. 215/2026).
 */
export function isSubmissionEligibleForAutoAiRetry(
  sub: Pick<
    SavedSubmission,
    "Voto_Suggerito" | "Full_Evaluation" | "Tipo" | "Domande_Esame" | "Risposte_Studente"
  > & {
    Feedback_Generale?: string;
    Convalida_Docente_At?: string;
    Voto_Originale_IA?: string;
  },
  sessionDisableAiOpenGrading?: boolean
): boolean {
  if (!isSubmissionPendingGrade(sub)) return false;
  if (sessionDisableAiOpenGrading === true) return false;
  const ev = safeParseJson(sub.Full_Evaluation);
  if (ev && typeof ev === "object") {
    if (ev.aiOpenGradingDisabled === true) {
      return false;
    }
    const reasonLower = String(ev.manualReviewReason || "").toLowerCase();
    if (
      reasonLower.includes("valutazione senza ia") ||
      reasonLower.includes("riservate interamente alla correzione manuale")
    ) {
      return false;
    }
  }
  const feedbackLower = String(sub.Feedback_Generale || "").toLowerCase();
  if (
    feedbackLower.includes("valutazione senza ia") ||
    feedbackLower.includes("riservate interamente alla correzione manuale")
  ) {
    return false;
  }
  if (
    sub.Domande_Esame !== undefined &&
    sub.Domande_Esame !== null &&
    String(sub.Domande_Esame).trim() !== ""
  ) {
    const examObj = safeParseJson(sub.Domande_Esame);
    if (examObj && typeof examObj === "object") {
      const totalQuestions =
        collectExamMultipleChoice(examObj).length +
        collectQuizOpenEnded(examObj).length +
        collectWorkbookFillInTheBlank(examObj).length +
        collectWorkbookReflections(examObj).length;
      if (totalQuestions === 0) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Returns every pending ("N.V.") submission belonging to the given PIN/session
 * that is eligible for automatic recalculation.
 */
export function selectPendingNvSubmissionsForSession(
  submissions: SavedSubmission[],
  sessionPin: string,
  sessionId?: string | null,
  options?: { disableAiOpenGrading?: boolean }
): SavedSubmission[] {
  const cleanPin = String(sessionPin || "").trim().toUpperCase();
  const cleanSid = String(sessionId || "").trim();
  if (!cleanPin || !Array.isArray(submissions)) return [];
  return submissions.filter(
    (sub) =>
      matchesSessionSubmission(sub, cleanPin, cleanSid) &&
      isSubmissionEligibleForAutoAiRetry(sub, options?.disableAiOpenGrading)
  );
}

/**
 * Partitions pending ("N.V.") submissions into two disjoint buckets:
 * - `aiRecoverable`: eligible for automatic or bulk AI recalculation
 * - `manualNoAi`: intentionally awaiting manual teacher grading ("Valutazione senza IA")
 */
export function partitionPendingNvSubmissions(
  submissions: SavedSubmission[],
  sessions: AutoRecoverSessionRef[] = []
): { aiRecoverable: SavedSubmission[]; manualNoAi: SavedSubmission[] } {
  const aiRecoverable: SavedSubmission[] = [];
  const manualNoAi: SavedSubmission[] = [];
  if (!Array.isArray(submissions) || submissions.length === 0) {
    return { aiRecoverable, manualNoAi };
  }
  const sessionList = Array.isArray(sessions) ? sessions : [];

  for (const sub of submissions) {
    if (!sub || !isSubmissionPendingGrade(sub)) continue;
    const cleanPin = String(sub.Pin || "").trim().toUpperCase();
    const cleanSid = String(sub.Session_Id || "").trim();
    const matchedSession = cleanPin
      ? sessionList.find((s) => {
          const sPin = String(s.pin || "").trim().toUpperCase();
          if (sPin !== cleanPin) return false;
          const sSid = String(s.sessionId || "").trim();
          if (sSid && cleanSid && sSid !== cleanSid) return false;
          return true;
        })
      : undefined;

    if (isSubmissionEligibleForAutoAiRetry(sub, matchedSession?.disableAiOpenGrading)) {
      aiRecoverable.push(sub);
    } else {
      manualNoAi.push(sub);
    }
  }
  return { aiRecoverable, manualNoAi };
}

export interface AutoRecoverSessionRef {
  pin: string;
  sessionId?: string | null;
  expiry?: string | null;
  maxExtendedExpiry?: string | null;
  active?: boolean;
  archived?: boolean;
  disableAiOpenGrading?: boolean;
}

export interface DueSessionExpiryFinalization {
  pin: string;
  key: string;
  targetMs: number;
  delayMs: number;
}

/**
 * Evaluates all non-terminated, non-archived timed sessions and returns any
 * base (`expiry`) or extended (`maxExtendedExpiry`) deadlines that have just
 * elapsed (or elapsed within `recentExpiryWindowMs`) and have not yet been
 * finalized.
 *
 * IMPORTANT: intentionally inspects `active !== false && !archived` rather than
 * `expiry > now`, so a session is NOT dropped at the exact moment its deadline
 * expires.
 */
export function selectDueSessionExpiryFinalizations(params: {
  sessions: AutoRecoverSessionRef[];
  nowMs?: number;
  seenFutureKeys: Set<string>;
  alreadyFinalizedKeys: Set<string>;
  recentExpiryWindowMs?: number;
  graceWindowMs?: number;
}): DueSessionExpiryFinalization[] {
  const nowMs = typeof params.nowMs === "number" && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  const recentWindowMs = Math.max(60_000, Number(params.recentExpiryWindowMs ?? 6 * 60 * 60 * 1000));
  const graceWindowMs = Math.max(2_500, Number(params.graceWindowMs ?? 18_000));
  const due: DueSessionExpiryFinalization[] = [];

  for (const s of params.sessions || []) {
    if (!s || s.active === false || s.archived || !s.expiry) continue;
    const cleanPin = String(s.pin || "").trim().toUpperCase();
    if (!cleanPin) continue;
    const sid = String(s.sessionId || "").trim();

    const deadlines: string[] = [String(s.expiry)];
    if (s.maxExtendedExpiry && s.maxExtendedExpiry !== s.expiry) {
      deadlines.push(String(s.maxExtendedExpiry));
    }

    for (const deadlineIso of deadlines) {
      const targetMs = parseExamExpiryMs(deadlineIso, nowMs);
      if (targetMs === null) continue;
      const key = `${cleanPin}|${sid}|${targetMs}`;
      if (targetMs > nowMs) {
        params.seenFutureKeys.add(key);
        continue;
      }
      if (params.alreadyFinalizedKeys.has(key)) continue;

      const elapsedSinceExpiryMs = nowMs - targetMs;
      const isLiveTransition = params.seenFutureKeys.has(key);
      if (!isLiveTransition && elapsedSinceExpiryMs > recentWindowMs) {
        continue;
      }

      params.alreadyFinalizedKeys.add(key);
      const delayMs =
        elapsedSinceExpiryMs < graceWindowMs
          ? Math.max(2_500, graceWindowMs - elapsedSinceExpiryMs)
          : 2_500;
      due.push({ pin: cleanPin, key, targetMs, delayMs });
    }
  }
  return due;
}

export interface OrphanArchivedSessionCandidate {
  pin: string;
  sessionId?: string | null;
  active?: boolean;
  archived?: boolean;
  deferSolutions?: boolean;
  solutionsReleased?: boolean;
  autoReleaseSolutions?: boolean;
  expiry?: string | null;
  createdAt?: string | null;
  maxExtendedExpiry?: string | null;
  besOptions?: { extraTimePercent?: number } | null;
}

/**
 * Selects closed/archived sessions whose deferred solutions are already
 * globally unlocked (either manually released or matured auto-release) AND
 * which have zero remaining `Soluzioni_Differite: true` submissions, so they
 * can be safely deleted from `active_sessions` without wasting Firestore reads.
 */
export function selectOrphanedArchivedSessionsToPurge(params: {
  sessions: OrphanArchivedSessionCandidate[];
  submissions: Array<Pick<SavedSubmission, "Pin" | "Session_Id" | "Soluzioni_Differite">>;
  nowMs?: number;
}): string[] {
  const nowMs = typeof params.nowMs === "number" && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  const subs = Array.isArray(params.submissions) ? params.submissions : [];
  const pinsToPurge: string[] = [];

  for (const s of params.sessions || []) {
    if (!s || s.active || !s.archived) continue;
    const cleanPin = String(s.pin || "").trim().toUpperCase();
    if (!cleanPin) continue;

    const besPct =
      s.besOptions?.extraTimePercent === 50
        ? 50
        : s.besOptions?.extraTimePercent === 25
        ? 25
        : 0;
    const unlockedGlobally =
      !s.deferSolutions ||
      isDeferredUnlockedForStudent({
        deferSolutions: true,
        solutionsReleased: Boolean(s.solutionsReleased),
        autoReleaseSolutions: Boolean(s.autoReleaseSolutions),
        expiry: s.expiry,
        createdAt: s.createdAt,
        maxExtendedExpiry: s.maxExtendedExpiry,
        besExtraTimePercent: besPct,
        nowMs,
      });
    if (!unlockedGlobally) continue;

    const cleanSid = String(s.sessionId || "").trim();
    const hasStillLockedSubmission = subs.some((sub) => {
      if (!sub?.Soluzioni_Differite) return false;
      const subPin = String(sub.Pin || "").trim().toUpperCase();
      if (subPin !== cleanPin) return false;
      const subSid = String(sub.Session_Id || "").trim();
      if (cleanSid && subSid && subSid !== cleanSid) return false;
      return true;
    });
    if (!hasStillLockedSubmission) {
      pinsToPurge.push(cleanPin);
    }
  }
  return pinsToPurge;
}

/**
 * Selects recent pending ("N.V.") submissions from expired sessions where
 * automatic AI grading IS enabled (`disableAiOpenGrading !== true`), bounded
 * by a per-submission retry cap so TeacherDashboard can resolve them
 * automatically without requiring a manual "Ricalcola N.V." click.
 */
export function selectAutoRecoverableExpiredNvSubmissions(params: {
  submissions: SavedSubmission[];
  sessions: AutoRecoverSessionRef[];
  nowMs?: number;
  attemptedCounts?: Map<string, number>;
  maxAttemptsPerSubmission?: number;
  maxSubmissionAgeMs?: number;
}): SavedSubmission[] {
  const nowMs = typeof params.nowMs === "number" && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  const maxAttempts = Math.max(1, Number(params.maxAttemptsPerSubmission ?? 2));
  const maxAgeMs = Math.max(60_000, Number(params.maxSubmissionAgeMs ?? 24 * 60 * 60 * 1000));
  const sessions = Array.isArray(params.sessions) ? params.sessions : [];

  const result: SavedSubmission[] = [];
  for (const sub of params.submissions || []) {
    if (!sub?.id) continue;
    const tries = params.attemptedCounts?.get(sub.id) || 0;
    if (tries >= maxAttempts) continue;

    // Never auto-retry ancient historical records on dashboard load
    const subTsMs = parseFlexibleTimestampMs(sub.Timestamp);
    if (subTsMs !== null && nowMs - subTsMs > maxAgeMs) continue;

    const cleanPin = String(sub.Pin || "").trim().toUpperCase();
    const cleanSid = String(sub.Session_Id || "").trim();

    const matchedSession = cleanPin
      ? sessions.find((s) => {
          const sPin = String(s.pin || "").trim().toUpperCase();
          if (sPin !== cleanPin) return false;
          const sSid = String(s.sessionId || "").trim();
          if (sSid && cleanSid && sSid !== cleanSid) return false;
          return true;
        })
      : undefined;

    if (!isSubmissionEligibleForAutoAiRetry(sub, matchedSession?.disableAiOpenGrading)) {
      continue;
    }

    const autoExpiredMarker = /chiusura automatica a fine tempo|consegna automatica a fine tempo/i.test(
      String(sub.Autovalutazione || "")
    );

    let isExpiredContext = false;
    if (matchedSession) {
      const expMs = parseExamExpiryMs(matchedSession.expiry, nowMs);
      if (expMs !== null && expMs <= nowMs) {
        isExpiredContext = true;
      } else if (matchedSession.archived || matchedSession.active === false) {
        isExpiredContext = true;
      } else if (autoExpiredMarker) {
        isExpiredContext = true;
      }
    } else if (autoExpiredMarker) {
      // Session doc already terminated/deleted after expiry, yet submission was auto-expired in N.V.
      isExpiredContext = true;
    }

    if (isExpiredContext) {
      result.push(sub);
    }
  }
  return result;
}

/**
 * Counts how many expired unsubmitted students are currently actively
 * completing their own `self_evaluating` submission within `deferWindowMs`,
 * so the teacher monitor knows to schedule one follow-up sweep without
 * launching duplicate AI calls during the initial expiry burst.
 */
export function countDeferredSelfEvaluatingLiveStudents(params: {
  liveStudents: LiveStudentExpirySnapshot[];
  existingSubmissions: Array<Pick<SavedSubmission, "Email" | "Pin" | "Session_Id">>;
  sessionPin: string;
  sessionId?: string | null;
  sessionExpiry?: string | null;
  nowMs?: number;
  deferActiveSelfEvaluatingMs?: number;
}): number {
  const cleanPin = String(params.sessionPin || "").trim().toUpperCase();
  const cleanSid = String(params.sessionId || "").trim();
  const nowMs = typeof params.nowMs === "number" && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  const deferWindowMs = Math.max(0, Number(params.deferActiveSelfEvaluatingMs || 0));
  if (!cleanPin || deferWindowMs <= 0 || !Array.isArray(params.liveStudents)) return 0;

  const submittedEmails = new Set<string>();
  for (const sub of params.existingSubmissions || []) {
    if (!matchesSessionSubmission(sub, cleanPin, cleanSid)) continue;
    const emailKey = normalizeEmailKey(sub.Email);
    if (emailKey) submittedEmails.add(emailKey);
  }
  for (const st of params.liveStudents) {
    if (st?.status === "submitted") {
      const emailKey = normalizeEmailKey(st.studentEmail);
      if (emailKey) submittedEmails.add(emailKey);
    }
  }

  const deferredEmails = new Set<string>();
  for (const st of params.liveStudents) {
    if (!st || st.status === "submitted") continue;
    const emailKey = normalizeEmailKey(st.studentEmail);
    if (!emailKey || submittedEmails.has(emailKey)) continue;
    const effectiveExpiryMs = getEffectiveStudentExpiryMs(st, params.sessionExpiry, nowMs);
    if (effectiveExpiryMs === null || effectiveExpiryMs > nowMs) continue;
    if (isActivelySelfEvaluating(st, nowMs, deferWindowMs)) {
      deferredEmails.add(emailKey);
    }
  }
  return deferredEmails.size;
}

/**
 * Selects live_students who have NOT yet submitted AND whose individual
 * effective deadline (including BES / personal extensions) has already passed.
 * When `deferActiveSelfEvaluatingMs` is positive (auto-triggered first sweep),
 * students actively finishing their own `self_evaluating` pipeline are skipped
 * so they don't trigger duplicate AI evaluations during the expiry burst.
 */
export function selectUnsubmittedExpiredLiveStudents(params: {
  liveStudents: LiveStudentExpirySnapshot[];
  existingSubmissions: Array<Pick<SavedSubmission, "Email" | "Pin" | "Session_Id">>;
  sessionPin: string;
  sessionId?: string | null;
  sessionExpiry?: string | null;
  sessionTargetClass?: string | null;
  nowMs?: number;
  deferActiveSelfEvaluatingMs?: number;
}): ExpiredUnsubmittedCandidate[] {
  const cleanPin = String(params.sessionPin || "").trim().toUpperCase();
  const cleanSid = String(params.sessionId || "").trim();
  const nowMs = typeof params.nowMs === "number" && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  const deferWindowMs = Math.max(0, Number(params.deferActiveSelfEvaluatingMs || 0));
  if (!cleanPin || !Array.isArray(params.liveStudents)) return [];

  const submittedEmails = new Set<string>();
  for (const sub of params.existingSubmissions || []) {
    if (!matchesSessionSubmission(sub, cleanPin, cleanSid)) continue;
    const emailKey = normalizeEmailKey(sub.Email);
    if (emailKey) submittedEmails.add(emailKey);
  }
  const activelySelfEvaluatingEmails = new Set<string>();
  const stillActiveEmails = new Set<string>();
  for (const st of params.liveStudents) {
    if (!st) continue;
    const emailKey = normalizeEmailKey(st.studentEmail);
    if (!emailKey) continue;
    if (st.status === "submitted") {
      submittedEmails.add(emailKey);
    } else {
      if (isActivelySelfEvaluating(st, nowMs, deferWindowMs)) {
        activelySelfEvaluatingEmails.add(emailKey);
      }
      const docExpiryMs = getEffectiveStudentExpiryMs(st, params.sessionExpiry, nowMs);
      if (docExpiryMs !== null && docExpiryMs > nowMs) {
        stillActiveEmails.add(emailKey);
      }
    }
  }

  const seenEmails = new Set<string>();
  const candidates: ExpiredUnsubmittedCandidate[] = [];

  for (const st of params.liveStudents) {
    if (!st || st.status === "submitted") continue;
    const email = String(st.studentEmail || "").trim();
    const emailKey = normalizeEmailKey(email);
    if (
      !emailKey ||
      submittedEmails.has(emailKey) ||
      activelySelfEvaluatingEmails.has(emailKey) ||
      stillActiveEmails.has(emailKey) ||
      seenEmails.has(emailKey)
    ) {
      continue;
    }

    const effectiveExpiryMs = getEffectiveStudentExpiryMs(st, params.sessionExpiry, nowMs);
    if (effectiveExpiryMs === null || effectiveExpiryMs > nowMs) continue;

    seenEmails.add(emailKey);
    const assignedFila = st.assignedFila === "A" || st.assignedFila === "B" ? st.assignedFila : undefined;
    const tabSwitches = Number.isFinite(Number(st.tabSwitches))
      ? Math.min(10000, Math.max(0, Math.floor(Number(st.tabSwitches))))
      : 0;
    const pasteAttempts = Number.isFinite(Number(st.pasteAttempts))
      ? Math.min(10000, Math.max(0, Math.floor(Number(st.pasteAttempts))))
      : 0;

    candidates.push({
      id: String(st.id || ""),
      studentName: String(st.studentName || "Studente").trim().slice(0, 200) || "Studente",
      studentEmail: email.slice(0, 200),
      studentClass: buildSafeSubmissionClass(st.studentClass, params.sessionTargetClass),
      assignedFila,
      answers: parseLiveDraftAnswers(st.draftAnswersJson),
      tabSwitches,
      pasteAttempts,
      locked: Boolean(st.locked),
      lockReason: String(st.lockReason || "").trim().slice(0, 400),
      effectiveExpiryMs,
    });
  }

  return candidates;
}
