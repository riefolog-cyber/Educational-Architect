/**
 * Pure Firestore REST parsing, timestamp arbitration, and live-student state merge helpers
 * extracted from server.ts for modularity and direct unit testability.
 */

export const ALLOWED_LIVE_STATUSES = new Set([
  "waiting",
  "in_progress",
  "self_evaluating",
  "submitted",
  "offline",
]);

export interface LiveRelayStudent {
  id: string;
  studentName: string;
  studentEmail: string;
  studentClass?: string;
  answeredCount: number;
  totalQuestions: number;
  mcDoneCount?: number;
  openDoneCount?: number;
  currentProgressPercent: number;
  tabSwitches: number;
  pasteAttempts: number;
  splitScreenAttempts?: number;
  lastHeartbeat: string;
  lastHeartbeatServerMs: number;
  status: "waiting" | "in_progress" | "self_evaluating" | "submitted" | "offline";
  joinedAt?: string;
  sessionRunId?: string;
  locked?: boolean;
  lockState?: "locked" | "unlocked";
  lockReason?: string;
  lockedAt?: string;
  lockId?: string;
  unlockedLockId?: string;
  assignedFila?: "A" | "B";
  besExpiryIso?: string;
  extendedExpiryIso?: string;
  remoteUnlockId?: string;
  unlockedAt?: string;
  teacherNotice?: string;
  teacherNoticeAt?: string;
  teacherNoticeAckAt?: string;
  classNoticeAckAt?: string;
  draftAnswersJson?: string;
  draftUpdatedAt?: string;
  sessionTokenEnforced?: boolean;
}

export interface LiveRelaySessionFlags {
  allowQuestionReadAloud?: boolean;
  allowRecoveryPlan?: boolean;
  disableAiOpenGrading?: boolean;
  solutionsReleased?: boolean;
  solutionsReleasedAt?: string;
  releasedClasses?: string[];
  autoReleaseSolutions?: boolean;
  enforceMinSubmitTime?: boolean;
  zeroPiiMode?: boolean;
}

export interface LiveRelayUnlockTombstone {
  remoteUnlockId: string;
  unlockedAt: string;
  unlockedLockId?: string;
}

export interface LiveRelayRoom {
  updatedAt: number;
  students: Map<string, LiveRelayStudent>;
  recentUnlocks?: Map<string, LiveRelayUnlockTombstone>;
  classNotice?: string;
  classNoticeAt?: string;
  classNoticeTargetClass?: string;
  classNoticeClearedAt?: string;
  sessionExpiryIso?: string;
  maxExtendedExpiryIso?: string;
  sessionFlags?: LiveRelaySessionFlags;
}

export function pickLaterIsoTimestamp(
  baseIso: string | null | undefined,
  candidateIso: string | null | undefined
): string | null {
  const cleanBase = typeof baseIso === "string" ? baseIso.trim() : "";
  const cleanCandidate = typeof candidateIso === "string" ? candidateIso.trim() : "";
  if (!cleanCandidate) return cleanBase || null;
  const candidateMs = Date.parse(cleanCandidate);
  if (!Number.isFinite(candidateMs)) return cleanBase || null;
  const baseMs = cleanBase ? Date.parse(cleanBase) : 0;
  if (!Number.isFinite(baseMs) || candidateMs > baseMs) {
    return cleanCandidate;
  }
  return cleanBase || null;
}

export function parseFsString(field: any): string {
  return typeof field?.stringValue === "string" ? field.stringValue : "";
}

