import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

import {
  resolveBeforePrintMode,
  resolvePreviewPrintFlags,
  type PreviewPrintMode,
} from "../src/utils/examPreviewPrint";
import {
  computeNextFocusIndex,
  FOCUSABLE_SELECTOR,
} from "../src/hooks/useDialogFocusTrap";
import {
  computeEarlySubmitGate,
  parseExamExpiryMs,
  resolveEnforceMinSubmitTime,
} from "../src/utils/examTimeGate";
import {
  saveScopedStudentClass,
  loadScopedStudentClass,
  validateDirectStudentEmail,
} from "../src/utils/clientStorage";
import { buildExamPreviewSummary } from "../src/utils/examPreview";
import {
  buildExamRubricRows,
  buildExamRubricCsv,
  buildExamRubricSectionSummaries,
  resolveRubricTracks,
  slugifyRubricFilename,
} from "../src/utils/examRubricExport";
import { computeNextTabIndex } from "../src/utils/tablistKeyboard";
import {
  formatCsvDocument,
  buildSingleExamCsvData,
  buildSingleClassCsvData,
  buildDashboardViewCsvData,
} from "../src/utils/teacherCsvExport";
import { requestAiReevaluation } from "../src/utils/teacherAiReeval";
import { requestRecoveryPlan } from "../src/utils/recoveryPlanApi";
import { sanitizeAiHtml } from "../src/utils";
import type { ClassSummary, ExamSummary, SavedSubmission, StudentSummary } from "../src/types";

let passed = 0;
let failed = 0;

async function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(`    ${err?.stack || err?.message || err}`);
  }
}

async function withLocalServer(
  handler: http.RequestListener,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const srv = http.createServer(handler);
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  const { port } = srv.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

/**
 * Balanced-brace JSX scanner that locates every `<button ...>...</button>` block
 * in `src/**\/*.tsx` and verifies that icon-only buttons declare an accessible name
 * (`aria-label` or `aria-labelledby`).
 */
function findUnlabeledIconOnlyButtons(srcRoot: string): Array<{ file: string; line: number; snippet: string }> {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && full.endsWith(".tsx")) files.push(full);
    }
  };
  walk(srcRoot);

  const violations: Array<{ file: string; line: number; snippet: string }> = [];

  for (const filePath of files) {
    const src = fs.readFileSync(filePath, "utf8");
    const rel = path.relative(process.cwd(), filePath);
    let idx = 0;
    while (idx < src.length) {
      const openPos = src.indexOf("<button", idx);
      if (openPos === -1) break;
      const nextCh = src[openPos + 7];
      if (nextCh && /[A-Za-z0-9_-]/.test(nextCh)) {
        idx = openPos + 7;
        continue;
      }

      // Scan opening tag respecting nested `{...}` and quotes
      let i = openPos + 7;
      let braceDepth = 0;
      let quote: string | null = null;
      let tagEnd = -1;
      while (i < src.length) {
        const ch = src[i];
        if (quote) {
          if (ch === "\\" && quote !== "`") {
            i += 2;
            continue;
          }
          if (ch === quote) quote = null;
          i++;
          continue;
        }
        if (ch === '"' || ch === "'" || ch === "`") {
          quote = ch;
          i++;
          continue;
        }
        if (ch === "{") {
          braceDepth++;
          i++;
          continue;
        }
        if (ch === "}") {
          braceDepth = Math.max(0, braceDepth - 1);
          i++;
          continue;
        }
        if (ch === ">" && braceDepth === 0) {
          tagEnd = i;
          break;
        }
        i++;
      }
      if (tagEnd === -1) break;

      const openTag = src.slice(openPos, tagEnd + 1);
      if (openTag.endsWith("/>")) {
        idx = tagEnd + 1;
        continue;
      }

      const closePos = src.indexOf("</button>", tagEnd + 1);
      if (closePos === -1) break;
      const inner = src.slice(tagEnd + 1, closePos);
      idx = closePos + 9;

      if (/\baria-label(?:ledby)?\s*=/.test(openTag)) continue;

      // Strip JSX tags to see whether visible text or text-producing expressions exist inside
      const strippedTags = inner
        .replace(/<[A-Z][A-Za-z0-9.]*\b[^>]*\/>/g, "") // self-closing icon/component tags
        .replace(/<\/?[a-z][a-z0-9-]*\b[^>]*>/g, "") // html wrapper tags like <span>
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, "") // JSX comments
        .trim();

      // If no visible text/expression remains after stripping self-closing Icon components, it is icon-only
      const hasNonIconExpression =
        strippedTags.length > 0 &&
        !/^(\{[^}]*<[A-Z][A-Za-z0-9.]*\b[^}]*\/>[^}]*\}\s*)+$/.test(strippedTags);

      if (!hasNonIconExpression) {
        const line = src.slice(0, openPos).split("\n").length;
        violations.push({
          file: rel,
          line,
          snippet: openTag.replace(/\s+/g, " ").slice(0, 120),
        });
      }
    }
  }

  return violations;
}

