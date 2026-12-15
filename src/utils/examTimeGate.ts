/**
 * Minimum exam-time submission gate (70% rule).
 * Prevents premature submission before at least 70% of the scheduled exam duration has elapsed,
 * encouraging careful review while remaining fair for BES/DSA accommodations and untimed demos.
 */

export const MIN_SUBMIT_ELAPSED_RATIO = 0.7;
const MAX_SAME_DAY_EXAM_WINDOW_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface EarlySubmitGateInput {
  /** When false, disables the 70% minimum-time submission lock completely. Defaults to true. */
  enabled?: boolean;
  expiryTime?: string | null;
  /** Optional standard class expiry timestamp (ms) so BES/DSA extra time never penalizes the student with a longer wait. */
  baseSessionExpiryMs?: number | null;
  sessionCreatedAt?: string | null;
  studentStartedAtIso?: string | null;
  nowMs?: number;
  minRatio?: number;
}

/**
 * Resolves whether the 70% minimum exam-time submission lock should be active for a session.
 * Explicit `enforceMinSubmitTime` always wins; for legacy sessions created before this flag existed,
 * falls back to `deferSolutions !== false` so disabling deferred solutions never traps students in a 70% wait.
 */
export function resolveEnforceMinSubmitTime(
  session: { enforceMinSubmitTime?: unknown; deferSolutions?: unknown } | null | undefined
): boolean {
  if (typeof session?.enforceMinSubmitTime === "boolean") {
    return session.enforceMinSubmitTime;
  }
  return session?.deferSolutions !== false;
}

export interface EarlySubmitGateStatus {
  locked: boolean;
  elapsedPercent: number;
  minPercent: number;
  remainingLockMs: number;
  remainingLockLabel: string;
  unlockAtMs: number | null;
  unlockAtTimeLabel: string;
  totalDurationMs: number;
  isExpired: boolean;
}

export function parseExamExpiryMs(expiryTime?: string | null, nowMs = Date.now()): number | null {
  if (!expiryTime || typeof expiryTime !== "string") return null;
  const trimmed = expiryTime.trim();
  if (!trimmed) return null;

  const clockMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (clockMatch) {
    const hours = Number(clockMatch[1]);
    const minutes = Number(clockMatch[2]);
    const seconds = clockMatch[3] !== undefined ? Number(clockMatch[3]) : 0;
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
      return null;
    }
    const d = new Date(nowMs);
    d.setHours(hours, minutes, seconds, 0);
    if (d.getTime() < nowMs - 12 * 60 * 60 * 1000) {
      d.setDate(d.getDate() + 1);
    }
    const clockTarget = d.getTime();
    return Number.isFinite(clockTarget) ? clockTarget : null;
  }

  if (!/\b\d{4}\b/.test(trimmed)) return null;
  const target = new Date(trimmed).getTime();
  return Number.isFinite(target) ? target : null;
}

export function formatCountdownDuration(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function computeEarlySubmitGate(input: EarlySubmitGateInput): EarlySubmitGateStatus {
  const nowMs = typeof input.nowMs === "number" && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const ratio =
    typeof input.minRatio === "number" && Number.isFinite(input.minRatio)
      ? Math.min(0.99, Math.max(0, input.minRatio))
      : MIN_SUBMIT_ELAPSED_RATIO;
  const minPercent = Math.round(ratio * 100);

  const studentExpiryMs = parseExamExpiryMs(input.expiryTime, nowMs);
  if (input.enabled === false) {
    const isExpired = studentExpiryMs !== null && nowMs >= studentExpiryMs;
    return {
      locked: false,
      elapsedPercent: 100,
      minPercent,
      remainingLockMs: 0,
      remainingLockLabel: "00:00",
      unlockAtMs: null,
      unlockAtTimeLabel: "",
      totalDurationMs: 0,
      isExpired,
    };
  }
  if (studentExpiryMs === null) {
    return {
      locked: false,
      elapsedPercent: 100,
      minPercent,
      remainingLockMs: 0,
      remainingLockLabel: "00:00",
      unlockAtMs: null,
      unlockAtTimeLabel: "",
      totalDurationMs: 0,
      isExpired: false,
    };
  }

  // If the student's own deadline has already passed, never block submission.
  if (nowMs >= studentExpiryMs) {
    return {
      locked: false,
      elapsedPercent: 100,
      minPercent,
      remainingLockMs: 0,
      remainingLockLabel: "00:00",
      unlockAtMs: studentExpiryMs,
      unlockAtTimeLabel: new Date(studentExpiryMs).toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      totalDurationMs: 0,
      isExpired: true,
    };
  }

  // Use the standard class deadline when available so BES/DSA extra time does not delay early submit beyond classmates.
  const baseMs =
    typeof input.baseSessionExpiryMs === "number" &&
    Number.isFinite(input.baseSessionExpiryMs) &&
    input.baseSessionExpiryMs > 0
      ? Math.min(input.baseSessionExpiryMs, studentExpiryMs)
      : studentExpiryMs;

  if (nowMs >= baseMs) {
    return {
      locked: false,
      elapsedPercent: 100,
      minPercent,
      remainingLockMs: 0,
      remainingLockLabel: "00:00",
      unlockAtMs: baseMs,
      unlockAtTimeLabel: new Date(baseMs).toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      totalDurationMs: 0,
      isExpired: false,
    };
  }

  const createdMs = input.sessionCreatedAt ? Date.parse(input.sessionCreatedAt) : NaN;
  const studentStartMs = input.studentStartedAtIso ? Date.parse(input.studentStartedAtIso) : NaN;

  let anchorStartMs: number | null = null;
  if (
    Number.isFinite(createdMs) &&
    baseMs > createdMs &&
    baseMs - createdMs <= MAX_SAME_DAY_EXAM_WINDOW_MS
  ) {
    anchorStartMs = createdMs;
  } else if (Number.isFinite(studentStartMs) && baseMs > studentStartMs) {
    anchorStartMs = studentStartMs;
  }

  if (anchorStartMs === null) {
    return {
      locked: false,
      elapsedPercent: 100,
      minPercent,
      remainingLockMs: 0,
      remainingLockLabel: "00:00",
      unlockAtMs: null,
      unlockAtTimeLabel: "",
      totalDurationMs: 0,
      isExpired: false,
    };
  }

  const totalDurationMs = baseMs - anchorStartMs;
  if (totalDurationMs <= 0) {
    return {
      locked: false,
      elapsedPercent: 100,
      minPercent,
      remainingLockMs: 0,
      remainingLockLabel: "00:00",
      unlockAtMs: baseMs,
      unlockAtTimeLabel: new Date(baseMs).toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      totalDurationMs: 0,
      isExpired: false,
    };
  }

  const minElapsedMs = Math.ceil(totalDurationMs * ratio);
  const unlockAtMs = anchorStartMs + minElapsedMs;
  const remainingLockMs = Math.max(0, unlockAtMs - nowMs);
  const elapsedMs = Math.max(0, nowMs - anchorStartMs);
  const elapsedPercent = Math.min(100, Math.max(0, Math.floor((elapsedMs / totalDurationMs) * 100)));
  const unlockAtTimeLabel = new Date(unlockAtMs).toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return {
    locked: remainingLockMs > 0,
    elapsedPercent,
    minPercent,
    remainingLockMs,
    remainingLockLabel: formatCountdownDuration(remainingLockMs),
    unlockAtMs,
    unlockAtTimeLabel,
    totalDurationMs,
    isExpired: false,
  };
}
