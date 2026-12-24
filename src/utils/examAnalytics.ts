/**
 * Per-question Item Analysis across all submissions of a class exam.
 * Computes accuracy rate, most-chosen wrong distractor/answer, average open score,
 * and flags weak concepts (< 50% accuracy or < 5.5 average) for quick classroom review.
 */

import {
  ExamItemAnalysis,
  FibItemStat,
  McItemStat,
  SavedSubmission,
  SubjectiveItemStat,
} from "../types";
import {
  buildSubjectiveReviewEntries,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  evaluateMcSelection,
  extractBreakdownFromSubmission,
  extractFibExpected,
  formatItalianScholasticGrade,
  formatObjectiveScoreLabel,
  formatSelfAssessmentDisplay,
  isFibAnswerCorrect,
  isSubmissionPendingGrade,
  isValidNumericScore,
  parseItalianGrade,
  safeParseJson,
} from "../utils";
import { getSubmissionBlindCode } from "./privacyPseudonym";
import { resolveSubmissionClass } from "./classGrouping";
import { sanitizeCsvCell } from "./gradebookExport";
import { formatSubmissionEmailOrCode } from "./zeroPiiRoster";

function hasFibKey(fib: any): boolean {
  return Boolean(extractFibExpected(fib));
}

export function computeExamItemAnalysis(submissions: SavedSubmission[]): ExamItemAnalysis {
  if (!Array.isArray(submissions) || submissions.length === 0) {
    return {
      totalSubmissions: 0,
      mcStats: [],
      fibStats: [],
      subjectiveStats: [],
      weakTopicsCount: 0,
    };
  }

  // Pick the richest Domande_Esame schema as fallback for legacy submissions without Domande_Esame,
  // and collect the union of questions across all submissions (preferring keyed copies) so mixed
  // Fila A / Fila B sessions report accurate per-question stats without cross-track contamination.
  let referenceExam: any = null;
  let bestRefScore = -1;
  const mcUnion: Array<{ id: string; q: any }> = [];
  const mcUnionIdx = new Map<string, number>();
  const fibUnion: Array<{ id: string; fib: any }> = [];
  const fibUnionIdx = new Map<string, number>();
  const oeUnion: Array<{ id: string; q: any; hasExplicitId: boolean; origIdx: number }> = [];
  const oeUnionIdx = new Map<string, number>();
  const rqUnion: Array<{ id: string; q: any; hasExplicitId: boolean; origIdx: number }> = [];
  const rqUnionIdx = new Map<string, number>();

  for (const sub of submissions) {
    const parsed = safeParseJson(sub.Domande_Esame);
    if (!parsed || typeof parsed !== "object") continue;
    const mcItems = collectExamMultipleChoice(parsed);
    const fibItems = collectWorkbookFillInTheBlank(parsed);
    const oeItems = collectQuizOpenEnded(parsed);
    const rqItems = collectWorkbookReflections(parsed);
    const keyedMc = mcItems.filter((q: any) => evaluateMcSelection(q, undefined).hasCorrectKey).length;
    const keyedFib = fibItems.filter((f: any) => hasFibKey(f)).length;
    const totalCount = mcItems.length + fibItems.length + oeItems.length + rqItems.length;
    const score = (keyedMc + keyedFib) * 1000 + totalCount;
    if (score > bestRefScore) {
      bestRefScore = score;
      referenceExam = parsed;
    }

    mcItems.forEach((q: any, idx: number) => {
      const qId = q?.id !== undefined && q?.id !== null && String(q.id) !== "" ? String(q.id) : `mc_${idx}`;
      const existingIdx = mcUnionIdx.get(qId);
      if (existingIdx === undefined) {
        mcUnionIdx.set(qId, mcUnion.length);
        mcUnion.push({ id: qId, q });
      } else if (
        !evaluateMcSelection(mcUnion[existingIdx].q, undefined).hasCorrectKey &&
        evaluateMcSelection(q, undefined).hasCorrectKey
      ) {
        mcUnion[existingIdx] = { id: qId, q };
      }
    });

    fibItems.forEach((fib: any, idx: number) => {
      const fId = fib?.id !== undefined && fib?.id !== null && String(fib.id) !== "" ? String(fib.id) : `fib_${idx}`;
      const existingIdx = fibUnionIdx.get(fId);
      if (existingIdx === undefined) {
        fibUnionIdx.set(fId, fibUnion.length);
        fibUnion.push({ id: fId, fib });
      } else if (!hasFibKey(fibUnion[existingIdx].fib) && hasFibKey(fib)) {
        fibUnion[existingIdx] = { id: fId, fib };
      }
    });

    oeItems.forEach((q: any, idx: number) => {
      const hasExplicitId = q?.id !== undefined && q?.id !== null && String(q.id) !== "";
      const qId = hasExplicitId ? String(q.id) : `open_ended_${idx + 1}`;
      if (!oeUnionIdx.has(qId)) {
        oeUnionIdx.set(qId, oeUnion.length);
        oeUnion.push({ id: qId, q, hasExplicitId, origIdx: idx });
      }
    });

    rqItems.forEach((q: any, idx: number) => {
      const hasExplicitId = q?.id !== undefined && q?.id !== null && String(q.id) !== "";
      const qId = hasExplicitId ? String(q.id) : `reflection_${idx + 1}`;
      if (!rqUnionIdx.has(qId)) {
        rqUnionIdx.set(qId, rqUnion.length);
        rqUnion.push({ id: qId, q, hasExplicitId, origIdx: idx });
      }
    });
  }
  if (!referenceExam) {
    return {
      totalSubmissions: submissions.length,
      mcStats: [],
      fibStats: [],
      subjectiveStats: [],
      weakTopicsCount: 0,
    };
  }

  const parsedRecords = submissions.map((sub) => {
    const parsedOwnExam = safeParseJson(sub.Domande_Esame);
    const hasOwnExam = Boolean(parsedOwnExam && typeof parsedOwnExam === "object");
    const domande = hasOwnExam ? parsedOwnExam : referenceExam;
    const answers = safeParseJson(sub.Risposte_Studente) || {};
    const evaluation = safeParseJson(sub.Full_Evaluation) || {};

    const recMcQuestions = collectExamMultipleChoice(domande);
    const recFibQuestions = collectWorkbookFillInTheBlank(domande);
    const recOeQuestions = collectQuizOpenEnded(domande);
    const recRqQuestions = collectWorkbookReflections(domande);

    const mcById = new Map<string, any>();
    recMcQuestions.forEach((mq: any, i: number) => {
      const id = mq?.id !== undefined && mq?.id !== null && String(mq.id) !== "" ? String(mq.id) : `mc_${i}`;
      if (!mcById.has(id)) mcById.set(id, mq);
    });
    const fibById = new Map<string, any>();
    recFibQuestions.forEach((fq: any, i: number) => {
      const id = fq?.id !== undefined && fq?.id !== null && String(fq.id) !== "" ? String(fq.id) : `fib_${i}`;
      if (!fibById.has(id)) fibById.set(id, fq);
    });

    const oeEntries = buildSubjectiveReviewEntries(
      recOeQuestions,
      evaluation?.openEndedDetails || [],
      (id) => String(answers?.oe?.[id] ?? answers?.openEnded?.[id] ?? answers?.open?.[id] ?? ""),
      (d) => d?.questionId ?? d?.id
    );
    const rqEntries = buildSubjectiveReviewEntries(
      recRqQuestions,
      evaluation?.reflectionDetails || [],
      (id) => String(answers?.wbRq?.[id] ?? answers?.oe?.[id] ?? ""),
      (d) => d?.id ?? d?.questionId
    );

    return {
      sub,
      hasOwnExam,
      domande,
      answers,
      evaluation,
      mcById,
      fibById,
      oeEntries,
      rqEntries,
    };
  });

  // 1. Multiple Choice Questions (Quiz root + Workbook sections/root, union across tracks)
  const mcStats: McItemStat[] = mcUnion.map(({ id: qId, q }, idx: number) => {
    let eligibleResponses = 0;
    let correctCount = 0;
    let errorCount = 0;
    let blankCount = 0;
    let keyedResponses = 0;
    let unkeyedResponses = 0;
    const wrongCounts = new Map<string, number>();

    for (const rec of parsedRecords) {
      // Skip students whose assigned exam track/variant did not include this question
      const studentQ = rec.mcById.get(qId);
      if (!studentQ) continue;
      eligibleResponses++;

      const sel = evaluateMcSelection(studentQ, rec.answers?.mc?.[qId]);
      if (!sel.hasCorrectKey) {
        unkeyedResponses++;
        if (!sel.hasSelection) blankCount++;
        continue;
      }
      keyedResponses++;
      if (!sel.hasSelection) {
        blankCount++;
        errorCount++;
        continue;
      }
      if (sel.isCorrect) {
        correctCount++;
      } else {
        errorCount++;
        const wrongText = (sel.selectedText || `Opzione #${(sel.selectedIndex ?? 0) + 1}`).trim();
        wrongCounts.set(wrongText, (wrongCounts.get(wrongText) || 0) + 1);
      }
    }

    let topWrongOption: { text: string; count: number } | undefined;
    for (const [text, count] of wrongCounts.entries()) {
      if (!topWrongOption || count > topWrongOption.count) {
        topWrongOption = { text, count };
      }
    }

    const totalResponses = eligibleResponses;
    const accuracyPercent = keyedResponses > 0 ? Math.round((correctCount / keyedResponses) * 100) : 0;
    return {
      id: qId,
      index: idx + 1,
      question: String(q?.question || `Domanda ${idx + 1}`),
      totalResponses,
      correctCount,
      errorCount,
      blankCount,
      keyedResponses,
      unkeyedResponses,
      accuracyPercent,
      topWrongOption,
      needsReview: keyedResponses > 0 && accuracyPercent < 50,
    };
  });

  // 2. Fill-in-the-Blank Questions (Workbook sections + optional root fillInTheBlank, union across tracks)
  const fibStats: FibItemStat[] = fibUnion.map(({ id: fId, fib }, idx: number) => {
    let eligibleResponses = 0;
    let correctCount = 0;
    let keyedResponses = 0;
    let unkeyedResponses = 0;
    const wrongAnswers = new Map<string, number>();

    for (const rec of parsedRecords) {
      const studentFib = rec.fibById.get(fId);
      if (!studentFib) continue;
      eligibleResponses++;

      const rawVal = rec.answers?.wbFib?.[fId] ?? rec.answers?.fib?.[fId];
      const val = typeof rawVal === "string" ? rawVal : String(rawVal?.[0] || "");
      if (!hasFibKey(studentFib)) {
        unkeyedResponses++;
        continue;
      }
      keyedResponses++;
      const studentExpected = extractFibExpected(studentFib);
      if (isFibAnswerCorrect(val, studentExpected, studentFib.sentence)) {
        correctCount++;
      } else if (val.trim()) {
        const cleanWrong = val.trim();
        wrongAnswers.set(cleanWrong, (wrongAnswers.get(cleanWrong) || 0) + 1);
      }
    }

    let topWrongAnswer: { text: string; count: number } | undefined;
    for (const [text, count] of wrongAnswers.entries()) {
      if (!topWrongAnswer || count > topWrongAnswer.count) {
        topWrongAnswer = { text, count };
      }
    }

    const totalResponses = eligibleResponses;
    const accuracyPercent = keyedResponses > 0 ? Math.round((correctCount / keyedResponses) * 100) : 0;
    const resolvedExpected = extractFibExpected(fib);
    return {
      id: fId,
      index: idx + 1,
      sentence: String(fib?.sentence || `Completamento ${idx + 1}`),
      expectedAnswer: resolvedExpected,
      totalResponses,
      correctCount,
      keyedResponses,
      unkeyedResponses,
      accuracyPercent,
      topWrongAnswer,
      needsReview: keyedResponses > 0 && accuracyPercent < 50,
    };
  });

  // 3. Subjective Questions (Open Ended in Quiz + Reflection Questions in Workbook, union across tracks)
  const subjDefs: Array<{
    kind: "open_ended" | "reflection";
    id: string;
    q: any;
    index: number;
    hasExplicitId: boolean;
    origIdx: number;
  }> = [
    ...oeUnion.map((item, idx) => ({
      kind: "open_ended" as const,
      id: item.id,
      q: item.q,
      index: idx + 1,
      hasExplicitId: item.hasExplicitId,
      origIdx: item.origIdx,
    })),
    ...rqUnion.map((item, idx) => ({
      kind: "reflection" as const,
      id: item.id,
      q: item.q,
      index: idx + 1,
      hasExplicitId: item.hasExplicitId,
      origIdx: item.origIdx,
    })),
  ];

  const subjectiveStats: SubjectiveItemStat[] = subjDefs.map(({ kind, id: qId, q, index, hasExplicitId, origIdx }) => {
    let scoreSum = 0;
    let evaluatedCount = 0;
    let pendingCount = 0;
    let blankCount = 0;

    for (const rec of parsedRecords) {
      const entryList = kind === "open_ended" ? rec.oeEntries : rec.rqEntries;
      const matchedEntry = hasExplicitId
        ? entryList.find((e) => e.id === qId)
        : entryList[origIdx];

      // Skip students whose assigned exam track/variant did not contain this subjective item
      if (!matchedEntry) {
        continue;
      }

      const ansText = String(matchedEntry.answer ?? "").trim();
      if (!ansText || ansText === "[VUOTO]") blankCount++;

      const detail = matchedEntry.detail || null;
      if (detail && isValidNumericScore(detail.score)) {
        scoreSum += Number(String(detail.score).trim().replace(",", "."));
        evaluatedCount++;
      } else {
        pendingCount++;
      }
    }

    const averageScore = evaluatedCount > 0 ? Math.round((scoreSum / evaluatedCount) * 100) / 100 : null;
    return {
      id: qId,
      index,
      kind,
      question: String(q?.question || `Quesito aperto ${index}`),
      evaluatedCount,
      pendingCount,
      blankCount,
      averageScore,
      needsReview: averageScore !== null && averageScore < 5.5,
    };
  });

  const weakTopicsCount =
    mcStats.filter((m) => m.needsReview).length +
    fibStats.filter((f) => f.needsReview).length +
    subjectiveStats.filter((s) => s.needsReview).length;

  return {
    totalSubmissions: submissions.length,
    mcStats,
    fibStats,
    subjectiveStats,
    weakTopicsCount,
  };
}

