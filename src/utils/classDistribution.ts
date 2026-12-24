import { computeStudentProgressTrend } from "./studentTrend";
import {
  CalibrationSample,
  computeMetacognitiveCalibration,
  MetacognitiveCalibrationResult,
} from "./metacognitiveCalibration";

export interface ClassSubmissionSample {
  id: string;
  studentKey: string;
  displayLabel: string;
  timestampMs: number;
  grade: number;
  selfGrade: number | null;
}

export interface GradeBandBucket {
  key: "severe" | "insufficient" | "sufficient" | "good" | "excellent";
  label: string;
  shortRange: string;
  count: number;
  percentage: number;
}

export interface ClassRecoveryCandidate {
  studentKey: string;
  displayLabel: string;
  averageGrade: number;
  latestGrade: number;
  gradedCount: number;
  delta: number | null;
  latestSubmissionId: string;
  reason: "below_sufficiency" | "sharp_decline";
}

export interface ClassAnalyticsSummary {
  gradedCount: number;
  bands: GradeBandBucket[];
  recoveryCandidates: ClassRecoveryCandidate[];
  excellenceCount: number;
  calibration: MetacognitiveCalibrationResult;
}

const MIN_VALID_GRADE = 1;
const MAX_VALID_GRADE = 10.5;

/**
 * Computes the 5 canonical Italian scholastic grade bands, prioritized recovery radar
 * (students with avg < 6.0 or chronological drop <= -1.0), and class metacognitive calibration.
 */
export function computeClassAnalytics(
  samples: ClassSubmissionSample[]
): ClassAnalyticsSummary {
  const valid = samples.filter(
    (s) => Number.isFinite(s.grade) && s.grade >= MIN_VALID_GRADE && s.grade <= MAX_VALID_GRADE
  );

  const counts = {
    severe: 0,
    insufficient: 0,
    sufficient: 0,
    good: 0,
    excellent: 0,
  };

  const calibrationPairs: CalibrationSample[] = [];
  const byStudent = new Map<string, ClassSubmissionSample[]>();

  for (const s of valid) {
    if (s.grade < 5) counts.severe++;
    else if (s.grade < 6) counts.insufficient++;
    else if (s.grade < 7) counts.sufficient++;
    else if (s.grade < 8) counts.good++;
    else counts.excellent++;

    if (s.selfGrade !== null && Number.isFinite(s.selfGrade)) {
      calibrationPairs.push({ selfGrade: s.selfGrade, actualGrade: s.grade });
    }

    const list = byStudent.get(s.studentKey);
    if (list) list.push(s);
    else byStudent.set(s.studentKey, [s]);
  }

  const total = valid.length;
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

  const bands: GradeBandBucket[] = [
    {
      key: "severe",
      label: "Grav. insuff.",
      shortRange: "< 5",
      count: counts.severe,
      percentage: pct(counts.severe),
    },
    {
      key: "insufficient",
      label: "Insufficiente",
      shortRange: "5 – 5,9",
      count: counts.insufficient,
      percentage: pct(counts.insufficient),
    },
    {
      key: "sufficient",
      label: "Sufficiente",
      shortRange: "6 – 6,9",
      count: counts.sufficient,
      percentage: pct(counts.sufficient),
    },
    {
      key: "good",
      label: "Buono",
      shortRange: "7 – 7,9",
      count: counts.good,
      percentage: pct(counts.good),
    },
    {
      key: "excellent",
      label: "Ottimo",
      shortRange: "8 – 10",
      count: counts.excellent,
      percentage: pct(counts.excellent),
    },
  ];

  const recoveryCandidates: ClassRecoveryCandidate[] = [];
  let excellenceCount = 0;

  byStudent.forEach((studentSamples, studentKey) => {
    const trend = computeStudentProgressTrend(
      studentSamples.map((item) => ({
        id: item.id,
        timestampMs: item.timestampMs,
        grade: item.grade,
      }))
    );

    if (trend.averageGrade === null || trend.latestGrade === null || trend.points.length === 0) {
      return;
    }

    if (trend.averageGrade >= 8) {
      excellenceCount++;
    }

    const latestPoint = trend.points[trend.points.length - 1];
    const displayLabel =
      studentSamples.find((x) => x.id === latestPoint.id)?.displayLabel ||
      studentSamples[0].displayLabel;

    const isBelowSufficiency = trend.averageGrade < 6;
    const isSharpDecline = trend.delta !== null && trend.delta <= -1.0;

    if (isBelowSufficiency || isSharpDecline) {
      recoveryCandidates.push({
        studentKey,
        displayLabel,
        averageGrade: trend.averageGrade,
        latestGrade: trend.latestGrade,
        gradedCount: trend.gradedCount,
        delta: trend.delta,
        latestSubmissionId: latestPoint.id,
        reason: isBelowSufficiency ? "below_sufficiency" : "sharp_decline",
      });
    }
  });

  recoveryCandidates.sort((a, b) => {
    if (a.reason !== b.reason) {
      return a.reason === "below_sufficiency" ? -1 : 1;
    }
    if (a.averageGrade !== b.averageGrade) {
      return a.averageGrade - b.averageGrade;
    }
    return a.displayLabel.localeCompare(b.displayLabel, "it");
  });

  return {
    gradedCount: total,
    bands,
    recoveryCandidates,
    excellenceCount,
    calibration: computeMetacognitiveCalibration(calibrationPairs),
  };
}
