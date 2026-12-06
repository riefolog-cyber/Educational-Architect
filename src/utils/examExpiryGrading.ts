import type { Answers, SavedSubmission } from "../types";
import { normalizeClassLabel } from "./classGrouping";
import { parseExamExpiryMs } from "./examTimeGate";
import { isSubmissionPendingGrade } from "../utils";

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
 * Finds the latest individual BES or teacher-extended deadline strictly after
 * the base session expiry, so the live monitor can automatically run a final
 * grading pass when extended students also finish.
 */
export function getLatestExtendedSessionExpiryIso(
  baseExpiry?: string | null,
  maxExtendedExpiry?: string | null,
  liveStudents: Array<Pick<LiveStudentExpirySnapshot, "status" | "besExpiryIso" | "extendedExpiryIso">> = [],
  nowMs: number = Date.now()
): string | null {
  const deadlines = collectExtendedSessionDeadlines(baseExpiry, maxExtendedExpiry, liveStudents, nowMs);
  return deadlines.length > 0 ? deadlines[deadlines.length - 1] : null;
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
 * Returns every pending ("N.V.") submission belonging to the given PIN/session.
 */
export function selectPendingNvSubmissionsForSession(
  submissions: SavedSubmission[],
  sessionPin: string,
  sessionId?: string | null
): SavedSubmission[] {
  const cleanPin = String(sessionPin || "").trim().toUpperCase();
  const cleanSid = String(sessionId || "").trim();
  if (!cleanPin || !Array.isArray(submissions)) return [];
  return submissions.filter(
    (sub) =>
      matchesSessionSubmission(sub, cleanPin, cleanSid) &&
      isSubmissionPendingGrade(sub)
  );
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