export interface FilaAwareExamItemAnalysis {
  hasMixedFila: boolean;
  filaACount: number;
  filaBCount: number;
  overall: ExamItemAnalysis;
  filaA: ExamItemAnalysis | null;
  filaB: ExamItemAnalysis | null;
}

export interface FilaTrackMetrics {
  count: number;
  gradedCount: number;
  averageGrade: number | null;
  averageFormatted: string;
  passRate: number | null;
}

export interface FilaEquitySummary {
  hasMixedFila: boolean;
  filaA: FilaTrackMetrics;
  filaB: FilaTrackMetrics;
  gradeDelta: number | null;
  isBalanced: boolean;
}

export interface MetacognitionSummary {
  count: number;
  avgSelfGrade: number | null;
  avgFinalGrade: number | null;
  meanBias: number | null;
  underestimatedCount: number;
  calibratedCount: number;
  overestimatedCount: number;
}

function resolveNumericFinalGrade(sub: SavedSubmission): number {
  if (isSubmissionPendingGrade(sub)) {
    return NaN;
  }
  const g = parseItalianGrade(sub.Voto_Suggerito);
  return Number.isFinite(g) ? g : NaN;
}

function computeTrackMetrics(subs: SavedSubmission[]): FilaTrackMetrics {
  const grades = subs.map(resolveNumericFinalGrade).filter((g) => Number.isFinite(g));
  const gradedCount = grades.length;
  if (gradedCount === 0) {
    return {
      count: subs.length,
      gradedCount: 0,
      averageGrade: null,
      averageFormatted: "N.V.",
      passRate: null,
    };
  }
  const avg = grades.reduce((a, b) => a + b, 0) / gradedCount;
  const roundedAvg = Math.round(avg * 100) / 100;
  const passed = grades.filter((g) => g >= 6).length;
  return {
    count: subs.length,
    gradedCount,
    averageGrade: roundedAvg,
    averageFormatted: formatItalianScholasticGrade(roundedAvg),
    passRate: Math.round((passed / gradedCount) * 100),
  };
}

