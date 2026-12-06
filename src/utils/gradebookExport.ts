import type { SavedSubmission } from "../types";
import {
  parseItalianGrade,
  formatItalianDateTime,
  formatItalianScholasticGrade,
  isEvaluationPending,
  isSubmissionPendingGrade,
  getPendingSubjectiveCount,
  safeParseJson,
} from "../utils";
import { getSubmissionBlindCode } from "./privacyPseudonym";
import { resolveSubmissionClass, UNSPECIFIED_CLASS_LABEL } from "./classGrouping";
import { extractZeroPiiCodeFromEntity, isZeroPiiSubmission } from "./zeroPiiRoster";

export type RoundingMode = "exact" | "quarters" | "halves" | "integers";
export type GradebookExportPreset = "argo_didup" | "axios" | "classeviva" | "standard";

/**
 * Rounds a raw Italian numeric grade (0..10) according to teacher-chosen electronic register policy.
 */
export function roundScholasticGrade(value: number, mode: RoundingMode): number {
  if (!Number.isFinite(value)) return NaN;
  const clamped = Math.max(0, Math.min(10, value));
  if (mode === "exact") {
    return Math.round(clamped * 100) / 100;
  }
  if (mode === "quarters") {
    return Math.round(clamped * 4) / 4;
  }
  if (mode === "halves") {
    return Math.round(clamped * 2) / 2;
  }
  return Math.round(clamped);
}

/**
 * Formats a rounded grade both as Italian decimal for electronic registers (e.g. "7,5", "0")
 * and traditional scholastic notation (e.g. "7½", "7-", "7+", "0.0").
 */
export function formatGradeForRegister(
  rawGrade: string | number | undefined | null,
  mode: RoundingMode
): { numeric: number | null; registerDecimal: string; scholasticLabel: string } {
  const num = typeof rawGrade === "number" ? rawGrade : parseItalianGrade(String(rawGrade ?? ""));
  if (!Number.isFinite(num) || num < 0) {
    return { numeric: null, registerDecimal: "N.V.", scholasticLabel: "N.V." };
  }
  const rounded = roundScholasticGrade(num, mode);
  const registerDecimal =
    mode === "integers"
      ? String(Math.round(rounded))
      : String(Number(rounded.toFixed(2))).replace(".", ",");
  const scholasticLabel = formatItalianScholasticGrade(rounded);
  return { numeric: rounded, registerDecimal, scholasticLabel };
}

/**
 * Protects CSV cells from spreadsheet formula injection (=, +, -, @, |, tab, cr)
 * including payloads disguised behind leading zero-width characters.
 */
