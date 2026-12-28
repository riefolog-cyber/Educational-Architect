import type { SavedSubmission, ExamSummary, StudentSummary, ClassSummary } from "../types";
import { downloadBlobFile, formatItalianDateTime } from "../utils";
import { resolveSubmissionClass, UNSPECIFIED_CLASS_LABEL } from "./classGrouping";
import { formatPlainRegisterNote, sanitizeCsvCell } from "./gradebookExport";
import { getStudentRosterBlindCode, getSubmissionBlindCode } from "./privacyPseudonym";
import { formatSubmissionEmailOrCode } from "./zeroPiiRoster";

export interface TeacherSubmissionMetaLite {
  resolvedClass?: string;
  examTitle?: string;
  objectiveScoreLabel?: string;
}

export function formatCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  return (
    "\uFEFF" +
    [headers.map(sanitizeCsvCell).join(";"), ...rows.map((r) => r.map(sanitizeCsvCell).join(";"))].join("\r\n")
  );
}

export function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<unknown>>) {
  const csvContent = formatCsvDocument(headers, rows);
  downloadBlobFile(csvContent, filename, "text/csv;charset=utf-8;", 1000);
}

export function buildSingleExamCsvData(opts: {
  exam: ExamSummary;
  blindGradingMode: boolean;
  submissionMetaMap: Map<string, TeacherSubmissionMetaLite>;
  displaySubmissionGrade: (sub: SavedSubmission) => string;
}): { filename: string; headers: string[]; rows: Array<Array<unknown>>; csvContent: string } {
  const { exam, blindGradingMode, submissionMetaMap, displaySubmissionGrade } = opts;
  const headers = [
    blindGradingMode ? "Codice Anonimo Studente" : "Nome Studente",
    blindGradingMode ? "Modalità Privacy" : "Email / Codice",
    "Classe",
    "PIN Sessione",
    "Fila",
    "Titolo Prova",
    "Tipologia",
    "Voto IA Suggerito",
    "Quesiti Giusti",
    "Autovalutazione",
    "Uscite Pagina (Tab Switch)",
    "Incolla Bloccati",
    "Errori Principali",
    "Feedback Generale",
    "Data e Ora Consegna",
    "Convalida Docente",
  ];

  const rows = exam.submissions.map((sub) => [
    blindGradingMode ? `Studente ${getSubmissionBlindCode(sub)}` : sub.Nome || "Anonimo",
    blindGradingMode ? "Identità anonimizzata (GDPR)" : formatSubmissionEmailOrCode(sub),
    submissionMetaMap.get(sub.id)?.resolvedClass || resolveSubmissionClass(sub),
    sub.Pin || exam.pin,
    sub.Assigned_Fila ? `Fila ${sub.Assigned_Fila}` : "Unica",
    exam.title,
    sub.Tipo || "",
    displaySubmissionGrade(sub),
    submissionMetaMap.get(sub.id)?.objectiveScoreLabel || "",
    sub.Autovalutazione || "",
    sub.AntiCopia_TabSwitch || 0,
    sub.AntiCopia_IncollaBloccato || 0,
    formatPlainRegisterNote(sub.Errori_Principali || "", 500),
    formatPlainRegisterNote(sub.Feedback_Generale || "", 500),
    formatItalianDateTime(sub.Timestamp, "full", ""),
    sub.Convalida_Docente_At ? formatItalianDateTime(sub.Convalida_Docente_At, "full", "Convalidato") : "In attesa",
  ]);

  const cleanTitle = (exam.pin !== "—" ? `pin_${exam.pin}` : exam.title).toLowerCase().replace(/[^a-z0-9]/g, "_");
  const filename = blindGradingMode ? `tabellone_voti_cieco_${cleanTitle}.csv` : `tabellone_voti_${cleanTitle}.csv`;
  return { filename, headers, rows, csvContent: formatCsvDocument(headers, rows) };
}

export function exportSingleExamCsv(opts: {
  exam: ExamSummary;
  blindGradingMode: boolean;
  submissionMetaMap: Map<string, TeacherSubmissionMetaLite>;
  displaySubmissionGrade: (sub: SavedSubmission) => string;
}): void {
  const { filename, headers, rows } = buildSingleExamCsvData(opts);
  downloadCsvFile(filename, headers, rows);
}