export function computeFilaEquitySummary(submissions: SavedSubmission[]): FilaEquitySummary {
  const safeList = Array.isArray(submissions) ? submissions : [];
  const filaASubs = safeList.filter((s) => s.Assigned_Fila === "A");
  const filaBSubs = safeList.filter((s) => s.Assigned_Fila === "B");
  const filaA = computeTrackMetrics(filaASubs);
  const filaB = computeTrackMetrics(filaBSubs);
  const hasMixedFila = filaASubs.length > 0 && filaBSubs.length > 0;
  const gradeDelta =
    hasMixedFila && filaA.averageGrade !== null && filaB.averageGrade !== null
      ? Math.round(Math.abs(filaA.averageGrade - filaB.averageGrade) * 100) / 100
      : null;

  return {
    hasMixedFila,
    filaA,
    filaB,
    gradeDelta,
    isBalanced: gradeDelta === null || gradeDelta <= 0.6,
  };
}

export function computeMetacognitionSummary(submissions: SavedSubmission[]): MetacognitionSummary {
  const safeList = Array.isArray(submissions) ? submissions : [];
  let count = 0;
  let selfSum = 0;
  let finalSum = 0;
  let underestimatedCount = 0;
  let calibratedCount = 0;
  let overestimatedCount = 0;

  for (const sub of safeList) {
    const finalGrade = resolveNumericFinalGrade(sub);
    const selfGrade = parseItalianGrade(sub.Autovalutazione);
    if (!Number.isFinite(finalGrade) || !Number.isFinite(selfGrade)) continue;

    count++;
    selfSum += selfGrade;
    finalSum += finalGrade;
    const delta = selfGrade - finalGrade;
    if (delta <= -0.75) {
      underestimatedCount++;
    } else if (delta >= 0.75) {
      overestimatedCount++;
    } else {
      calibratedCount++;
    }
  }

  if (count === 0) {
    return {
      count: 0,
      avgSelfGrade: null,
      avgFinalGrade: null,
      meanBias: null,
      underestimatedCount: 0,
      calibratedCount: 0,
      overestimatedCount: 0,
    };
  }

  const avgSelfGrade = Math.round((selfSum / count) * 100) / 100;
  const avgFinalGrade = Math.round((finalSum / count) * 100) / 100;
  const meanBias = Math.round((avgSelfGrade - avgFinalGrade) * 100) / 100;

  return {
    count,
    avgSelfGrade,
    avgFinalGrade,
    meanBias,
    underestimatedCount,
    calibratedCount,
    overestimatedCount,
  };
}

