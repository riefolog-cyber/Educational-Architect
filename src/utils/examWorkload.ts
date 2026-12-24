import {
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  isWorkbookExamData,
  parseFlexibleTimestampMs,
  safeParseJson,
} from "../utils";

export interface ExamWorkloadEstimate {
  totalQuestions: number;
  multipleChoiceCount: number;
  openEndedCount: number;
  fillInTheBlankCount: number;
  reflectionCount: number;
  gridCount: number;
  readingWordCount: number;
  standardMinutes: number;
  besDsaMinutes: number;
  densityLabel: "Leggera" | "Equilibrata" | "Impegnativa";
}

export interface HistoricalDurationCalibration {
  calibratedStandardMinutes: number;
  calibratedBesDsaMinutes: number;
  factor: number;
  deltaPercent: number;
  sessionsAnalyzed: number;
  deliveriesAnalyzed: number;
  matchedType: "Quiz" | "Workbook" | "Misto";
}

export interface HistoricalSessionRef {
  pin?: string | null;
  sessionId?: string | null;
  createdAt?: string | null;
}

export interface HistoricalSubmissionRef {
  Pin?: string | null;
  Session_Id?: string | null;
  Tipo?: "Quiz" | "Workbook" | string;
  Timestamp?: string | null;
  Domande_Esame?: unknown;
}

