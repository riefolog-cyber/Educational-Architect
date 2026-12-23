export interface StudentGradeSample {
  id: string;
  timestampMs: number;
  grade: number;
  tipo?: string;
  pin?: string;
  dateLabel?: string;
}

export interface StudentProgressTrend {
  points: StudentGradeSample[];
  gradedCount: number;
  sufficientCount: number;
  sufficiencyRate: number;
  firstGrade: number | null;
  latestGrade: number | null;
  minGrade: number | null;
  maxGrade: number | null;
  averageGrade: number | null;
  delta: number | null;
  direction: "up" | "down" | "stable" | null;
}

export interface SparklinePointCoord {
  x: number;
  y: number;
  sample: StudentGradeSample;
}

export interface SparklineGeometry {
  coords: SparklinePointCoord[];
  polylinePoints: string;
  sufficiencyY: number;
  minScale: number;
  maxScale: number;
}

const MIN_VALID_GRADE = 1;
const MAX_VALID_GRADE = 10.5;
const SUFFICIENCY_GRADE = 6;
const TREND_DEADBAND = 0.5;

export function computeStudentProgressTrend(
  samples: StudentGradeSample[]
): StudentProgressTrend {
  const valid = samples
    .filter(
      (s) =>
        Number.isFinite(s.grade) &&
        s.grade >= MIN_VALID_GRADE &&
        s.grade <= MAX_VALID_GRADE
    )
    .sort((a, b) => {
      const tDiff = (a.timestampMs || 0) - (b.timestampMs || 0);
      if (tDiff !== 0) return tDiff;
      return a.id.localeCompare(b.id);
    });

  const gradedCount = valid.length;
  if (gradedCount === 0) {
    return {
      points: [],
      gradedCount: 0,
      sufficientCount: 0,
      sufficiencyRate: 0,
      firstGrade: null,
      latestGrade: null,
      minGrade: null,
      maxGrade: null,
      averageGrade: null,
      delta: null,
      direction: null,
    };
  }

  let sum = 0;
  let minGrade = valid[0].grade;
  let maxGrade = valid[0].grade;
  let sufficientCount = 0;

  for (const item of valid) {
    sum += item.grade;
    if (item.grade < minGrade) minGrade = item.grade;
    if (item.grade > maxGrade) maxGrade = item.grade;
    if (item.grade >= SUFFICIENCY_GRADE) sufficientCount++;
  }

  const firstGrade = valid[0].grade;
  const latestGrade = valid[gradedCount - 1].grade;
  const averageGrade = Math.round((sum / gradedCount) * 100) / 100;
  const sufficiencyRate = Math.round((sufficientCount / gradedCount) * 100);

  let delta: number | null = null;
  let direction: StudentProgressTrend["direction"] = null;
  if (gradedCount >= 2) {
    delta = Math.round((latestGrade - firstGrade) * 10) / 10;
    direction =
      delta >= TREND_DEADBAND
        ? "up"
        : delta <= -TREND_DEADBAND
        ? "down"
        : "stable";
  }

  return {
    points: valid,
    gradedCount,
    sufficientCount,
    sufficiencyRate,
    firstGrade,
    latestGrade,
    minGrade,
    maxGrade,
    averageGrade,
    delta,
    direction,
  };
}

export function buildSparklineGeometry(
  points: StudentGradeSample[],
  width: number,
  height: number,
  paddingX = 6,
  paddingY = 4
): SparklineGeometry {
  const minScale = 2;
  const maxScale = 10;
  const innerW = Math.max(1, width - paddingX * 2);
  const innerH = Math.max(1, height - paddingY * 2);

  const clampGrade = (g: number) => Math.max(minScale, Math.min(maxScale, g));
  const gradeToY = (g: number) => {
    const ratio = (clampGrade(g) - minScale) / (maxScale - minScale);
    return Math.round((paddingY + innerH * (1 - ratio)) * 10) / 10;
  };

  const coords: SparklinePointCoord[] = points.map((sample, idx) => {
    const x =
      points.length === 1
        ? Math.round((paddingX + innerW / 2) * 10) / 10
        : Math.round((paddingX + (innerW * idx) / (points.length - 1)) * 10) / 10;
    return {
      x,
      y: gradeToY(sample.grade),
      sample,
    };
  });

  return {
    coords,
    polylinePoints: coords.map((c) => `${c.x},${c.y}`).join(" "),
    sufficiencyY: gradeToY(SUFFICIENCY_GRADE),
    minScale,
    maxScale,
  };
}

export function formatItalianGradeValue(grade: number | null): string {
  if (grade === null || !Number.isFinite(grade)) return "N/D";
  return grade.toFixed(1).replace(".", ",");
}