async function main() {
  console.log("Client Behavioral & Accessibility Test Suite\n");

  // 1. ExamPreviewModal Print State Machine
  await runTest("examPreviewPrint: on-screen mode respects showTeacherKey while keeping allowKeyInPrint strictly false", () => {
    const hidden = resolvePreviewPrintFlags(false, "none");
    assert.equal(hidden.isPrinting, false);
    assert.equal(hidden.isTeacherKeyPrint, false);
    assert.equal(hidden.showKeyContent, false);
    assert.equal(hidden.allowKeyInPrint, false);

    const visibleOnScreen = resolvePreviewPrintFlags(true, "none");
    assert.equal(visibleOnScreen.isPrinting, false);
    assert.equal(visibleOnScreen.isTeacherKeyPrint, false);
    assert.equal(visibleOnScreen.showKeyContent, true);
    assert.equal(visibleOnScreen.allowKeyInPrint, false);
  });

  await runTest("examPreviewPrint: student blank-sheet print suppresses keys even if showTeacherKey was toggled ON", () => {
    const studentPrint = resolvePreviewPrintFlags(true, "student");
    assert.equal(studentPrint.isPrinting, true);
    assert.equal(studentPrint.isTeacherKeyPrint, false);
    assert.equal(studentPrint.showKeyContent, false);
    assert.equal(studentPrint.allowKeyInPrint, false);
  });

  await runTest("examPreviewPrint: explicit teacher_key print reveals keys & criteria even when on-screen toggle was OFF", () => {
    const keyPrint = resolvePreviewPrintFlags(false, "teacher_key");
    assert.equal(keyPrint.isPrinting, true);
    assert.equal(keyPrint.isTeacherKeyPrint, true);
    assert.equal(keyPrint.showKeyContent, true);
    assert.equal(keyPrint.allowKeyInPrint, true);
  });

  await runTest("examPreviewPrint: Ctrl+P / Cmd+P (beforeprint while idle) ALWAYS forces student blank mode", () => {
    assert.equal(resolveBeforePrintMode("none"), "student");
    assert.equal(resolveBeforePrintMode("student"), "student");
    assert.equal(resolveBeforePrintMode("teacher_key"), "teacher_key");

    // Full lifecycle simulation: toggle key ON -> user presses Ctrl+P -> afterprint
    let mode: PreviewPrintMode = "none";
    mode = resolveBeforePrintMode(mode);
    assert.equal(mode, "student");
    assert.equal(resolvePreviewPrintFlags(true, mode).allowKeyInPrint, false);
    assert.equal(resolvePreviewPrintFlags(true, mode).showKeyContent, false);
  });

  // 2. Dialog Focus Trap Cycle Logic
  await runTest("useDialogFocusTrap: computeNextFocusIndex wraps forward on Tab and backward on Shift+Tab", () => {
    assert.equal(computeNextFocusIndex(0, 4, false), 1);
    assert.equal(computeNextFocusIndex(3, 4, false), 0);
    assert.equal(computeNextFocusIndex(0, 4, true), 3);
    assert.equal(computeNextFocusIndex(2, 4, true), 1);
  });

  await runTest("useDialogFocusTrap: handles outside focus (-1), single element, and empty containers safely", () => {
    assert.equal(computeNextFocusIndex(-1, 3, false), 0);
    assert.equal(computeNextFocusIndex(-1, 3, true), 2);
    assert.equal(computeNextFocusIndex(0, 1, false), 0);
    assert.equal(computeNextFocusIndex(0, 1, true), 0);
    assert.equal(computeNextFocusIndex(0, 0, false), -1);
    assert.ok(FOCUSABLE_SELECTOR.includes("button:not([disabled])"));
    assert.ok(FOCUSABLE_SELECTOR.includes("input:not([disabled])"));
  });

  // 3. Exam Time Gate & BES/DSA Fairness
  await runTest("examTimeGate: enforces 70% minimum elapsed ratio and unlocks once reached or expired", () => {
    const start = Date.parse("2026-05-10T08:00:00.000Z");
    const end = Date.parse("2026-05-10T09:00:00.000Z"); // 60 min

    const mid = computeEarlySubmitGate({
      enabled: true,
      expiryTime: new Date(end).toISOString(),
      sessionCreatedAt: new Date(start).toISOString(),
      nowMs: start + 30 * 60_000,
    });
    assert.equal(mid.locked, true);
    assert.equal(mid.elapsedPercent, 50);
    assert.equal(mid.remainingLockMs, 12 * 60_000);
    assert.equal(mid.remainingLockLabel, "12:00");
    assert.equal(mid.isExpired, false);

    const unlocked = computeEarlySubmitGate({
      enabled: true,
      expiryTime: new Date(end).toISOString(),
      sessionCreatedAt: new Date(start).toISOString(),
      nowMs: start + 45 * 60_000,
    });
    assert.equal(unlocked.locked, false);
    assert.equal(unlocked.remainingLockMs, 0);

    const expired = computeEarlySubmitGate({
      enabled: true,
      expiryTime: new Date(end).toISOString(),
      sessionCreatedAt: new Date(start).toISOString(),
      nowMs: end + 5_000,
    });
    assert.equal(expired.locked, false);
    assert.equal(expired.isExpired, true);
  });

  await runTest("examTimeGate: BES/DSA extra time does not penalize early-submit unlock compared to classmates", () => {
    const start = Date.parse("2026-05-10T08:00:00.000Z");
    const baseEnd = Date.parse("2026-05-10T09:00:00.000Z");
    const besEnd = Date.parse("2026-05-10T09:30:00.000Z");

    const besStatus = computeEarlySubmitGate({
      enabled: true,
      expiryTime: new Date(besEnd).toISOString(),
      baseSessionExpiryMs: baseEnd,
      sessionCreatedAt: new Date(start).toISOString(),
      nowMs: start + 43 * 60_000,
    });
    assert.equal(besStatus.locked, false);
    assert.equal(besStatus.isExpired, false);
  });

  await runTest("examTimeGate: resolveEnforceMinSubmitTime respects explicit flag and legacy deferSolutions fallback", () => {
    assert.equal(resolveEnforceMinSubmitTime({ enforceMinSubmitTime: false, deferSolutions: true }), false);
    assert.equal(resolveEnforceMinSubmitTime({ enforceMinSubmitTime: true, deferSolutions: false }), true);
    assert.equal(resolveEnforceMinSubmitTime({ deferSolutions: false }), false);
    assert.equal(resolveEnforceMinSubmitTime({ deferSolutions: true }), true);
    assert.equal(parseExamExpiryMs("25:99"), null);
  });

  // 4. Scoped Client Storage & Direct Student Email Validation
  await runTest("clientStorage: scoped student class isolates different students and honors shared-PC sessionStorage", () => {
    const local = createMemoryStorage();
    const sess = createMemoryStorage();

    saveScopedStudentClass("alice@scuola.it", "3A INF", local, sess, false);
    saveScopedStudentClass("bob@scuola.it", "4B TEL", local, sess, false);
    assert.equal(loadScopedStudentClass("alice@scuola.it", local, sess, false), "3A INF");
    assert.equal(loadScopedStudentClass("bob@scuola.it", local, sess, false), "4B TEL");

    const sharedLocal = createMemoryStorage();
    const sharedSess = createMemoryStorage();
    saveScopedStudentClass("carlo@scuola.it", "5C", sharedLocal, sharedSess, true);
    assert.equal(sharedLocal.length, 0);
    assert.equal(loadScopedStudentClass("carlo@scuola.it", sharedLocal, sharedSess, true), "5C");
  });

  await runTest("clientStorage: validateDirectStudentEmail normalizes valid emails, completes school username, and rejects invalid/external domains", () => {
    const ok = validateDirectStudentEmail("  Mario.Rossi@FerrarisFermiClass.it ");
    assert.ok(ok.ok && "email" in ok);
    assert.equal(ok.email, "mario.rossi@ferrarisfermiclass.it");

    const completed = validateDirectStudentEmail("mario.rossi");
    assert.ok(completed.ok && "email" in completed);
    assert.equal(completed.email, "mario.rossi@ferrarisfermiclass.it");

    const bad1 = validateDirectStudentEmail("   ");
    assert.equal(bad1.ok, false);
    assert.ok("error" in bad1);
    const bad2 = validateDirectStudentEmail("user@external.example");
    assert.equal(bad2.ok, false);
    assert.ok("error" in bad2);
    const bad3 = validateDirectStudentEmail("a@ferrarisfermiclass.it");
    assert.equal(bad3.ok, false);
    assert.ok("error" in bad3);
  });

  // 5. Exam Preview Summary Builder
  await runTest("examPreview: buildExamPreviewSummary counts MC, FIB, Open-Ended, BES reductions, and duration", () => {
    const summary = buildExamPreviewSummary({
      title: "Verifica Fisica",
      multipleChoice: [
        { id: "m1", question: "Q1", options: ["A", "B", "C", "D"], correctIndex: 1 },
        { id: "m2", question: "Q2", options: ["Vero", "Falso"], correctIndex: 0 },
      ],
      openEnded: [{ id: "o1", question: "Spiega la legge di Ohm." }],
      fillInTheBlank: [{ id: "f1", sentence: "La tensione si misura in [Volt]." }],
    });
    assert.equal(summary.title, "Verifica Fisica");
    assert.equal(summary.mcCount, 2);
    assert.equal(summary.openEndedCount, 1);
    assert.equal(summary.fibCount, 1);
    assert.equal(summary.besReducedMcCount, 1);
    assert.ok(summary.estimatedMinutes > 0);
  });

  // 6. Repo-Wide Accessibility & Modularization Regression Audits
  await runTest("a11y audit: zero icon-only <button> elements missing aria-label across all src/**/*.tsx", () => {
    const violations = findUnlabeledIconOnlyButtons(path.resolve(process.cwd(), "src"));
    assert.equal(
      violations.length,
      0,
      `Trovati ${violations.length} bottoni solo-icona senza aria-label:\n` +
        violations.map((v) => `  - ${v.file}:${v.line} ${v.snippet}`).join("\n")
    );
  });

  await runTest("examRubricExport: extracts MC, FIB, Open-Ended, Reflection rows across Fila A+B, section summaries, track scope, and neutralizes CSV formula injection", () => {
    const trackA = {
      title: "Verifica Storia Contemporanea",
      multipleChoice: [
        {
          id: "mc1",
          question: "=CMD|' /C calc'!A0 Quale anno segna la fine della guerra?",
          options: ["1943", "1945", "1946", "1948"],
          correctIndex: 1,
          explanation: "L'armistizio finale avvenne nel 1945.",
          weight: 2,
        },
      ],
      openEnded: [
        {
          id: "oe1",
          question: "+SUM(A1:A2) Analizza le cause principali.",
          criteria: "Coerenza storica, lessico disciplinare e nessi causali.",
          weight: 3,
        },
      ],
      sections: [
        {
          title: "Sezione Fonti",
          fillInTheBlank: [{ id: "f1", sentence: "Il trattato fu firmato a [Yalta].", answer: "Yalta" }],
          reflectionQuestions: [{ id: "r1", question: "@HYPERLINK Riflessione critica", criteria: "Argomentazione personale" }],
        },
      ],
    };
    const trackB = {
      title: "Verifica Storia Contemporanea (Fila B)",
      multipleChoice: [
        { id: "mc1b", question: "Domanda Fila B", options: ["A", "B", "C"], correctIndex: 0, weight: 1.5 },
      ],
    };

    const rowsA = buildExamRubricRows(trackA, "Fila A");
    const rowsB = buildExamRubricRows(trackB, "Fila B");
    assert.equal(rowsA.length, 4, "Deve estrarre 4 quesiti Fila A");
    assert.equal(rowsB.length, 1, "Deve estrarre 1 quesito Fila B");
    assert.equal(rowsA[0].track, "Fila A");
    assert.equal(rowsA[0].weight, 2);
    assert.ok(rowsA[0].answerOrCriteria.includes("B) 1945"));
    assert.ok(rowsA[0].besNote.includes("4→3"), "Quesito MC a 4 opzioni deve segnalare riduzione distrattori BES");
    assert.equal(rowsA[1].type, "Domanda aperta");
    assert.equal(rowsA[2].type, "Completamento");
    assert.equal(rowsA[2].answerOrCriteria, "Soluzione: Yalta");
    assert.equal(rowsA[3].type, "Riflessione");
    assert.equal(rowsB[0].track, "Fila B");

    // Scope resolution (both / primary / secondary / single-track fallback)
    const scopeBoth = resolveRubricTracks(trackA, { secondaryExamData: trackB, scope: "both" });
    assert.equal(scopeBoth.tracks.length, 2);
    assert.equal(scopeBoth.filenameSuffix, "_completo");
    const scopeA = resolveRubricTracks(trackA, { secondaryExamData: trackB, scope: "primary" });
    assert.equal(scopeA.tracks.length, 1);
    assert.equal(scopeA.tracks[0].trackLabel, "Fila A");
    assert.equal(scopeA.filenameSuffix, "_fila_a");
    const scopeB = resolveRubricTracks(trackA, { secondaryExamData: trackB, scope: "secondary" });
    assert.equal(scopeB.tracks.length, 1);
    assert.equal(scopeB.tracks[0].trackLabel, "Fila B");
    assert.equal(scopeB.filenameSuffix, "_fila_b");
    const singleFallback = resolveRubricTracks(trackA, { scope: "secondary" });
    assert.equal(singleFallback.tracks.length, 1);
    assert.equal(singleFallback.tracks[0].trackLabel, "Traccia Unica");

    // Section weight summaries
    const summaries = buildExamRubricSectionSummaries([...rowsA, ...rowsB]);
    assert.equal(summaries.length, 3);
    assert.deepEqual(summaries[0], { track: "Fila A", section: "Generale", itemCount: 2, totalWeight: 5, besCount: 1 });
    assert.deepEqual(summaries[1], { track: "Fila A", section: "Sezione Fonti", itemCount: 2, totalWeight: 2, besCount: 0 });
    assert.deepEqual(summaries[2], { track: "Fila B", section: "Generale", itemCount: 1, totalWeight: 1.5, besCount: 0 });

    const csv = buildExamRubricCsv(scopeBoth.tracks, "Verifica Storia Contemporanea");
    assert.ok(csv.startsWith("\uFEFF"), "CSV deve iniziare con BOM UTF-8 per Excel");
    assert.ok(
      csv.includes('"Verifica";"Traccia";"Sezione";"Codice";"Tipologia";"Peso";"Quesito";"Soluzione / Criteri Docente";"Note BES/DSA"')
    );
    assert.ok(csv.includes('"\'=CMD|'), "Le formule iniziali '=' devono essere neutralizzate");
    assert.ok(csv.includes('"\'+SUM('), "Le formule iniziali '+' devono essere neutralizzate");
    assert.ok(csv.includes('"\'@HYPERLINK'), "Le formule iniziali '@' devono essere neutralizzate");
    assert.ok(csv.includes('"RIEPILOGO PESI PER SEZIONE"'), "CSV deve includere la tabella riepilogo pesi per sezione");
    assert.ok(csv.includes('"TOTALE GENERALE"'), "CSV deve includere il totale generale pesi");
    assert.equal(slugifyRubricFilename("Verifica di Storia — Il '900!"), "verifica_di_storia_il_900");
  });

  // 7. WAI-ARIA Tablist & Segmented Keyboard Navigation
  await runTest("tablistKeyboard: computeNextTabIndex handles ArrowRight, ArrowLeft, Home, End, circular wrap, and invalid inputs", () => {
    assert.equal(computeNextTabIndex("ArrowRight", 0, 4), 1);
    assert.equal(computeNextTabIndex("ArrowRight", 3, 4), 0);
    assert.equal(computeNextTabIndex("ArrowLeft", 0, 4), 3);
    assert.equal(computeNextTabIndex("ArrowLeft", 2, 4), 1);
    assert.equal(computeNextTabIndex("Home", 2, 4), 0);
    assert.equal(computeNextTabIndex("End", 1, 4), 3);
    assert.equal(computeNextTabIndex("Enter", 1, 4), -1);
    assert.equal(computeNextTabIndex("ArrowRight", -1, 4), -1);
    assert.equal(computeNextTabIndex("ArrowRight", 0, 0), -1);
  });

  // 8. Teacher CSV Export (Blind Grading Mode, Zero-PII, Views, Formula Safety)
  await runTest("teacherCsvExport: enforces blind grading GDPR scrubbing, Zero-PII codes, formula neutralization, and view modes", () => {
    const sub1: SavedSubmission = {
      id: "sub_1",
      Docente_Email: "docente@ferrarisfermiclass.it",
      Nome: "=HYPERLINK(\"http://evil\",\"Mario Rossi\")",
      Email: "mario.rossi@ferrarisfermiclass.it",
      Classe: "3A INF",
      Pin: "AB12CD",
      Assigned_Fila: "A",
      Tipo: "Quiz",
      Session_Titolo: "Verifica Reti",
      Voto_Suggerito: "8/10",
      Autovalutazione: "7",
      AntiCopia_TabSwitch: 1,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_SchermoDiviso: 0,
      AntiCopia_InfractionsLog: "[]",
      Full_Evaluation: {},
      Risposte_Studente: {},
      Errori_Principali: "+cmd|' /C calc'!A0 Errore subnet",
      Feedback_Generale: "@SUM(1,2) Buon lavoro",
      Timestamp: "2026-05-10T09:15:00.000Z",
    };
    const sub2: SavedSubmission = {
      id: "sub_2",
      Docente_Email: "docente@ferrarisfermiclass.it",
      Nome: "COD-09",
      Email: "cod-09@anonimo.zeropii.local",
      Zero_PII: true,
      Classe: "3A INF",
      Pin: "AB12CD",
      Tipo: "Quiz",
      Session_Titolo: "Verifica Reti",
      Voto_Suggerito: "7/10",
      Autovalutazione: "7",
      AntiCopia_TabSwitch: 0,
      AntiCopia_IncollaBloccato: 0,
      AntiCopia_InfractionsLog: "[]",
      Full_Evaluation: {},
      Risposte_Studente: {},
      Timestamp: "2026-05-10T09:20:00.000Z",
    };
    const metaMap = new Map([
      ["sub_1", { resolvedClass: "3A INF", examTitle: "Verifica Reti", objectiveScoreLabel: "8/10" }],
      ["sub_2", { resolvedClass: "3A INF", examTitle: "Verifica Reti", objectiveScoreLabel: "7/10" }],
    ]);
    const examSummary: ExamSummary = {
      key: "pin:AB12CD",
      pin: "AB12CD",
      title: "Verifica Reti",
      tipo: "Quiz",
      submissions: [sub1, sub2],
      totalStudents: 2,
      averageGradeNumber: 7.5,
      averageGradeFormatted: "7.5/10",
      highestGrade: "8/10",
      lowestGrade: "7/10",
      passedCount: 2,
      failedCount: 0,
      passRate: 100,
      totalViolations: 1,
      firstDate: sub1.Timestamp,
      latestDate: sub2.Timestamp,
    };
    const classSummary: ClassSummary = {
      className: "3A INF",
      submissions: [sub1, sub2],
      uniqueStudents: 2,
      totalSubmissions: 2,
      uniqueExamTitles: ["Verifica Reti"],
      quizCount: 2,
      workbookCount: 0,
      firstDate: sub1.Timestamp,
      latestDate: sub2.Timestamp,
      averageGradeNumber: 7.5,
      averageGradeFormatted: "7.5/10",
      highestGrade: "8/10",
      lowestGrade: "7/10",
      passedCount: 2,
      failedCount: 0,
      passRate: 100,
      validatedCount: 0,
      totalViolations: 1,
      uniquePins: ["AB12CD"],
    };
    const studentSummary: StudentSummary = {
      key: "mario.rossi@ferrarisfermiclass.it",
      name: "Mario Rossi",
      email: "mario.rossi@ferrarisfermiclass.it",
      classes: ["3A INF"],
      submissions: [sub1],
      totalTests: 1,
      quizCount: 1,
      workbookCount: 0,
      averageGradeNumber: 8,
      averageGradeFormatted: "8/10",
      trend: null,
      gradeSamples: [{ id: "sub_1", timestampMs: Date.parse(sub1.Timestamp), grade: 8 }],
      latestSubmission: sub1,
      latestDate: sub1.Timestamp,
      uniquePins: ["AB12CD"],
      totalTabSwitches: 1,
      totalPasteAttempts: 0,
    };

    const doc = formatCsvDocument(["Col1"], [["=1+1"]]);
    assert.ok(doc.startsWith("\uFEFF") && doc.includes("'=1+1"));

    // Standard single exam export neutralizes formulas and exposes Zero-PII code properly
    const normalExam = buildSingleExamCsvData({
      exam: examSummary,
      blindGradingMode: false,
      submissionMetaMap: metaMap,
      displaySubmissionGrade: (s) => s.Voto_Suggerito || "",
    });
    assert.equal(normalExam.filename, "tabellone_voti_pin_ab12cd.csv");
    assert.ok(normalExam.csvContent.includes("'=HYPERLINK"), "Formula nel nome deve essere neutralizzata");
    assert.ok(normalExam.csvContent.includes("'+cmd|"), "Formula in Errori_Principali deve essere neutralizzata");
    assert.ok(normalExam.csvContent.includes("'@SUM(1,2)"), "Formula in Feedback_Generale deve essere neutralizzata");
    assert.ok(!normalExam.csvContent.includes("@anonimo.zeropii.local"), "L'email sintetica Zero-PII non deve apparire nel CSV");
    assert.ok(normalExam.csvContent.includes("COD-09"), "Il codice Zero-PII deve essere esportato in chiaro al posto dell'email sintetica");

    // Blind grading single exam & single class export scrubs real names & emails completely
    const blindExam = buildSingleExamCsvData({
      exam: examSummary,
      blindGradingMode: true,
      submissionMetaMap: metaMap,
      displaySubmissionGrade: (s) => s.Voto_Suggerito || "",
    });
    assert.equal(blindExam.filename, "tabellone_voti_cieco_pin_ab12cd.csv");
    assert.ok(!blindExam.csvContent.includes("Mario Rossi"), "Blind mode non deve includere il nome reale");
    assert.ok(!blindExam.csvContent.includes("mario.rossi@ferrarisfermiclass.it"), "Blind mode non deve includere l'email");
    assert.ok(blindExam.csvContent.includes("Identità anonimizzata (GDPR)"));

    const blindClass = buildSingleClassCsvData({
      cls: classSummary,
      blindGradingMode: true,
      submissionMetaMap: metaMap,
      displaySubmissionGrade: (s) => s.Voto_Suggerito || "",
      getSubmissionExamTitle: (s) => s.Session_Titolo || "",
    });
    assert.equal(blindClass.filename, "tabellone_classe_cieco_3a_inf.csv");
    assert.ok(!blindClass.csvContent.includes("mario.rossi@ferrarisfermiclass.it"));

    // Dashboard views: empty checks + by_student blind + by_exam + by_class + chronological
    const emptyRes = buildDashboardViewCsvData({
      dashboardTab: "submissions",
      submissionViewMode: "chronological",
      blindGradingMode: false,
      filteredClassSummaries: [],
      filteredStudentSummaries: [],
      filteredExamSummaries: [],
      filteredSubmissions: [],
      submissionMetaMap: metaMap,
      displaySubmissionGrade: (s) => s.Voto_Suggerito || "",
      getSubmissionExamTitle: (s) => s.Session_Titolo || "",
      describeExportIdentityMode: () => "standard",
      dateFormattedOverride: "2026-05-10",
    });
    assert.equal(emptyRes.ok, false);

    const byStudentBlind = buildDashboardViewCsvData({
      dashboardTab: "submissions",
      submissionViewMode: "by_student",
      blindGradingMode: true,
      filteredClassSummaries: [classSummary],
      filteredStudentSummaries: [studentSummary],
      filteredExamSummaries: [examSummary],
      filteredSubmissions: [sub1, sub2],
      submissionMetaMap: metaMap,
      displaySubmissionGrade: (s) => s.Voto_Suggerito || "",
      getSubmissionExamTitle: (s) => s.Session_Titolo || "",
      describeExportIdentityMode: () => "anonimo",
      dateFormattedOverride: "2026-05-10",
    });
    assert.ok(byStudentBlind.ok);
    if (byStudentBlind.ok) {
      assert.equal(byStudentBlind.filename, "elenco_studenti_cieco_2026-05-10.csv");
      assert.ok(!byStudentBlind.csvContent.includes("Mario Rossi"));
      assert.ok(!byStudentBlind.csvContent.includes("mario.rossi@ferrarisfermiclass.it"));
    }

    const byExam = buildDashboardViewCsvData({
      dashboardTab: "grouped_exams",
      submissionViewMode: "by_exam",
      blindGradingMode: false,
      filteredClassSummaries: [classSummary],
      filteredStudentSummaries: [studentSummary],
      filteredExamSummaries: [examSummary],
      filteredSubmissions: [sub1, sub2],
      submissionMetaMap: metaMap,
      displaySubmissionGrade: (s) => s.Voto_Suggerito || "",
      getSubmissionExamTitle: (s) => s.Session_Titolo || "",
      describeExportIdentityMode: () => "standard",
      dateFormattedOverride: "2026-05-10",
    });
    assert.ok(byExam.ok && byExam.filename === "riepilogo_prove_esami_2026-05-10.csv");

    const byClass = buildDashboardViewCsvData({
      dashboardTab: "grouped_classes",
      submissionViewMode: "by_class",
      blindGradingMode: false,
      filteredClassSummaries: [classSummary],
      filteredStudentSummaries: [studentSummary],
      filteredExamSummaries: [examSummary],
      filteredSubmissions: [sub1, sub2],
      submissionMetaMap: metaMap,
      displaySubmissionGrade: (s) => s.Voto_Suggerito || "",
      getSubmissionExamTitle: (s) => s.Session_Titolo || "",
      describeExportIdentityMode: () => "standard",
      dateFormattedOverride: "2026-05-10",
    });
    assert.ok(byClass.ok && byClass.filename === "riepilogo_classi_2026-05-10.csv");
  });

  // 9. teacherAiReeval HTTP Lifecycle (401 auth retry, queued polling + x-job-token, error & abort)
  await runTest("teacherAiReeval: retries once on 401 with refreshed token, polls queued job with x-job-token, surfaces failures and AbortError", async () => {
    let authCalls: boolean[] = [];
    let pollCount = 0;
    let receivedJobToken = "";
    let mode: "inline401" | "queued" | "fail" = "inline401";

    await withLocalServer((req, res) => {
      if (req.method === "POST" && req.url === "/api/evaluate/enqueue") {
        if (mode === "inline401") {
          const auth = req.headers.authorization || "";
          if (auth === "Bearer stale-token") {
            res.writeHead(401, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Token scaduto" }));
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ status: "completed", evaluation: { suggestedGrade: "8.5/10", overallFeedback: "Ottimo" } }));
          return;
        }
        if (mode === "queued") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ status: "pending", jobId: "job-reeval-1", jobToken: "tok-secret-123", position: 2 }));
          return;
        }
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Motore IA non disponibile" }));
        return;
      }
      if (req.method === "GET" && req.url === "/api/evaluate/status/job-reeval-1") {
        receivedJobToken = String(req.headers["x-job-token"] || "");
        pollCount++;
        res.writeHead(200, { "Content-Type": "application/json" });
        if (pollCount === 1) {
          res.end(JSON.stringify({ status: "processing" }));
        } else {
          res.end(JSON.stringify({ status: "completed", evaluation: { suggestedGrade: "7/10" } }));
        }
        return;
      }
      res.writeHead(404);
      res.end();
    }, async (baseUrl) => {
      const authHeadersProvider = async (forceRefresh?: boolean): Promise<Record<string, string>> => {
        authCalls.push(Boolean(forceRefresh));
        return { Authorization: forceRefresh ? "Bearer fresh-token" : "Bearer stale-token" };
      };

      // Case A: 401 triggers refresh retry and succeeds inline
      const eval1 = await requestAiReevaluation({ prompt: "test" }, undefined, undefined, {
        baseUrl,
        authHeadersProvider,
        pollBaseDelayMs: 5,
        enqueueRetryDelayMs: 5,
      });
      assert.equal(eval1.suggestedGrade, "8.5/10");
      assert.deepEqual(authCalls, [false, true], "Deve ritentare con forceRefresh=true dopo un 401");

      // Case B: Queued job polling sends x-job-token and reports progress
      mode = "queued";
      const progressEvents: Array<{ status: string; position?: number }> = [];
      const eval2 = await requestAiReevaluation(
        { prompt: "test2" },
        (info) => progressEvents.push(info),
        undefined,
        { baseUrl, authHeadersProvider: async () => ({ Authorization: "Bearer fresh-token" }), pollBaseDelayMs: 5 }
      );
      assert.equal(eval2.suggestedGrade, "7/10");
      assert.equal(receivedJobToken, "tok-secret-123");
      assert.ok(progressEvents.some((e) => e.status === "pending" && e.position === 2));
      assert.ok(progressEvents.some((e) => e.status === "processing"));

      // Case C: HTTP 500 surfaces server error message
      mode = "fail";
      await assert.rejects(
        () =>
          requestAiReevaluation({ prompt: "fail" }, undefined, undefined, {
            baseUrl,
            authHeadersProvider: async () => ({ Authorization: "Bearer fresh-token" }),
            pollBaseDelayMs: 5,
            enqueueRetryDelayMs: 5,
          }),
        /Motore IA non disponibile/
      );

      // Case D: Aborted signal throws AbortError immediately
      const ac = new AbortController();
      ac.abort();
      await assert.rejects(
        () =>
          requestAiReevaluation({ prompt: "abort" }, undefined, ac.signal, {
            baseUrl,
            authHeadersProvider: async () => ({}),
          }),
        (err: any) => err?.name === "AbortError"
      );
    });
  });

  // 10. recoveryPlanApi HTTP Lifecycle (inline, queued polling + x-job-token, 403 error, abort)
  await runTest("recoveryPlanApi: handles immediate planHtml, queued polling with x-job-token, 403 error and AbortError", async () => {
    let mode: "inline" | "queued" | "forbidden" = "inline";
    let pollStep = 0;
    let seenJobToken = "";

    await withLocalServer((req, res) => {
      if (req.method === "POST" && req.url === "/api/generate-recovery-plan") {
        if (mode === "inline") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ planHtml: "<section>Piano immediato</section>" }));
          return;
        }
        if (mode === "queued") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ status: "pending", jobId: "rec-job-1", jobToken: "rec-tok-9", position: 3 }));
          return;
        }
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Il docente non ha abilitato il piano di recupero." }));
        return;
      }
      if (req.method === "GET" && req.url === "/api/evaluate/status/rec-job-1") {
        seenJobToken = String(req.headers["x-job-token"] || "");
        pollStep++;
        res.writeHead(200, { "Content-Type": "application/json" });
        if (pollStep === 1) {
          res.end(JSON.stringify({ status: "processing" }));
        } else {
          res.end(JSON.stringify({ status: "completed", result: { planHtml: "<article>Piano in coda completato</article>" } }));
        }
        return;
      }
      res.writeHead(404);
      res.end();
    }, async (baseUrl) => {
      const immediate = await requestRecoveryPlan({ pin: "AB12CD" }, undefined, undefined, { baseUrl, pollBaseDelayMs: 5 });
      assert.equal(immediate, "<section>Piano immediato</section>");

      mode = "queued";
      const progress: Array<{ status: string; position: number }> = [];
      const queuedHtml = await requestRecoveryPlan(
        { pin: "AB12CD" },
        (p) => progress.push(p),
        undefined,
        { baseUrl, pollBaseDelayMs: 5 }
      );
      assert.equal(queuedHtml, "<article>Piano in coda completato</article>");
      assert.equal(seenJobToken, "rec-tok-9");
      assert.ok(progress.some((p) => p.status === "queued" && p.position === 3));
      assert.ok(progress.some((p) => p.status === "processing"));

      mode = "forbidden";
      await assert.rejects(
        () => requestRecoveryPlan({ pin: "AB12CD" }, undefined, undefined, { baseUrl, pollBaseDelayMs: 5 }),
        /non ha abilitato il piano di recupero/
      );

      const ac = new AbortController();
      ac.abort();
      await assert.rejects(
        () => requestRecoveryPlan({ pin: "AB12CD" }, undefined, ac.signal, { baseUrl, pollBaseDelayMs: 5 }),
        (err: any) => err?.name === "AbortError"
      );
    });
  });

  // 11. Security: sanitizeAiHtml XSS & HTML-entity-encoded href protocol defense
  await runTest("sanitizeAiHtml: blocks HTML-entity-obfuscated javascript:/mailto CRLF hrefs, nested scripts, and preserves safe links", () => {
    const entityJs = sanitizeAiHtml('<a href="&#106;avascript:alert(1)">clic</a>');
    assert.ok(!entityJs.includes("href="), `Entity decimal javascript: deve essere rimosso: ${entityJs}`);

    const hexJs = sanitizeAiHtml('<a href="&#x6a;avascript:alert(1)">clic</a>');
    assert.ok(!hexJs.includes("href="), `Entity hex javascript: deve essere rimosso: ${hexJs}`);

    const colonJs = sanitizeAiHtml('<a href="javascript&colon;alert(1)">clic</a>');
    assert.ok(!colonJs.includes("href="), `Entity &colon; javascript: deve essere rimosso: ${colonJs}`);

    const tabJs = sanitizeAiHtml('<a href="java&tab;script:alert(1)">clic</a>');
    assert.ok(!tabJs.includes("href="), `Entity &tab; javascript: deve essere rimosso: ${tabJs}`);

    const mailtoCrlf = sanitizeAiHtml('<a href="mailto:doc@scuola.it&#10;Bcc:evil@x.test">mail</a>');
    assert.ok(!mailtoCrlf.includes("href="), `mailto con newline entity deve essere bloccato: ${mailtoCrlf}`);

    const nestedScript = sanitizeAiHtml('<p>Ok</p><scr<script></script>ipt>alert(1)</script><svg onload="alert(2)"></svg>');
    assert.ok(!nestedScript.toLowerCase().includes("script") && !nestedScript.toLowerCase().includes("onload"));
    assert.ok(nestedScript.includes("<p>Ok</p>"));

    const safeLink = sanitizeAiHtml('<a href="https://example.org/guida?x=1">Guida</a>');
    assert.ok(safeLink.includes('href="https://example.org/guida?x=1"'));
    assert.ok(safeLink.includes('rel="noopener noreferrer"'));
    assert.ok(safeLink.includes('target="_blank"'));
  });

  // 12. Repo-Wide Architecture, Focus Trap, Lazy Splitting & Standardized WAI-ARIA Tablists
  await runTest("a11y & architecture: 100% modal focus trap coverage, deferred Firestore & lean landing imports, standardized ARIA tablists, memoized live rows, and lazy splitting", () => {
    const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

    const appSrc = read("src/App.tsx");
    assert.ok(appSrc.includes('href="#main-content"') && appSrc.includes('id="main-content"'));
    assert.ok(
      appSrc.includes('from "./firebaseAuth"') &&
        !appSrc.includes('from "firebase/firestore"') &&
        appSrc.includes('import("./firebase")') &&
        appSrc.includes('from "./utils/deviceDetection"') &&
        appSrc.includes('from "./utils/zeroPiiCore"') &&
        appSrc.includes('from "./utils/classLabel"') &&
        appSrc.includes('import("./components/WorkspaceTroubleshootingModal")') &&
        appSrc.includes('import("./components/LandingReferenceStrip")') &&
        !appSrc.includes('from "./utils"') &&
        !appSrc.includes('from "./utils/classGrouping"') &&
        !appSrc.includes('from "./utils/zeroPiiRoster"'),
      "App.tsx deve deferire Firestore/sezioni secondarie e usare deviceDetection/zeroPiiCore/classLabel leggeri sulla landing pubblica"
    );

    const componentsDir = path.resolve(process.cwd(), "src/components");
    const allModalFiles = fs
      .readdirSync(componentsDir)
      .filter((f) => f.endsWith("Modal.tsx"))
      .sort();
    assert.ok(allModalFiles.length >= 12, `Attesi almeno 12 *Modal.tsx, trovati ${allModalFiles.length}`);
    const missingTrap = allModalFiles.filter((f) => !read(path.join("src/components", f)).includes("useDialogFocusTrap("));
    assert.deepEqual(missingTrap, [], `Modali senza useDialogFocusTrap: ${missingTrap.join(", ")}`);

    const tdSrc = read("src/components/TeacherDashboard.tsx");
    assert.ok(
      tdSrc.includes('import("./TeacherByExamTab")') &&
        tdSrc.includes('import("./TeacherAiReviewPanel")') &&
        tdSrc.includes('import("./TeacherSessionControlsGrid")') &&
        tdSrc.includes('import("../utils/teacherCsvExport")') &&
        tdSrc.includes('import("../utils/teacherAiReeval")') &&
        tdSrc.includes('import("../utils/teacherArchivePurge")') &&
        tdSrc.includes('import("../utils/teacherFinalizeExpired")') &&
        tdSrc.includes('import("../utils/teacherActivateSession")') &&
        !tdSrc.includes('from "../utils/offlineReceipt"') &&
        !tdSrc.includes('from "../utils/gradebookExport"') &&
        tdSrc.includes('role="tablist"') &&
        tdSrc.includes("handleTablistKeyDown"),
      "TeacherDashboard deve caricare i pannelli secondari ed export/azioni in lazy loading, senza import morti, e usare handleTablistKeyDown"
    );

    const svSrc = read("src/components/StudentView.tsx");
    assert.ok(
      svSrc.includes('import("./StudentHistoryTab")') &&
        svSrc.includes('import("./StudentResultsView")') &&
        svSrc.includes('import("./StudentPreExamSetup")') &&
        svSrc.includes('import("./StudentExamQuestionsBody")') &&
        svSrc.includes('import("./StudentExamOverlays")') &&
        svSrc.includes('import("../utils/studentEvalSubmit")') &&
        svSrc.includes('import("../utils/recoveryPlanApi")') &&
        !svSrc.includes('from "../utils/zeroPiiRoster"') &&
        !svSrc.includes('from "../utils/offlineReceipt"') &&
        !svSrc.includes('from "../utils/submissionSerialization"') &&
        svSrc.includes('role="tablist"') &&
        svSrc.includes("handleTablistKeyDown"),
      "StudentView deve caricare i moduli setup/esame/storico/risultati/valutazione in lazy loading, usare zeroPiiCore e handleTablistKeyDown"
    );

    const filterSrc = read("src/components/TeacherSubmissionsFilterBar.tsx");
    assert.ok(
      filterSrc.includes("handleTablistKeyDown") && filterSrc.includes('role="tablist"'),
      "TeacherSubmissionsFilterBar deve supportare la navigazione freccia standardizzata via handleTablistKeyDown"
    );

    const previewSrc = read("src/components/ExamPreviewModal.tsx");
    assert.ok(
      previewSrc.includes("Stampa Chiave Docente A4") &&
        previewSrc.includes("RISERVATO DOCENTE · CHIAVE DI CORREZIONE E CRITERI") &&
        previewSrc.includes("resolveBeforePrintMode(") &&
        previewSrc.includes("[CORRETTA]") &&
        previewSrc.includes("Griglia CSV") &&
        previewSrc.includes("Griglia PDF") &&
        previewSrc.includes("rubricScope") &&
        previewSrc.includes("Riepilogo pesi") &&
        previewSrc.includes('aria-label="Voce sintesi vocale"') &&
        previewSrc.includes("handleTablistKeyDown") &&
        previewSrc.includes("handleSegmentedKeyDown") &&
        previewSrc.includes('import("../utils/examRubricExport")'),
      "ExamPreviewModal deve offrire stampa Chiave Docente A4, filtro traccia griglia, anteprima pesi per sezione e navigazione tastiera WAI-ARIA"
    );

    const liveSrc = read("src/components/ClassroomLiveMonitor.tsx");
    const rowCardSrc = read("src/components/LiveStudentRowCard.tsx");
    assert.ok(
      liveSrc.includes('import("./ClassroomLiveLockedBanner")') &&
        liveSrc.includes('import("./ClassroomLiveRollCallPanel")') &&
        liveSrc.includes("LiveStudentRowCard") &&
        rowCardSrc.includes("React.memo("),
      "ClassroomLiveMonitor deve usare LiveStudentRowCard memoizzato e pannelli locked/roll-call caricati in lazy"
    );
  });

  // 13. Round 35: classLabel decoupling, lazy modal splitting & accessible form bindings
  await runTest("Round 35: normalizeClassLabel leaf module, lazy split ZeroPiiRosterModal/SubmissionDetailModal, and aria-invalid/aria-describedby form a11y", async () => {
    const { normalizeClassLabel, UNSPECIFIED_CLASS_LABEL } = await import("../src/utils/classLabel");
    assert.equal(normalizeClassLabel(" 3a inf "), "3A INF");
    assert.equal(normalizeClassLabel(" 4°B "), "4B");
    assert.equal(normalizeClassLabel("Classe   4°B"), "CLASSE 4B");
    assert.equal(normalizeClassLabel(""), "");
    assert.equal(normalizeClassLabel(UNSPECIFIED_CLASS_LABEL), "");

    const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

    const rosterSrc = read("src/components/ZeroPiiRosterModal.tsx");
    assert.ok(
      rosterSrc.includes('import("./ZeroPiiVaultTab")') &&
        rosterSrc.includes('../utils/rosterDocumentImport') &&
        !rosterSrc.includes('from "../utils/rosterDocumentImport"') &&
        rosterSrc.includes('role="tablist"') &&
        rosterSrc.includes("handleTablistKeyDown") &&
        rosterSrc.includes("aria-invalid=") &&
        rosterSrc.includes("aria-describedby="),
      "ZeroPiiRosterModal deve caricare VaultTab e rosterDocumentImport in lazy e legare errori form con aria-invalid/aria-describedby"
    );

    const subDetailSrc = read("src/components/SubmissionDetailModal.tsx");
    assert.ok(
      subDetailSrc.includes('import("./GradeCalculationReport")') &&
        subDetailSrc.includes('import("./SubmissionAnswersSection")') &&
        !subDetailSrc.includes('from "./GradeCalculationReport"') &&
        subDetailSrc.includes("aria-invalid=") &&
        subDetailSrc.includes("aria-describedby="),
      "SubmissionDetailModal deve caricare GradeCalculationReport e SubmissionAnswersSection in lazy"
    );

    for (const rel of [
      "src/components/AiExamGeneratorModal.tsx",
      "src/components/GoogleFormsImportModal.tsx",
      "src/components/ZeroPiiVaultTab.tsx",
    ]) {
      const src = read(rel);
      assert.ok(
        src.includes("aria-invalid=") && src.includes("aria-describedby="),
        `${rel} deve collegare i campi form con aria-invalid e aria-describedby`
      );
    }
  });

  // 14. Round 36: markdownSanitizer/fibGrading leaf modules, lazy split GoogleFormsImportModal/ExamPreviewModal,
  // form a11y + role="alert" audit, and guarded TeacherDashboard hover/focus prefetch
  await runTest("Round 36: leaf utils decoupling, lazy GoogleForms/ExamPreview split, form a11y/role=alert audit, and guarded TeacherDashboard prefetch", async () => {
    const { safeCodePoint, formatMarkdown, sanitizeAiHtml } = await import("../src/utils/markdownSanitizer");
    assert.equal(safeCodePoint(65), "A");
    assert.equal(safeCodePoint(7), " ");
    assert.equal(safeCodePoint(0xd800), " ");
    const mdHtml = formatMarkdown("**Bold** e `a * b` <script>x</script>");
    assert.ok(mdHtml.includes("<strong>Bold</strong>") && mdHtml.includes("&lt;script&gt;") && !mdHtml.includes("<em>"));
    assert.ok(!sanitizeAiHtml('<p>ok</p><svg onload="alert(1)"><script>x</script></svg>').includes("script"));
    assert.ok(sanitizeAiHtml('<a href="https://scuola.edu.it">Link</a>').includes('rel="noopener noreferrer"'));

    const { normalizeFibAnswer, extractFibExpected, isFibAnswerCorrect, getFibSentenceParts } = await import(
      "../src/utils/fibGrading"
    );
    assert.equal(normalizeFibAnswer("L'acqua"), "acqua");
    assert.equal(normalizeFibAnswer("Il mitocondrio"), "mitocondrio");
    assert.equal(extractFibExpected({ sentence: "La cellula usa [mitocondrio] per ATP." }), "mitocondrio");
    assert.equal(isFibAnswerCorrect("mitocondri", "mitocondrio"), true);
    assert.equal(isFibAnswerCorrect("3,5", "3.5"), true);
    const parts = getFibSentenceParts("La [fotosintesi] avviene nei cloroplasti.");
    assert.equal(parts.before, "La ");
    assert.equal(parts.after, " avviene nei cloroplasti.");
    assert.ok(!parts.before.includes("fotosintesi") && !parts.after.includes("fotosintesi"));

    const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

    // Leaf imports decoupled from monolithic src/utils.ts
    assert.ok(read("src/utils/transcriptParser.ts").includes('from "./markdownSanitizer"'));
    assert.ok(read("src/utils/googleFormsLink.ts").includes('from "./markdownSanitizer"'));

    // Lazy split of GoogleFormsImportModal & ExamPreviewModal
    const gfSrc = read("src/components/GoogleFormsImportModal.tsx");
    assert.ok(
      gfSrc.includes('import("./GoogleFormsLinkedPreview")') &&
        gfSrc.includes('import("./GoogleFormsAdvancedSources")') &&
        gfSrc.includes('import("../utils/googleFormsImport")') &&
        !/import\s+\{[^}]*\}\s+from\s+["']\.\.\/utils\/googleFormsImport["']/.test(gfSrc),
      "GoogleFormsImportModal deve caricare anteprima, fonti avanzate e parser in lazy loading"
    );

    const epSrc = read("src/components/ExamPreviewModal.tsx");
    assert.ok(
      epSrc.includes('import("./ExamPreviewQuestionsBody")') &&
        epSrc.includes('import("../utils/previewTtsPlayer")'),
      "ExamPreviewModal deve caricare il corpo domande e il player TTS in lazy loading"
    );

    // Automated role="alert" & form a11y audit across form/modal components
    for (const rel of [
      "src/components/TeacherDashboard.tsx",
      "src/components/StudentPreExamSetup.tsx",
      "src/components/SubmissionDetailModal.tsx",
      "src/components/SubmissionAnswersSection.tsx",
      "src/components/AiExamGeneratorModal.tsx",
      "src/components/GoogleFormsImportModal.tsx",
      "src/components/GoogleFormsAdvancedSources.tsx",
      "src/components/ZeroPiiRosterModal.tsx",
      "src/components/ZeroPiiVaultTab.tsx",
    ]) {
      const src = read(rel);
      assert.ok(
        src.includes("aria-invalid=") && src.includes("aria-describedby="),
        `${rel} deve collegare i campi form invalidi con aria-invalid e aria-describedby`
      );
    }

    for (const rel of [
      "src/components/TeacherDashboard.tsx",
      "src/components/TeacherAiReviewPanel.tsx",
      "src/components/TeacherSessionControlsGrid.tsx",
      "src/components/TeacherArchiveModal.tsx",
      "src/components/StudentPreExamSetup.tsx",
      "src/components/AiExamGeneratorModal.tsx",
      "src/components/GoogleFormsImportModal.tsx",
      "src/components/SubmissionDetailModal.tsx",
      "src/components/SubmissionAnswersSection.tsx",
    ]) {
      const src = read(rel);
      assert.ok(
        src.includes('role="alert"') || src.includes('? "alert" : "status"'),
        `${rel} deve annunciare gli errori critici con role="alert"`
      );
    }

    // Guarded one-shot prefetch on Teacher CTA hover/focus in src/App.tsx
    const appSrc = read("src/App.tsx");
    assert.ok(
      appSrc.includes("prefetchTeacherDashboard") &&
        appSrc.includes("saveData") &&
        appSrc.includes("onPointerEnter={prefetchTeacherDashboard}") &&
        appSrc.includes("onFocus={prefetchTeacherDashboard}") &&
        !appSrc.includes('from "./utils/zeroPiiRoster"'),
      "App.tsx deve prefetchare TeacherDashboard one-shot solo su pointerenter/focus rispettando saveData"
    );
  });

  console.log(`\n${passed} test client superati, ${failed} falliti.`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("Client test suite error:", err);
  process.exit(1);
});