export function buildSingleClassCsvData(opts: {
  cls: ClassSummary;
  blindGradingMode: boolean;
  submissionMetaMap: Map<string, TeacherSubmissionMetaLite>;
  displaySubmissionGrade: (sub: SavedSubmission) => string;
  getSubmissionExamTitle: (sub: SavedSubmission) => string;
}): { filename: string; headers: string[]; rows: Array<Array<unknown>>; csvContent: string } {
  const { cls, blindGradingMode, submissionMetaMap, displaySubmissionGrade, getSubmissionExamTitle } = opts;
  const headers = [
    "Classe",
    blindGradingMode ? "Codice Anonimo Studente" : "Nome Studente",
    blindGradingMode ? "Modalità Privacy" : "Email / Codice",
    "Titolo Prova",
    "PIN Sessione",
    "Tipologia",
    "Voto IA Suggerito",
    "Quesiti Giusti",
    "Autovalutazione",
    "Uscite Pagina (Tab Switch)",
    "Incolla Bloccati",
    "Data e Ora Consegna",
    "Convalida Docente",
  ];

  const rows = cls.submissions.map((sub) => [
    cls.className,
    blindGradingMode ? `Studente ${getSubmissionBlindCode(sub)}` : sub.Nome || "Anonimo",
    blindGradingMode ? "Identità anonimizzata (GDPR)" : formatSubmissionEmailOrCode(sub),
    submissionMetaMap.get(sub.id)?.examTitle || getSubmissionExamTitle(sub),
    sub.Pin || "",
    sub.Tipo || "",
    displaySubmissionGrade(sub),
    submissionMetaMap.get(sub.id)?.objectiveScoreLabel || "",
    sub.Autovalutazione || "",
    sub.AntiCopia_TabSwitch || 0,
    sub.AntiCopia_IncollaBloccato || 0,
    formatItalianDateTime(sub.Timestamp, "full", ""),
    sub.Convalida_Docente_At ? formatItalianDateTime(sub.Convalida_Docente_At, "full", "Convalidato") : "In attesa",
  ]);

  const cleanCls = cls.className.toLowerCase().replace(/[^a-z0-9]/g, "_");
  const filename = blindGradingMode ? `tabellone_classe_cieco_${cleanCls}.csv` : `tabellone_classe_${cleanCls}.csv`;
  return { filename, headers, rows, csvContent: formatCsvDocument(headers, rows) };
}

export function exportSingleClassCsv(opts: {
  cls: ClassSummary;
  blindGradingMode: boolean;
  submissionMetaMap: Map<string, TeacherSubmissionMetaLite>;
  displaySubmissionGrade: (sub: SavedSubmission) => string;
  getSubmissionExamTitle: (sub: SavedSubmission) => string;
}): void {
  const { filename, headers, rows } = buildSingleClassCsvData(opts);
  downloadCsvFile(filename, headers, rows);
}