export function computeExamItemAnalysisByFila(submissions: SavedSubmission[]): FilaAwareExamItemAnalysis {
  const safeList = Array.isArray(submissions) ? submissions : [];
  const filaASubs = safeList.filter((s) => s.Assigned_Fila === "A");
  const filaBSubs = safeList.filter((s) => s.Assigned_Fila === "B");
  const hasMixedFila = filaASubs.length > 0 && filaBSubs.length > 0;

  return {
    hasMixedFila,
    filaACount: filaASubs.length,
    filaBCount: filaBSubs.length,
    overall: computeExamItemAnalysis(safeList),
    filaA: filaASubs.length > 0 ? computeExamItemAnalysis(filaASubs) : null,
    filaB: filaBSubs.length > 0 ? computeExamItemAnalysis(filaBSubs) : null,
  };
}

export type ExamOutcomeCellStatus = "correct" | "wrong" | "blank" | "scored" | "pending" | "unkeyed" | "na";

export interface ExamOutcomeMatrixColumn {
  key: string;
  code: string;
  kind: "mc" | "fib" | "open_ended" | "reflection";
  label: string;
}

export interface ExamOutcomeMatrixCell {
  columnKey: string;
  status: ExamOutcomeCellStatus;
  score?: number;
  detailText?: string;
}

export interface ExamOutcomeMatrixRow {
  submissionId: string;
  studentName: string;
  studentEmail: string;
  pseudoId: string;
  className: string;
  assignedFila?: "A" | "B";
  finalGrade: string;
  numericGrade: number;
  hasIssues: boolean;
  cells: ExamOutcomeMatrixCell[];
}

export interface ExamOutcomeMatrix {
  columns: ExamOutcomeMatrixColumn[];
  rows: ExamOutcomeMatrixRow[];
}

