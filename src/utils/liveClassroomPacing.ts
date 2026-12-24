export interface LivePacingStudentInput {
  id: string;
  displayLabel: string;
  status: string;
  locked: boolean;
  progressPercent: number;
  answeredCount: number;
}

export interface LivePacingSessionWindow {
  startMs: number | null;
  expiryMs: number | null;
}

export interface StalledStudentInfo {
  id: string;
  displayLabel: string;
  progressPercent: number;
  answeredCount: number;
}

export type ClassroomPacingStatus = "ahead" | "on_track" | "behind" | "wrapping_up";

export interface ClassroomPacingSnapshot {
  totalTracked: number;
  inProgressCount: number;
  submittedCount: number;
  avgProgressPercent: number;
  elapsedPercent: number | null;
  remainingMinutes: number | null;
  status: ClassroomPacingStatus;
  headline: string;
  suggestExtension: boolean;
  stalledStudents: StalledStudentInfo[];
}

/**
 * Computes real-time classroom pacing (average completion vs elapsed time) and identifies
 * quiet struggling students ("stallo silenzioso") who are unlocked and in progress but
 * lagging sharply behind the exam clock.
 */
export function computeClassroomPacing(
  students: LivePacingStudentInput[],
  sessionWindow: LivePacingSessionWindow,
  nowMs: number = Date.now()
): ClassroomPacingSnapshot | null {
  if (!Array.isArray(students) || students.length === 0) return null;

  let submittedCount = 0;
  let inProgressCount = 0;
  let progressSum = 0;

  for (const s of students) {
    const isSub = s.status === "submitted";
    if (isSub) {
      submittedCount++;
      progressSum += 100;
    } else {
      inProgressCount++;
      const pct = Number.isFinite(s.progressPercent)
        ? Math.max(0, Math.min(100, s.progressPercent))
        : 0;
      progressSum += pct;
    }
  }

  const totalTracked = students.length;
  const avgProgressPercent = Math.round(progressSum / totalTracked);

  let elapsedPercent: number | null = null;
  let remainingMinutes: number | null = null;

  if (
    sessionWindow.startMs !== null &&
    sessionWindow.expiryMs !== null &&
    Number.isFinite(sessionWindow.startMs) &&
    Number.isFinite(sessionWindow.expiryMs) &&
    sessionWindow.expiryMs > sessionWindow.startMs
  ) {
    const totalDuration = sessionWindow.expiryMs - sessionWindow.startMs;
    const elapsed = Math.max(0, Math.min(totalDuration, nowMs - sessionWindow.startMs));
    elapsedPercent = Math.round((elapsed / totalDuration) * 100);
    remainingMinutes = Math.max(0, Math.ceil((sessionWindow.expiryMs - nowMs) / 60000));
  }

  const stalledStudents: StalledStudentInfo[] = [];
  if (elapsedPercent !== null && elapsedPercent >= 30) {
    for (const s of students) {
      if (s.status === "submitted" || s.locked) continue;
      const pct = Number.isFinite(s.progressPercent) ? s.progressPercent : 0;
      const answered = Number.isFinite(s.answeredCount) ? s.answeredCount : 0;
      const zeroAfter30 = elapsedPercent >= 30 && answered === 0 && pct === 0;
      const veryLowAfter45 = elapsedPercent >= 45 && pct < 20;
      if (zeroAfter30 || veryLowAfter45) {
        stalledStudents.push({
          id: s.id,
          displayLabel: s.displayLabel,
          progressPercent: Math.round(pct),
          answeredCount: answered,
        });
      }
    }
    stalledStudents.sort((a, b) => a.progressPercent - b.progressPercent);
  }

  let status: ClassroomPacingStatus = "on_track";
  let headline = "Ritmo aula regolare";
  let suggestExtension = false;

  if (inProgressCount === 0 || (submittedCount / totalTracked >= 0.75 && avgProgressPercent >= 85)) {
    status = "wrapping_up";
    headline = inProgressCount === 0 ? "Tutte le consegne completate" : "Classe in fase di chiusura";
  } else if (elapsedPercent !== null) {
    const lag = elapsedPercent - avgProgressPercent;
    if (elapsedPercent >= 55 && lag >= 20) {
      status = "behind";
      headline = "Ritmo rallentato rispetto al tempo";
      suggestExtension = remainingMinutes !== null && remainingMinutes <= 25;
    } else if (avgProgressPercent - elapsedPercent >= 18) {
      status = "ahead";
      headline = "Ritmo aula in anticipo";
    }
  }

  return {
    totalTracked,
    inProgressCount,
    submittedCount,
    avgProgressPercent,
    elapsedPercent,
    remainingMinutes,
    status,
    headline,
    suggestExtension,
    stalledStudents,
  };
}