export function sanitizeCsvCell(raw: unknown): string {
  const str = String(raw ?? "").replace(/[\r\n]+/g, " ").trim();
  const probe = str.replace(/^[\u200B-\u200D\uFEFF]+/, "");
  const safe = /^[=+\-@\t|]/.test(probe) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export interface ElectronicRegisterExportOptions {
  preset: GradebookExportPreset;
  roundingMode: RoundingMode;
  blindMode: boolean;
  onlyValidated?: boolean;
  gradeOverrides?: Record<string, string>;
}

function formatDateIt(iso: unknown): string {
  if (!iso) return "";
  const fallback = typeof iso === "string" ? iso : "";
  return formatItalianDateTime(iso, "date", fallback);
}

/**
 * Converts Markdown/HTML feedback text into clean single-line plain text
 * suitable for Italian electronic register annotation columns (e.g. ClasseViva).
 */
export function formatPlainRegisterNote(raw: string, maxLength = 180): string {
  const cleaned = String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(^|\n)\s{0,3}#{1,6}\s+/g, "$1")
    .replace(/(^|\n)\s*[-*•]\s+/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

export function buildElectronicRegisterCsv(
  submissions: SavedSubmission[],
  options: ElectronicRegisterExportOptions
): string {
  const { preset, roundingMode, blindMode, onlyValidated = false, gradeOverrides = {} } = options;

  const filtered = onlyValidated
    ? submissions.filter((s) => Boolean(s.Convalida_Docente_At))
    : submissions;

  let headers: string[];
  if (preset === "argo_didup") {
    headers = [
      "Studente",
      "Email / Codice",
      "Data Prova",
      "PIN",
      "Prova / Argomento",
      "Voto Decimale (Argo)",
      "Notazione Italiana",
      "Convalidato Docente",
      "Violazioni Anti-Copia",
    ];
  } else if (preset === "axios") {
    headers = [
      "Alunno",
      "Identificativo",
      "Data",
      "Tipologia",
      "Titolo Verifica",
      "Voto Proposto",
      "Voto Tradizionale",
      "Stato Convalida",
      "Note",
    ];
  } else if (preset === "classeviva") {
    headers = [
      "Cognome e Nome / Codice",
      "Valutazione",
      "Data",
      "Disciplina / Verifica",
      "Stato",
      "Annotazioni Didattiche",
    ];
  } else {
    headers = [
      "Data",
      "Tipo",
      "PIN",
      "Classe",
      "Fila",
      "Titolo Verifica",
      "Studente",
      "Email / Codice",
      "Voto Decimale",
      "Voto Italiano",
      "Originale IA",
      "Convalidato Docente",
      "Autovalutazione",
      "Risposte Orali",
      "Uscite Pagina",
      "Tentativi Incolla",
      "Schermo Diviso",
    ];
  }

  const rows = filtered.map((sub) => {
    const overrideRaw = gradeOverrides[sub.id];
    const hasExplicitOverride = typeof overrideRaw === "string" && overrideRaw.trim() !== "";
    const parsedEval = safeParseJson(sub.Full_Evaluation);
    const isNaturallyPending =
      isEvaluationPending(parsedEval) ||
      getPendingSubjectiveCount(sub) > 0 ||
      String(sub.Voto_Suggerito || "").trim().toUpperCase().includes("N.V.");
    const isPending = !hasExplicitOverride && isSubmissionPendingGrade(sub, parsedEval);
    const rawGrade = hasExplicitOverride ? overrideRaw : isPending ? "N.V." : sub.Voto_Suggerito;
    const formatted = formatGradeForRegister(rawGrade, roundingMode);
    const blindCode = getSubmissionBlindCode(sub);
    const isZeroPii = isZeroPiiSubmission(sub);
    const zeroPiiCode = isZeroPii ? (extractZeroPiiCodeFromEntity(sub) || blindCode) : "";
    const displayName = blindMode ? `Studente ${blindCode}` : (sub.Nome || "Studente");
    const displayId = blindMode ? blindCode : isZeroPii ? zeroPiiCode : (sub.Email || blindCode);
    const classLabel = resolveSubmissionClass(sub);
    const filaSuffix = sub.Assigned_Fila ? ` [Fila ${sub.Assigned_Fila}]` : "";
    const examTitle = `${sub.Session_Titolo || sub.Tipo || "Verifica"}${filaSuffix}`;
    const dateStr = formatDateIt(sub.Timestamp);
    const validatedLabel = sub.Convalida_Docente_At ? "Sì" : "No";
    const oralCount = Number(sub.Oral_Answers_Count) || 0;
    const violationsCount =
      (sub.AntiCopia_TabSwitch || 0) +
      (sub.AntiCopia_IncollaBloccato || 0) +
      (sub.AntiCopia_SchermoDiviso || 0);

    if (preset === "argo_didup") {
      return [
        displayName,
        displayId,
        dateStr,
        sub.Pin || "-",
        examTitle,
        formatted.registerDecimal,
        formatted.scholasticLabel,
        validatedLabel,
        String(violationsCount),
      ];
    }

    if (preset === "axios") {
      const notes: string[] = [];
      if (classLabel && classLabel !== UNSPECIFIED_CLASS_LABEL) notes.push(classLabel);
      if (sub.Assigned_Fila) notes.push(`Fila ${sub.Assigned_Fila}`);
      if (isPending) notes.push("In attesa di correzione");
      if (oralCount > 0) notes.push(`${oralCount} risp. orali BES`);
      if (violationsCount > 0) notes.push(`${violationsCount} segnalazioni anti-copia`);
      return [
        displayName,
        displayId,
        dateStr,
        sub.Tipo || "Quiz",
        examTitle,
        formatted.registerDecimal,
        formatted.scholasticLabel,
        isPending ? "In attesa" : sub.Convalida_Docente_At ? "Convalidata" : "Bozza IA",
        notes.length > 0 ? notes.join(" · ") : "Regolare",
      ];
    }

    if (preset === "classeviva") {
      const oralTag = oralCount > 0 ? `[${oralCount} risp. orali BES]` : "";
      const rawAnnotation = isPending
        ? "Valutazione in attesa di correzione del docente"
        : sub.Soluzioni_Differite
        ? `${sub.Feedback_Generale || "Soluzioni differite attive"}`
        : `${sub.Feedback_Generale || sub.Errori_Principali || ""}`;
      const plainBody = formatPlainRegisterNote(
        rawAnnotation,
        oralTag ? Math.max(40, 180 - oralTag.length - 1) : 180
      );
      const safeAnnotation = oralTag
        ? plainBody
          ? `${plainBody} ${oralTag}`
          : oralTag
        : plainBody;
      return [
        displayName,
        formatted.registerDecimal,
        dateStr,
        `${examTitle} (${sub.Tipo || "Verifica"})`,
        isPending ? "In attesa" : sub.Convalida_Docente_At ? "Definitivo" : "Proposto IA",
        safeAnnotation,
      ];
    }

    return [
      dateStr,
      sub.Tipo || "",
      sub.Pin || "-",
      classLabel,
      sub.Assigned_Fila ? `Fila ${sub.Assigned_Fila}` : "Unica",
      sub.Session_Titolo || sub.Tipo || "Verifica",
      displayName,
      displayId,
      formatted.registerDecimal,
      formatted.scholasticLabel,
      isNaturallyPending && !sub.Voto_Originale_IA ? "N.V." : (sub.Voto_Originale_IA || sub.Voto_Suggerito || ""),
      validatedLabel,
      sub.Autovalutazione || "",
      String(oralCount),
      String(sub.AntiCopia_TabSwitch || 0),
      String(sub.AntiCopia_IncollaBloccato || 0),
      String(sub.AntiCopia_SchermoDiviso || 0),
    ];
  });

  const bom = "\ufeff";
  return (
    bom +
    [headers, ...rows]
      .map((line) => line.map((cell) => sanitizeCsvCell(cell)).join(";"))
      .join("\r\n")
  );
}