export function buildExamOutcomeMatrix(submissions: SavedSubmission[]): ExamOutcomeMatrix {
  if (!Array.isArray(submissions) || submissions.length === 0) {
    return { columns: [], rows: [] };
  }

  let referenceExam: any = null;
  const mcQuestions: any[] = [];
  const fibQuestions: any[] = [];
  const oeQuestions: any[] = [];
  const rqQuestions: any[] = [];
  const seenMc = new Set<string>();
  const seenFib = new Set<string>();
  const seenOe = new Set<string>();
  const seenRq = new Set<string>();

  for (const sub of submissions) {
    const parsed = safeParseJson(sub.Domande_Esame);
    if (!parsed || typeof parsed !== "object") continue;
    if (!referenceExam) referenceExam = parsed;

    collectExamMultipleChoice(parsed).forEach((q: any, idx: number) => {
      const qId = q?.id !== undefined && q?.id !== null && String(q.id) !== "" ? String(q.id) : `mc_${idx}`;
      if (!seenMc.has(qId)) {
        seenMc.add(qId);
        mcQuestions.push({ ...q, __matrixId: qId });
      }
    });
    collectWorkbookFillInTheBlank(parsed).forEach((f: any, idx: number) => {
      const fId = f?.id !== undefined && f?.id !== null && String(f.id) !== "" ? String(f.id) : `fib_${idx}`;
      if (!seenFib.has(fId)) {
        seenFib.add(fId);
        fibQuestions.push({ ...f, __matrixId: fId });
      }
    });
    collectQuizOpenEnded(parsed).forEach((q: any, idx: number) => {
      const hasExplicitId = q?.id !== undefined && q?.id !== null && String(q.id) !== "";
      const qId = hasExplicitId ? String(q.id) : `open_ended_${idx + 1}`;
      if (!seenOe.has(qId)) {
        seenOe.add(qId);
        oeQuestions.push({ ...q, __matrixId: qId, __hasExplicitId: hasExplicitId, __origIdx: idx });
      }
    });
    collectWorkbookReflections(parsed).forEach((q: any, idx: number) => {
      const hasExplicitId = q?.id !== undefined && q?.id !== null && String(q.id) !== "";
      const qId = hasExplicitId ? String(q.id) : `reflection_${idx + 1}`;
      if (!seenRq.has(qId)) {
        seenRq.add(qId);
        rqQuestions.push({ ...q, __matrixId: qId, __hasExplicitId: hasExplicitId, __origIdx: idx });
      }
    });
  }

  if (!referenceExam) {
    return { columns: [], rows: [] };
  }

  const columns: ExamOutcomeMatrixColumn[] = [
    ...mcQuestions.map((q, idx) => ({
      key: `mc:${String(q.__matrixId)}`,
      code: `D${idx + 1}`,
      kind: "mc" as const,
      label: String(q?.question || `Domanda ${idx + 1}`),
    })),
    ...fibQuestions.map((f, idx) => ({
      key: `fib:${String(f.__matrixId)}`,
      code: `F${idx + 1}`,
      kind: "fib" as const,
      label: String(f?.sentence || `Completamento ${idx + 1}`),
    })),
    ...oeQuestions.map((q, idx) => ({
      key: `oe:${String(q.__matrixId)}`,
      code: `A${idx + 1}`,
      kind: "open_ended" as const,
      label: String(q?.question || `Domanda aperta ${idx + 1}`),
    })),
    ...rqQuestions.map((q, idx) => ({
      key: `rq:${String(q.__matrixId)}`,
      code: `R${idx + 1}`,
      kind: "reflection" as const,
      label: String(q?.question || `Riflessione ${idx + 1}`),
    })),
  ];

  const rows: ExamOutcomeMatrixRow[] = submissions.map((sub) => {
    const parsedOwnExam = safeParseJson(sub.Domande_Esame);
    const hasOwnExam = Boolean(parsedOwnExam && typeof parsedOwnExam === "object");
    const domande = hasOwnExam ? parsedOwnExam : referenceExam;
    const answers = safeParseJson(sub.Risposte_Studente) || {};
    const evaluation = safeParseJson(sub.Full_Evaluation) || {};

    const studentMcList = collectExamMultipleChoice(domande);
    const studentFibList = collectWorkbookFillInTheBlank(domande);
    const studentOeList = collectQuizOpenEnded(domande);
    const studentRqList = collectWorkbookReflections(domande);

    const studentMcById = new Map<string, any>();
    studentMcList.forEach((sq: any, i: number) => {
      const id = sq?.id !== undefined && sq?.id !== null && String(sq.id) !== "" ? String(sq.id) : `mc_${i}`;
      studentMcById.set(id, sq);
    });
    const studentFibById = new Map<string, any>();
    studentFibList.forEach((sf: any, i: number) => {
      const id = sf?.id !== undefined && sf?.id !== null && String(sf.id) !== "" ? String(sf.id) : `fib_${i}`;
      studentFibById.set(id, sf);
    });

    const oeEntries = buildSubjectiveReviewEntries(
      studentOeList,
      evaluation?.openEndedDetails || [],
      (id) => String(answers?.oe?.[id] ?? answers?.openEnded?.[id] ?? answers?.open?.[id] ?? ""),
      (d) => d?.questionId ?? d?.id
    );
    const rqEntries = buildSubjectiveReviewEntries(
      studentRqList,
      evaluation?.reflectionDetails || [],
      (id) => String(answers?.wbRq?.[id] ?? answers?.oe?.[id] ?? ""),
      (d) => d?.id ?? d?.questionId
    );

    const cells: ExamOutcomeMatrixCell[] = [];

    mcQuestions.forEach((q) => {
      const qId = String(q.__matrixId);
      const studentQ = studentMcById.get(qId);
      if (!studentQ) {
        cells.push({ columnKey: `mc:${qId}`, status: "na" });
        return;
      }
      const sel = evaluateMcSelection(studentQ, answers?.mc?.[qId]);
      if (!sel.hasSelection) {
        cells.push({ columnKey: `mc:${qId}`, status: "blank" });
      } else if (!sel.hasCorrectKey) {
        cells.push({
          columnKey: `mc:${qId}`,
          status: "unkeyed",
          detailText: sel.selectedText || undefined,
        });
      } else if (sel.isCorrect) {
        cells.push({
          columnKey: `mc:${qId}`,
          status: "correct",
          detailText: sel.selectedText || undefined,
        });
      } else {
        cells.push({
          columnKey: `mc:${qId}`,
          status: "wrong",
          detailText: sel.selectedText || undefined,
        });
      }
    });

    fibQuestions.forEach((fib) => {
      const fId = String(fib.__matrixId);
      const studentFib = studentFibById.get(fId);
      if (!studentFib) {
        cells.push({ columnKey: `fib:${fId}`, status: "na" });
        return;
      }
      const rawVal = answers?.wbFib?.[fId] ?? answers?.fib?.[fId];
      const val = typeof rawVal === "string" ? rawVal : String(rawVal?.[0] || "");
      const trimmed = val.trim();
      if (!trimmed) {
        cells.push({ columnKey: `fib:${fId}`, status: "blank" });
      } else if (!hasFibKey(studentFib)) {
        cells.push({ columnKey: `fib:${fId}`, status: "unkeyed", detailText: trimmed });
      } else if (isFibAnswerCorrect(trimmed, extractFibExpected(studentFib), studentFib?.sentence)) {
        cells.push({ columnKey: `fib:${fId}`, status: "correct", detailText: trimmed });
      } else {
        cells.push({ columnKey: `fib:${fId}`, status: "wrong", detailText: trimmed });
      }
    });

    oeQuestions.forEach((q) => {
      const hasExplicitId = Boolean(q.__hasExplicitId);
      const qId = String(q.__matrixId);
      const matched = hasExplicitId
        ? oeEntries.find((e) => e.id === qId)
        : oeEntries[q.__origIdx];
      if (!matched) {
        cells.push({ columnKey: `oe:${qId}`, status: "na" });
        return;
      }
      const ansText = String(matched.answer ?? "").trim();
      const detail = matched.detail || null;
      if (detail && isValidNumericScore(detail.score)) {
        cells.push({
          columnKey: `oe:${qId}`,
          status: "scored",
          score: Number(String(detail.score).trim().replace(",", ".")),
          detailText: ansText || undefined,
        });
      } else if (!ansText || ansText === "[VUOTO]") {
        cells.push({ columnKey: `oe:${qId}`, status: "blank" });
      } else {
        cells.push({
          columnKey: `oe:${qId}`,
          status: "pending",
          detailText: ansText,
        });
      }
    });

    rqQuestions.forEach((q) => {
      const hasExplicitId = Boolean(q.__hasExplicitId);
      const qId = String(q.__matrixId);
      const matched = hasExplicitId
        ? rqEntries.find((e) => e.id === qId)
        : rqEntries[q.__origIdx];
      if (!matched) {
        cells.push({ columnKey: `rq:${qId}`, status: "na" });
        return;
      }
      const ansText = String(matched.answer ?? "").trim();
      const detail = matched.detail || null;
      if (detail && isValidNumericScore(detail.score)) {
        cells.push({
          columnKey: `rq:${qId}`,
          status: "scored",
          score: Number(String(detail.score).trim().replace(",", ".")),
          detailText: ansText || undefined,
        });
      } else if (!ansText || ansText === "[VUOTO]") {
        cells.push({ columnKey: `rq:${qId}`, status: "blank" });
      } else {
        cells.push({
          columnKey: `rq:${qId}`,
          status: "pending",
          detailText: ansText,
        });
      }
    });

    const isPending = isSubmissionPendingGrade(sub, evaluation);
    const finalGrade = isPending ? "N.V." : String(sub.Voto_Suggerito || "N.D.");
    const numericGrade = resolveNumericFinalGrade(sub);
    const hasIssues =
      (Number.isFinite(numericGrade) && numericGrade < 6) ||
      cells.some(
        (c) =>
          c.status === "wrong" ||
          c.status === "blank" ||
          (c.status === "scored" && (c.score ?? 10) < 6)
      );

    return {
      submissionId: sub.id,
      studentName: String(sub.Nome || "Studente"),
      studentEmail: formatSubmissionEmailOrCode(sub),
      pseudoId: getSubmissionBlindCode(sub),
      className: resolveSubmissionClass(sub),
      assignedFila: sub.Assigned_Fila,
      finalGrade,
      numericGrade,
      hasIssues,
      cells,
    };
  });

  return { columns, rows };
}

