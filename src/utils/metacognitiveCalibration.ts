export interface CalibrationSample {
  selfGrade: number;
  actualGrade: number;
}

export type CalibrationProfile =
  | "calibrated"
  | "underestimates"
  | "overestimates"
  | "variable";

export interface MetacognitiveCalibrationResult {
  pairedCount: number;
  meanSignedGap: number | null;
  meanAbsoluteError: number | null;
  closeMatchCount: number;
  closeMatchRate: number;
  profile: CalibrationProfile | null;
  headline: string;
  guidance: string;
}

const MIN_GRADE = 1;
const MAX_GRADE = 10.5;
const CLOSE_MATCH_TOLERANCE = 0.75;
const BIAS_THRESHOLD = 0.6;
const HIGH_SCATTER_THRESHOLD = 1.1;

/**
 * Extracts a numeric self-assessment grade (1..10.5) from strings like
 * "7", "7.5", "7½", "8 (Buono, concetti chiari...)", "6+".
 */
export function parseSelfAssessmentGrade(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= MIN_GRADE && raw <= MAX_GRADE ? raw : null;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^(\d{1,2})(?:[.,](\d))?\s*(½|\+|-)?/);
  if (!match) return null;

  const base = Number(match[1]);
  if (!Number.isFinite(base) || base < MIN_GRADE || base > 10) return null;

  let value = base;
  if (match[2] !== undefined) {
    value = Number(`${base}.${match[2]}`);
  } else if (match[3] === "½") {
    value += 0.5;
  } else if (match[3] === "+") {
    value += 0.25;
  } else if (match[3] === "-") {
    value -= 0.25;
  }

  return value >= MIN_GRADE && value <= MAX_GRADE ? value : null;
}

/**
 * Computes longitudinal metacognitive calibration comparing student self-assessment
 * against actual graded outcomes across exams.
 */
export function computeMetacognitiveCalibration(
  samples: CalibrationSample[]
): MetacognitiveCalibrationResult {
  const valid = samples.filter(
    (s) =>
      Number.isFinite(s.selfGrade) &&
      Number.isFinite(s.actualGrade) &&
      s.selfGrade >= MIN_GRADE &&
      s.selfGrade <= MAX_GRADE &&
      s.actualGrade >= MIN_GRADE &&
      s.actualGrade <= MAX_GRADE
  );

  const pairedCount = valid.length;
  if (pairedCount === 0) {
    return {
      pairedCount: 0,
      meanSignedGap: null,
      meanAbsoluteError: null,
      closeMatchCount: 0,
      closeMatchRate: 0,
      profile: null,
      headline: "Dati insufficienti",
      guidance: "Completa almeno una prova con autovalutazione per misurare la tua consapevolezza.",
    };
  }

  let signedSum = 0;
  let absSum = 0;
  let closeMatchCount = 0;

  for (const item of valid) {
    const gap = item.selfGrade - item.actualGrade;
    const absGap = Math.abs(gap);
    signedSum += gap;
    absSum += absGap;
    if (absGap <= CLOSE_MATCH_TOLERANCE) closeMatchCount++;
  }

  const meanSignedGap = Math.round((signedSum / pairedCount) * 10) / 10;
  const meanAbsoluteError = Math.round((absSum / pairedCount) * 10) / 10;
  const closeMatchRate = Math.round((closeMatchCount / pairedCount) * 100);

  let profile: CalibrationProfile;
  let headline: string;
  let guidance: string;

  if (meanSignedGap < -BIAS_THRESHOLD) {
    profile = "underestimates";
    headline = "Tendi a sottovalutarti";
    guidance =
      "I tuoi risultati reali sono mediamente superiori alle tue aspettative: abbi maggiore fiducia nella tua preparazione.";
  } else if (meanSignedGap > BIAS_THRESHOLD) {
    profile = "overestimates";
    headline = "Tendi a sopravvalutarti";
    guidance =
      "Rileggi con calma le consegne e usa i segnalibri «Da rivedere» prima di consegnare per allineare percezione e risultato.";
  } else if (meanAbsoluteError > HIGH_SCATTER_THRESHOLD) {
    profile = "variable";
    headline = "Autovalutazione variabile";
    guidance =
      "Alcune prove coincidono con le tue stime, altre si discostano: verifica sempre gli errori principali dopo ogni consegna.";
  } else {
    profile = "calibrated";
    headline = "Ottima consapevolezza";
    guidance =
      "Sai stimare con precisione il livello della tua preparazione rispetto agli esiti reali delle verifiche.";
  }

  return {
    pairedCount,
    meanSignedGap,
    meanAbsoluteError,
    closeMatchCount,
    closeMatchRate,
    profile,
    headline,
    guidance,
  };
}

export function formatSignedItalianGap(gap: number | null): string {
  if (gap === null || !Number.isFinite(gap)) return "—";
  const sign = gap > 0 ? "+" : "";
  return `${sign}${gap.toFixed(1).replace(".", ",")}`;
}
