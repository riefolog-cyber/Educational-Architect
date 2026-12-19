/**
 * Deterministic tests for grading, grade parsing and discrepancy detection.
 * No network, no Firestore, no AI. Run with: npm run test:grades
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {
  buildOfflineSubmissionReceipt,
  parseOfflineSubmissionReceipts,
  OFFLINE_RECEIPT_SCHEMA,
} from "../src/utils/offlineReceipt";
import { createFirestoreQuotaCircuit } from "../server/firestoreQuota";
import { THEME_COLORS, readStoredTheme } from "../src/utils/theme";
import {
  evaluateSplitScreenGeometry,
  isValidRemoteUnlockForCurrentLock,
  isNativeFormPickerElement,
  shouldBlockBeforeInputType,
  isCopyCutStrictlyInsideEditable,
} from "../src/utils/antiCheat";
import {
  buildArchiveJsonPayload,
  buildArchiveSummaryCsv,
  chunkArray,
  countTodaySubmissions,
  getPreviousSchoolYearCutoffMs,
  selectArchivableSessions,
  selectSubmissionsForArchive,
} from "../src/utils/archiveCleanup";
import {
  computeGradeBreakdown,
  extractBreakdownFromSubmission,
  detectGradeDiscrepancy,
  detectGibberish,
  formatItalianScholasticGrade,
  formatMarkdown,
  parseItalianGrade,
  normalizeFibAnswer,
  isFibAnswerCorrect,
  buildSubjectiveReviewEntries,
  collectExamMultipleChoice,
  collectQuizOpenEnded,
  isWorkbookExamData,
  getPendingSubjectiveCount,
  auditSubjectiveEvaluation,
  applySubjectiveRetouchToDetails,
  evaluateMcSelection,
  isEvaluationPending,
  hasTeacherValidatedGrade,
  isSubmissionPendingGrade,
  sanitizeAiHtml,
  collectWorkbookFillInTheBlank,
  collectWorkbookReflections,
  isValidNumericScore,
  mcWeightedScore,
  snapHalfPointScore,
  extractFibExpected,
  safeCodePoint,
  formatObjectiveScoreLabel,
  formatSelfAssessmentDisplay,
  parseFlexibleTimestampMs,
  formatItalianDateTime,
} from "../src/utils";
import {
  isChunkOrModuleFetchError,
  isStaleReactInstanceError,
} from "../src/utils/lazyWithRetry";
import {
  CLASS_LEDGER_TABLE_LAYOUT,
  resolveJsPdfImageFormat,
  savePdfDocument,
  stripPdfListMarker,
} from "../src/utils/pdfExport";
import { prepareTextForSpeech, pickBestItalianSpeechVoice, TTS_VOICE_OPTIONS } from "../src/utils/speechUtils";
import {
  computeEarlySubmitGate,
  parseExamExpiryMs,
  formatCountdownDuration,
  resolveEnforceMinSubmitTime,
  MIN_SUBMIT_ELAPSED_RATIO,
} from "../src/utils/examTimeGate";
import { playExamExpirySound } from "../src/utils/examSoundAlert";
import { serializeExamForSubmission, serializeBoundedJson } from "../src/utils/submissionSerialization";
import {
  buildDeterministicSubmissionDocId,
  collectExtendedSessionDeadlines,
  countDeferredSelfEvaluatingLiveStudents,
  getEffectiveStudentExpiryMs,
  mergeLiveExpirySnapshots,
  parseLiveDraftAnswers,
  partitionPendingNvSubmissions,
  buildSafeSubmissionClass,
  isSubmissionEligibleForAutoAiRetry,
  selectAutoRecoverableExpiredNvSubmissions,
  selectDueSessionExpiryFinalizations,
  selectOrphanedArchivedSessionsToPurge,
  selectUnsubmittedExpiredLiveStudents,
  selectPendingNvSubmissionsForSession,
} from "../src/utils/examExpiryGrading";
import {
  computeExamItemAnalysis,
  computeExamItemAnalysisByFila,
  computeFilaEquitySummary,
  computeMetacognitionSummary,
  buildExamOutcomeMatrix,
  buildExamItemAnalysisCsv,
  computeGradeDistribution,
  matchesGradeBand,
  matchesNumericGradeBand,
  buildExamLedgerSummary,
} from "../src/utils/examAnalytics";
import { normalizeExamStructure, autoCorrectExamJSON, sanitizeFibQuestion } from "../src/utils/examStructureRepair";
import {
  extractTextFromDocxXml,
  extractTextFromHtmlDoc,
  extractTextFromLegacyBinaryDoc,
  extractTextFromOdtXml,
  extractTextFromRtf,
  inferClassNameFromFilename,
} from "../src/utils/rosterDocumentImport";
import {
  buildPrintableCodeSlipsForAllClassesHtml,
  buildZeroPiiLookupMap,
  generateClassRoster,
  parseStudentNamesList,
  parseStudentRostersByClass,
  resolveZeroPiiDisplayName,
  sortZeroPiiRostersByClass,
} from "../src/utils/zeroPiiRoster";
import { resolveMatchingAllowedClass } from "../src/utils/classGrouping";
import {
  buildExamPreviewSummary,
  extractReusableExamFromSubmissions,
} from "../src/utils/examPreview";
import {
  stripExamAnswers,
  restoreExamAnswers,
  assignDeterministicFila,
  computeDeterministicMcOrder,
  computeDeterministicItemOrder,
  reconstructExamMcOrder,
  applyMcOptionOrderToExam,
  restoreExamFromReferenceExam,
  validateExamKeysForLaunch,
} from "../src/utils/examSecurity";
import {
  compressImageSource,
  isAllowedExamImageFile,
  isBlockedSvgDataUrl,
  MAX_RAW_IMAGE_BYTES,
} from "../src/utils/imageData";
import {
  deriveStudentPseudonym,
  getSubmissionBlindCode,
  getStudentRosterBlindCode,
  scrubPromptPii,
  scrubAnswersForAi,
} from "../src/utils/privacyPseudonym";
import {
  saveScopedExamLock,
  loadScopedExamLock,
  clearScopedExamLock,
  saveScopedStudentClass,
  loadScopedStudentClass,
  clearScopedStudentClass,
  wipeSharedPcStudentStorage,
  saveStudentScopedStorageItem,
  loadStudentScopedStorageItem,
  removeStudentScopedStorageItem,
  saveScopedStudentSessionToken,
  loadScopedStudentSessionToken,
  clearScopedStudentSessionToken,
  validateDirectStudentEmail,
  type StorageLike,
} from "../src/utils/clientStorage";
import {
  recoveryProgressLabel,
  recoveryProgressHint,
  recoveryProgressPercent,
} from "../src/utils/recoveryProgress";
import {
  roundScholasticGrade,
  formatGradeForRegister,
  sanitizeCsvCell,
  formatPlainRegisterNote,
  buildElectronicRegisterCsv,
} from "../src/utils/gradebookExport";
import {
  normalizeClassLabel,
  extractClassFromStudentName,
  resolveSubmissionClass,
  buildClassSummaries,
  parseAllowedClassList,
  UNSPECIFIED_CLASS_LABEL,
} from "../src/utils/classGrouping";
import {
  isDeferredUnlockedForStudent,
  computeEffectiveDeferredDeadlineMs,
  getEffectiveAutoReleaseDeadlineMs,
  addMinutesToExpiryIso,
} from "../src/utils/deferredSolutions";
import {
  buildExamFromLinkedForm,
  normalizeLinkedFormPayload,
  normalizeQuestionImage,
  normalizeAppsScriptExecUrl,
  cleanFormText,
  buildFormViewUrl,
  parseFormHtml,
  parseFormsApiForm,
  applyFormDataAnswerKey,
  formatChoiceAnswerText,
  formatGridAnswerText,
  parseChoiceAnswerText,
  parseGridAnswerText,
} from "../src/utils/googleFormsLink";
import { buildLinkedFormFromApi } from "../src/utils/googleFormsApi";
import { sanitizePdfText, createSubmissionPdfDoc, createReviewSheetPdfDoc, createBlankExamPaperPdfDoc } from "../src/utils/pdfExport";
import { parseTranscriptFile, MAX_TRANSCRIPT_CHARS } from "../src/utils/transcriptParser";
import { parseGoogleFormsImport, MAX_GOOGLE_FORMS_EXAM_JSON_CHARS } from "../src/utils/googleFormsImport";
import {
  buildLibraryBackup,
  parseLibraryBackup,
  countLibraryQuestions,
  shouldPushLocalLibraryItem,
  deduplicateAndSort,
  isDeletedByTitleTombstone,
  formatLibraryDate,
} from "../src/utils/examLibrary";
import { SavedSubmission } from "../src/types";
import {
  doesSubmissionBelongToZeroPiiCode,
  formatSubmissionEmailOrCode,
  getSubmissionStudentGroupKey,
} from "../src/utils/zeroPiiRoster";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`✓ ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`✗ ${name}`);
    console.error(`  ${err?.message || err}`);
  }
}

async function testAsync(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`✓ ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`✗ ${name}`);
    console.error(`  ${err?.message || err}`);
  }
}

const near = (actual: number, expected: number, eps = 1e-9) => {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `atteso ${expected}, ricevuto ${actual}`
  );
};

// ---------- Italian grade parsing ----------

test("parseItalianGrade: numeri e virgola decimale", () => {
  near(parseItalianGrade(6), 6);
  near(parseItalianGrade("6,5"), 6.5);
  near(parseItalianGrade("7"), 7);
});

test("parseItalianGrade: notazione scolastica", () => {
  near(parseItalianGrade("6½"), 6.5);
  near(parseItalianGrade("7+"), 7.25);
  near(parseItalianGrade("8-"), 7.75);
  near(parseItalianGrade("10 e lode"), 10.5);
});

test("parseItalianGrade: il decimale esatto non viene spostato dalla notazione", () => {
  near(parseItalianGrade("6.5 (6½)"), 6.5);
  near(parseItalianGrade("5.4 (5½)"), 5.4);
  near(parseItalianGrade("7.8 (8-)"), 7.8);
  near(parseItalianGrade("10 (Eccellente)"), 10);
});

test("parseItalianGrade: scale e intervalli", () => {
  near(parseItalianGrade("8/10"), 8);
  near(parseItalianGrade("7,5 / 10"), 7.5);
  near(parseItalianGrade("7/8"), 7.5);
  near(parseItalianGrade("7-8"), 7.5);
});

test("parseItalianGrade: voti non quantificabili", () => {
  assert.ok(Number.isNaN(parseItalianGrade("N.V.")));
  assert.ok(Number.isNaN(parseItalianGrade("N.D.")));
  assert.ok(Number.isNaN(parseItalianGrade("—")));
  assert.ok(Number.isNaN(parseItalianGrade("")));
  assert.ok(Number.isNaN(parseItalianGrade(null)));
});

// ---------- Unified grade breakdown ----------

test("computeGradeBreakdown: quiz misto 50/50", () => {
  const examData = {
    multipleChoice: [
      { id: "mc1", correctIndex: 0 },
      { id: "mc2", correctIndex: 1 },
    ],
    openEnded: [{ id: "oe1" }],
  };
  const answers = { mc: { mc1: 0, mc2: 1 } };
  const evaluation = { openEndedDetails: [{ questionId: "oe1", score: 6 }] };
  const breakdown = computeGradeBreakdown({ tipo: "Quiz", examData, answers, evaluation });
  // MC 2/2 = 5 punti, aperta 6/10 = 3 punti → 8
  near(breakdown.finalNumeric, 8);
  assert.equal(breakdown.isMixed, true);
  assert.equal(breakdown.pendingSubjectiveCount, 0);
});

test("computeGradeBreakdown: puro MC rispetta i pesi didattici", () => {
  const examData = {
    multipleChoice: [
      { id: "a", correctIndex: 0, weight: 3 },
      { id: "b", correctIndex: 0, weight: 1 },
    ],
  };
  const answers = { mc: { a: 0, b: 1 } }; // 3 pesi su 4
  const breakdown = computeGradeBreakdown({ tipo: "Quiz", examData, answers });
  near(breakdown.finalNumeric, 7.5);
  assert.equal(breakdown.objectivePart?.percentage, 75);
  assert.equal(breakdown.objectivePart?.isWeighted, true);
  assert.ok(breakdown.formulaSummary.includes("pesi"));
});

test("computeGradeBreakdown: solo aperte = media aritmetica", () => {
  const examData = { openEnded: [{ id: "oe1" }, { id: "oe2" }] };
  const evaluation = {
    openEndedDetails: [
      { questionId: "oe1", score: 6 },
      { questionId: "oe2", score: 8 },
    ],
  };
  const breakdown = computeGradeBreakdown({ tipo: "Quiz", examData, evaluation });
  near(breakdown.finalNumeric, 7);
  assert.equal(breakdown.isPureSubjective, true);
});

test("computeGradeBreakdown: nessun dato → N.V.", () => {
  const breakdown = computeGradeBreakdown({ tipo: "Quiz", examData: {}, answers: {} });
  assert.equal(breakdown.finalGradeFormatted, "N.V.");
  near(breakdown.finalNumeric, 0);
});

test("computeGradeBreakdown: workbook FIB + crocette + riflessioni", () => {
  const examData = {
    sections: [
      {
        fillInTheBlank: [
          { id: "f1", answer: "uno" },
          { id: "f2", answer: "due" },
        ],
        multipleChoice: [{ id: "m1", correctIndex: 0 }],
        reflectionQuestions: [{ id: "r1" }],
      },
    ],
  };
  const answers = { wbFib: { f1: "uno", f2: "sbagliato" }, mc: { m1: 0 } };
  const evaluation = { reflectionDetails: [{ id: "r1", score: 4 }] };
  const breakdown = computeGradeBreakdown({ tipo: "Workbook", examData, answers, evaluation });
  // Obiettivo 2 corrette su 3 → 6.67/10 → 3.33; riflessione 4/10 → 2 → 5.33
  near(breakdown.finalNumeric, 5.33, 0.01);
  assert.equal(breakdown.pendingSubjectiveCount, 0);
});

test("computeGradeBreakdown: workbook con pesi FIB usa la frazione ponderata", () => {
  const examData = {
    sections: [
      {
        fillInTheBlank: [
          { id: "f1", answer: "uno", weight: 3 },
          { id: "f2", answer: "due", weight: 1 },
        ],
        reflectionQuestions: [{ id: "r1" }],
      },
    ],
  };
  const answers = { wbFib: { f1: "uno", f2: "sbagliato" } };
  const evaluation = { reflectionDetails: [{ id: "r1", score: 6 }] };
  const breakdown = computeGradeBreakdown({ tipo: "Workbook", examData, answers, evaluation });
  // Pesi 3/4 = 7.5/10 → 3.75; riflessione 6/10 → 3 → 6.75
  near(breakdown.finalNumeric, 6.75);
  assert.equal(breakdown.objectivePart?.percentage, 75);
  assert.equal(breakdown.objectivePart?.isWeighted, true);
});

test("computeGradeBreakdown: valutazione parziale non gonfia il voto", () => {
  const examData = {
    openEnded: [{ id: "q1" }, { id: "q2" }, { id: "q3" }, { id: "q4" }, { id: "q5" }],
  };
  // L'IA ha valutato solo 3 quesiti su 5: i 2 mancanti devono contare 0.
  const evaluation = {
    openEndedDetails: [
      { questionId: "q1", score: 10 },
      { questionId: "q2", score: 10 },
      { questionId: "q3", score: 10 },
    ],
  };
  const breakdown = computeGradeBreakdown({ tipo: "Quiz", examData, evaluation });
  near(breakdown.finalNumeric, 6);
  assert.equal(breakdown.pendingSubjectiveCount, 2);
  assert.equal(breakdown.isSubjectivePendingOnly, false);
  assert.ok(breakdown.explanationLines.some((l) => l.includes("non ancora valutata")));
});

test("computeGradeBreakdown: voto di riserva esclude le aperte non valutate", () => {
  const examData = {
    openEnded: [{ id: "q1" }, { id: "q2" }, { id: "q3" }],
  };
  const evaluation = { openEndedDetails: [{ questionId: "q1", score: 10 }] };
  const breakdown = computeGradeBreakdown({
    tipo: "Quiz",
    examData,
    evaluation,
    pendingSubjective: "exclude",
  });
  // Solo il quesito valutato entra nella media; gli altri restano segnalati.
  near(breakdown.finalNumeric, 10);
  assert.equal(breakdown.pendingSubjectiveCount, 2);
});

test("computeGradeBreakdown: riserva oggettiva dichiara le aperte non valutate", () => {
  const examData = {
    multipleChoice: [{ id: "m1", correctIndex: 0 }],
    openEnded: [{ id: "q1" }, { id: "q2" }],
  };
  const answers = { mc: { m1: 0 } };
  const breakdown = computeGradeBreakdown({
    tipo: "Quiz",
    examData,
    answers,
    pendingSubjective: "exclude",
  });
  near(breakdown.finalNumeric, 10);
  assert.equal(breakdown.isPureObjective, true);
  assert.equal(breakdown.pendingSubjectiveCount, 2);
  assert.ok(breakdown.explanationLines.some((l) => l.includes("non sono incluse")));
  assert.ok(breakdown.explanationLines.some((l) => l.includes("parte oggettiva")));
});

test("computeGradeBreakdown: solo quesiti in attesa → N.V., non 0.0", () => {
  const examData = { openEnded: [{ id: "q1" }, { id: "q2" }] };
  const breakdown = computeGradeBreakdown({ tipo: "Quiz", examData, evaluation: {} });
  assert.equal(breakdown.finalGradeFormatted, "N.V.");
  assert.equal(breakdown.isSubjectivePendingOnly, true);
  near(breakdown.finalNumeric, 0);
});

test("computeGradeBreakdown: riflessioni non valutate contano 0 e lo dichiara", () => {
  const examData = {
    sections: [
      {
        fillInTheBlank: [{ id: "f1", answer: "uno" }],
        reflectionQuestions: [{ id: "r1" }, { id: "r2" }],
      },
    ],
  };
  const answers = { wbFib: { f1: "uno" } };
  const evaluation = {}; // nessun reflectionDetails
  const breakdown = computeGradeBreakdown({ tipo: "Workbook", examData, answers, evaluation });
  // Obiettivo 1/1 = 5 punti, riflessioni 0 → 5
  near(breakdown.finalNumeric, 5);
  assert.equal(breakdown.pendingSubjectiveCount, 2);
  assert.ok(breakdown.explanationLines.some((l) => l.includes("in attesa")));
});

test("computeGradeBreakdown: voto registrato diverso viene affiancato, non sostituito", () => {
  const examData = {
    multipleChoice: [
      { id: "a", correctIndex: 0 },
      { id: "b", correctIndex: 0 },
    ],
  };
  const answers = { mc: { a: 0, b: 1 } }; // 1/2 → 5
  const breakdown = computeGradeBreakdown({
    tipo: "Quiz",
    examData,
    answers,
    votoSuggerito: "6.8 (7-)",
  });
  near(breakdown.finalNumeric, 5);
  assert.equal(breakdown.registeredGradeFormatted, "6.8 (7-)");

  const aligned = computeGradeBreakdown({
    tipo: "Quiz",
    examData,
    answers,
    votoSuggerito: breakdown.finalGradeFormatted,
  });
  assert.equal(aligned.registeredGradeFormatted, undefined);
});

test("extractBreakdownFromSubmission: riserva deterministica esclude le aperte", () => {
  const sub = {
    Tipo: "workbook", // case-insensitive
    Domande_Esame: JSON.stringify({
      sections: [
        {
          fillInTheBlank: [{ id: "f1", answer: "uno" }],
          reflectionQuestions: [{ id: "r1" }, { id: "r2" }],
        },
      ],
    }),
    Risposte_Studente: JSON.stringify({ wbFib: { f1: "uno" } }),
    Full_Evaluation: JSON.stringify({ evaluationMode: "deterministic", fibScore: 1 }),
    Punteggio_FIB: 1,
  };
  const breakdown = extractBreakdownFromSubmission(sub);
  // Parte oggettiva perfetta (1/1 = 10); le riflessioni non correte non la azzerano.
  near(breakdown.finalNumeric, 10);
  assert.equal(breakdown.tipo, "Workbook");
  assert.equal(breakdown.pendingSubjectiveCount, 2);
});

// ---------- Discrepancy detection ----------

const makeSubmission = (overrides: any = {}) => {
  const examData = {
    multipleChoice: [
      { id: "mc1", correctIndex: 0 },
      { id: "mc2", correctIndex: 1 },
    ],
    openEnded: [{ id: "oe1" }],
  };
  return {
    Tipo: "Quiz",
    Voto_Suggerito: formatItalianScholasticGrade(8),
    Domande_Esame: JSON.stringify(examData),
    Risposte_Studente: JSON.stringify({ mc: { mc1: 0, mc2: 1, oe: {} } }),
    Full_Evaluation: JSON.stringify({
      openEndedDetails: [{ questionId: "oe1", score: 6 }],
    }),
    Punteggio_MC: 2,
    ...overrides,
  };
};

test("detectGradeDiscrepancy: voto coerente non è segnalato", () => {
  // MC 2/2 = 5 punti + aperta 6/10 = 3 punti → 8
  assert.equal(detectGradeDiscrepancy(makeSubmission()), false);
});

test("detectGradeDiscrepancy: vecchia formula segnalata", () => {
  assert.equal(
    detectGradeDiscrepancy(makeSubmission({ Voto_Suggerito: "6.8 (7-)" })),
    true
  );
});

test("detectGradeDiscrepancy: ritocco manuale del docente non è segnalato", () => {
  assert.equal(
    detectGradeDiscrepancy(
      makeSubmission({ Voto_Suggerito: "6.0 (6)", Voto_Originale_IA: "8.0 (8)" })
    ),
    false
  );
});

test("detectGradeDiscrepancy: 5/10 puro MC non è un falso positivo", () => {
  const pureMc = {
    Tipo: "Quiz",
    Voto_Suggerito: formatItalianScholasticGrade(5),
    Domande_Esame: JSON.stringify({
      multipleChoice: [
        { id: "a", correctIndex: 0 },
        { id: "b", correctIndex: 0 },
      ],
    }),
    Risposte_Studente: JSON.stringify({ mc: { a: 0, b: 1 } }),
    Full_Evaluation: JSON.stringify({ openEndedDetails: [] }),
    Punteggio_MC: 1,
  };
  assert.equal(detectGradeDiscrepancy(pureMc), false);
});

test("detectGradeDiscrepancy: N.V. non è confrontabile", () => {
  assert.equal(detectGradeDiscrepancy(makeSubmission({ Voto_Suggerito: "N.V." })), false);
});

// ---------- Gibberish detection ----------

test("detectGibberish: testo reale non è spazzatura", () => {
  assert.equal(
    detectGibberish(
      "Secondo me la Costituzione protegge i diritti fondamentali di ogni persona e garantisce la dignità umana."
    ),
    false
  );
  // Regressione Alice Antonini: le parole "social media sono: non dare" non devono innescare falsi positivi
  assert.equal(
    detectGibberish(
      "Per me delle misure efficaci per proteggere i giovani dagli effetti negativi dei social media sono: non dare assolutamente il telefono già da quando si è piccoli, sennò si crea già una dipendenza; secondo me una cosa efficace può essere anche mettere un blocco, ovvero un app con limite di tempo esempio family link; controllare i proprio figli quotidianamente "
    ),
    false
  );
  assert.equal(
    detectGibberish("Limitare il tempo sui social e fare attività fisica all'aperto."),
    false
  );
});

test("detectGibberish: tastiera a caso e rese sono spazzatura", () => {
  assert.equal(detectGibberish("sjisksjsjsjajajzhsjsijsjzbzjzjanzkkzkakks"), true);
  assert.equal(detectGibberish("asdfasdf"), true);
  assert.equal(detectGibberish("asdf asdf asdf"), true);
  assert.equal(detectGibberish("non lo so"), true);
  assert.equal(detectGibberish("boh"), true);
  assert.equal(detectGibberish("...."), true);
  assert.equal(detectGibberish(""), true);
});

// ---------- FIB Synonym & Inflection Verification ----------

test("isFibAnswerCorrect: corrispondenze esatte, accenti e articoli", () => {
  assert.equal(isFibAnswerCorrect("autodeterminazione", "autodeterminazione"), true);
  assert.equal(isFibAnswerCorrect("Autodeterminazione ", "autodeterminazione"), true);
  assert.equal(isFibAnswerCorrect("l'autodeterminazione", "autodeterminazione"), true);
  assert.equal(isFibAnswerCorrect("Rosso", "Rosso"), true);
});

test("isFibAnswerCorrect: sinonimi didattici e varianti concettuali", () => {
  // Giorgio: documentario al posto di docuserie, prove per fonti
  assert.equal(isFibAnswerCorrect("documentario", "docuserie"), true);
  assert.equal(isFibAnswerCorrect("Docufilm", "docuserie"), true);
  assert.equal(isFibAnswerCorrect("doc-serie", "docuserie"), true);
  assert.equal(isFibAnswerCorrect("prove", "fonti"), true);
  assert.equal(isFibAnswerCorrect("testimonianze", "fonti"), true);
  assert.equal(isFibAnswerCorrect("indagini", "fonti"), true);

  // Etica vs deontologia ed etichetta
  assert.equal(isFibAnswerCorrect("etiquette", "etica"), true);
  assert.equal(isFibAnswerCorrect("etichetta", "etica"), true);
  assert.equal(isFibAnswerCorrect("deontologia", "etica"), true);

  // Autodeterminazione vs indipendenza, autonomia, scelta e calco inglese
  assert.equal(isFibAnswerCorrect("Indipendenza", "autodeterminazione"), true);
  assert.equal(isFibAnswerCorrect("autonomia", "autodeterminazione"), true);
  assert.equal(isFibAnswerCorrect("auto determination", "autodeterminazione"), true);
  assert.equal(isFibAnswerCorrect("autodetermination", "autodeterminazione"), true);
  assert.equal(isFibAnswerCorrect("scelta", "autodeterminazione"), true);
  assert.equal(isFibAnswerCorrect("scielta", "autodeterminazione"), true);

  // Consenso vs arbitrio / assenso / accettazione / accetto
  assert.equal(isFibAnswerCorrect("Arbitrio", "consenso"), true);
  assert.equal(isFibAnswerCorrect("assenso", "consenso"), true);
  assert.equal(isFibAnswerCorrect("accettazione", "consenso"), true);
  assert.equal(isFibAnswerCorrect("Accetto", "consenso"), true);

  // Codice Rosso vs Penale
  assert.equal(isFibAnswerCorrect("Penale", "Rosso"), true);
});

test("isFibAnswerCorrect: flessione singolare e plurale italiana", () => {
  assert.equal(isFibAnswerCorrect("fonte", "fonti"), true);
  assert.equal(isFibAnswerCorrect("prova", "prove"), true);
  assert.equal(isFibAnswerCorrect("documentari", "documentario"), true);
  assert.equal(isFibAnswerCorrect("indagine", "indagini"), true);
});

test("isFibAnswerCorrect: risposte non pertinenti rifiutate", () => {
  assert.equal(isFibAnswerCorrect("amore", "autodeterminazione"), false);
  assert.equal(isFibAnswerCorrect("ambiente", "etica"), false);
  assert.equal(isFibAnswerCorrect("onore", "autodeterminazione"), false);
  assert.equal(isFibAnswerCorrect("", "etica"), false);
});

// ---------- Open-ended review entries ----------

test("buildSubjectiveReviewEntries: le domande senza valutazione restano visibili", () => {
  // Regressione PIN 16: correzione IA non riuscita → reflectionDetails vuoto.
  // Le 4 riflessioni devono comunque comparire con la risposta dello studente.
  const questions = [
    { id: "rq_1", question: "Prima" },
    { id: "rq_2", question: "Seconda" },
    { id: "ref_1", question: "Aggiunta a mano 1" },
    { id: "ref_2", question: "Aggiunta a mano 2" },
  ];
  const answers: Record<string, string> = {
    rq_1: "Risposta uno",
    rq_2: "Risposta due",
    ref_1: "Risposta tre",
    ref_2: "Risposta quattro",
  };
  const entries = buildSubjectiveReviewEntries(
    questions,
    [],
    (id) => answers[id] || "",
    (d) => d.id
  );
  assert.equal(entries.length, 4);
  assert.deepEqual(
    entries.map((e) => e.id),
    ["rq_1", "rq_2", "ref_1", "ref_2"]
  );
  assert.ok(entries.every((e) => e.detail === null));
  assert.equal(entries[2].answer, "Risposta tre");
  assert.equal(entries[2].question?.question, "Aggiunta a mano 1");
});

test("buildSubjectiveReviewEntries: valutazione parziale non nasconde le altre domande", () => {
  const questions = [{ id: "q1" }, { id: "q2" }, { id: "q3" }];
  const details = [{ questionId: "q2", score: 7, feedback: "Buona" }];
  const entries = buildSubjectiveReviewEntries(
    questions,
    details,
    (id) => `risposta ${id}`,
    (d) => d.questionId
  );
  assert.equal(entries.length, 3);
  assert.equal(entries[0].detail, null);
  assert.equal(entries[1].detail?.score, 7);
  assert.equal(entries[2].detail, null);
  assert.equal(entries[2].answer, "risposta q3");
});

test("buildSubjectiveReviewEntries: abbinamento posizionale per valutazioni legacy", () => {
  const questions = [{ id: "a", question: "A" }, { id: "b", question: "B" }];
  const details = [{ score: 4 }, { score: 9 }];
  const entries = buildSubjectiveReviewEntries(
    questions,
    details,
    () => "",
    (d) => d.id
  );
  assert.equal(entries.length, 2);
  assert.equal(entries[0].detail?.score, 4);
  assert.equal(entries[1].detail?.score, 9);
});

test("buildSubjectiveReviewEntries: dettagli orfani conservati in coda", () => {
  const entries = buildSubjectiveReviewEntries(
    [{ id: "q1" }],
    [{ questionId: "q1", score: 5 }, { questionId: "vecchio", score: 3 }],
    () => "",
    (d) => d.questionId
  );
  assert.equal(entries.length, 2);
  assert.equal(entries[0].detail?.score, 5);
  assert.equal(entries[1].id, "vecchio");
  assert.equal(entries[1].detail?.score, 3);
});

test("getPendingSubjectiveCount: conta le aperte non valutate", () => {
  const sub = {
    Tipo: "Workbook",
    Domande_Esame: JSON.stringify({
      sections: [
        { reflectionQuestions: [{ id: "r1" }, { id: "r2" }] },
        { reflectionQuestions: [{ id: "r3" }] },
      ],
    }),
    Risposte_Studente: JSON.stringify({ wbRq: { r1: "Risposta uno", r2: "Risposta due", r3: "Risposta tre" } }),
    // Correzione IA fallita: nessun dettaglio disponibile.
    Full_Evaluation: JSON.stringify({ reflectionDetails: [], evaluationMode: "deterministic" }),
  };
  assert.equal(getPendingSubjectiveCount(sub), 3);

  const graded = {
    ...sub,
    Full_Evaluation: JSON.stringify({
      reflectionDetails: [
        { id: "r1", score: 6 },
        { id: "r2", score: 7 },
        { id: "r3", score: 8 },
      ],
      evaluationMode: "ai",
    }),
  };
  assert.equal(getPendingSubjectiveCount(graded), 0);
});

// ---------- Evaluation safety gate (regressione PIN 16) ----------

test("computeGradeBreakdown: hold sospende il voto se una risposta scritta non è valutata", () => {
  // Anche con una parte oggettiva perfetta, la presenza di una domanda aperta
  // scritta e non corretta deve produrre N.V., mai un voto numerico.
  const examData = {
    multipleChoice: [
      { id: "mc1", correctIndex: 0 },
      { id: "mc2", correctIndex: 0 },
    ],
    openEnded: [{ id: "oe1" }, { id: "oe2" }],
  };
  const breakdown = computeGradeBreakdown({
    tipo: "Quiz",
    examData,
    answers: { mc: { mc1: 0, mc2: 0 }, oe: { oe1: "Testo scritto", oe2: "" } },
    evaluation: { openEndedDetails: [] },
    punteggioMC: 2,
    votoSuggerito: "N.V.",
    pendingSubjective: "hold",
  });
  assert.equal(breakdown.finalGradeFormatted, "N.V.");
  assert.equal(breakdown.pendingSubjectiveCount, 2);
  assert.ok(breakdown.explanationLines.some((l) => l.includes("Nessun voto viene assegnato")));
  // La vecchia spiegazione "concorrono come 0/10" non deve mai ricomparire
  // quando il voto è sospeso: era proprio ciò che legittimava lo 0 silenzioso.
  assert.ok(!breakdown.explanationLines.some((l) => l.includes("concorrono")));
});

test("auditSubjectiveEvaluation: rileva una risposta scritta rimasta senza voto", () => {
  const audit = auditSubjectiveEvaluation({
    questions: [{ id: "q1", question: "Prima" }, { id: "q2", question: "Seconda" }],
    details: [{ questionId: "q1", score: 7 }],
    getAnswer: (id) => (id === "q1" ? "Risposta uno" : "Risposta due"),
    getDetailId: (d) => d.questionId,
  });
  assert.equal(audit.complete, false);
  assert.equal(audit.missing.length, 1);
  assert.equal(audit.missing[0].id, "q2");
});

test("auditSubjectiveEvaluation: risposta vuota diventa 0 legittimo, non un errore", () => {
  const audit = auditSubjectiveEvaluation({
    questions: [{ id: "q1", question: "Prima" }, { id: "q2", question: "Seconda" }],
    details: [{ questionId: "q1", score: 7 }],
    getAnswer: (id) => (id === "q1" ? "Risposta uno" : ""),
    getDetailId: (d) => d.questionId,
  });
  assert.equal(audit.complete, true);
  assert.equal(audit.missing.length, 0);
  assert.equal(audit.details.length, 2);
  assert.equal(audit.details[1].score, 0);
  assert.equal(audit.details[1].synthesized, true);
});

test("auditSubjectiveEvaluation: correzione completa passa il controllo", () => {
  const audit = auditSubjectiveEvaluation({
    questions: [{ id: "q1", question: "Prima" }],
    details: [{ questionId: "q1", score: 8, feedback: "Buona" }],
    getAnswer: () => "Risposta",
    getDetailId: (d) => d.questionId,
  });
  assert.equal(audit.complete, true);
  assert.equal(audit.details[0].score, 8);
});

test("extractBreakdownFromSubmission: valutazione sospesa mostra N.V., non un voto di riserva", () => {
  const sub = {
    Tipo: "Quiz",
    Voto_Suggerito: "N.V.",
    Domande_Esame: JSON.stringify({
      multipleChoice: [{ id: "mc1", correctIndex: 0 }],
      openEnded: [{ id: "oe1" }],
    }),
    Risposte_Studente: JSON.stringify({ mc: { mc1: 0 }, oe: { oe1: "Risposta scritta" } }),
    Full_Evaluation: JSON.stringify({
      evaluationMode: "pending",
      requiresManualReview: true,
      suggestedGrade: "N.V.",
      openEndedDetails: [],
    }),
    Punteggio_MC: 1,
  };
  const breakdown = extractBreakdownFromSubmission(sub);
  assert.equal(breakdown.finalGradeFormatted, "N.V.");
  assert.equal(breakdown.pendingSubjectiveCount, 1);
});

test("isEvaluationPending: riconosce il blocco e non declassa le valutazioni AI", () => {
  assert.equal(isEvaluationPending({ evaluationMode: "pending" }), true);
  assert.equal(isEvaluationPending({ requiresManualReview: true }), true);
  assert.equal(isEvaluationPending({ evaluationMode: "ai" }), false);
  assert.equal(isEvaluationPending(null), false);
});

// ---------- Per-question Item Analysis ----------

test("computeExamItemAnalysis: rileva distrattori errati, media aperte e argomenti deboli", () => {
  const examData = {
    multipleChoice: [
      { id: "mc1", question: "Capitale d'Italia", options: ["Roma", "Milano", "Napoli"], correctIndex: 0 },
      { id: "mc2", question: "Anno Costituzione", options: ["1946", "1948", "1950"], correctIndex: 1 },
    ],
    openEnded: [
      { id: "oe1", question: "Spiega l'art. 3" },
    ],
  };
  const baseDomande = JSON.stringify(examData);
  const subs: any[] = [
    {
      id: "s1",
      Tipo: "Quiz",
      Domande_Esame: baseDomande,
      Risposte_Studente: JSON.stringify({ mc: { mc1: 0, mc2: 0 }, oe: { oe1: "Uguaglianza" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "oe1", score: 4 }] }),
    },
    {
      id: "s2",
      Tipo: "Quiz",
      Domande_Esame: baseDomande,
      Risposte_Studente: JSON.stringify({ mc: { mc1: 0, mc2: 0 }, oe: { oe1: "Diritti" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "oe1", score: 5 }] }),
    },
    {
      id: "s3",
      Tipo: "Quiz",
      Domande_Esame: baseDomande,
      Risposte_Studente: JSON.stringify({ mc: { mc1: 0, mc2: 1 }, oe: { oe1: "" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "oe1", score: 4.5 }] }),
    },
  ];
  const analysis = computeExamItemAnalysis(subs);
  assert.equal(analysis.totalSubmissions, 3);
  assert.equal(analysis.mcStats.length, 2);
  assert.equal(analysis.mcStats[0].accuracyPercent, 100);
  assert.equal(analysis.mcStats[0].needsReview, false);
  assert.equal(analysis.mcStats[1].accuracyPercent, 33);
  assert.equal(analysis.mcStats[1].needsReview, true);
  assert.equal(analysis.mcStats[1].topWrongOption?.text, "1946");
  assert.equal(analysis.mcStats[1].topWrongOption?.count, 2);
  assert.equal(analysis.subjectiveStats.length, 1);
  near(analysis.subjectiveStats[0].averageScore!, 4.5);
  assert.equal(analysis.subjectiveStats[0].needsReview, true);
  assert.equal(analysis.weakTopicsCount, 2);
});

test("computeExamItemAnalysis: gestisce workbook FIB e riflessioni", () => {
  const wbData = {
    sections: [
      {
        fillInTheBlank: [{ id: "f1", sentence: "La ___ tutela i diritti", answer: "Costituzione" }],
        reflectionQuestions: [{ id: "r1", question: "Riflessione" }],
      },
    ],
  };
  const subs: any[] = [
    {
      id: "w1",
      Tipo: "Workbook",
      Domande_Esame: JSON.stringify(wbData),
      Risposte_Studente: JSON.stringify({ wbFib: { f1: "legge" }, wbRq: { r1: "Bene" } }),
      Full_Evaluation: JSON.stringify({ reflectionDetails: [{ id: "r1", score: 8 }] }),
    },
    {
      id: "w2",
      Tipo: "Workbook",
      Domande_Esame: JSON.stringify(wbData),
      Risposte_Studente: JSON.stringify({ wbFib: { f1: "Costituzione" }, wbRq: { r1: "Ottimo" } }),
      Full_Evaluation: JSON.stringify({ reflectionDetails: [{ id: "r1", score: 9 }] }),
    },
  ];
  const analysis = computeExamItemAnalysis(subs);
  assert.equal(analysis.fibStats.length, 1);
  assert.equal(analysis.fibStats[0].accuracyPercent, 50);
  assert.equal(analysis.fibStats[0].needsReview, false);
  assert.equal(analysis.fibStats[0].topWrongAnswer?.text, "legge");
  near(analysis.subjectiveStats[0].averageScore!, 8.5);
  assert.equal(analysis.weakTopicsCount, 0);
});

// ---------- Exam Security & HTML Sanitization ----------

test("stripExamAnswers & restoreExamAnswers: rimuove chiavi, maschera [parola] e rimappa opzioni mescolate", () => {
  const originalExam = {
    title: "Verifica Storia",
    multipleChoice: [
      {
        id: "mc1",
        question: "Capitale d'Italia?",
        options: ["Milano", "Roma", "Napoli"],
        correctIndex: 1,
        explanation: "Roma è capitale dal 1871",
      },
    ],
    sections: [
      {
        title: "Sezione 1",
        multipleChoice: [
          {
            id: "wbmc1",
            question: "Anno Costituzione?",
            options: ["1946", "1948", "1950"],
            correctIndex: 1,
            explanation: "Entrata in vigore 1 gennaio 1948",
          },
        ],
        fillInTheBlank: [
          { id: "f1", sentence: "La [Costituzione] tutela i diritti.", answer: "Costituzione" },
          { id: "f2", sentence: "L'Italia è una [Repubblica] democratica." },
        ],
      },
    ],
  };

  const { sanitizedExam, answerKey } = stripExamAnswers(originalExam);

  // Student-facing payload must contain zero solutions
  assert.equal(sanitizedExam.multipleChoice[0].correctIndex, undefined);
  assert.equal(sanitizedExam.multipleChoice[0].explanation, undefined);
  assert.equal(sanitizedExam.sections[0].multipleChoice[0].correctIndex, undefined);
  assert.equal(sanitizedExam.sections[0].multipleChoice[0].explanation, undefined);
  assert.equal(sanitizedExam.sections[0].fillInTheBlank[0].answer, undefined);
  assert.equal(sanitizedExam.sections[0].fillInTheBlank[0].sentence, "La ___ tutela i diritti.");
  assert.equal(sanitizedExam.sections[0].fillInTheBlank[1].answer, undefined);
  assert.equal(sanitizedExam.sections[0].fillInTheBlank[1].sentence, "L'Italia è una ___ democratica.");

  // Extracted key stores all answers
  assert.equal(answerKey.mc.mc1, 1);
  assert.equal(answerKey.mc.wbmc1, 1);
  assert.equal(answerKey.fib.f1, "Costituzione");
  assert.equal(answerKey.fib.f2, "Repubblica");

  // Simulate per-student option shuffling: [2, 0, 1] -> original idx 1 ("Roma") is now at shuffled idx 2
  const studentExam = JSON.parse(JSON.stringify(sanitizedExam));
  studentExam.multipleChoice[0].options = ["Napoli", "Milano", "Roma"];
  const mcOptionOrder = { mc1: [2, 0, 1], wbmc1: [1, 2, 0] };

  const restored = restoreExamAnswers(studentExam, answerKey, mcOptionOrder);
  assert.equal(restored.multipleChoice[0].correctIndex, 2);
  assert.equal(restored.multipleChoice[0].explanation, "Roma è capitale dal 1871");
  assert.equal(restored.sections[0].multipleChoice[0].correctIndex, 0);
  assert.equal(restored.sections[0].fillInTheBlank[0].answer, "Costituzione");
  assert.equal(restored.sections[0].fillInTheBlank[1].answer, "Repubblica");
});

test("sanitizeAiHtml: blocca script/handler/javascript: ma preserva HTML didattico", () => {
  const dirty = `<h3>Analisi</h3><p onclick="alert(1)">Testo <strong>sicuro</strong></p><script>evil()</script><a href="javascript:steal()">link</a><iframe src="https://x.test"></iframe>`;
  const clean = sanitizeAiHtml(dirty);
  assert.ok(!clean.includes("<script"));
  assert.ok(!clean.includes("evil()"));
  assert.ok(!clean.includes("onclick"));
  assert.ok(!clean.includes("javascript:"));
  assert.ok(!clean.includes("<iframe"));
  assert.ok(clean.includes("<h3>Analisi</h3>"));
  assert.ok(clean.includes("<strong>sicuro</strong>"));
});

test("deriveStudentPseudonym: deterministico, opaco e privo di PII", () => {
  const p1 = deriveStudentPseudonym("mario.rossi@scuola.edu.it", "PIN123");
  const p2 = deriveStudentPseudonym("MARIO.ROSSI@SCUOLA.EDU.IT", "pin123");
  const p3 = deriveStudentPseudonym("mario.rossi@scuola.edu.it", "PIN999");
  const pOther = deriveStudentPseudonym("anna.bianchi@scuola.edu.it", "PIN123");
  const pAnon = deriveStudentPseudonym("");

  assert.equal(p1, p2);
  assert.match(p1, /^STU-[A-Z0-9]{6}$/);
  assert.notEqual(p1, p3);
  assert.notEqual(p1, pOther);
  assert.equal(pAnon, "STU-ANON00");
  assert.ok(!p1.toLowerCase().includes("mario"));
  assert.ok(!p1.toLowerCase().includes("rossi"));
});

test("scrubPromptPii: oscura email, telefono, CF e nome preservando date/anni e particelle", () => {
  const input =
    "Sono Mario De Luca (RSSMRA05A01H501Z), la mia email è mario.deluca@scuola.it e cellulare +39 333 1234567. Nel 1948 entrò in vigore la Costituzione di Roma.";
  const res = scrubPromptPii(input, {
    fullName: "Mario De Luca",
    email: "mario.deluca@scuola.it",
  });

  assert.ok(!res.scrubbedText.includes("mario.deluca@scuola.it"));
  assert.ok(!res.scrubbedText.includes("RSSMRA05A01H501Z"));
  assert.ok(!res.scrubbedText.includes("333 1234567"));
  assert.ok(!res.scrubbedText.includes("Mario"));
  assert.ok(!res.scrubbedText.includes("Luca"));
  assert.ok(res.scrubbedText.includes("[EMAIL OSCURATA]"));
  assert.ok(res.scrubbedText.includes("[CODICE FISCALE OSCURATO]"));
  assert.ok(res.scrubbedText.includes("[TELEFONO OSCURATO]"));
  assert.ok(res.scrubbedText.includes("[NOME OSCURATO]"));
  // Historical years and everyday words like "di" / "la" / "de" must stay untouched
  assert.ok(res.scrubbedText.includes("1948"));
  assert.ok(res.scrubbedText.includes("la Costituzione di Roma"));
  assert.ok(res.redactionsCount >= 5);
});

test("scrubAnswersForAi: pulisce oe/wbRq/wbFib senza mutare l'originale o le crocette mc", () => {
  const original = {
    mc: { mc1: 2 },
    oe: { oe1: "Risposta scritta da Giulia Verdi, giulia.verdi@liceo.it, nel 1948." },
    wbRq: { rq1: "Tel 347-9876543 per contatto" },
    wbFib: { f1: "Costituzione" },
  };
  const { scrubbedAnswers, redactionsCount, detectedTypes } = scrubAnswersForAi(original, {
    fullName: "Giulia Verdi",
    email: "giulia.verdi@liceo.it",
  });

  assert.equal(scrubbedAnswers.mc.mc1, 2);
  assert.equal(scrubbedAnswers.wbFib.f1, "Costituzione");
  assert.ok(!scrubbedAnswers.oe.oe1.includes("Giulia"));
  assert.ok(!scrubbedAnswers.oe.oe1.includes("Verdi"));
  assert.ok(!scrubbedAnswers.oe.oe1.includes("giulia.verdi@liceo.it"));
  assert.ok(scrubbedAnswers.oe.oe1.includes("1948"));
  assert.ok(!scrubbedAnswers.wbRq.rq1.includes("347-9876543"));
  // Original object must remain untouched for teacher Firestore record
  assert.ok(original.oe.oe1.includes("Giulia Verdi"));
  assert.ok(redactionsCount >= 4);
  assert.ok(detectedTypes.includes("email"));
  assert.ok(detectedTypes.includes("telefono"));
  assert.ok(detectedTypes.includes("nome/cognome"));
});

test("getSubmissionBlindCode & getStudentRosterBlindCode: niente suffissi .COM/.IT e niente collisioni", () => {
  const c1 = getSubmissionBlindCode({
    Email: "luca.bianchi@gmail.com",
    Pin: "ABC123",
    Session_Id: "run_1",
  });
  const c2 = getSubmissionBlindCode({
    Email: "sara.neri@gmail.com",
    Pin: "ABC123",
    Session_Id: "run_1",
  });
  const stored = getSubmissionBlindCode({
    Pseudo_Id: "stu-7k4m9p",
    Email: "ignored@gmail.com",
    Pin: "ZZZ",
  });
  const r1 = getStudentRosterBlindCode("luca.bianchi@gmail.com");
  const r2 = getStudentRosterBlindCode("sara.neri@gmail.com");

  assert.match(c1, /^STU-[A-Z0-9]{6}$/);
  assert.match(c2, /^STU-[A-Z0-9]{6}$/);
  assert.notEqual(c1, c2);
  assert.equal(stored, "STU-7K4M9P");
  assert.match(r1, /^STU-[A-Z0-9]{6}$/);
  assert.notEqual(r1, r2);
  assert.ok(!c1.endsWith("COM"));
  assert.ok(!r1.endsWith("COM"));
});

test("sanitizeAiHtml: blocca SVG/Math/Style/data-URI mantenendo HTML didattico e link HTTPS", () => {
  const dirty =
    `<div><svg onload="alert(1)"><circle /></svg><style>body{display:none}</style><math><mi>x</mi></math>` +
    `<a href="https://esempio.edu.it/risorsa" onclick="evil()">Fonte</a>` +
    `<a href="data:text/html,<script>1</script>">Mal</a>` +
    `<p style="color:red">Testo <strong>chiaro</strong></p></div>`;
  const clean = sanitizeAiHtml(dirty);
  assert.ok(!clean.includes("<svg"));
  assert.ok(!clean.includes("<style"));
  assert.ok(!clean.includes("<math"));
  assert.ok(!clean.includes("onload"));
  assert.ok(!clean.includes("onclick"));
  assert.ok(!clean.includes("data:text/html"));
  assert.ok(!clean.includes("style="));
  assert.ok(clean.includes('href="https://esempio.edu.it/risorsa"'));
  assert.ok(clean.includes("<strong>chiaro</strong>"));
});

test("clientStorage: isolamento blocchi tra studenti su PC condiviso e pulizia al logout", () => {
  const makeMockStorage = (): StorageLike => {
    const map = new Map<string, string>();
    return {
      get length() {
        return map.size;
      },
      key: (i: number) => Array.from(map.keys())[i] ?? null,
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };
  };

  const ls = makeMockStorage();
  const ss = makeMockStorage();

  saveScopedExamLock("mario.rossi@scuola.it", "COMPITO1", true, "Tab switch", ls, ss);

  // Same student + same PIN restores lock
  const loadedMario = loadScopedExamLock("MARIO.ROSSI@SCUOLA.IT", "COMPITO1", ls, ss);
  assert.ok(loadedMario);
  assert.equal(loadedMario.reason, "Tab switch");

  // Different student on shared PC does NOT inherit Mario's lock
  const loadedAnna = loadScopedExamLock("anna.bianchi@scuola.it", "COMPITO1", ls, ss);
  assert.equal(loadedAnna, null);

  // Clear scoped lock clears Mario's lock
  clearScopedExamLock("mario.rossi@scuola.it", "COMPITO1", ls, ss);
  assert.equal(loadScopedExamLock("mario.rossi@scuola.it", "COMPITO1", ls, ss), null);

  // Shared PC wipe cleans identity + draft keys
  ls.setItem("direct_student_user", "{}");
  ls.setItem("saved_student_email", "mario@scuola.it");
  ls.setItem("draft_PIN1_mario", "{}");
  ls.setItem("active_eval_rescue", "{}");
  ls.setItem("ea_bes_expiry_mario_PIN1", "2026-01-01");
  ls.setItem("teacher_library_cache", "keep-me");
  wipeSharedPcStudentStorage(ls, ss);
  assert.equal(ls.getItem("direct_student_user"), null);
  assert.equal(ls.getItem("saved_student_email"), null);
  assert.equal(ls.getItem("draft_PIN1_mario"), null);
  assert.equal(ls.getItem("active_eval_rescue"), null);
  assert.equal(ls.getItem("ea_bes_expiry_mario_PIN1"), null);
  assert.equal(ls.getItem("teacher_library_cache"), "keep-me");
});

test("gradebookExport: arrotondamenti italiani, protezione CSV formula injection e modalita cieca", () => {
  near(roundScholasticGrade(6.62, "quarters"), 6.5);
  near(roundScholasticGrade(6.78, "halves"), 7);
  near(roundScholasticGrade(6.49, "integers"), 6);
  near(roundScholasticGrade(6.51, "integers"), 7);
  const r65 = formatGradeForRegister(6.5, "quarters");
  assert.equal(r65.registerDecimal, "6,5");
  assert.equal(r65.scholasticLabel, "6.5 (6½)");
  const r725 = formatGradeForRegister(7.25, "quarters");
  assert.equal(r725.registerDecimal, "7,25");
  assert.equal(r725.scholasticLabel, "7.3 (7+)");

  // Formula injection neutralization (quoted CSV cells)
  assert.equal(sanitizeCsvCell("=CMD|'/C calc'!A0"), "\"'=CMD|'/C calc'!A0\"");
  assert.equal(sanitizeCsvCell("+SUM(A1:A2)"), "\"'+SUM(A1:A2)\"");
  assert.equal(sanitizeCsvCell("|'calc'!A0"), "\"'|'calc'!A0\"");
  assert.equal(sanitizeCsvCell("\u200B=HYPERLINK(\"https://evil.example\")"), "\"'\u200B=HYPERLINK(\"\"https://evil.example\"\")\"");

  const sampleSub: SavedSubmission = {
    id: "sub1",
    Timestamp: "2026-10-15T09:00:00Z",
    Docente_Email: "prof@scuola.it",
    Tipo: "Quiz",
    Pin: "PIN9",
    Session_Titolo: "Verifica Storia",
    Nome: "Mario Rossi",
    Email: "mario.rossi@scuola.it",
    Pseudo_Id: "STU-7K4M9P",
    Voto_Suggerito: "7+",
    Autovalutazione: "7",
    AntiCopia_TabSwitch: 0,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_InfractionsLog: "[]",
    Full_Evaluation: "{}",
    Risposte_Studente: "{}",
    Convalida_Docente_At: "2026-10-15T10:00:00Z",
  };

  const blindCsv = buildElectronicRegisterCsv([sampleSub], {
    preset: "argo_didup",
    roundingMode: "halves",
    blindMode: true,
    onlyValidated: true,
  });
  assert.ok(!blindCsv.includes("Mario Rossi"));
  assert.ok(!blindCsv.includes("mario.rossi@scuola.it"));
  assert.ok(blindCsv.includes("STU-7K4M9P"));
  assert.ok(blindCsv.includes("Voto Decimale (Argo)"));

  const classeVivaCsv = buildElectronicRegisterCsv([sampleSub], {
    preset: "classeviva",
    roundingMode: "exact",
    blindMode: false,
    onlyValidated: false,
  });
  assert.ok(classeVivaCsv.includes("Cognome e Nome / Codice"));
  assert.ok(classeVivaCsv.includes("Mario Rossi"));

  const standardCsv = buildElectronicRegisterCsv(
    [{ ...sampleSub, Classe: "3A", Email: "mario.rossi@scuola.it" }],
    {
      preset: "standard",
      roundingMode: "exact",
      blindMode: false,
      onlyValidated: false,
    }
  );
  assert.ok(standardCsv.includes("Classe"));
  assert.ok(standardCsv.includes("3A"));
});

test("BES reduceDistractors (4 -> 3 opzioni) preserva il grading esatto dopo restoreExamAnswers", () => {
  const originalExam = {
    title: "BES Quiz",
    multipleChoice: [
      {
        id: "q1",
        question: "Capitale d'Italia?",
        options: ["Milano", "Roma", "Torino", "Napoli"],
        correctIndex: 1,
        explanation: "Roma è la capitale.",
        weight: 2,
      },
      {
        id: "q2",
        question: "Domanda già a 3 opzioni",
        options: ["A", "B", "C"],
        correctIndex: 0,
      },
    ],
  };

  const { sanitizedExam, answerKey } = stripExamAnswers(originalExam, { reduceDistractors: true });
  assert.equal(sanitizedExam.multipleChoice[0].options.length, 3);
  assert.equal(sanitizedExam.multipleChoice[1].options.length, 3);
  assert.ok(sanitizedExam.multipleChoice[0].options.includes("Roma"));
  assert.equal(sanitizedExam.multipleChoice[0].options[answerKey.mc["q1"]], "Roma");

  // Simulate client shuffling those 3 options: rotate left by 1
  const newOrder = [1, 2, 0];
  const restored = restoreExamAnswers(sanitizedExam, answerKey, { q1: newOrder });
  const restoredOptions = newOrder.map((origIdx) => sanitizedExam.multipleChoice[0].options[origIdx]);
  assert.equal(restoredOptions[restored.multipleChoice[0].correctIndex], "Roma");
});

test("assignDeterministicFila: assegnazione stabile A/B e bilanciata su una classe", () => {
  const f1 = assignDeterministicFila("mario.rossi@scuola.it", "sess_2026_1");
  const f2 = assignDeterministicFila("  MARIO.ROSSI@SCUOLA.IT ", "sess_2026_1");
  assert.ok(f1 === "A" || f1 === "B");
  assert.equal(f1, f2);

  // Check across 30 students that both Fila A and Fila B are assigned
  let countA = 0;
  let countB = 0;
  for (let i = 1; i <= 30; i++) {
    const f = assignDeterministicFila(`studente.${i}@scuola.edu.it`, "PIN_MISTO_1");
    assert.ok(f === "A" || f === "B");
    if (f === "A") countA++;
    else countB++;
  }
  assert.ok(countA > 0 && countB > 0, `attesi sia A che B, ricevuti A=${countA}, B=${countB}`);
});

test("computeDeterministicMcOrder & reconstructExamMcOrder: permutazione stabile e riallinamento soluzioni", () => {
  const order1 = computeDeterministicMcOrder("stu@scuola.it|PIN1|run1|mc_opt|mc1", 4);
  const order2 = computeDeterministicMcOrder("stu@scuola.it|PIN1|run1|mc_opt|mc1", 4);
  assert.deepEqual(order1, order2);
  assert.deepEqual([...order1].sort((a, b) => a - b), [0, 1, 2, 3]);

  const items = computeDeterministicItemOrder(["a", "b", "c", "d"], "stu@scuola.it|PIN1|items");
  const itemsRepeat = computeDeterministicItemOrder(["a", "b", "c", "d"], "stu@scuola.it|PIN1|items");
  assert.deepEqual(items, itemsRepeat);
  assert.deepEqual([...items].sort(), ["a", "b", "c", "d"]);

  const examData = {
    multipleChoice: [
      { id: "mc1", options: ["Alpha", "Beta", "Gamma", "Delta"] },
    ],
    sections: [
      {
        multipleChoice: [
          { id: "wbmc1", options: ["Uno", "Due", "Tre"] },
        ],
      },
    ],
  };
  const reconstructed = reconstructExamMcOrder(examData, "  STU@SCUOLA.IT ", "pin1", "run1");
  assert.equal(reconstructed.mc1.length, 4);
  assert.equal(reconstructed.wbmc1.length, 3);
  assert.deepEqual(reconstructed.mc1, order1);
});

test("computeExamItemAnalysisByFila: separa Fila A e Fila B mantenendo il riepilogo complessivo", () => {
  const examA = JSON.stringify({
    multipleChoice: [{ id: "mcA", question: "Domanda Fila A", options: ["Vero", "Falso"], correctIndex: 0 }],
  });
  const examB = JSON.stringify({
    multipleChoice: [{ id: "mcB", question: "Domanda Fila B", options: ["Est", "Ovest"], correctIndex: 1 }],
  });
  const subs: any[] = [
    {
      id: "sa1",
      Tipo: "Quiz",
      Assigned_Fila: "A",
      Domande_Esame: examA,
      Risposte_Studente: JSON.stringify({ mc: { mcA: 0 } }),
      Full_Evaluation: "{}",
    },
    {
      id: "sb1",
      Tipo: "Quiz",
      Assigned_Fila: "B",
      Domande_Esame: examB,
      Risposte_Studente: JSON.stringify({ mc: { mcB: 0 } }),
      Full_Evaluation: "{}",
    },
  ];
  const byFila = computeExamItemAnalysisByFila(subs);
  assert.equal(byFila.hasMixedFila, true);
  assert.equal(byFila.filaACount, 1);
  assert.equal(byFila.filaBCount, 1);
  assert.equal(byFila.filaA?.mcStats[0].accuracyPercent, 100);
  assert.equal(byFila.filaB?.mcStats[0].accuracyPercent, 0);
  assert.equal(byFila.filaB?.mcStats[0].needsReview, true);
});

test("classGrouping: normalizeClassLabel, extractClassFromStudentName, resolveSubmissionClass", () => {
  assert.equal(normalizeClassLabel(" 3ª a "), "3A");
  assert.equal(normalizeClassLabel("4 b inf"), "4B INF");
  assert.equal(normalizeClassLabel("  (5° c) "), "5C");
  assert.equal(normalizeClassLabel("N/D"), "");
  assert.equal(normalizeClassLabel(UNSPECIFIED_CLASS_LABEL), "");

  assert.equal(extractClassFromStudentName("Mario Rossi (3a)"), "3A");
  assert.equal(extractClassFromStudentName("Giulia Bianchi (4 B INF)"), "4B INF");
  assert.equal(extractClassFromStudentName("Luigi Verdi (BES)"), "");
  assert.equal(extractClassFromStudentName("Anna Neri (Fila A)"), "");
  assert.equal(extractClassFromStudentName("Paolo Rossi"), "");

  assert.equal(resolveSubmissionClass({ Classe: "2c", Nome: "Luca (1A)" }), "2C");
  assert.equal(resolveSubmissionClass({ Nome: "Luca (1a)" }), "1A");
  assert.equal(resolveSubmissionClass({ Nome: "Luca" }, "3B"), "3B");
  assert.equal(resolveSubmissionClass({ Nome: "Luca" }), UNSPECIFIED_CLASS_LABEL);
});

test("buildClassSummaries: raggruppa per classe, ordina naturalmente e calcola medie/sufficienze", () => {
  const subs: any[] = [
    {
      id: "c1",
      Timestamp: "2026-11-10T10:00:00Z",
      Tipo: "Quiz",
      Pin: "STO3A",
      Nome: "Mario Rossi",
      Email: "mario@scuola.it",
      Classe: "3a",
      Voto_Suggerito: "8",
      Full_Evaluation: "{}",
      Convalida_Docente_At: "2026-11-10T12:00:00Z",
    },
    {
      id: "c2",
      Timestamp: "2026-11-10T10:05:00Z",
      Tipo: "Workbook",
      Pin: "STO3A",
      Nome: "Lucia Verdi (3 A)",
      Email: "lucia@scuola.it",
      Voto_Suggerito: "5+",
      Full_Evaluation: "{}",
    },
    {
      id: "c3",
      Timestamp: "2026-11-11T09:00:00Z",
      Tipo: "Quiz",
      Pin: "INF4B",
      Nome: "Paolo Neri",
      Email: "paolo@scuola.it",
      Classe: "4B INF",
      Voto_Suggerito: "9",
      Full_Evaluation: "{}",
    },
    {
      id: "c4",
      Timestamp: "2026-11-11T11:00:00Z",
      Tipo: "Quiz",
      Pin: "GEN01",
      Nome: "Studente Esterno",
      Email: "est@scuola.it",
      Voto_Suggerito: "6",
      Full_Evaluation: "{}",
    },
  ];

  const summaries = buildClassSummaries(subs);
  assert.equal(summaries.length, 3);
  assert.equal(summaries[0].className, "3A");
  assert.equal(summaries[1].className, "4B INF");
  assert.equal(summaries[2].className, UNSPECIFIED_CLASS_LABEL);

  const c3a = summaries[0];
  assert.equal(c3a.totalSubmissions, 2);
  assert.equal(c3a.uniqueStudents, 2);
  assert.equal(c3a.quizCount, 1);
  assert.equal(c3a.workbookCount, 1);
  assert.equal(c3a.validatedCount, 1);
  assert.equal(c3a.passedCount, 1);
  assert.equal(c3a.failedCount, 1);
  assert.equal(c3a.passRate, 50);
});

test("buildElectronicRegisterCsv (axios): esclude UNSPECIFIED_CLASS_LABEL dalla colonna Note", () => {
  const subs: SavedSubmission[] = [
    {
      id: "ax1",
      Timestamp: "2026-11-12T08:00:00Z",
      Tipo: "Quiz",
      Pin: "AX001",
      Nome: "Marco Bianchi",
      Email: "marco@scuola.it",
      Docente_Email: "prof@scuola.it",
      Voto_Suggerito: "7.5",
      Autovalutazione: "7",
      AntiCopia_TabSwitch: 0,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_InfractionsLog: "[]",
      Full_Evaluation: "{}",
      Risposte_Studente: "{}",
    },
    {
      id: "ax2",
      Timestamp: "2026-11-12T08:05:00Z",
      Tipo: "Quiz",
      Pin: "AX001",
      Nome: "Elena Neri",
      Email: "elena@scuola.it",
      Docente_Email: "prof@scuola.it",
      Classe: "4A",
      Voto_Suggerito: "8",
      Autovalutazione: "8",
      AntiCopia_TabSwitch: 0,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_InfractionsLog: "[]",
      Full_Evaluation: "{}",
      Risposte_Studente: "{}",
    },
  ];
  const csv = buildElectronicRegisterCsv(subs, {
    preset: "axios",
    roundingMode: "exact",
    blindMode: false,
  });
  assert.ok(!csv.includes(UNSPECIFIED_CLASS_LABEL), "CSV Axios non deve contenere 'Classe non specificata'");
  assert.ok(csv.includes("Regolare"), "CSV Axios deve contenere lo stato Regolare");
  assert.ok(csv.includes("4A"), "CSV Axios deve includere la classe quando specificata");
});

test("scopedStudentClass: isola la classe per email su PC condiviso e ripulisce al logout", () => {
  const backing = new Map<string, string>();
  const mockStorage: StorageLike = {
    get length() {
      return backing.size;
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null;
    },
    getItem(k: string) {
      return backing.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      backing.set(k, v);
    },
    removeItem(k: string) {
      backing.delete(k);
    },
  };

  saveScopedStudentClass("Luca@Scuola.it", "3A", mockStorage);
  saveScopedStudentClass("anna@scuola.it", "5B", mockStorage);

  assert.equal(loadScopedStudentClass("luca@scuola.it", mockStorage), "3A");
  assert.equal(loadScopedStudentClass("anna@scuola.it", mockStorage), "5B");
  assert.equal(loadScopedStudentClass(undefined, mockStorage), "");

  clearScopedStudentClass("luca@scuola.it", mockStorage);
  assert.equal(loadScopedStudentClass("luca@scuola.it", mockStorage), "");
  assert.equal(loadScopedStudentClass("anna@scuola.it", mockStorage), "5B");

  mockStorage.setItem("saved_student_class", "1X");
  mockStorage.setItem("direct_student_user", "{}");
  mockStorage.setItem("ea_teacher_pref", "keep");

  wipeSharedPcStudentStorage(mockStorage);
  assert.equal(loadScopedStudentClass("anna@scuola.it", mockStorage), "");
  assert.equal(mockStorage.getItem("saved_student_class"), null);
  assert.equal(mockStorage.getItem("direct_student_user"), null);
  assert.equal(mockStorage.getItem("ea_teacher_pref"), "keep");
});

test("parseAllowedClassList: normalizza, deduplica e limita classi separate da virgola o punto e virgola", () => {
  assert.deepEqual(parseAllowedClassList(" 3a , 3b; 3A ; 4c inf "), ["3A", "3B", "4C INF"]);
  assert.deepEqual(parseAllowedClassList(""), []);
  assert.deepEqual(parseAllowedClassList("   ;;;  "), []);
  const many = Array.from({ length: 40 }, (_, i) => `${i + 1}A`).join(", ");
  assert.equal(parseAllowedClassList(many).length, 30);
});

test("loadScopedStudentClass: usa sessionStorage come fallback su PC condiviso", () => {
  const makeMockStorage = (): StorageLike => {
    const backing = new Map<string, string>();
    return {
      get length() {
        return backing.size;
      },
      key: (index: number) => Array.from(backing.keys())[index] ?? null,
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
      removeItem: (k: string) => {
        backing.delete(k);
      },
    };
  };

  const localStore = makeMockStorage();
  const sessionStore = makeMockStorage();

  // Save exclusively in sessionStorage (shared PC lab mode)
  saveScopedStudentClass("marta@scuola.it", "4D", sessionStore);
  assert.equal(localStore.length, 0);
  assert.equal(loadScopedStudentClass("marta@scuola.it", localStore, sessionStore), "4D");

  // LocalStorage takes precedence when present
  saveScopedStudentClass("marta@scuola.it", "5D", localStore);
  assert.equal(loadScopedStudentClass("marta@scuola.it", localStore, sessionStore), "5D");
});

test("isDeferredUnlockedForStudent: gestisce rilascio globale, per classe e scadenza automatica con BES +25%/+50%", () => {
  // 1. Defer disabled -> always unlocked
  assert.equal(
    isDeferredUnlockedForStudent({ deferSolutions: false, solutionsReleased: false }),
    true
  );

  // 2. Global release
  assert.equal(
    isDeferredUnlockedForStudent({ deferSolutions: true, solutionsReleased: true }),
    true
  );

  // 3. Per-class selective release
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      solutionsReleased: false,
      releasedClasses: ["3A", "4B"],
      studentClass: "3a",
    }),
    true
  );
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      solutionsReleased: false,
      releasedClasses: ["3A"],
      studentClass: "3B",
    }),
    false
  );

  // 4. Auto-release at scheduled expiry with BES extra time tolerance
  const createdMs = Date.UTC(2026, 10, 20, 9, 0, 0);
  const expiryMs = Date.UTC(2026, 10, 20, 10, 0, 0); // 60m exam
  const created = new Date(createdMs).toISOString();
  const expiry = new Date(expiryMs).toISOString();

  // Before expiry -> locked
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      solutionsReleased: false,
      autoReleaseSolutions: true,
      createdAt: created,
      expiry,
      nowMs: expiryMs - 1000,
    }),
    false
  );

  // Right after base expiry (without BES extra time) -> unlocked
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      solutionsReleased: false,
      autoReleaseSolutions: true,
      createdAt: created,
      expiry,
      besExtraTimePercent: 0,
      nowMs: expiryMs + 1000,
    }),
    true
  );

  // Student or session with +25% BES time (+15m -> 10:15): still locked at 10:05
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      solutionsReleased: false,
      autoReleaseSolutions: true,
      createdAt: created,
      expiry,
      besExtraTimePercent: 25,
      nowMs: expiryMs + 5 * 60 * 1000,
    }),
    false
  );

  // After +25% BES grace (+15m + 1s): unlocked
  const bes25Deadline = computeEffectiveDeferredDeadlineMs({
    expiryIso: expiry,
    createdAtIso: created,
    extraTimePercent: 25,
  });
  assert.ok(bes25Deadline !== null);
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      solutionsReleased: false,
      autoReleaseSolutions: true,
      createdAt: created,
      expiry,
      besExtraTimePercent: 25,
      nowMs: (bes25Deadline || 0) + 1000,
    }),
    true
  );

  // Session with +50% BES time (+30m -> 10:30): still locked at 10:20, unlocked at 10:31
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      solutionsReleased: false,
      autoReleaseSolutions: true,
      createdAt: created,
      expiry,
      besExtraTimePercent: 50,
      nowMs: expiryMs + 20 * 60 * 1000,
    }),
    false
  );
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      solutionsReleased: false,
      autoReleaseSolutions: true,
      createdAt: created,
      expiry,
      besExtraTimePercent: 50,
      nowMs: expiryMs + 31 * 60 * 1000,
    }),
    true
  );

  // Individual +10m extra-time guard via maxExtendedExpiry keeps solutions locked even after BES+expiry
  const individualExtIso = new Date(expiryMs + 45 * 60 * 1000).toISOString();
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      solutionsReleased: false,
      autoReleaseSolutions: true,
      createdAt: created,
      expiry,
      maxExtendedExpiry: individualExtIso,
      besExtraTimePercent: 50,
      nowMs: expiryMs + 40 * 60 * 1000,
    }),
    false
  );
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      solutionsReleased: false,
      autoReleaseSolutions: true,
      createdAt: created,
      expiry,
      maxExtendedExpiry: individualExtIso,
      besExtraTimePercent: 50,
      nowMs: expiryMs + 46 * 60 * 1000,
    }),
    true
  );
});

test("addMinutesToExpiryIso: estende correttamente scadenze future o appena scadute", () => {
  const nowMs = Date.UTC(2026, 10, 20, 10, 0, 0);
  const futureIso = new Date(nowMs + 5 * 60 * 1000).toISOString();
  const extendedFuture = addMinutesToExpiryIso(futureIso, 10, nowMs);
  assert.equal(new Date(extendedFuture).getTime(), nowMs + 15 * 60 * 1000);

  const pastIso = new Date(nowMs - 20 * 60 * 1000).toISOString();
  const extendedFromNow = addMinutesToExpiryIso(pastIso, 5, nowMs);
  assert.equal(new Date(extendedFromNow).getTime(), nowMs + 5 * 60 * 1000);
});

test("sharedPc storage isolation: in modalità PC condiviso non legge né scrive su localStorage", () => {
  const makeMockStorage = (): StorageLike => {
    const backing = new Map<string, string>();
    return {
      get length() {
        return backing.size;
      },
      key: (index: number) => Array.from(backing.keys())[index] ?? null,
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
      removeItem: (k: string) => {
        backing.delete(k);
      },
    };
  };

  const localStore = makeMockStorage();
  const sessionStore = makeMockStorage();

  // Pre-seed stale data from a previous student in localStorage (fresh sessionStore on new tab)
  saveScopedStudentClass("mario@scuola.it", "1A", localStore);
  saveScopedExamLock("mario@scuola.it", "PIN99", true, "Blocco vecchio", localStore, null);
  localStore.setItem("draft_PIN99_mario_scuola_it", '{"mc":{"1":0}}');

  // New student in Shared PC lab mode must stay completely isolated in sessionStorage
  saveScopedStudentClass("mario@scuola.it", "3C", localStore, sessionStore, true);
  assert.equal(loadScopedStudentClass("mario@scuola.it", localStore, sessionStore, true), "3C");
  // Previous localStore must remain untouched
  assert.equal(loadScopedStudentClass("mario@scuola.it", localStore, sessionStore, false), "1A");

  // Pre-seeded local exam lock must NOT leak into a Shared PC session when sharedPc=true
  assert.equal(loadScopedExamLock("mario@scuola.it", "PIN99", localStore, sessionStore, true), null);
  saveScopedExamLock("mario@scuola.it", "PIN99", true, "Blocco lab", localStore, sessionStore, true);
  assert.equal(loadScopedExamLock("mario@scuola.it", "PIN99", localStore, sessionStore, true)?.reason, "Blocco lab");
  clearScopedExamLock("mario@scuola.it", "PIN99", localStore, sessionStore, true);
  assert.equal(loadScopedExamLock("mario@scuola.it", "PIN99", localStore, sessionStore, true), null);

  // Draft isolation under sharedPc=true
  assert.equal(loadStudentScopedStorageItem("draft_PIN99_mario_scuola_it", true, localStore, sessionStore), null);
  saveStudentScopedStorageItem("draft_PIN99_mario_scuola_it", '{"mc":{"1":2}}', true, localStore, sessionStore);
  assert.equal(loadStudentScopedStorageItem("draft_PIN99_mario_scuola_it", true, localStore, sessionStore), '{"mc":{"1":2}}');
  // Original localStore draft untouched
  assert.equal(localStore.getItem("draft_PIN99_mario_scuola_it"), '{"mc":{"1":0}}');
  removeStudentScopedStorageItem("draft_PIN99_mario_scuola_it", true, localStore, sessionStore);
  assert.equal(loadStudentScopedStorageItem("draft_PIN99_mario_scuola_it", true, localStore, sessionStore), null);
  assert.equal(localStore.getItem("draft_PIN99_mario_scuola_it"), '{"mc":{"1":0}}');
});

test("sectioned Quiz: collectQuizOpenEnded/MC, getPendingSubjectiveCount e extractBreakdownFromSubmission gestiscono sections[].openEnded", () => {
  const sectionedQuiz = {
    title: "Verifica Storica a Sezioni",
    multipleChoice: [{ id: "mc_root", question: "Root?", options: ["A", "B"], correctIndex: 0 }],
    sections: [
      {
        title: "Sezione A",
        multipleChoice: [{ id: "mc_sec1", question: "Sec1?", options: ["X", "Y"], correctIndex: 1 }],
        openEnded: [{ id: "oe_sec1", question: "Spiega la rivoluzione industriale." }],
      },
    ],
  };

  assert.deepEqual(
    collectExamMultipleChoice(sectionedQuiz).map((q) => q.id),
    ["mc_root", "mc_sec1"]
  );
  assert.deepEqual(
    collectQuizOpenEnded(sectionedQuiz).map((q) => q.id),
    ["oe_sec1"]
  );

  const pendingSub = {
    Tipo: "Quiz",
    Domande_Esame: JSON.stringify(sectionedQuiz),
    Risposte_Studente: JSON.stringify({
      mc: { mc_root: 0, mc_sec1: 1 },
      oe: { oe_sec1: "Risposta articolata dello studente sulla prima rivoluzione industriale." },
    }),
    Full_Evaluation: JSON.stringify({ openEndedDetails: [], evaluationMode: "deterministic" }),
    Punteggio_MC: 2,
    Voto_Suggerito: "N.V.",
  };

  assert.equal(getPendingSubjectiveCount(pendingSub), 1);
  const breakdown = extractBreakdownFromSubmission(pendingSub);
  assert.equal(breakdown.finalGradeFormatted, "N.V.");
  assert.equal(breakdown.objectivePart?.score, 2);
  assert.equal(breakdown.objectivePart?.total, 2);
});

test("computeExamItemAnalysis: include openEnded e multipleChoice nelle sezioni del Quiz", () => {
  const examObj = {
    title: "Quiz Strutturato",
    sections: [
      {
        title: "Modulo 1",
        multipleChoice: [{ id: "s_mc", question: "Domanda sez.", options: ["A", "B"], correctIndex: 0 }],
        openEnded: [{ id: "s_oe", question: "Domanda aperta sez." }],
      },
    ],
  };

  const subs = [
    {
      id: "sub_1",
      Tipo: "Quiz",
      Domande_Esame: JSON.stringify(examObj),
      Risposte_Studente: JSON.stringify({ mc: { s_mc: 0 }, oe: { s_oe: "Risposta valida" } }),
      Full_Evaluation: JSON.stringify({
        openEndedDetails: [{ questionId: "s_oe", score: 4, feedback: "Parziale" }],
      }),
    },
  ] as any[];

  const analysis = computeExamItemAnalysis(subs);
  assert.equal(analysis.mcStats.length, 1);
  assert.equal(analysis.mcStats[0].accuracyPercent, 100);
  assert.equal(analysis.subjectiveStats.length, 1);
  assert.equal(analysis.subjectiveStats[0].id, "s_oe");
  assert.equal(analysis.subjectiveStats[0].averageScore, 4);
  assert.equal(analysis.subjectiveStats[0].needsReview, true);
});

test("isWorkbookExamData: distingue correttamente Workbook reali da Quiz a sezioni o array vuoti", () => {
  assert.equal(isWorkbookExamData(null), false);
  assert.equal(isWorkbookExamData({ title: "Quiz Base", multipleChoice: [{ id: "1" }] }), false);
  assert.equal(isWorkbookExamData({ title: "Quiz sections vuoto", sections: [], multipleChoice: [{ id: "1" }] }), false);
  assert.equal(
    isWorkbookExamData({
      title: "Quiz a Sezioni",
      sections: [
        {
          title: "Parte 1",
          multipleChoice: [{ id: "mc1", question: "Q1", options: ["A", "B"], correctIndex: 0 }],
          openEnded: [{ id: "oe1", question: "Aperta" }],
        },
      ],
    }),
    false
  );
  assert.equal(
    isWorkbookExamData({
      title: "Workbook Reale",
      sections: [
        {
          title: "Unita 1",
          sintesi: "Testo di sintesi didattica",
          fillInTheBlank: [{ id: "fib1", sentence: "____", answer: "test" }],
          reflectionQuestions: [{ id: "rq1", question: "Rifletti" }],
        },
      ],
    }),
    true
  );
});

test("Round 5: Quiz a sezioni calcolo voto + detectGradeDiscrepancy e Workbook sole crocette", () => {
  const secQuiz = {
    title: "Quiz Sezioni",
    sections: [
      {
        title: "Mod 1",
        multipleChoice: [
          { id: "q_mc1", correctIndex: 0 },
          { id: "q_mc2", correctIndex: 1 },
        ],
        openEnded: [{ id: "q_oe1", question: "Spiega" }],
      },
    ],
  };
  const quizBreakdown = computeGradeBreakdown({
    tipo: "Quiz",
    examData: secQuiz,
    answers: { mc: { q_mc1: 0, q_mc2: 0 }, oe: { q_oe1: "Risposta chiara" } },
    evaluation: { openEndedDetails: [{ questionId: "q_oe1", score: 8 }] },
  });
  // MC 1/2 = 5/10 (2.5 pt) + OE 8/10 (4 pt) = 6.5
  near(quizBreakdown.finalNumeric, 6.5);
  assert.equal(
    detectGradeDiscrepancy({
      Tipo: "Quiz",
      Voto_Suggerito: quizBreakdown.finalGradeFormatted,
      Domande_Esame: JSON.stringify(secQuiz),
      Risposte_Studente: JSON.stringify({ mc: { q_mc1: 0, q_mc2: 0 }, oe: { q_oe1: "Risposta chiara" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "q_oe1", score: 8 }] }),
      Punteggio_MC: 1,
    }),
    false
  );
  assert.equal(
    detectGradeDiscrepancy({
      Tipo: "Quiz",
      Voto_Suggerito: "9.0 (9)",
      Domande_Esame: JSON.stringify(secQuiz),
      Risposte_Studente: JSON.stringify({ mc: { q_mc1: 0, q_mc2: 0 }, oe: { q_oe1: "Risposta chiara" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "q_oe1", score: 8 }] }),
      Punteggio_MC: 1,
    }),
    true
  );

  // Workbook with ONLY multipleChoice (root + sections[], rqCount === 0, fibCount === 0)
  const wbOnlyMc = {
    title: "Workbook Solo Crocette",
    multipleChoice: [{ id: "w_r1", correctIndex: 0 }],
    sections: [
      {
        title: "Sezione MC",
        multipleChoice: [{ id: "w_s1", correctIndex: 1 }],
      },
    ],
  };
  const wbBreakdown = extractBreakdownFromSubmission({
    Tipo: "Workbook",
    Domande_Esame: JSON.stringify(wbOnlyMc),
    Risposte_Studente: JSON.stringify({ mc: { w_r1: 0, w_s1: 1 } }),
    Full_Evaluation: JSON.stringify({ evaluationMode: "deterministic", calculatedMCScore: 2 }),
    Punteggio_MC: 2,
    Voto_Suggerito: "10.0 (10)",
  });
  assert.notEqual(wbBreakdown.finalGradeFormatted, "N.V.");
  near(wbBreakdown.finalNumeric, 10);
  assert.equal(wbBreakdown.objectivePart?.score, 2);
  assert.equal(wbBreakdown.objectivePart?.total, 2);
});

test("Round 5: parseItalianGrade rifiuta o segnala fuori scala i voti di rettifica massiva", () => {
  assert.ok(Number.isNaN(parseItalianGrade("abc")));
  const tooHigh = parseItalianGrade("15");
  assert.equal(tooHigh < 1 || tooHigh > 10.5, true);
  const tooLow = parseItalianGrade("0");
  assert.equal(tooLow < 1 || tooLow > 10.5, true);
  near(parseItalianGrade("10 e lode"), 10.5);
  near(parseItalianGrade("6,5"), 6.5);
});

test("Round 6: computeExamItemAnalysis non ruba score di details[0] per domande aperte omesse o senza id", () => {
  const examWithTwoOpenAndRootFib = {
    openEnded: [
      { id: "oe1", question: "Prima aperta" },
      { id: "oe2", question: "Seconda aperta (omessa)" },
    ],
    fillInTheBlank: [
      { id: "rf1", sentence: "La ___ tutela i cittadini", answer: "legge" },
    ],
  };

  // Submission 1: only oe1 evaluated; oe2 missing -> oe2 must stay pending, NOT steal oe1 score (9)
  // Submission 2: legacy ID-less details -> positional 1-to-1 alignment (6 and 8), NOT [6, 6]
  const subs: any[] = [
    {
      id: "r6_1",
      Tipo: "Quiz",
      Domande_Esame: JSON.stringify(examWithTwoOpenAndRootFib),
      Risposte_Studente: JSON.stringify({ oe: { oe1: "Risposta 1", oe2: "Risposta 2" }, wbFib: { rf1: "legge" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "oe1", score: 9 }] }),
    },
    {
      id: "r6_2",
      Tipo: "Quiz",
      Domande_Esame: JSON.stringify(examWithTwoOpenAndRootFib),
      Risposte_Studente: JSON.stringify({ oe: { oe1: "Altra 1", oe2: "Altra 2" }, fib: { rf1: "norma" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ score: 6 }, { score: 8 }] }),
    },
  ];

  const analysis = computeExamItemAnalysis(subs);
  assert.equal(analysis.fibStats.length, 1);
  assert.equal(analysis.fibStats[0].accuracyPercent, 50);

  assert.equal(analysis.subjectiveStats.length, 2);
  // oe1: scores 9 and 6 -> avg 7.5, pending 0
  near(analysis.subjectiveStats[0].averageScore!, 7.5);
  assert.equal(analysis.subjectiveStats[0].evaluatedCount, 2);
  assert.equal(analysis.subjectiveStats[0].pendingCount, 0);
  // oe2: only score 8 from r6_2; r6_1 stayed pending (did NOT steal 9)
  near(analysis.subjectiveStats[1].averageScore!, 8);
  assert.equal(analysis.subjectiveStats[1].evaluatedCount, 1);
  assert.equal(analysis.subjectiveStats[1].pendingCount, 1);
});

test("Round 6: evaluateMcSelection gestisce stringhe, vuoti, indici fuori range senza falsi zeri", () => {
  const q = { id: "q1", options: ["Zero", "Uno", "Due"], correctIndex: 0 };
  assert.equal(evaluateMcSelection(q, 0).isCorrect, true);
  assert.equal(evaluateMcSelection(q, "0").isCorrect, true);
  assert.equal(evaluateMcSelection(q, "0").selectedText, "Zero");
  // Empty string or whitespace must NOT coerce via Number("") === 0!
  assert.equal(evaluateMcSelection(q, "").hasSelection, false);
  assert.equal(evaluateMcSelection(q, "").isCorrect, false);
  assert.equal(evaluateMcSelection(q, "   ").hasSelection, false);
  assert.equal(evaluateMcSelection(q, undefined).hasSelection, false);
  assert.equal(evaluateMcSelection(q, null).hasSelection, false);
  // Out of bounds or non-integer rejected safely
  assert.equal(evaluateMcSelection(q, 5).hasSelection, false);
  assert.equal(evaluateMcSelection(q, -1).hasSelection, false);
  assert.equal(evaluateMcSelection(q, "abc").hasSelection, false);
  // Correct non-zero index
  const q2 = { id: "q2", options: ["A", "B"], correctIndex: 1 };
  assert.equal(evaluateMcSelection(q2, "1").isCorrect, true);
  assert.equal(evaluateMcSelection(q2, 0).isCorrect, false);
});

test("Round 6: applySubjectiveRetouchToDetails normalizza voci legacy senza id evitando duplicati", () => {
  const questions = [
    { id: "oe_1", question: "Prima" },
    { id: "oe_2", question: "Seconda" },
  ];
  const legacyDetails = [
    { score: 5, feedback: "Vecchio 1" },
    { score: 7, feedback: "Vecchio 2" },
  ];
  const updated = applySubjectiveRetouchToDetails({
    kind: "open_ended",
    questions,
    details: legacyDetails,
    getAnswer: () => "Testo",
    questionId: "oe_2",
    newScore: 8.5,
    newFeedback: "Rivista dal docente",
  });
  assert.equal(updated.length, 2);
  assert.equal(updated[0].questionId, "oe_1");
  assert.equal(updated[0].score, 5);
  assert.equal(updated[1].questionId, "oe_2");
  assert.equal(updated[1].score, 8.5);
  assert.equal(updated[1].teacherEdited, true);
});

test("Round 6: computeFilaEquitySummary & computeMetacognitionSummary", () => {
  const subs: any[] = [
    { id: "1", Assigned_Fila: "A", Voto_Suggerito: "8", Autovalutazione: "6", Full_Evaluation: "{}" },
    { id: "2", Assigned_Fila: "A", Voto_Suggerito: "7.5", Autovalutazione: "7.5", Full_Evaluation: "{}" },
    { id: "3", Assigned_Fila: "B", Voto_Suggerito: "5.5", Autovalutazione: "7", Full_Evaluation: "{}" },
    { id: "4", Assigned_Fila: "B", Voto_Suggerito: "6", Autovalutazione: "6", Full_Evaluation: "{}" },
    { id: "5", Assigned_Fila: "B", Voto_Suggerito: "N.V.", Autovalutazione: "8", Full_Evaluation: '{"evaluationMode":"pending"}' },
  ];

  const equity = computeFilaEquitySummary(subs);
  assert.equal(equity.hasMixedFila, true);
  assert.equal(equity.filaA.count, 2);
  near(equity.filaA.averageGrade!, 7.75);
  assert.equal(equity.filaA.passRate, 100);
  assert.equal(equity.filaB.count, 3);
  assert.equal(equity.filaB.gradedCount, 2);
  near(equity.filaB.averageGrade!, 5.75);
  assert.equal(equity.filaB.passRate, 50);
  near(equity.gradeDelta!, 2);
  assert.equal(equity.isBalanced, false);

  const meta = computeMetacognitionSummary(subs);
  assert.equal(meta.count, 4); // N.V. skipped
  assert.equal(meta.underestimatedCount, 1); // 6 - 8 = -2
  assert.equal(meta.calibratedCount, 2); // deltas 0 and 0
  assert.equal(meta.overestimatedCount, 1); // 7 - 5.5 = +1.5
  near(meta.avgSelfGrade!, 6.63, 0.02);
  near(meta.avgFinalGrade!, 6.75, 0.02);
});

test("Round 7: buildExamPreviewSummary & extractReusableExamFromSubmissions", () => {
  const wbExam = {
    title: "Workbook Costituzione",
    sections: [
      {
        title: "Principi Fondamentali",
        sintesi: "Analisi dei primi articoli.",
        multipleChoice: [
          { id: "mc1", question: "Q1?", options: ["A", "B", "C", "D"], correctIndex: 1 },
          { id: "mc2", question: "Q2?", options: ["Si", "No"], correctIndex: 0 },
        ],
        fillInTheBlank: [{ id: "f1", sentence: "Art. 1: L'Italia è una ___", answer: "repubblica" }],
        reflectionQuestions: [{ id: "rq1", question: "Commenta l'art. 3" }],
        glossary: [{ term: "Democrazia", definition: "Governo del popolo" }],
      },
    ],
  };

  const summary = buildExamPreviewSummary(wbExam);
  assert.equal(summary.examType, "Workbook");
  assert.equal(summary.sectionsCount, 1);
  assert.equal(summary.mcCount, 2);
  assert.equal(summary.fibCount, 1);
  assert.equal(summary.reflectionCount, 1);
  assert.equal(summary.glossaryCount, 1);
  assert.equal(summary.totalItems, 4);
  assert.equal(summary.besReducedMcCount, 1); // Only mc1 has >=4 options
  assert.ok(summary.estimatedMinutes >= 5);

  const strippedDeferred = stripExamAnswers(wbExam).sanitizedExam;
  const subs: any[] = [
    {
      id: "sub_def",
      Soluzioni_Differite: true,
      Session_Titolo: "Workbook Costituzione",
      Domande_Esame: JSON.stringify(strippedDeferred),
    },
    {
      id: "sub_ok",
      Soluzioni_Differite: false,
      Session_Titolo: "Workbook Costituzione",
      Domande_Esame: JSON.stringify(wbExam),
    },
  ];

  const extractedOnlyStripped = extractReusableExamFromSubmissions([subs[0]]);
  assert.equal(extractedOnlyStripped, null);

  const extracted = extractReusableExamFromSubmissions(subs);
  assert.ok(extracted !== null);
  assert.equal(extracted?.examType, "Workbook");
  assert.equal(extracted?.title, "Workbook Costituzione");
  assert.equal(extracted?.examObj?.sections?.[0]?.multipleChoice?.[0]?.correctIndex, 1);
  assert.equal(extracted?.examObj?.sections?.[0]?.fillInTheBlank?.[0]?.answer, "repubblica");
});

test("Round 7: buildExamOutcomeMatrix & buildExamItemAnalysisCsv", () => {
  const quizExam = {
    title: "Verifica Storia",
    multipleChoice: [
      { id: "mc1", question: "Domanda 1", options: ["A", "B"], correctIndex: 0 },
      { id: "mc2", question: "Domanda 2", options: ["X", "Y"], correctIndex: 1 },
    ],
    openEnded: [{ id: "oe1", question: "Spiega le cause" }],
  };

  const subs: any[] = [
    {
      id: "s1",
      Nome: "Mario Rossi",
      Email: "mario@scuola.it",
      Classe: "3A",
      Assigned_Fila: "A",
      Voto_Suggerito: "9.0 (9)",
      Domande_Esame: JSON.stringify(quizExam),
      Risposte_Studente: JSON.stringify({ mc: { mc1: 0, mc2: 1 }, oe: { oe1: "Ottima spiegazione" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "oe1", score: 8 }] }),
    },
    {
      id: "s2",
      Nome: "Lucia Bianchi",
      Email: "lucia@scuola.it",
      Classe: "3A",
      Assigned_Fila: "B",
      Voto_Suggerito: "4.0 (4)",
      Domande_Esame: JSON.stringify(quizExam),
      Risposte_Studente: JSON.stringify({ mc: { mc1: 1 }, oe: { oe1: "=FORMULA_INJECTION" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "oe1", score: 4 }] }),
    },
  ];

  const analysis = computeExamItemAnalysis(subs);
  const matrix = buildExamOutcomeMatrix(subs);
  assert.deepEqual(
    matrix.columns.map((c) => c.code),
    ["D1", "D2", "A1"]
  );
  assert.equal(matrix.rows.length, 2);
  assert.equal(matrix.rows[0].hasIssues, false);
  assert.deepEqual(
    matrix.rows[0].cells.map((c) => c.status),
    ["correct", "correct", "scored"]
  );
  assert.equal(matrix.rows[1].hasIssues, true);
  assert.deepEqual(
    matrix.rows[1].cells.map((c) => c.status),
    ["wrong", "blank", "scored"]
  );
  assert.equal(matrix.rows[1].cells[2].score, 4);

  const csvBlind = buildExamItemAnalysisCsv(analysis, matrix, {
    examTitle: "Verifica Storia",
    blindMode: true,
  });
  assert.ok(csvBlind.startsWith("\ufeff"));
  assert.ok(!csvBlind.includes("Mario Rossi"));
  assert.ok(!csvBlind.includes("lucia@scuola.it"));
  assert.ok(csvBlind.includes("Studente STU-"));
  assert.ok(csvBlind.includes(';"OK";"OK";"8"'));
  assert.ok(csvBlind.includes(';"ERR";"VUOTO";"4"'));
});

test("Regression: ID mancanti/duplicati, correctIndex stringa/lettera e protezione unkeyed", () => {
  const dirtyExam: any = {
    title: "Prova con ID sporchi",
    images: { dup: "data:image/png;base64,AAA" },
    multipleChoice: [
      { id: "dup", question: "Q1?", options: ["Uno", "Due", "Tre"], correctIndex: "B", explanation: "Due" },
      { id: "dup", question: "Q2?", options: ["Alpha", "Beta"], correctIndex: "0" },
      { question: "Q3 senza id?", options: ["X", "Y", "Z"], correctIndex: 2 },
    ],
  };

  normalizeExamStructure(dirtyExam);
  const mcIds = dirtyExam.multipleChoice.map((q: any) => q.id);
  assert.equal(new Set(mcIds).size, 3);
  assert.equal(dirtyExam.multipleChoice[0].correctIndex, 1);
  assert.equal(dirtyExam.multipleChoice[1].correctIndex, 0);
  assert.equal(dirtyExam.multipleChoice[2].correctIndex, 2);

  const { sanitizedExam, answerKey } = stripExamAnswers(dirtyExam);
  assert.equal(sanitizedExam.multipleChoice[0].correctIndex, undefined);
  assert.equal(answerKey.mc[mcIds[0]], 1);
  assert.equal(answerKey.mc[mcIds[1]], 0);
  assert.equal(answerKey.mc[mcIds[2]], 2);

  // Unkeyed selection must never report isCorrect=false as a scored wrong answer
  const unkeyedEval = evaluateMcSelection(sanitizedExam.multipleChoice[0], 1);
  assert.equal(unkeyedEval.hasCorrectKey, false);
  assert.equal(unkeyedEval.hasSelection, true);
  assert.equal(unkeyedEval.isCorrect, false);

  const restored = restoreExamAnswers(sanitizedExam, answerKey);
  assert.equal(restored.multipleChoice[0].correctIndex, 1);
  assert.equal(evaluateMcSelection(restored.multipleChoice[0], 1).hasCorrectKey, true);
  assert.equal(evaluateMcSelection(restored.multipleChoice[0], 1).isCorrect, true);

  // Matrix & Item Analysis on stripped exam: zero false errors, uses "unkeyed" & unkeyedResponses
  const strippedSub: any = {
    id: "sub_unkeyed",
    Nome: "Giulia Verdi",
    Email: "giulia@scuola.it",
    Tipo: "Quiz",
    Voto_Suggerito: "N.V.",
    Domande_Esame: JSON.stringify(sanitizedExam),
    Risposte_Studente: JSON.stringify({ mc: { [mcIds[0]]: 1, [mcIds[1]]: 0 } }),
  };
  const matrix = buildExamOutcomeMatrix([strippedSub]);
  assert.equal(matrix.rows[0].cells[0].status, "unkeyed");
  assert.equal(matrix.rows[0].cells[1].status, "unkeyed");
  assert.equal(matrix.rows[0].cells[2].status, "blank");

  const stats = computeExamItemAnalysis([strippedSub]);
  assert.equal(stats.mcStats[0].keyedResponses, 0);
  assert.equal(stats.mcStats[0].unkeyedResponses, 1);
  assert.equal(stats.mcStats[0].errorCount, 0);
});

test("Regression: Root-level Workbook fillInTheBlank & reflectionQuestions", () => {
  const rootWb: any = {
    title: "Workbook Radice",
    fillInTheBlank: [{ id: "rf1", sentence: "Il Sole è una ___", answer: "stella" }],
    reflectionQuestions: [{ id: "rr1", question: "Spiega la fusione nucleare" }],
    sections: [
      {
        title: "Approfondimento",
        fillInTheBlank: [{ id: "sf1", sentence: "La Terra ruota attorno al ___", answer: "Sole" }],
        reflectionQuestions: [],
      },
    ],
  };

  assert.equal(isWorkbookExamData(rootWb), true);
  assert.equal(collectWorkbookFillInTheBlank(rootWb).length, 2);
  assert.equal(collectWorkbookReflections(rootWb).length, 1);

  const bd = computeGradeBreakdown({
    tipo: "Workbook",
    examData: rootWb,
    answers: {
      wbFib: { rf1: "stella", sf1: "Sole" },
      wbRq: { rr1: "Reazione termonucleare tra nuclei di idrogeno." },
    },
    evaluation: { reflectionDetails: [{ id: "rr1", score: 8 }] },
  });
  assert.equal(bd.objectivePart?.score, 2);
  assert.equal(bd.objectivePart?.total, 2);
  assert.equal(bd.subjectivePart?.count, 1);
  assert.equal(bd.subjectivePart?.averageScore, 8);
  assert.equal(bd.finalNumeric, 9);
  assert.equal(bd.finalGradeFormatted, "9.0 (9)");
});

test("Follow-up #1 & #2: computeGradeDistribution, matchesGradeBand & buildExamLedgerSummary", () => {
  const subs: any[] = [
    { id: "1", Nome: "Alunno A", Email: "a@it", Classe: "3A", Assigned_Fila: "A", Voto_Suggerito: "4.0 (4)", Autovalutazione: "6" },
    { id: "2", Nome: "Alunno B", Email: "b@it", Classe: "3A", Assigned_Fila: "B", Voto_Suggerito: "5½", Autovalutazione: "6", Convalida_Docente_At: "2026-01-01" },
    { id: "3", Nome: "Alunno C", Email: "c@it", Classe: "3A", Assigned_Fila: "A", Voto_Suggerito: "6.5 (6½)", Autovalutazione: "7", AntiCopia_TabSwitch: 2 },
    { id: "4", Nome: "Alunno D", Email: "d@it", Classe: "3B", Assigned_Fila: "B", Voto_Suggerito: "7.5 (7½)", Autovalutazione: "7" },
    { id: "5", Nome: "Alunno E", Email: "e@it", Classe: "3B", Assigned_Fila: "A", Voto_Suggerito: "9.0 (9)", Autovalutazione: "8", Convalida_Docente_At: "2026-01-01" },
    { id: "6", Nome: "Alunno F", Email: "f@it", Classe: "3B", Assigned_Fila: "B", Voto_Suggerito: "N.V.", Autovalutazione: "5" },
  ];

  const dist = computeGradeDistribution(subs);
  assert.equal(dist.totalSubmissions, 6);
  assert.equal(dist.gradedCount, 5);
  assert.equal(dist.nvCount, 1);
  assert.equal(dist.passCount, 3);
  assert.equal(dist.passRate, 60);
  near(dist.medianGrade!, 6.5, 0.01);

  assert.equal(matchesGradeBand(subs[0], "lt45"), true);
  assert.equal(matchesGradeBand(subs[1], "b45_59"), true);
  assert.equal(matchesGradeBand(subs[2], "b60_69"), true);
  assert.equal(matchesGradeBand(subs[3], "b70_79"), true);
  assert.equal(matchesGradeBand(subs[4], "b80_105"), true);
  assert.equal(matchesGradeBand(subs[5], "nv"), true);

  const ledgerBlind = buildExamLedgerSummary(subs, {
    examTitle: "Scrutinio Storia",
    pin: "1234",
    blindMode: true,
  });
  assert.equal(ledgerBlind.totalStudents, 6);
  assert.equal(ledgerBlind.validatedCount, 2);
  assert.equal(ledgerBlind.totalViolations, 2);
  assert.ok(ledgerBlind.rows.every((r) => r.studentLabel.startsWith("Studente STU-")));
  assert.ok(ledgerBlind.rows.every((r) => !r.secondaryLabel.includes("@")));
});

test("CodeReview Fix: mcWeightedScore rejects empty string / boolean / null even when correctIndex is 0", () => {
  const withOptions = [
    { id: "q1", question: "Q1", options: ["A", "B", "C"], correctIndex: 0 },
    { id: "q2", question: "Q2", options: ["A", "B", "C"], correctIndex: 1 },
    { id: "q3", question: "Q3", options: ["A", "B", "C"], correctIndex: 0 },
  ];
  const resBlank = mcWeightedScore(withOptions, { q1: "", q2: "   ", q3: false });
  assert.equal(resBlank.correct, 0);
  assert.equal(resBlank.weightedCorrect, 0);

  const resValid = mcWeightedScore(withOptions, { q1: 0, q2: "1", q3: null });
  assert.equal(resValid.correct, 2);
  assert.equal(resValid.weightedCorrect, 2);

  // Minimal fixtures without options array still work safely
  const minimal = [
    { id: "m1", correctIndex: 0 },
    { id: "m2", correctIndex: 2 },
    { id: "m3" }, // missing correctIndex
  ];
  assert.equal(mcWeightedScore(minimal, { m1: "", m2: false, m3: 0 }).correct, 0);
  assert.equal(mcWeightedScore(minimal, { m1: 0, m2: "2", m3: 0 }).correct, 2);
});

test("CodeReview Fix: isValidNumericScore & auditSubjectiveEvaluation reject null/blank/boolean scores", () => {
  assert.equal(isValidNumericScore(0), true);
  assert.equal(isValidNumericScore("7.5"), true);
  assert.equal(isValidNumericScore("6,5"), true);
  assert.equal(isValidNumericScore(null), false);
  assert.equal(isValidNumericScore(undefined), false);
  assert.equal(isValidNumericScore(""), false);
  assert.equal(isValidNumericScore("   "), false);
  assert.equal(isValidNumericScore(false), false);
  assert.equal(isValidNumericScore(true), false);
  assert.equal(isValidNumericScore(NaN), false);

  const qs = [
    { id: "oe1", question: "Domanda 1" },
    { id: "oe2", question: "Domanda 2" },
    { id: "oe3", question: "Domanda 3" },
  ];
  const audit = auditSubjectiveEvaluation({
    questions: qs,
    details: [
      { questionId: "oe1", score: null, feedback: "err" },
      { questionId: "oe2", score: "", feedback: "err" },
      { questionId: "oe3", score: "7,5", feedback: "buona" },
    ],
    getAnswer: (id) => `Risposta articolata e completa dello studente per ${id}.`,
    getDetailId: (d) => d?.questionId ?? d?.id,
  });
  assert.equal(audit.complete, false);
  assert.equal(audit.missing.length, 2);
  assert.deepEqual(
    audit.missing.map((m) => m.id),
    ["oe1", "oe2"]
  );
  assert.equal(audit.details.length, 1);
  assert.equal(audit.details[0].score, 7.5);
});

test("CodeReview Fix: autoCorrectExamJSON warns explicitly when MC/VF answer keys are missing", () => {
  const missingKeyQuiz = autoCorrectExamJSON(
    JSON.stringify({
      title: "Test senza chiavi",
      multipleChoice: [
        { question: "Capitale d'Italia?", options: ["Milano", "Roma", "Torino"] },
        { question: "2 + 2 = ?", options: ["3", "4", "5"], correctIndex: 1 },
      ],
    })
  );
  assert.equal(missingKeyQuiz.success, true);
  assert.equal(missingKeyQuiz.missingAnswerKeysCount, 1);
  assert.ok(Array.isArray(missingKeyQuiz.warnings) && missingKeyQuiz.warnings.length === 1);
  assert.ok(missingKeyQuiz.summaryNotice.includes("Attenzione"));

  const validKeyQuiz = autoCorrectExamJSON(
    JSON.stringify({
      title: "Test con chiavi",
      multipleChoice: [
        { question: "Capitale d'Italia?", options: ["Milano", "Roma", "Torino"], correctIndex: 1 },
      ],
    })
  );
  assert.equal(validKeyQuiz.success, true);
  assert.equal(validKeyQuiz.missingAnswerKeysCount, undefined);
  assert.equal(validKeyQuiz.warnings, undefined);
});

test("CodeReview Fix: buildExamOutcomeMatrix handles distinct Fila A / Fila B exams with na status", () => {
  const examA = {
    title: "Verifica Fila A",
    multipleChoice: [{ id: "qA1", question: "Domanda A1", options: ["X", "Y"], correctIndex: 0 }],
    openEnded: [{ id: "oeA1", question: "Aperta A1" }],
  };
  const examB = {
    title: "Verifica Fila B",
    multipleChoice: [{ id: "qB1", question: "Domanda B1", options: ["P", "Q"], correctIndex: 1 }],
    openEnded: [{ id: "oeB1", question: "Aperta B1" }],
  };
  const subs: any[] = [
    {
      id: "subA",
      Nome: "Mario Rossi",
      Email: "mario@scuola.it",
      Tipo: "Quiz",
      Assigned_Fila: "A",
      Voto_Suggerito: "9.0 (9)",
      Domande_Esame: JSON.stringify(examA),
      Risposte_Studente: JSON.stringify({ mc: { qA1: 0 }, oe: { oeA1: "Risposta completa A" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "oeA1", score: 8 }] }),
    },
    {
      id: "subB",
      Nome: "Luisa Bianchi",
      Email: "luisa@scuola.it",
      Tipo: "Quiz",
      Assigned_Fila: "B",
      Voto_Suggerito: "9.0 (9)",
      Domande_Esame: JSON.stringify(examB),
      Risposte_Studente: JSON.stringify({ mc: { qB1: 1 }, oe: { oeB1: "Risposta completa B" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "oeB1", score: 8 }] }),
    },
  ];
  const matrix = buildExamOutcomeMatrix(subs);
  assert.equal(matrix.columns.length, 4);
  const rowA = matrix.rows[0];
  const rowB = matrix.rows[1];
  const statusByCol = (row: any) =>
    Object.fromEntries(row.cells.map((c: any) => [c.columnKey, c.status]));

  assert.deepEqual(statusByCol(rowA), {
    "mc:qA1": "correct",
    "mc:qB1": "na",
    "oe:oeA1": "scored",
    "oe:oeB1": "na",
  });
  assert.deepEqual(statusByCol(rowB), {
    "mc:qA1": "na",
    "mc:qB1": "correct",
    "oe:oeA1": "na",
    "oe:oeB1": "scored",
  });
  // "na" cells must not mark a high-performing student as having issues
  assert.equal(rowA.hasIssues, false);
  assert.equal(rowB.hasIssues, false);

  const csv = buildExamItemAnalysisCsv(computeExamItemAnalysis(subs), matrix);
  assert.ok(csv.includes(';"—";') || csv.includes(";—;"));
});

test("CodeReview Fix: manual grade 0 parses and formats cleanly", () => {
  assert.equal(parseItalianGrade("0"), 0);
  assert.equal(formatItalianScholasticGrade(0), "0.0");
});

test("Follow-up: validateExamKeysForLaunch catches missing sectioned keys, missing FIB answers, and duplicate IDs", () => {
  const validExam = {
    title: "Verifica valida",
    multipleChoice: [{ id: "mc1", question: "2+2?", options: ["3", "4"], correctIndex: 1 }],
    sections: [
      {
        title: "Sez 1",
        fillInTheBlank: [{ id: "fib1", sentence: "La capitale è [Roma].", answer: "" }],
        openEnded: [{ id: "oe1", question: "Spiega la risposta." }],
      },
    ],
  };
  const okRes = validateExamKeysForLaunch(validExam);
  assert.equal(okRes.valid, true);
  assert.deepEqual(okRes.stats, { mcCount: 1, fibCount: 1, oeCount: 1, rqCount: 0 });

  const brokenExam = {
    title: "Verifica incompleta",
    multipleChoice: [
      { id: "dup", question: "Q1", options: ["A", "B"], correctIndex: 0 },
      { id: "dup", question: "Q2", options: ["A", "B"], correctIndex: 5 },
    ],
    sections: [
      {
        title: "Sez 1",
        multipleChoice: [{ id: "s_mc1", question: "Q3", options: ["V", "F"] }],
        fillInTheBlank: [{ id: "f1", sentence: "Manca chiave ___", answer: "" }],
      },
    ],
  };
  const badRes = validateExamKeysForLaunch(brokenExam);
  assert.equal(badRes.valid, false);
  assert.ok(badRes.errors.some((e) => e.includes("ID duplicato")));
  assert.ok(badRes.errors.some((e) => e.includes("Sezione 1, Crocetta 1")));
  assert.ok(badRes.errors.some((e) => e.includes("Completamento 1")));

  assert.equal(validateExamKeysForLaunch({ title: "Vuota", multipleChoice: [] }).valid, false);
});

test("Follow-up: formatMarkdown handles asterisk bullets, quote escaping, and non-string input safely", () => {
  const html = formatMarkdown('* Primo punto\n* Secondo "punto" con <script>alert(1)</script>');
  assert.ok(html.includes("<li "));
  assert.ok(!html.includes("<em>"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&quot;punto&quot;"));
  assert.equal(formatMarkdown(12345 as any), "12345");
  assert.equal(formatMarkdown(null as any), "");
});

test("Round 3 Fix: gradebookExport supports 0-10 grades, guards pending N.V., masks deferred ClasseViva errors, and exports Schermo Diviso", () => {
  near(roundScholasticGrade(0, "exact"), 0);
  near(roundScholasticGrade(0, "integers"), 0);
  near(roundScholasticGrade(0.4, "halves"), 0.5);

  const zeroExact = formatGradeForRegister("0", "exact");
  assert.equal(zeroExact.numeric, 0);
  assert.equal(zeroExact.registerDecimal, "0");
  assert.equal(zeroExact.scholasticLabel, "0.0");

  const neg = formatGradeForRegister(-1, "exact");
  assert.equal(neg.numeric, null);
  assert.equal(neg.registerDecimal, "N.V.");

  const pendingSub: SavedSubmission = {
    id: "sub_pending",
    Timestamp: "2026-11-24T10:00:00Z",
    Docente_Email: "prof@scuola.it",
    Tipo: "Quiz",
    Pin: "PIN0",
    Nome: "Luca Bianchi",
    Email: "luca@scuola.it",
    Voto_Suggerito: "7",
    Autovalutazione: "6",
    AntiCopia_TabSwitch: 1,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_SchermoDiviso: 2,
    AntiCopia_InfractionsLog: "[]",
    Full_Evaluation: JSON.stringify({ evaluationMode: "pending", suggestedGrade: "N.V." }),
    Risposte_Studente: "{}",
    Errori_Principali: "Soluzione segreta: risposta B",
    Soluzioni_Differite: true,
  };

  // Without explicit override, pending submission exports N.V. even if Voto_Suggerito had a stale value
  const stdCsv = buildElectronicRegisterCsv([pendingSub], {
    preset: "standard",
    roundingMode: "exact",
    blindMode: false,
  });
  assert.ok(stdCsv.includes('"Schermo Diviso"'));
  assert.ok(stdCsv.includes('"N.V."'));
  assert.ok(stdCsv.includes('"2"'));

  // With explicit override "0", teacher override wins and exports "0" instead of "N.V."
  const zeroOverrideCsv = buildElectronicRegisterCsv([pendingSub], {
    preset: "argo_didup",
    roundingMode: "exact",
    blindMode: false,
    gradeOverrides: { sub_pending: "0" },
  });
  assert.ok(zeroOverrideCsv.includes(';"0";"0.0";'));

  // ClasseViva with Soluzioni_Differite does not leak Errori_Principali
  const deferredGraded: SavedSubmission = {
    ...pendingSub,
    id: "sub_def",
    Full_Evaluation: JSON.stringify({ evaluationMode: "full", suggestedGrade: "8" }),
    Voto_Suggerito: "8",
  };
  const cvCsv = buildElectronicRegisterCsv([deferredGraded], {
    preset: "classeviva",
    roundingMode: "exact",
    blindMode: false,
  });
  assert.ok(!cvCsv.includes("Soluzione segreta"));
});

test("Round 3 Fix: buildExamFromLinkedForm honors explicit teacher clear (-1/null) over auto-read correctIndex", () => {
  const form = {
    title: "Test Modulo",
    sourceUrl: "https://docs.google.com/forms/d/e/1FAIpQLSTest/viewform",
    skipped: [],
    questions: [
      {
        id: "q1",
        kind: "mc" as const,
        question: "Qual è la capitale?",
        options: ["Milano", "Roma"],
        required: true,
        correctIndex: 1,
      },
      {
        id: "q2",
        kind: "mc" as const,
        question: "2 + 2?",
        options: ["3", "4"],
        required: true,
        correctIndex: 1,
      },
    ],
  };

  const res = buildExamFromLinkedForm(form, { q1: -1, q2: 1 });
  assert.equal(res.multipleChoiceCount, 1);
  assert.equal(res.openEndedCount, 1);
  const parsed = JSON.parse(res.examJson);
  assert.equal(parsed.multipleChoice[0].question, "2 + 2?");
  assert.equal(parsed.openEnded[0].question, "Qual è la capitale?");
});

test("Round 3 Fix: sanitizePdfText preserves Latin-1 Italian accents & decodes common HTML entities, and createSubmissionPdfDoc handles teacher attribution & deferred masking", () => {
  const cleaned = sanitizePdfText("Cos&igrave; &egrave; &quot;esatto&quot; &mdash; perch&eacute; l&#39;alunno &lt;sa&gt;&nbsp;&hellip;");
  assert.equal(cleaned, 'Così è "esatto" - perché l\'alunno <sa> ...');

  const printedTexts: string[] = [];
  class MockJsPdf {
    setFont() {}
    setFontSize() {}
    setTextColor() {}
    setFillColor() {}
    setDrawColor() {}
    rect() {}
    roundedRect() {}
    line() {}
    addPage() {}
    addImage() {}
    splitTextToSize(str: string) {
      return [str];
    }
    text(str: string) {
      printedTexts.push(String(str));
    }
  }

  const sub: SavedSubmission = {
    id: "pdf_1",
    Timestamp: "2026-11-24T12:00:00Z",
    Docente_Email: "prof@scuola.it",
    Tipo: "Quiz",
    Pin: "PIN7",
    Nome: "Giulia Verdi",
    Email: "giulia@scuola.it",
    Assigned_Fila: "B",
    Voto_Suggerito: "8",
    Voto_Originale_IA: "7.5",
    Convalida_Docente_At: "2026-11-24T13:00:00Z",
    Autovalutazione: "",
    AntiCopia_TabSwitch: 0,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_InfractionsLog: "[]",
    Errori_Principali: "Risposta corretta era Roma",
    Domande_Esame: JSON.stringify({
      title: "Geo",
      multipleChoice: [{ id: "m1", question: "Capitale?", options: ["Milano", "Roma"], correctIndex: 1 }],
    }),
    Risposte_Studente: JSON.stringify({ mc: { m1: 0 } }),
    Full_Evaluation: JSON.stringify({}),
  };

  createSubmissionPdfDoc(sub, MockJsPdf, { deferredSolutionsLocked: true });
  const joined = printedTexts.join("\n");
  assert.ok(joined.includes("VOTO CONVALIDATO DOCENTE"));
  assert.ok(joined.includes("Orig. IA: 7.5"));
  assert.ok(joined.includes("Fila B"));
  assert.ok(!joined.includes("Risposta corretta era Roma"));
  assert.ok(!joined.includes('Opzione corretta: "Roma"'));
  assert.ok(!joined.includes("—"), "Must not emit raw non-Latin-1 em-dash into jsPDF");
});

test("Round 4 Fix: parseTranscriptFile preserves Italian words starting with Note* while skipping VTT NOTE blocks & aligns 120k cap", () => {
  assert.equal(MAX_TRANSCRIPT_CHARS, 120000);

  const sampleVtt = [
    "WEBVTT",
    "",
    "NOTE commento tecnico interno",
    "riga aggiuntiva del blocco note",
    "",
    "00:00:01.000 --> 00:00:04.000",
    "Notiamo questo aspetto fondamentale.",
    "",
    "00:00:05.000 --> 00:00:08.000",
    "Notevole progresso nella ricerca scientifica.",
    "",
    "00:00:09.000 --> 00:00:12.000",
    "Note musicali e armonia classica.",
  ].join("\n");

  const parsed = parseTranscriptFile("lezione.vtt", sampleVtt);
  assert.equal(parsed.format, "vtt");
  assert.equal(parsed.cues, 3);
  assert.ok(!parsed.text.includes("commento tecnico interno"));
  assert.ok(!parsed.text.includes("riga aggiuntiva del blocco note"));
  assert.ok(parsed.text.includes("Notiamo questo aspetto fondamentale."));
  assert.ok(parsed.text.includes("Notevole progresso nella ricerca scientifica."));
  assert.ok(parsed.text.includes("Note musicali e armonia classica."));

  // SRT must NOT drop spoken lines starting with "Note "
  const sampleSrt = [
    "1",
    "00:00:01,000 --> 00:00:04,000",
    "Note storiche sul Rinascimento.",
    "",
    "2",
    "00:00:05,000 --> 00:00:08,000",
    "Notiamo la differenza stilistica.",
  ].join("\n");
  const parsedSrt = parseTranscriptFile("storia.srt", sampleSrt);
  assert.equal(parsedSrt.format, "srt");
  assert.ok(parsedSrt.text.includes("Note storiche sul Rinascimento."));
  assert.ok(parsedSrt.text.includes("Notiamo la differenza stilistica."));

  // Truncation cap at 120,000 chars
  const hugeTxt = "a".repeat(130000);
  const parsedHuge = parseTranscriptFile("lunga.txt", hugeTxt);
  assert.equal(parsedHuge.truncated, true);
  assert.equal(parsedHuge.chars, MAX_TRANSCRIPT_CHARS);
});

test("Round 4 Fix: parseGoogleFormsImport matches exact option text before letter/number shorthand & handles bracketed FIB in Workbook", () => {
  const csv = [
    "Domanda;Opzione A;Opzione B;Opzione C;Opzione D;Corretta",
    "Quale conflitto scoppiò nel 1914?;A piedi;In treno;1 guerra mondiale;4 tempi;1 guerra mondiale",
    "Quante fasi ha il motore Otto?;4 tempi;2 tempi;A piedi;Bici;4 tempi",
    "Come si muoveva il messaggero?;In carrozza;A piedi;In nave;In treno;B)",
  ].join("\n");

  const quizRes = parseGoogleFormsImport(csv, { fallbackTitle: "Quiz Storia" });
  assert.equal(quizRes.examType, "Quiz");
  assert.equal(quizRes.multipleChoiceCount, 3);
  const parsedQuiz = JSON.parse(quizRes.examJson);
  // "1 guerra mondiale" must match exact option index 2, NOT digit shorthand 1 -> index 0!
  assert.equal(parsedQuiz.multipleChoice[0].correctIndex, 2);
  // "4 tempi" at index 0 must match exact option index 0, NOT digit shorthand 4 -> index 3!
  assert.equal(parsedQuiz.multipleChoice[1].correctIndex, 0);
  // Explicit "B)" shorthand resolves to index 1
  assert.equal(parsedQuiz.multipleChoice[2].correctIndex, 1);

  // Workbook FIB with bracketed solution and empty answer column + leading numbering
  const fibCsv = [
    "Tipo;Domanda;Corretta",
    "completamento;1. Le piante producono glucosio grazie alla [fotosintesi].;",
    "aperta;2. Spiega il ruolo della clorofilla.;",
  ].join("\n");
  const wbRes = parseGoogleFormsImport(fibCsv, { fallbackTitle: "Scienze" });
  assert.equal(wbRes.examType, "Workbook");
  const parsedWb = JSON.parse(wbRes.examJson);
  const fibItem = parsedWb.sections[0].fillInTheBlank[0];
  assert.equal(fibItem.answer, "fotosintesi");
  assert.ok(!fibItem.sentence.startsWith("1. "), "Workbook FIB must strip leading question numbering");
  const rqItem = parsedWb.sections[0].reflectionQuestions[0];
  assert.ok(!rqItem.question.startsWith("2. "), "Workbook reflection must strip leading question numbering");
});

test("Round 4 Fix: examPreview strict MC key validation rejects empty string, boolean false and out-of-bounds correctIndex", () => {
  const badQuiz: any = {
    title: "Chiavi corrotte",
    multipleChoice: [
      { id: "m1", question: "Q1?", options: ["A", "B", "C", "D"], correctIndex: "" },
      { id: "m2", question: "Q2?", options: ["A", "B", "C", "D"], correctIndex: false },
      { id: "m3", question: "Q3?", options: ["A", "B", "C", "D"], correctIndex: 9 },
    ],
  };

  const summary = buildExamPreviewSummary(badQuiz);
  assert.equal(summary.mcCount, 3);
  assert.equal(summary.besReducedMcCount, 0);

  const reusable = extractReusableExamFromSubmissions([
    {
      id: "sub_bad",
      Tipo: "Quiz",
      Soluzioni_Differite: false,
      Domande_Esame: JSON.stringify(badQuiz),
    } as any,
  ]);
  assert.equal(reusable, null);
});

test("Round 4 Fix: parseLibraryBackup recomputes missing questionCount, detects Workbook & sanitizes bracketed FIB", () => {
  const backupJson = JSON.stringify({
    app: "EducationalArchitect",
    kind: "exam-library-backup",
    version: 1,
    items: [
      {
        title: "Workbook Biologia",
        examType: "Quiz", // stale/wrong type in old backup
        questionCount: 0, // missing/zero count
        examJson: JSON.stringify({
          title: "Workbook Biologia",
          sections: [
            {
              title: "Cellula",
              fillInTheBlank: [
                { id: "f1", sentence: "La centrale energetica è il [mitocondrio]." },
              ],
              reflectionQuestions: [
                { id: "r1", question: "Confronta cellula animale e vegetale." },
              ],
            },
          ],
        }),
      },
    ],
  });

  const restored = parseLibraryBackup(backupJson, "docente@scuola.it");
  assert.equal(restored.length, 1);
  assert.equal(restored[0].examType, "Workbook");
  assert.equal(restored[0].questionCount, 2);
  const parsedExam = JSON.parse(restored[0].examJson);
  assert.equal(parsedExam.sections[0].fillInTheBlank[0].answer, "mitocondrio");
  assert.ok(!parsedExam.sections[0].fillInTheBlank[0].sentence.includes("[mitocondrio]"));
  assert.ok(parsedExam.sections[0].fillInTheBlank[0].sentence.includes("________"));
});

test("Round 5 Fix: detectGibberish accetta risposte numeriche, date, frazioni e percentuali ma blocca spam e punteggiatura", () => {
  const validNumericAnswers = [
    "1789",
    "42",
    "3,14",
    "9.81",
    "-5",
    "2/3",
    "100%",
    "0",
    "25/04/1945",
    "1914-1918",
  ];
  for (const ans of validNumericAnswers) {
    assert.equal(detectGibberish(ans), false, `Risposta numerica legittima erroneamente scartata: ${ans}`);
  }

  const invalidSpamAnswers = [
    "....",
    "???",
    "---",
    "11111111",
    "0000000",
    "12345678901234567890123",
    "boh",
    "",
  ];
  for (const spam of invalidSpamAnswers) {
    assert.equal(detectGibberish(spam), true, `Spam/vuoto non rilevato: ${spam}`);
  }
});

test("Round 5 Fix: snapHalfPointScore allinea i punteggi IA ai mezzi punti (0.5) entro 0..10", () => {
  assert.equal(snapHalfPointScore(6.37), 6.5);
  assert.equal(snapHalfPointScore(6.74), 6.5);
  assert.equal(snapHalfPointScore(6.76), 7);
  assert.equal(snapHalfPointScore(7.5), 7.5);
  assert.equal(snapHalfPointScore("5,5"), 5.5);
  assert.equal(snapHalfPointScore(-2), 0);
  assert.equal(snapHalfPointScore(12), 10);
  assert.equal(snapHalfPointScore("non-un-numero"), 0);
});

test("Round 5 Fix: computeGradeBreakdown risolve ID canonici incrociati (id vs questionId) su Quiz e Workbook", () => {
  const quizBreakdown = computeGradeBreakdown({
    tipo: "Quiz",
    examData: {
      multipleChoice: [{ id: "mc1", correctIndex: 0 }],
      openEnded: [{ id: "oe1", question: "Spiega." }],
    },
    answers: { mc: { mc1: 0 }, oe: { oe1: "Risposta completa e corretta." } },
    evaluation: {
      openEndedDetails: [{ id: "oe1", score: 8.5, feedback: "Molto bene." }],
    },
    punteggioMC: 1,
    votoSuggerito: "9.3 (9+)",
  });
  assert.equal(quizBreakdown.subjectivePart?.averageScore, 8.5);
  assert.equal(quizBreakdown.pendingSubjectiveCount, 0);

  const wbBreakdown = computeGradeBreakdown({
    tipo: "Workbook",
    examData: {
      sections: [
        {
          title: "S1",
          fillInTheBlank: [{ id: "f1", sentence: "___", answer: "Roma" }],
          reflectionQuestions: [{ id: "r1", question: "Rifletti." }],
        },
      ],
    },
    answers: { wbFib: { f1: "Roma" }, wbRq: { r1: "Riflessione argomentata." } },
    evaluation: {
      reflectionDetails: [{ questionId: "r1", score: 7.5, feedback: "Buona riflessione." }],
    },
    punteggioMC: 0,
    votoSuggerito: "8.8 (9-)",
  });
  assert.equal(wbBreakdown.subjectivePart?.averageScore, 7.5);
  assert.equal(wbBreakdown.pendingSubjectiveCount, 0);
});

test("Round 5 Fix: tabellone PDF garantisce margine verticale pulito tra intestazione scura e prima riga alunno", () => {
  const row1TopEdgeMm =
    CLASS_LEDGER_TABLE_LAYOUT.firstRowBaselineOffsetMm -
    CLASS_LEDGER_TABLE_LAYOUT.rowTopPaddingMm;
  assert.ok(
    row1TopEdgeMm >= CLASS_LEDGER_TABLE_LAYOUT.headerHeightMm + 1.0,
    `La prima riga (${row1TopEdgeMm}mm) deve iniziare almeno 1mm sotto l'intestazione (${CLASS_LEDGER_TABLE_LAYOUT.headerHeightMm}mm)`
  );
  assert.ok(
    CLASS_LEDGER_TABLE_LAYOUT.headerTextOffsetMm < CLASS_LEDGER_TABLE_LAYOUT.headerHeightMm,
    "Il testo dell'intestazione deve rimanere centrato all'interno della barra scura"
  );
});

test("Round 6 Fix: resolveJsPdfImageFormat riconosce WEBP, JPEG e PNG senza scartare immagini compresse", () => {
  assert.equal(resolveJsPdfImageFormat("data:image/webp;base64,UklGRh4AAABXRUJQ"), "WEBP");
  assert.equal(resolveJsPdfImageFormat("data:image/WEBP;base64,AAAA"), "WEBP");
  assert.equal(resolveJsPdfImageFormat("data:image/jpeg;base64,/9j/4AAQ"), "JPEG");
  assert.equal(resolveJsPdfImageFormat("data:image/jpg;base64,/9j/4AAQ"), "JPEG");
  assert.equal(resolveJsPdfImageFormat("data:image/png;base64,iVBORw0KGgo="), "PNG");
  assert.equal(resolveJsPdfImageFormat(""), "PNG");
});

test("Round 6 Fix: stripPdfListMarker rimuove elenchi multi-cifra e bullet senza corrompere virgolette o testo", () => {
  assert.equal(stripPdfListMarker("- Primo punto"), "Primo punto");
  assert.equal(stripPdfListMarker("* Secondo punto"), "Secondo punto");
  assert.equal(stripPdfListMarker("• Terzo punto"), "Terzo punto");
  assert.equal(stripPdfListMarker("12. Dodicesimo punto"), "Dodicesimo punto");
  assert.equal(stripPdfListMarker("3) Terza voce"), "Terza voce");
  assert.equal(stripPdfListMarker('"Citazione preservata"'), '"Citazione preservata"');
  assert.equal(stripPdfListMarker("(Nota importante) testo"), "(Nota importante) testo");
});

test("Round 7 Fix: normalizeLinkedFormPayload rifiuta correctIndex null, stringa vuota o booleano (mai 0 implicito)", () => {
  const payload = normalizeLinkedFormPayload({
    title: "Verifica Storia",
    questions: [
      { id: "q1", kind: "mc", question: "Domanda con null", options: ["A", "B"], correctIndex: null },
      { id: "q2", kind: "mc", question: "Domanda con vuoto", options: ["A", "B"], correctIndex: "" },
      { id: "q3", kind: "mc", question: "Domanda con booleano", options: ["A", "B"], correctIndex: false },
      { id: "q4", kind: "mc", question: "Domanda con chiave valida 0", options: ["A", "B"], correctIndex: 0 },
      { id: "q5", kind: "mc", question: "Domanda con chiave valida stringa", options: ["A", "B", "C"], correctIndex: "2" },
    ],
  });
  assert.ok(payload, "Payload valido deve essere normalizzato");
  assert.equal(payload.questions[0].correctIndex, undefined);
  assert.equal(payload.questions[1].correctIndex, undefined);
  assert.equal(payload.questions[2].correctIndex, undefined);
  assert.equal(payload.questions[3].correctIndex, 0);
  assert.equal(payload.questions[4].correctIndex, 2);
  assert.equal(payload.keyedCount, 2);
});

test("Round 7 Fix: buildExamFromLinkedForm preserva weight (punti) anche sulle domande aperte", () => {
  const built = buildExamFromLinkedForm({
    title: "Verifica Fisica",
    questions: [
      { id: "q1", kind: "mc", question: "Unità di misura forza?", options: ["Newton", "Joule"], required: true, correctIndex: 0, points: 2 },
      { id: "q2", kind: "open", question: "Enuncia il secondo principio.", options: [], required: true, points: 3 },
      { id: "q3", kind: "open", question: "Nota breve.", options: [], required: false, points: 1 },
    ],
    skipped: [],
    importedVia: "script",
    sourceUrl: "",
  });
  const parsed = JSON.parse(built.examJson);
  assert.equal(parsed.multipleChoice[0].weight, 2);
  assert.equal(parsed.openEnded[0].weight, 3);
  assert.equal(parsed.openEnded[1].weight, undefined);
});

test("Round 7 Fix: buildLinkedFormFromApi risolve grading.correctAnswers.answers su choiceQuestion e degrada <2 opzioni ad aperta", () => {
  const form = buildLinkedFormFromApi({
    info: { title: "Quiz API Google" },
    items: [
      {
        itemId: "i1",
        title: "Capitale d'Italia?",
        questionItem: {
          question: {
            required: true,
            choiceQuestion: {
              type: "RADIO",
              options: [{ value: "Milano" }, { value: "Roma" }, { value: "Napoli" }],
            },
            grading: {
              pointValue: 2,
              correctAnswers: { answers: [{ value: "Roma" }] },
            },
          },
        },
      },
      {
        itemId: "i2",
        title: "Scelta rotta con una sola opzione",
        questionItem: {
          question: {
            choiceQuestion: {
              type: "RADIO",
              options: [{ value: "Solo una" }],
            },
          },
        },
      },
    ],
  });
  assert.ok(form);
  assert.equal(form.questions[0].kind, "mc");
  assert.equal(form.questions[0].correctIndex, 1);
  assert.equal(form.questions[0].points, 2);
  assert.equal(form.keyedCount, 1);
  assert.equal(form.questions[0].note, undefined);
  assert.equal(form.questions[1].kind, "open");
  assert.deepEqual(form.questions[1].options, []);
});

test("Round 7 Fix: parseGoogleFormsImport maschera subito [risposta] in ________ nei completamenti Workbook", () => {
  const csv = [
    "Tipo,Sezione,Domanda,Risposta,Punti",
    'FIB,Modulo 1,"La capitale della Francia è [Parigi].","",2',
  ].join("\n");
  const imported = parseGoogleFormsImport(csv, { fallbackTitle: "Geografia" });
  assert.equal(imported.examType, "Workbook");
  const parsed = JSON.parse(imported.examJson);
  const fib = parsed.sections[0].fillInTheBlank[0];
  assert.equal(fib.sentence, "La capitale della Francia è ________.");
  assert.equal(fib.answer, "Parigi");
  assert.equal(fib.weight, 2);
});

test("Round 7 Fix: stripExamAnswers rifiuta correctIndex booleano e autoCorrectExamJSON decodifica lettere A-Z nei Workbook", () => {
  const stripped = stripExamAnswers({
    title: "Test Booleani",
    multipleChoice: [
      { id: "mc_bool", question: "Domanda", options: ["A", "B"], correctIndex: false },
      { id: "mc_ok", question: "Domanda 2", options: ["A", "B"], correctIndex: "B" },
    ],
  });
  assert.equal(stripped.answerKey.mc.mc_bool, undefined);
  assert.equal(stripped.answerKey.mc.mc_ok, 1);

  const repaired = autoCorrectExamJSON(
    JSON.stringify({
      title: "Workbook Lettere",
      sections: [
        {
          title: "Sez 1",
          sintesi: "Testo",
          multipleChoice: [
            { id: "wm1", question: "Q1", options: ["Uno", "Due", "Tre"], correctIndex: "C" },
            { id: "wm2", question: "Q2", options: ["Uno", "Due"], correctIndex: false },
          ],
          fillInTheBlank: [],
          reflectionQuestions: [],
        },
      ],
    })
  );
  assert.equal(repaired.success, true);
  const wb: any = repaired.correctedObj;
  assert.equal(wb.sections[0].multipleChoice[0].correctIndex, 2);
  assert.equal(repaired.missingAnswerKeysCount, 1);
});

test("Round 7 Fix: computeExamItemAnalysis seleziona referenceExam con chiavi e buildExamLedgerSummary evita falsi 'Ritoccato'", () => {
  const strippedExam = JSON.stringify({
    title: "Workbook Verifica",
    sections: [
      {
        title: "Sez 1",
        fillInTheBlank: [{ id: "f1", sentence: "La fotosintesi produce ________." }],
        multipleChoice: [{ id: "m1", question: "2+2?", options: ["3", "4"] }],
        reflectionQuestions: [],
      },
    ],
  });
  const hydratedExam = JSON.stringify({
    title: "Workbook Verifica",
    sections: [
      {
        title: "Sez 1",
        fillInTheBlank: [{ id: "f1", sentence: "La fotosintesi produce ________.", answer: "ossigeno" }],
        multipleChoice: [{ id: "m1", question: "2+2?", options: ["3", "4"], correctIndex: 1 }],
        reflectionQuestions: [],
      },
    ],
  });

  const subs: any[] = [
    {
      id: "s1",
      Timestamp: "2026-11-26T09:00:00Z",
      Tipo: "Workbook",
      Nome: "Alice",
      Email: "alice@scuola.it",
      Classe: "3A",
      Voto_Suggerito: "8.0 (8)",
      Voto_Originale_IA: "8.0 (8)",
      Domande_Esame: strippedExam,
      Risposte_Studente: JSON.stringify({ mc: { m1: 1 }, wbFib: { f1: "ossigeno" } }),
      Full_Evaluation: JSON.stringify({}),
    },
    {
      id: "s2",
      Timestamp: "2026-11-26T09:05:00Z",
      Tipo: "Workbook",
      Nome: "Bruno",
      Email: "bruno@scuola.it",
      Classe: "3A",
      Voto_Suggerito: "7.0 (7)",
      Voto_Originale_IA: "6.5 (6½)",
      Domande_Esame: hydratedExam,
      Risposte_Studente: JSON.stringify({ mc: { m1: 1 }, wbFib: { f1: "ossigeno" } }),
      Full_Evaluation: JSON.stringify({}),
    },
  ];

  const analysis = computeExamItemAnalysis(subs);
  assert.equal(analysis.fibStats.length, 1);
  assert.equal(analysis.fibStats[0].expectedAnswer, "ossigeno");
  assert.equal(analysis.mcStats[0].keyedResponses, 1);
  assert.equal(analysis.mcStats[0].unkeyedResponses, 1);

  const ledger = buildExamLedgerSummary(subs);
  const aliceRow = ledger.rows.find((r) => r.submissionId === "s1");
  const brunoRow = ledger.rows.find((r) => r.submissionId === "s2");
  assert.ok(aliceRow && !aliceRow.notes.includes("Ritoccato"), "Non deve mostrare Ritoccato se il voto è identico all'originale");
  assert.ok(brunoRow && brunoRow.notes.includes("Ritoccato (orig. 6.5 (6½))"));
});

test("Round 8 Fix: imageData blocca SVG e file oltre 12 MB, accetta PNG/JPG/WebP/GIF validi", () => {
  assert.equal(isBlockedSvgDataUrl("data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4="), true);
  assert.equal(isBlockedSvgDataUrl("  DATA:IMAGE/SVG+XML;utf8,<svg/>"), true);
  assert.equal(isBlockedSvgDataUrl("data:image/png;base64,iVBORw0KGgo="), false);

  const svgMime = isAllowedExamImageFile({ type: "image/svg+xml", name: "schema.svg", size: 2048 });
  assert.equal(svgMime.allowed, false);
  assert.ok(svgMime.reason?.includes("SVG"));

  const svgExt = isAllowedExamImageFile({ type: "image/png", name: "tricky.svg", size: 2048 });
  assert.equal(svgExt.allowed, false);

  const nonImage = isAllowedExamImageFile({ type: "application/pdf", name: "doc.pdf", size: 1024 });
  assert.equal(nonImage.allowed, false);

  const oversized = isAllowedExamImageFile({ type: "image/png", name: "huge.png", size: MAX_RAW_IMAGE_BYTES + 1 });
  assert.equal(oversized.allowed, false);
  assert.ok(oversized.reason?.includes("12 MB"));

  const okPng = isAllowedExamImageFile({ type: "image/png", name: "grafico.png", size: 120_000 });
  assert.equal(okPng.allowed, true);
});

test("Round 8 Fix: evaluateMcSelection riconosce chiavi lettera (es. 'B') usate in ExamPreviewModal e formatMarkdown pulisce XSS con variante stampa", () => {
  const qLetter = {
    id: "q_let",
    question: "Qual è l'opzione corretta?",
    options: ["Prima", "Seconda", "Terza"],
    correctIndex: "B",
  };
  assert.equal(evaluateMcSelection(qLetter, 0).isCorrect, false);
  assert.equal(evaluateMcSelection(qLetter, 1).hasCorrectKey, true);
  assert.equal(evaluateMcSelection(qLetter, 1).isCorrect, true);

  const rendered = formatMarkdown(
    "- Ottima risposta su **Costituzione** <img src=x onerror=alert(1)>",
    "print"
  );
  assert.ok(rendered.includes("<strong>Costituzione</strong>"));
  assert.ok(rendered.includes("text-slate-800"), "Variante stampa deve usare testo scuro leggibile su foglio bianco");
  assert.ok(!rendered.includes("text-slate-200"), "Variante stampa non deve usare testo chiaro invisibile su A4");
  assert.ok(!rendered.includes("<img"));
  assert.ok(rendered.includes("&lt;img"));
});

test("Round 9 Fix: validateDirectStudentEmail blocca email senza parte locale o malformate e normalizza username", () => {
  assert.equal(validateDirectStudentEmail("").ok, false);
  assert.equal(validateDirectStudentEmail("@ferrarisfermiclass.it").ok, false);
  assert.equal(validateDirectStudentEmail("a@ferrarisfermiclass.it").ok, false);
  assert.equal(validateDirectStudentEmail("mario..rossi@ferrarisfermiclass.it").ok, false);
  assert.equal(validateDirectStudentEmail("mario rossi@ferrarisfermiclass.it").ok, false);
  assert.equal(validateDirectStudentEmail("mario@esempio.org").ok, false);

  const autoDomain = validateDirectStudentEmail("  Mario.Rossi  ");
  assert.equal(autoDomain.ok, true);
  if (autoDomain.ok) assert.equal(autoDomain.email, "mario.rossi@ferrarisfermiclass.it");

  const schoolEmail = validateDirectStudentEmail("GIULIA.BIANCHI@FERRARISFERMI.EDU.IT");
  assert.equal(schoolEmail.ok, true);
  if (schoolEmail.ok) assert.equal(schoolEmail.email, "giulia.bianchi@ferrarisfermi.edu.it");

  const gmail = validateDirectStudentEmail("studente.test@gmail.com");
  assert.equal(gmail.ok, true);
});

test("Round 9 Fix: saveScopedStudentClass usa sessionStorage come fallback e wipeSharedPcStudentStorage pulisce exam_joined_*", () => {
  const mem = new Map<string, string>();
  const mockSession: StorageLike = {
    get length() {
      return mem.size;
    },
    key(index: number) {
      return Array.from(mem.keys())[index] ?? null;
    },
    getItem(k: string) {
      return mem.has(k) ? mem.get(k)! : null;
    },
    setItem(k: string, v: string) {
      mem.set(k, v);
    },
    removeItem(k: string) {
      mem.delete(k);
    },
  };
  const throwingLocal: StorageLike = {
    getItem() {
      throw new Error("QuotaExceededError");
    },
    setItem() {
      throw new Error("QuotaExceededError");
    },
    removeItem() {
      throw new Error("QuotaExceededError");
    },
  };

  // Even when localStorage throws in non-shared mode, class must survive in sessionStorage fallback
  saveScopedStudentClass("mario@ferrarisfermiclass.it", "4B INF", throwingLocal, mockSession, false);
  assert.equal(loadScopedStudentClass("mario@ferrarisfermiclass.it", throwingLocal, mockSession, false), "4B INF");

  // Shared-PC wipe must also clear exam_joined_* keys
  mockSession.setItem("exam_joined_PIN123_abc", "2026-11-26T09:00:00Z");
  const removed = wipeSharedPcStudentStorage(throwingLocal, mockSession);
  assert.ok(removed >= 2);
  assert.equal(mockSession.getItem("exam_joined_PIN123_abc"), null);
  assert.equal(loadScopedStudentClass("mario@ferrarisfermiclass.it", throwingLocal, mockSession, false), "");
});

test("Round 9 Fix: recoveryProgress gestisce NaN, Infinity e posizioni non valide senza stampare NaN", () => {
  for (const badPos of [NaN, Infinity, -Infinity, -3, 0]) {
    const p = { status: "queued" as const, position: badPos };
    const label = recoveryProgressLabel(p);
    const hint = recoveryProgressHint(p);
    const pct = recoveryProgressPercent(p);
    assert.ok(!label.includes("NaN"), `Label non deve contenere NaN: ${label}`);
    assert.ok(!hint.includes("NaN"), `Hint non deve contenere NaN: ${hint}`);
    assert.equal(Number.isFinite(pct), true);
    assert.equal(pct, 100);
  }

  assert.equal(recoveryProgressLabel({ status: "queued", position: 3.8 }), "In coda: 3° posto");
  assert.equal(recoveryProgressPercent({ status: "queued", position: 3.8 }), 90);
});

test("Round 10 Fix: googleFormsLink blocca SVG/SSRF, gestisce entità fuori range, URL senza trailing slash e grading.correctAnswers", () => {
  assert.equal(normalizeQuestionImage("data:image/svg+xml;base64,PHN2Zy8+"), "");
  assert.equal(normalizeQuestionImage("data:image/png;base64,iVBORw0KGgo="), "data:image/png;base64,iVBORw0KGgo=");

  assert.equal(
    normalizeAppsScriptExecUrl("https://script.google.com.evil.com/macros/s/AKfycb123456/exec"),
    null
  );
  assert.equal(
    normalizeAppsScriptExecUrl("http://script.google.com/macros/s/AKfycb123456/exec"),
    null
  );
  assert.equal(
    normalizeAppsScriptExecUrl("https://script.google.com/macros/u/0/s/AKfycb123456/exec"),
    "https://script.google.com/macros/s/AKfycb123456/exec"
  );

  // Out-of-range numeric HTML entity must not throw RangeError
  assert.doesNotThrow(() => cleanFormText("Test &#99999999; e &#x110000; ok"));
  assert.equal(cleanFormText("L&#39;Italia &amp; l&#39;Europa"), "L'Italia & l'Europa");

  // Trailing-slash-free Google Form URLs
  const viewUrl = buildFormViewUrl("https://docs.google.com/forms/d/e/1FAIpQLSeAbCdEfGhIjKlMnOpQrStUv");
  assert.equal(viewUrl, "https://docs.google.com/forms/d/e/1FAIpQLSeAbCdEfGhIjKlMnOpQrStUv/viewform");

  // parseFormsApiForm matches grading.correctAnswers.answers[].value
  const parsedApi = parseFormsApiForm({
    info: { title: "Quiz API" },
    items: [
      {
        itemId: "q1",
        title: "Pianeta rosso?",
        questionItem: {
          question: {
            choiceQuestion: {
              type: "RADIO",
              options: [{ value: "Venere" }, { value: "Marte" }],
            },
            grading: {
              pointValue: 2,
              correctAnswers: { answers: [{ value: "Marte" }] },
            },
          },
        },
      },
    ],
  });
  assert.equal(parsedApi.items.length, 1);
  assert.equal(parsedApi.items[0].correctIndex, 1);
  assert.equal(parsedApi.items[0].points, 2);
});

test("Round 10 Fix: googleFormsApi blocca SVG e non fa traboccare pendingImage oltre un questionGroupItem", () => {
  const pngDataUrl = "data:image/png;base64,iVBORw0KGgo=";
  const svgDataUrl = "data:image/svg+xml;base64,PHN2Zy8+";
  const form = buildLinkedFormFromApi(
    {
      info: { title: "Modulo con Immagini" },
      items: [
        {
          itemId: "img_svg",
          imageItem: { image: { contentUri: "uri:svg" } },
        },
        {
          itemId: "q_after_svg",
          title: "Domanda dopo SVG",
          questionItem: { question: { textQuestion: {} } },
        },
        {
          itemId: "img_ok",
          imageItem: { image: { contentUri: "uri:png" } },
        },
        {
          itemId: "grid1",
          title: "Tabella di corrispondenza",
          questionGroupItem: {
            grid: { columns: { options: [{ value: "Vero" }, { value: "Falso" }] } },
            questions: [{ rowQuestion: { title: "Riga 1" } }],
          },
        },
        {
          itemId: "q_after_grid",
          title: "Domanda successiva non correlata",
          questionItem: { question: { textQuestion: {} } },
        },
      ],
    },
    {
      imageFor: (uri) => (uri === "uri:svg" ? svgDataUrl : uri === "uri:png" ? pngDataUrl : undefined),
    }
  );
  assert.ok(form);
  const qAfterSvg = form.questions.find((q) => q.question.includes("Domanda dopo SVG"));
  const gridQ = form.questions.find((q) => q.kind === "grid");
  const qAfterGrid = form.questions.find((q) => q.question.includes("Domanda successiva"));
  assert.equal(qAfterSvg?.image, undefined);
  assert.equal(gridQ?.image, pngDataUrl);
  assert.equal(qAfterGrid?.image, undefined);
});

test("Round 10 Fix: parseGoogleFormsImport supporta opzioni oltre la H (es. Opzione I)", () => {
  const csv = [
    "Domanda;Opzione A;Opzione B;Opzione C;Opzione D;Opzione E;Opzione F;Opzione G;Opzione H;Opzione I;Corretta",
    "Quale lettera è la nona?;Uno;Due;Tre;Quattro;Cinque;Sei;Sette;Otto;Nove;I",
  ].join("\n");
  const res = parseGoogleFormsImport(csv, { fallbackTitle: "Alfabeto" });
  assert.equal(res.multipleChoiceCount, 1);
  const parsed = JSON.parse(res.examJson);
  assert.equal(parsed.multipleChoice[0].options.length, 9);
  assert.equal(parsed.multipleChoice[0].correctIndex, 8);
});

test("Round 10 Fix: buildLibraryBackup omette sharedCode e parseLibraryBackup rifiuta JSON null/primitivi/array", () => {
  const backupStr = buildLibraryBackup([
    {
      id: "lib1",
      teacherEmail: "prof@scuola.it",
      title: "Verifica Storia",
      examType: "Quiz",
      questionCount: 1,
      source: "manual",
      examJson: JSON.stringify({
        title: "Verifica Storia",
        multipleChoice: [{ id: "m1", question: "Q?", options: ["A", "B"], correctIndex: 0 }],
      }),
      createdAt: "2026-11-26T09:00:00Z",
      updatedAt: "2026-11-26T09:00:00Z",
      sharedCode: "SECRET99",
    } as any,
  ]);
  const parsedBackup = JSON.parse(backupStr);
  assert.equal("sharedCode" in parsedBackup.items[0], false);

  assert.throws(() => parseLibraryBackup("null", "prof@scuola.it"), /Nessuna verifica|non valido/i);
  assert.throws(() => parseLibraryBackup("42", "prof@scuola.it"), /Nessuna verifica|non valido/i);
  assert.throws(
    () => parseLibraryBackup(JSON.stringify({ items: [{ title: "Bad", examJson: "[1,2,3]" }] }), "prof@scuola.it"),
    /struttura esame valida/i
  );
  assert.throws(
    () => parseLibraryBackup(JSON.stringify({ items: [{ title: "Bad2", examJson: "123" }] }), "prof@scuola.it"),
    /struttura esame valida/i
  );
});

test("Round 10 Fix: buildClassSummaries include il voto 0 in media, promossi/insufficienti e minimo, e ordina date malformate", () => {
  const subs: SavedSubmission[] = [
    {
      id: "z1",
      Timestamp: "invalid-date",
      Docente_Email: "prof@scuola.it",
      Tipo: "Quiz",
      Pin: "P1",
      Classe: "3A",
      Nome: "Mario Rossi",
      Email: "mario@scuola.it",
      Voto_Suggerito: "0.0",
      Autovalutazione: "2",
      AntiCopia_TabSwitch: 0,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_InfractionsLog: "[]",
      Risposte_Studente: "{}",
      Full_Evaluation: JSON.stringify({ evaluationMode: "full" }),
    },
    {
      id: "z2",
      Timestamp: "2026-11-26T10:00:00Z",
      Docente_Email: "prof@scuola.it",
      Tipo: "Quiz",
      Pin: "P1",
      Classe: "3A",
      Nome: "Giulia Verdi",
      Email: "giulia@scuola.it",
      Voto_Suggerito: "8.0",
      Autovalutazione: "8",
      AntiCopia_TabSwitch: 0,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_InfractionsLog: "[]",
      Risposte_Studente: "{}",
      Full_Evaluation: JSON.stringify({ evaluationMode: "full" }),
    },
  ];
  const summaries = buildClassSummaries(subs);
  assert.equal(summaries.length, 1);
  const s = summaries[0];
  assert.equal(s.averageGradeNumber, 4);
  assert.equal(s.passedCount, 1);
  assert.equal(s.failedCount, 1);
  assert.equal(s.passRate, 50);
  assert.equal(s.lowestGrade, "0.0");
  assert.equal(s.highestGrade, "8.0");
  assert.equal(s.submissions[0].id, "z2");
});

test("Round 10 Fix: scrubPromptPii non oscura codici classe tra parentesi come (4B INF) ma oscura nome e cognome", () => {
  const res = scrubPromptPii(
    "Nel corso INF abbiamo studiato gli algoritmi; io sono Mario Rossi e studio informatica.",
    { fullName: "Mario Rossi (4B INF)" }
  );
  assert.ok(res.scrubbedText.includes("Nel corso INF"), "Il tag classe (4B INF) non deve causare la censura di 'INF'");
  assert.ok(!res.scrubbedText.includes("Mario"));
  assert.ok(!res.scrubbedText.includes("Rossi"));
  assert.equal(res.redactionsCount, 2);
});

test("Round 10 Fix: parseTranscriptFile decodifica entità HTML nei sottotitoli YouTube .vtt/.srt", () => {
  const vtt = [
    "WEBVTT",
    "",
    "00:00:01.000 --> 00:00:04.000",
    "L&#39;impero romano &amp; l&apos;eredit&agrave; di &quot;Augusto&quot;&nbsp;(&#99999999;).",
  ].join("\n");
  const parsed = parseTranscriptFile("yt.vtt", vtt);
  assert.ok(parsed.text.includes("L'impero romano & l'eredit"));
  assert.ok(parsed.text.includes('"Augusto"'));
  assert.ok(!parsed.text.includes("&#39;"));
  assert.ok(!parsed.text.includes("&quot;"));
  assert.ok(!parsed.text.includes("&amp;"));
});

test("Round 11 Fix: deferredSolutions gestisce NaN/Infinity senza RangeError né sblocchi errati", () => {
  const baseMs = Date.parse("2026-11-28T10:00:00.000Z");

  // minutesToAdd = NaN / Infinity / -Infinity must fall back to 5 min without throwing RangeError
  const isoNaN = addMinutesToExpiryIso("2026-11-28T10:30:00.000Z", Number.NaN, baseMs);
  assert.equal(isoNaN, "2026-11-28T10:35:00.000Z");

  const isoInf = addMinutesToExpiryIso("2026-11-28T10:30:00.000Z", Number.POSITIVE_INFINITY, baseMs);
  assert.equal(isoInf, "2026-11-28T10:35:00.000Z");

  const isoBadExpiry = addMinutesToExpiryIso("not-a-date", 10, baseMs);
  assert.equal(isoBadExpiry, "2026-11-28T10:10:00.000Z");

  const isoBadNow = addMinutesToExpiryIso("2026-11-28T10:30:00.000Z", 5, Number.NaN);
  assert.ok(Number.isFinite(Date.parse(isoBadNow)));

  // isDeferredUnlockedForStudent with non-finite nowMs falls back to Date.now() instead of NaN comparison
  const futureExpiry = new Date(Date.now() + 3600_000).toISOString();
  const pastExpiry = new Date(Date.now() - 3600_000).toISOString();
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      autoReleaseSolutions: true,
      expiry: futureExpiry,
      nowMs: Number.NaN,
    }),
    false
  );
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      autoReleaseSolutions: true,
      expiry: pastExpiry,
      nowMs: Number.NaN,
    }),
    true
  );
});

test("Round 11 Fix: google-forms-export.gs allinea le 14 colonne CSV, blocca SVG e supporta 26 opzioni via Web App", () => {
  const gsPath = path.resolve(process.cwd(), "google-forms-export.gs");
  const gsCode = fs.readFileSync(gsPath, "utf8");
  const sandbox: any = {
    FormApp: {
      ItemType: {
        PAGE_BREAK: "PAGE_BREAK",
        SECTION_HEADER: "SECTION_HEADER",
        IMAGE: "IMAGE",
        VIDEO: "VIDEO",
        FILE_UPLOAD: "FILE_UPLOAD",
        MULTIPLE_CHOICE: "MULTIPLE_CHOICE",
        LIST: "LIST",
        CHECKBOX: "CHECKBOX",
        SCALE: "SCALE",
        GRID: "GRID",
        CHECKBOX_GRID: "CHECKBOX_GRID",
        TEXT: "TEXT",
        PARAGRAPH_TEXT: "PARAGRAPH_TEXT",
        DATE: "DATE",
        TIME: "TIME",
        DATETIME: "DATETIME",
        DURATION: "DURATION",
      },
    },
  };
  vm.runInNewContext(gsCode, sandbox);

  // 1. openRow produces exactly 14 aligned columns and round-trips into parseGoogleFormsImport
  const row = sandbox.openRow("Storia", "Spiega il trattato di Westfalia", 3, "Valuta chiarezza e nessi causali");
  assert.equal(row.length, 14);
  assert.equal(row[0], "aperta");
  assert.equal(row[11], ""); // Corretta column is empty
  assert.equal(row[12], "3"); // Punti column
  assert.equal(row[13], "Valuta chiarezza e nessi causali"); // Criteri column

  const headers = [
    "Tipo", "Sezione", "Domanda",
    "Opzione A", "Opzione B", "Opzione C", "Opzione D",
    "Opzione E", "Opzione F", "Opzione G", "Opzione H",
    "Corretta", "Punti", "Criteri",
  ];
  const csv = [
    headers.map((h) => sandbox.csvCell(h, ";")).join(";"),
    row.map((c: string) => sandbox.csvCell(c, ";")).join(";"),
  ].join("\r\n");
  const imported = parseGoogleFormsImport(csv);
  assert.equal(imported.examType, "Workbook");
  assert.equal(imported.openEndedCount, 1);
  const parsedExam = JSON.parse(imported.examJson);
  assert.equal(parsedExam.sections[0].title, "Storia");
  assert.equal(parsedExam.sections[0].reflectionQuestions[0].weight, 3);
  assert.equal(parsedExam.sections[0].reflectionQuestions[0].criteria, "Valuta chiarezza e nessi causali");

  // 2. SVG image MIME types are strictly blocked, raster formats allowed
  assert.equal(sandbox.normalizeSafeRasterImageMime("image/svg+xml"), "");
  assert.equal(sandbox.normalizeSafeRasterImageMime("image/svg+xml; charset=utf-8"), "");
  assert.equal(sandbox.normalizeSafeRasterImageMime("text/html"), "");
  assert.equal(sandbox.normalizeSafeRasterImageMime("image/png"), "image/png");
  assert.equal(sandbox.normalizeSafeRasterImageMime("image/jpeg; charset=binary"), "image/jpeg");
  assert.equal(sandbox.normalizeSafeRasterImageMime("image/webp"), "image/webp");

  // 3. Web App readChoiceValues supports >8 options (up to 26) and preserves correctIndex after skipping empty values
  const makeChoice = (val: string, correct: boolean) => ({
    getValue: () => val,
    isCorrectAnswer: () => correct,
  });
  const manyChoices = [
    makeChoice("", false),
    ...Array.from({ length: 12 }, (_, idx) => makeChoice(`Opzione ${idx + 1}`, idx === 10)),
  ];
  const correctIndexes: number[] = [];
  const extractedValues = sandbox.readChoiceValues(manyChoices, correctIndexes);
  assert.equal(extractedValues.length, 12);
  assert.deepEqual(Array.from(correctIndexes), [10]);

  // 4. costruisciJsonModulo degrades <2-option MC to open question
  const mockForm = {
    getTitle: () => "Modulo Test",
    getDescription: () => "",
    getPublishedUrl: () => "https://docs.google.com/forms/d/e/test/viewform",
    getItems: () => [
      {
        getId: () => 101,
        getType: () => "MULTIPLE_CHOICE",
        getTitle: () => "Domanda con una sola scelta",
        asMultipleChoiceItem: () => ({
          getChoices: () => [makeChoice("Unica opzione", true)],
        }),
      },
    ],
  };
  const payload = sandbox.costruisciJsonModulo(mockForm);
  assert.equal(payload.questions.length, 1);
  assert.equal(payload.questions[0].kind, "open");
  assert.equal(payload.questions[0].correctIndex, undefined);
});

test("Round 12 Fix: autoCorrectExamJSON supports A-Z MC letter keys, deduplicates Quiz IDs, rejects Infinity weights, and sanitizes images", () => {
  const validPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";
  const rawQuiz = JSON.stringify({
    title: "Verifica 6 Opzioni",
    multipleChoice: [
      {
        id: "dup_q",
        question: "Quale opzione è F?",
        options: ["A", "B", "C", "D", "E", "F-corretta"],
        correctIndex: "F",
        weight: "Infinity",
      },
      {
        id: "dup_q",
        question: "Seconda domanda con stesso ID",
        options: ["Sì", "No"],
        correctIndex: 1,
      },
    ],
    images: {
      dup_q: validPng,
      evil_svg: "data:image/svg+xml;base64,PHN2Zy8+",
      evil_js: "javascript:alert(1)",
    },
  });

  const res = autoCorrectExamJSON(rawQuiz);
  assert.equal(res.success, true);
  assert.equal(res.missingAnswerKeysCount, undefined);
  const quiz: any = res.correctedObj;
  assert.equal(quiz.multipleChoice.length, 2);
  assert.equal(quiz.multipleChoice[0].correctIndex, 5);
  assert.equal(quiz.multipleChoice[0].weight, undefined);
  assert.notEqual(quiz.multipleChoice[0].id, quiz.multipleChoice[1].id);
  assert.equal(quiz.images.dup_q, validPng);
  assert.equal(quiz.images.evil_svg, undefined);
  assert.equal(quiz.images.evil_js, undefined);
});

await testAsync("Round 12 Fix: compressImageSource blocks leading-whitespace SVG and unsafe schemes while preserving safe images", async () => {
  const validPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";
  assert.equal(await compressImageSource("   data:image/svg+xml;base64,PHN2Zy8+"), "");
  assert.equal(await compressImageSource("javascript:alert(1)"), "");
  assert.equal(await compressImageSource("data:text/html;base64,PHNjcmlwdD4="), "");
  assert.equal(await compressImageSource(`  ${validPng}  `), validPng);
  assert.equal(
    await compressImageSource("  https://example.org/diagram.png  "),
    "https://example.org/diagram.png"
  );
});

test("Round 12 Fix: scrubAnswersForAi scrubs legacy fib bucket alongside wbFib and oe", () => {
  const original = {
    mc: { q1: 2 },
    oe: { oe1: "Scritto da mario.rossi@scuola.it" },
    fib: { f1: "Sono Mario Rossi, email mario.rossi@scuola.it" },
    wbFib: { f2: "Contatto 333 1234567" },
  };
  const res = scrubAnswersForAi(original, {
    fullName: "Mario Rossi (3A)",
    email: "mario.rossi@scuola.it",
  });
  assert.equal(res.scrubbedAnswers.mc.q1, 2);
  assert.ok(!res.scrubbedAnswers.fib.f1.includes("mario.rossi@scuola.it"));
  assert.ok(!res.scrubbedAnswers.fib.f1.includes("Mario"));
  assert.ok(!res.scrubbedAnswers.wbFib.f2.includes("333 1234567"));
  // Non-mutating check
  assert.ok(original.fib.f1.includes("mario.rossi@scuola.it"));
  assert.ok(res.redactionsCount >= 4);
});

test("Round 12 Fix: parseLibraryBackup clamps fractional questionCount & string lengths, and createSubmissionPdfDoc guards invalid dates & unsafe images", () => {
  const longTitle = "T".repeat(360);
  const longSource = "S".repeat(180);
  const backupJson = JSON.stringify({
    items: [
      {
        title: longTitle,
        examType: "Quiz",
        source: longSource,
        questionCount: 4.7,
        examJson: JSON.stringify({
          title: "Esame",
          multipleChoice: [{ id: "q1", question: "Q1?", options: ["A", "B"], correctIndex: 0 }],
        }),
      },
    ],
  });
  const parsed = parseLibraryBackup(backupJson, "prof@scuola.it");
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].questionCount, 5);
  assert.equal(Number.isInteger(parsed[0].questionCount), true);
  assert.equal(parsed[0].title.length, 300);
  assert.equal(parsed[0].source.length, 120);

  const printedTexts: string[] = [];
  const addedImages: string[] = [];
  class MockJsPdf {
    setFont() {}
    setFontSize() {}
    setTextColor() {}
    setFillColor() {}
    setDrawColor() {}
    rect() {}
    roundedRect() {}
    line() {}
    addPage() {}
    addImage(src: string) {
      addedImages.push(src);
    }
    splitTextToSize(str: string) {
      return [str];
    }
    text(str: string) {
      printedTexts.push(String(str));
    }
  }

  const validPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";
  const sub: SavedSubmission = {
    id: "pdf_r12",
    Timestamp: "2026-11-28T10:00:00Z",
    Docente_Email: "prof@scuola.it",
    Tipo: "Quiz",
    Pin: "PIN/12",
    Nome: "Marco Neri",
    Email: "marco@scuola.it",
    Voto_Suggerito: "7",
    Convalida_Docente_At: "not-a-valid-date",
    Autovalutazione: "7",
    AntiCopia_TabSwitch: 0,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_InfractionsLog: "[]",
    Domande_Esame: JSON.stringify({
      title: "Verifica Immagini",
      multipleChoice: [
        { id: "q_ok", question: "Immagine PNG valida", options: ["A", "B"], correctIndex: 0 },
        { id: "q_svg", question: "Immagine SVG malevola", options: ["A", "B"], correctIndex: 0 },
        { id: "q_url", question: "Immagine remota HTTPS", options: ["A", "B"], correctIndex: 0 },
      ],
      images: {
        q_ok: validPng,
        q_svg: "data:image/svg+xml;base64,PHN2Zy8+",
        q_url: "https://example.org/pic.png",
      },
    }),
    Risposte_Studente: JSON.stringify({ mc: { q_ok: 0, q_svg: 0, q_url: 0 } }),
    Full_Evaluation: JSON.stringify({}),
  };

  createSubmissionPdfDoc(sub, MockJsPdf);
  const joined = printedTexts.join("\n");
  assert.ok(!joined.includes("Invalid Date"), "Must not render Invalid Date on malformed Convalida_Docente_At");
  assert.ok(joined.includes("Convalida docente: data registrata"));
  assert.deepEqual(addedImages, [validPng]);
});

test("Round 13 Fix: computeGradeBreakdown honors comma-decimal subjective scores (7,5 -> 7.5)", () => {
  const examData = {
    title: "Verifica Storia",
    multipleChoice: [
      { id: "mc1", question: "Anno?", options: ["1861", "1946"], correctIndex: 0 },
    ],
    openEnded: [
      { id: "oe1", question: "Spiega il Risorgimento." },
    ],
  };
  const breakdown = computeGradeBreakdown({
    tipo: "Quiz",
    examData,
    answers: { mc: { mc1: 0 }, oe: { oe1: "Risposta completa e articolata sul processo unitario." } },
    evaluation: {
      openEndedDetails: [{ questionId: "oe1", score: "7,5", feedback: "Buona analisi." }],
    },
  });
  assert.equal(breakdown.subjectivePart?.averageScore, 7.5);
  assert.equal(breakdown.subjectivePart?.items[0]?.score, 7.5);
  assert.ok(breakdown.finalNumeric > 7.5, "Weighted grade should combine 10/10 objective and 7.5/10 subjective");
});

test("Round 13 Fix: extractBreakdownFromSubmission & getPendingSubjectiveCount accept alternate id/questionId keys", () => {
  const quizSub = {
    Tipo: "Quiz",
    Domande_Esame: JSON.stringify({
      openEnded: [{ id: "oe1", question: "Definisci l'entropia." }],
    }),
    Risposte_Studente: JSON.stringify({
      oe: { oe1: "Misura del disordine termodinamico di un sistema isolato." },
    }),
    Full_Evaluation: JSON.stringify({
      openEndedDetails: [{ id: "oe1", score: "8,5", feedback: "Chiaro." }],
    }),
  };
  assert.equal(getPendingSubjectiveCount(quizSub), 0);
  const quizBreakdown = extractBreakdownFromSubmission(quizSub);
  assert.equal(Boolean(quizBreakdown.isEvaluationHeld), false);
  assert.equal(quizBreakdown.finalNumeric, 8.5);

  const wbSub = {
    Tipo: "Workbook",
    Domande_Esame: JSON.stringify({
      sections: [{ reflectionQuestions: [{ id: "rq1", question: "Rifletti sul testo." }] }],
    }),
    Risposte_Studente: JSON.stringify({
      wbRq: { rq1: "La tesi centrale evidenzia il nesso tra causa ed effetto." },
    }),
    Full_Evaluation: JSON.stringify({
      reflectionDetails: [{ questionId: "rq1", score: 7, feedback: "Adeguato." }],
    }),
  };
  assert.equal(getPendingSubjectiveCount(wbSub), 0);
  const wbBreakdown = extractBreakdownFromSubmission(wbSub);
  assert.equal(Boolean(wbBreakdown.isEvaluationHeld), false);
  assert.equal(wbBreakdown.finalNumeric, 7);
});

test("Round 13 Fix: sanitizeAiHtml strips nested dangerous tag reconstructions iteratively", () => {
  const nestedScript = "<p>Sicuro</p><scr<script></script>ipt>alert(1)</script><p>Fine</p>";
  const cleanedScript = sanitizeAiHtml(nestedScript);
  assert.ok(!cleanedScript.includes("script"), "No script tag should remain");
  assert.ok(!cleanedScript.includes("alert(1)"), "Reconstructed script body must be removed");
  assert.ok(cleanedScript.includes("<p>Sicuro</p>") && cleanedScript.includes("<p>Fine</p>"));

  const nestedStyle = "<st<style></style>yle>body{display:none}</style><strong>Testo</strong>";
  const cleanedStyle = sanitizeAiHtml(nestedStyle);
  assert.ok(!cleanedStyle.includes("display:none"));
  assert.ok(cleanedStyle.includes("<strong>Testo</strong>"));
});

test("Round 13 Fix: extractFibExpected resolves bracket-only FIB items without separate answer field", () => {
  const fibItem = { id: "f1", sentence: "La capitale d'Italia è [Roma]." };
  const expected = extractFibExpected(fibItem);
  assert.equal(expected, "Roma");
  assert.equal(isFibAnswerCorrect("roma", expected, fibItem.sentence), true);
  assert.equal(isFibAnswerCorrect("Milano", expected, fibItem.sentence), false);
});

test("Round 15 Fix: createSubmissionPdfDoc oscura Piano_Recupero con deferredSolutionsLocked e risolve alias FIB expected", () => {
  const capturedTexts: string[] = [];
  class FakeJsPdf {
    setFillColor() {}
    setTextColor() {}
    setDrawColor() {}
    setFont() {}
    setFontSize() {}
    rect() {}
    roundedRect() {}
    line() {}
    addPage() {}
    addImage() {}
    splitTextToSize(text: string) {
      return [String(text)];
    }
    text(value: string | string[]) {
      if (Array.isArray(value)) capturedTexts.push(...value.map(String));
      else capturedTexts.push(String(value));
    }
  }

  const sub: SavedSubmission = {
    id: "r15_pdf_1",
    Timestamp: "2026-11-28T10:00:00.000Z",
    Docente_Email: "prof@scuola.it",
    Tipo: "Workbook",
    Pin: "PIN15",
    Classe: "4A",
    Nome: "Lucia Bianchi",
    Email: "lucia@scuola.it",
    Voto_Suggerito: "6.5",
    Autovalutazione: "7",
    Errori_Principali: "Errore su fotosintesi.",
    Piano_Recupero: "SEGRETO_PIANO_RECUPERO_RIPASSO_CLOROFILLA",
    AntiCopia_TabSwitch: 0,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_InfractionsLog: "[]",
    Domande_Esame: JSON.stringify({
      title: "Biologia",
      sections: [
        {
          title: "Cellula",
          fillInTheBlank: [{ id: "f1", sentence: "Il pigmento verde è la ____.", expected: "clorofilla" }],
        },
      ],
    }),
    Risposte_Studente: JSON.stringify({ wbFib: { f1: "clorofilla" } }),
    Full_Evaluation: JSON.stringify({ evaluationMode: "full" }),
  };

  createSubmissionPdfDoc(sub, FakeJsPdf as any, { deferredSolutionsLocked: true });
  const lockedDump = capturedTexts.join("\n");
  assert.ok(!lockedDump.includes("SEGRETO_PIANO_RECUPERO_RIPASSO_CLOROFILLA"), "Piano_Recupero must be hidden when deferredSolutionsLocked=true");
  assert.ok(!lockedDump.includes("Soluzioni ammesse: clorofilla"), "FIB solution must stay protected while locked");

  capturedTexts.length = 0;
  createSubmissionPdfDoc(sub, FakeJsPdf as any, { deferredSolutionsLocked: false });
  const unlockedDump = capturedTexts.join("\n");
  assert.ok(unlockedDump.includes("SEGRETO_PIANO_RECUPERO_RIPASSO_CLOROFILLA"), "Piano_Recupero should appear when unlocked");
  assert.ok(unlockedDump.includes("Soluzioni ammesse: clorofilla"), "FIB expected alias should be resolved via extractFibExpected");
});

test("Round 15 Fix: normalizeLinkedFormPayload rifiuta sourceUrl non HTTPS e parseFormHtml ignora immagini http://", () => {
  const payloadBad = normalizeLinkedFormPayload({
    title: "Test Sicurezza",
    sourceUrl: "javascript:alert(1)",
    questions: [{ id: "q1", kind: "open", question: "Domanda?" }],
  });
  assert.ok(payloadBad);
  assert.equal(payloadBad.sourceUrl, "");

  const payloadHttp = normalizeLinkedFormPayload({
    title: "Test HTTP",
    sourceUrl: "http://docs.google.com/forms/d/123/viewform",
    questions: [{ id: "q1", kind: "open", question: "Domanda?" }],
  });
  assert.ok(payloadHttp);
  assert.equal(payloadHttp.sourceUrl, "");

  const payloadHttps = normalizeLinkedFormPayload({
    title: "Test HTTPS",
    sourceUrl: "https://docs.google.com/forms/d/123/viewform",
    questions: [{ id: "q1", kind: "open", question: "Domanda?" }],
  });
  assert.ok(payloadHttps);
  assert.equal(payloadHttps.sourceUrl, "https://docs.google.com/forms/d/123/viewform");

  // parseFormHtml should skip an http:// image URL and pick a subsequent https:// image URL
  const fbLoad = [
    null,
    [
      "Descrizione",
      [
        [
          101,
          "Osserva l'immagine",
          null,
          2,
          [[1001, [["A"], ["B"]], 0]],
          null,
          "http://insecure.example.com/diagram.png",
          "https://lh3.googleusercontent.com/valid-diagram.png",
        ],
      ],
      null,
      null,
      null,
      null,
      null,
      null,
      "Modulo Immagini",
    ],
  ];
  const fakeHtml = `<script>var FB_PUBLIC_LOAD_DATA_ = ${JSON.stringify(fbLoad)};</script>`;
  const parsed = parseFormHtml(fakeHtml, "https://docs.google.com/forms/d/e/123/viewform");
  assert.equal(parsed.questions.length, 1);
  assert.equal(parsed.questions[0].image, "https://lh3.googleusercontent.com/valid-diagram.png");
});

test("Round 15 Fix: parseGoogleFormsImport (Workbook) preserva la risposta attesa nei criteri di riflessione", () => {
  const csv = [
    "Tipo;Domanda;Risposta;Sezione",
    "aperta;Spiega il principio di Archimede.;Un corpo immerso riceve una spinta verso l'alto pari al peso del fluido spostato.;Fisica",
  ].join("\n");
  const res = parseGoogleFormsImport(csv, { fallbackTitle: "Workbook Fisica" });
  assert.equal(res.examType, "Workbook");
  const exam = JSON.parse(res.examJson);
  assert.equal(exam.sections.length, 1);
  assert.equal(exam.sections[0].reflectionQuestions.length, 1);
  assert.equal(
    exam.sections[0].reflectionQuestions[0].criteria,
    "Risposta attesa: Un corpo immerso riceve una spinta verso l'alto pari al peso del fluido spostato."
  );
});

test("Round 15 Fix: examAnalytics ed extractReusableExamFromSubmissions supportano FIB con alias expected/solution", () => {
  const examWithAlias = {
    title: "Chimica",
    sections: [
      {
        title: "Elementi",
        fillInTheBlank: [
          { id: "f1", sentence: "Il simbolo dell'oro è ____.", expected: "Au" },
          { id: "f2", sentence: "Il simbolo dell'argento è ____.", solution: "Ag" },
        ],
      },
    ],
  };
  const sub: SavedSubmission = {
    id: "r15_fib_1",
    Timestamp: "2026-11-28T11:00:00.000Z",
    Docente_Email: "prof@scuola.it",
    Tipo: "Workbook",
    Pin: "CHIM1",
    Classe: "3B",
    Nome: "Marco Neri",
    Email: "marco@scuola.it",
    Voto_Suggerito: "10",
    Autovalutazione: "9",
    AntiCopia_TabSwitch: 0,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_InfractionsLog: "[]",
    Domande_Esame: JSON.stringify(examWithAlias),
    Risposte_Studente: JSON.stringify({ wbFib: { f1: "Au", f2: "Ag" } }),
    Full_Evaluation: JSON.stringify({ evaluationMode: "full" }),
  };

  const analysis = computeExamItemAnalysis([sub]);
  assert.equal(analysis.fibStats.length, 2);
  assert.equal(analysis.fibStats[0].expectedAnswer, "Au");
  assert.equal(analysis.fibStats[0].accuracyPercent, 100);
  assert.equal(analysis.fibStats[1].expectedAnswer, "Ag");
  assert.equal(analysis.fibStats[1].accuracyPercent, 100);

  const matrix = buildExamOutcomeMatrix([sub]);
  assert.equal(matrix.rows[0].cells[0].status, "correct");
  assert.equal(matrix.rows[0].cells[1].status, "correct");

  const reusable = extractReusableExamFromSubmissions([sub]);
  assert.ok(reusable !== null, "extractReusableExamFromSubmissions should accept FIB items with expected/solution aliases");

  const audit = validateExamKeysForLaunch(examWithAlias);
  assert.equal(audit.valid, true, "validateExamKeysForLaunch should accept FIB expected/solution aliases");

  const { sanitizedExam, answerKey } = stripExamAnswers(examWithAlias);
  assert.equal(answerKey.fib.f1, "Au");
  assert.equal(answerKey.fib.f2, "Ag");
  assert.equal("expected" in sanitizedExam.sections[0].fillInTheBlank[0], false);
  assert.equal("solution" in sanitizedExam.sections[0].fillInTheBlank[1], false);
});

test("Round 16 Fix: normalizeExamStructure elimina openEnded alla radice del Workbook dopo migrazione (zero duplicazione)", () => {
  const wb: any = {
    title: "Workbook Misto",
    sections: [
      {
        title: "Sezione 1",
        sintesi: "Intro",
        fillInTheBlank: [{ id: "f1", sentence: "La capitale è [Roma].", answer: "" }],
        reflectionQuestions: [{ id: "r1", question: "Riflessione esistente" }],
      },
    ],
    openEnded: [{ id: "oe_root", question: "Domanda aperta alla radice", weight: 2, criteria: "Chiarezza" }],
  };
  normalizeExamStructure(wb);
  assert.equal("openEnded" in wb, false, "root openEnded must be deleted after migration to last section");
  assert.equal(wb.sections[0].reflectionQuestions.length, 2);
  assert.equal(wb.sections[0].reflectionQuestions[1].id, "oe_root");
  assert.equal(wb.sections[0].reflectionQuestions[1].weight, 2);
  assert.equal(countLibraryQuestions(wb).count, 3, "countLibraryQuestions must count 1 FIB + 2 reflections = 3 without double counting");
});

test("Round 16 Fix: autoCorrectExamJSON priorita match testo opzione rispetto a lettera A-Z + alias FIB e Workbook MC", () => {
  const chemQuizRaw = JSON.stringify({
    title: "Chimica Simboli",
    domande: [
      {
        domanda: "Qual è il simbolo del carbonio?",
        opzioni: ["C", "O", "H", "N"],
        correctAnswer: "C",
      },
      {
        domanda: "Capitale d'Italia?",
        opzioni: ["Parigi", "Roma", "Madrid"],
        rispostaCorretta: "B",
      },
    ],
  });
  const quizRepaired = autoCorrectExamJSON(chemQuizRaw);
  assert.equal(quizRepaired.success, true);
  const mc = (quizRepaired.correctedObj as any).multipleChoice;
  assert.equal(mc[0].correctIndex, 0, "Single-letter option 'C' at index 0 must match exact text before letter-shorthand C->2");
  assert.equal(mc[1].correctIndex, 1, "Letter shorthand 'B' still maps to index 1 when not matching option text");

  const wbRaw = JSON.stringify({
    title: "Workbook Alias",
    multipleChoice: [
      {
        domanda: "Simbolo ossigeno?",
        opzioni: ["O", "C", "N"],
        correctAnswer: "O",
      },
    ],
    fillInTheBlank: [
      { sentence: "L'acqua ha formula ____.", expected: ["H2O", "acqua"] },
    ],
    sections: [
      {
        title: "Sezione A",
        fillInTheBlank: [
          { sentence: "Il simbolo del sodio è ____.", solution: "Na" },
        ],
        multipleChoice: [
          {
            question: "Simbolo azoto?",
            options: ["N", "H", "O"],
            correctAnswer: "N",
          },
        ],
        reflectionQuestions: [{ question: "Spiega la tavola periodica." }],
      },
    ],
  });
  const wbRepaired = autoCorrectExamJSON(wbRaw);
  assert.equal(wbRepaired.success, true);
  assert.equal(wbRepaired.missingAnswerKeysCount ?? 0, 0);
  const wbObj: any = wbRepaired.correctedObj;
  assert.equal(wbObj.multipleChoice[0].correctIndex, 0);
  assert.equal(wbObj.fillInTheBlank[0].answer, "H2O | acqua");
  assert.equal("expected" in wbObj.fillInTheBlank[0], false);
  assert.equal(wbObj.sections[0].fillInTheBlank[0].answer, "Na");
  assert.equal("solution" in wbObj.sections[0].fillInTheBlank[0], false);
  assert.equal(wbObj.sections[0].multipleChoice[0].correctIndex, 0);

  const directFib: any = { sentence: "Il [ferro] è un metallo.", correctAnswer: "ferro" };
  sanitizeFibQuestion(directFib);
  assert.equal(directFib.answer, "ferro");
  assert.equal(directFib.sentence, "Il ________ è un metallo.");
  assert.equal("correctAnswer" in directFib, false);
});

test("Round 16 Fix: normalizeQuestionImage blocca schemi pericolosi/SVG e getPendingSubjectiveCount rileva consegne incomplete", () => {
  assert.equal(normalizeQuestionImage("data:image/svg+xml;base64,PHN2Zz4="), "");
  assert.equal(normalizeQuestionImage("javascript:alert(1)"), "");
  assert.equal(normalizeQuestionImage("http://example.com/a.png"), "");
  assert.equal(
    normalizeQuestionImage("https://lh3.googleusercontent.com/test.png"),
    "https://lh3.googleusercontent.com/test.png"
  );

  const legacyPendingSub: any = {
    Tipo: "Quiz",
    Voto_Suggerito: "5.75",
    Domande_Esame: JSON.stringify({
      title: "Quiz Misto",
      multipleChoice: [
        { id: "m1", question: "Q1", options: ["A", "B"], correctIndex: 0 },
        { id: "m2", question: "Q2", options: ["A", "B"], correctIndex: 1 },
      ],
      openEnded: [{ id: "o1", question: "Spiega" }],
    }),
    Risposte_Studente: JSON.stringify({ mc: { m1: 0, m2: 1 }, oe: { o1: "Risposta completa dello studente." } }),
    Full_Evaluation: JSON.stringify({ openEndedDetails: [] }),
  };
  assert.equal(getPendingSubjectiveCount(legacyPendingSub), 1);
  assert.equal(isEvaluationPending({ evaluationMode: "pending" }), true);
  assert.equal(isEvaluationPending({ requiresManualReview: true }), true);
});

test("Round 18 Fix: matchesNumericGradeBand, computeGradeDistribution (nvCount/bucket keys) e ID numerico 0 in analytics", () => {
  assert.equal(matchesNumericGradeBand(NaN, "nv"), true);
  assert.equal(matchesNumericGradeBand(7.5, "nv"), false);
  assert.equal(matchesNumericGradeBand(4.25, "lt45"), true);
  assert.equal(matchesNumericGradeBand(4.5, "b45_59"), true);
  assert.equal(matchesNumericGradeBand(5.75, "b45_59"), true);
  assert.equal(matchesNumericGradeBand(6.0, "b60_69"), true);
  assert.equal(matchesNumericGradeBand(6.75, "b60_69"), true);
  assert.equal(matchesNumericGradeBand(7.0, "b70_79"), true);
  assert.equal(matchesNumericGradeBand(7.75, "b70_79"), true);
  assert.equal(matchesNumericGradeBand(8.0, "b80_105"), true);
  assert.equal(matchesNumericGradeBand(10, "b80_105"), true);

  const examWithIdZero = JSON.stringify({
    title: "Verifica ID 0",
    multipleChoice: [{ id: 0, question: "Prima domanda", options: ["A", "B"], correctIndex: 1 }],
    fillInTheBlank: [{ id: 0, sentence: "La capitale è ________.", answer: "Roma" }],
  });

  const subs: SavedSubmission[] = [
    {
      id: "s1",
      Timestamp: "2026-11-28T09:00:00Z",
      Nome: "Alice",
      Email: "alice@scuola.it",
      Docente_Email: "prof@scuola.it",
      Tipo: "Quiz",
      Autovalutazione: "8",
      Voto_Suggerito: "8.5",
      AntiCopia_TabSwitch: 0,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_InfractionsLog: "[]",
      Domande_Esame: examWithIdZero,
      Risposte_Studente: JSON.stringify({ mc: { "0": 1 }, fib: { "0": "Roma" } }),
      Full_Evaluation: JSON.stringify({}),
    },
    {
      id: "s2",
      Timestamp: "2026-11-28T09:05:00Z",
      Nome: "Bruno",
      Email: "bruno@scuola.it",
      Docente_Email: "prof@scuola.it",
      Tipo: "Quiz",
      Autovalutazione: "6",
      Voto_Suggerito: "N.V.",
      AntiCopia_TabSwitch: 0,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_InfractionsLog: "[]",
      Domande_Esame: examWithIdZero,
      Risposte_Studente: JSON.stringify({ mc: { "0": 0 }, fib: { "0": "Milano" } }),
      Full_Evaluation: JSON.stringify({ evaluationMode: "pending" }),
    },
  ];

  const dist = computeGradeDistribution(subs);
  assert.equal(dist.gradedCount, 1);
  assert.equal(dist.nvCount, 1);
  assert.deepEqual(
    dist.buckets.map((b) => b.key),
    ["lt45", "b45_59", "b60_69", "b70_79", "b80_105", "nv"]
  );

  const itemStats = computeExamItemAnalysis(subs);
  assert.equal(itemStats.mcStats[0].id, "0");
  assert.equal(itemStats.mcStats[0].correctCount, 1);
  assert.equal(itemStats.fibStats[0].id, "0");
  assert.equal(itemStats.fibStats[0].correctCount, 1);

  const matrix = buildExamOutcomeMatrix(subs);
  assert.equal(matrix.columns[0].key, "mc:0");
  assert.equal(matrix.columns[1].key, "fib:0");
  assert.equal(matrix.rows[0].cells[0].status, "correct");
  assert.equal(matrix.rows[0].cells[1].status, "correct");
  assert.equal(matrix.rows[1].cells[0].status, "wrong");
  assert.equal(matrix.rows[1].cells[1].status, "wrong");
  assert.equal(matchesNumericGradeBand(matrix.rows[0].numericGrade, "b80_105"), true);
  assert.equal(matchesNumericGradeBand(matrix.rows[1].numericGrade, "nv"), true);
});

test("Round 18 Fix: applyFormDataAnswerKey preserva punteggi e risposte brevi attese anche su moduli senza crocette", () => {
  const openOnlyForm = {
    title: "Verifica Aperta",
    sourceUrl: "https://docs.google.com/forms/d/e/1FAIpQLScTest/viewform",
    questions: [
      { id: "101", question: "Definisci la fotosintesi", kind: "open" as const, options: [], required: false },
      { id: "102", question: "Valuta la tua sicurezza", kind: "scale" as const, options: [], required: false },
    ],
    skipped: [],
    warnings: [],
  };
  const apiForm = {
    info: { title: "Verifica Aperta" },
    items: [
      {
        itemId: "101",
        title: "Definisci la fotosintesi",
        questionItem: {
          question: {
            questionId: "101",
            textQuestion: { paragraph: false },
            grading: {
              pointValue: 3,
              correctAnswers: { answers: [{ value: "Processo clorofilliano" }] },
            },
          },
        },
      },
      {
        itemId: "102",
        title: "Valuta la tua sicurezza",
        questionItem: {
          question: {
            questionId: "102",
            scaleQuestion: { low: 1, high: 5 },
            grading: { pointValue: 2 },
          },
        },
      },
    ],
  };

  const merged = applyFormDataAnswerKey(openOnlyForm, apiForm, "api");
  assert.equal(merged.questions[0].points, 3);
  assert.match(merged.questions[0].note || "", /Processo clorofilliano/);
  assert.equal(merged.questions[1].points, 2);
});

test("Round 18 Fix: evaluateMcSelection, examPreview e stripExamAnswers gestiscono e rimuovono gli alias chiave MC", () => {
  const aliasExam = {
    title: "Quiz Alias",
    multipleChoice: [
      { id: "q1", question: "2+2?", options: ["3", "4", "5", "6"], correctAnswer: "B" },
      { id: "q2", question: "3+3?", options: ["5", "6", "7", "8"], answer: 1 },
      { id: "q3", question: "Capitale?", options: ["Milano", "Roma", "Napoli", "Torino"], solution: "Roma" },
    ],
  };
  assert.equal(evaluateMcSelection(aliasExam.multipleChoice[0], 1).correctIndex, 1);
  assert.equal(evaluateMcSelection(aliasExam.multipleChoice[1], 1).isCorrect, true);
  assert.equal(evaluateMcSelection(aliasExam.multipleChoice[2], 1).correctIndex, 1);

  const summary = buildExamPreviewSummary(aliasExam);
  assert.equal(summary.besReducedMcCount, 3);

  const reusable = extractReusableExamFromSubmissions([
    {
      id: "sub_alias",
      Timestamp: "2026-11-28T09:10:00Z",
      Nome: "Test",
      Email: "test@scuola.it",
      Docente_Email: "prof@scuola.it",
      Tipo: "Quiz",
      Autovalutazione: "9",
      Voto_Suggerito: "10",
      AntiCopia_TabSwitch: 0,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_InfractionsLog: "[]",
      Domande_Esame: JSON.stringify(aliasExam),
      Risposte_Studente: "{}",
      Full_Evaluation: "{}",
    },
  ]);
  assert.ok(reusable !== null);
  assert.equal(reusable?.title, "Quiz Alias");

  // Security check: stripExamAnswers must extract all MC alias keys and remove them from sanitizedExam
  const { sanitizedExam, answerKey } = stripExamAnswers(aliasExam);
  assert.deepEqual(answerKey.mc, { q1: 1, q2: 1, q3: 1 });
  for (const sq of sanitizedExam.multipleChoice) {
    assert.equal("correctIndex" in sq, false);
    assert.equal("correctAnswer" in sq, false);
    assert.equal("answer" in sq, false);
    assert.equal("solution" in sq, false);
    assert.equal("correctOption" in sq, false);
  }
});

test("Round 19 Fix: parseLibraryBackup limita questionCount a 5000 e ripulisce i completamenti [risposta]", () => {
  const backupJson = JSON.stringify({
    items: [
      {
        title: "Verifica enorme",
        examType: "Quiz",
        questionCount: 999999999,
        examJson: JSON.stringify({
          title: "Verifica enorme",
          multipleChoice: [{ id: "q1", question: "1+1?", options: ["1", "2"], correctIndex: 1 }],
        }),
      },
      {
        title: "Workbook backup",
        examType: "Workbook",
        examJson: JSON.stringify({
          title: "Workbook backup",
          sections: [
            {
              title: "Sezione 1",
              sintesi: "Testo",
              fillInTheBlank: [{ id: "f1", sentence: "La capitale d'Italia è [Roma].", answer: "" }],
              reflectionQuestions: [],
            },
          ],
        }),
      },
    ],
  });
  const parsedBackup = parseLibraryBackup(backupJson, "prof@scuola.it");
  assert.equal(parsedBackup.length, 2);
  assert.equal(parsedBackup[0].questionCount, 5000);
  const parsedWb = JSON.parse(parsedBackup[1].examJson);
  assert.equal(parsedWb.sections[0].fillInTheBlank[0].sentence, "La capitale d'Italia è ________.");
  assert.equal(parsedWb.sections[0].fillInTheBlank[0].answer, "Roma");
});

test("Round 19 Fix: normalizeExamStructure risolve opzioni a lettera singola e alias MC prima dello shorthand A..Z", () => {
  const exam: any = {
    title: "Chimica",
    multipleChoice: [
      { id: "mc1", question: "Simbolo del Carbonio?", options: ["C", "O", "H", "N"], correctIndex: "C" },
      { id: "mc2", question: "Simbolo dell'Ossigeno?", options: ["C", "O", "H", "N"], solution: "O" },
      { id: "mc3", question: "Simbolo dell'Azoto?", options: ["C", "O", "H", "N"], correctOption: "N" },
    ],
  };
  normalizeExamStructure(exam);
  assert.equal(exam.multipleChoice[0].correctIndex, 0);
  assert.equal(exam.multipleChoice[1].correctIndex, 1);
  assert.equal(exam.multipleChoice[2].correctIndex, 3);
});

test("Round 19 Fix: autoCorrectExamJSON preserva ID numerico 0 e risolve alias solution/correctOption", () => {
  const quizRes = autoCorrectExamJSON(
    JSON.stringify({
      title: "Quiz ID Zero",
      multipleChoice: [
        { id: 0, question: "Prima domanda?", options: ["No", "Sì"], solution: "Sì" },
      ],
      openEnded: [
        { id: 0, question: "Domanda aperta zero" },
      ],
    })
  );
  assert.equal(quizRes.success, true);
  assert.equal((quizRes.correctedObj as any).multipleChoice[0].id, "0");
  assert.equal((quizRes.correctedObj as any).multipleChoice[0].correctIndex, 1);
  assert.equal((quizRes.correctedObj as any).openEnded[0].id, "0");
  assert.equal(quizRes.missingAnswerKeysCount, undefined);
});

test("Round 20 Fix: buildElectronicRegisterCsv (standard) mantiene Originale IA = N.V. quando il docente sovrascrive una consegna pending", () => {
  const pendingSub = {
    id: "sub_r20_pending",
    Timestamp: "2026-05-01T10:00:00.000Z",
    Tipo: "Quiz",
    Pin: "R20P",
    Nome: "Luca Bianchi",
    Email: "luca@scuola.it",
    Classe: "3B",
    Session_Titolo: "Verifica Storia",
    Voto_Suggerito: "7",
    Full_Evaluation: JSON.stringify({
      evaluationMode: "pending",
      requiresManualReview: true,
      suggestedGrade: "N.V.",
    }),
  } as unknown as SavedSubmission;

  const csv = buildElectronicRegisterCsv([pendingSub], {
    preset: "standard",
    roundingMode: "halves",
    blindMode: false,
    gradeOverrides: { sub_r20_pending: "8" },
  });
  const lines = csv.replace(/^\uFEFF/, "").trim().split("\r\n");
  assert.equal(lines.length, 2);
  const headers = lines[0].split(";").map((v) => v.replace(/^"|"$/g, ""));
  const values = lines[1].split(";").map((v) => v.replace(/^"|"$/g, ""));
  const idxVoto = headers.indexOf("Voto Decimale");
  const idxOrig = headers.indexOf("Originale IA");
  assert.ok(idxVoto >= 0 && idxOrig >= 0);
  assert.equal(values[idxVoto], "8");
  assert.equal(values[idxOrig], "N.V.");
});

test("Round 20 Fix: parseTranscriptFile scarta code point surrogati UTF-16 isolati (0xD800-0xDFFF)", () => {
  const srt = [
    "1",
    "00:00:01,000 --> 00:00:03,000",
    "Testo&#55296;con&#xd800;surrogati&#xDFFF;isolati e valido &#x00E8; ok",
    "",
  ].join("\n");
  const res = parseTranscriptFile("lezione.srt", srt);
  assert.equal(res.format, "srt");
  assert.ok(!/[\uD800-\uDFFF]/.test(res.text), "Non devono essere presenti surrogati UTF-16 isolati");
  assert.ok(res.text.includes("valido è ok"));
});

test("Round 21 Fix: consegna pending convalidata manualmente dal docente usa il voto ufficiale in CSV, medie classe, distribuzione e matrice", () => {
  const basePending = {
    id: "sub_r21_validated",
    Timestamp: "2026-05-02T10:00:00.000Z",
    Tipo: "Quiz",
    Pin: "R21V",
    Nome: "Giulia Verdi",
    Email: "giulia@scuola.it",
    Classe: "4A",
    Session_Titolo: "Verifica Filosofia",
    Domande_Esame: JSON.stringify({
      title: "Verifica Filosofia",
      multipleChoice: [{ id: "mc1", question: "Q1?", options: ["A", "B"], correctIndex: 0 }],
      openEnded: [{ id: "oe1", question: "Spiega Kant." }],
    }),
    Risposte_Studente: JSON.stringify({
      mc: { mc1: 0 },
      oe: { oe1: "Kant analizza le condizioni di possibilità della conoscenza." },
    }),
    Full_Evaluation: JSON.stringify({
      evaluationMode: "pending",
      requiresManualReview: true,
      suggestedGrade: "N.V.",
      openEndedDetails: [],
    }),
  } as unknown as SavedSubmission;

  // 1. Unvalidated pending with stale numeric grade -> still pending
  const unvalidatedStale = { ...basePending, Voto_Suggerito: "7" };
  assert.equal(hasTeacherValidatedGrade(unvalidatedStale), false);
  assert.equal(isSubmissionPendingGrade(unvalidatedStale), true);

  // 2. Validated flag but still N.V. -> still pending
  const validatedStillNv = {
    ...basePending,
    Voto_Suggerito: "N.V.",
    Convalida_Docente_At: "2026-05-02T11:00:00.000Z",
  };
  assert.equal(hasTeacherValidatedGrade(validatedStillNv), false);
  assert.equal(isSubmissionPendingGrade(validatedStillNv), true);

  // 3. Teacher manually graded & validated -> NO LONGER pending anywhere
  const teacherGraded: SavedSubmission = {
    ...basePending,
    Voto_Suggerito: "7½",
    Voto_Originale_IA: "N.V.",
    Convalida_Docente_At: "2026-05-02T11:15:00.000Z",
    Convalida_Docente_Email: "prof@scuola.it",
  };
  assert.equal(hasTeacherValidatedGrade(teacherGraded), true);
  assert.equal(isSubmissionPendingGrade(teacherGraded), false);

  // Electronic register CSV (standard + onlyValidated) exports 7,5 and preserves Originale IA = N.V.
  const csv = buildElectronicRegisterCsv([teacherGraded], {
    preset: "standard",
    roundingMode: "halves",
    blindMode: false,
    onlyValidated: true,
  });
  const lines = csv.replace(/^\uFEFF/, "").trim().split("\r\n");
  assert.equal(lines.length, 2);
  const headers = lines[0].split(";").map((v) => v.replace(/^"|"$/g, ""));
  const values = lines[1].split(";").map((v) => v.replace(/^"|"$/g, ""));
  assert.equal(values[headers.indexOf("Voto Decimale")], "7,5");
  assert.equal(values[headers.indexOf("Voto Italiano")], "7.5 (7½)");
  assert.equal(values[headers.indexOf("Originale IA")], "N.V.");

  // Class summary counts the teacher-validated grade (7.5)
  const classSummaries = buildClassSummaries([teacherGraded]);
  assert.equal(classSummaries.length, 1);
  assert.equal(classSummaries[0].passedCount, 1);
  assert.equal(classSummaries[0].averageGradeNumber, 7.5);

  // Grade distribution places it in 7.0-7.9, NOT nv
  const dist = computeGradeDistribution([teacherGraded]);
  assert.equal(dist.gradedCount, 1);
  assert.equal(dist.nvCount, 0);

  // Outcome matrix shows 7½ and numericGrade 7.5
  const matrix = buildExamOutcomeMatrix([teacherGraded]);
  assert.equal(matrix.rows[0].finalGrade, "7½");
  assert.equal(matrix.rows[0].numericGrade, 7.5);
});

test("speechUtils: prepareTextForSpeech pulisce markdown, HTML, entità, spazi da completare e simboli matematici", () => {
  const cleaned = prepareTextForSpeech(
    "### Domanda 1\nCompleta: **La capitale** è _____ e [___].\nNota: 2 × 3 ≠ 7 → falso."
  );
  assert.equal(cleaned.includes("###"), false);
  assert.equal(cleaned.includes("**"), false);
  assert.equal(cleaned.includes("_____"), false);
  assert.equal(cleaned.includes("[___]"), false);
  assert.equal(cleaned.includes("spazio da completare"), true);
  assert.equal(cleaned.includes("2 per 3 diverso da 7 diventa falso"), true);

  const htmlCleaned = prepareTextForSpeech(
    "<p>Formula <b>H<sub>2</sub>O</b> &amp; temperatura 20&deg;C<br/>Perch&eacute; &egrave; importante?</p>"
  );
  assert.equal(htmlCleaned.includes("<"), false);
  assert.equal(htmlCleaned.includes("&amp;"), false);
  assert.equal(htmlCleaned.includes("&eacute;"), false);
  assert.equal(htmlCleaned.includes("H 2 O"), true);
  assert.equal(htmlCleaned.includes("Perché è importante?"), true);

  // Truncates gracefully at sentence boundary when exceeding maxChars
  const longText = `${"Prima frase chiara e completa. ".repeat(20)}Ultima parte lunghissima.`;
  const shortCleaned = prepareTextForSpeech(longText, 120);
  assert.ok(shortCleaned.length <= 120);
  assert.ok(shortCleaned.endsWith("."));

  assert.equal(prepareTextForSpeech("   ...   "), "");
});

test("speechUtils: pickBestItalianSpeechVoice preferisce voci italiane neurali/naturali rispetto a voci robotiche o straniere", () => {
  const picked1 = pickBestItalianSpeechVoice([
    { name: "English US Natural", lang: "en-US", localService: false },
    { name: "eSpeak Italian", lang: "it-IT", localService: true },
    { name: "Microsoft Elsa Online (Natural) - Italian (Italy)", lang: "it-IT", localService: false },
    { name: "Alice", lang: "it-IT", localService: true },
  ]);
  assert.equal(picked1?.name, "Microsoft Elsa Online (Natural) - Italian (Italy)");

  const picked2 = pickBestItalianSpeechVoice([
    { name: "Italian Compact", lang: "it-IT", localService: true },
    { name: "Google italiano", lang: "it-IT", localService: false },
  ]);
  assert.equal(picked2?.name, "Google italiano");

  const none = pickBestItalianSpeechVoice([
    { name: "English UK", lang: "en-GB", localService: true },
  ]);
  assert.equal(none, null);
});

test("pdfExport: sanitizePdfText converte ellissi Unicode, rimuove spazi invisibili, normalizza simboli matematici e intestazioni Markdown", () => {
  const input = "### Diagnosi\u200B delle difficolt\u00e0\u2026 x \u2260 y \u2248 3 \u2014 nota\u202Ffinale";
  const cleaned = sanitizePdfText(input);
  assert.equal(cleaned, "Diagnosi delle difficoltà... x != y ~= 3 - nota finale");
  assert.ok(!cleaned.includes("###"), "Non devono restare cancelletti Markdown grezzi");
  assert.ok(!cleaned.includes("\u200B"), "Non devono restare zero-width spaces");
  assert.ok(!cleaned.includes("difficoltà-"), "L'ellissi Unicode non deve diventare un trattino singolo");
});

test("pdfExport: createSubmissionPdfDoc formatta titoli Markdown del Piano di Recupero in grassetto e include il conteggio risposte orali BES nel footer", () => {
  const calls: Array<{ text: string; style: string }> = [];
  let currentStyle = "normal";

  class MockJsPdfBold {
    setFont(_family: string, style: string) {
      currentStyle = style;
    }
    setFontSize() {}
    setTextColor() {}
    setFillColor() {}
    setDrawColor() {}
    rect() {}
    roundedRect() {}
    line() {}
    addPage() {}
    addImage() {}
    splitTextToSize(str: string) {
      return [str];
    }
    text(str: string) {
      calls.push({ text: String(str), style: currentStyle });
    }
  }

  const sub: SavedSubmission = {
    id: "pdf_bes_1",
    Timestamp: "2026-11-29T10:00:00Z",
    Docente_Email: "prof@scuola.it",
    Tipo: "Quiz",
    Pin: "BES9",
    Nome: "Luca Bianchi",
    Email: "luca@scuola.it",
    Voto_Suggerito: "7.5",
    Autovalutazione: "7",
    AntiCopia_TabSwitch: 0,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_InfractionsLog: "[]",
    Oral_Answers_Count: 2,
    Piano_Recupero: "### Strategia di Ripasso\n---\n- Ripassare le equazioni di secondo grado…",
    Domande_Esame: JSON.stringify({
      title: "Algebra",
      openEnded: [{ id: "o1", question: "Spiega la formula risolutiva." }],
    }),
    Risposte_Studente: JSON.stringify({ open: { o1: "Si usa il discriminante delta." } }),
    Full_Evaluation: JSON.stringify({}),
  };

  createSubmissionPdfDoc(sub, MockJsPdfBold);
  const headingCall = calls.find((c) => c.text === "Strategia di Ripasso");
  assert.ok(headingCall, "Il titolo Markdown del Piano di Recupero deve comparire pulito senza ###");
  assert.equal(headingCall?.style, "bold", "Il titolo Markdown deve essere reso in grassetto");
  assert.ok(!calls.some((c) => c.text.includes("###")), "Nessun ### grezzo deve comparire nel PDF");
  assert.ok(!calls.some((c) => c.text === "---"), "Le linee orizzontali Markdown devono essere filtrate");
  assert.ok(
    calls.some((c) => c.text.includes("secondo grado...")),
    "L'ellissi Unicode deve risultare '...' nel PDF"
  );
  assert.ok(
    calls.some((c) => c.text.includes("Risposte orali BES: 2")),
    "Il footer audit del PDF deve indicare il numero di risposte orali BES"
  );
});

test("speechUtils: prepareTextForSpeech pronuncia simboli STEM italiani e blocca entità surrogati UTF-16", () => {
  const stem = prepareTextForSpeech("Calcola √16 + 3² ÷ 2 ≈ 8 a 20°C &#xD800; (x ↔ y)");
  assert.ok(stem.includes("radice quadrata di 16"), "Deve pronunciare √");
  assert.ok(stem.includes("3 al quadrato"), "Deve pronunciare ²");
  assert.ok(stem.includes("diviso 2"), "Deve pronunciare ÷");
  assert.ok(stem.includes("circa uguale a 8"), "Deve pronunciare ≈");
  assert.ok(stem.includes("20 gradi Celsius"), "Deve pronunciare °C");
  assert.ok(stem.includes("in doppio senso con"), "Deve pronunciare ↔");
  assert.equal(/[\uD800-\uDFFF]/.test(stem), false, "Non deve mai emettere surrogati UTF-16 isolati");
});

test("pdfExport: createReviewSheetPdfDoc distingue copia alunni (senza soluzioni) e copia docente (con soluzioni)", () => {
  const captureDoc = (includeSolutions: boolean) => {
    const texts: string[] = [];
    let lineCount = 0;
    class MockReviewJsPdf {
      setFont() {}
      setFontSize() {}
      setTextColor() {}
      setFillColor() {}
      setDrawColor() {}
      rect() {}
      roundedRect() {}
      line() {
        lineCount++;
      }
      addPage() {}
      splitTextToSize(str: string) {
        return [str];
      }
      text(str: string) {
        texts.push(String(str));
      }
    }
    createReviewSheetPdfDoc(
      {
        title: "Ripasso Equazioni",
        intro: "Consolidamento sui nodi emersi in verifica.",
        examTitle: "Algebra 2A",
        filaLabel: "Fila A",
        recapPoints: [{ concept: "Discriminante", explanation: "Determina il numero di soluzioni reali." }],
        quickExercises: [{ prompt: "Risolvi x² - 9 = 0", solution: "x = ±3" }],
      },
      MockReviewJsPdf,
      { includeSolutions }
    );
    return { joined: texts.join("\n"), lineCount };
  };

  const student = captureDoc(false);
  assert.ok(student.joined.includes("COPIA ALUNNO"));
  assert.ok(student.joined.includes("Nome e Cognome:"));
  assert.ok(student.joined.includes("Discriminante"));
  assert.ok(student.joined.includes("Risolvi x"));
  assert.ok(!student.joined.includes("Soluzione: x ="), "La copia alunni non deve rivelare le soluzioni");
  assert.ok(student.lineCount >= 2, "La copia alunni deve disegnare righe per scrivere la risposta");

  const teacher = captureDoc(true);
  assert.ok(teacher.joined.includes("COPIA DOCENTE CON SOLUZIONI"));
  assert.ok(!teacher.joined.includes("Nome e Cognome:"));
  assert.ok(teacher.joined.includes("Soluzione: x ="), "La copia docente deve includere le soluzioni");
});

test("examSecurity & examStructureRepair: mai esporre [risposta] o parola chiave con puntini '...' né perdere alias durante restore/validate", () => {
  // 1. Literary ellipsis must NEVER leak bracketed FIB answer
  const examWithEllipsis = {
    title: "Storia",
    fillInTheBlank: [
      { id: "f_ell", sentence: "Nel Medioevo... il sistema era il [feudalesimo]." },
      { id: "f_both", sentence: "La formula ___ indica [ossigeno].", answer: "ossigeno" },
    ],
  };
  const { sanitizedExam, answerKey } = stripExamAnswers(examWithEllipsis);
  assert.equal(answerKey.fib.f_ell, "feudalesimo");
  assert.equal(sanitizedExam.fillInTheBlank[0].sentence, "Nel Medioevo... il sistema era il ___.");
  assert.equal(sanitizedExam.fillInTheBlank[1].sentence, "La formula ___ indica ___.");

  // 2. sanitizeFibQuestion masks embedded answer word even alongside ellipsis
  const fibLeak = { id: "f_s", sentence: "Durante la notte... la fotosintesi si arresta.", answer: "fotosintesi" };
  assert.equal(sanitizeFibQuestion(fibLeak), true);
  assert.equal(fibLeak.sentence, "Durante la notte... la ________ si arresta.");

  // 3. restoreExamFromReferenceExam restores MC/FIB aliases (correctAnswer, expected, array)
  const stripped = {
    title: "Scienze",
    multipleChoice: [{ id: "m1", question: "Simbolo carbonio?", options: ["C", "O", "H", "N"] }],
    fillInTheBlank: [{ id: "f1", sentence: "La divisione cellulare è la ___." }],
  };
  const refWithAliases = {
    title: "Scienze",
    multipleChoice: [{ id: "m1", question: "Simbolo carbonio?", options: ["C", "O", "H", "N"], correctAnswer: "C" }],
    fillInTheBlank: [{ id: "f1", sentence: "La divisione cellulare è la ___.", expected: ["mitosi", "meiosi"] }],
  };
  const restored = restoreExamFromReferenceExam(stripped, refWithAliases);
  assert.equal(restored.restoredMissingCount, 2);
  assert.equal(restored.restoredExam.multipleChoice[0].correctIndex, 0, "Deve risolvere testo opzione 'C' -> indice 0");
  assert.equal(restored.restoredExam.fillInTheBlank[0].answer, "mitosi|meiosi");

  // 4. validateExamKeysForLaunch validates weights on FIB and openEnded/reflectionQuestions too
  const badWeightExam = {
    title: "Pesi",
    multipleChoice: [{ id: "m1", question: "Q?", options: ["A", "B"], correctAnswer: "B", weight: 2 }],
    fillInTheBlank: [{ id: "f1", sentence: "Test ___", expected: "ok", weight: 0 }],
    openEnded: [{ id: "o1", question: "Spiega", weight: -1 }],
  };
  const valRes = validateExamKeysForLaunch(badWeightExam);
  assert.equal(valRes.valid, false);
  assert.ok(!valRes.errors.some((e) => e.includes("Crocetta 1")), "Alias MC valido deve passare");
  assert.ok(valRes.errors.some((e) => e.includes("Completamento 1") && e.includes("weight")));
  assert.ok(valRes.errors.some((e) => e.includes("Domanda aperta 1") && e.includes("weight")));
});

test("clientStorage: loadScopedStudentClass isola sessionStorage su PC condiviso e usa fallback se localStorage è bloccato", () => {
  const makeMem = (): StorageLike => {
    const map = new Map<string, string>();
    return {
      getItem: (k) => (map.has(k) ? map.get(k)! : null),
      setItem: (k, v) => { map.set(k, v); },
      removeItem: (k) => { map.delete(k); },
    };
  };
  const local = makeMem();
  const session = makeMem();
  saveScopedStudentClass("luca@scuola.it", "3A", local, null, false);
  saveScopedStudentClass("luca@scuola.it", "4B", local, session, true);
  assert.equal(loadScopedStudentClass("luca@scuola.it", local, session, true), "4B");
  assert.equal(loadScopedStudentClass("luca@scuola.it", null, session, false), "4B");
});

test("CodeReview: computeExamItemAnalysis su Fila A/B miste non distorce l'accuratezza e buildExamLedgerSummary include risp. orali BES", () => {
  const examA = {
    title: "Verifica Mista A",
    multipleChoice: [{ id: "mcA", question: "Domanda A", options: ["Giusta A", "Errata A"], correctIndex: 0 }],
    fillInTheBlank: [{ id: "fibA", sentence: "Capitale Italia: ___", answer: "Roma" }],
    openEnded: [{ id: "oeA", question: "Spiega A" }],
  };
  const examB = {
    title: "Verifica Mista B",
    multipleChoice: [{ id: "mcB", question: "Domanda B", options: ["Errata B", "Giusta B"], correctIndex: 1 }],
    fillInTheBlank: [{ id: "fibB", sentence: "Capitale Francia: ___", answer: "Parigi" }],
    openEnded: [{ id: "oeB", question: "Spiega B" }],
  };

  const subs: any[] = [
    {
      id: "mixA1",
      Nome: "Chiara A",
      Email: "chiara@scuola.it",
      Tipo: "Quiz",
      Assigned_Fila: "A",
      Voto_Suggerito: "9.0 (9)",
      Oral_Answers_Count: 2,
      Domande_Esame: JSON.stringify(examA),
      Risposte_Studente: JSON.stringify({ mc: { mcA: 0 }, fib: { fibA: "Roma" }, open: { oeA: "Risposta completa A" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "oeA", score: 9 }] }),
    },
    {
      id: "mixB1",
      Nome: "Marco B",
      Email: "marco@scuola.it",
      Tipo: "Quiz",
      Assigned_Fila: "B",
      Voto_Suggerito: "9.0 (9)",
      Domande_Esame: JSON.stringify(examB),
      Risposte_Studente: JSON.stringify({ mc: { mcB: 1 }, fib: { fibB: "Parigi" }, oe: { oeB: "Risposta completa B" } }),
      Full_Evaluation: JSON.stringify({ openEndedDetails: [{ questionId: "oeB", score: 7 }] }),
    },
  ];

  const overall = computeExamItemAnalysis(subs);
  assert.equal(overall.mcStats.length, 2, "Deve includere sia mcA che mcB nell'analisi complessiva");
  assert.equal(overall.fibStats.length, 2, "Deve includere sia fibA che fibB nell'analisi complessiva");
  assert.equal(overall.subjectiveStats.length, 2, "Deve includere sia oeA che oeB");

  const statMcA = overall.mcStats.find((s) => s.id === "mcA")!;
  const statMcB = overall.mcStats.find((s) => s.id === "mcB")!;
  assert.equal(statMcA.totalResponses, 1);
  assert.equal(statMcA.accuracyPercent, 100);
  assert.equal(statMcA.blankCount, 0);
  assert.equal(statMcA.errorCount, 0);
  assert.equal(statMcB.totalResponses, 1);
  assert.equal(statMcB.accuracyPercent, 100);
  assert.equal(statMcB.blankCount, 0);

  const statFibA = overall.fibStats.find((s) => s.id === "fibA")!;
  const statFibB = overall.fibStats.find((s) => s.id === "fibB")!;
  assert.equal(statFibA.totalResponses, 1);
  assert.equal(statFibA.accuracyPercent, 100);
  assert.equal(statFibB.totalResponses, 1);
  assert.equal(statFibB.accuracyPercent, 100);

  const statOeA = overall.subjectiveStats.find((s) => s.id === "oeA")!;
  const statOeB = overall.subjectiveStats.find((s) => s.id === "oeB")!;
  assert.equal(statOeA.evaluatedCount, 1);
  assert.equal(statOeA.pendingCount, 0);
  assert.equal(statOeA.blankCount, 0);
  assert.equal(statOeA.averageScore, 9);
  assert.equal(statOeB.evaluatedCount, 1);
  assert.equal(statOeB.averageScore, 7);

  const ledger = buildExamLedgerSummary(subs);
  const chiaraRow = ledger.rows.find((r) => r.submissionId === "mixA1")!;
  assert.ok(chiaraRow.notes.includes("2 risp. orali BES"), "Il verbale deve annotare le risposte orali BES");
});

test("CodeReview: formatPlainRegisterNote & ClasseViva CSV ripuliscono Markdown/HTML e riportano tag BES", () => {
  const dirty = "### Sintesi\n- **Ottimo lavoro** su `fotosintesi` e <p>respirazione cellulare</p>!";
  assert.equal(formatPlainRegisterNote(dirty), "Sintesi Ottimo lavoro su fotosintesi e respirazione cellulare !");
  assert.ok(formatPlainRegisterNote("a".repeat(220), 60).endsWith("…"));
  assert.equal(formatPlainRegisterNote("a".repeat(220), 60).length, 60);

  const sub: any = {
    id: "cv_md_1",
    Timestamp: "2026-11-29T10:00:00Z",
    Tipo: "Quiz",
    Nome: "Elena Verdi",
    Email: "elena@scuola.it",
    Voto_Suggerito: "8.0 (8)",
    Oral_Answers_Count: 3,
    Feedback_Generale: "### Esito\n**Buona** padronanza con _piccole_ imprecisioni.",
    Convalida_Docente_At: "2026-11-29T11:00:00Z",
    Full_Evaluation: "{}",
    Risposte_Studente: "{}",
  };
  const csv = buildElectronicRegisterCsv([sub], {
    preset: "classeviva",
    roundingMode: "exact",
    blindMode: false,
  });
  assert.ok(!csv.includes("###"), "Non deve esporre titoli Markdown nel registro ClasseViva");
  assert.ok(!csv.includes("**"), "Non deve esporre marcatori bold Markdown");
  assert.ok(csv.includes("Esito Buona padronanza con piccole imprecisioni."));
  assert.ok(csv.includes("[3 risp. orali BES]"), "Deve annotare le risposte orali BES su ClasseViva");
});

test("CodeReview: examLibrary shouldPushLocalLibraryItem evita sovrascritture Cloud e parseLibraryBackup importa singoli JSON esame", () => {
  const staleLocal = {
    id: "lib_1",
    title: "Storia",
    updatedAt: "2026-11-29T10:00:00.000Z",
    syncedToCloud: false,
    examJson: '{"title":"Storia v1"}',
  };
  const newerCloud = {
    updatedAt: "2026-11-29T10:05:00.000Z",
    syncedToCloud: true,
  };
  const cloudIds = new Set(["lib_1"]);
  const cloudTitles = new Set(["storia"]);

  // Stale offline local copy MUST NOT clobber newer Cloud edit from another device
  assert.equal(shouldPushLocalLibraryItem(staleLocal, newerCloud, cloudIds, cloudTitles), false);

  // Newer offline local edit SHOULD push to Cloud
  const newerLocal = { ...staleLocal, updatedAt: "2026-11-29T10:10:00.000Z" };
  assert.equal(shouldPushLocalLibraryItem(newerLocal, newerLocal, cloudIds, cloudTitles), true);

  // Previously synced local item now absent from Cloud was DELETED on Cloud and MUST NOT resurrect
  const deletedOnCloud = {
    id: "lib_2",
    title: "Geografia",
    updatedAt: "2026-11-29T10:12:00.000Z",
    syncedToCloud: true,
    examJson: '{"title":"Geografia"}',
  };
  assert.equal(shouldPushLocalLibraryItem(deletedOnCloud, deletedOnCloud, cloudIds, cloudTitles), false);

  // Genuinely unsynced brand-new offline exam SHOULD push unless tombstoned
  const brandNewOffline = {
    id: "lib_3",
    title: "Geografia Nuova",
    updatedAt: "2026-11-29T10:15:00.000Z",
    syncedToCloud: false,
    examJson: '{"title":"Geografia Nuova"}',
  };
  assert.equal(shouldPushLocalLibraryItem(brandNewOffline, brandNewOffline, cloudIds, cloudTitles), true);
  assert.equal(
    shouldPushLocalLibraryItem(brandNewOffline, brandNewOffline, cloudIds, cloudTitles, new Set(["lib_3"])),
    false
  );
  const tombMs = Date.parse("2026-11-29T10:16:00.000Z");
  assert.equal(
    shouldPushLocalLibraryItem(brandNewOffline, brandNewOffline, cloudIds, cloudTitles, undefined, {
      "geografia nuova": tombMs,
    }),
    false
  );
  assert.equal(isDeletedByTitleTombstone("Geografia Nuova", "2026-11-29T10:15:00.000Z", { "geografia nuova": tombMs }), true);
  assert.equal(isDeletedByTitleTombstone("Geografia Nuova", "2026-11-29T10:25:00.000Z", { "geografia nuova": tombMs }), false);

  // deduplicateAndSort tracks hidden duplicate Cloud IDs so deletion purges every copy permanently
  const deduped = deduplicateAndSort([
    {
      id: "lib_old",
      teacherEmail: "riefolog@gmail.com",
      title: "Verifica Storia (PIN 1234)",
      examType: "Quiz",
      examJson: "{}",
      source: "Editor",
      questionCount: 5,
      createdAt: "2026-11-28T10:00:00.000Z",
      updatedAt: "2026-11-28T10:00:00.000Z",
      syncedToCloud: true,
    },
    {
      id: "lib_new",
      teacherEmail: "riefolog@gmail.com",
      title: "Verifica Storia",
      examType: "Quiz",
      examJson: "{}",
      source: "Editor",
      questionCount: 5,
      createdAt: "2026-11-29T10:00:00.000Z",
      updatedAt: "2026-11-29T10:00:00.000Z",
      syncedToCloud: true,
    },
  ]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].id, "lib_new");
  assert.deepEqual(deduped[0].duplicateCloudIds, ["lib_old"]);

  // parseLibraryBackup accepts a single exported Quiz JSON as well as a Workbook JSON
  const singleQuizJson = JSON.stringify({
    title: "Verifica Singola Scienze",
    multipleChoice: [{ id: "q1", question: "H2O?", options: ["Acqua", "Aria"], correctIndex: 0 }],
    openEnded: [{ id: "o1", question: "Descrivi il ciclo dell'acqua." }],
  });
  const importedQuiz = parseLibraryBackup(singleQuizJson, "docente@scuola.it");
  assert.equal(importedQuiz.length, 1);
  assert.equal(importedQuiz[0].title, "Verifica Singola Scienze");
  assert.equal(importedQuiz[0].examType, "Quiz");
  assert.equal(importedQuiz[0].questionCount, 2);

  const singleWorkbookJson = JSON.stringify({
    title: "Workbook Singolo",
    sections: [
      {
        title: "Sezione 1",
        fillInTheBlank: [{ id: "f1", sentence: "La terra gira intorno al ___.", answer: "Sole" }],
      },
    ],
  });
  const importedWb = parseLibraryBackup(singleWorkbookJson, "docente@scuola.it");
  assert.equal(importedWb.length, 1);
  assert.equal(importedWb[0].examType, "Workbook");
  assert.equal(importedWb[0].questionCount, 1);
});

test("clientStorage: save/load/clearScopedStudentSessionToken isola PC condiviso e ripulisce al logout", () => {
  const makeMem = (): StorageLike & { keys: () => string[] } => {
    const map = new Map<string, string>();
    return {
      getItem: (k) => (map.has(k) ? map.get(k)! : null),
      setItem: (k, v) => { map.set(k, v); },
      removeItem: (k) => { map.delete(k); },
      get length() { return map.size; },
      key: (idx) => Array.from(map.keys())[idx] ?? null,
      keys: () => Array.from(map.keys()),
    };
  };

  // PC personale: salva in localStorage + sessionStorage (sopravvive alla chiusura della scheda)
  const personalLocal = makeMem();
  const personalSession = makeMem();
  saveScopedStudentSessionToken("v1.abc.sig", "pin12", "Mario.Rossi@scuola.it", false, personalLocal, personalSession);
  assert.equal(loadScopedStudentSessionToken("PIN12", "mario.rossi@scuola.it", false, personalLocal, makeMem()), "v1.abc.sig");
  clearScopedStudentSessionToken("PIN12", "mario.rossi@scuola.it", false, personalLocal, personalSession);
  assert.equal(loadScopedStudentSessionToken("PIN12", "mario.rossi@scuola.it", false, personalLocal, personalSession), "");

  // PC condiviso: salva solo in sessionStorage e wipeSharedPcStudentStorage lo rimuove
  const sharedLocal = makeMem();
  const sharedSession = makeMem();
  saveScopedStudentSessionToken("v1.shared.sig", "PIN99", "anna@scuola.it", true, sharedLocal, sharedSession);
  assert.equal(sharedLocal.keys().length, 0);
  assert.equal(loadScopedStudentSessionToken("PIN99", "anna@scuola.it", true, sharedLocal, sharedSession), "v1.shared.sig");
  const removed = wipeSharedPcStudentStorage(sharedLocal, sharedSession);
  assert.ok(removed >= 1);
  assert.equal(loadScopedStudentSessionToken("PIN99", "anna@scuola.it", true, sharedLocal, sharedSession), "");
});

test("examTimeGate: blocca consegna prima del 70% del tempo e sblocca esattamente al 70%", () => {
  assert.equal(MIN_SUBMIT_ELAPSED_RATIO, 0.7);
  const startMs = Date.parse("2026-12-01T09:00:00.000Z");
  const expiryIso = "2026-12-01T10:00:00.000Z"; // 60 minuti -> sblocco a 42 minuti (09:42)
  const createdIso = "2026-12-01T09:00:00.000Z";

  // Al 50% (30 min): bloccato, mancano 12:00
  const at50 = computeEarlySubmitGate({
    expiryTime: expiryIso,
    sessionCreatedAt: createdIso,
    nowMs: startMs + 30 * 60_000,
  });
  assert.equal(at50.locked, true);
  assert.equal(at50.elapsedPercent, 50);
  assert.equal(at50.minPercent, 70);
  assert.equal(at50.remainingLockLabel, "12:00");
  assert.equal(at50.isExpired, false);

  // Al 69.9% (41m 59s): ancora bloccato (manca 1 secondo)
  const atAlmost70 = computeEarlySubmitGate({
    expiryTime: expiryIso,
    sessionCreatedAt: createdIso,
    nowMs: startMs + 42 * 60_000 - 1000,
  });
  assert.equal(atAlmost70.locked, true);
  assert.equal(atAlmost70.remainingLockLabel, "00:01");

  // Esattamente al 70% (42m 00s): sbloccato
  const at70 = computeEarlySubmitGate({
    expiryTime: expiryIso,
    sessionCreatedAt: createdIso,
    nowMs: startMs + 42 * 60_000,
  });
  assert.equal(at70.locked, false);
  assert.equal(at70.elapsedPercent, 70);
  assert.equal(at70.remainingLockMs, 0);

  // Dopo la scadenza: sempre sbloccato e marcato isExpired
  const expired = computeEarlySubmitGate({
    expiryTime: expiryIso,
    sessionCreatedAt: createdIso,
    nowMs: startMs + 61 * 60_000,
  });
  assert.equal(expired.locked, false);
  assert.equal(expired.isExpired, true);
});

test("examTimeGate: equità BES, fallback PIN pre-creato >6h e prove senza scadenza", () => {
  const startMs = Date.parse("2026-12-01T09:00:00.000Z");
  const baseExpiryMs = Date.parse("2026-12-01T10:00:00.000Z"); // 60m classe
  const besExpiryIso = "2026-12-01T10:30:00.000Z"; // +50% BES (90m)

  // Studente BES al minuto 43 (oltre il 70% della classe = 42m): NON viene penalizzato dal tempo extra
  const besAt43 = computeEarlySubmitGate({
    expiryTime: besExpiryIso,
    baseSessionExpiryMs: baseExpiryMs,
    sessionCreatedAt: "2026-12-01T09:00:00.000Z",
    nowMs: startMs + 43 * 60_000,
  });
  assert.equal(besAt43.locked, false);

  // PIN creato la sera prima (>6h prima della scadenza): usa studentStartedAtIso
  const preCreated = computeEarlySubmitGate({
    expiryTime: "2026-12-01T10:00:00.000Z",
    sessionCreatedAt: "2026-11-30T20:00:00.000Z",
    studentStartedAtIso: "2026-12-01T09:00:00.000Z",
    nowMs: startMs + 20 * 60_000,
  });
  assert.equal(preCreated.locked, true);
  assert.equal(preCreated.remainingLockLabel, "22:00");

  // Prova senza scadenza: mai bloccata
  const untimed = computeEarlySubmitGate({ expiryTime: null, nowMs: startMs });
  assert.equal(untimed.locked, false);

  // Formato countdown > 1 ora e parseExamExpiryMs
  assert.equal(formatCountdownDuration(3661_000), "1:01:01");
  assert.equal(parseExamExpiryMs("2026-12-01T10:00:00.000Z"), baseExpiryMs);
});

test("examTimeGate: disattivazione blocco 70% (enabled: false) e resolveEnforceMinSubmitTime", () => {
  const startMs = Date.parse("2026-12-01T09:00:00.000Z");
  const expiryIso = "2026-12-01T10:00:00.000Z";

  // Con enabled: false anche a 1 minuto dall'avvio la consegna è immediatamente libera
  const disabledAt1Min = computeEarlySubmitGate({
    enabled: false,
    expiryTime: expiryIso,
    sessionCreatedAt: "2026-12-01T09:00:00.000Z",
    nowMs: startMs + 60_000,
  });
  assert.equal(disabledAt1Min.locked, false);
  assert.equal(disabledAt1Min.remainingLockMs, 0);
  assert.equal(disabledAt1Min.isExpired, false);

  // Scaduto con enabled: false resta marcato isExpired
  const disabledExpired = computeEarlySubmitGate({
    enabled: false,
    expiryTime: expiryIso,
    sessionCreatedAt: "2026-12-01T09:00:00.000Z",
    nowMs: startMs + 61 * 60_000,
  });
  assert.equal(disabledExpired.locked, false);
  assert.equal(disabledExpired.isExpired, true);

  // Risoluzione flag esplicito vs fallback sessioni legacy
  assert.equal(resolveEnforceMinSubmitTime({ enforceMinSubmitTime: false, deferSolutions: true }), false);
  assert.equal(resolveEnforceMinSubmitTime({ enforceMinSubmitTime: true, deferSolutions: false }), true);
  assert.equal(resolveEnforceMinSubmitTime({ deferSolutions: false }), false);
  assert.equal(resolveEnforceMinSubmitTime({ deferSolutions: true }), true);
  assert.equal(resolveEnforceMinSubmitTime({}), true);
});

test("examSoundAlert: sicuro in ambiente Node/SSR senza Web Audio API", async () => {
  const played = await playExamExpirySound();
  assert.equal(played, false);
  const muted = await playExamExpirySound({ muted: true });
  assert.equal(muted, false);
});

test("examExpiryGrading: seleziona solo studenti scaduti non consegnati e protegge BES/proroghe attive", () => {
  const nowMs = Date.parse("2026-12-01T10:05:00.000Z");
  const sessionExpiry = "2026-12-01T10:00:00.000Z";
  const candidates = selectUnsubmittedExpiredLiveStudents({
    sessionPin: "12",
    sessionId: "sess_1",
    sessionExpiry,
    sessionTargetClass: "3A",
    nowMs,
    existingSubmissions: [
      { Email: "gia.consegnato@scuola.it", Pin: "12", Session_Id: "sess_1" },
    ],
    liveStudents: [
      {
        id: "st_1",
        studentName: "Mario Rossi",
        studentEmail: "mario.rossi@scuola.it",
        studentClass: "3A",
        status: "in_progress",
        assignedFila: "B",
        tabSwitches: 2,
        pasteAttempts: 1,
        locked: true,
        lockReason: "Uscita >10s",
        draftAnswersJson: JSON.stringify({ mc: { q1: 2 }, oe: { o1: "Risposta parziale" }, wbFib: {}, wbRq: {} }),
      },
      {
        id: "st_2",
        studentName: "Già Consegnato",
        studentEmail: "GIA.CONSEGNATO@scuola.it",
        status: "in_progress",
      },
      {
        id: "st_3",
        studentName: "Status Submitted",
        studentEmail: "submitted@scuola.it",
        status: "submitted",
      },
      {
        id: "st_4",
        studentName: "Studente BES attivo",
        studentEmail: "bes@scuola.it",
        status: "in_progress",
        besExpiryIso: "2026-12-01T10:20:00.000Z",
      },
      {
        id: "st_5",
        studentName: "Studente Prorogato",
        studentEmail: "ext@scuola.it",
        status: "in_progress",
        extendedExpiryIso: "2026-12-01T10:10:00.000Z",
      },
      {
        id: "st_6",
        studentName: "Disconnesso Senza Classe",
        studentEmail: "offline@scuola.it",
        studentClass: "X",
        status: "offline",
        draftAnswersJson: "{corrupt-json",
      },
    ],
  });

  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].studentEmail, "mario.rossi@scuola.it");
  assert.equal(candidates[0].assignedFila, "B");
  assert.equal(candidates[0].answers.mc.q1, 2);
  assert.equal(candidates[0].answers.oe.o1, "Risposta parziale");
  assert.equal(candidates[0].locked, true);
  assert.equal(candidates[1].studentEmail, "offline@scuola.it");
  assert.equal(candidates[1].studentClass, "3A");
  assert.deepEqual(candidates[1].answers, { mc: {}, oe: {}, wbFib: {}, wbRq: {} });
});

test("examExpiryGrading: parseLiveDraftAnswers, buildSafeSubmissionClass e getEffectiveStudentExpiryMs", () => {
  assert.deepEqual(parseLiveDraftAnswers(""), { mc: {}, oe: {}, wbFib: {}, wbRq: {} });
  assert.deepEqual(parseLiveDraftAnswers("not json"), { mc: {}, oe: {}, wbFib: {}, wbRq: {} });
  const wrapped = parseLiveDraftAnswers(JSON.stringify({ answers: { mc: { m1: 0 }, oe: { o1: "ok" } } }));
  assert.equal(wrapped.mc.m1, 0);
  assert.equal(wrapped.oe.o1, "ok");

  assert.equal(buildSafeSubmissionClass("", ""), "NON SPEC.");
  assert.equal(buildSafeSubmissionClass("A", "B"), "NON SPEC.");
  assert.equal(buildSafeSubmissionClass("3b", ""), "3B");

  const eff = getEffectiveStudentExpiryMs(
    { besExpiryIso: "2026-12-01T10:15:00.000Z", extendedExpiryIso: "2026-12-01T10:25:00.000Z" },
    "2026-12-01T10:00:00.000Z"
  );
  assert.equal(eff, Date.parse("2026-12-01T10:25:00.000Z"));
});

test("examExpiryGrading: selectPendingNvSubmissionsForSession filtra solo N.V. della sessione corretta", () => {
  const mkSub = (id: string, pin: string, sid: string, voto: string): any => ({
    id,
    Pin: pin,
    Session_Id: sid,
    Voto_Suggerito: voto,
    Full_Evaluation: voto === "N.V." ? JSON.stringify({ evaluationMode: "pending", suggestedGrade: "N.V." }) : JSON.stringify({ evaluationMode: "ai", suggestedGrade: voto }),
  });
  const list = [
    mkSub("a", "12", "s1", "N.V."),
    mkSub("b", "12", "s1", "7.5"),
    mkSub("c", "12", "s2", "N.V."),
    mkSub("d", "99", "s1", "N.V."),
  ];
  const res = selectPendingNvSubmissionsForSession(list, "12", "s1");
  assert.deepEqual(res.map((r) => r.id), ["a"]);
});

test("examExpiryGrading: buildDeterministicSubmissionDocId garantisce parità ID e conformità Firestore isValidId", () => {
  const id1 = buildDeterministicSubmissionDocId("run-2026/12", "STU-AB12CD");
  const id2 = buildDeterministicSubmissionDocId("run-2026/12", "STU-AB12CD");
  assert.equal(id1, id2);
  assert.equal(id1, "sub_run-2026_12_STU-AB12CD");
  assert.match(id1, /^[a-zA-Z0-9_-]{1,128}$/);

  const longId = buildDeterministicSubmissionDocId("a".repeat(100), "b".repeat(100));
  assert.equal(longId.length, 128);
  assert.match(longId, /^[a-zA-Z0-9_-]{1,128}$/);

  const fb = buildDeterministicSubmissionDocId("", "STU-1", "sub_local_123");
  assert.equal(fb, "sub_local_123");
});

test("examExpiryGrading: differisce studenti attivamente in self_evaluating evitando doppie chiamate IA", () => {
  const nowMs = Date.parse("2026-12-01T10:00:25.000Z");
  const sessionExpiry = "2026-12-01T10:00:00.000Z";
  const liveStudents = [
    {
      id: "active_eval",
      studentName: "Online In Valutazione",
      studentEmail: "active@scuola.it",
      status: "self_evaluating",
      lastHeartbeat: "2026-12-01T10:00:10.000Z", // 15s ago -> fresh
    },
    {
      id: "stale_eval",
      studentName: "Bloccato In Valutazione",
      studentEmail: "stale@scuola.it",
      status: "self_evaluating",
      lastHeartbeat: "2026-12-01T09:58:00.000Z", // 145s ago -> stale
    },
    {
      id: "locked_eval",
      studentName: "Studente Bloccato",
      studentEmail: "locked@scuola.it",
      status: "self_evaluating",
      locked: true,
      lastHeartbeat: "2026-12-01T10:00:20.000Z",
    },
    {
      id: "offline_stu",
      studentName: "Disconnesso",
      studentEmail: "off@scuola.it",
      status: "in_progress",
      lastHeartbeat: "2026-12-01T09:59:50.000Z",
    },
  ];

  const firstPass = selectUnsubmittedExpiredLiveStudents({
    liveStudents,
    existingSubmissions: [],
    sessionPin: "12",
    sessionId: "s1",
    sessionExpiry,
    nowMs,
    deferActiveSelfEvaluatingMs: 90_000,
  });
  assert.deepEqual(firstPass.map((c) => c.id), ["stale_eval", "locked_eval", "offline_stu"]);

  const deferredCount = countDeferredSelfEvaluatingLiveStudents({
    liveStudents,
    existingSubmissions: [],
    sessionPin: "12",
    sessionId: "s1",
    sessionExpiry,
    nowMs,
    deferActiveSelfEvaluatingMs: 90_000,
  });
  assert.equal(deferredCount, 1);

  // Follow-up or manual pass (deferActiveSelfEvaluatingMs = 0) includes all
  const followUp = selectUnsubmittedExpiredLiveStudents({
    liveStudents,
    existingSubmissions: [],
    sessionPin: "12",
    sessionId: "s1",
    sessionExpiry,
    nowMs,
    deferActiveSelfEvaluatingMs: 0,
  });
  assert.equal(followUp.length, 4);
});

test("examExpiryGrading: collectExtendedSessionDeadlines traccia scadenze BES e proroghe individuali", () => {
  const nowMs = Date.parse("2026-12-01T10:00:00.000Z");
  const base = "2026-12-01T10:00:00.000Z";
  assert.deepEqual(collectExtendedSessionDeadlines(base, null, [], nowMs), []);

  const deadlines = collectExtendedSessionDeadlines(
    base,
    "2026-12-01T10:10:00.000Z",
    [
      { status: "in_progress", besExpiryIso: "2026-12-01T10:20:00.000Z" },
      { status: "submitted", extendedExpiryIso: "2026-12-01T10:45:00.000Z" },
    ],
    nowMs
  );
  assert.deepEqual(deadlines, ["2026-12-01T10:10:00.000Z", "2026-12-01T10:20:00.000Z"]);
});

test("examSecurity: applyMcOptionOrderToExam allinea opzioni e correctIndex su Quiz e Workbook e stripExamAnswers non espone answerKey", () => {
  const quizExam = {
    title: "Verifica Fisica",
    multipleChoice: [
      {
        id: "mc_1",
        question: "Qual è l'unità della forza?",
        options: ["Joule", "Newton", "Watt", "Pascal"],
        correctIndex: 1,
        correctOptionIndex: 1,
      },
    ],
  };

  const mcOrder = reconstructExamMcOrder(quizExam, "mario.rossi@scuola.it", "42", "run_r4_1");
  assert.ok(Array.isArray(mcOrder.mc_1) && mcOrder.mc_1.length === 4);

  const alignedQuiz = applyMcOptionOrderToExam(quizExam, mcOrder);
  const alignedQ = alignedQuiz.multipleChoice[0];
  assert.equal(alignedQ.options[alignedQ.correctIndex], "Newton");
  assert.equal((alignedQ as any).correctOptionIndex, undefined);
  // Original exam object must not be mutated
  assert.equal(quizExam.multipleChoice[0].options[1], "Newton");

  // Stripping answers for deferred solutions must return sanitizedExam without answerKey/correctIndex
  const stripped = stripExamAnswers(alignedQuiz);
  assert.equal("answerKey" in stripped.sanitizedExam, false);
  assert.equal((stripped.sanitizedExam.multipleChoice[0] as any).correctIndex, undefined);
  assert.deepEqual(stripped.sanitizedExam.multipleChoice[0].options, alignedQ.options);

  // Restoring answers reconstructs the exact shuffled correctIndex
  const restored = restoreExamAnswers(stripped.sanitizedExam, stripped.answerKey);
  assert.equal(restored.multipleChoice[0].options[restored.multipleChoice[0].correctIndex], "Newton");

  // Workbook sections + invalid permutation fallback
  const workbookExam = {
    title: "Workbook Storia",
    sections: [
      {
        id: "sec1",
        multipleChoice: [
          {
            id: "wb_mc_1",
            question: "Anno della caduta dell'Impero Romano d'Occidente?",
            options: ["476", "1492", "1789"],
            correctIndex: 0,
          },
          {
            id: "wb_mc_2",
            question: "Test permutazione invalida",
            options: ["A", "B", "C"],
            correctIndex: 2,
          },
        ],
      },
    ],
  };
  const alignedWb = applyMcOptionOrderToExam(workbookExam, {
    wb_mc_1: [2, 0, 1],
    wb_mc_2: [0, 0, 1], // duplicate index -> invalid permutation, must keep original order
  });
  const wbQ1 = alignedWb.sections[0].multipleChoice[0];
  assert.deepEqual(wbQ1.options, ["1789", "476", "1492"]);
  assert.equal(wbQ1.correctIndex, 1);
  assert.equal(wbQ1.options[wbQ1.correctIndex], "476");

  const wbQ2 = alignedWb.sections[0].multipleChoice[1];
  assert.deepEqual(wbQ2.options, ["A", "B", "C"]);
  assert.equal(wbQ2.correctIndex, 2);
});

test("examExpiryGrading: collectExtendedSessionDeadlines traccia tutte le scadenze BES/proroga in ordine cronologico", () => {
  const nowMs = Date.parse("2026-12-01T10:00:00.000Z");
  const base = "2026-12-01T10:00:00.000Z";
  const deadlines = collectExtendedSessionDeadlines(
    base,
    "2026-12-01T10:30:00.000Z",
    [
      { status: "in_progress", besExpiryIso: "2026-12-01T10:15:00.200Z" },
      { status: "in_progress", besExpiryIso: "2026-12-01T10:15:00.800Z" }, // same second -> deduplicated
      { status: "in_progress", extendedExpiryIso: "2026-12-01T10:25:00.000Z" },
      { status: "submitted", extendedExpiryIso: "2026-12-01T10:45:00.000Z" }, // submitted -> ignored
      { status: "in_progress", besExpiryIso: "2026-12-01T09:55:00.000Z" }, // <= base -> ignored
    ],
    nowMs
  );
  assert.equal(deadlines.length, 3);
  assert.equal(deadlines[0].slice(0, 19), "2026-12-01T10:15:00");
  assert.equal(deadlines[1].slice(0, 19), "2026-12-01T10:25:00");
  assert.equal(deadlines[2].slice(0, 19), "2026-12-01T10:30:00");
});

test("examExpiryGrading: mergeLiveExpirySnapshots unisce Firestore e relay preservando bozze più recenti e stato submitted", () => {
  const merged = mergeLiveExpirySnapshots(
    [
      {
        id: "stu_1",
        studentName: "Marco",
        studentEmail: "marco@scuola.it",
        status: "in_progress",
        draftAnswersJson: JSON.stringify({ mc: { q1: 0 } }),
        draftUpdatedAt: "2026-12-01T09:50:00.000Z",
        tabSwitches: 1,
        pasteAttempts: 0,
        lastHeartbeatServerMs: 1_700_000_010_000,
      },
      {
        id: "stu_2",
        studentName: "Sara",
        studentEmail: "sara@scuola.it",
        status: "submitted",
        lastHeartbeatServerMs: 1_700_000_010_000,
      },
    ],
    [
      {
        id: "stu_1",
        studentName: "Marco",
        studentEmail: "marco@scuola.it",
        status: "in_progress",
        draftAnswersJson: JSON.stringify({ mc: { q1: 0, q2: 2 } }),
        draftUpdatedAt: "2026-12-01T09:58:00.000Z",
        tabSwitches: 3,
        pasteAttempts: 1,
        extendedExpiryIso: "2026-12-01T10:15:00.000Z",
        lastHeartbeatServerMs: 1_700_000_020_000,
      },
      {
        id: "stu_2",
        studentName: "Sara",
        studentEmail: "sara@scuola.it",
        status: "in_progress",
        draftAnswersJson: JSON.stringify({ mc: { q1: 1 } }),
        lastHeartbeatServerMs: 1_700_000_025_000,
      },
      {
        id: "stu_relay_only",
        studentName: "Luca Firewall",
        studentEmail: "luca@scuola.it",
        status: "in_progress",
        draftAnswersJson: JSON.stringify({ mc: { q1: 2 } }),
        lastHeartbeatServerMs: 1_700_000_030_000,
      },
    ]
  );

  assert.equal(merged.length, 3);
  const s1 = merged.find((s) => s.id === "stu_1")!;
  assert.deepEqual(JSON.parse(s1.draftAnswersJson || "{}"), { mc: { q1: 0, q2: 2 } });
  assert.equal(s1.tabSwitches, 3);
  assert.equal(s1.pasteAttempts, 1);
  assert.equal(s1.extendedExpiryIso, "2026-12-01T10:15:00.000Z");

  const s2 = merged.find((s) => s.id === "stu_2")!;
  assert.equal(s2.status, "submitted");
  assert.equal(s2.draftAnswersJson, undefined);

  const s3 = merged.find((s) => s.id === "stu_relay_only")!;
  assert.equal(s3.studentEmail, "luca@scuola.it");
  assert.deepEqual(JSON.parse(s3.draftAnswersJson || "{}"), { mc: { q1: 2 } });
});

test("Round 27 Fix: sanitizeAiHtml neutralizza bypass XSS multi-livello preservando HTML didattico", () => {
  const nestedImg = sanitizeAiHtml("<<x>img src=x onerror=alert(1)>");
  assert.ok(!/<img\b/i.test(nestedImg), `Unexpected <img> reconstructed: ${nestedImg}`);
  assert.ok(!/onerror/i.test(nestedImg), `Unexpected event handler: ${nestedImg}`);

  const tripleNestedScript = sanitizeAiHtml("<<<x>x>script>alert(1)<<x>/script><p><strong>Ripassa</strong> bene</p>");
  assert.ok(!/<script\b/i.test(tripleNestedScript), `Unexpected <script> reconstructed: ${tripleNestedScript}`);
  assert.ok(!/alert\(1\)/i.test(tripleNestedScript), `Unexpected script payload survived: ${tripleNestedScript}`);
  assert.ok(tripleNestedScript.includes("<p><strong>Ripassa</strong> bene</p>"));

  // Deep adversarial nesting (>10 levels) must fail-closed without leaving executable tags
  const deepNested = "<".repeat(15) + "x>".repeat(15) + "img src=x onerror=alert(1)>";
  const sanitizedDeep = sanitizeAiHtml(deepNested);
  assert.ok(!/<img\b/i.test(sanitizedDeep), `Deep nesting bypassed sanitizer: ${sanitizedDeep}`);
});

test("Round 27 Fix: normalizeFibAnswer e isFibAnswerCorrect gestiscono valori non-stringa senza TypeError", () => {
  assert.equal(normalizeFibAnswer(["  L'acqua  "]), "acqua");
  assert.equal(normalizeFibAnswer(1945), "1945");
  assert.equal(normalizeFibAnswer(null), "");
  assert.equal(normalizeFibAnswer(undefined), "");
  assert.equal(isFibAnswerCorrect(["mitocondri"] as any, "mitocondrio"), true);
  assert.equal(isFibAnswerCorrect(1945 as any, "1945"), true);
});

test("Round 27 Fix: addMinutesToExpiryIso supporta anche il formato legacy HH:MM", () => {
  const nowRef = new Date(2026, 10, 15, 9, 30, 0, 0).getTime(); // 09:30 locale
  const extendedIso = addMinutesToExpiryIso("10:00", 15, nowRef);
  const expectedMs = new Date(2026, 10, 15, 10, 15, 0, 0).getTime();
  assert.equal(Date.parse(extendedIso), expectedMs);
});

test("Round 27 Fix: serializeExamForSubmission e serializeBoundedJson producono sempre JSON valido anche con immagini > 500 KB", () => {
  const bigExam = {
    title: "Verifica Scienze con Immagini",
    multipleChoice: [{ id: "q1", question: "Cos'è la fotosintesi?", options: ["A", "B"], correctIndex: 0 }],
    images: { q1: "data:image/png;base64," + "A".repeat(650_000) },
  };
  const serialized = serializeExamForSubmission(bigExam);
  assert.ok(serialized.length <= 580_000);
  const parsed = JSON.parse(serialized);
  assert.equal(parsed.title, "Verifica Scienze con Immagini");
  assert.equal(parsed.multipleChoice.length, 1);
  assert.equal(parsed.images, undefined);

  const bounded = serializeBoundedJson({ huge: "x".repeat(500) }, 120, { fallback: true });
  assert.deepEqual(JSON.parse(bounded), { fallback: true });
});

test("Round 28 Fix: TTS_VOICE_OPTIONS espone Kore come voce di default valida", () => {
  assert.ok(TTS_VOICE_OPTIONS.some((v) => v.id === "Kore"));
  assert.ok(!TTS_VOICE_OPTIONS.some((v) => (v.id as string) === "Aoede"));
});

test("OfflineReceipt: buildOfflineSubmissionReceipt e parseOfflineSubmissionReceipts gestiscono ricevuta singola, batch, deduplica e input invalidi", () => {
  const receipt = buildOfflineSubmissionReceipt("sub_run1_stu1", {
    Email: "mario.rossi@scuola.it",
    Classe: "3A",
    Pin: "STO3A",
    Tipo: "Quiz",
    Voto_Suggerito: "7.5",
    Timestamp: "2026-12-02T10:00:00.000Z",
  });
  assert.equal(receipt.schema, OFFLINE_RECEIPT_SCHEMA);
  assert.equal(receipt.docId, "sub_run1_stu1");

  const singleParsed = parseOfflineSubmissionReceipts(JSON.stringify(receipt));
  assert.equal(singleParsed.receipts.length, 1);
  assert.equal(singleParsed.invalidCount, 0);
  assert.equal(singleParsed.receipts[0].docId, "sub_run1_stu1");
  assert.equal(singleParsed.receipts[0].submissionData.Email, "mario.rossi@scuola.it");

  // Batch with duplicate docId + invalid item + legacy rescue format
  const batchJson = JSON.stringify([
    receipt,
    receipt,
    { docId: "bad", submissionData: { Email: "", Tipo: "Invalid" } },
    {
      docId: "sub_legacy_2",
      payload: {
        Email: "elena@scuola.it",
        Tipo: "Workbook",
        Timestamp: "2026-12-02T10:05:00.000Z",
      },
    },
  ]);
  const batchParsed = parseOfflineSubmissionReceipts(batchJson);
  assert.equal(batchParsed.receipts.length, 2);
  assert.equal(batchParsed.invalidCount, 1);
  assert.equal(batchParsed.receipts[1].docId, "sub_legacy_2");
  assert.equal(batchParsed.receipts[1].submissionData.Classe, "N.D.");

  const broken = parseOfflineSubmissionReceipts("{not valid json");
  assert.equal(broken.receipts.length, 0);
  assert.equal(broken.invalidCount, 1);
});

test("FirestoreQuotaCircuit: attiva cooldown su HTTP 429, ignora altri status e scade dopo cooldownMs", () => {
  let enteredContext = "";
  const circuit = createFirestoreQuotaCircuit({
    cooldownMs: 60_000,
    bypassInTestMode: false,
    onEnterCooldown: (ctx) => {
      enteredContext = ctx;
    },
  });
  assert.equal(circuit.isCoolingDown(1_000), false);
  assert.equal(circuit.noteStatus(500, "err", 1_000), false);
  assert.equal(circuit.isCoolingDown(1_000), false);

  assert.equal(circuit.noteStatus(429, "submissions_save", 10_000), true);
  assert.equal(enteredContext, "submissions_save");
  assert.equal(circuit.isCoolingDown(20_000), true);
  assert.equal(circuit.getCooldownRemainingMs(20_000), 50_000);
  assert.equal(circuit.isCoolingDown(70_001), false);

  circuit.noteStatus(429, "second", 80_000);
  assert.equal(circuit.isCoolingDown(81_000), true);
  circuit.reset();
  assert.equal(circuit.isCoolingDown(81_000), false);
});

test("archiveCleanup: seleziona consegne/sessioni per età, protegge sessioni attive e round-trip JSON con Importa ricevute", () => {
  const nowMs = new Date(2026, 11, 2, 12, 0, 0).getTime(); // 2 Dic 2026
  const cutoffPrevYear = getPreviousSchoolYearCutoffMs(nowMs);
  assert.equal(new Date(cutoffPrevYear).getFullYear(), 2026);
  assert.equal(new Date(cutoffPrevYear).getMonth(), 8); // September

  const subs: any[] = [
    {
      id: "sub_old_year",
      Timestamp: "2026-05-15T09:30:00.000Z",
      Docente_Email: "prof@scuola.it",
      Tipo: "Quiz",
      Pin: "OLD1",
      Session_Titolo: "Storia 2025/26",
      Nome: "Luca Rossi",
      Email: "luca@scuola.it",
      Classe: "3A",
      Voto_Suggerito: "8",
      Autovalutazione: "8",
      AntiCopia_TabSwitch: 0,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_InfractionsLog: "[]",
      Full_Evaluation: "{}",
      Risposte_Studente: "{}",
    },
    {
      id: "sub_today",
      Timestamp: new Date(2026, 11, 2, 9, 15, 0).toISOString(),
      Docente_Email: "prof@scuola.it",
      Tipo: "Workbook",
      Pin: "NEW1",
      Session_Titolo: "Etica",
      Nome: "Giulia Verdi",
      Email: "giulia@scuola.it",
      Classe: "4B",
      Voto_Suggerito: "7.5",
      Autovalutazione: "7",
      AntiCopia_TabSwitch: 1,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_InfractionsLog: "[]",
      Full_Evaluation: "{}",
      Risposte_Studente: "{}",
    },
  ];

  assert.equal(countTodaySubmissions(subs, nowMs), 1);

  const prevYearSubs = selectSubmissionsForArchive(subs, { preset: "prev_school_year", nowMs });
  assert.deepEqual(prevYearSubs.map((s) => s.id), ["sub_old_year"]);

  const sessions: any[] = [
    { pin: "OLD1", title: "Storia", active: false, expiry: "2026-05-15T11:00:00.000Z", createdAt: "2026-05-15T09:00:00.000Z", sessionId: "r1", teacherEmail: "prof@scuola.it" },
    { pin: "LIVE1", title: "In corso", active: true, expiry: new Date(nowMs + 3600_000).toISOString(), createdAt: new Date(nowMs - 600_000).toISOString(), sessionId: "r2", teacherEmail: "prof@scuola.it" },
  ];
  const archivableSess = selectArchivableSessions(sessions, { preset: "prev_school_year", nowMs });
  assert.deepEqual(archivableSess.map((s) => s.pin), ["OLD1"]);

  // JSON archive must be 100% re-importable via parseOfflineSubmissionReceipts
  const jsonArchive = buildArchiveJsonPayload(prevYearSubs, {
    teacherEmail: "prof@scuola.it",
    presetLabel: "Anno scolastico precedente",
    exportedAtIso: new Date(nowMs).toISOString(),
  });
  const parsedBack = parseOfflineSubmissionReceipts(jsonArchive);
  assert.equal(parsedBack.invalidCount, 0);
  assert.equal(parsedBack.receipts.length, 1);
  assert.equal(parsedBack.receipts[0].docId, "sub_old_year");
  assert.equal(parsedBack.receipts[0].submissionData.Email, "luca@scuola.it");

  const csv = buildArchiveSummaryCsv(prevYearSubs);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("sub_old_year"));
  assert.ok(csv.includes("Storia 2025/26"));

  assert.equal(chunkArray(Array.from({ length: 800 }, (_, i) => i), 350).length, 3);
});

test("Cleanup & Polish: safeCodePoint, formatObjectiveScoreLabel e rilevamento errori stale-React/chunk", () => {
  // safeCodePoint: valid code points, control chars, surrogates, out-of-range
  assert.equal(safeCodePoint(0x41), "A");
  assert.equal(safeCodePoint(0x1f600), "😀");
  assert.equal(safeCodePoint(0x00), " ");
  assert.equal(safeCodePoint(0x1f), " ");
  assert.equal(safeCodePoint(0xd800), " ");
  assert.equal(safeCodePoint(0xdfff), " ");
  assert.equal(safeCodePoint(0x110000), " ");
  assert.equal(safeCodePoint(NaN), " ");

  // formatObjectiveScoreLabel: integers, half-points, floating-point drift, invalid totals
  assert.equal(formatObjectiveScoreLabel(29, 30), "29 su 30");
  assert.equal(formatObjectiveScoreLabel(0, 15), "0 su 15");
  assert.equal(formatObjectiveScoreLabel(28.5, 30), "28,5 su 30");
  assert.equal(formatObjectiveScoreLabel(28.333333333333336, 30), "28,33 su 30");
  assert.equal(formatObjectiveScoreLabel(14.99999999, 15), "15 su 15");
  assert.equal(formatObjectiveScoreLabel(5, 0), "");
  assert.equal(formatObjectiveScoreLabel(-2, 10), "0 su 10");
  assert.equal(formatObjectiveScoreLabel(NaN, 10), "");

  // Stale React / dynamic chunk error detectors
  assert.equal(isStaleReactInstanceError(new Error("Invalid hook call. Hooks can only be called inside...")), true);
  assert.equal(isStaleReactInstanceError(new TypeError("Cannot read properties of null (reading 'useState')")), true);
  assert.equal(isStaleReactInstanceError(new Error("Network error")), false);

  assert.equal(isChunkOrModuleFetchError(new Error("Failed to fetch dynamically imported module: /src/x.tsx")), true);
  assert.equal(isChunkOrModuleFetchError(new Error("504 Outdated Optimize Dep")), true);
  assert.equal(isChunkOrModuleFetchError(new Error("Permission denied")), false);
});

test("Date Parsing & Formatting: parseFlexibleTimestampMs e formatItalianDateTime gestiscono date italiane DD/MM/YYYY senza inversione mese/giorno", () => {
  // Critical regression: "02/12/2026, 10:30:00" MUST be December 2, 2026 (NOT Feb 12 as US MM/DD/YYYY!)
  const dec2Ms = parseFlexibleTimestampMs("02/12/2026, 10:30:00");
  assert.ok(dec2Ms > 0);
  const dec2Date = new Date(dec2Ms);
  assert.equal(dec2Date.getFullYear(), 2026);
  assert.equal(dec2Date.getMonth(), 11); // December = 11
  assert.equal(dec2Date.getDate(), 2);
  assert.equal(dec2Date.getHours(), 10);
  assert.equal(dec2Date.getMinutes(), 30);
  assert.equal(dec2Date.getSeconds(), 0);

  // Day > 12 (previously caused "Invalid Date" in Date.parse / new Date)
  const nov15Ms = parseFlexibleTimestampMs("15/11/2026 09:45");
  assert.ok(nov15Ms > 0);
  const nov15Date = new Date(nov15Ms);
  assert.equal(nov15Date.getFullYear(), 2026);
  assert.equal(nov15Date.getMonth(), 10); // November = 10
  assert.equal(nov15Date.getDate(), 15);
  assert.equal(nov15Date.getHours(), 9);
  assert.equal(nov15Date.getMinutes(), 45);

  // Chronological order: 02/12/2026 must be strictly AFTER 15/11/2026
  assert.ok(dec2Ms > nov15Ms);

  // Calendar roll-over guard: 31/02/2026 is invalid and must return 0 (not March 3)
  assert.equal(parseFlexibleTimestampMs("31/02/2026"), 0);
  assert.equal(parseFlexibleTimestampMs("32/01/2026"), 0);
  assert.equal(parseFlexibleTimestampMs("15/13/2026"), 0);
  assert.equal(parseFlexibleTimestampMs(""), 0);
  assert.equal(parseFlexibleTimestampMs(null), 0);
  assert.equal(parseFlexibleTimestampMs("not-a-date"), 0);

  // ISO strings, numeric ms, Date instances, and Firestore Timestamps
  const isoMs = parseFlexibleTimestampMs("2026-12-02T10:30:00.000Z");
  assert.equal(isoMs, Date.UTC(2026, 11, 2, 10, 30, 0));
  assert.equal(parseFlexibleTimestampMs(isoMs), isoMs);
  assert.equal(parseFlexibleTimestampMs(new Date(isoMs)), isoMs);
  assert.equal(parseFlexibleTimestampMs({ toMillis: () => isoMs }), isoMs);
  assert.equal(parseFlexibleTimestampMs({ seconds: Math.floor(isoMs / 1000) }), isoMs);

  // Formatting modes never produce "Invalid Date" and preserve Italian DD/MM
  const shortDec2 = formatItalianDateTime("02/12/2026, 10:30:00", "short", "N/D");
  assert.ok(!shortDec2.toLowerCase().includes("invalid"));
  assert.ok(shortDec2.includes("02/12"));
  assert.ok(shortDec2.includes("10:30"));

  const shortNov15 = formatItalianDateTime("15/11/2026, 09:45:12", "date_short", "N/D");
  assert.ok(shortNov15.includes("15/11"));

  const alleDec2 = formatItalianDateTime("02/12/2026, 10:30:00", "date_alle_time", "N/D");
  assert.ok(alleDec2.includes(" alle "));
  assert.ok(alleDec2.includes("10:30"));

  // Invalid inputs gracefully return fallback
  assert.equal(formatItalianDateTime("invalid-date", "full", "N/D"), "N/D");
  assert.equal(formatItalianDateTime("", "short", "—"), "—");
  assert.equal(formatItalianDateTime(null, "time", "N/D"), "N/D");
});

test("CSV Security & Date Consistency: gradebookExport, archiveCleanup e formatLibraryDate preservano date italiane e neutralizzano formule", () => {
  // 1. Electronic register CSV must export Italian "02/12/2026, 10:30:00" as "02/12/2026" (NOT US-inverted "12/02/2026")
  const subWithItalianDate: SavedSubmission = {
    id: "sub_it_date",
    Timestamp: "02/12/2026, 10:30:00",
    Docente_Email: "prof@scuola.it",
    Tipo: "Quiz",
    Pin: "PIN42",
    Session_Titolo: "Verifica Storia",
    Nome: "Lucia Verdi",
    Email: "lucia@scuola.it",
    Voto_Suggerito: "8.0 (8)",
    Autovalutazione: "8",
    AntiCopia_TabSwitch: 0,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_InfractionsLog: "[]",
    Full_Evaluation: "{}",
    Risposte_Studente: "{}",
    Convalida_Docente_At: "02/12/2026, 11:00:00",
  };

  for (const preset of ["argo_didup", "axios", "classeviva", "standard"] as const) {
    const csv = buildElectronicRegisterCsv([subWithItalianDate], {
      preset,
      roundingMode: "exact",
      blindMode: false,
      onlyValidated: false,
    });
    assert.ok(csv.includes('"02/12/2026"'), `Preset ${preset} deve contenere 02/12/2026`);
    assert.ok(!csv.includes('"12/02/2026"'), `Preset ${preset} non deve invertire 02/12 in 12/02`);
  }

  // 2. Archive CSV must neutralize spreadsheet formula injection and serialize Firestore Timestamp cleanly
  const maliciousSub: SavedSubmission = {
    ...subWithItalianDate,
    id: "sub_formula",
    Nome: '=HYPERLINK("https://evil.example","Click")',
    Session_Titolo: "+CMD|'/C calc'!A0",
    Timestamp: { seconds: Math.floor(Date.UTC(2026, 11, 2, 10, 30, 0) / 1000) } as any,
  };
  const archiveCsv = buildArchiveSummaryCsv([maliciousSub]);
  assert.ok(archiveCsv.startsWith("\uFEFF"));
  assert.ok(archiveCsv.includes(`"'=HYPERLINK`), "Formula =HYPERLINK deve essere neutralizzata con apice");
  assert.ok(archiveCsv.includes(`"'+CMD`), "Formula +CMD deve essere neutralizzata con apice");
  assert.ok(!archiveCsv.includes("[object Object]"), "Firestore Timestamp non deve mai comparire come [object Object]");
  assert.ok(archiveCsv.includes("02/12/2026"));

  // 3. formatLibraryDate must respect Italian DD/MM/YYYY without month/day inversion
  const libDate = formatLibraryDate("02/12/2026, 10:30:00");
  assert.ok(libDate.includes("02/12/2026"));
  assert.ok(!libDate.includes("12/02/2026"));
  assert.equal(formatLibraryDate("not-a-date"), "");
});

test("Expiry Grading Multi-Device Safety: doc stantio non doppia valutazione su self_evaluating, submitted o proroga attiva", () => {
  const nowMs = Date.parse("2026-12-04T11:00:00.000Z");
  const expiredIso = "2026-12-04T10:55:00.000Z";
  const futureIso = "2026-12-04T11:15:00.000Z";

  const liveStudents = [
    // Student A: stale in_progress doc 1 + actively self_evaluating doc 2
    {
      id: "doc_a_stale",
      studentName: "Alice Rossi",
      studentEmail: "alice@scuola.it",
      status: "in_progress" as const,
      lastHeartbeat: "2026-12-04T10:40:00.000Z",
    },
    {
      id: "doc_a_active",
      studentName: "Alice Rossi",
      studentEmail: "ALICE@SCUOLA.IT",
      status: "self_evaluating" as const,
      lastHeartbeat: "2026-12-04T10:59:45.000Z",
      lastHeartbeatServerMs: nowMs - 15_000,
    },
    // Student B: stale in_progress doc 1 + submitted doc 2 (before submissions listener refreshes)
    {
      id: "doc_b_stale",
      studentName: "Bruno Bianchi",
      studentEmail: "bruno@scuola.it",
      status: "in_progress" as const,
      lastHeartbeat: "2026-12-04T10:35:00.000Z",
    },
    {
      id: "doc_b_submitted",
      studentName: "Bruno Bianchi",
      studentEmail: "bruno@scuola.it",
      status: "submitted" as const,
      lastHeartbeat: "2026-12-04T10:54:00.000Z",
    },
    // Student C: stale doc 1 without extension + active doc 2 with personal extension
    {
      id: "doc_c_stale",
      studentName: "Chiara Neri",
      studentEmail: "chiara@scuola.it",
      status: "in_progress" as const,
      lastHeartbeat: "2026-12-04T10:30:00.000Z",
    },
    {
      id: "doc_c_extended",
      studentName: "Chiara Neri",
      studentEmail: "chiara@scuola.it",
      status: "in_progress" as const,
      extendedExpiryIso: futureIso,
      lastHeartbeat: "2026-12-04T10:59:50.000Z",
    },
    // Student D: genuinely expired unsubmitted student (only candidate expected)
    {
      id: "doc_d_expired",
      studentName: "Diego Verdi",
      studentEmail: "diego@scuola.it",
      status: "in_progress" as const,
      lastHeartbeat: "2026-12-04T10:54:00.000Z",
    },
  ];

  const selected = selectUnsubmittedExpiredLiveStudents({
    liveStudents,
    existingSubmissions: [],
    sessionPin: "PIN99",
    sessionId: "sess_99",
    sessionExpiry: expiredIso,
    sessionTargetClass: "3A",
    nowMs,
    deferActiveSelfEvaluatingMs: 60_000,
  });

  assert.deepEqual(
    selected.map((c) => c.studentEmail),
    ["diego@scuola.it"],
    "Solo Diego deve essere selezionato: Alice (self_evaluating), Bruno (submitted) e Chiara (proroga attiva) non vanno mai duplicati/anticipati"
  );

  const deferredCount = countDeferredSelfEvaluatingLiveStudents({
    liveStudents,
    existingSubmissions: [],
    sessionPin: "PIN99",
    sessionId: "sess_99",
    sessionExpiry: expiredIso,
    nowMs,
    deferActiveSelfEvaluatingMs: 60_000,
  });
  assert.equal(deferredCount, 1, "Solo Alice conta come self_evaluating differita");
});

test("parseExamExpiryMs valida rigorosamente gli orari HH:MM[:SS] e rifiuta valori fuori scala", () => {
  const refDate = new Date(2026, 4, 15, 9, 0, 0, 0);
  const refMs = refDate.getTime();

  assert.equal(parseExamExpiryMs("25:99", refMs), null, "Ore/minuti impossibili devono restituire null");
  assert.equal(parseExamExpiryMs("24:00", refMs), null, "Ora 24 non è valida nel formato 0..23");
  assert.equal(parseExamExpiryMs("12:60", refMs), null, "Minuti 60 non sono validi");
  assert.equal(parseExamExpiryMs("12:30:60", refMs), null, "Secondi 60 non sono validi");
  assert.equal(parseExamExpiryMs("-1:30", refMs), null, "Ore negative devono essere rifiutate");
  assert.equal(parseExamExpiryMs("Note: 12", refMs), null, "Testo arbitrario con due punti va rifiutato");
  assert.equal(parseExamExpiryMs("12:30:15:00", refMs), null, "Troppi segmenti vanno rifiutati");

  const validHm = parseExamExpiryMs("10:30", refMs);
  assert.equal(validHm, new Date(2026, 4, 15, 10, 30, 0, 0).getTime(), "10:30 valido deve risolvere nel giorno di nowMs");

  const validHms = parseExamExpiryMs("10:30:45", refMs);
  assert.equal(validHms, new Date(2026, 4, 15, 10, 30, 45, 0).getTime(), "10:30:45 valido deve includere i secondi");
});

test("deferredSolutions risolve scadenze HH:MM usando nowMs deterministico", () => {
  const beforeMs = new Date(2026, 4, 15, 10, 15, 0, 0).getTime();
  const atDeadlineMs = new Date(2026, 4, 15, 10, 30, 0, 0).getTime();
  const afterMs = new Date(2026, 4, 15, 10, 35, 0, 0).getTime();

  assert.equal(
    computeEffectiveDeferredDeadlineMs({ expiryIso: "10:30", nowMs: beforeMs }),
    atDeadlineMs,
    "computeEffectiveDeferredDeadlineMs deve supportare HH:MM rispetto a nowMs"
  );
  assert.equal(
    getEffectiveAutoReleaseDeadlineMs({ expiry: "10:30", nowMs: beforeMs }),
    atDeadlineMs,
    "getEffectiveAutoReleaseDeadlineMs deve supportare HH:MM rispetto a nowMs"
  );
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      autoReleaseSolutions: true,
      expiry: "10:30",
      nowMs: beforeMs,
    }),
    false,
    "Prima delle 10:30 le soluzioni differite restano bloccate"
  );
  assert.equal(
    isDeferredUnlockedForStudent({
      deferSolutions: true,
      autoReleaseSolutions: true,
      expiry: "10:30",
      nowMs: afterMs,
    }),
    true,
    "Dopo le 10:30 le soluzioni differite si sbloccano automaticamente"
  );
  assert.equal(
    getEffectiveAutoReleaseDeadlineMs({ expiry: "25:99", nowMs: beforeMs }),
    null,
    "Un orario malformato non produce scadenza fittizia"
  );
});

test("archiveCleanup: selectArchivableSessions archivia vecchie sessioni legacy HH:MM ma protegge quelle odierne ancora attive", () => {
  const nowMs = new Date(2026, 4, 15, 9, 30, 0, 0).getTime();
  const oldCreatedIso = new Date(2025, 10, 10, 8, 30, 0, 0).toISOString();
  const todayCreatedIso = new Date(2026, 4, 15, 8, 30, 0, 0).toISOString();

  const archivable = selectArchivableSessions(
    [
      {
        pin: "OLDHM",
        sessionId: "sess_old_hm",
        teacherEmail: "docente@scuola.it",
        title: "Verifica storica con scadenza oraria",
        active: true,
        expiry: "10:30",
        createdAt: oldCreatedIso,
      },
      {
        pin: "LIVEHM",
        sessionId: "sess_live_hm",
        teacherEmail: "docente@scuola.it",
        title: "Verifica di oggi ancora in corso",
        active: true,
        expiry: "10:30",
        createdAt: todayCreatedIso,
      },
    ],
    { preset: "90d", nowMs }
  );

  assert.deepEqual(
    archivable.map((s) => s.pin),
    ["OLDHM"],
    "Solo la sessione storica HH:MM (creata mesi fa) deve risultare archiviabile; quella odierna attiva fino alle 10:30 va protetta"
  );
});

test("gradebookExport: consegne Zero-PII esportano il codice pulito senza dominio sintetico", () => {
  const zeroPiiSub: SavedSubmission = {
    id: "sub_zp_csv_1",
    Timestamp: "2026-11-10T09:15:00Z",
    Docente_Email: "prof@scuola.it",
    Tipo: "Quiz",
    Pin: "ZP3B",
    Session_Titolo: "Verifica Storia",
    Nome: "Bianchi Giulia (3B-02)",
    Email: "3b-02@anonimo.zeropii.local",
    Classe: "3B",
    Pseudo_Id: "3B-02",
    Zero_PII: true,
    Voto_Suggerito: "8.0 (8)",
    Autovalutazione: "8",
    AntiCopia_TabSwitch: 0,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_InfractionsLog: "[]",
    Full_Evaluation: "{}",
    Risposte_Studente: "{}",
    Convalida_Docente_At: "2026-11-10T10:00:00Z",
  };
  const csv = buildElectronicRegisterCsv([zeroPiiSub], {
    preset: "argo_didup",
    roundingMode: "halves",
    blindMode: false,
    onlyValidated: false,
  });
  assert.ok(csv.includes("Bianchi Giulia (3B-02)"));
  assert.ok(csv.includes("3B-02"));
  assert.ok(!csv.includes("@anonimo.zeropii.local"), "Il CSV non deve contenere email sintetiche .local");
});

test("zeroPii: raggruppamento classe e studente unisce consegne con codice riassegnato dal docente", () => {
  const baseSub: SavedSubmission = {
    id: "sub_zp_reassigned_1",
    Timestamp: "2026-11-01T09:00:00Z",
    Docente_Email: "prof@scuola.it",
    Tipo: "Quiz",
    Pin: "ZP01",
    Session_Titolo: "Verifica 1",
    Nome: "Studente 3B-04",
    Email: "3b-02@anonimo.zeropii.local",
    Classe: "3B",
    Pseudo_Id: "3B-04",
    Zero_PII: true,
    Voto_Suggerito: "7.0 (7)",
    Autovalutazione: "7",
    AntiCopia_TabSwitch: 0,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_InfractionsLog: "[]",
    Full_Evaluation: "{}",
    Risposte_Studente: "{}",
  };
  const secondSub: SavedSubmission = {
    ...baseSub,
    id: "sub_zp_reassigned_2",
    Timestamp: "2026-11-15T09:00:00Z",
    Pin: "ZP02",
    Session_Titolo: "Verifica 2",
    Email: "3b-04@anonimo.zeropii.local",
    Pseudo_Id: "3B-04",
    Voto_Suggerito: "8.0 (8)",
  };

  assert.equal(getSubmissionStudentGroupKey(baseSub), "zeropii:3B-04");
  assert.equal(getSubmissionStudentGroupKey(secondSub), "zeropii:3B-04");
  assert.equal(formatSubmissionEmailOrCode(baseSub), "3B-04");
  assert.equal(formatSubmissionEmailOrCode(baseSub, { prefix: "🔐 Zero-PII · " }), "🔐 Zero-PII · 3B-04");
  assert.equal(
    formatSubmissionEmailOrCode({ Email: "mario.rossi@scuola.it" }),
    "mario.rossi@scuola.it"
  );

  const summaries = buildClassSummaries([baseSub, secondSub]);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].className, "3B");
  assert.equal(summaries[0].totalSubmissions, 2);
  assert.equal(
    summaries[0].uniqueStudents,
    1,
    "Lo stesso alunno Zero-PII con codice corretto dal docente non deve essere contato 2 volte"
  );
});

test("zeroPii: doesSubmissionBelongToZeroPiiCode isola lo storico dopo riassegnazione del codice", () => {
  // Alunno 3B-04 aveva digitato per errore 3B-02; il docente ha riassegnato Pseudo_Id a 3B-04
  const reassignedSub = {
    Email: "3b-02@anonimo.zeropii.local",
    Pseudo_Id: "3B-04",
    Zero_PII: true,
  };
  assert.equal(
    doesSubmissionBelongToZeroPiiCode(reassignedSub, "3B-04"),
    true,
    "L'alunno 3B-04 deve vedere la propria consegna riassegnata"
  );
  assert.equal(
    doesSubmissionBelongToZeroPiiCode(reassignedSub, "3B-02"),
    false,
    "L'alunno 3B-02 non deve vedere nello storico la consegna riassegnata ad un compagno"
  );
});

test("examExpiryGrading: isSubmissionEligibleForAutoAiRetry e selectAutoRecoverableExpiredNvSubmissions rispettano correzione automatica e Valutazione senza IA", () => {
  const nowMs = Date.parse("2026-12-08T10:30:00.000Z");
  const expiredIso = "2026-12-08T10:00:00.000Z";
  const futureIso = "2026-12-08T11:30:00.000Z";

  const makeNvSub = (overrides: Partial<SavedSubmission>): SavedSubmission => ({
    id: "nv_1",
    Timestamp: "2026-12-08T10:01:00.000Z",
    Docente_Email: "prof@scuola.it",
    Tipo: "Quiz",
    Pin: "EXP01",
    Session_Id: "run_exp01",
    Session_Titolo: "Verifica Storia",
    Nome: "Mario Rossi",
    Email: "mario@scuola.it",
    Classe: "3A",
    Voto_Suggerito: "N.V.",
    Autovalutazione: "Non espressa (consegna automatica a fine tempo)",
    AntiCopia_TabSwitch: 0,
    AntiCopia_IncollaBloccato: 0,
    AntiCopia_InfractionsLog: "[]",
    Full_Evaluation: JSON.stringify({
      suggestedGrade: "N.V.",
      evaluationMode: "pending",
      requiresManualReview: true,
    }),
    Risposte_Studente: "{}",
    ...overrides,
  });

  const subEligible = makeNvSub({ id: "sub_eligible" });
  const subNoAiFlagInEval = makeNvSub({
    id: "sub_no_ai_eval",
    Full_Evaluation: JSON.stringify({
      suggestedGrade: "N.V.",
      evaluationMode: "pending",
      requiresManualReview: true,
      aiOpenGradingDisabled: true,
    }),
  });
  const subNoAiSession = makeNvSub({ id: "sub_no_ai_sess", Pin: "NOAI1", Session_Id: "run_noai" });
  const subStillActive = makeNvSub({
    id: "sub_still_active",
    Pin: "LIVE1",
    Session_Id: "run_live1",
    Autovalutazione: "7",
  });
  const subAlreadyGraded = makeNvSub({
    id: "sub_graded",
    Voto_Suggerito: "7.5/10",
    Full_Evaluation: JSON.stringify({ suggestedGrade: "7.5/10", evaluationMode: "ai" }),
  });
  const subTooOld = makeNvSub({
    id: "sub_old",
    Timestamp: "2026-12-01T10:00:00.000Z",
  });
  const subTerminatedAutoExpired = makeNvSub({
    id: "sub_terminated_auto",
    Pin: "GONE1",
    Session_Id: "run_gone",
  });
  const subMaxRetried = makeNvSub({ id: "sub_max_retried" });

  assert.equal(isSubmissionEligibleForAutoAiRetry(subEligible, false), true);
  assert.equal(isSubmissionEligibleForAutoAiRetry(subEligible, true), false);
  assert.equal(isSubmissionEligibleForAutoAiRetry(subNoAiFlagInEval, false), false);
  assert.equal(isSubmissionEligibleForAutoAiRetry(subAlreadyGraded, false), false);

  // selectPendingNvSubmissionsForSession respects disableAiOpenGrading
  const pinEligible = selectPendingNvSubmissionsForSession([subEligible, subNoAiFlagInEval], "EXP01", "run_exp01", {
    disableAiOpenGrading: false,
  });
  assert.deepEqual(pinEligible.map((s) => s.id), ["sub_eligible"]);
  const pinDisabledAi = selectPendingNvSubmissionsForSession([subEligible], "EXP01", "run_exp01", {
    disableAiOpenGrading: true,
  });
  assert.equal(pinDisabledAi.length, 0);

  const attempted = new Map<string, number>([["sub_max_retried", 2]]);
  const recovered = selectAutoRecoverableExpiredNvSubmissions({
    submissions: [
      subEligible,
      subNoAiFlagInEval,
      subNoAiSession,
      subStillActive,
      subAlreadyGraded,
      subTooOld,
      subTerminatedAutoExpired,
      subMaxRetried,
    ],
    sessions: [
      { pin: "EXP01", sessionId: "run_exp01", expiry: expiredIso, active: true, disableAiOpenGrading: false },
      { pin: "NOAI1", sessionId: "run_noai", expiry: expiredIso, active: true, disableAiOpenGrading: true },
      { pin: "LIVE1", sessionId: "run_live1", expiry: futureIso, active: true, disableAiOpenGrading: false },
    ],
    nowMs,
    attemptedCounts: attempted,
    maxAttemptsPerSubmission: 2,
  });

  assert.deepEqual(
    recovered.map((s) => s.id),
    ["sub_eligible", "sub_terminated_auto"],
    "Deve selezionare automaticamente solo le N.V. scadute con correzione IA attiva ed entro il limite tentativi"
  );

  // partitionPendingNvSubmissions separates AI-recoverable N.V. from Valutazione senza IA manual-review N.V.
  const partitioned = partitionPendingNvSubmissions(
    [subEligible, subNoAiFlagInEval, subNoAiSession, subAlreadyGraded],
    [
      { pin: "EXP01", sessionId: "run_exp01", expiry: expiredIso, active: true, disableAiOpenGrading: false },
      { pin: "NOAI1", sessionId: "run_noai", expiry: expiredIso, active: true, disableAiOpenGrading: true },
    ]
  );
  assert.deepEqual(
    partitioned.aiRecoverable.map((s) => s.id),
    ["sub_eligible"],
    "Solo le N.V. con IA abilitata devono finire nel ricalcolo IA di massa"
  );
  assert.deepEqual(
    partitioned.manualNoAi.map((s) => s.id),
    ["sub_no_ai_eval", "sub_no_ai_sess"],
    "Le N.V. in modalità 'Valutazione senza IA' devono essere separate per la correzione manuale del docente"
  );
});

test("examExpiryGrading: selectDueSessionExpiryFinalizations scatta allo scadere esatto senza scartare sessioni appena scadute", () => {
  const seenFutureKeys = new Set<string>();
  const alreadyFinalizedKeys = new Set<string>();
  const baseExpiry = "2026-12-08T10:00:00.000Z";
  const extExpiry = "2026-12-08T10:15:00.000Z";

  const sessions = [
    { pin: "LIVE1", sessionId: "run_1", expiry: baseExpiry, maxExtendedExpiry: extExpiry, active: true, archived: false },
    { pin: "TERM1", sessionId: "run_t", expiry: "2026-12-08T09:50:00.000Z", active: false, archived: false },
    { pin: "ARCH1", sessionId: "run_a", expiry: "2026-12-08T09:50:00.000Z", active: true, archived: true },
    { pin: "OLD01", sessionId: "run_old", expiry: "2026-12-08T02:00:00.000Z", active: true, archived: false },
    { pin: "REC01", sessionId: "run_rec", expiry: "2026-12-08T09:30:00.000Z", active: true, archived: false },
  ];

  // 1. Before base expiry (09:59:55): LIVE1 is recorded as future, REC01 (<6h) triggers immediately, OLD01/TERM1/ARCH1 skipped
  const tBefore = Date.parse("2026-12-08T09:59:55.000Z");
  const dueBefore = selectDueSessionExpiryFinalizations({
    sessions,
    nowMs: tBefore,
    seenFutureKeys,
    alreadyFinalizedKeys,
  });
  assert.deepEqual(dueBefore.map((d) => d.pin), ["REC01"]);
  assert.equal(dueBefore[0].delayMs, 2500);

  // 2. Right after base expiry (10:00:02): LIVE1 MUST trigger with ~16s remaining grace window
  const tAfterBase = Date.parse("2026-12-08T10:00:02.000Z");
  const dueAfterBase = selectDueSessionExpiryFinalizations({
    sessions,
    nowMs: tAfterBase,
    seenFutureKeys,
    alreadyFinalizedKeys,
  });
  assert.deepEqual(dueAfterBase.map((d) => d.pin), ["LIVE1"]);
  assert.equal(dueAfterBase[0].delayMs, 16_000);

  // 3. Re-checking 2s later must NOT double-trigger base expiry
  const dueDedup = selectDueSessionExpiryFinalizations({
    sessions,
    nowMs: Date.parse("2026-12-08T10:00:04.000Z"),
    seenFutureKeys,
    alreadyFinalizedKeys,
  });
  assert.equal(dueDedup.length, 0);

  // 4. After maxExtendedExpiry (10:15:01): LIVE1 triggers second sweep for extended cohort
  const dueAfterExt = selectDueSessionExpiryFinalizations({
    sessions,
    nowMs: Date.parse("2026-12-08T10:15:01.000Z"),
    seenFutureKeys,
    alreadyFinalizedKeys,
  });
  assert.deepEqual(dueAfterExt.map((d) => d.pin), ["LIVE1"]);
  assert.equal(dueAfterExt[0].delayMs, 17_000);
});

test("examExpiryGrading: selectOrphanedArchivedSessionsToPurge pulisce solo sessioni chiuse già sbloccate senza consegne bloccate", () => {
  const nowMs = Date.parse("2026-12-08T12:00:00.000Z");
  const pastExpiry = "2026-12-08T10:00:00.000Z";
  const futureExpiry = "2026-12-08T13:00:00.000Z";

  const pins = selectOrphanedArchivedSessionsToPurge({
    nowMs,
    sessions: [
      // 1. Active session -> NEVER purge
      { pin: "ACT01", sessionId: "r1", active: true, archived: false, deferSolutions: true, solutionsReleased: true },
      // 2. Archived, still manually locked -> NEVER purge
      { pin: "LOCK1", sessionId: "r2", active: false, archived: true, deferSolutions: true, solutionsReleased: false, autoReleaseSolutions: false },
      // 3. Archived, unlocked globally, BUT still has a locked submission awaiting reconciliation -> wait!
      { pin: "WAIT1", sessionId: "r3", active: false, archived: true, deferSolutions: true, solutionsReleased: true },
      // 4. Archived, manually released, 0 locked submissions -> PURGE
      { pin: "DONE1", sessionId: "r4", active: false, archived: true, deferSolutions: true, solutionsReleased: true },
      // 5. Archived, matured autoReleaseSolutions, 0 locked submissions -> PURGE
      { pin: "AUTO1", sessionId: "r5", active: false, archived: true, deferSolutions: true, solutionsReleased: false, autoReleaseSolutions: true, expiry: pastExpiry },
      // 6. Archived, autoReleaseSolutions NOT YET matured -> NEVER purge
      { pin: "SOON1", sessionId: "r6", active: false, archived: true, deferSolutions: true, solutionsReleased: false, autoReleaseSolutions: true, expiry: futureExpiry },
    ],
    submissions: [
      { Pin: "WAIT1", Session_Id: "r3", Soluzioni_Differite: true },
      { Pin: "DONE1", Session_Id: "r4", Soluzioni_Differite: false },
    ],
  });

  assert.deepEqual(pins, ["DONE1", "AUTO1"]);
});

test("formatSelfAssessmentDisplay: formatta voti numerici/scolastici ed evita '/10' su marker di consegna automatica", () => {
  assert.deepEqual(formatSelfAssessmentDisplay("7"), { text: "7/10", isNumeric: true });
  assert.deepEqual(formatSelfAssessmentDisplay("7,5"), { text: "7,5/10", isNumeric: true });
  assert.deepEqual(formatSelfAssessmentDisplay("7+"), { text: "7+/10", isNumeric: true });
  assert.deepEqual(formatSelfAssessmentDisplay("7½"), { text: "7½/10", isNumeric: true });
  assert.deepEqual(formatSelfAssessmentDisplay("8 / 10"), { text: "8/10", isNumeric: true });
  assert.deepEqual(
    formatSelfAssessmentDisplay("Non espressa (consegna automatica a fine tempo)"),
    { text: "Non espressa (consegna automatica a fine tempo)", isNumeric: false }
  );
  assert.deepEqual(
    formatSelfAssessmentDisplay("Non espressa (consegna automatica a fine tempo)", { compact: true }),
    { text: "Non espr.", isNumeric: false }
  );
  assert.deepEqual(
    formatSelfAssessmentDisplay("Non espressa (chiusura automatica a fine tempo)", { compact: true }),
    { text: "Non espr.", isNumeric: false }
  );
  assert.deepEqual(
    formatSelfAssessmentDisplay("", { emptyLabel: "- / 10" }),
    { text: "- / 10", isNumeric: false }
  );
  assert.deepEqual(
    formatSelfAssessmentDisplay(null),
    { text: "—", isNumeric: false }
  );
});

test("rosterDocumentImport & parseStudentRostersByClass: estrae DOCX con tabelle e intestazioni multi-classe scartando email", () => {
  const docxXml = `
    <w:document><w:body>
      <w:p><w:r><w:t>Classe 1A - A.S. 2026/2027</w:t></w:r></w:p>
      <w:p><w:r><w:t>1. Bianchi Luca luca.bianchi@scuola.edu.it</w:t></w:r></w:p>
      <w:p><w:r><w:t>2. Rossi Marco &lt;marco.rossi@scuola.it&gt;</w:t></w:r></w:p>
      <w:p><w:r><w:t>Classe 2B INF</w:t></w:r></w:p>
      <w:tbl>
        <w:tr>
          <w:tc><w:p><w:r><w:t>Cognome</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Nome</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Email</w:t></w:r></w:p></w:tc>
        </w:tr>
        <w:tr>
          <w:tc><w:p><w:r><w:t>Conti</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Sara</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>sara.conti@scuola.it</w:t></w:r></w:p></w:tc>
        </w:tr>
        <w:tr>
          <w:tc><w:p><w:r><w:t>D&apos;Amico</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Giulia</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>giulia.damico@scuola.it</w:t></w:r></w:p></w:tc>
        </w:tr>
      </w:tbl>
    </w:body></w:document>
  `;
  const text = extractTextFromDocxXml(docxXml);
  const parsed = parseStudentRostersByClass(text);
  assert.equal(parsed.classes.length, 2);
  assert.deepEqual(parsed.classes[0], {
    className: "1A",
    names: ["Bianchi Luca", "Rossi Marco"],
  });
  assert.deepEqual(parsed.classes[1], {
    className: "2B INF",
    names: ["Conti Sara", "D'Amico Giulia"],
  });
  assert.equal(parsed.strippedEmailsCount, 4);
  assert.equal(parsed.unassignedNames.length, 0);
});

test("rosterDocumentImport & parseStudentRostersByClass: gestisce HTML-as-.doc con colonna Classe e RTF-as-.doc con accenti", () => {
  const htmlDoc = `
    <html><head><style>td{color:black}</style></head><body>
      <table>
        <tr><th>Classe</th><th>Cognome</th><th>Nome</th><th>Email</th></tr>
        <tr><td>3&ordf; A</td><td>Esposito</td><td>Elena</td><td>elena@scuola.it</td></tr>
        <tr><td>3A</td><td>Ferrari</td><td>Matteo</td><td>matteo@scuola.it</td></tr>
        <tr><td>4B</td><td>Niccol&ograve;</td><td>Verdi</td><td>niccolo@scuola.it</td></tr>
      </table>
    </body></html>
  `;
  const htmlText = extractTextFromHtmlDoc(htmlDoc);
  const parsedHtml = parseStudentRostersByClass(htmlText);
  assert.deepEqual(parsedHtml.classes, [
    { className: "3A", names: ["Esposito Elena", "Ferrari Matteo"] },
    { className: "4B", names: ["Niccolò Verdi"] },
  ]);
  assert.equal(parsedHtml.strippedEmailsCount, 3);

  const rtfDoc = `{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}Classe 5C\\par Bianchi Niccol\\'f2 - niccolo@scuola.it\\par De Santis Jos\\'e8 (jose@scuola.it)\\par}`;
  const rtfText = extractTextFromRtf(rtfDoc);
  const parsedRtf = parseStudentRostersByClass(rtfText);
  assert.deepEqual(parsedRtf.classes, [
    { className: "5C", names: ["Bianchi Niccolò", "De Santis Josè"] },
  ]);
  assert.equal(parsedRtf.strippedEmailsCount, 2);

  // Also verify single-class parseStudentNamesList strips inline emails cleanly
  assert.deepEqual(
    parseStudentNamesList("1. Bianchi Luca luca@scuola.it\nRossi Marco - marco@istituto.edu.it\nSoloMail@scuola.it"),
    ["Bianchi Luca", "Rossi Marco"]
  );

  // Regression: self-closing <w:p/> before <w:tbl> must NOT swallow the table, and extended headers work
  const docxWithEmptyP = `
    <w:document><w:body>
      <w:p><w:r><w:t>Elenco classi istituto</w:t></w:r></w:p>
      <w:p w14:paraId="0001"/>
      <w:tbl>
        <w:tr>
          <w:tc><w:p><w:r><w:t>Classe/Sezione</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Cognome e Nome</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Mail istituzionale</w:t></w:r></w:p></w:tc>
        </w:tr>
        <w:tr>
          <w:tc><w:p><w:r><w:t>1A</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Russo Chiara</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>chiara.russo@scuola.it</w:t></w:r></w:p></w:tc>
        </w:tr>
        <w:tr>
          <w:tc><w:p><w:r><w:t>2B</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Moretti Davide</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>davide.moretti@scuola.it</w:t></w:r></w:p></w:tc>
        </w:tr>
      </w:tbl>
    </w:body></w:document>
  `;
  const parsedEmptyP = parseStudentRostersByClass(extractTextFromDocxXml(docxWithEmptyP));
  assert.deepEqual(parsedEmptyP.classes, [
    { className: "1A", names: ["Russo Chiara"] },
    { className: "2B", names: ["Moretti Davide"] },
  ]);
  assert.equal(parsedEmptyP.strippedEmailsCount, 2);

  assert.equal(inferClassNameFromFilename("elenco_3B.docx"), "3B");
  assert.equal(inferClassNameFromFilename("Classe 4A INF.doc"), "4A INF");
  assert.equal(inferClassNameFromFilename("tutte_le_classi.docx"), "");
});

test("parseStudentRostersByClass: riconosce intestazioni con virgole/indirizzi/ordinali, celle unite verticalmente e classe inline", () => {
  const realWorldWordText = [
    "Classe 3º B, Informatica - A.S. 2026/2027",
    "Bianchi Luca luca.bianchi@scuola.it",
    "Conti Sara sara.conti@scuola.it",
    "4A Liceo Scientifico",
    "Rossi Marco marco.rossi@scuola.it",
    "Terza C",
    "Ferrari Giulia giulia@scuola.it",
  ].join("\n");
  const parsedSections = parseStudentRostersByClass(realWorldWordText);
  assert.deepEqual(parsedSections.classes, [
    { className: "3B INFORMATICA", names: ["Bianchi Luca", "Conti Sara"] },
    { className: "4A LICEO SCIENTIFICO", names: ["Rossi Marco"] },
    { className: "3C", names: ["Ferrari Giulia"] },
  ]);
  assert.equal(parsedSections.strippedEmailsCount, 4);

  // Vertically merged table where Classe is only on the first row of each group
  const mergedTableText = [
    "Classe\tCognome\tNome\tEmail",
    "1A\tEsposito\tElena\telena@scuola.it",
    "\tMoretti\tDavide\tdavide@scuola.it",
    "2B\tRusso\tChiara\tchiara@scuola.it",
    "\tGallo\tMatteo\tmatteo@scuola.it",
  ].join("\n");
  const parsedMerged = parseStudentRostersByClass(mergedTableText);
  assert.deepEqual(parsedMerged.classes, [
    { className: "1A", names: ["Esposito Elena", "Moretti Davide"] },
    { className: "2B", names: ["Russo Chiara", "Gallo Matteo"] },
  ]);

  // Inline class tokens on space-separated lines (must NOT mistake "3A Bianchi Luca" for a class heading!)
  const inlineText = [
    "3A Bianchi Luca luca@scuola.it",
    "3A Conti Sara",
    "Rossi Marco (4B) marco@scuola.it",
    "Verdi Anna - 5C - anna@scuola.it",
  ].join("\n");
  const parsedInline = parseStudentRostersByClass(inlineText);
  assert.deepEqual(parsedInline.classes, [
    { className: "3A", names: ["Bianchi Luca", "Conti Sara"] },
    { className: "4B", names: ["Rossi Marco"] },
    { className: "5C", names: ["Verdi Anna"] },
  ]);
  assert.equal(parsedInline.strippedEmailsCount, 3);
});

test("parseStudentRostersByClass: gestisce export Google Workspace con gruppi 1AO_RELIGIONE (9), 2AIO_IRC (10), 5IA_RELIGIONE_CATTOLICA (25) e divisori Classi prime/seconde", () => {
  const workspaceExport = [
    "Alunni Religione Cattolica – Email scolastiche",
    "Docente: MARIO ROSSI | Estrazione: 26 novembre 2026 | 3 gruppi – 6 alunni",
    "Classi prime",
    "1AO_RELIGIONE (2)",
    "Alunno\tEmail",
    "BIANCHI LUCA\tbian.luca.01@scuola.it",
    "D'ANGELO SOFIA\td'an.sofi.02@scuola.it",
    "Classi seconde",
    "2AIO_IRC (2)",
    "Alunno\tEmail",
    "CONTI MARCO\tcont.marc.03@scuola.it",
    "FERRARI ELENA\tferr.elen.04@scuola.it",
    "Classi quinte",
    "5IA_RELIGIONE_CATTOLICA (2)",
    "Alunno\tEmail",
    "MORETTI DAVIDE\tmore.davi.05@scuola.it",
    "RUSSO CHIARA\truss.chia.06@scuola.it",
    "1A_INF (1)",
    "Alunno\tEmail",
    "GALLO MATTEO\tgall.matt.07@scuola.it",
  ].join("\n");

  const parsed = parseStudentRostersByClass(workspaceExport);
  assert.deepEqual(parsed.classes, [
    { className: "1AO", names: ["BIANCHI LUCA", "D'ANGELO SOFIA"] },
    { className: "2AIO", names: ["CONTI MARCO", "FERRARI ELENA"] },
    { className: "5IA", names: ["MORETTI DAVIDE", "RUSSO CHIARA"] },
    { className: "1A INF", names: ["GALLO MATTEO"] },
  ]);
  assert.equal(parsed.strippedEmailsCount, 7);

  // Also verify apostrophe in inline email is completely stripped
  assert.deepEqual(
    parseStudentNamesList("BO' CHIARA bo'.chia.54@scuola.it\nD'AMICO LUCA d'am.luca.29@scuola.it"),
    ["BO' CHIARA", "D'AMICO LUCA"]
  );
});

test("buildPrintableCodeSlipsForAllClassesHtml: ordina le classi, inserisce page-break per classe e fa escape HTML", () => {
  const r5 = generateClassRoster("5IA", ["Moretti Davide"], null, "2026/2027");
  const r1 = generateClassRoster("1AO", ["Bianchi <script>alert(1)</script> Luca", "Conti Sara"], null, "2026/2027");
  const r2 = generateClassRoster("2AIO", ["Verdi Elena"], null, "2026/2027");
  const html = buildPrintableCodeSlipsForAllClassesHtml([r5, r2, r1]);

  assert.ok(html.includes("3 classi (4 alunni)"), "Deve riportare il riepilogo di classi e alunni");
  assert.ok(html.includes("class=\"class-section page-break\""), "Ogni classe successiva deve iniziare su pagina separata");
  assert.ok(!html.includes("<script>alert(1)</script>"), "Deve eseguire escape HTML sui nominativi");
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "Il testo escapato deve comparire in sicurezza");

  const idx1 = html.indexOf("Classe 1AO");
  const idx2 = html.indexOf("Classe 2AIO");
  const idx5 = html.indexOf("Classe 5IA");
  assert.ok(idx1 > 0 && idx2 > idx1 && idx5 > idx2, "Le classi devono essere ordinate in ordine naturale (1AO < 2AIO < 5IA)");
  assert.ok(html.includes("print-color-adjust: exact"), "Il CSS di stampa deve preservare i colori dei badge");
});

test("CodeReview Follow-up: sezioni a 3 lettere (2AIO) in filename/inline, filtro divisori in parseStudentNamesList e ordinamento naturale classi", () => {
  assert.equal(inferClassNameFromFilename("2AIO_IRC.docx"), "2AIO");
  assert.equal(inferClassNameFromFilename("1AO_RELIGIONE.doc"), "1AO");
  assert.equal(inferClassNameFromFilename("5IA_RELIGIONE_CATTOLICA.csv"), "5IA");

  const inlineThreeLetter = parseStudentRostersByClass(
    "2AIO Bianchi Luca luca@scuola.it\nRossi Marco (2AIO) marco@scuola.it\nConti Sara - 5IA"
  );
  assert.deepEqual(inlineThreeLetter.classes, [
    { className: "2AIO", names: ["Bianchi Luca", "Rossi Marco"] },
    { className: "5IA", names: ["Conti Sara"] },
  ]);

  const flatWithDividers = parseStudentNamesList(
    "Docente: MARIO ROSSI | Estrazione: 2026\nClassi prime\nAlunno\tEmail\nBianchi Luca\tluca@scuola.it\nPagina 1 di 2"
  );
  assert.deepEqual(flatWithDividers, ["Bianchi Luca"]);

  const r1 = generateClassRoster("5IA", ["A B"]);
  const r2 = generateClassRoster("1AO", ["C D"]);
  const r3 = generateClassRoster("2AIO", ["E F"]);
  assert.notEqual(r1.id, r2.id);
  const sorted = sortZeroPiiRostersByClass([r1, r3, r2]);
  assert.deepEqual(sorted.map((r) => r.className), ["1AO", "2AIO", "5IA"]);
});

test("CodeReview Round 2: resolveMatchingAllowedClass riconcilia prefissi Zero-PII (4AINF -> 4A INF) e resolveZeroPiiDisplayName espone className", () => {
  assert.equal(resolveMatchingAllowedClass("4AINF", ["4A INF", "5B"]), "4A INF");
  assert.equal(resolveMatchingAllowedClass("2AIO", ["1AO", "2AIO"]), "2AIO");
  assert.equal(resolveMatchingAllowedClass("3B", ["4A INF", "5B"]), null);

  const roster = generateClassRoster("4A INF", ["Bianchi Luca"], null, "2026/2027");
  const lookup = buildZeroPiiLookupMap([roster]);
  const resolved = resolveZeroPiiDisplayName(
    { Zero_PII: true, Pseudo_Id: roster.entries[0].code, Nome: `Studente ${roster.entries[0].code}` },
    lookup
  );
  assert.equal(resolved.isDecoded, true);
  assert.equal(resolved.displayName, "Bianchi Luca");
  assert.equal(resolved.className, "4A INF");
});

test("rosterDocumentImport: extractTextFromOdtXml estrae tabelle multi-classe e extractTextFromLegacyBinaryDoc rifiuta binari non validi con messaggio chiaro", () => {
  const odtXml = `
    <office:text>
      <text:h>3B_RELIGIONE (2)</text:h>
      <table:table>
        <table:table-row>
          <table:table-cell><text:p>Alunno</text:p></table:table-cell>
          <table:table-cell><text:p>Email</text:p></table:table-cell>
        </table:table-row>
        <table:table-row>
          <table:table-cell><text:p>Rossi<text:s text:c="1"/>Mario</text:p></table:table-cell>
          <table:table-cell><text:p>mario.rossi@scuola.it</text:p></table:table-cell>
        </table:table-row>
        <table:table-row>
          <table:table-cell><text:p>Bianchi&apos;s Giulia</text:p></table:table-cell>
          <table:table-cell><text:p>giulia.bianchi@scuola.it</text:p></table:table-cell>
        </table:table-row>
      </table:table>
    </office:text>
  `;
  const extracted = extractTextFromOdtXml(odtXml);
  assert.ok(extracted.includes("3B_RELIGIONE (2)"));
  assert.ok(extracted.includes("Rossi Mario\tmario.rossi@scuola.it"));
  assert.ok(extracted.includes("Bianchi's Giulia\tgiulia.bianchi@scuola.it"));

  const parsed = parseStudentRostersByClass(extracted);
  assert.deepEqual(parsed.classes, [
    { className: "3B", names: ["Rossi Mario", "Bianchi's Giulia"] },
  ]);

  assert.throws(
    () => extractTextFromLegacyBinaryDoc(new Uint8Array([0x00, 0x01, 0x02, 0x03])),
    /Apri il file in Word\/LibreOffice/
  );
});

test("Google Forms Formatting Fidelity: preserva a capo, descrizioni, blocchi testo, sezioni, griglie, scale e ordine esatto restando Quiz", () => {
  const apiPayload = {
    info: {
      title: "Verifica di Letteratura",
      description: "Leggi con attenzione.\nTempo: 45 minuti.\n\nBuon lavoro!",
    },
    items: [
      {
        itemId: "txt_intro",
        title: "Brano di riferimento",
        description: "Nel mezzo del cammin di nostra vita\nmi ritrovai per una selva oscura.",
        textItem: {},
      },
      {
        itemId: "q_short",
        title: "Autore dell'opera",
        description: "Indica nome e cognome.",
        questionItem: {
          question: {
            required: true,
            textQuestion: { paragraph: false },
          },
        },
      },
      {
        itemId: "q_mc1",
        title: "Analizza i versi:\n1) Che metro è usato?\n2) Qual è la rima?",
        description: "Scegli una sola risposta.",
        questionItem: {
          question: {
            required: true,
            choiceQuestion: {
              type: "RADIO",
              options: [{ value: "Endecasillabi a rima incatenata" }, { value: "Settenari liberi" }],
            },
            grading: {
              pointValue: 2,
              correctAnswers: { answers: [{ value: "Endecasillabi a rima incatenata" }] },
              whenRight: { text: "Esatto!\nTerzina dantesca ABA BCB." },
            },
          },
        },
      },
      {
        itemId: "sec_2",
        title: "Sezione 2: Analisi e valutazione",
        description: "Rispondi a tutte le righe della griglia\ne indica il livello sulla scala.",
        pageBreakItem: {},
      },
      {
        itemId: "q_grid",
        title: "Associa i personaggi",
        description: "Per ogni riga scegli la cantica.",
        questionGroupItem: {
          grid: {
            columns: {
              type: "RADIO",
              options: [{ value: "Inferno" }, { value: "Purgatorio" }, { value: "Paradiso" }],
            },
          },
          questions: [
            { rowQuestion: { title: "Caronte" } },
            { rowQuestion: { title: "Catone" } },
          ],
        },
      },
      {
        itemId: "q_scale",
        title: "Quanto hai trovato chiaro il testo?",
        questionItem: {
          question: {
            scaleQuestion: { low: 1, high: 5, lowLabel: "Poco", highLabel: "Molto" },
          },
        },
      },
    ],
  };

  const linked = buildLinkedFormFromApi(apiPayload, {
    sourceUrl: "https://docs.google.com/forms/d/1TestFormattingId12345/edit",
  });
  assert.ok(linked);
  assert.equal(linked.description, "Leggi con attenzione.\nTempo: 45 minuti.\n\nBuon lavoro!");
  assert.equal(linked.questions.length, 4);
  assert.deepEqual(linked.questions[0].introBlocks, [
    {
      title: "Brano di riferimento",
      body: "Nel mezzo del cammin di nostra vita\nmi ritrovai per una selva oscura.",
    },
  ]);
  assert.equal(linked.questions[0].shortAnswer, true);
  assert.equal(linked.questions[0].description, "Indica nome e cognome.");
  assert.equal(linked.questions[1].question, "Analizza i versi:\n1) Che metro è usato?\n2) Qual è la rima?");
  assert.equal(linked.questions[1].explanation, "Esatto!\nTerzina dantesca ABA BCB.");
  assert.equal(linked.questions[2].section, "Sezione 2: Analisi e valutazione");
  assert.equal(
    linked.questions[2].sectionDescription,
    "Rispondi a tutte le righe della griglia\ne indica il livello sulla scala."
  );

  const built = buildExamFromLinkedForm(linked);
  const exam = JSON.parse(built.examJson);
  assert.equal(isWorkbookExamData(exam), false, "Un modulo Google con sezioni deve restare Quiz");
  assert.equal(exam.preserveOrder, true);
  assert.equal(exam.description, "Leggi con attenzione.\nTempo: 45 minuti.\n\nBuon lavoro!");
  assert.equal(exam.sections.length, 2);
  assert.equal(exam.sections[0].openEnded[0].order, 1);
  assert.equal(exam.sections[0].openEnded[0].shortAnswer, true);
  assert.equal(exam.sections[0].multipleChoice[0].order, 2);
  assert.equal(exam.sections[0].multipleChoice[0].explanation, "Esatto!\nTerzina dantesca ABA BCB.");
  assert.equal(exam.sections[1].title, "Sezione 2: Analisi e valutazione");
  assert.equal(
    exam.sections[1].description,
    "Rispondi a tutte le righe della griglia\ne indica il livello sulla scala."
  );
  assert.deepEqual(exam.sections[1].openEnded[0].grid, {
    rows: ["Caronte", "Catone"],
    columns: ["Inferno", "Purgatorio", "Paradiso"],
    type: "RADIO",
  });
  assert.equal(exam.sections[1].openEnded[0].description, "Per ogni riga scegli la cantica.");
  assert.equal(exam.sections[1].openEnded[0].criteria, undefined);
  assert.deepEqual(exam.sections[1].openEnded[1].scale, {
    low: 1,
    high: 5,
    lowLabel: "Poco",
    highLabel: "Molto",
  });
  assert.equal(exam.sections[1].openEnded[1].criteria, undefined);

  // Lossless grid serialization & parsing round-trip (RADIO + CHECKBOX)
  const staiRows = ["Mi sento calmo", "Mi sento sicuro", "Sono teso → molto"];
  const staiCols = ["1 = Per nulla", "2 = Un po'", "3 = Abbastanza", "4 = Moltissimo"];
  const serialized = formatGridAnswerText({ 0: [1], 2: [0, 3] }, staiRows, staiCols);
  assert.equal(
    serialized,
    "1. Mi sento calmo → 2 = Un po'\n3. Sono teso → molto → 1 = Per nulla | 4 = Moltissimo"
  );
  const reparsed = parseGridAnswerText(serialized, staiRows, staiCols);
  assert.deepEqual(reparsed, { 0: [1], 2: [0, 3] });
});

test("Google Forms Questionnaire Fidelity: ungraded RADIO (Sì/No), CHECKBOX+Other, DROP_DOWN, date/time & required stay native interactive controls", () => {
  const apiSurvey = {
    info: { title: "Questionario Orientamento" },
    items: [
      {
        itemId: "sec4",
        title: "Identità, maturità, adattabilità e autonomia",
        description: "Domande per valutare identità, maturità, adattabilità e autonomia.",
        pageBreakItem: {},
      },
      {
        itemId: "q_yn",
        title: "Hai interessi ed impegni extrascolastici?",
        questionItem: {
          question: {
            required: true,
            choiceQuestion: {
              type: "RADIO",
              options: [{ value: "Sì" }, { value: "No" }],
            },
          },
        },
      },
      {
        itemId: "q_cb",
        title: "Quali attività pratichi?",
        questionItem: {
          question: {
            choiceQuestion: {
              type: "CHECKBOX",
              options: [{ value: "Sport" }, { value: "Musica" }, { isOther: true }],
            },
          },
        },
      },
      {
        itemId: "q_dd",
        title: "Classe frequentata",
        questionItem: {
          question: {
            required: true,
            choiceQuestion: {
              type: "DROP_DOWN",
              options: [{ value: "3A" }, { value: "4A" }, { value: "5A" }],
            },
          },
        },
      },
      {
        itemId: "q_date",
        title: "Data di compilazione",
        questionItem: {
          question: { dateQuestion: { includeYear: true } },
        },
      },
      {
        itemId: "q_time",
        title: "Orario preferito",
        questionItem: {
          question: { timeQuestion: {} },
        },
      },
    ],
  };

  const linked = buildLinkedFormFromApi(apiSurvey, {
    sourceUrl: "https://docs.google.com/forms/d/1SurveyTest1234567890/edit",
  });
  assert.ok(linked);
  const built = buildExamFromLinkedForm(linked);
  assert.equal(built.warnings.length, 0, "Nessun warning fasullo per domande di questionario senza chiave");
  const exam = JSON.parse(built.examJson);
  assert.equal(isWorkbookExamData(exam), false);
  assert.equal(exam.sections.length, 1);
  assert.equal(exam.sections[0].title, "Identità, maturità, adattabilità e autonomia");
  assert.equal(exam.sections[0].description, "Domande per valutare identità, maturità, adattabilità e autonomia.");

  const oe = exam.sections[0].openEnded;
  assert.equal(oe.length, 5);
  assert.deepEqual(oe[0].choice, { options: ["Sì", "No"], type: "RADIO" });
  assert.equal(oe[0].required, true);
  assert.equal(oe[0].criteria, undefined);
  assert.deepEqual(oe[1].choice, { options: ["Sport", "Musica"], type: "CHECKBOX", hasOther: true });
  assert.equal(oe[1].criteria, undefined);
  assert.deepEqual(oe[2].choice, { options: ["3A", "4A", "5A"], type: "DROP_DOWN" });
  assert.equal(oe[2].required, true);
  assert.equal(oe[3].inputType, "date");
  assert.equal(oe[3].criteria, undefined);
  assert.equal(oe[4].inputType, "time");
  assert.equal(oe[4].criteria, undefined);

  // Round-trip choice answer serialization & parsing
  const radioSerialized = formatChoiceAnswerText({ selected: ["Sì"], otherSelected: false, otherText: "" }, "RADIO");
  assert.equal(radioSerialized, "Sì");
  assert.deepEqual(parseChoiceAnswerText(radioSerialized, ["Sì", "No"], "RADIO", false), {
    selected: ["Sì"],
    otherSelected: false,
    otherText: "",
  });

  const cbSerialized = formatChoiceAnswerText(
    { selected: ["Sport"], otherSelected: true, otherText: "Teatro" },
    "CHECKBOX"
  );
  assert.equal(cbSerialized, "Sport\nAltro: Teatro");
  assert.deepEqual(parseChoiceAnswerText(cbSerialized, ["Sport", "Musica"], "CHECKBOX", true), {
    selected: ["Sport"],
    otherSelected: true,
    otherText: "Teatro",
  });
});

test("autoCorrectExamJSON: preserva Quiz/Moduli a sezioni con choice, grid, scale, inputType, required e preserveOrder", () => {
  const sectionedFormQuiz = {
    title: "Questionario STAI",
    description: "Istruzioni generali",
    preserveOrder: true,
    sections: [
      {
        id: "sec_1",
        title: "Sezione 1 - Identità",
        description: "Compila i dati",
        openEnded: [
          {
            id: "q_choice",
            question: "Hai interessi extrascolastici?",
            required: true,
            choice: { type: "RADIO", options: ["Sì", "No"] },
          },
          {
            id: "q_grid",
            question: "PARTE 1 - Come ti senti",
            required: true,
            grid: {
              type: "RADIO",
              rows: ["Mi sento calmo", "Mi sento sicuro"],
              columns: ["1 = Per nulla", "2 = Un po'"],
            },
          },
          {
            id: "q_date",
            question: "Data",
            required: false,
            inputType: "date",
          },
          {
            id: "q_scale",
            question: "Livello di fiducia",
            scale: { low: 1, high: 5, lowLabel: "Basso", highLabel: "Alto", kind: "linear" },
          },
        ],
      },
    ],
  };

  const res = autoCorrectExamJSON(JSON.stringify(sectionedFormQuiz));
  assert.equal(res.success, true);
  assert.equal(res.detectedType, "Quiz", "Un modulo a sezioni senza campi Workbook deve restare Quiz");
  const repaired: any = res.correctedObj;
  assert.equal(repaired.preserveOrder, true);
  assert.equal(repaired.description, "Istruzioni generali");
  assert.equal(Array.isArray(repaired.sections), true);
  assert.equal(repaired.sections.length, 1);
  assert.equal(repaired.sections[0].title, "Sezione 1 - Identità");
  assert.equal(repaired.sections[0].description, "Compila i dati");
  assert.equal(repaired.sections[0].openEnded.length, 4);
  assert.deepEqual(repaired.sections[0].openEnded[0].choice, { type: "RADIO", options: ["Sì", "No"] });
  assert.equal(repaired.sections[0].openEnded[0].required, true);
  assert.deepEqual(repaired.sections[0].openEnded[1].grid, {
    type: "RADIO",
    rows: ["Mi sento calmo", "Mi sento sicuro"],
    columns: ["1 = Per nulla", "2 = Un po'"],
  });
  assert.equal(repaired.sections[0].openEnded[2].inputType, "date");
  assert.equal(repaired.sections[0].openEnded[2].required, false);
  assert.deepEqual(repaired.sections[0].openEnded[3].scale, {
    low: 1,
    high: 5,
    lowLabel: "Basso",
    highLabel: "Alto",
    kind: "linear",
  });
});

test("buildExamPreviewSummary: stima durata realistica per questionari con griglie, scelte, scale e risposte brevi", () => {
  const surveyExam = {
    title: "Questionario Orientamento",
    sections: [
      {
        id: "sec_1",
        title: "Sezione 1",
        openEnded: [
          ...Array.from({ length: 10 }, (_, i) => ({
            id: `c_${i}`,
            question: `Scelta ${i + 1}`,
            choice: { type: "RADIO", options: ["Sì", "No"] },
          })),
          {
            id: "g_1",
            question: "STAI 20 righe",
            grid: {
              type: "RADIO",
              rows: Array.from({ length: 20 }, (_, i) => `Riga ${i + 1}`),
              columns: ["1", "2", "3", "4"],
            },
          },
          { id: "d_1", question: "Data", inputType: "date" },
        ],
      },
    ],
  };

  const summary = buildExamPreviewSummary(surveyExam);
  assert.equal(summary.examType, "Quiz");
  assert.equal(summary.openEndedCount, 12);
  // 10 * 0.75 (7.5) + 20 * 0.25 (5) + 0.5 = 13 min (instead of old 12 * 5 = 60 min!)
  assert.equal(summary.estimatedMinutes, 13);
});

test("pdfExport: createBlankExamPaperPdfDoc stampa fedelmente griglie, scelte con Altro, scale, date, descrizioni e sezioni", () => {
  const texts: string[] = [];
  let rectCount = 0;
  let lineCount = 0;
  class FakeJsPDF {
    setFont() {}
    setFontSize() {}
    setTextColor() {}
    setDrawColor() {}
    setFillColor() {}
    addPage() {}
    roundedRect() { rectCount++; }
    rect() { rectCount++; }
    line() { lineCount++; }
    addImage() {}
    splitTextToSize(str: string) {
      return String(str).split(/\r?\n/);
    }
    text(str: string | string[]) {
      if (Array.isArray(str)) texts.push(...str.map(String));
      else texts.push(String(str));
    }
  }

  const formExam = {
    title: "Questionario STAI",
    description: "Istruzioni introduttive del questionario",
    preserveOrder: true,
    sections: [
      {
        id: "sec_1",
        title: "Sezione 1 - Identita",
        description: "Compila ogni voce con sincerita.",
        openEnded: [
          {
            id: "q_choice",
            order: 1,
            required: true,
            question: "Hai interessi extrascolastici?",
            choice: { type: "CHECKBOX", options: ["Sport", "Musica"], hasOther: true },
          },
          {
            id: "q_grid",
            order: 2,
            required: true,
            question: "PARTE 1 - Come ti senti adesso",
            introBlocks: [{ title: "Nota", body: "Rispondi spontaneamente." }],
            grid: {
              type: "RADIO",
              rows: ["Mi sento calmo", "Mi sento sicuro"],
              columns: ["1 = Per nulla", "2 = Un po'"],
            },
          },
          {
            id: "q_scale",
            order: 3,
            question: "Quanto sei soddisfatto?",
            scale: { low: 1, high: 4, lowLabel: "Per nulla", highLabel: "Moltissimo" },
          },
          {
            id: "q_date",
            order: 4,
            question: "Data compilazione",
            inputType: "date",
          },
        ],
      },
    ],
  };

  createBlankExamPaperPdfDoc(formExam, FakeJsPDF, { includeTeacherKeyPage: false });
  const joined = texts.join("\n");
  assert.ok(joined.includes("Istruzioni introduttive del questionario"));
  assert.ok(joined.includes("Compila ogni voce con sincerita."));
  assert.ok(joined.includes("1. Hai interessi extrascolastici? (obbligatoria)"));
  assert.ok(joined.includes("[  ] Sport"));
  assert.ok(joined.includes("[  ] Altro:"));
  assert.ok(joined.includes("Rispondi spontaneamente."));
  assert.ok(joined.includes("1. Mi sento calmo"));
  assert.ok(joined.includes("2. Mi sento sicuro"));
  assert.ok(joined.includes("(  )"));
  assert.ok(joined.includes("Per nulla   ( 1 )   ( 2 )   ( 3 )   ( 4 )   Moltissimo"));
  assert.ok(joined.includes("Data:   ____  /  ____  /  ________"));
  assert.ok(rectCount >= 4, "La griglia deve disegnare celle vettoriali");
  assert.ok(lineCount >= 4, "La griglia deve disegnare separatori di colonna");
});

test("Anti-Cheat Audit: evaluateSplitScreenGeometry rileva split-screen su desktop/tablet anche durante digitazione e protegge tastiera mobile", () => {
  // Desktop PC with textarea focused + horizontal 50% split-screen -> MUST trigger
  const desktopSideBySide = evaluateSplitScreenGeometry({
    screenW: 1920,
    screenH: 1080,
    innerW: 940,
    innerH: 1000,
    isMobileTouch: false,
    isIPhone: false,
    isInputFocused: true,
    isKeyboardShiftActive: true,
  });
  assert.equal(desktopSideBySide.isSplit, true);
  assert.equal(desktopSideBySide.mode, "horizontal");

  // Desktop PC with textarea focused + floating reduced window (65% x 60%) -> MUST trigger floating
  const desktopFloating = evaluateSplitScreenGeometry({
    screenW: 1920,
    screenH: 1080,
    innerW: 1250,
    innerH: 650,
    isMobileTouch: false,
    isIPhone: false,
    isInputFocused: true,
    isKeyboardShiftActive: true,
  });
  assert.equal(desktopFloating.isSplit, true);
  assert.equal(desktopFloating.mode, "floating");

  // Android portrait phone typing with soft keyboard reducing height to 50% -> NO false positive
  const androidKeyboard = evaluateSplitScreenGeometry({
    screenW: 412,
    screenH: 915,
    innerW: 412,
    innerH: 450,
    isMobileTouch: true,
    isIPhone: false,
    isInputFocused: true,
    isKeyboardShiftActive: true,
  });
  assert.equal(androidKeyboard.isSplit, false);

  // Android portrait phone NOT typing with vertical split-screen -> MUST trigger
  const androidVerticalSplit = evaluateSplitScreenGeometry({
    screenW: 412,
    screenH: 915,
    innerW: 412,
    innerH: 450,
    isMobileTouch: true,
    isIPhone: false,
    isInputFocused: false,
    isKeyboardShiftActive: false,
  });
  assert.equal(androidVerticalSplit.isSplit, true);
  assert.equal(androidVerticalSplit.mode, "vertical");

  // Landscape tablet typing while in side-by-side split-screen (width 50%) -> MUST STILL trigger
  const tabletSideBySide = evaluateSplitScreenGeometry({
    screenW: 1280,
    screenH: 800,
    innerW: 620,
    innerH: 420,
    isMobileTouch: true,
    isIPhone: false,
    isInputFocused: true,
    isKeyboardShiftActive: true,
  });
  assert.equal(tabletSideBySide.isSplit, true);
  assert.equal(tabletSideBySide.mode, "horizontal");

  // iPhone never triggers geometry-only split
  const iphone = evaluateSplitScreenGeometry({
    screenW: 390,
    screenH: 844,
    innerW: 390,
    innerH: 400,
    isMobileTouch: true,
    isIPhone: true,
    isInputFocused: false,
    isKeyboardShiftActive: false,
  });
  assert.equal(iphone.isSplit, false);
});

test("Anti-Cheat Audit: isValidRemoteUnlockForCurrentLock blocca replay di vecchi sblocchi e valida il 2° ciclo blocco/sblocco", () => {
  const tLock1 = Date.parse("2026-12-14T10:00:00.000Z");
  const tUnlock1 = "2026-12-14T10:01:00.000Z";
  const tLock2 = Date.parse("2026-12-14T10:05:00.000Z");
  const tUnlock2 = "2026-12-14T10:06:00.000Z";

  // Valid unlock for Lock #1
  assert.equal(
    isValidRemoteUnlockForCurrentLock(
      { locked: false, lockState: "unlocked", remoteUnlockId: "u_1", unlockedAt: tUnlock1 },
      tLock1,
      "lk_1",
      ""
    ),
    true
  );

  // Stale unlock from Lock #1 MUST NOT unlock Lock #2 (both because timestamp is older and ID already seen)
  assert.equal(
    isValidRemoteUnlockForCurrentLock(
      { locked: false, lockState: "unlocked", remoteUnlockId: "u_1", unlockedAt: tUnlock1 },
      tLock2,
      "lk_2",
      "u_1"
    ),
    false
  );
  assert.equal(
    isValidRemoteUnlockForCurrentLock(
      { locked: false, lockState: "unlocked", remoteUnlockId: "u_1", unlockedAt: tUnlock1 },
      tLock2,
      "lk_2",
      null
    ),
    false
  );

  // Fresh unlock for Lock #2 with new remoteUnlockId & newer timestamp -> accepted
  assert.equal(
    isValidRemoteUnlockForCurrentLock(
      { locked: false, lockState: "unlocked", remoteUnlockId: "u_2", unlockedAt: tUnlock2 },
      tLock2,
      "lk_2",
      "u_1"
    ),
    true
  );

  // Already-seen remoteUnlockId must never unlock again even if unlockedLockId matches
  assert.equal(
    isValidRemoteUnlockForCurrentLock(
      { locked: false, lockState: "unlocked", remoteUnlockId: "u_2", unlockedLockId: "lk_2", unlockedAt: tUnlock2 },
      tLock2,
      "lk_2",
      "u_2"
    ),
    false
  );

  // Drifted localLockId (e.g. lk_restored_* or server-generated lk_srv_*) MUST still accept a genuinely newer teacher unlock
  assert.equal(
    isValidRemoteUnlockForCurrentLock(
      { locked: false, lockState: "unlocked", remoteUnlockId: "u_drift_ok", unlockedLockId: "lk_srv_old", unlockedAt: tUnlock2 },
      tLock2,
      "lk_restored_local",
      "u_1"
    ),
    true
  );

  // Drifted lockId with an OLDER unlock timestamp MUST still be rejected (no replay of prior unlock)
  assert.equal(
    isValidRemoteUnlockForCurrentLock(
      { locked: false, lockState: "unlocked", remoteUnlockId: "u_stale_drift", unlockedLockId: "lk_1", unlockedAt: tUnlock1 },
      tLock2,
      "lk_2",
      ""
    ),
    false
  );
});

test("Anti-Cheat Audit: native form picker guard, beforeinput paste/drop blocking, e copy/cut editable-only", () => {
  // Native picker controls that can fire transient window.blur on OS popup
  assert.equal(isNativeFormPickerElement({ tagName: "SELECT" }), true);
  assert.equal(isNativeFormPickerElement({ tagName: "INPUT", type: "date" }), true);
  assert.equal(isNativeFormPickerElement({ tagName: "INPUT", type: "time" }), true);
  assert.equal(isNativeFormPickerElement({ tagName: "INPUT", type: "datetime-local" }), true);
  assert.equal(isNativeFormPickerElement({ tagName: "INPUT", type: "text" }), false);
  assert.equal(isNativeFormPickerElement({ tagName: "TEXTAREA" }), false);
  assert.equal(isNativeFormPickerElement({ tagName: "DIV" }), false);

  // beforeinput blocking
  assert.equal(shouldBlockBeforeInputType("insertFromPaste"), true);
  assert.equal(shouldBlockBeforeInputType("insertFromPasteAsQuotation"), true);
  assert.equal(shouldBlockBeforeInputType("insertFromDrop"), true);
  assert.equal(shouldBlockBeforeInputType("insertText"), false);
  assert.equal(shouldBlockBeforeInputType("deleteContentBackward"), false);

  // copy/cut editable guard
  const editableEl = {
    nodeType: 1,
    closest: (sel: string) => (sel.includes("textarea") ? editableEl : null),
  } as any;
  const questionEl = {
    nodeType: 1,
    closest: () => null,
  } as any;
  assert.equal(isCopyCutStrictlyInsideEditable(editableEl, { isCollapsed: true } as any), true);
  assert.equal(isCopyCutStrictlyInsideEditable(questionEl, { isCollapsed: true } as any), false);
  assert.equal(
    isCopyCutStrictlyInsideEditable(editableEl, {
      isCollapsed: false,
      toString: () => "Domanda segreta",
      anchorNode: questionEl,
      focusNode: editableEl,
    } as any),
    false
  );
});

test("Tabellone PDF: buildExamLedgerSummary gestisce Pin/Titolo/Nome non stringa e savePdfDocument normalizza il nome file", () => {
  const dirtySubs: any[] = [
    {
      id: "l1",
      Pin: 482910,
      Session_Titolo: 2026,
      Tipo: null,
      Nome: 104,
      Email: "s1@scuola.it",
      Classe: "3A",
      Voto_Suggerito: "7.5 (7½)",
      Autovalutazione: "7",
    },
    {
      id: "l2",
      Pin: undefined,
      Session_Titolo: undefined,
      Tipo: "Workbook",
      Nome: undefined,
      Email: "",
      Classe: "3B",
      Voto_Suggerito: "5",
    },
  ];
  const summary = buildExamLedgerSummary(dirtySubs);
  assert.equal(summary.pin, "482910");
  assert.equal(summary.examTitle, "2026");
  assert.equal(summary.totalStudents, 2);
  assert.deepEqual(summary.classes, ["3A", "3B"]);
  assert.equal(summary.rows[0].studentLabel, "104");
  assert.equal(summary.rows[1].studentLabel, "Anonimo");

  // Fallback path when document is unavailable (Node/Bun test environment)
  const savedNames: string[] = [];
  savePdfDocument({ save: (n: string) => savedNames.push(n) }, "tabellone_prova");
  savePdfDocument({ save: (n: string) => savedNames.push(n) }, "tabellone_prova.pdf");
  assert.deepEqual(savedNames, ["tabellone_prova.pdf", "tabellone_prova.pdf"]);
});

test("Swiss-Academic Graphite & Porcelain Theme: THEME_COLORS e readStoredTheme gestiscono fallback SSR/Node senza crash", () => {
  assert.equal(THEME_COLORS.light, "#F7F8FA");
  assert.equal(THEME_COLORS.dark, "#0C0F14");
  assert.equal(readStoredTheme(), "dark");
});

test("Ricalcola N.V.: esclude voti manuali legacy (Voto_Originale_IA), prove Senza IA testuali e tracce vuote", () => {
  const legacyManualOverride: any = {
    id: "sub_legacy_manual",
    Timestamp: "2026-04-01T10:00:00.000Z",
    Tipo: "Quiz",
    Pin: "OLD1",
    Nome: "Giulia Verdi",
    Email: "giulia@scuola.it",
    Classe: "3A",
    Voto_Suggerito: "7.5",
    Voto_Originale_IA: "N.V.",
    // No Convalida_Docente_At (pre-stamp manual edit) and stale pending evaluation
    Full_Evaluation: JSON.stringify({
      suggestedGrade: "N.V.",
      evaluationMode: "pending",
      requiresManualReview: true,
      openEndedDetails: [],
    }),
    Domande_Esame: JSON.stringify({
      title: "Verifica",
      openEnded: [{ id: "oe1", question: "Spiega." }],
    }),
    Risposte_Studente: JSON.stringify({ oe: { oe1: "Una risposta scritta dallo studente." } }),
  };
  assert.equal(hasTeacherValidatedGrade(legacyManualOverride), true);
  assert.equal(isSubmissionPendingGrade(legacyManualOverride), false);

  const legacyManualStillNv: any = {
    ...legacyManualOverride,
    id: "sub_legacy_still_nv",
    Voto_Suggerito: "N.V.",
  };
  assert.equal(hasTeacherValidatedGrade(legacyManualStillNv), false);
  assert.equal(isSubmissionPendingGrade(legacyManualStillNv), true);

  const textMarkedNoAiClosedSession: any = {
    id: "sub_text_no_ai",
    Timestamp: "2026-12-10T09:00:00.000Z",
    Tipo: "Quiz",
    Pin: "CLOSED1",
    Nome: "Luca Bianchi",
    Email: "luca@scuola.it",
    Classe: "3A",
    Voto_Suggerito: "N.V.",
    Full_Evaluation: JSON.stringify({
      suggestedGrade: "N.V.",
      evaluationMode: "pending",
      requiresManualReview: true,
      manualReviewReason:
        "Modalità Valutazione Senza IA attiva (D.M. 215/2026): le risposte aperte sono riservate interamente alla correzione manuale del docente.",
    }),
  };
  assert.equal(isSubmissionEligibleForAutoAiRetry(textMarkedNoAiClosedSession, false), false);

  const emptyQuestionsNv: any = {
    id: "sub_empty_exam",
    Timestamp: "2026-12-10T09:05:00.000Z",
    Tipo: "Quiz",
    Pin: "EMPTY1",
    Nome: "Marco Neri",
    Email: "marco@scuola.it",
    Classe: "3A",
    Voto_Suggerito: "N.V.",
    Full_Evaluation: JSON.stringify({
      suggestedGrade: "N.V.",
      evaluationMode: "pending",
      requiresManualReview: true,
    }),
    Domande_Esame: JSON.stringify({ title: "Vuota", multipleChoice: [], openEnded: [] }),
  };
  assert.equal(isSubmissionEligibleForAutoAiRetry(emptyQuestionsNv, false), false);

  const partitioned = partitionPendingNvSubmissions(
    [legacyManualOverride, textMarkedNoAiClosedSession, emptyQuestionsNv],
    []
  );
  assert.equal(
    partitioned.aiRecoverable.length,
    0,
    "Nessuna consegna già corretta manualmente, Senza IA o vuota deve restare nel tasto Ricalcola N.V."
  );
  assert.deepEqual(
    partitioned.manualNoAi.map((s) => s.id),
    ["sub_text_no_ai", "sub_empty_exam"]
  );
  assert.ok(
    MAX_GOOGLE_FORMS_EXAM_JSON_CHARS > 0 && MAX_GOOGLE_FORMS_EXAM_JSON_CHARS <= 900_000,
    "MAX_GOOGLE_FORMS_EXAM_JSON_CHARS deve restare entro il limite Firestore exam_library (900 KB)"
  );
});

console.log(`\n${passed} test superati, ${failed} falliti.`);
process.exit(failed > 0 ? 1 : 0);