export function buildExamItemAnalysisCsv(
  analysis: ExamItemAnalysis,
  matrix: ExamOutcomeMatrix,
  options?: { examTitle?: string; blindMode?: boolean; distribution?: GradeDistributionSummary }
): string {
  const blindMode = Boolean(options?.blindMode);
  const examTitle = String(options?.examTitle || "Verifica di classe").trim();

  const lines: string[][] = [
    ["Report Analisi Quesiti & Matrice Esiti", examTitle],
    [],
    [
      "Codice",
      "Tipologia",
      "Testo Quesito / Frase",
      "Esatte / Valutate",
      "Totale",
      "Accuratezza % o Media /10",
      "Sotto Soglia",
      "Errore Frequente",
    ],
  ];

  analysis.mcStats.forEach((m) => {
    const denom = typeof m.keyedResponses === "number" ? m.keyedResponses : m.totalResponses;
    lines.push([
      `D${m.index}`,
      "Scelta Multipla",
      m.question,
      String(m.correctCount),
      String(denom),
      denom > 0 ? `${m.accuracyPercent}%` : "PROTETTO",
      m.needsReview ? "Sì" : "No",
      m.topWrongOption ? `${m.topWrongOption.text} (${m.topWrongOption.count}x)` : "",
    ]);
  });

  analysis.fibStats.forEach((f) => {
    const denom = typeof f.keyedResponses === "number" ? f.keyedResponses : f.totalResponses;
    lines.push([
      `F${f.index}`,
      "Completamento",
      f.sentence,
      String(f.correctCount),
      String(denom),
      denom > 0 ? `${f.accuracyPercent}%` : "PROTETTO",
      f.needsReview ? "Sì" : "No",
      f.topWrongAnswer ? `${f.topWrongAnswer.text} (${f.topWrongAnswer.count}x)` : "",
    ]);
  });

  analysis.subjectiveStats.forEach((s) => {
    lines.push([
      s.kind === "open_ended" ? `A${s.index}` : `R${s.index}`,
      s.kind === "open_ended" ? "Domanda Aperta" : "Riflessione Critica",
      s.question,
      String(s.evaluatedCount),
      String(s.evaluatedCount + s.pendingCount),
      s.averageScore !== null ? String(s.averageScore.toFixed(2)).replace(".", ",") : "N.V.",
      s.needsReview ? "Sì" : "No",
      s.pendingCount > 0 ? `${s.pendingCount} in attesa` : "",
    ]);
  });

  if (options?.distribution) {
    lines.push([]);
    lines.push(["Distribuzione Docimologica per Fasce di Voto", "Conteggio", "Percentuale"]);
    options.distribution.buckets.forEach((b) => {
      lines.push([b.label, String(b.count), `${b.percent}%`]);
    });
  }

  if (matrix.rows.length > 0 && matrix.columns.length > 0) {
    lines.push([]);
    lines.push([
      "Studente",
      "Codice / Email",
      "Classe",
      "Fila",
      "Voto",
      ...matrix.columns.map((c) => c.code),
    ]);

    matrix.rows.forEach((row) => {
      const displayName = blindMode ? `Studente ${row.pseudoId}` : row.studentName;
      const displayId = blindMode ? row.pseudoId : row.studentEmail || row.pseudoId;
      const cellValues = row.cells.map((c) => {
        if (c.status === "correct") return "OK";
        if (c.status === "wrong") return "ERR";
        if (c.status === "blank") return "VUOTO";
        if (c.status === "unkeyed") return "PROTETTO";
        if (c.status === "pending") return "N.V.";
        if (c.status === "na") return "—";
        return c.score !== undefined ? String(c.score).replace(".", ",") : "";
      });
      lines.push([
        displayName,
        displayId,
        row.className,
        row.assignedFila ? `Fila ${row.assignedFila}` : "Unica",
        row.finalGrade,
        ...cellValues,
      ]);
    });
  }

  return (
    "\ufeff" +
    lines.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(";")).join("\r\n")
  );
}

export type GradeDistributionBandKey =
  | "lt45"
  | "b45_59"
  | "b60_69"
  | "b70_79"
  | "b80_105"
  | "nv";

export interface GradeDistributionBucket {
  key: GradeDistributionBandKey;
  label: string;
  shortLabel: string;
  count: number;
  percent: number;
}

export interface GradeDistributionSummary {
  totalSubmissions: number;
  gradedCount: number;
  nvCount: number;
  passCount: number;
  passRate: number | null;
  meanGrade: number | null;
  medianGrade: number | null;
  buckets: GradeDistributionBucket[];
}

export function matchesNumericGradeBand(numericGrade: number, band: GradeDistributionBandKey): boolean {
  if (!Number.isFinite(numericGrade)) {
    return band === "nv";
  }
  if (band === "lt45") return numericGrade < 4.5;
  if (band === "b45_59") return numericGrade >= 4.5 && numericGrade < 6;
  if (band === "b60_69") return numericGrade >= 6 && numericGrade < 7;
  if (band === "b70_79") return numericGrade >= 7 && numericGrade < 8;
  if (band === "b80_105") return numericGrade >= 8;
  return false;
}

export function matchesGradeBand(sub: SavedSubmission, band: GradeDistributionBandKey): boolean {
  return matchesNumericGradeBand(resolveNumericFinalGrade(sub), band);
}