function countWords(value: unknown): number {
  if (typeof value !== "string") return 0;
  const trimmed = value.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function roundToNearestFive(mins: number): number {
  if (mins <= 5) return 5;
  return Math.ceil(mins / 5) * 5;
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Estimates realistic classroom completion time (standard and +30% BES/DSA per Legge 170/2010)
 * from a validated Quiz or Workbook JSON structure.
 */
export function estimateExamWorkload(examData: unknown): ExamWorkloadEstimate | null {
  if (!examData || typeof examData !== "object" || Array.isArray(examData)) {
    return null;
  }

  const data = examData as Record<string, any>;
  const mcList = collectExamMultipleChoice(data);
  const oeList = collectQuizOpenEnded(data);
  const fibList = collectWorkbookFillInTheBlank(data);
  const rqList = collectWorkbookReflections(data);

  let gridCount = 0;
  let openChoiceCount = 0;
  let openShortCount = 0;
  let openLongCount = 0;
  let readingWordCount = countWords(data.title) + countWords(data.description);

  for (const q of mcList) {
    readingWordCount += countWords(q?.question) + countWords(q?.description);
    if (Array.isArray(q?.options)) {
      for (const opt of q.options) readingWordCount += countWords(opt);
    }
  }

  for (const q of oeList) {
    readingWordCount += countWords(q?.question) + countWords(q?.description);
    const hasGrid = Array.isArray(q?.grid?.rows) && q.grid.rows.length > 0;
    const hasChoice = Array.isArray(q?.choice?.options) && q.choice.options.length > 0;
    if (hasGrid) {
      gridCount++;
      for (const r of q.grid.rows) readingWordCount += countWords(r);
    } else if (hasChoice) {
      openChoiceCount++;
      for (const opt of q.choice.options) readingWordCount += countWords(opt);
    } else if (q?.shortAnswer === true || q?.scale || q?.inputType) {
      openShortCount++;
    } else {
      openLongCount++;
    }
  }

  for (const fib of fibList) {
    readingWordCount += countWords(fib?.sentence);
  }

  for (const rq of rqList) {
    readingWordCount += countWords(rq?.question);
  }

  if (Array.isArray(data.sections)) {
    for (const sec of data.sections) {
      readingWordCount += countWords(sec?.title) + countWords(sec?.sintesi);
      if (Array.isArray(sec?.glossary)) {
        for (const g of sec.glossary) {
          readingWordCount += countWords(g?.term) + countWords(g?.definition);
        }
      }
    }
  }

  const totalQuestions =
    mcList.length + oeList.length + fibList.length + rqList.length;
  if (totalQuestions === 0) return null;

  // Calibrated Italian secondary school timing model:
  // - Reading: ~145 words/min
  // - Multiple choice / choice item: 1.2 min
  // - Fill-in-the-blank: 1.0 min
  // - Short open / scale / date: 1.8 min
  // - Grid matrix: 2.5 min
  // - Extended open-ended / critical reflection: 4.5 min
  // - Review & submission buffer: +3 min
  const readingMinutes = readingWordCount / 145;
  const itemMinutes =
    (mcList.length + openChoiceCount) * 1.2 +
    fibList.length * 1.0 +
    openShortCount * 1.8 +
    gridCount * 2.5 +
    (openLongCount + rqList.length) * 4.5;

  const rawStandard = readingMinutes + itemMinutes + 3;
  const standardMinutes = roundToNearestFive(rawStandard);
  const besDsaMinutes = roundToNearestFive(standardMinutes * 1.3);

  const densityLabel: ExamWorkloadEstimate["densityLabel"] =
    standardMinutes <= 20
      ? "Leggera"
      : standardMinutes <= 45
      ? "Equilibrata"
      : "Impegnativa";

  return {
    totalQuestions,
    multipleChoiceCount: mcList.length + openChoiceCount,
    openEndedCount: openShortCount + openLongCount,
    fillInTheBlankCount: fibList.length,
    reflectionCount: rqList.length,
    gridCount,
    readingWordCount,
    standardMinutes,
    besDsaMinutes,
    densityLabel,
  };
}

/**
 * Refines a theoretical ExamWorkloadEstimate using actual historical completion times
 * from the teacher's past sessions (median submission elapsed time vs theoretical estimate).
 * Runs 100% client-side with outlier clamping [0.65, 1.65] and type weighting.
 */
export function calibrateWorkloadFromHistory(
  baseEstimate: ExamWorkloadEstimate | null,
  examData: unknown,
  submissions: HistoricalSubmissionRef[],
  sessions: HistoricalSessionRef[]
): HistoricalDurationCalibration | null {
  if (!baseEstimate || !Array.isArray(submissions) || !Array.isArray(sessions)) {
    return null;
  }
  if (submissions.length < 2 || sessions.length === 0) return null;

  const targetTipo: "Quiz" | "Workbook" = isWorkbookExamData(examData) ? "Workbook" : "Quiz";

  const startBySessionId = new Map<string, number>();
  const startByPin = new Map<string, number>();
  for (const s of sessions) {
    const startMs = parseFlexibleTimestampMs(s?.createdAt ?? undefined);
    if (startMs === null) continue;
    const sid = String(s?.sessionId || "").trim();
    const pin = String(s?.pin || "").trim().toUpperCase();
    if (sid) startBySessionId.set(sid, startMs);
    if (pin && (!startByPin.has(pin) || startMs > (startByPin.get(pin) ?? 0))) {
      startByPin.set(pin, startMs);
    }
  }
  if (startBySessionId.size === 0 && startByPin.size === 0) return null;

  interface Bucket {
    startMs: number;
    tipo: "Quiz" | "Workbook";
    elapsedMins: number[];
    sampleExam: unknown;
  }
  const buckets = new Map<string, Bucket>();

  for (const sub of submissions) {
    const subMs = parseFlexibleTimestampMs(sub?.Timestamp ?? undefined);
    if (subMs === null) continue;
    const sid = String(sub?.Session_Id || "").trim();
    const pin = String(sub?.Pin || "").trim().toUpperCase();

    let startMs: number | undefined;
    let bucketKey: string | null = null;
    if (sid && startBySessionId.has(sid)) {
      startMs = startBySessionId.get(sid);
      bucketKey = `sid:${sid}`;
    } else if (pin && startByPin.has(pin)) {
      startMs = startByPin.get(pin);
      bucketKey = `pin:${pin}`;
    }
    if (startMs === undefined || !bucketKey) continue;

    const elapsedMin = (subMs - startMs) / 60000;
    if (!Number.isFinite(elapsedMin) || elapsedMin < 2 || elapsedMin > 240) continue;

    let b = buckets.get(bucketKey);
    if (!b) {
      b = {
        startMs,
        tipo: sub?.Tipo === "Workbook" ? "Workbook" : "Quiz",
        elapsedMins: [],
        sampleExam: null,
      };
      buckets.set(bucketKey, b);
    }
    b.elapsedMins.push(elapsedMin);
    if (!b.sampleExam && sub?.Domande_Esame) {
      const parsed = safeParseJson(sub.Domande_Esame);
      if (parsed && typeof parsed === "object") b.sampleExam = parsed;
    }
  }

  let weightedRatioSum = 0;
  let weightSum = 0;
  let sessionsAnalyzed = 0;
  let deliveriesAnalyzed = 0;
  const seenTypes = new Set<"Quiz" | "Workbook">();

  for (const b of buckets.values()) {
    if (b.elapsedMins.length < 2 || !b.sampleExam) continue;
    const refEstimate = estimateExamWorkload(b.sampleExam);
    if (!refEstimate || refEstimate.standardMinutes <= 0) continue;

    const medianActual = medianOf(b.elapsedMins);
    const rawRatio = medianActual / refEstimate.standardMinutes;
    const clampedRatio = Math.max(0.65, Math.min(1.65, rawRatio));
    const typeWeight = b.tipo === targetTipo ? 2 : 1;
    const sampleWeight = Math.min(3, Math.sqrt(b.elapsedMins.length / 2));
    const w = typeWeight * sampleWeight;

    weightedRatioSum += clampedRatio * w;
    weightSum += w;
    sessionsAnalyzed++;
    deliveriesAnalyzed += b.elapsedMins.length;
    seenTypes.add(b.tipo);
  }

  if (sessionsAnalyzed === 0 || weightSum <= 0) return null;

  // Shrink slightly toward 1.0 when sample size is small (Bayesian smoothing) to prevent noisy jumps
  const rawFactor = weightedRatioSum / weightSum;
  const confidence = Math.min(1, sessionsAnalyzed / 3);
  const smoothedFactor = 1 + (rawFactor - 1) * (0.55 + 0.45 * confidence);
  const factor = Math.round(smoothedFactor * 100) / 100;
  const deltaPercent = Math.round((factor - 1) * 100);

  const calibratedStandardMinutes = roundToNearestFive(baseEstimate.standardMinutes * factor);
  const calibratedBesDsaMinutes = roundToNearestFive(calibratedStandardMinutes * 1.3);

  const matchedType: HistoricalDurationCalibration["matchedType"] =
    seenTypes.size > 1 ? "Misto" : seenTypes.has("Workbook") ? "Workbook" : "Quiz";

  return {
    calibratedStandardMinutes,
    calibratedBesDsaMinutes,
    factor,
    deltaPercent,
    sessionsAnalyzed,
    deliveriesAnalyzed,
    matchedType,
  };
}

/**
 * Computes remaining minutes from a HH:MM expiry string relative to `now`.
 * Returns null if invalid or not strictly in the future.
 */
export function computeRemainingMinutesFromHHMM(
  expiryHHMM: string,
  now: Date = new Date()
): number | null {
  const m = String(expiryHHMM || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);
  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) return 0;
  return Math.round(diffMs / 60000);
}

export interface TrackWorkloadComparison {
  filaAMinutes: number;
  filaBMinutes: number;
  minutesDelta: number;
  absMinutesDelta: number;
  filaAQuestions: number;
  filaBQuestions: number;
  questionDelta: number;
  status: "balanced" | "slight_diff" | "imbalanced";
  summaryLabel: string;
}

/**
 * Compares estimated completion workload between primary track (Fila A) and secondary track (Fila B)
 * so teachers can detect unfair duration or question-count gaps before launching a dual-track exam.
 */
export function compareTrackWorkloads(
  filaAExam: unknown,
  filaBExam: unknown
): TrackWorkloadComparison | null {
  const estA = estimateExamWorkload(filaAExam);
  const estB = estimateExamWorkload(filaBExam);
  if (!estA || !estB) return null;

  const minutesDelta = estB.standardMinutes - estA.standardMinutes;
  const absMinutesDelta = Math.abs(minutesDelta);
  const questionDelta = estB.totalQuestions - estA.totalQuestions;
  const absQuestionDelta = Math.abs(questionDelta);

  let status: TrackWorkloadComparison["status"];
  let summaryLabel: string;
  if (absMinutesDelta <= 5 && absQuestionDelta <= 1) {
    status = "balanced";
    summaryLabel = "Tracce equilibrate";
  } else if (absMinutesDelta <= 10 && absQuestionDelta <= 3) {
    status = "slight_diff";
    summaryLabel = "Lieve scarto tra tracce";
  } else {
    status = "imbalanced";
    summaryLabel = "Squilibrio di carico tra tracce";
  }

  return {
    filaAMinutes: estA.standardMinutes,
    filaBMinutes: estB.standardMinutes,
    minutesDelta,
    absMinutesDelta,
    filaAQuestions: estA.totalQuestions,
    filaBQuestions: estB.totalQuestions,
    questionDelta,
    status,
    summaryLabel,
  };
}

