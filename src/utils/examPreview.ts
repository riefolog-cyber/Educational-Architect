import { SavedSubmission } from "../types";
import {
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  evaluateMcSelection,
  extractFibExpected,
  isWorkbookExamData,
  safeParseJson,
} from "../utils";

function hasStrictValidMcKey(q: any): boolean {
  if (!q || typeof q !== "object") return false;
  const optsLen = Array.isArray(q.options) ? q.options.length : 0;
  if (optsLen < 2) return false;
  return evaluateMcSelection(q, 0).hasCorrectKey;
}

export interface ExamPreviewSummary {
  title: string;
  examType: "Quiz" | "Workbook";
  sectionsCount: number;
  mcCount: number;
  fibCount: number;
  openEndedCount: number;
  reflectionCount: number;
  glossaryCount: number;
  totalItems: number;
  estimatedMinutes: number;
  besReducedMcCount: number;
}

export interface ReusableExamExtraction {
  examObj: any;
  formattedJson: string;
  title: string;
  examType: "Quiz" | "Workbook";
}

export function buildExamPreviewSummary(examData: any): ExamPreviewSummary {
  if (!examData || typeof examData !== "object") {
    return {
      title: "Verifica",
      examType: "Quiz",
      sectionsCount: 0,
      mcCount: 0,
      fibCount: 0,
      openEndedCount: 0,
      reflectionCount: 0,
      glossaryCount: 0,
      totalItems: 0,
      estimatedMinutes: 0,
      besReducedMcCount: 0,
    };
  }

  const examType: "Quiz" | "Workbook" = isWorkbookExamData(examData) ? "Workbook" : "Quiz";
  const sections = Array.isArray(examData.sections) ? examData.sections : [];
  const mcList = collectExamMultipleChoice(examData);
  const fibList = collectWorkbookFillInTheBlank(examData);
  const oeList = collectQuizOpenEnded(examData);
  const rqList = collectWorkbookReflections(examData);
  const glossaryCount = sections.reduce(
    (acc: number, s: any) => acc + (Array.isArray(s?.glossary) ? s.glossary.length : 0),
    0
  );

  const totalItems = mcList.length + fibList.length + oeList.length + rqList.length;
  const openEndedMinutes = oeList.reduce((acc: number, q: any) => {
    if (Array.isArray(q?.grid?.rows) && q.grid.rows.length > 0) {
      return acc + Math.max(1, q.grid.rows.length * 0.25);
    }
    if (Array.isArray(q?.choice?.options) && q.choice.options.length > 0) {
      return acc + 0.75;
    }
    if (q?.scale && Number.isFinite(Number(q.scale.low))) {
      return acc + 0.5;
    }
    if (q?.inputType === "date" || q?.inputType === "time" || q?.inputType === "datetime") {
      return acc + 0.5;
    }
    if (q?.shortAnswer === true) {
      return acc + 1.5;
    }
    return acc + 5;
  }, 0);
  const rawMinutes = Math.round(
    mcList.length * 1.5 + fibList.length * 1.5 + openEndedMinutes + rqList.length * 6
  );
  const estimatedMinutes = totalItems > 0 ? Math.max(5, rawMinutes) : 0;

  const besReducedMcCount = mcList.filter(
    (q: any) =>
      q &&
      Array.isArray(q.options) &&
      q.options.length >= 4 &&
      hasStrictValidMcKey(q)
  ).length;

  const title =
    typeof examData.title === "string" && examData.title.trim()
      ? examData.title.trim()
      : examType === "Workbook"
      ? "Quaderno Workbook"
      : "Quiz di Verifica";

  return {
    title,
    examType,
    sectionsCount: sections.length,
    mcCount: mcList.length,
    fibCount: fibList.length,
    openEndedCount: oeList.length,
    reflectionCount: rqList.length,
    glossaryCount,
    totalItems,
    estimatedMinutes,
    besReducedMcCount,
  };
}

/**
 * Extracts a clean, reusable exam JSON payload with intact answer keys from an exam group's submissions.
 * Skips stripped/deferred submissions whose `correctIndex` or `answer` keys were removed.
 */
export function extractReusableExamFromSubmissions(
  submissions: SavedSubmission[]
): ReusableExamExtraction | null {
  if (!Array.isArray(submissions) || submissions.length === 0) return null;

  // Prefer non-deferred submissions first
  const ordered = [
    ...submissions.filter((s) => !s?.Soluzioni_Differite),
    ...submissions.filter((s) => Boolean(s?.Soluzioni_Differite)),
  ];

  for (const sub of ordered) {
    const parsed = safeParseJson(sub?.Domande_Esame);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;

    const mcList = collectExamMultipleChoice(parsed);
    const fibList = collectWorkbookFillInTheBlank(parsed);
    const oeList = collectQuizOpenEnded(parsed);
    const rqList = collectWorkbookReflections(parsed);
    const totalQuestions = mcList.length + fibList.length + oeList.length + rqList.length;
    if (totalQuestions === 0) continue;

    // Ensure objective answer keys are present, strictly integer, and in-bounds
    const allMcHaveKeys = mcList.every((q: any) => hasStrictValidMcKey(q));
    if (!allMcHaveKeys) continue;

    const allFibHaveKeys = fibList.every((f: any) => Boolean(extractFibExpected(f)));
    if (!allFibHaveKeys) continue;

    const cloned = JSON.parse(JSON.stringify(parsed));
    const examType: "Quiz" | "Workbook" = isWorkbookExamData(cloned) ? "Workbook" : "Quiz";
    const resolvedTitle =
      (typeof cloned.title === "string" && cloned.title.trim()) ||
      (typeof sub.Session_Titolo === "string" && sub.Session_Titolo.trim()) ||
      (examType === "Workbook" ? "Workbook Recuperato" : "Quiz Recuperato");
    cloned.title = resolvedTitle;

    return {
      examObj: cloned,
      formattedJson: JSON.stringify(cloned, null, 2),
      title: resolvedTitle,
      examType,
    };
  }

  return null;
}