export function computeGradeDistribution(submissions: SavedSubmission[]): GradeDistributionSummary {
  const safeList = Array.isArray(submissions) ? submissions : [];
  const counts: Record<GradeDistributionBandKey, number> = {
    lt45: 0,
    b45_59: 0,
    b60_69: 0,
    b70_79: 0,
    b80_105: 0,
    nv: 0,
  };
  const validGrades: number[] = [];

  for (const sub of safeList) {
    const num = resolveNumericFinalGrade(sub);
    if (!Number.isFinite(num)) {
      counts.nv++;
    } else {
      validGrades.push(num);
      if (num < 4.5) counts.lt45++;
      else if (num < 6) counts.b45_59++;
      else if (num < 7) counts.b60_69++;
      else if (num < 8) counts.b70_79++;
      else counts.b80_105++;
    }
  }

  const totalSubmissions = safeList.length;
  const gradedCount = validGrades.length;
  const passCount = counts.b60_69 + counts.b70_79 + counts.b80_105;
  const passRate = gradedCount > 0 ? Math.round((passCount / gradedCount) * 100) : null;
  const meanGrade =
    gradedCount > 0
      ? Math.round((validGrades.reduce((a, b) => a + b, 0) / gradedCount) * 100) / 100
      : null;

  let medianGrade: number | null = null;
  if (gradedCount > 0) {
    const sorted = [...validGrades].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const rawMed = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    medianGrade = Math.round(rawMed * 100) / 100;
  }

  const defs: Array<{ key: GradeDistributionBandKey; label: string; shortLabel: string }> = [
    { key: "lt45", label: "Gravemente insuff. (< 4.5)", shortLabel: "< 4.5" },
    { key: "b45_59", label: "Insufficiente (4.5 – 5.9)", shortLabel: "4.5–5.9" },
    { key: "b60_69", label: "Sufficiente (6.0 – 6.9)", shortLabel: "6.0–6.9" },
    { key: "b70_79", label: "Buono / Discreto (7.0 – 7.9)", shortLabel: "7.0–7.9" },
    { key: "b80_105", label: "Ottimo / Eccellente (≥ 8.0)", shortLabel: "≥ 8.0" },
    { key: "nv", label: "Da valutare (N.V.)", shortLabel: "N.V." },
  ];

  const buckets: GradeDistributionBucket[] = defs.map((d) => ({
    key: d.key,
    label: d.label,
    shortLabel: d.shortLabel,
    count: counts[d.key],
    percent: totalSubmissions > 0 ? Math.round((counts[d.key] / totalSubmissions) * 100) : 0,
  }));

  return {
    totalSubmissions,
    gradedCount,
    nvCount: counts.nv,
    passCount,
    passRate,
    meanGrade,
    medianGrade,
    buckets,
  };
}

export interface ExamLedgerSessionRef {
  pin?: string | null;
  sessionId?: string | null;
  createdAt?: string | null;
  expiry?: string | null;
  maxExtendedExpiry?: string | null;
  besOptions?: {
    extraTimePercent?: number;
  } | null;
}

export interface ExamLedgerPacingSummary {
  measuredCount: number;
  totalCount: number;
  avgMinutes: number;
  medianMinutes: number;
  minMinutes: number;
  maxMinutes: number;
  scheduledMinutes: number | null;
  extensionMinutes: number;
  extendedSessionsCount: number;
  besExtraPercent: number | null;
}

export interface ExamLedgerRow {
  submissionId: string;
  studentLabel: string;
  secondaryLabel: string;
  className: string;
  assignedFila: string;
  finalGrade: string;
  correctQuestionsLabel: string;
  numericGrade: number | null;
  selfGrade: string;
  validatedLabel: string;
  violationsCount: number;
  notes: string;
}

export interface ExamLedgerSummary {
  examTitle: string;
  pin: string;
  tipo: string;
  filterLabel: string;
  blindMode: boolean;
  totalStudents: number;
  validatedCount: number;
  totalViolations: number;
  classes: string[];
  distribution: GradeDistributionSummary;
  filaEquity: FilaEquitySummary;
  pacingSummary: ExamLedgerPacingSummary | null;
  rows: ExamLedgerRow[];
}

function parseIsoMs(raw: string | null | undefined): number {
  const s = String(raw ?? "").trim();
  if (!s) return NaN;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : NaN;
}

export function computeExamLedgerPacing(
  submissions: SavedSubmission[],
  sessions?: ExamLedgerSessionRef[]
): ExamLedgerPacingSummary | null {
  if (!Array.isArray(submissions) || submissions.length === 0) return null;
  if (!Array.isArray(sessions) || sessions.length === 0) return null;

  const bySessionId = new Map<string, ExamLedgerSessionRef>();
  const byPin = new Map<string, ExamLedgerSessionRef>();

  for (const s of sessions) {
    if (!s) continue;
    const sid = String(s.sessionId ?? "").trim();
    if (sid) bySessionId.set(sid, s);
    const pin = String(s.pin ?? "").trim().toUpperCase();
    if (pin && !byPin.has(pin)) byPin.set(pin, s);
  }

  const durations: number[] = [];
  const matchedSessions = new Set<ExamLedgerSessionRef>();

  for (const sub of submissions) {
    if (!sub) continue;
    const sid = String(sub.Session_Id ?? "").trim();
    const pin = String(sub.Pin ?? "").trim().toUpperCase();
    const session = (sid && bySessionId.get(sid)) || (pin && byPin.get(pin)) || null;
    if (!session) continue;
    matchedSessions.add(session);

    const startMs = parseIsoMs(session.createdAt);
    const endMs = parseIsoMs(sub.Timestamp);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
    const mins = (endMs - startMs) / 60_000;
    if (mins >= 2 && mins <= 240) {
      durations.push(mins);
    }
  }

  if (durations.length === 0) return null;

  durations.sort((a, b) => a - b);
  const sum = durations.reduce((acc, v) => acc + v, 0);
  const avgMinutes = Math.round(sum / durations.length);
  const mid = Math.floor(durations.length / 2);
  const rawMedian =
    durations.length % 2 === 1
      ? durations[mid]
      : (durations[mid - 1] + durations[mid]) / 2;
  const medianMinutes = Math.round(rawMedian);
  const minMinutes = Math.round(durations[0]);
  const maxMinutes = Math.round(durations[durations.length - 1]);

  const scheduledValues: number[] = [];
  let maxExtensionMinutes = 0;
  let extendedSessionsCount = 0;
  let maxBesExtraPercent = 0;

  for (const session of matchedSessions) {
    const startMs = parseIsoMs(session.createdAt);
    const expMs = parseIsoMs(session.expiry);
    if (Number.isFinite(startMs) && Number.isFinite(expMs) && expMs > startMs) {
      const sched = Math.round((expMs - startMs) / 60_000);
      if (sched >= 5 && sched <= 360) scheduledValues.push(sched);
    }

    const extMs = parseIsoMs(session.maxExtendedExpiry);
    if (Number.isFinite(expMs) && Number.isFinite(extMs) && extMs > expMs) {
      const extMins = Math.round((extMs - expMs) / 60_000);
      if (extMins >= 1 && extMins <= 180) {
        extendedSessionsCount++;
        if (extMins > maxExtensionMinutes) maxExtensionMinutes = extMins;
      }
    }

    const besPct = Number(session.besOptions?.extraTimePercent ?? 0);
    if (Number.isFinite(besPct) && besPct > maxBesExtraPercent) {
      maxBesExtraPercent = Math.round(besPct);
    }
  }

  let scheduledMinutes: number | null = null;
  if (scheduledValues.length > 0) {
    scheduledValues.sort((a, b) => a - b);
    scheduledMinutes = scheduledValues[Math.floor(scheduledValues.length / 2)];
  }

  return {
    measuredCount: durations.length,
    totalCount: submissions.length,
    avgMinutes,
    medianMinutes,
    minMinutes,
    maxMinutes,
    scheduledMinutes,
    extensionMinutes: maxExtensionMinutes,
    extendedSessionsCount,
    besExtraPercent: maxBesExtraPercent > 0 ? maxBesExtraPercent : null,
  };
}