export function buildDashboardViewCsvData(opts: {
  dashboardTab: string;
  submissionViewMode: string;
  blindGradingMode: boolean;
  filteredClassSummaries: ClassSummary[];
  filteredStudentSummaries: StudentSummary[];
  filteredExamSummaries: ExamSummary[];
  filteredSubmissions: SavedSubmission[];
  submissionMetaMap: Map<string, TeacherSubmissionMetaLite>;
  displaySubmissionGrade: (sub: SavedSubmission) => string;
  getSubmissionExamTitle: (sub: SavedSubmission) => string;
  describeExportIdentityMode: (subs: SavedSubmission[]) => string;
  dateFormattedOverride?: string;
}):
  | {
      ok: true;
      filename: string;
      headers: string[];
      rows: Array<Array<unknown>>;
      csvContent: string;
      notifyMsg: string;
      durationMs: number;
    }
  | { ok: false; alertMsg: string } {
  const {
    dashboardTab,
    submissionViewMode,
    blindGradingMode,
    filteredClassSummaries,
    filteredStudentSummaries,
    filteredExamSummaries,
    filteredSubmissions,
    submissionMetaMap,
    displaySubmissionGrade,
    getSubmissionExamTitle,
    describeExportIdentityMode,
    dateFormattedOverride,
  } = opts;
  const dateFormatted = dateFormattedOverride || new Date().toISOString().split("T")[0];

  if (dashboardTab === "grouped_classes" || submissionViewMode === "by_class") {
    if (filteredClassSummaries.length === 0) {
      return { ok: false, alertMsg: "⚠️ Nessuna classe da esportare con i filtri attuali." };
    }
    const headers = [
      "Classe",
      "Studenti Unici",
      "Consegne Totali",
      "Quiz",
      "Workbook",
      "Media Voti Classe",
      "Voto Più Alto",
      "Voto Più Basso",
      "% Sufficienza",
      "Convalidati",
      "Segnalazioni AntiCopia Totali",
      "PIN Sessioni",
    ];
    const rows = filteredClassSummaries.map((cls) => [
      cls.className,
      cls.uniqueStudents,
      cls.totalSubmissions,
      cls.quizCount,
      cls.workbookCount,
      cls.averageGradeFormatted,
      cls.highestGrade,
      cls.lowestGrade,
      `${cls.passRate}%`,
      cls.validatedCount,
      cls.totalViolations,
      cls.uniquePins.join("; "),
    ]);
    const filename = `riepilogo_classi_${dateFormatted}.csv`;
    return {
      ok: true,
      filename,
      headers,
      rows,
      csvContent: formatCsvDocument(headers, rows),
      notifyMsg: "✅ Riepilogo classi esportato in CSV.",
      durationMs: 4000,
    };
  }

  if (submissionViewMode === "by_student") {
    if (filteredStudentSummaries.length === 0) {
      return { ok: false, alertMsg: "⚠️ Nessun dato studente da esportare con i filtri attuali." };
    }
    const headers = [
      blindGradingMode ? "Codice Anonimo Studente" : "Nome Studente",
      blindGradingMode ? "Modalità Privacy" : "Email / Codice",
      "Classe / Classi",
      "Totale Prove Svolte",
      "Quiz Svolti",
      "Workbook Svolti",
      "Media Voti",
      "Ultimo Voto Conseguito",
      "Data Ultima Consegna",
      "PIN Sessioni Svolte",
      "Uscite Pagina Totali (Tab Switch)",
      "Tentativi Incolla Bloccati Totali",
    ];
    const rows = filteredStudentSummaries.map((stu) => [
      blindGradingMode ? `Studente ${getStudentRosterBlindCode(stu.email || stu.key)}` : stu.name,
      blindGradingMode ? "Identità anonimizzata (GDPR)" : stu.email,
      stu.classes.join(", ") || UNSPECIFIED_CLASS_LABEL,
      stu.totalTests,
      stu.quizCount,
      stu.workbookCount,
      stu.averageGradeFormatted,
      stu.latestSubmission ? displaySubmissionGrade(stu.latestSubmission) : "",
      formatItalianDateTime(stu.latestDate, "full", ""),
      stu.uniquePins.join("; "),
      stu.totalTabSwitches,
      stu.totalPasteAttempts,
    ]);
    const filename = blindGradingMode
      ? `elenco_studenti_cieco_${dateFormatted}.csv`
      : `elenco_studenti_prove_fatte_${dateFormatted}.csv`;
    return {
      ok: true,
      filename,
      headers,
      rows,
      csvContent: formatCsvDocument(headers, rows),
      notifyMsg: `✅ CSV riepilogo esportato (${describeExportIdentityMode(filteredStudentSummaries.flatMap((s) => s.submissions))}).`,
      durationMs: 4500,
    };
  }

  if (dashboardTab === "grouped_exams" || submissionViewMode === "by_exam") {
    if (filteredExamSummaries.length === 0) {
      return { ok: false, alertMsg: "⚠️ Nessuna prova da esportare con i filtri attuali." };
    }
    const headers = [
      "PIN Sessione",
      "Titolo Prova",
      "Tipologia",
      "Totale Consegne",
      "Media Voti Prova",
      "Voto Più Alto",
      "Voto Più Basso",
      "Sufficienti (>=6)",
      "Insufficienti (<6)",
      "% Sufficienza",
      "Segnalazioni AntiCopia Totali",
      "Data Prima Consegna",
      "Data Ultima Consegna",
    ];
    const rows = filteredExamSummaries.map((ex) => [
      ex.pin,
      ex.title,
      ex.tipo,
      ex.totalStudents,
      ex.averageGradeFormatted,
      ex.highestGrade,
      ex.lowestGrade,
      ex.passedCount,
      ex.failedCount,
      `${ex.passRate}%`,
      ex.totalViolations,
      formatItalianDateTime(ex.firstDate, "full", ""),
      formatItalianDateTime(ex.latestDate, "full", ""),
    ]);
    const filename = `riepilogo_prove_esami_${dateFormatted}.csv`;
    return {
      ok: true,
      filename,
      headers,
      rows,
      csvContent: formatCsvDocument(headers, rows),
      notifyMsg: "✅ Riepilogo prove esportato in CSV.",
      durationMs: 4000,
    };
  }

  if (filteredSubmissions.length === 0) {
    return { ok: false, alertMsg: "⚠️ Nessun dato da esportare con i filtri attuali." };
  }

  const headers = [
    blindGradingMode ? "Codice Anonimo Studente" : "Nome Studente",
    blindGradingMode ? "Modalità Privacy" : "Email / Codice",
    "Classe",
    "Titolo Prova",
    "Fila",
    "Tipologia",
    "PIN Sessione",
    "Data e Ora Consegna",
    "Voto IA Suggerito",
    "Quesiti Giusti",
    "Autovalutazione",
    "Uscite Pagina (Tab Switch)",
    "Tentativi Incolla Bloccati",
    "Schermo Diviso",
    "Errori Principali",
    "Feedback Generale",
    "Convalida Docente",
  ];

  const rows = filteredSubmissions.map((sub) => [
    blindGradingMode ? `Studente ${getSubmissionBlindCode(sub)}` : sub.Nome || "Anonimo",
    blindGradingMode ? "Identità anonimizzata (GDPR)" : formatSubmissionEmailOrCode(sub),
    submissionMetaMap.get(sub.id)?.resolvedClass || resolveSubmissionClass(sub),
    submissionMetaMap.get(sub.id)?.examTitle || getSubmissionExamTitle(sub),
    sub.Assigned_Fila ? `Fila ${sub.Assigned_Fila}` : "Unica",
    sub.Tipo || "",
    sub.Pin || "",
    formatItalianDateTime(sub.Timestamp, "full", ""),
    displaySubmissionGrade(sub),
    submissionMetaMap.get(sub.id)?.objectiveScoreLabel || "",
    sub.Autovalutazione || "",
    sub.AntiCopia_TabSwitch || 0,
    sub.AntiCopia_IncollaBloccato || 0,
    sub.AntiCopia_SchermoDiviso || 0,
    formatPlainRegisterNote(sub.Errori_Principali || "", 500),
    formatPlainRegisterNote(sub.Feedback_Generale || "", 500),
    sub.Convalida_Docente_At ? formatItalianDateTime(sub.Convalida_Docente_At, "full", "Convalidato") : "In attesa",
  ]);

  const filename = blindGradingMode
    ? `registro_voti_cieco_${dateFormatted}.csv`
    : `registro_voti_alunni_${dateFormatted}.csv`;
  return {
    ok: true,
    filename,
    headers,
    rows,
    csvContent: formatCsvDocument(headers, rows),
    notifyMsg: `✅ Registro CSV esportato (${describeExportIdentityMode(filteredSubmissions)}).`,
    durationMs: 4500,
  };
}

export function exportDashboardViewCsv(opts: {
  dashboardTab: string;
  submissionViewMode: string;
  blindGradingMode: boolean;
  filteredClassSummaries: ClassSummary[];
  filteredStudentSummaries: StudentSummary[];
  filteredExamSummaries: ExamSummary[];
  filteredSubmissions: SavedSubmission[];
  submissionMetaMap: Map<string, TeacherSubmissionMetaLite>;
  displaySubmissionGrade: (sub: SavedSubmission) => string;
  getSubmissionExamTitle: (sub: SavedSubmission) => string;
  describeExportIdentityMode: (subs: SavedSubmission[]) => string;
}): { ok: true; notifyMsg: string; durationMs: number } | { ok: false; alertMsg: string } {
  const built = buildDashboardViewCsvData(opts);
  if (!built.ok) return built;
  downloadCsvFile(built.filename, built.headers, built.rows);
  return { ok: true, notifyMsg: built.notifyMsg, durationMs: built.durationMs };
}