export function parseFsNumber(field: any, fallback = 0): number {
  if (field?.integerValue !== undefined) {
    const n = Number(field.integerValue);
    return Number.isFinite(n) ? n : fallback;
  }
  if (field?.doubleValue !== undefined) {
    const n = Number(field.doubleValue);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

export function parseFsOptionalNumber(field: any): number | undefined {
  if (field?.integerValue !== undefined) {
    const n = Number(field.integerValue);
    return Number.isFinite(n) ? n : undefined;
  }
  if (field?.doubleValue !== undefined) {
    const n = Number(field.doubleValue);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

export function parseFsBool(field: any): boolean {
  return field?.booleanValue === true;
}

export function parseFsTimestampMs(field: any): number | undefined {
  const raw =
    typeof field?.timestampValue === "string"
      ? field.timestampValue
      : typeof field?.stringValue === "string"
      ? field.stringValue
      : "";
  if (!raw) return undefined;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : undefined;
}

export function parseFirestoreLiveStudentDoc(docObj: any): LiveRelayStudent | null {
  if (!docObj || typeof docObj !== "object" || !docObj.fields) return null;
  const namePath = String(docObj.name || "");
  const docId = namePath.split("/").pop() || "";
  if (!docId) return null;
  const f = docObj.fields || {};
  const rawStatus = parseFsString(f.status);
  const status: LiveRelayStudent["status"] = ALLOWED_LIVE_STATUSES.has(rawStatus)
    ? (rawStatus as LiveRelayStudent["status"])
    : "in_progress";
  const lastHbIso = parseFsString(f.lastHeartbeat) || new Date().toISOString();
  const serverMs =
    parseFsTimestampMs(f.lastHeartbeatServer) ??
    (Number.isFinite(Date.parse(lastHbIso)) ? Date.parse(lastHbIso) : Date.now());
  const rawFila = parseFsString(f.assignedFila);
  const isLocked = parseFsBool(f.locked) || parseFsString(f.lockState) === "locked";
  return {
    id: docId,
    studentName: parseFsString(f.studentName) || "Studente",
    studentEmail: parseFsString(f.studentEmail),
    studentClass: parseFsString(f.studentClass) || undefined,
    answeredCount: parseFsNumber(f.answeredCount, 0),
    totalQuestions: Math.max(1, parseFsNumber(f.totalQuestions, 1)),
    mcDoneCount: parseFsOptionalNumber(f.mcDoneCount),
    openDoneCount: parseFsOptionalNumber(f.openDoneCount),
    currentProgressPercent: parseFsNumber(f.currentProgressPercent, 0),
    tabSwitches: parseFsNumber(f.tabSwitches, 0),
    pasteAttempts: parseFsNumber(f.pasteAttempts, 0),
    splitScreenAttempts: parseFsNumber(f.splitScreenAttempts, 0),
    lastHeartbeat: lastHbIso,
    lastHeartbeatServerMs: serverMs,
    status,
    joinedAt: parseFsString(f.joinedAt) || undefined,
    sessionRunId: parseFsString(f.sessionRunId) || undefined,
    locked: isLocked,
    lockState: isLocked ? "locked" : "unlocked",
    lockReason: parseFsString(f.lockReason),
    lockedAt: parseFsString(f.lockedAt),
    lockId: parseFsString(f.lockId) || undefined,
    assignedFila: rawFila === "A" || rawFila === "B" ? rawFila : undefined,
    besExpiryIso: parseFsString(f.besExpiryIso) || undefined,
    extendedExpiryIso: parseFsString(f.extendedExpiryIso) || undefined,
    remoteUnlockId: parseFsString(f.remoteUnlockId) || undefined,
    unlockedAt: parseFsString(f.unlockedAt) || undefined,
    unlockedLockId: parseFsString(f.unlockedLockId) || undefined,
    teacherNotice: f.teacherNotice?.stringValue !== undefined ? String(f.teacherNotice.stringValue) : undefined,
    teacherNoticeAt: parseFsString(f.teacherNoticeAt) || undefined,
    teacherNoticeAckAt: parseFsString(f.teacherNoticeAckAt) || undefined,
    classNoticeAckAt: parseFsString(f.classNoticeAckAt) || undefined,
    draftAnswersJson: parseFsString(f.draftAnswersJson) || undefined,
    draftUpdatedAt: parseFsString(f.draftUpdatedAt) || undefined,
  };
}

export function omitUndefinedFields<T extends Record<string, any>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      (out as any)[k] = v;
    }
  }
  return out;
}

export function mergeTwoLiveStudents(a: LiveRelayStudent, b: LiveRelayStudent): LiveRelayStudent {
  const aMs = a.lastHeartbeatServerMs || Date.parse(a.lastHeartbeat || "") || 0;
  const bMs = b.lastHeartbeatServerMs || Date.parse(b.lastHeartbeat || "") || 0;
  const newer = bMs >= aMs ? b : a;
  const older = bMs >= aMs ? a : b;

  // Never merge progress, locks, or submission state across two distinct exam runs reusing the same PIN
  const runA = String(a.sessionRunId || "").trim();
  const runB = String(b.sessionRunId || "").trim();
  if (runA && runB && runA !== runB) {
    return { ...newer, lastHeartbeatServerMs: Math.max(aMs, bMs) };
  }

  // Preserve explicit teacher unlock if it is newer than lock
  const unlockA = a.unlockedAt ? Date.parse(a.unlockedAt) : 0;
  const unlockB = b.unlockedAt ? Date.parse(b.unlockedAt) : 0;
  const lockA = a.lockedAt ? Date.parse(a.lockedAt) : 0;
  const lockB = b.lockedAt ? Date.parse(b.lockedAt) : 0;
  const maxUnlock = Math.max(unlockA || 0, unlockB || 0);
  const maxLock = Math.max(lockA || 0, lockB || 0);
  let mergedLocked = Boolean(newer.locked);
  const hasUnlockProof = Boolean(a.remoteUnlockId || b.remoteUnlockId);
  if (a.locked !== b.locked) {
    if (maxUnlock > 0 && maxUnlock >= maxLock) {
      mergedLocked = false;
    } else if (maxLock > maxUnlock) {
      mergedLocked = true;
    }
  } else if (mergedLocked && hasUnlockProof && maxUnlock > 0 && maxUnlock >= maxLock) {
    mergedLocked = false;
  }
  const mergedStatus = a.status === "submitted" || b.status === "submitted" ? "submitted" : newer.status;
  let mergedDraft: string | undefined;
  let mergedDraftUpdatedAt: string | undefined;
  if (mergedStatus !== "submitted") {
    const aDraft = typeof a.draftAnswersJson === "string" && a.draftAnswersJson.trim() ? a.draftAnswersJson : "";
    const bDraft = typeof b.draftAnswersJson === "string" && b.draftAnswersJson.trim() ? b.draftAnswersJson : "";
    if (aDraft && bDraft) {
      const aUpd = a.draftUpdatedAt ? Date.parse(a.draftUpdatedAt) : NaN;
      const bUpd = b.draftUpdatedAt ? Date.parse(b.draftUpdatedAt) : NaN;
      if (Number.isFinite(aUpd) && Number.isFinite(bUpd) && aUpd !== bUpd) {
        mergedDraft = bUpd > aUpd ? bDraft : aDraft;
        mergedDraftUpdatedAt = bUpd > aUpd ? b.draftUpdatedAt : a.draftUpdatedAt;
      } else {
        mergedDraft = bDraft.length >= aDraft.length ? bDraft : aDraft;
        mergedDraftUpdatedAt =
          bDraft.length >= aDraft.length
            ? b.draftUpdatedAt || a.draftUpdatedAt
            : a.draftUpdatedAt || b.draftUpdatedAt;
      }
    } else if (aDraft) {
      mergedDraft = aDraft;
      mergedDraftUpdatedAt = a.draftUpdatedAt;
    } else if (bDraft) {
      mergedDraft = bDraft;
      mergedDraftUpdatedAt = b.draftUpdatedAt;
    }
  }
  const noticeAtA = a.teacherNoticeAt ? Date.parse(a.teacherNoticeAt) : 0;
  const noticeAtB = b.teacherNoticeAt ? Date.parse(b.teacherNoticeAt) : 0;
  let mergedNotice: string | undefined;
  let mergedNoticeAt: string | undefined;
  if ((noticeAtA || 0) > (noticeAtB || 0)) {
    mergedNotice = a.teacherNotice;
    mergedNoticeAt = a.teacherNoticeAt;
  } else if ((noticeAtB || 0) > (noticeAtA || 0)) {
    mergedNotice = b.teacherNotice;
    mergedNoticeAt = b.teacherNoticeAt;
  } else {
    mergedNotice = newer.teacherNotice !== undefined ? newer.teacherNotice : older.teacherNotice;
    mergedNoticeAt = newer.teacherNoticeAt !== undefined ? newer.teacherNoticeAt : older.teacherNoticeAt;
  }
  return {
    ...older,
    ...omitUndefinedFields(newer),
    studentName: newer.studentName || older.studentName || "Studente",
    studentEmail: newer.studentEmail || older.studentEmail,
    studentClass: newer.studentClass || older.studentClass,
    answeredCount: Math.max(a.answeredCount || 0, b.answeredCount || 0),
    totalQuestions: Math.max(a.totalQuestions || 1, b.totalQuestions || 1),
    currentProgressPercent: Math.max(a.currentProgressPercent || 0, b.currentProgressPercent || 0),
    tabSwitches: Math.max(a.tabSwitches || 0, b.tabSwitches || 0),
    pasteAttempts: Math.max(a.pasteAttempts || 0, b.pasteAttempts || 0),
    splitScreenAttempts: Math.max(a.splitScreenAttempts || 0, b.splitScreenAttempts || 0),
    status: mergedStatus,
    draftAnswersJson: mergedDraft,
    draftUpdatedAt: mergedDraftUpdatedAt,
    locked: mergedLocked,
    lockState: mergedLocked ? "locked" : "unlocked",
    lockReason: mergedLocked ? newer.lockReason || older.lockReason || "" : "",
    lockedAt: mergedLocked ? newer.lockedAt || older.lockedAt || "" : "",
    lockId: mergedLocked ? newer.lockId || older.lockId || "" : "",
    remoteUnlockId: mergedLocked ? "" : newer.remoteUnlockId || older.remoteUnlockId || "",
    unlockedAt: mergedLocked ? "" : newer.unlockedAt || older.unlockedAt || "",
    unlockedLockId: mergedLocked ? "" : newer.unlockedLockId || older.unlockedLockId || "",
    teacherNotice: mergedNotice,
    teacherNoticeAt: mergedNoticeAt,
    extendedExpiryIso: newer.extendedExpiryIso || older.extendedExpiryIso,
    lastHeartbeatServerMs: Math.max(aMs, bMs),
  };
}

/** Reconciles an incoming live heartbeat record against existing Firestore monotonic anti-cheat floors. */
export function reconcileLiveStudentWithExistingFs(
  record: LiveRelayStudent,
  existingFs: LiveRelayStudent
): LiveRelayStudent {
  const locked = Boolean(record.locked || existingFs.locked);
  return {
    ...record,
    studentEmail: existingFs.studentEmail || record.studentEmail,
    joinedAt: existingFs.joinedAt || record.joinedAt,
    assignedFila: existingFs.assignedFila || record.assignedFila,
    tabSwitches: Math.max(record.tabSwitches || 0, existingFs.tabSwitches || 0),
    pasteAttempts: Math.max(record.pasteAttempts || 0, existingFs.pasteAttempts || 0),
    splitScreenAttempts: Math.max(record.splitScreenAttempts || 0, existingFs.splitScreenAttempts || 0),
    locked,
    lockState: locked ? "locked" : "unlocked",
    lockId: record.locked ? record.lockId || existingFs.lockId || "" : existingFs.lockId || "",
    lockReason: record.locked ? record.lockReason : existingFs.lockReason || "",
    lockedAt: record.locked ? record.lockedAt : existingFs.lockedAt || "",
  };
}