export function buildExamLedgerSummary(
  submissions: SavedSubmission[],
  options?: {
    examTitle?: string;
    pin?: string;
    blindMode?: boolean;
    filterLabel?: string;
    sessions?: ExamLedgerSessionRef[];
  }
): ExamLedgerSummary {
  const safeList = Array.isArray(submissions) ? [...submissions] : [];
  const blindMode = Boolean(options?.blindMode);
  const distribution = computeGradeDistribution(safeList);
  const filaEquity = computeFilaEquitySummary(safeList);
  const pacingSummary = computeExamLedgerPacing(safeList, options?.sessions);

  const pin =
    String(
      options?.pin ||
        safeList.find((s) => String(s?.Pin ?? "").trim().length > 0)?.Pin ||
        "—"
    ).trim() || "—";
  const firstTitle =
    String(options?.examTitle || "").trim() ||
    String(
      safeList.find((s) => String(s?.Session_Titolo ?? "").trim().length > 0)?.Session_Titolo ?? ""
    ).trim() ||
    "Verifica Didattica";
  const types = new Set(safeList.map((s) => s?.Tipo).filter(Boolean));
  const tipo = types.size > 1 ? "Misto" : Array.from(types)[0] || "Quiz";

  const classSet = new Set<string>();
  let validatedCount = 0;
  let totalViolations = 0;

  safeList.sort((a, b) => {
    const labelA = blindMode
      ? String(getSubmissionBlindCode(a))
      : String(a?.Nome ?? "").trim() || "Anonimo";
    const labelB = blindMode
      ? String(getSubmissionBlindCode(b))
      : String(b?.Nome ?? "").trim() || "Anonimo";
    return labelA.localeCompare(labelB, "it");
  });

  const rows: ExamLedgerRow[] = safeList.map((sub) => {
    const cls = resolveSubmissionClass(sub);
    classSet.add(cls);
    const blindCode = getSubmissionBlindCode(sub);
    const numeric = resolveNumericFinalGrade(sub);
    const isPending = !Number.isFinite(numeric);
    const finalGrade = isPending ? "N.V." : String(sub.Voto_Suggerito || "N.D.");
    const violationsCount =
      (sub.AntiCopia_TabSwitch || 0) +
      (sub.AntiCopia_IncollaBloccato || 0) +
      (sub.AntiCopia_SchermoDiviso || 0);
    totalViolations += violationsCount;
    if (sub.Convalida_Docente_At) validatedCount++;

    const notesParts: string[] = [];
    const origGradeTrim = String(sub.Voto_Originale_IA || "").trim();
    const curGradeTrim = String(sub.Voto_Suggerito || "").trim();
    if (origGradeTrim && origGradeTrim !== curGradeTrim) {
      notesParts.push(`Ritoccato (orig. ${origGradeTrim})`);
    }
    if (sub.Soluzioni_Differite) notesParts.push("Soluzioni differite");
    const oralCount = Number(sub.Oral_Answers_Count) || 0;
    if (oralCount > 0) notesParts.push(`${oralCount} risp. orali BES`);
    if (violationsCount > 0) notesParts.push(`${violationsCount} segnalaz.`);

    let correctQuestionsLabel = "";
    try {
      const breakdown = extractBreakdownFromSubmission(sub);
      if (breakdown.objectivePart && breakdown.objectivePart.total > 0) {
        correctQuestionsLabel = formatObjectiveScoreLabel(
          breakdown.objectivePart.score,
          breakdown.objectivePart.total
        );
      }
    } catch {
      correctQuestionsLabel = "";
    }

    return {
      submissionId: sub.id,
      studentLabel: blindMode
        ? `Studente ${blindCode}`
        : String(sub.Nome ?? "").trim() || "Anonimo",
      secondaryLabel: blindMode ? blindCode : (formatSubmissionEmailOrCode(sub) || blindCode),
      className: cls,
      assignedFila: sub.Assigned_Fila ? `Fila ${sub.Assigned_Fila}` : "Unica",
      finalGrade,
      correctQuestionsLabel,
      numericGrade: Number.isFinite(numeric) ? numeric : null,
      selfGrade: formatSelfAssessmentDisplay(sub.Autovalutazione, { emptyLabel: "—", compact: true }).text,
      validatedLabel: sub.Convalida_Docente_At ? "Convalidato" : "In attesa",
      violationsCount,
      notes: notesParts.join(" · ") || "—",
    };
  });

  return {
    examTitle: firstTitle,
    pin,
    tipo,
    filterLabel: String(options?.filterLabel || "Tutte le consegne filtrabili").trim(),
    blindMode,
    totalStudents: safeList.length,
    validatedCount,
    totalViolations,
    classes: Array.from(classSet).sort((a, b) => a.localeCompare(b, "it", { numeric: true })),
    distribution,
    filaEquity,
    pacingSummary,
    rows,
  };
}
